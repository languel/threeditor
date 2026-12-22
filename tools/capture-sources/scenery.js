// A landscape drawn in chalk: a clearing in a wood, a gate, hills and a moon.
// Everything is loose lines in space, so a moving camera opens it up. The lines are
// drawn once, when the scene starts or when a setting changes; only the wind moves.
// @param trees = 90 (0..160)
// @param looseness = 0.5 (0..1)
// @param wind = 0.35 (0..1)
// @param haze = 0.3 (0..1)
// @label trees = "Trees"
// @label looseness = "Looseness"
// @label wind = "Wind"
// @label haze = "Haze"
const place = this;
const CHALK = new THREE.Color( 0xcfc9bb ), EARTH = new THREE.Color( 0x7d6a58 ), LEAF = new THREE.Color( 0x6fae9f ), RUST = new THREE.Color( 0xb5573a ), PALE = new THREE.Color( 0xe9dfc6 );
const MAX = 30000; // points in the whole landscape

// @include marks.js

sheet.name = 'Landscape';
sheet.renderOrder = - 1; // behind the figure

let count = 0; // a repeatable stand-in for chance
const chance = ( a = 0, b = 1 ) => a + ( b - a ) * hash( ++ count * 1.37 + 11 );
const V = THREE.Vector3;

// A line through places, rounded and unsteady.
function draw( places, { color = CHALK, width = .02, alpha = .8, dry = .5, shake = .04, detail = 5, taper = .2 } = {} ) {

	const curve = new THREE.CatmullRomCurve3( places, false, 'centripetal' ), total = places.length * detail, seed = chance( 0, 40 ), points = [], point = new V();
	for ( let i = 0; i <= total; i ++ ) {

		const t = i / total, loose = shake * ( .3 + 1.4 * params.looseness );
		curve.getPoint( t, point );
		points.push( point.x + wave( i * .45, seed ) * loose, Math.max( 0, point.y + wave( i * .4, seed + 1 ) * loose * .7 ), point.z + wave( i * .5, seed + 2 ) * loose,
			width * ( .7 + .6 * wave( i * .21, seed + 3 ) ) * Math.min( 1, taper + Math.min( t, 1 - t ) * 8 ), .75 + .25 * wave( i * .3, seed + 4 ) );

	}
	lay( points, color, alpha, dry, seed );

}

// A tree in one line: up the trunk, out along each branch and back, and down again.
function tree( x, z, size ) {

	const places = [], lean = chance( - .12, .12 ), at = ( h, dx = 0, dz = 0 ) => new V( x + lean * h * size + dx * size, h * size, z + dz * size );
	places.push( at( 0, - .09 ), at( .5, - .05 ), at( 1.2, - .05 ) );
	const branches = Math.round( chance( 4, 8 ) );
	for ( let i = 0; i < branches; i ++ ) {

		const h = 1.3 + i / branches * 1.9, angle = chance( 0, 6.28 ), reach = chance( .45, 1.1 ) * ( 1.25 - i / branches * .7 ), rise = chance( .15, .6 );
		const dx = Math.cos( angle ) * reach, dz = Math.sin( angle ) * reach;
		places.push( at( h, .02 ), at( h + rise * .6, dx * .5, dz * .5 ), at( h + rise, dx, dz ), at( h + rise * .8 + .12, dx * .8, dz * .9 ), at( h + rise * .5, dx * .35, dz * .35 ), at( h + .12 ) );

	}
	places.push( at( 1.1, .06 ), at( .5, .06 ), at( 0, .1 ), at( .02, .5, .1 ) );
	draw( places, { width: .02 + size * .007, alpha: 1, color: chance() < .75 ? CHALK : EARTH, shake: .06 * size, detail: 4 } );
	// a scribble of leaves
	const leaves = [], middle = at( 2.7 ), wide = chance( .5, .95 ) * size;
	for ( let i = 0; i < 16; i ++ ) leaves.push( new V( middle.x + chance( - wide, wide ), middle.y + chance( - .6, .8 ) * wide, middle.z + chance( - wide, wide ) ) );
	draw( leaves, { width: .013 * size, alpha: .75, color: chance() < .82 ? LEAF : RUST, dry: .8, detail: 5 } );

}

