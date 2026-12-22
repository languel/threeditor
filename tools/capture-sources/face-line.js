// Draws the face as one loose line through its landmarks.
// The landmarks are this object's children. They follow a live face, a take, or
// your own keys; the line only reads where they are. Tension in the face (brows
// down, eyes narrow) sharpens and breaks the line. An open face swells it and
// sends it wandering. Quick changes leave earlier lines and paint behind.
// @param looseness = 0.5 (0..1)
// @param nerves = 0.55 (0..1)
// @param weight = 0.5 (0..1)
// @param paint = 0.7 (0..1)
// @param echoes = 0.6 (0..1)
// @label looseness = "Looseness"
// @label nerves = "Nerves"
// @label weight = "Line weight"
// @label paint = "Paint"
// @label echoes = "Earlier lines"
const face = this;
const V = THREE.Vector3;
const mark = Object.fromEntries( face.children.map( child => [ child.name, child.position ] ) );
const INK = new THREE.Color( 0x1d1714 );
const MAX = 5200; // points in all the strokes of one frame
const STEPS = 9; // points between two places the line passes through
const ECHOES = 3;

// --- Marks on the paper --------------------------------------------------------

const geometry = new THREE.BufferGeometry();
const data = {};
for ( const [ name, size ] of [ [ 'position', 3 ], [ 'heading', 3 ], [ 'edge', 2 ], [ 'tint', 4 ], [ 'grain', 3 ] ] ) {

	data[ name ] = new Float32Array( MAX * 2 * size );
	geometry.setAttribute( name, new THREE.BufferAttribute( data[ name ], size ).setUsage( THREE.DynamicDrawUsage ) );

}
const index = new Uint16Array( MAX * 6 );
geometry.setIndex( new THREE.BufferAttribute( index, 1 ).setUsage( THREE.DynamicDrawUsage ) );
const material = new THREE.ShaderMaterial( {
	transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
	vertexShader: `
		attribute vec3 heading; attribute vec2 edge; attribute vec4 tint; attribute vec3 grain;
		varying vec4 vTint; varying vec3 vGrain; varying float vSide;
		void main() {
			vec4 p = modelViewMatrix * vec4( position, 1. );
			vec2 d = ( modelViewMatrix * vec4( heading, 0. ) ).xy;
			d = length( d ) > 1e-6 ? normalize( d ) : vec2( 1., 0. );
			p.xy += vec2( - d.y, d.x ) * edge.x * edge.y;
			vTint = tint; vGrain = grain; vSide = edge.x;
			gl_Position = projectionMatrix * p;
		}`,
	fragmentShader: `
		varying vec4 vTint; varying vec3 vGrain; varying float vSide;
		float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
		float noise( vec2 p ) {
			vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3. - 2. * f );
			return mix( mix( hash( i ), hash( i + vec2( 1., 0. ) ), f.x ), mix( hash( i + vec2( 0., 1. ) ), hash( i + 1. ), f.x ), f.y );
		}
		void main() {
			// grain: distance along the stroke, its seed, and how dry the brush is
			float dry = vGrain.z, across = vSide;
			float bristle = noise( vec2( vGrain.x * 1.6, across * ( 3. + 11. * dry ) + vGrain.y ) );
			float tooth = noise( gl_FragCoord.xy * .55 );
			float rim = 1. - smoothstep( .62, 1., abs( across ) + ( bristle - .5 ) * .55 );
			float body = mix( 1., smoothstep( .28, .62, bristle * .75 + tooth * .35 ), dry );
			float a = vTint.a * rim * body * mix( .86 + .14 * tooth, 1., dry );
			if ( a < .01 ) discard;
			gl_FragColor = vec4( vTint.rgb, a );
			#include <colorspace_fragment>
		}`
} );
const sheet = new THREE.Mesh( geometry, material );
sheet.name = 'Drawing';
sheet.frustumCulled = false;
sheet.raycast = () => {};
let used = 0, joined = 0;

