// The performer: a body in metres, moved by a small set of choreographic values instead of raw joint angles.
//
// A dance is written the way a rehearsal notebook would put it: where the dancer is and which way they face, how high on
// the toes, how far the trunk bends, where each arm points. The figure works out the rest:
//
// - The feet step along the floor path by themselves, on the beat, and stay exactly where they are put until the next step.
// - The pelvis hangs from the legs, so no leg is ever stretched beyond its length.
// - Arms are pushed off the costume by its real shape, as the dancer's are.
//
// Everything is worked out from the time alone, never from the frame before: scrubbing, looping and offline rendering
// give the same picture as playing.

import { Object3D, Quaternion, Vector3 } from 'three';

const RAD = Math.PI / 180;
const clamp = ( x, a = 0, b = 1 ) => Math.min( b, Math.max( a, x ) );
const smooth = t => t * t * ( 3 - 2 * t );
const V = ( x = 0, y = 0, z = 0 ) => new Vector3( x, y, z );
const DOWN = V( 0, - 1, 0 ), UP = V( 0, 1, 0 ), FORWARD = V( 0, 0, 1 ), RIGHT = V( 1, 0, 0 );

// Proportions as parts of the body height. After the usual artist's canon; the film's dancers are of ordinary build.
export const PROPORTIONS = {
	height: 1.7, ankle: .042, shin: .24, thigh: .243, hips: .05, pelvis: .545, waist: .61, chest: .70, shoulder: .806, shoulders: .09,
	neck: .832, head: .868, upperArm: .165, foreArm: .148, foot: .1,
	ball: .06, under: .008 // from the ankle forward to the ball of the foot, and how high the joint lies there
};

// A foot on pointe. It does not stand upright like a stick: the ankle gives most of the line, the arch and the toes the rest,
// and the instep goes on where the shin ends. Degrees, read from near frames of the film.
export const POINTE = { ankle: 62, arch: 18 };

// What can be keyed, and what it is when it isn't. Angles in degrees, lengths in metres, times in seconds.
// An arm points with two angles for each part: *r is how far it is raised from hanging down (0 down, 90 level, 180 up), and
// *s is where it goes when raised (0 to its own side, 90 forward, more than 90 across the body, less than 0 back).
const arm = { ur: 16, us: 0, fr: 20, fs: 25, hr: 22, hs: 35, palm: 0 };
export const CHANNELS = {
	rise: 0, // 0 flat, 1 on the toes
	plie: 0, // how far the knees bend, 0..1
	stance: .07, // each foot's distance from the middle; less than 0 crosses them
	turnout: 25, step: .5, lift: .04, reach: 0, trail: 0, kick: 0, // seconds for a step (more than 3: the feet stay where they are), height of the free foot, how far ahead it lands, how long it stays lifted behind, how far (m) it swings out past its place before it comes down, for a strut
	hop: 0, // the whole figure above the floor, for jumps
	seen: 1, size: 1, above: 0, // for a double exposure: how much of it is there, how large it was taken, and how high in the picture
	bend: 0, lean: 0, twist: 0, // the trunk: forward, to its left side, turned to its left
	nod: 0, tilt: 0, look: 0, // the head: down, to its left shoulder, turned to its left
	...Object.fromEntries( [ 'L', 'R' ].flatMap( side => Object.entries( arm ).map( ( [ key, value ] ) => [ side + key, value ] ) ) ),
	// A leg that leaves the floor: how much of it is free (0..1), thigh and shin as for the arms.
	Lfree: 0, Ltr: 0, Lts: 90, Lkr: 0, Lpoint: 40, Rfree: 0, Rtr: 0, Rts: 90, Rkr: 0, Rpoint: 40
};
export const JOINTS = [ 'crotch', 'hips', 'waist', 'chest', 'neck', 'head', 'crown',
	'Lhip', 'Lknee', 'Lankle', 'Ltoe', 'Rhip', 'Rknee', 'Rankle', 'Rtoe',
	'Lshoulder', 'Lelbow', 'Lwrist', 'Lfingers', 'Rshoulder', 'Relbow', 'Rwrist', 'Rfingers' ];

