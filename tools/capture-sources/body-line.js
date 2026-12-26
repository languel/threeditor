// Draws the figure as one line in space.
// The line runs once around the body: from the neck out along an arm, back under
// it, down a leg and up the other. It reads only where the bones of this rig are,
// so a live body, a take, or your own keys all draw. Speed throws the line off the
// limb and warms its colour. Earlier lines stay behind where the body was.
// @param looseness = 0.5 (0..1)
// @param weight = 0.5 (0..1)
// @param volume = 0.6 (0..1)
// @param traces = 0.65 (0..1)
// @param floor = 0.6 (0..1)
// @param circles = true
// @label looseness = "Looseness"
// @label weight = "Line weight"
// @label volume = "Volume"
// @label traces = "Earlier lines"
// @label floor = "Floor marks"
// @label circles = "Circling camera"
const rig = this;
const V = THREE.Vector3;
const CHALK = new THREE.Color( 0xf1e7d6 ), WARM = new THREE.Color( 0xff6a3d ), COOL = new THREE.Color( 0x6fb7c4 ), DUST = new THREE.Color( 0xa79f92 );
const MAX = 9000; // points in all the strokes of one frame
const STEPS = 6; // points between two places the line passes through
const HEAD = true; // false where something else draws the head

// @include marks.js

// --- The body ----------------------------------------------------------------

const bone = Object.fromEntries( rig.getObjectsByProperty( 'isBone', true ).map( bone => [ bone.name, bone ] ) );
const tip = bone => bone.userData.armatureBone.length;
// Places on the body: a bone, and how far along it.
const places = {
	crown: [ 'Head', 1 ], brow: [ 'Head', .62 ], jaw: [ 'Head', .1 ], neck: [ 'Neck', .3 ], chest: [ 'Chest', .5 ], waist: [ 'Spine', .35 ], pelvis: [ 'Hips', .3 ]
};
for ( const side of [ '.L', '.R' ] ) Object.assign( places, {
	[ 'shoulder' + side ]: [ 'UpperArm' + side, 0 ], [ 'arm' + side ]: [ 'UpperArm' + side, .5 ], [ 'elbow' + side ]: [ 'Forearm' + side, 0 ], [ 'forearm' + side ]: [ 'Forearm' + side, .35 ],
	[ 'wrist' + side ]: [ 'Hand' + side, 0 ], [ 'hand' + side ]: [ 'Hand' + side, .5 ], [ 'fingers' + side ]: [ 'Hand' + side, 1.15 ],
	[ 'hip' + side ]: [ 'Thigh' + side, 0 ], [ 'thigh' + side ]: [ 'Thigh' + side, .4 ], [ 'knee' + side ]: [ 'Shin' + side, 0 ], [ 'calf' + side ]: [ 'Shin' + side, .3 ],
	[ 'ankle' + side ]: [ 'Foot' + side, 0 ], [ 'ball' + side ]: [ 'Foot' + side, .7 ], [ 'toe' + side ]: [ 'Foot' + side, 1.1 ]
} );
// Where each place on the body is now and was last frame, and how fast it moves.
/** @type {Record<string, any>} */
const at = {};
const lens = /** @type {import('three').PerspectiveCamera} */ ( camera );
/** @type {Record<string, any>} */
const before = {};
/** @type {Record<string, number>} */
const speed = {};
for ( const name in places ) { at[ name ] = new V(); before[ name ] = new V(); speed[ name ] = 0; }
let first = true;

function look( delta ) {

	for ( const [ name, [ part, along ] ] of Object.entries( places ) ) {

		before[ name ].copy( at[ name ] );
		at[ name ].set( 0, tip( bone[ part ] ) * along, 0 ).applyMatrix4( bone[ part ].matrixWorld );
		const now = first || ! delta ? 0 : Math.min( 6, at[ name ].distanceTo( before[ name ] ) / delta );
		speed[ name ] += ( now - speed[ name ] ) * ( 1 - Math.exp( - ( delta || 0 ) / .08 ) );

	}
	first = false;

}

// --- The line ----------------------------------------------------------------

const eye = new V(), view = new V(), point = new V(), a = new V(), b = new V(), c = new V(), d = new V(), side = new V();