// points: [ x, y, z, width, alpha, … ] in world space
function lay( points, color, alpha, dry, seed ) {

	const total = Math.min( points.length / 5, MAX - used );
	let along = 0;
	for ( let i = 0; i < total; i ++ ) {

		const o = i * 5, before = Math.max( 0, i - 1 ) * 5, after = Math.min( total - 1, i + 1 ) * 5;
		const dx = points[ after ] - points[ before ], dy = points[ after + 1 ] - points[ before + 1 ], dz = points[ after + 2 ] - points[ before + 2 ];
		along += Math.hypot( dx, dy, dz ) / 2;
		for ( let side = 0; side < 2; side ++ ) {

			const v = ( used + i ) * 2 + side;
			data.position.set( [ points[ o ], points[ o + 1 ], points[ o + 2 ] ], v * 3 );
			data.heading.set( [ dx, dy, dz ], v * 3 );
			data.edge.set( [ side * 2 - 1, points[ o + 3 ] ], v * 2 );
			data.tint.set( [ color.r, color.g, color.b, alpha * points[ o + 4 ] ], v * 4 );
			data.grain.set( [ along * 6, seed, dry ], v * 3 );

		}
		if ( i ) {

			const v = ( used + i ) * 2;
			index.set( [ v - 2, v - 1, v, v, v - 1, v + 1 ], joined );
			joined += 6;

		}

	}
	used += total;

}

// --- The hand ----------------------------------------------------------------

const hash = n => { const s = Math.sin( n * 127.1 ) * 43758.5453; return s - Math.floor( s ); };
function wave( t, seed ) { // smooth noise, -1..1

	const i = Math.floor( t ), f = t - i, u = f * f * ( 3 - 2 * f );
	return ( hash( i + seed * 57.3 ) * ( 1 - u ) + hash( i + 1 + seed * 57.3 ) * u ) * 2 - 1;

}
const clamp = ( x, a = 0, b = 1 ) => Math.min( b, Math.max( a, x ) );
const gap = ( a, b ) => mark[ a ].distanceTo( mark[ b ] );

function measure() {

	const eye = side => gap( 'lidUp.' + side, 'lidLow.' + side ) / gap( 'eyeOut.' + side, 'eyeIn.' + side );
	const brow = side => mark[ 'brow4.' + side ].y - mark[ 'eyeIn.' + side ].y;
	return {
		eyes: ( eye( 'L' ) + eye( 'R' ) ) / 2, brows: ( brow( 'L' ) + brow( 'R' ) ) / 2, knit: gap( 'brow5.L', 'brow5.R' ),
		mouth: gap( 'lipIn', 'lipInLow' ), smile: gap( 'corner.L', 'corner.R' )
	};

}
let rest = measure();
let settle; // stops listening
const mood = { tension: 0, open: 0 };
function feel( delta ) {

	const now = measure();
	const tension = clamp( ( rest.brows - now.brows ) * 7 + ( rest.knit - now.knit ) * 4 + ( rest.eyes - now.eyes ) * .7 - now.mouth * .3 );
	const open = clamp( now.mouth * 2.2 + ( now.brows - rest.brows ) * 5 + ( now.smile - rest.smile ) * 2 );
	const near = 1 - Math.exp( - delta / .09 );
	mood.tension += ( tension - mood.tension ) * near;
	mood.open += ( open - mood.open ) * near;

}

// The places one line passes through. hold is how closely it keeps to a place:
// features stay where the face has them, and the hand is free in between.
let route = [];
const go = ( x, y, z, width, hold ) => route.push( x, y, z, width, hold );
const to = ( name, width = 1, hold = 1, dx = 0, dy = 0, dz = 0 ) => { const p = mark[ name ]; go( p.x + dx, p.y + dy, p.z + dz, width, hold ); };
const all = ( names, width, hold ) => { for ( const name of names.split( ' ' ) ) to( name, width, hold ); };

function pupil( side, seed ) {

	const p = mark[ 'iris.' + side ], shut = clamp( gap( 'lidUp.' + side, 'lidLow.' + side ) / .1 );
	for ( let i = 0; i <= 9; i ++ ) {

		const a = i * 1.35 + seed, r = .062 - i * .0045;
		go( p.x + Math.cos( a ) * r, p.y + Math.sin( a ) * r * shut, p.z + .02, .5 + i * .16, 1 );

	}

}