const point = ( raise, swing, side, out ) => {

	const r = raise * RAD, s = swing * RAD, k = Math.sin( r );
	return out.set( side * k * Math.cos( s ), - Math.cos( r ), k * Math.sin( s ) );

};
// The rotation of a limb that hangs along -Y at rest, now along direction, with its front (+Z) turned towards front.
const _x = V(), _y = V(), _z = V(), _m = { elements: null }, _tip = V();
const hang = ( direction, front, out ) => {

	_y.copy( direction ).negate();
	_z.copy( front ).addScaledVector( _y, - front.dot( _y ) );
	if ( _z.lengthSq() < 1e-8 ) _z.copy( Math.abs( _y.z ) < .9 ? FORWARD : UP ).addScaledVector( _y, - ( Math.abs( _y.z ) < .9 ? _y.z : _y.y ) );
	_z.normalize();
	_x.crossVectors( _y, _z );
	return basis( _x, _y, _z, out );

};
function basis( x, y, z, out ) {

	const t = x.x + y.y + z.z;
	if ( t > 0 ) {

		const s = .5 / Math.sqrt( t + 1 );
		return out.set( ( y.z - z.y ) * s, ( z.x - x.z ) * s, ( x.y - y.x ) * s, .25 / s );

	}
	if ( x.x > y.y && x.x > z.z ) {

		const s = 2 * Math.sqrt( 1 + x.x - y.y - z.z );
		return out.set( .25 * s, ( y.x + x.y ) / s, ( z.x + x.z ) / s, ( y.z - z.y ) / s );

	}
	if ( y.y > z.z ) {

		const s = 2 * Math.sqrt( 1 + y.y - x.x - z.z );
		return out.set( ( y.x + x.y ) / s, .25 * s, ( z.y + y.z ) / s, ( z.x - x.z ) / s );

	}
	const s = 2 * Math.sqrt( 1 + z.z - x.x - y.y );
	return out.set( ( z.x + x.z ) / s, ( z.y + y.z ) / s, .25 * s, ( x.y - y.x ) / s );

}

// The balls that stand for the arm when it meets the costume: between two joints, at a place 0..1, with a radius.
// A hand and forearm with flesh on them: they keep clear of folds and edges.
const HAND = [ [ 'wrist', 'fingers', 1.05, .03 ], [ 'wrist', 'fingers', .5, .045 ], [ 'wrist', 'fingers', 0, .036 ], [ 'elbow', 'wrist', .5, .044 ], [ 'elbow', 'wrist', 0, .05 ] ];
const PROBES = [ [ 'wrist', 'fingers', 1, .016 ], [ 'wrist', 'fingers', .45, .026 ], [ 'wrist', 'fingers', 0, .03 ], [ 'elbow', 'wrist', .5, .036 ], [ 'elbow', 'wrist', 0, .044 ] ];

export class Figure extends Object3D {

	// score: { start, end, sample( time ) => { x, z, turn, ...channels } }, turn in degrees and never wrapped.
	constructor( { proportions = {}, limits = {}, hipShare = .45, pointe = false, bodied = false, ahead = 0, colliders = [], probes = bodied ? HAND : PROBES, ground = () => 0 } = {} ) {

		super();
		const p = { ...PROPORTIONS, ...proportions }, H = p.height;
		this.size = Object.fromEntries( Object.entries( p ).map( ( [ key, value ] ) => [ key, key === 'height' ? value : value * H ] ) );
		Object.assign( this, { limits, hipShare, pointe, bodied, ahead, colliders, probes, ground } );
		this.joints = {};
		for ( const name of JOINTS ) this.joints[ name ] = this.add2( name );
		this.score = null;
		this.steps = null;

	}

	add2( name ) {

		const joint = new Object3D();
		joint.name = name;
		this.add( joint );
		return joint;

	}

	// --- Steps ---------------------------------------------------------------

	perform( score ) {

		this.score = score;
		this.steps = this.planSteps();
		this.heights = null;
		if ( this.bodied ) this.heights = this.planHeights();

	}

	// How high the hips are, thirty times a second, with every jolt of the steps taken out: the knees give before it comes and
	// straighten after it. Never higher than the legs reach.
	planHeights() {

		const { start, end } = this.score, count = Math.ceil( ( end - start ) * 30 ) + 1, raw = Float32Array.from( { length: count }, ( _, i ) => { this.pose( Math.min( end - 1e-3, start + i / 30 ) ); return this.standing; } );
		const over = ( list, reach, by ) => list.map( ( _, i ) => { let out = null; for ( let k = - reach; k <= reach; k ++ ) out = by( out, list[ clamp( i + k, 0, count - 1 ) ], k ); return out; } );
		const low = over( raw, 2, ( out, h ) => out === null ? h : Math.min( out, h ) );
		return { start, values: over( low, 4, ( out, h, k ) => ( out ?? 0 ) + h * [ .2, .175, .125, .07, .03 ][ Math.abs( k ) ] ) };

	}

