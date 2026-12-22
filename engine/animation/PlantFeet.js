import { Quaternion, Vector3 } from 'three';
import { boneFromLocal } from './BoneChannels.js';
import { reduceSamples } from './KeyBake.js';
import { boneTail, MotionTrace } from './MotionTrace.js';
import { stripPerformer } from './StripChain.js';
import { findStrip } from './TimelineEdit.js';
import { activeStrips } from './TimelineStrips.js';
import { isArmature } from '../rigging/Armature.js';
import { humanoidParts } from '../rigging/Humanoid.js';
import { movesRig } from '../rigging/MotionLayers.js';

// Distances are shares of the leg's length, so that they suit any figure.
const NEAR = .05, FAR = .09; // height over the lowest the point gets: lands below NEAR, leaves above FAR
const SLOW = .35, FAST = .7; // leg lengths per second: lands below SLOW, leaves above FAST
const EASE = .4; // seconds to ease in before the first step and out after the last
const smooth = u => u * u * ( 3 - 2 * u );
const place = matrix => new Vector3().setFromMatrixPosition( matrix );
const turn = matrix => matrix.decompose( new Vector3(), matrix.turn = new Quaternion(), new Vector3() ).turn;

// The frames in which a point of the foot rests on the floor.
export function restingFrames( points, floor, leg, fps ) {

	const resting = points.map( () => false );
	let on = false, from = 0;
	for ( let i = 0; i <= points.length; i ++ ) {

		let next = false;
		if ( i < points.length ) {

			const a = Math.max( 0, i - 1 ), b = Math.min( points.length - 1, i + 1 );
			const speed = b > a ? points[ b ].distanceTo( points[ a ] ) * fps / ( b - a ) : 0, height = points[ i ].y - floor;
			next = height < ( on ? FAR : NEAR ) * leg && speed < ( on ? FAST : SLOW ) * leg;

		}
		if ( next && ! on ) from = i;
		// A touch of a frame or two is not a step.
		if ( ! next && on && i - from > 2 ) resting.fill( true, from, i );
		on = next;

	}
	return resting;

}

// Bend a leg so that its ankle reaches a target, keeping the way the knee
// points. Returns the world turns of the thigh and the shin.
function bendLeg( hip, knee, ankle, target ) {

	const upper = knee.clone().sub( hip ), lower = ankle.clone().sub( knee ), a = upper.length(), b = lower.length();
	const line = target.clone().sub( hip ), reach = Math.min( Math.max( line.length(), Math.abs( a - b ) * 1.001 ), Math.max( ( a + b ) * .9995, ankle.distanceTo( hip ) ) );
	const before = ankle.clone().sub( hip ).normalize();
	line.normalize();
	const pole = upper.clone().projectOnPlane( before ).applyQuaternion( new Quaternion().setFromUnitVectors( before, line ) ).projectOnPlane( line );
	const along = ( a * a - b * b + reach * reach ) / ( 2 * reach );
	const thigh = line.clone().multiplyScalar( along );
	if ( pole.lengthSq() > 1e-16 ) thigh.addScaledVector( pole.normalize(), Math.sqrt( Math.max( 0, a * a - along * along ) ) );
	const shin = line.multiplyScalar( reach ).sub( thigh );
	return [ new Quaternion().setFromUnitVectors( upper.normalize(), thigh.normalize() ), new Quaternion().setFromUnitVectors( lower.normalize(), shin.normalize() ) ];

}