function travel( seed ) {

	route = [];
	const far = params.looseness * ( .35 + mood.open * .5 );
	const stray = ( n, amount = .3 ) => wave( n * 3.7, seed ) * amount * far;
	// In over the hair, down onto the first brow
	go( - .5 + stray( 1 ), .98 + stray( 2 ), .1, .1, 0 );
	go( - .1, 1.4 + stray( 3 ), .1, .6, 0 );
	go( .75 + stray( 4 ), 1.2, .05, 1.1, 0 );
	go( .98, .62 + stray( 5 ), .05, .6, .1 );
	all( 'brow1.L brow2.L brow3.L brow4.L brow5.L', 1.7, .9 );
	// The nose, and a curl for each nostril
	to( 'bridge', .7, .8, .03 );
	to( 'ridge', .8, .85, .06 );
	to( 'tip', 1.2, .9, .05, - .02 );
	to( 'wing.L', 1.1, .9 );
	to( 'base', 1.3, .9, 0, - .01 );
	to( 'wing.R', 1.1, .9 );
	to( 'wing.R', .5, .6, - .03, .1 );
	// Round the mouth and through it, so an open mouth has an inside
	to( 'corner.R', .8, 1 );
	all( 'lip1.R lip2.R lipTop lip2.L lip1.L', 1.5, 1 );
	to( 'corner.L', 1, 1 );
	all( 'in1.L lipIn in1.R', 1, 1 );
	to( 'corner.R', .9, 1 );
	all( 'inLow.R lipInLow inLow.L', .8, 1 );
	to( 'corner.L', .8, 1, .02 );
	all( 'low1.L low2.L lipLow low2.R low1.R', 1.3, .95 );
	// Up the cheek to the first eye
	to( 'cheek.R', .35, .1, stray( 6 ), - .1 + stray( 7 ) );
	to( 'eyeOut.R', .9, 1, - .04 );
	all( 'lid1.R lidUp.R lid2.R', 1.8, 1 );
	to( 'eyeIn.R', 1, 1 );
	all( 'low2lid.R lidLow.R low1lid.R', .7, 1 );
	to( 'eyeOut.R', .7, 1 );
	to( 'lid1.R', .5, .7, 0, .05 );
	pupil( 'R', seed );
	to( 'eyeIn.R', .3, .5, .02, .05 );
	all( 'brow5.R brow4.R brow3.R brow2.R brow1.R', 1.7, .9 );
	// Down the side of the face, round the jaw and up again
	all( 'oval6.R', .5, .3 );
	all( 'side.R', .9, .6 );
	all( 'oval5.R oval4.R oval3.R', 1.2, .75 );
	all( 'oval2.R', .9, .8 );
	to( 'chin', 1.5, .85, 0, - .02 );
	all( 'oval2.L oval3.L oval4.L', 1, .75 );
	to( 'oval5.L', .8, .5 );
	to( 'side.L', .8, .3, .1, - .1 );
	to( 'side.L', .9, .1, .2 + stray( 8 ), .22 );
	to( 'side.L', .6, .4, .02, .12 );
	// The other eye
	to( 'eyeOut.L', .9, 1, .04 );
	all( 'low1lid.L lidLow.L low2lid.L', .7, 1 );
	to( 'eyeIn.L', 1, 1 );
	all( 'lid2.L lidUp.L lid1.L', 1.8, 1 );
	to( 'eyeOut.L', .9, 1 );
	to( 'lidLow.L', .4, .6 );
	pupil( 'L', seed + 2 );
	// Out across the hair, behind the head, and off along the neck and shoulder
	to( 'eyeOut.L', .3, .2, .12, .16 );
	go( .8 + stray( 9 ), 1.02, 0, .8, 0 );
	go( .15, 1.32 + stray( 10 ), 0, 1.3, 0 );
	go( - .62, 1.18 + stray( 11 ), 0, 1.5, 0 );
	go( - .98 + stray( 12 ), .55, - .05, 1.1, 0 );
	go( - .86 + stray( 13 ), - .15, - .1, .7, 0 );
	go( - .5, - .95 + stray( 14 ) * .5, - .15, 1.1, .1 );
	go( - .56, - 1.4, - .15, 1.2, .1 );
	go( - 1.15 + stray( 15 ), - 1.62, - .15, .8, 0 );
	go( - 1.6, - 1.8 + stray( 16 ), - .15, .1, 0 );
	return route;

}

const point = new V(), a = new V(), b = new V(), c = new V(), d = new V();