	// Where each foot stands and when it moves, for the whole dance at once.
	planSteps() {

		const { score } = this, plan = { L: [], R: [] };
		const foot = ( c, side ) => {

			const s = side === 'L' ? 1 : - 1, yaw = c.turn * RAD, out = s * c.stance, ahead = ( side === 'L' ? .5 : - .5 ) * ( c.stance < .03 ? .09 : 0 ) + this.ahead;
			return { x: c.x + Math.cos( yaw ) * out + Math.sin( yaw ) * ahead,
				z: c.z - Math.sin( yaw ) * out + Math.cos( yaw ) * ahead, yaw: c.turn + s * c.turnout, rise: c.rise };

		};
		const first = score.sample( score.start );
		for ( const side of [ 'L', 'R' ] ) {

			const spot = foot( first, side );
			if ( side === 'R' ) this.keepApart( side, spot, plan.L[ 0 ], first.turn );
			plan[ side ].push( { from: - Infinity, to: - Infinity, ...spot } );

		}
		let side = 'L';
		const cuts = this.cuts();
		for ( let time = score.start; time < score.end; ) {

			// At a cut the dancer simply stands somewhere else.
			if ( cuts.length && cuts[ 0 ].arrives <= time + Math.min( .5, score.sample( time ).step ) ) {

				time = cuts.shift().arrives;
				for ( const one of [ 'L', 'R' ] ) plan[ one ].push( { from: time - 1e-4, to: time, ...foot( score.sample( time + .003 ), one ) } );

			}

			const now = score.sample( time ), step = Math.max( .08, now.step );
			// Feet that stay rooted while the body turns above them.
			if ( step > 3 ) { time += .1; continue; }
			// No step looks beyond a cut.
			const then = score.sample( Math.min( score.end, ( cuts[ 0 ]?.leaves ?? Infinity ) - 3e-3, time + step * ( 1.5 + now.reach ) ) ), wanted = this.keepApart( side, foot( then, side ), plan[ side === 'L' ? 'R' : 'L' ].at( - 1 ), then.turn ), stands = plan[ side ].at( - 1 );
			const free = score.sample( time + step / 2 )[ side + 'free' ] > .02;
			const moved = Math.hypot( wanted.x - stands.x, wanted.z - stands.z ), turned = Math.abs( wanted.yaw - stands.yaw );
			if ( free || moved > .012 || turned > 5 ) {

				// A free leg comes down where it is needed when it is free no longer.
				if ( ! free ) plan[ side ].push( { from: time, to: time + step * .92, ...wanted } );
				else if ( score.sample( time + step * 1.5 )[ side + 'free' ] <= .02 ) plan[ side ].push( { from: time, to: time + step * .92, ...wanted } );

			}
			side = side === 'L' ? 'R' : 'L';
			time += step;

		}
		return plan;

	}

	// Legs with flesh on them do not pass through one another. The ankle of a foot that is put down stays on its own side of the
	// other, close by only when one foot is well before the other.
	keepApart( side, spot, other, turn ) {

		if ( ! this.bodied ) return spot;
		const s = side === 'L' ? 1 : - 1, cos = Math.cos( turn * RAD ), sin = Math.sin( turn * RAD );
		const at = ( { x, z, yaw, rise = 0 }, out ) => this.ankle( { turn: yaw, pitch: rise * ( this.pointe ? POINTE.ankle : 42 ) * RAD, arch: this.pointe ? rise * POINTE.arch * RAD : 0, lx: x, lz: z, y: 0, floor: 0 }, out ), a = at( spot, _a ), b = at( other, _b );
		const dx = a.x - b.x, dz = a.z - b.z, beside = s * ( dx * cos - dz * sin ), before = Math.abs( dx * sin + dz * cos );
		const need = .088 - .080 * smooth( clamp( ( before - .04 ) / .085 ) ), more = Math.max( 0, need - beside ) * s;
		spot.x += cos * more;
		spot.z -= sin * more;
		return spot;

	}

	// Times at which the path jumps.
	cuts() {

		const { score } = this, out = [], far = ( a, b ) => { const p = score.sample( a ), q = score.sample( b ); return Math.hypot( p.x - q.x, p.z - q.z ); };
		for ( let t = score.start; t < score.end; t += .05 ) {

			if ( far( t, t + .05 ) < .2 ) continue;
			let a = t, b = t + .05;
			while ( b - a > 1e-4 ) { const m = ( a + b ) / 2; if ( far( a, m ) > far( m, b ) ) b = m; else a = m; }
			// The last moment in the old place and the first in the new one.
			while ( far( b, b + .003 ) > .01 ) b += 1e-4;
			while ( far( a - .003, a ) > .01 ) a -= 1e-4;
			if ( out.length && out.at( - 1 ).arrives >= a ) out.pop();
			out.push( { leaves: a, arrives: b } );

		}
		return out;

	}