function ground() {

	// Rings around the clearing, never quite closed
	for ( let ring = 0; ring < 9; ring ++ ) {

		const r = 1.7 + ring * ( .55 + ring * .17 ), from = chance( 0, 6.28 ), places = [], sweep = chance( 4.2, 6.6 ), steps = 14 + ring * 2;
		for ( let i = 0; i <= steps; i ++ ) {

			const angle = from + i / steps * sweep, out = r * ( 1 + .06 * wave( i * .7, ring ) );
			places.push( new V( Math.cos( angle ) * out, 0, Math.sin( angle ) * out ) );

		}
		draw( places, { width: .018 + ring * .004, alpha: .5, color: ring % 3 ? EARTH : CHALK, dry: .85, detail: 4 } );

	}
	// Tufts of grass
	for ( let i = 0; i < 70; i ++ ) {

		const angle = chance( 0, 6.28 ), r = chance( 2.6, 15 ), x = Math.cos( angle ) * r, z = Math.sin( angle ) * r, places = [];
		for ( let blade = 0; blade < 3; blade ++ ) places.push( new V( x + blade * .07, 0, z ), new V( x + blade * .07 + chance( - .12, .12 ), chance( .15, .42 ), z + chance( - .1, .1 ) ) );
		draw( places, { width: .008, alpha: .6, color: LEAF, shake: .01, detail: 3 } );

	}

}

// Two posts and a lintel, gone around twice.
function gate( x, z, turn, size ) {

	const at = ( a, y, b = 0 ) => new V( x + Math.cos( turn ) * a * size - Math.sin( turn ) * b * size, y * size, z + Math.sin( turn ) * a * size + Math.cos( turn ) * b * size );
	for ( const b of [ - .18, .18 ] ) {

		draw( [ at( - 1.1, 0, b ), at( - 1.05, 1.4, b ), at( - 1.02, 2.5, b ), at( - 1.35, 2.62, b ), at( - 1.3, 2.95, b ), at( 0, 3.05, b ), at( 1.32, 2.95, b ), at( 1.36, 2.6, b ), at( 1.02, 2.5, b ), at( 1.05, 1.3, b ), at( 1.12, 0, b ) ],
			{ width: .04, alpha: .9, color: PALE, dry: .45, detail: 6 } );
		draw( [ at( - .78, 0, b ), at( - .74, 1.3, b ), at( - .7, 2.48, b ), at( 0, 2.55, b ), at( .7, 2.48, b ), at( .75, 1.2, b ), at( .8, 0, b ) ], { width: .028, alpha: .75, color: RUST, dry: .6, detail: 6 } );

	}
	for ( const a of [ - 1.3, 1.3 ] ) draw( [ at( a, 2.95, - .2 ), at( a, 2.98, .2 ), at( a, 2.6, .2 ), at( a, 2.6, - .2 ) ], { width: .025, alpha: .7, detail: 4 } );

}

function distance() {

	for ( let ridge = 0; ridge < 4; ridge ++ ) {

		const r = 26 + ridge * 6, places = [], from = chance( 0, 6.28 );
		for ( let i = 0; i <= 44; i ++ ) {

			const angle = from + i / 44 * 6.4;
			places.push( new V( Math.cos( angle ) * r, 1.6 + ridge * 1.5 + ( 1.5 + ridge * .5 ) * wave( i * .55, ridge + 3 ), Math.sin( angle ) * r ) );

		}
		draw( places, { width: .07 + ridge * .02, alpha: .9, color: ridge % 2 ? LEAF : CHALK, dry: .8, shake: .15, detail: 5 } );

	}
	const moon = [];
	for ( let i = 0; i <= 30; i ++ ) {

		const angle = i / 30 * Math.PI * 2 * 2.4, r = 2.3 * ( 1 - i * .004 );
		moon.push( new V( - 7 + Math.cos( angle ) * r, 13 + Math.sin( angle ) * r, - 30 ) );

	}
	draw( moon, { width: .14, alpha: 1, color: PALE, dry: .5, shake: .12, detail: 4 } );

}

let drawn = '';
function build() {

	const settings = params.trees + ' ' + params.looseness;
	if ( settings === drawn ) return;
	drawn = settings;
	wipe();
	count = 0;
	distance();
	ground();
	gate( - 2.6, - 4.6, .35, 1.15 );
	gate( 7.5, - 3, - 1, .9 );
	const trees = [];
	for ( let i = 0; i < params.trees; i ++ ) {

		// around the clearing, with a way in from where the camera starts
		const angle = i * 2.39996, r = 5.6 + 15 * Math.sqrt( i / 160 ) + chance( - .7, .7 ), x = Math.cos( angle ) * r, z = Math.sin( angle ) * r;
		const size = chance( .8, 1.5 );
		if ( Math.abs( x ) > 1.5 || z < 0 ) trees.push( [ x, z, size ] );

	}
	trees.sort( ( a, b ) => a[ 1 ] - b[ 1 ] );
	for ( const [ x, z, size ] of trees ) tree( x, z, size );
	show();

}

function start() {

	scene.add( sheet );
	build();

}

function update( event ) {

	build();
	material.uniforms.wind.value.set( params.wind * .035, event.time / 1000 * .9 );
	material.uniforms.haze.value = params.haze * .09;

}

function stop() { sheet.removeFromParent(); drawn = ''; }