function draw( seed, boil ) {

	const nodes = travel( seed ), count = nodes.length / 5, line = [];
	const { tension, open } = mood, nerves = params.nerves;
	const strain = tension * nerves;
	const bend = .5 * ( 1 - .85 * clamp( strain * 1.3 ) ); // round turns become corners
	const base = .0075 + .017 * params.weight;
	let along = 0;
	for ( let i = 0; i < count - 1; i ++ ) {

		const at = n => clamp( n, 0, count - 1 ) * 5;
		const [ p, q, r, s ] = [ at( i - 1 ), at( i ), at( i + 1 ), at( i + 2 ) ];
		a.fromArray( nodes, p ); b.fromArray( nodes, q ); c.fromArray( nodes, r ); d.fromArray( nodes, s );
		const length = b.distanceTo( c );
		for ( let k = 0; k < STEPS; k ++ ) {

			const t = k / STEPS, t2 = t * t, t3 = t2 * t;
			// Hermite. Handles no longer than the gap keep close features from looping.
			point.set( 0, 0, 0 );
			for ( const axis of [ 'x', 'y', 'z' ] ) {

				const limit = length * 1.1;
				const m0 = clamp( ( c[ axis ] - a[ axis ] ) * bend, - limit, limit ), m1 = clamp( ( d[ axis ] - b[ axis ] ) * bend, - limit, limit );
				point[ axis ] = ( 2 * t3 - 3 * t2 + 1 ) * b[ axis ] + ( t3 - 2 * t2 + t ) * m0 + ( 3 * t2 - 2 * t3 ) * c[ axis ] + ( t3 - t2 ) * m1;

			}
			along += length / STEPS;
			const hold = nodes[ q + 4 ] * ( 1 - t ) + nodes[ r + 4 ] * t;
			const drift = params.looseness * ( .022 + .13 * ( 1 - hold ) + open * .02 );
			const shake = strain * .03;
			point.x += wave( along * 2.3, seed + 1 ) * drift + wave( along * 17, boil + 3 ) * shake + wave( along * 5, boil + 5 ) * .006;
			point.y += wave( along * 2.1, seed + 2 ) * drift + wave( along * 16, boil + 4 ) * shake + wave( along * 5, boil + 6 ) * .006;
			// Pressure: slow swells, thinner on long quick passages, and lost where the face is tense
			let width = nodes[ q + 3 ] * ( 1 - t ) + nodes[ r + 3 ] * t;
			width *= .75 + .5 * wave( along * 1.9, seed + 7 ) + open * .55 - clamp( length - .35 ) * .3;
			width *= 1 + strain * wave( along * 9, boil + 8 ) * 1.4;
			const lift = clamp( ( wave( along * 3.1, seed + 9 ) + 1.35 - strain * 1.15 - ( 1 - hold ) * .12 ) * 4 );
			line.push( point.x, point.y, point.z, base * clamp( width, .16, 3 ) * ( .4 + .6 * lift ), lift );

		}

	}
	return line;

}

const world = line => {

	for ( let i = 0; i < line.length; i += 5 ) point.fromArray( line, i ).applyMatrix4( face.matrixWorld ).toArray( line, i );
	return line;

};

// --- Paint ---------------------------------------------------------------------

// Broad strokes that follow the face late, so colour and line drift apart.
const swipes = [
	{ color: 0xd9a27c, width: .34, dry: .55, path: [ [ 'oval6.R', .1, .3 ], [ 'cheek.R', .02, .1 ], [ 'cheek.R', .1, - .35 ] ] },
	{ color: 0xe3b795, width: .3, dry: .6, path: [ [ 'brow3.L', .1, .42 ], [ 'brow5.R', - .05, .38 ], [ 'brow2.R', 0, .3 ] ] },
	{ color: 0xc9543f, width: .2, dry: .75, path: [ [ 'cheek.L', .14, .1 ], [ 'cheek.L', 0, - .02 ], [ 'cheek.L', - .06, - .16 ] ] },
	{ color: 0x6f8f8a, width: .13, dry: .7, path: [ [ 'eyeOut.L', .1, .06 ], [ 'lidUp.L', 0, .07 ], [ 'bridge', .06, 0 ] ] },
	{ color: 0x7f9a78, width: .12, dry: .75, path: [ [ 'eyeOut.R', - .08, - .06 ], [ 'lidLow.R', 0, - .07 ], [ 'eyeIn.R', .03, - .1 ] ] },
	{ color: 0xb8261c, width: .085, dry: .35, path: [ [ 'corner.R', - .02, 0 ], [ 'lip2.R', 0, - .02 ], [ 'lip2.L', 0, - .02 ], [ 'corner.L', .03, .01 ] ] },
	{ color: 0xc8443a, width: .1, dry: .5, path: [ [ 'low1.R', 0, .02 ], [ 'lipLow', 0, .03 ], [ 'low1.L', .02, .03 ] ] },
	{ color: 0x8a4a2c, width: .36, dry: .7, path: [ [ 'side.R', - .16, .1 ], [ 'oval7.R', - .2, .35 ], [ 'crown', 0, .28 ], [ 'oval7.L', .22, .28 ] ] },
	{ color: 0xd2a07e, width: .3, dry: .65, path: [ [ 'oval3.R', .22, - .12 ], [ 'chin', - .12, - .35 ], [ 'chin', - .3, - .7 ] ] }
].map( swipe => ( { ...swipe, color: new THREE.Color( swipe.color ), wet: null } ) );