	// The foot at a time: { x, z, y, yaw, air } with air 0 while it stands.
	footAt( side, time, { lift, trail, kick }, out ) {

		const plan = this.steps[ side ];
		let i = plan.length - 1;
		while ( i > 0 && plan[ i ].from > time ) i --;
		const to = plan[ i ], from = plan[ Math.max( 0, i - 1 ) ];
		const t = to.from === - Infinity ? 1 : clamp( ( time - to.from ) / ( to.to - to.from ) ), late = .45 * trail, e = smooth( clamp( ( t - late ) / ( 1 - late ) ) );
		out.x = from.x + ( to.x - from.x ) * e;
		out.z = from.z + ( to.z - from.z ) * e;
		out.yaw = from.yaw + ( to.yaw - from.yaw ) * e;
		out.air = t < 1 ? Math.sin( Math.PI * t ) : 0;
		out.phase = t;
		const far = Math.hypot( to.x - from.x, to.z - from.z );
		const high = trail > 0 && t < 1 ? Math.sin( Math.PI * t ** ( 1 - .4 * trail ) ) : out.air;
		out.y = lift * high * high * clamp( .35 + far * 2 );
		if ( kick > 0 && t < 1 && far > .05 ) {

			// The straight leg goes out ahead, along the way the step goes, and comes back to its place.
			const swing = Math.sin( Math.PI * clamp( ( t - .12 ) / .88 ) ) ** 2 * kick * clamp( far * 3 ), way = swing / far;
			out.x += ( to.x - from.x ) * way;
			out.z += ( to.z - from.z ) * way;
			out.y += swing * .22;

		}
		out.push = t < 1 ? Math.sin( Math.PI * Math.min( 1, t * 1.6 ) ) * clamp( far * 2.2 ) : 0; // the heel leaves first
		const low = this.ground( from.x, from.z, time ), above = this.ground( to.x, to.z, time );
		out.floor = low + ( above - low ) * smooth( clamp( ( above < low ? t - .35 : t ) * 1.5 ) );
		return out;

	}

	// What a body does without being told. None of it changes a step or a pose of the score; it is how a dancer arrives in one.
	enliven( c, time ) {

		const { score } = this, before = back => score.sample( Math.max( score.start, time - back ) ), near = before( .05 ), late = before( .11 );
		for ( const side of [ 'L', 'R' ] ) {

			// An arm moves from the shoulder; forearm and hand follow, the hand last, trailing a little against the way it goes.
			for ( const key of [ 'fr', 'fs' ] ) c[ side + key ] = near[ side + key ];
			for ( const key of [ 'hr', 'hs', 'palm' ] ) c[ side + key ] = late[ side + key ];

		}
		// Breath, slower at rest than in the dance, and quite small: the ribs lift, the shoulders with them, the hands float.
		const slow = Math.sin( time * 1.55 ) + .25 * Math.sin( time * 2.37 + 1 );
		c.breath = slow;
		c.bend -= slow * .35;
		c.nod += .3 * Math.sin( time * 1.55 - .8 );
		for ( const side of [ 'L', 'R' ] ) { c[ side + 'ur' ] += slow * .7; c[ side + 'fr' ] += .9 * Math.sin( time * 1.55 - .4 ); c[ side + 'hr' ] += 1.4 * Math.sin( time * 1.55 - .9 ); }
		// The weight goes over the leg that stands, a moment before the other leaves the floor, and the trunk answers it.
		let over = 0;
		for ( const [ ahead, share ] of [ [ - .14, .1 ], [ - .06, .2 ], [ .02, .25 ], [ .10, .25 ], [ .18, .2 ] ] ) { const near_ = score.sample( clamp( time + ahead, score.start, score.end - 1e-3 ) ); over += share * ( smooth( clamp( near_.Rfree ) ) - smooth( clamp( near_.Lfree ) ) ); }
		c.sway = over * .035;
		c.lean += over * 1.6;
		c.tilt -= over * 1.2;
		// The head comes to its place a little after the eyes.
		c.look = near.look;

	}

	// --- Pose ----------------------------------------------------------------