// The outline, walked with the body always on the same hand. The number is how far
// the line keeps from the bone, in metres.
const outline = [
	[ 'neck', .05, 1 ],
	[ 'shoulder.L', .05 ], [ 'arm.L', .055 ], [ 'elbow.L', .042 ], [ 'forearm.L', .05 ], [ 'wrist.L', .028 ], [ 'hand.L', .04 ], [ 'fingers.L', .012 ],
	[ 'hand.L', - .035 ], [ 'wrist.L', - .025 ], [ 'forearm.L', - .042 ], [ 'elbow.L', - .036 ], [ 'arm.L', - .055 ],
	[ 'chest', .15, 1 ], [ 'waist', .115, 1 ], [ 'pelvis', .16, 1 ],
	[ 'thigh.L', .085 ], [ 'knee.L', .055 ], [ 'calf.L', .06 ], [ 'ankle.L', .035 ], [ 'ball.L', .035 ], [ 'toe.L', .01 ],
	[ 'ankle.L', - .04 ], [ 'calf.L', - .055 ], [ 'knee.L', - .05 ], [ 'thigh.L', - .075 ],
	[ 'thigh.R', .075 ], [ 'knee.R', .05 ], [ 'calf.R', .055 ], [ 'ankle.R', .04 ], [ 'toe.R', .01 ],
	[ 'ball.R', - .035 ], [ 'ankle.R', - .035 ], [ 'calf.R', - .06 ], [ 'knee.R', - .055 ], [ 'thigh.R', - .085 ],
	[ 'pelvis', - .16, 1 ], [ 'waist', - .115, 1 ], [ 'chest', - .15, 1 ],
	[ 'arm.R', .055 ], [ 'elbow.R', .036 ], [ 'forearm.R', .042 ], [ 'wrist.R', .025 ], [ 'hand.R', .035 ], [ 'fingers.R', .012 ],
	[ 'hand.R', - .04 ], [ 'wrist.R', - .028 ], [ 'forearm.R', - .05 ], [ 'elbow.R', - .042 ], [ 'arm.R', - .055 ], [ 'shoulder.R', - .05 ],
	[ 'neck', - .05, 1 ]
];
// The way a limb runs at each place.
const run = name => {

	const [ part ] = places[ name ];
	return side.set( 0, 1, 0 ).transformDirection( bone[ part ].matrixWorld );

};
let facing = 1;

function edge( [ name, reach, trunk ], seed, n, target, more ) {

	const loose = params.looseness * more, quick = Math.min( 1, speed[ name ] / 3 );
	target.copy( at[ name ] );
	const away = reach * ( 1 + loose * ( .35 * wave( n * 1.7, seed ) + quick * .9 ) );
	// Left and right swap in the picture as the figure turns its back. Bones of the trunk run up, limbs down.
	const across = run( name ).cross( view ).normalize(), swap = clamp( facing * 4, - 1, 1 );
	target.addScaledVector( across, away * swap * ( trunk ? .6 + .4 * Math.abs( facing ) : - 1 ) );
	target.x += wave( n * 2.3, seed + 3 ) * .022 * loose;
	target.y += wave( n * 2.1, seed + 4 ) * .022 * loose;
	return quick;

}
// The head: more than once around, the way a hand finds an oval.
function oval( nodes, seed, from, turns ) {

	run( 'brow' ).toArray( axis );
	u.fromArray( axis ).cross( view ).normalize();
	const quick = Math.min( 1, speed.brow / 3 ), total = Math.round( Math.abs( turns ) * 9 );
	for ( let i = 0; i <= total; i ++ ) {

		const angle = from + i / total * turns * Math.PI * 2, r = 1 + wave( i * .9, seed ) * .13 * ( .4 + params.looseness );
		point.lerpVectors( at.jaw, at.crown, .5 + .52 * Math.sin( angle ) * r ).addScaledVector( u, Math.cos( angle ) * ( .082 + .014 * Math.sin( angle ) ) * r );
		nodes.push( point.x, point.y, point.z, quick );

	}

}
const axis = [];