function brush( swipe, n, delta, seed ) {

	const goal = swipe.path.map( ( [ name, x, y ] ) => point.copy( mark[ name ] ).add( a.set( x, y, - .02 ) ).applyMatrix4( face.matrixWorld ).clone() );
	const near = 1 - Math.exp( - delta / .22 );
	swipe.wet ||= goal.map( goal => goal.clone() );
	let speed = 0;
	swipe.wet.forEach( ( wet, i ) => { speed += wet.distanceTo( goal[ i ] ); wet.lerp( goal[ i ], near ); } );
	const curve = new THREE.CatmullRomCurve3( swipe.wet, false, 'centripetal' ), stroke = [], smear = clamp( speed * 1.2 );
	for ( let i = 0; i <= 22; i ++ ) {

		const t = i / 22;
		curve.getPoint( t, point );
		point.y += wave( t * 3, seed + n ) * .05 * params.looseness;
		stroke.push( point.x, point.y, point.z, swipe.width * ( .6 + .4 * Math.sin( Math.PI * clamp( t * 1.15 ) ) ) * ( .5 + .5 * params.looseness + smear * .4 ) * ( .8 + .25 * wave( t * 2, seed + n + 4 ) ), 1 - t * t * .5 );

	}
	lay( stroke, swipe.color, params.paint * .82, clamp( swipe.dry + smear * .3 ), n * 9 + seed );

}

// --- Time -----------------------------------------------------------------------

let earlier = [], clock = 0, last = - 1;

function start() {

	scene.add( sheet );
	// "Face forward": expressions are measured from the performer's own resting face.
	settle = player?.streams?.on( 'capture.calibrate', () => { rest = measure(); } );

}

function update( event ) {

	const time = event.time / 1000, delta = clamp( event.delta / 1000, 0, .1 );
	if ( time < clock - .05 ) earlier = [];
	clock = time;
	feel( delta || 1 );
	face.updateWorldMatrix( true, false );
	// The hand redraws a few times a second, more often when the face is tense.
	const boil = Math.floor( time * ( 5 + 5 * mood.tension ) ) % 97, seed = Math.floor( time * 1.4 ) % 41;
	used = joined = 0;
	if ( params.paint > .01 ) swipes.forEach( ( swipe, n ) => brush( swipe, n, delta || 1, 3 ) );
	const line = world( draw( seed, boil ) );
	const beat = Math.floor( time / .3 );
	if ( params.echoes > .01 ) earlier.forEach( ( { line, seed }, i ) => lay( line, INK, params.echoes * [ .42, .26, .15 ][ i ], .75, seed ) );
	lay( line, INK, .96, .16 + .3 * mood.tension * params.nerves, seed );
	if ( beat !== last ) {

		earlier = [ { line, seed: beat % 50 }, ...earlier ].slice( 0, ECHOES );
		last = beat;

	}
	geometry.setDrawRange( 0, joined );
	geometry.index.needsUpdate = true;
	for ( const name in data ) geometry.attributes[ name ].needsUpdate = true;

	// Keep the whole head in view on any screen, a little above the controls.
	if ( camera.isPerspectiveCamera ) {

		const half = Math.tan( camera.fov * Math.PI / 360 );
		camera.position.set( - .08, - .42, Math.max( 2.1 / half, 1.3 / ( half * camera.aspect ) ) );
		camera.quaternion.identity();

	}

}

function stop() {

	sheet.removeFromParent();
	settle?.();
	earlier = [];

}