	pose( time ) {

		const c = this.score.sample( time ), { joints: j, size } = this, { limits } = this;
		if ( this.bodied ) this.enliven( c, time );
		for ( const key in limits ) if ( key in c ) c[ key ] = clamp( c[ key ], ...limits[ key ] );
		this.state = c;
		this.position.set( c.x, 0, c.z );
		this.rotation.set( 0, c.turn * RAD, 0 );
		const cos = Math.cos( c.turn * RAD ), sin = Math.sin( c.turn * RAD );

		// Feet, in the figure's own space.
		const feet = this.feet ??= { L: { target: V(), toe: V(), heel: V() }, R: { target: V(), toe: V(), heel: V() } };
		for ( const side of [ 'L', 'R' ] ) {

			const f = this.footAt( side, time, c, feet[ side ] );
			// Passing the other leg, the foot swings a little out around it.
			if ( this.bodied && f.air > 0 ) { f.rise = c.rise; this.keepApart( side, f, Object.assign( _pass, this.footAt( side === 'L' ? 'R' : 'L', time, c, _pass ), { rise: c.rise } ), c.turn ); }
			const dx = f.x - c.x, dz = f.z - c.z;
			f.lx = dx * cos - dz * sin;
			f.lz = dx * sin + dz * cos;
			f.turn = f.yaw - c.turn;
			const free = smooth( clamp( c[ side + 'free' ] ) );
			f.free = free;
			// On the toes the foot stands nearly upright on its tip; a shoe without a block stops at the ball.
			f.pitch = ( c.rise * ( this.pointe ? POINTE.ankle : 42 ) + ( 1 - c.rise ) * f.push * 32 ) * RAD;
			// How much further the toes point than the foot; below 0 they stay flat while the heel leaves the floor.
			f.arch = this.pointe ? ( c.rise * POINTE.arch - ( 1 - c.rise ) * f.push * 32 ) * RAD : 0;
			this.ankle( f, f.target );

		}

		// The trunk. The pelvis takes its share of a bend, and the hips go back to keep the weight over the feet.
		const pelvis = j.hips, hipBend = c.bend * this.hipShare, hipLean = c.lean * this.hipShare;
		turnOf( pelvis.quaternion, 0, hipBend, hipLean );
		pelvis.position.set( - Math.sin( hipLean * RAD ) * - .1 + ( c.sway ?? 0 ), 0, - Math.sin( hipBend * RAD ) * .15 );
		// Halfway between the feet, as far as the path has not said so already.
		let height = Infinity;
		const legs = size.thigh + size.shin;
		for ( const side of [ 'L', 'R' ] ) {

			const f = feet[ side ], s = side === 'L' ? 1 : - 1;
			const hip = _a.set( s * size.hips, - ( size.pelvis - size.ankle - legs ) - .0, 0 ).applyQuaternion( pelvis.quaternion ).add( pelvis.position );
			f.hipOffset = f.hipOffset ?? V();
			f.hipOffset.copy( hip );
			const flat = Math.min( legs * .9, Math.hypot( f.target.x - hip.x, f.target.z - hip.z ) );
			const free = Math.max( f.free, f.air * .9 );
			const reach = legs * ( .9985 - c.plie * .32 );
			const top = f.target.y + Math.sqrt( Math.max( .01, reach * reach - flat * flat ) ) - hip.y;
			f.top = top + free * free * .12;
			// A dancer keeps the height of the hips from step to step: a foot that carries nothing neither lifts nor lowers them.
			if ( this.bodied ) f.top += ( f.target.y - f.y + reach - hip.y - f.top ) * smooth( free );
			height = height === Infinity ? f.top : smoothLow( height, f.top, this.bodied ? .01 : .03 );

		}
		this.standing = height;
		if ( this.heights ) {

			const { start, values } = this.heights, at = clamp( ( time - start ) * 30, 0, values.length - 1.001 ), i = Math.floor( at );
			height = Math.min( height + .004, values[ i ] + ( values[ i + 1 ] - values[ i ] ) * ( at - i ) );

		}
		pelvis.position.y = height + c.hop;

		j.crotch.position.set( 0, - .13, 0 ).applyQuaternion( pelvis.quaternion ).add( pelvis.position );
		j.crotch.quaternion.copy( pelvis.quaternion );
		const waist = _a.set( 0, size.waist - size.pelvis, 0 ).applyQuaternion( pelvis.quaternion ).add( pelvis.position );
		j.waist.position.copy( waist );
		const rest = 1 - this.hipShare;
		turnOf( j.waist.quaternion, c.twist * .45, c.bend * ( this.hipShare + rest * .5 ), c.lean * ( this.hipShare + rest * .5 ) );
		j.chest.position.set( 0, size.chest - size.waist, 0 ).applyQuaternion( j.waist.quaternion ).add( waist );
		turnOf( j.chest.quaternion, c.twist, c.bend, c.lean );
		const chest = j.chest;
		const from = ( joint, x, y, z ) => joint.position.set( x, y, z ).applyQuaternion( chest.quaternion ).add( chest.position );
		from( j.neck, 0, size.neck - size.chest, - .012 );
		_q.setFromAxisAngle( UP, c.look * .35 * RAD ).multiply( _r.setFromAxisAngle( RIGHT, c.nod * .4 * RAD ) ).multiply( _s.setFromAxisAngle( FORWARD, - c.tilt * .4 * RAD ) );
		j.neck.quaternion.copy( chest.quaternion ).multiply( _q );
		j.head.position.set( 0, size.head - size.neck, .012 ).applyQuaternion( j.neck.quaternion ).add( j.neck.position );
		_q.setFromAxisAngle( UP, c.look * RAD ).multiply( _r.setFromAxisAngle( RIGHT, c.nod * RAD ) ).multiply( _s.setFromAxisAngle( FORWARD, - c.tilt * RAD ) );
		j.head.quaternion.copy( chest.quaternion ).multiply( _q );
		j.crown.position.set( 0, size.height - size.head, 0 ).applyQuaternion( j.head.quaternion ).add( j.head.position );
		j.crown.quaternion.copy( j.head.quaternion );

		// Legs.
		for ( const side of [ 'L', 'R' ] ) {

			const f = feet[ side ], s = side === 'L' ? 1 : - 1, hip = j[ side + 'hip' ], knee = j[ side + 'knee' ], ankle = j[ side + 'ankle' ], toe = j[ side + 'toe' ];
			hip.position.set( f.hipOffset.x, f.hipOffset.y + pelvis.position.y - 0, f.hipOffset.z );
			const open = f.turn * RAD * .85, front = _b.set( Math.sin( open ), 0, Math.cos( open ) );
			const target = _c.copy( f.target );
			target.y += c.hop;
			let pitch = f.pitch, arch = f.arch;
			if ( f.free > 0 ) {

				// A free leg is posed from the hip, and blends into the standing one as it takes weight.
				point( c[ side + 'tr' ], c[ side + 'ts' ], s, _d );
				point( c[ side + 'kr' ], c[ side + 'ts' ], s, _e );
				_f.copy( hip.position ).addScaledVector( _d, size.thigh ).addScaledVector( _e, size.shin );
				target.lerp( _f, f.free );
				pitch += ( c[ side + 'point' ] * RAD - pitch ) * f.free;
				if ( this.pointe ) arch += ( clamp( c[ side + 'point' ] / POINTE.ankle ) * POINTE.arch * RAD - arch ) * f.free;

			}
			// A foot in the air never leaves the leg behind.
			// Nor does it go through the floor: where its tip would, the knee gives until it only brushes it.
			f.bend = arch;
			this.tip( arch, _tip );
			for ( let again = 0; again < 5; again ++ ) {

				reach( hip.position, target, size.thigh + size.shin );
				solve( hip.position, target, size.thigh, size.shin, front, knee.position );
				ankle.position.copy( target );
				toHang( hip.quaternion, hip.position, knee.position, front );
				toHang( knee.quaternion, knee.position, ankle.position, front );
				// A lifted foot follows its shin; a standing one lies on the floor.
				_q.setFromAxisAngle( UP, f.turn * RAD ).multiply( _r.setFromAxisAngle( RIGHT, pitch ) );
				if ( f.free > 0 ) {

					_s.copy( knee.quaternion ).multiply( _r.setFromAxisAngle( RIGHT, c[ side + 'point' ] * RAD ) );
					_q.slerp( _s, f.free );

				}
				ankle.quaternion.copy( _q );
				toe.position.copy( _tip ).applyQuaternion( _q ).add( ankle.position );
				const under = ( f.floor ?? 0 ) - toe.position.y;
				if ( f.free === 0 || under < 1e-4 ) break;
				target.y += under * 1.1;

			}
			toe.quaternion.copy( _q );

		}

		// Arms.
		for ( const side of [ 'L', 'R' ] ) {

			const s = side === 'L' ? 1 : - 1, shoulder = j[ side + 'shoulder' ], elbow = j[ side + 'elbow' ], wrist = j[ side + 'wrist' ], fingers = j[ side + 'fingers' ];
			// A raised arm lifts its shoulder.
			const raised = smooth( clamp( ( c[ side + 'ur' ] - 60 ) / 110 ) );
			from( shoulder, s * ( size.shoulders - raised * .025 ), size.shoulder - size.chest + raised * .045 + ( c.breath ?? 0 ) * .0045, 0 );
			const upper = point( c[ side + 'ur' ], c[ side + 'us' ], s, _a ).applyQuaternion( chest.quaternion );
			const fore = point( c[ side + 'fr' ], c[ side + 'fs' ], s, _b ).applyQuaternion( chest.quaternion );
			const hand = point( c[ side + 'hr' ], c[ side + 'hs' ], s, _c ).applyQuaternion( chest.quaternion );
			// The elbow does not open beyond straight nor close on itself, and a wrist bends no further than a wrist does.
			limitAngle( upper, fore, 142 * RAD );
			limitAngle( fore, hand, 78 * RAD );
			elbow.position.copy( shoulder.position ).addScaledVector( upper, size.upperArm );
			wrist.position.copy( elbow.position ).addScaledVector( fore, size.foreArm );
			fingers.position.copy( wrist.position ).addScaledVector( hand, .1 * size.height );
			this.clear( side, hand );
			upper.subVectors( elbow.position, shoulder.position ).normalize();
			fore.subVectors( wrist.position, elbow.position ).normalize();
			hand.subVectors( fingers.position, wrist.position ).normalize();
			// The front of the arm is where the elbow folds; for a straight arm it faces forward.
			const fold = _d.copy( fore ).addScaledVector( upper, - fore.dot( upper ) ), straight = _e.set( 0, .25, 1 ).applyQuaternion( chest.quaternion );
			const folded = smooth( clamp( fold.length() * 3 ) );
			fold.normalize().multiplyScalar( folded ).addScaledVector( straight, 1 - folded + .001 );
			hang( upper, fold, shoulder.quaternion );
			hang( fore, fold, elbow.quaternion );
			// The back of the hand looks up when the hand is level; palm turns it about its length.
			_f.set( 0, 1, - .2 ).applyQuaternion( chest.quaternion );
			hang( hand, _f, wrist.quaternion );
			wrist.quaternion.multiply( _q.setFromAxisAngle( UP, - s * c[ side + 'palm' ] * RAD ) );
			// A forearm turns the hand a quarter turn either way from thumb forward, no more; what is asked beyond that fades out.
			_r.copy( elbow.quaternion ).invert().multiply( wrist.quaternion );
			let roll = 2 * Math.atan2( _r.y, _r.w ) / RAD - s * 90;
			roll -= Math.round( roll / 360 ) * 360;
			const far = Math.abs( roll );
			if ( this.bodied && far > 55 ) wrist.quaternion.multiply( _q.setFromAxisAngle( UP, Math.sign( roll ) * ( rollable( far ) - far ) * RAD ) );
			fingers.quaternion.copy( wrist.quaternion );

		}
		return c;

	}