function body( seed, boil, loose = 1 ) {

	const nodes = [], swap = facing < 0 ? Math.PI : 0;
	if ( HEAD ) oval( nodes, seed, 2.2 + swap, - 1.65 );
	( HEAD ? outline : [ [ 'jaw', .045, 1 ], ...outline, [ 'jaw', - .045, 1 ] ] ).forEach( ( entry, n ) => {

		const quick = edge( entry, seed, n, point, loose );
		nodes.push( point.x, point.y, point.z, quick );

	} );
	if ( HEAD ) oval( nodes, seed + 5, 3.9 - swap, - .55 );
	const count = nodes.length / 4, line = [], base = ( .005 + .014 * params.weight ) * ( loose > 1 ? .55 : 1 );
	let along = 0;
	for ( let i = 0; i < count - 1; i ++ ) {

		const pick = n => clamp( n, 0, count - 1 ) * 4;
		const p = pick( i - 1 ), q = pick( i ), r = pick( i + 1 ), s = pick( i + 2 );
		a.fromArray( nodes, p ); b.fromArray( nodes, q ); c.fromArray( nodes, r ); d.fromArray( nodes, s );
		const length = b.distanceTo( c ), limit = length * 1.1;
		for ( let k = 0; k < STEPS; k ++ ) {

			const t = k / STEPS, t2 = t * t, t3 = t2 * t;
			for ( const axis of [ 'x', 'y', 'z' ] ) {

				const m0 = clamp( ( c[ axis ] - a[ axis ] ) * .45, - limit, limit ), m1 = clamp( ( d[ axis ] - b[ axis ] ) * .45, - limit, limit );
				point[ axis ] = ( 2 * t3 - 3 * t2 + 1 ) * b[ axis ] + ( t3 - 2 * t2 + t ) * m0 + ( 3 * t2 - 2 * t3 ) * c[ axis ] + ( t3 - t2 ) * m1;

			}
			along += length / STEPS;
			const quick = nodes[ q + 3 ] * ( 1 - t ) + nodes[ r + 3 ] * t;
			const tremble = .003 + quick * .012 * params.looseness;
			point.x += wave( along * 9, boil + 3 ) * tremble;
			point.y += wave( along * 8, boil + 4 ) * tremble;
			const press = .85 + .95 * wave( along * 2.6, seed + 7 ) + quick * .9;
			const lift = clamp( ( wave( along * 2.3, seed + 9 ) + 1.3 ) * 4 );
			line.push( point.x, point.y, point.z, base * clamp( press, .16, 2.4 ) * ( .4 + .6 * lift ), lift, quick );

		}

	}
	return line;

}

// The line in pieces, so that its colour can follow the speed of each part.
const color = new THREE.Color(), piece = [];
function stroke( line, tint, alpha, dry, seed, thin = 1 ) {

	const span = 6 * STEPS, count = line.length / 6;
	for ( let from = 0; from < count - 1; from += span ) {

		piece.length = 0;
		let quick = 0;
		const to = Math.min( count, from + span + 1 );
		for ( let i = from; i < to; i ++ ) {

			const o = i * 6;
			piece.push( line[ o ], line[ o + 1 ], line[ o + 2 ], line[ o + 3 ] * thin, line[ o + 4 ] );
			quick += line[ o + 5 ];

		}
		lay( piece, color.copy( tint ).lerp( WARM, clamp( quick / ( to - from ) * 1.3 ) ), alpha, dry, seed );

	}

}

// Loose rings around the ribs, hips and limbs: true circles in space, so they open and close as the body turns.
const u = new V(), w = new V();
function coil( from, to, r0, r1, turns, seed, tint, alpha ) {

	a.copy( at[ from ] ); b.copy( at[ to ] );
	c.subVectors( b, a ).normalize();
	u.crossVectors( c, view ).normalize(); w.crossVectors( c, u );
	const total = Math.ceil( turns * 14 ), points = [];
	for ( let i = 0; i <= total; i ++ ) {

		const t = i / total, angle = t * turns * Math.PI * 2 + seed, r = ( r0 + ( r1 - r0 ) * t ) * ( 1 + params.looseness * .3 * wave( t * turns * 2, seed ) );
		point.lerpVectors( a, b, t ).addScaledVector( u, Math.cos( angle ) * r ).addScaledVector( w, Math.sin( angle ) * r );
		points.push( point.x, point.y, point.z, .004 + .006 * params.weight * ( .5 + .5 * Math.sin( angle ) ), .6 + .4 * Math.sin( angle ) );

	}
	lay( points, tint, alpha, .6, seed );

}

// --- The floor ---------------------------------------------------------------

const steps = [ 'ball.L', 'ball.R' ].map( name => ( { name, trail: /** @type {any[]} */ ( [] ) } ) );
let ground = Infinity;

function floorMarks( time ) {

	ground = Math.min( ground, at[ 'ball.L' ].y, at[ 'ball.R' ].y );
	for ( const step of steps ) {

		const p = at[ step.name ], last = step.trail.at( - 1 );
		const down = clamp( 1 - ( p.y - ground ) / .06 );
		if ( ! last || Math.hypot( p.x - last.x, p.z - last.z ) > .025 ) step.trail.push( { x: p.x, z: p.z, down, time } );
		while ( step.trail.length > 160 || step.trail.length && time - step.trail[ 0 ].time > 9 ) step.trail.shift();
		const points = step.trail.flatMap( mark => [ mark.x, ground, mark.z, .012 + .03 * mark.down, mark.down * clamp( ( 9 - time + mark.time ) / 5 ) ] );
		if ( points.length > 5 ) lay( points, DUST, params.floor * .7, .85, step.name === 'ball.L' ? 3 : 8 );

	}

}

// --- Camera --------------------------------------------------------------------