// How far each foot has to move, frame by frame, to stay where it lands. Slip
// is spread evenly over a step, and the change from one step to the next
// happens while the foot is in the air.
function footShifts( points, contacts, limit, fps ) {

	const count = contacts.length, shifts = Array.from( { length: count }, () => new Vector3() ), steps = [];
	for ( let i = 0; i < count; i ++ ) {

		if ( ! contacts[ i ].length ) continue;
		const from = i, sum = new Vector3();
		for ( ; i + 1 < count && contacts[ i + 1 ].length; i ++ ) {

			// The heel hands over to the ball of the foot without a jump.
			const kind = contacts[ i + 1 ].find( kind => contacts[ i ].includes( kind ) ) ?? contacts[ i + 1 ][ 0 ];
			shifts[ i + 1 ].copy( shifts[ i ] ).sub( points[ kind ][ i + 1 ] ).add( points[ kind ][ i ] ).setY( 0 );
			sum.add( shifts[ i + 1 ] );

		}
		sum.divideScalar( i - from + 1 );
		for ( let j = from; j <= i; j ++ ) shifts[ j ].sub( sum ).clampLength( 0, limit );
		steps.push( [ from, i ] );

	}
	if ( ! steps.length ) return { shifts, steps };
	for ( let s = 0; s + 1 < steps.length; s ++ ) {

		const from = steps[ s ][ 1 ], to = steps[ s + 1 ][ 0 ];
		for ( let i = from + 1; i < to; i ++ ) shifts[ i ].lerpVectors( shifts[ from ], shifts[ to ], smooth( ( i - from ) / ( to - from ) ) );

	}
	const [ first ] = steps[ 0 ], last = steps.at( - 1 )[ 1 ];
	for ( let i = 0; i < first; i ++ ) shifts[ i ].copy( shifts[ first ] ).multiplyScalar( smooth( Math.max( 0, 1 - ( first - i ) / fps / EASE ) ) );
	for ( let i = last + 1; i < count; i ++ ) shifts[ i ].copy( shifts[ last ] ).multiplyScalar( smooth( Math.max( 0, 1 - ( i - last ) / fps / EASE ) ) );
	return { shifts, steps };

}

/**
 * Keep a figure's feet from sliding while they are on the floor, above all where phrases cross-fade.
 *
 * Reads the motion of `rig` between two scene times, finds each step in the phrases themselves, and
 * writes the leg corrections as keys on a strip of their own above them, so the motion stays as it is.
 * A strip that this wrote before for the same rig and time is replaced. `runtime` is a TimelineRuntime
 * on the scene. Edits `doc` and returns `{ strip, steps, slide: { before, after } }`, with the distance
 * the feet slide in world units.
 */