	// Where the tip of the toes lies, seen from the ankle of a level foot, when the toes bend down at the ball by arch (radians).
	tip( arch, out ) {

		const { size } = this, long = size.foot * 1.05 - size.ball, cos = Math.cos( arch ), sin = Math.sin( arch );
		return out.set( 0, size.under - size.ankle - size.under * cos - long * sin, size.ball + long * cos - size.under * sin );

	}

	// The ankle over a standing foot. The tip of the toe is what stays: the heel leaves the floor, not the toe.
	ankle( f, out ) {

		const { size } = this, long = size.foot * 1.05, yaw = f.turn * RAD, flat = this.pointe ? long : long * .78, tip = this.pointe ? this.tip( f.arch ?? 0, _tip ) : _tip.set( 0, - size.ankle, flat );
		const back = tip.z * Math.cos( f.pitch ) + tip.y * Math.sin( f.pitch ), up = tip.z * Math.sin( f.pitch ) - tip.y * Math.cos( f.pitch );
		// The foot's own middle, not its toe, lies on the path.
		// On the toes a body stands right above them: the tip of a shoe with a block, the ankle of any other, is over the path.
		const up_ = smooth( clamp( f.pitch / ( this.pointe ? POINTE.ankle * RAD : 1.2 ) ) ), middle = long * .45 * ( 1 - up_ ) + ( this.pointe ? ( flat - .02 ) * up_ : this.bodied ? ( flat - back - .02 ) * up_ : 0 ), along = flat - back - middle;
		out.set( f.lx + Math.sin( yaw ) * along, up + f.y + f.floor, f.lz + Math.cos( yaw ) * along );
		return out;

	}