const aim = new V( 0, .9, 0 ), corner = new V(), turned = new THREE.Quaternion(), upright = new V( 0, 1, 0 );
let far = 0;

// Circles slowly, and steps back only as far as the figure needs.
function frame( time, delta ) {

	if ( ! params.circles || ! lens.isPerspectiveCamera ) return;
	const half = Math.tan( lens.fov * Math.PI / 360 ), sway = .5 * Math.sin( time * .21 );
	turned.setFromAxisAngle( upright, sway );
	let wide = 0, top = - Infinity, low = Infinity;
	corner.copy( at.pelvis ).lerp( at.chest, .5 );
	const follow = far ? 1 - Math.exp( - delta / .7 ) : 1;
	aim.x += ( corner.x - aim.x ) * follow; aim.z += ( corner.z - aim.z ) * follow;
	for ( const name of [ 'crown', 'fingers.L', 'fingers.R', 'elbow.L', 'elbow.R', 'toe.L', 'toe.R', 'knee.L', 'knee.R' ] ) {

		corner.subVectors( at[ name ], aim ).applyQuaternion( turned.invert() ); turned.invert();
		wide = Math.max( wide, Math.abs( corner.x ) );
		top = Math.max( top, at[ name ].y ); low = Math.min( low, at[ name ].y );

	}
	// The lower part of the picture stays free for the floor and the controls.
	const tall = Math.max( 1.7, top - low ), need = Math.max( tall * .76 / half, ( wide + .22 ) / ( half * lens.aspect ), 1.2 / half );
	far += ( need - far ) * ( far ? 1 - Math.exp( - delta / ( need > far ? .35 : 1.4 ) ) : 1 );
	aim.y += ( low + tall * .5 - far * half * .27 - aim.y ) * follow;
	camera.position.set( 0, far * .12, far ).applyQuaternion( turned ).add( aim );
	camera.lookAt( aim );
	camera.updateMatrixWorld();

}

// --- Time -----------------------------------------------------------------------

let earlier = [], clock = 0, next = 0;

function start() { scene.add( sheet ); }

function update( event ) {

	const time = event.time / 1000, delta = clamp( event.delta / 1000, 0, .1 );
	if ( time < clock - .05 ) {

		earlier = []; next = 0; first = true;
		for ( const step of steps ) step.trail.length = 0;

	}
	clock = time;
	rig.updateWorldMatrix( true, true );
	look( delta );
	frame( time, delta );
	// Look around draws through another camera.
	eye.setFromMatrixPosition( ( player?.viewCamera ?? camera ).matrixWorld );
	view.subVectors( eye, at.chest ).normalize();
	facing = point.copy( at[ 'shoulder.L' ] ).sub( at[ 'shoulder.R' ] ).cross( a.subVectors( at.neck, at.pelvis ) ).normalize().dot( view );

	const seed = Math.floor( time * 1.5 ) % 37, boil = Math.floor( time * 8 ) % 97;
	wipe();
	if ( params.floor > .01 ) floorMarks( time );
	const line = body( seed, boil );
	if ( params.traces > .01 ) earlier.forEach( trace => {

		const age = ( time - trace.time ) / 1.6;
		if ( age < 1 ) stroke( trace.line, COOL, params.traces * .5 * ( 1 - age ) ** 1.5, .85, trace.seed, 1 + age );

	} );
	if ( params.volume > .01 ) {

		const v = params.volume * 1.1;
		coil( 'waist', 'neck', .1, .13, 3.2, seed, COOL, v );
		coil( 'pelvis', 'waist', .15, .1, 1.6, seed + 1, WARM, v * .8 );
		for ( const s of [ '.L', '.R' ] ) {

			coil( 'hip' + s, 'knee' + s, .085, .05, 2.4, seed + 2, CHALK, v * .5 );
			coil( 'knee' + s, 'ankle' + s, .055, .03, 2, seed + 3, CHALK, v * .4 );
			coil( 'shoulder' + s, 'elbow' + s, .055, .035, 1.7, seed + 4, CHALK, v * .5 );

		}

	}
	// A second, looser try at the same line, as in a quick life drawing.
	stroke( body( seed + 11, boil + 5, 2.4 ), CHALK, .25 + .4 * params.looseness, .6, seed + 6 );
	stroke( line, CHALK, .95, .25, seed );
	show();
	// Only movement leaves a line behind.
	if ( time >= next && line.length ) {

		let moved = 0;
		for ( const name in speed ) moved = Math.max( moved, speed[ name ] );
		if ( moved > .7 ) earlier = [ ...earlier, { line, seed, time } ].slice( - 6 );
		next = time + .22;

	}

}

function stop() {

	sheet.removeFromParent();
	earlier = [];

}