export function plantFeet( doc, rig, runtime, { start, end, id, limit = .25 } = {} ) {

	const parts = humanoidParts( rig );
	if ( ! parts ) throw new Error( 'Planting feet needs a figure with two arms and two legs, with left and right in the names of its bones.' );
	const { fps } = doc;
	const first = Math.ceil( start * fps - 1e-6 ), last = Math.floor( end * fps + 1e-6 ), count = last - first + 1;
	if ( ! ( count > 2 ) ) throw new Error( 'Choose a longer stretch of motion.' );
	const overlaps = clip => clip.plants === rig.uuid && clip.start < end - 1e-6 && clip.start + clip.duration > start + 1e-6;
	const base = { ...doc, clips: doc.clips.filter( clip => ! overlaps( clip ) ) };
	const own = base.clips.filter( clip => ! clip.mute && movesRig( base, clip, rig ) );
	const isPhrase = clip => ( clip.blend ?? 'replace' ) === 'replace' && own.includes( clip );
	const frameTime = i => Math.min( ( first + i ) / fps, end - 1e-6 );
	const sides = [ parts.l, parts.r ], kinds = [ 'ball', 'heel' ];
	const nodes = [ parts.hips, ...sides.flatMap( side => [ side.thigh, side.shin, side.foot ] ) ];
	const pointsOf = ( side, matrix ) => ( { heel: place( matrix ), ball: ( side.toe ? side.toe.position.clone() : boneTail( side.foot ).clone() ).applyMatrix4( matrix ) } );
	const read = trace => Array.from( { length: count }, ( _, i ) => trace.at( nodes, first + i ) );

	const pose = read( new MotionTrace( runtime, () => base ) );
	const legs = sides.map( ( _, s ) => {

		const [ hip, knee, ankle ] = pose[ 0 ].slice( 1 + s * 3, 4 + s * 3 ).map( place );
		return hip.distanceTo( knee ) + knee.distanceTo( ankle );

	} );
	const leg = Math.max( ...legs );

	// Which parts of each foot rest on the floor, in every phrase on its own.
	const resting = new Map();
	for ( const clip of own.filter( isPhrase ) ) {

		if ( clip.start > end || clip.start + clip.duration < start ) continue;
		const alone = { ...base, tracks: undefined, clips: base.clips.filter( other => ! own.includes( other ) || other.corrects === clip.id ).concat( { ...clip, influence: 1, fadeIn: 0, fadeOut: 0, extrapolate: 'hold' } ) };
		const from = Math.max( 0, Math.ceil( clip.start * fps - 1e-6 ) ), length = Math.max( 1, Math.floor( ( clip.start + clip.duration ) * fps - 1e-6 ) - from + 1 );
		const trace = new MotionTrace( runtime, () => alone );
		const feet = Array.from( { length }, ( _, i ) => trace.at( sides.map( side => side.foot ), from + i ).map( ( matrix, s ) => pointsOf( sides[ s ], matrix ) ) );
		const floor = Object.fromEntries( kinds.map( kind => {

			const heights = feet.flatMap( pair => pair.map( points => points[ kind ].y ) ).sort( ( a, b ) => a - b );
			return [ kind, heights[ Math.floor( heights.length * .05 ) ] ];

		} ) );
		resting.set( clip.id, { from, sides: sides.map( ( _, s ) => Object.fromEntries( kinds.map( kind => [ kind, restingFrames( feet.map( pair => pair[ s ][ kind ] ), floor[ kind ], leg, fps ) ] ) ) ) } );

	}

	// In a cross-fade the phrase that shows more decides.
	const contacts = sides.map( () => [] );
	for ( let i = 0; i < count; i ++ ) {

		const shares = sides.map( () => ( { ball: 0, heel: 0 } ) );
		for ( const { clip, weight } of activeStrips( base, frameTime( i ) ) ) {

			const rests = resting.get( clip.id );
			if ( ! rests ) continue;
			shares.forEach( ( share, s ) => { for ( const kind of kinds ) {

				const list = rests.sides[ s ][ kind ];
				share[ kind ] += ( ( list[ Math.max( 0, Math.min( list.length - 1, first + i - rests.from ) ) ] ? 1 : 0 ) - share[ kind ] ) * weight;

			} } );

		}
		shares.forEach( ( share, s ) => contacts[ s ].push( kinds.filter( kind => share[ kind ] > .5 ) ) );

	}
	const feet = sides.map( ( side, s ) => {

		const list = pose.map( matrices => pointsOf( side, matrices[ 3 + s * 3 ] ) );
		return Object.fromEntries( kinds.map( kind => [ kind, list.map( points => points[ kind ] ) ] ) );

	} );
	const plans = sides.map( ( _, s ) => footShifts( feet[ s ], contacts[ s ], limit * leg, fps ) );

	// Lower the hips where a leg would have to stretch, a little ahead of time.
	const needed = pose.map( ( matrices, i ) => Math.max( 0, ...sides.map( ( _, s ) => {

		const [ hip, , ankle ] = matrices.slice( 1 + s * 3, 4 + s * 3 ).map( place );
		const reach = Math.max( legs[ s ] * .998, hip.distanceTo( ankle ) ), target = ankle.add( plans[ s ].shifts[ i ] );
		const flat = Math.hypot( target.x - hip.x, target.z - hip.z );
		return hip.y - target.y - Math.sqrt( Math.max( 0, reach * reach - flat * flat ) );

	} ) ) );
	const window = Math.max( 1, Math.round( fps * .15 ) );
	const around = ( list, i, change ) => change( list.slice( Math.max( 0, i - window ), i + window + 1 ) );
	const held = needed.map( ( _, i ) => Math.min( leg * .1, around( needed, i, list => Math.max( ...list ) ) ) );
	const drops = held.map( ( _, i ) => around( held, i, list => list.reduce( ( a, b ) => a + b ) / list.length ) );

	const turns = new Map( nodes.map( node => [ node, [] ] ) ), slide = { before: 0, after: 0 };
	const previous = [];
	pose.forEach( ( matrices, i ) => sides.forEach( ( side, s ) => {

		const [ thigh, shin, foot ] = matrices.slice( 1 + s * 3, 4 + s * 3 );
		const down = new Vector3( 0, - drops[ i ], 0 ), hip = place( thigh ).add( down ), knee = place( shin ).add( down ), ankle = place( foot ).add( down );
		const target = place( foot ).add( plans[ s ].shifts[ i ] );
		const [ a, b ] = bendLeg( hip, knee, ankle, target );
		const about = ( matrix, change ) => {

			const own = turn( matrix.clone() );
			return own.clone().invert().multiply( change ).multiply( own ).normalize().toArray();

		};
		turns.get( side.thigh ).push( about( thigh, a ) );
		turns.get( side.shin ).push( about( shin, a.clone().invert().multiply( b ) ) );
		turns.get( side.foot ).push( about( foot, b.clone().invert() ) );
		// How far the foot slides, before and after.
		const reached = knee.clone().sub( hip ).applyQuaternion( a ).add( ankle.clone().sub( knee ).applyQuaternion( b ) ).add( hip ).sub( place( foot ) );
		const last = previous[ s ], kind = i && contacts[ s ][ i ].find( kind => contacts[ s ][ i - 1 ].includes( kind ) );
		if ( kind ) {

			const move = feet[ s ][ kind ][ i ].clone().sub( feet[ s ][ kind ][ i - 1 ] );
			slide.before += Math.hypot( move.x, move.z );
			move.add( reached ).sub( last );
			slide.after += Math.hypot( move.x, move.z );

		}
		previous[ s ] = reached;

	} ) );

	const times = pose.map( ( _, i ) => i / fps ), tracks = [];
	const write = ( bone, property, values, tolerance ) => {

		const quaternion = property === 'quaternion', still = quaternion ? [ 0, 0, 0, 1 ] : [ 0, 0, 0 ];
		// Keep neighbors on one side, so that they blend the short way.
		if ( quaternion ) values = values.map( value => value[ 3 ] < 0 ? value.map( part => - part ) : value );
		if ( values.every( value => Math.hypot( ...value.map( ( part, j ) => part - still[ j ] ) ) < tolerance / 2 ) ) return;
		tracks.push( { target: { kind: 'bone', object: rig.uuid, bone: bone.name, boneId: bone.uuid, property },
			keys: reduceSamples( times, values, tolerance, quaternion ).map( i => ( { time: times[ i ], value: values[ i ], interpolation: 'linear' } ) ) } );

	};
	for ( const side of sides ) for ( const part of [ 'thigh', 'shin', 'foot' ] ) write( side[ part ], 'quaternion', turns.get( side[ part ] ), .0015 );
	const above = new MotionTrace( runtime, () => base );
	const lowered = drops.map( ( drop, i ) => {

		const matrix = above.at( [ parts.hips.parent ], first + i )[ 0 ].clone().setPosition( 0, 0, 0 ).invert();
		return boneFromLocal( parts.hips, 'location', new Vector3( 0, - drop, 0 ).applyMatrix4( matrix ).toArray(), true );

	} );
	const most = Math.max( ...drops );
	if ( most > leg * .0005 ) write( parts.hips, 'location', lowered, Math.max( ...lowered.map( value => Math.hypot( ...value ) ) ) / most * leg * .0005 );

	const steps = plans.reduce( ( sum, plan ) => sum + plan.steps.length, 0 );
	doc.clips = doc.clips.filter( clip => ! overlaps( clip ) );
	if ( ! tracks.length ) return { strip: undefined, steps, slide };
	const strip = { id, name: 'Planted feet', plants: rig.uuid, start: first / fps, duration: ( count - 1 ) / fps, layer: Math.max( ...own.map( clip => clip.layer ?? 0 ) ) + 1, blend: 'combine', tracks };
	doc.clips.push( strip );
	return { strip, steps, slide };

}

/** plantFeet() over the time that some strips cover, once for each figure they move. makeId names the new strips. */
export function plantStrips( doc, ids, runtime, makeId, options ) {

	const spans = new Map();
	for ( const clip of ids.map( id => findStrip( doc, id ) ) ) {

		if ( clip.plants || ( clip.blend ?? 'replace' ) !== 'replace' ) continue;
		let rig = runtime.context.object( stripPerformer( doc, clip ) );
		if ( rig && ! isArmature( rig ) ) rig.traverse( object => { if ( isArmature( object ) && ! isArmature( rig ) ) rig = object; } );
		if ( ! rig || ! isArmature( rig ) ) continue;
		const span = spans.get( rig ) ?? { start: Infinity, end: 0 };
		spans.set( rig, { start: Math.min( span.start, clip.start ), end: Math.max( span.end, clip.start + clip.duration ) } );

	}
	return [ ...spans ].map( ( [ rig, span ] ) => ( { object: rig.uuid, ...plantFeet( doc, rig, runtime, { ...options, ...span, id: makeId() } ) } ) );

}