	// Moves elbow, wrist and fingers out of the costume: each collider is a closed outline turned about a joint's axis,
	// or about an axis that leans from it by tilt: [ degrees forward, degrees to its left side up ].
	clear( side, hand ) {

		const { colliders, joints: j } = this;
		if ( ! colliders.length ) return;
		const shoulder = j[ side + 'shoulder' ].position, elbow = j[ side + 'elbow' ].position, wrist = j[ side + 'wrist' ].position, fingers = j[ side + 'fingers' ].position;
		const { upperArm, foreArm, height } = this.size;
		for ( let pass = 0; pass < 5; pass ++ ) {

			let worst = 0;
			for ( const [ first, second, at, radius ] of this.probes ) {

				const from = first === 'elbow' ? elbow : wrist, to = second === 'fingers' ? fingers : wrist;
				_g.lerpVectors( from, to, at );
				const deep = this.inside( _g, radius, _h, side );
				if ( deep <= 0 ) continue;
				worst = Math.max( worst, deep );
				if ( from === elbow && at === 0 ) {

					elbow.addScaledVector( _h, deep ).sub( shoulder ).setLength( upperArm ).add( shoulder );
					fingers.sub( wrist );
					wrist.sub( elbow ).setLength( foreArm ).add( elbow );
					fingers.add( wrist );

				} else {

					// The hand and wrist go out together; the elbow follows to keep both bones their length.
					_i.copy( wrist ).addScaledVector( _h, deep * 1.02 );
					const front = _j.copy( elbow ).sub( shoulder ).addScaledVector( _k.copy( wrist ).sub( shoulder ), - .5 );
					fingers.sub( wrist );
					reach( shoulder, _i, upperArm + foreArm );
					solve( shoulder, _i, upperArm, foreArm, front, elbow );
					wrist.copy( _i );
					fingers.add( wrist );

				}

			}
			if ( worst < 5e-4 ) break;

		}
		hand.copy( fingers ).sub( wrist );
		fingers.copy( wrist ).add( hand.setLength( .1 * height ) );

	}

	// How deep a ball lies in the costume, with the way out in normal. Points are in the figure's own space.
	inside( where, radius, normal, side ) {

		let deepest = 0;
		for ( const { joint, outline, at = 0, only, tilt, deep: oval = 1 } of this.colliders ) {

			if ( only && only !== side ) continue;
			const node = this.joints[ joint ], turned = _r.copy( node.quaternion );
			if ( tilt ) turned.multiply( _s.setFromAxisAngle( FORWARD, tilt[ 1 ] * RAD ) ).multiply( _s.setFromAxisAngle( RIGHT, tilt[ 0 ] * RAD ) );
			_l.copy( where ).sub( node.position ).applyQuaternion( _q.copy( turned ).invert() );
			_l.y -= at;
			_l.z /= oval; // an oval costume, seen as a round one
			const r = Math.hypot( _l.x, _l.z ), found = outlineDistance( outline, r, _l.y );
			const deep = radius - found.distance;
			if ( deep <= deepest ) continue;
			deepest = deep;
			const k = r > 1e-6 ? found.nr / r : 0;
			normal.set( _l.x * k, found.ny, _l.z * k / oval ).applyQuaternion( turned ).normalize();

		}
		return deepest;

	}

}

const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V(), _g = V(), _h = V(), _i = V(), _j = V(), _k = V(), _l = V();
const _pass = {};
const _q = new Quaternion(), _r = new Quaternion(), _s = new Quaternion();

const smoothLow = ( a, b, k ) => { const h = Math.max( k - Math.abs( a - b ), 0 ) / k; return Math.min( a, b ) - h * h * k / 4; };

const rollable = far => ( 55 + 20 * smooth( clamp( ( far - 55 ) / 40 ) ) ) * ( 1 - smooth( clamp( ( far - 130 ) / 50 ) ) );

function turnOf( out, twist, bend, lean ) {

	return out.setFromAxisAngle( FORWARD, - lean * RAD ).multiply( _r.setFromAxisAngle( RIGHT, bend * RAD ) ).multiply( _s.setFromAxisAngle( UP, twist * RAD ) );

}

// The knee or elbow between two ends, folded towards front.
function solve( from, to, first, second, front, out ) {

	const line = _k.subVectors( to, from ), d = clamp( line.length(), Math.abs( first - second ) + 1e-4, ( first + second ) * .99995 );
	line.normalize();
	const along = ( first * first - second * second + d * d ) / ( 2 * d ), off = Math.sqrt( Math.max( 0, first * first - along * along ) );
	const side = _l.copy( front ).addScaledVector( line, - front.dot( line ) );
	if ( side.lengthSq() < 1e-10 ) side.set( line.y, - line.x, 0 );
	return out.copy( from ).addScaledVector( line, along ).addScaledVector( side.normalize(), off );

}
function reach( from, to, length ) {

	const d = to.distanceTo( from );
	if ( d > length * .9995 ) to.sub( from ).multiplyScalar( length * .9995 / d ).add( from );

}
function toHang( out, from, to, front ) {

	return hang( _j.subVectors( to, from ).normalize(), front, out );

}
function limitAngle( from, to, most ) {

	const angle = from.angleTo( to );
	if ( angle <= most ) return;
	to.applyAxisAngle( _g.crossVectors( from, to ).normalize(), most - angle );

}

// Signed distance to a closed outline [ [ radius, height ], ... ] and the way out of it.
export function outlineDistance( outline, r, y ) {

	let best = Infinity, nr = 0, ny = 1, inside = false;
	for ( let i = 0, k = outline.length - 1; i < outline.length; k = i ++ ) {

		const [ ar, ay ] = outline[ k ], [ br, by ] = outline[ i ], er = br - ar, ey = by - ay;
		const t = clamp( ( ( r - ar ) * er + ( y - ay ) * ey ) / ( er * er + ey * ey || 1 ) );
		const dr = r - ar - er * t, dy = y - ay - ey * t, d = Math.hypot( dr, dy );
		// An edge on the axis itself is not a surface.
		if ( d < best && ( ar > 1e-6 || br > 1e-6 ) ) {

			best = d;
			nr = dr / ( d || 1 );
			ny = dy / ( d || 1 );

		}
		if ( ay > y !== by > y && r < ( br - ar ) * ( y - ay ) / ( by - ay ) + ar ) inside = ! inside;

	}
	return inside ? { distance: - best, nr: - nr, ny: - ny } : { distance: best, nr, ny };

}

// A value that swings after another: fringe, hoops and wire answer a turn late and ring on. drive( time ) is what moves
// them; the answer is worked out from the last few swings, so that it depends on the time alone.
export function swing( drive, time, { frequency = 1.6, damping = .22, samples = 26 } = {} ) {

	const w = frequency * Math.PI * 2, wd = w * Math.sqrt( 1 - damping * damping ), length = Math.min( 3, 3.2 / ( damping * w ) ), dt = length / samples;
	let sum = 0, weight = 0;
	for ( let i = 0; i < samples; i ++ ) {

		const back = ( i + .5 ) * dt, k = Math.exp( - damping * w * back ) * Math.sin( wd * back );
		sum += k * drive( time - back );
		weight += k;

	}
	return sum / weight;

}
