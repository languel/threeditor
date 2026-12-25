// The stage for each dance, and its light. Schlemmer asked for coloured hangings: lemon yellow, rose, black. The rooms,
// steps and floor drawings inside them are from the television film of about 1968–70 (see ../DOSSIER.md). Lengths in metres, taken from its frames.

import { BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, RepeatWrapping, RingGeometry, Scene, SpotLight, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import { picture } from './kit.js';

const wall = ( colour, more ) => new MeshStandardMaterial( { color: colour, roughness: .95, ...more } );
// Set walls take shadows and never throw them: the light comes from outside.
const put = ( group, mesh, x = 0, y = 0, z = 0 ) => { mesh.position.set( x, y, z ); mesh.receiveShadow = true; group.add( mesh ); return mesh; };

// A wall whose paint and light run from one colour to another, corner by corner: low left, low right, top left, top right.
function shaded( width, height, colours ) {

	const geometry = new PlaneGeometry( width, height, 24, 24 ), { count } = geometry.attributes.position, uv = geometry.attributes.uv, out = new Float32Array( count * 3 );
	const [ a, b, c, d ] = colours.map( colour => new Color( colour ) ), low = new Color(), high = new Color();
	for ( let i = 0; i < count; i ++ ) low.lerpColors( a, b, uv.getX( i ) ).lerp( high.lerpColors( c, d, uv.getX( i ) ), uv.getY( i ) ).toArray( out, i * 3 );
	geometry.setAttribute( 'color', new BufferAttribute( out, 3 ) );
	return new Mesh( geometry, wall( '#ffffff', { vertexColors: true } ) );

}

// The same on any four corners: low left, low right, top left, top right, seen from the painted side.
// tone( u, v ): how light the paint is there, for the shade that gathers in the corners of a room.
function skewed( corners, colours, tone ) {

	const cloth = shaded( 1, 1, colours ), { position } = cloth.geometry.attributes, [ a, b, c, d ] = corners.map( p => new Vector3( ...p ) ), low = new Vector3(), high = new Vector3();
	for ( let i = 0; i < position.count; i ++ ) {

		const u = position.getX( i ) + .5, v = position.getY( i ) + .5;
		low.lerpVectors( a, b, u ).lerp( high.lerpVectors( c, d, u ), v ).toArray( position.array, i * 3 );

	}
	const { uv, color } = cloth.geometry.attributes;
	if ( tone ) for ( let i = 0; i < color.count; i ++ ) { const k = tone( uv.getX( i ), uv.getY( i ) ); color.setXYZ( i, color.getX( i ) * k, color.getY( i ) * k, color.getZ( i ) * k ); }
	cloth.geometry.computeVertexNormals();
	return cloth;

}

// Floor, a wide curve and wall in one sheet of cloth, coloured from the floor up.
// right: other colours for its right side. gain: how much brighter than paint, for a cloth with light of its own.
function seamless( g, colours, { y: floor = 0, back = - 4.2, front = 9, wide = 1, round = 3, right = colours, gain = 1, pure = false, dip = 0 } = {} ) {

	// dip: the floor lies lower in front and rises unseen to its height at the back.
	const outline = dip ? [ [ front, - dip ], [ 0, - dip ], [ - 3.6, - .004 ], [ back, 0 ] ] : [ [ front, 0 ], [ back, 0 ] ];
	for ( let i = 1; i <= 16; i ++ ) { const a = i / 16 * Math.PI / 2; outline.push( [ back - Math.sin( a ) * round, round - Math.cos( a ) * round ] ); }
	outline.push( [ back - round, 11 ] );
	const position = [], colour = [], index = [], ink = new Color(), places = [ - 14, - 5, - 3, - 1, 1, 3, 5, 14 ].map( x => x * wide ), n = places.length;
	const at = ( [ low, mid, high ], y ) => y <= 0 ? new Color( low ) : new Color( mid ).lerp( new Color( high ), Math.min( 1, y / 5 ) );
	outline.forEach( ( [ z, y ], i ) => places.forEach( ( x, k ) => {

		ink.copy( at( colours, y ) ).lerp( at( right, y ), Math.min( 1, Math.max( 0, x / 10 + .5 ) ) );
		position.push( x, y, z );
		colour.push( ...ink.toArray() );
		if ( i && k ) { const p = i * n + k; index.push( p - n - 1, p - n, p, p - n - 1, p, p - 1 ); }

	} ) );
	const cloth = new BufferGeometry();
	cloth.setAttribute( 'position', new BufferAttribute( new Float32Array( position ), 3 ) );
	cloth.setAttribute( 'color', new BufferAttribute( new Float32Array( colour ), 3 ) );
	cloth.setIndex( index );
	cloth.computeVertexNormals();
	// pure: a full colour goes to the screen as it is, where the film curve would turn it pale; and like the painted
	// studio of the film it hardly shows where the lamps are, only the shadows and a soft fall of light.
	const material = wall( '#ffffff', { vertexColors: true, side: DoubleSide, toneMapped: ! pure } );
	// The gain comes after the light: a paint brighter than white makes the reflection formula divide by zero.
	if ( gain !== 1 || pure ) {

		material.onBeforeCompile = shader => { shader.fragmentShader = shader.fragmentShader.replace( '#include <opaque_fragment>', `${ pure ? 'outgoingLight = diffuseColor.rgb * mix( 1., clamp( dot( outgoingLight, vec3( .5 ) ) * ' + gain.toFixed( 3 ) + ' / dot( diffuseColor.rgb, vec3( .5 ) ), 0., 1.2 ), .4 )' : 'outgoingLight *= ' + gain.toFixed( 3 ) };\n#include <opaque_fragment>` ); };
		material.customProgramCacheKey = () => 'triadic cloth ' + gain + pure;

	}
	return put( g, new Mesh( cloth, material ), 0, floor, 0 );

}

// The space of Rose 3: floor, wall behind the dancers, and high up.
const ROSE = [ '#ee9d95', '#f79aa2', '#f9aecb' ];

// The even light of the seamless yellow and pink spaces.
const YELLOW = {
	key: { at: [ - 2.6, 7, 6 ], to: [ 0, .5, - .4 ], power: 150, angle: .7, colour: '#fffaf0', soft: 8 },
	fill: { at: [ 3.6, 4.6, 8.5 ], to: [ 0, 1, - 1 ], power: 95, angle: .8, colour: '#f2f7ff', soft: 8 },
	rim: { at: [ 2.2, 6.5, - 3.4 ], to: [ 0, .8, .8 ], power: 34, angle: .55, colour: '#fff4c8', soft: 8 },
	hemisphere: [ '#f2f8ff', '#ddd2a0', .62 ], environment: .55
};
// The same for a deep stage: the lamps stand farther off and are stronger.
const LONG = {
	key: { at: [ - 5, 17, 14 ], to: [ 0, .5, - 2 ], power: 760, angle: .62, colour: '#fffaf0', soft: 5 },
	fill: { at: [ 7, 11, 18 ], to: [ 0, 1, - 3 ], power: 420, angle: .62, colour: '#f2f7ff', soft: 6 },
	rim: { at: [ 3, 9, - 8 ], to: [ 0, .8, 0 ], power: 60, angle: .6, colour: '#fff4c8', soft: 6 },
	hemisphere: [ '#f2f8ff', '#ddd2a0', .62 ], environment: .55
};
const PINK = {
	key: { at: [ - 3, 7.6, 7 ], to: [ 0, .5, - .4 ], power: 190, angle: .74, colour: '#fff8f4', soft: 8 },
	fill: { at: [ 4, 4.8, 9.5 ], to: [ 0, 1, - 1 ], power: 130, angle: .85, colour: '#f6f4ff', soft: 8 },
	rim: { at: [ 2.5, 6.5, - 3.4 ], to: [ 0, .8, .8 ], power: 40, angle: .55, colour: '#ffe6f2', soft: 8 },
	hemisphere: [ '#f8f6ff', '#e8a8c0', .6 ], environment: .36
};

// Rose 2 is danced from the back wall to close before the camera.
const PINK_LONG = {
	key: { at: [ - 6, 17, 17 ], to: [ 0, .5, 2 ], power: 780, angle: .62, colour: '#fffaf4', soft: 5 },
	fill: { at: [ 8, 9, 20 ], to: [ 0, 1, 2 ], power: 520, angle: .62, colour: '#f8fbf4', soft: 6 },
	rim: { at: [ 3, 9, - 6 ], to: [ 0, .8, 2 ], power: 90, angle: .75, colour: '#ffeaf2', soft: 6 },
	hemisphere: [ '#fbfff6', '#e8b4c4', 1 ], environment: .5
};

// The cage: at says where the middle of its open front stands on the floor. long: a deep floor, with the light farther off, for a dancer who goes away.
function cage( more = {} ) {

	return {
		sky: [ '#fff0a0', '#ecd25a' ],
		measure: { size: 2.02, middle: .465, parts: 4, wire: .0085, lift: .035, at: [ 0, 0, - .745 ], turn: [ 0, 0, 0 ], wider: 0, shadow: true, long: false, ...more },
		build( g, { size, middle, parts, wire, lift, at, turn, wider, shadow, long } ) {

			seamless( g, [ '#eedc0a', '#eedc0a', '#f2d906' ], { back: long ? - 13 : - 9, front: long ? 18 : 9, wide: long ? 1.6 : 1.2, gain: long ? .72 : .84, pure: true } );
			if ( ! size ) return;
			const frame = put( g, new Group(), ...at ), ink = wall( '#1a150c', { roughness: .6 } ), half = size / 2;
			frame.rotation.set( ...turn.map( a => a * Math.PI / 180 ) );
			const rod = ( ...ends ) => {

				const [ from, to ] = ends.map( ( [ x, y, z ] ) => new Vector3( x * ( 1 + wider * ( ( y - lift ) / half - 1 ) ), y, z ) ), one = put( frame, new Mesh( new CylinderGeometry( wire, wire, from.distanceTo( to ) + wire, 10 ), ink ) );
				one.position.lerpVectors( from, to, .5 );
				one.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), to.sub( from ).normalize() );
				one.castShadow = shadow;

			};
			for ( const z of [ 0, - size * middle, - size ] ) for ( const s of [ - half, half ] ) { rod( [ s, lift, z ], [ s, lift + size, z ] ); rod( [ - half, lift + half + s, z ], [ half, lift + half + s, z ] ); }
			for ( let i = 0; i <= parts; i ++ ) {

				const p = - half + size * i / parts, y = p + half + lift;
				if ( i && i < parts ) { rod( [ p, lift, - size ], [ p, lift + size, - size ] ); rod( [ - half, y, - size ], [ half, y, - size ] ); }
				for ( const s of [ - half, half ] ) { rod( [ s, y, 0 ], [ s, y, - size ] ); rod( [ p, s + half + lift, 0 ], [ p, s + half + lift, - size ] ); }

			}

		},
		light: more.long ? LONG : YELLOW
	};

}

export const SETS = {

	// Yellow 1: a square corridor that ends in a pale wall.
	corridor: {
		sky: [ '#ffe27a', '#e3b83a' ],
		// Half the width at the back wall and there where the camera stands, and the height at both: the walls draw together.
		measure: { back: - 8.25, narrow: 1.02, low: 2.05, front: 3.35, wide: 3.65, high: 3.9 },
		build( g, { back, narrow, low, front, wide, high } ) {

			const past = 5, k = ( past - back ) / ( front - back ), w = narrow + ( wide - narrow ) * k, h = low + ( high - low ) * k;
			// Light goes back and forth between the walls of a narrow room; glow stands for it. Shade gathers where two sides
			// meet, the walls are deep in front and brighten towards the pale end, and the floor is lightest where she dances.
			const near = ( d, reach, much ) => 1 - much * Math.exp( - d / reach ), sheet = ( corners, colours, glow, tone ) => { const one = put( g, skewed( corners, colours, tone ) ); if ( glow ) one.material.emissive.set( glow ); };
			sheet( [ [ - w, 0, past ], [ w, 0, past ], [ - narrow, 0, back ], [ narrow, 0, back ] ], [ '#b2920f', '#ac9114', '#b2950c', '#ab9314' ], '#2e2600', ( u, v ) => near( u, .07, .34 ) * near( 1 - u, .07, .34 ) * near( 1 - v, .06, .3 ) * ( .72 + .46 * Math.exp( - ( ( ( v - .52 ) / .3 ) ** 2 ) - ( ( u - .5 ) / .42 ) ** 2 ) ) );
			sheet( [ [ - narrow, low, back ], [ narrow, low, back ], [ - w, h, past ], [ w, h, past ] ], [ '#f2d914', '#ecda24', '#dfc010', '#d8c51e' ], '#968812', ( u, v ) => near( u, .07, .26 ) * near( 1 - u, .07, .26 ) * ( 1.06 - .42 * v ) );
			sheet( [ [ - w, 0, past ], [ - narrow, 0, back ], [ - w, h, past ], [ - narrow, low, back ] ], [ '#bf8c08', '#dfae0c', '#cd9d0c', '#e8c016' ], '#62500a', ( u, v ) => near( v, .12, .34 ) * near( 1 - v, .1, .2 ) * ( .66 + .5 * u * u ) );
			sheet( [ [ narrow, 0, back ], [ w, 0, past ], [ narrow, low, back ], [ w, h, past ] ], [ '#b8a51e', '#948514', '#c6b628', '#a2961e' ], '#4e480c', ( u, v ) => near( v, .12, .34 ) * near( 1 - v, .1, .2 ) * ( .66 + .5 * ( 1 - u ) ** 2 ) );
			const end = put( g, new Mesh( new PlaneGeometry( narrow * 2, low ), wall( '#d2d678', { emissive: '#dfe47a', emissiveIntensity: .52 } ) ), 0, low / 2, back + .01 );
			end.receiveShadow = false;

		},
		light: {
			// One lamp high on our left shapes her; from the right only a little cool light, and from the pale wall an edge of it.
			key: { at: [ - 2.3, 5.6, 3.6 ], to: [ 0, .6, - .5 ], power: 190, angle: .62, colour: '#fffdf8', soft: 8 },
			fill: { at: [ 2.8, 2.6, 6.2 ], to: [ 0, 1.1, - .8 ], power: 34, angle: .5, colour: '#dfe9ff', soft: 8 },
			rim: { at: [ 1.0, 3.2, - 7 ], to: [ 0, .9, 0 ], power: 20, angle: .3, colour: '#fff7c8', soft: 8, shadow: 0 },
			hemisphere: [ '#eef3ff', '#dccb96', .36 ], environment: .5
		}
	},

	// Yellow 2: the corner of a room with a pale disc standing in it.
	disc: { ...room( { disc: 1.2, back: - 2.55, low: 1.65, rises: .4, ridge: .7, bright: .88, shaped: true } ) },
	// Yellow 4: the same corner without the disc, solved anew from its lines in five shots.
	corner: { ...room( { disc: 0, back: - 2.7, low: 1.49, rises: .46, ridge: .75, bright: 1 } ) },

	// Yellow 3: a seamless yellow space with a net of black lines on its floor.
	grid: {
		sky: [ '#fff0a0', '#ecd25a' ],
		measure: { cell: .8, across: 6, rows: 5, left: - 2.4, front: 1.6, line: .017 },
		build( g, { cell, across, rows, left, front, line } ) {

			seamless( g, [ '#dcc400', '#e6cc00', '#f0dc08' ], { gain: 1.75 } );
			const ink = wall( '#17130a' ), wide = across * cell, deep = rows * cell;
			for ( let i = 0; i <= across; i ++ ) put( g, new Mesh( new PlaneGeometry( line, deep + line ), ink ), left + i * cell, .003, front - deep / 2 ).rotation.x = - Math.PI / 2;
			for ( let i = 0; i <= rows; i ++ ) put( g, new Mesh( new PlaneGeometry( wide + line, line ), ink ), left + wide / 2, .0032, front - i * cell ).rotation.x = - Math.PI / 2;

		},
		light: YELLOW
	},
	// Yellow 5: a cage of wire, a cube, behind the dancer; and at each cut of the film somewhere else.
	cage: cage(),
	cageRight: cage( { at: [ 2.29, .02, - .97 ], turn: [ 0, - 24.2, 0 ] } ),
	cageLeft: cage( { at: [ - 3.24, .08, - 3.85 ], turn: [ 0, 24.5, 0 ] } ),
	cageFar: cage( { at: [ - .09, 0, - 6.15 ] } ),
	// Between him and the camera, square to its view and a little wider at the top.
	cageBefore: cage( { at: [ 0, .157, 5.484 ], turn: [ - 3.97, 0, 0 ], wider: .029, shadow: false, long: true } ),
	yellow: cage( { size: 0, long: true } ),

	// Rose 1: a great white hoop, standing free.
	hoop: {
		sky: [ '#ffb4dc', '#e98fb8' ],
		measure: { radius: 1.225, wire: .02, back: - .34 },
		build( g, { radius, wire, back } ) {

			seamless( g, [ '#d668a4', '#ee6cb4', '#fa80d0' ], { right: [ '#d8709c', '#f4709c', '#fb88c0' ], gain: 2.15 } );
			const ring = put( g, new Mesh( new TorusGeometry( radius, wire, 16, 200 ), wall( '#f6f2ee', { roughness: .5, emissive: '#f6f2ee', emissiveIntensity: .12 } ) ), 0, radius + wire, back );
			ring.castShadow = true;

		},
		light: PINK
	},
	// Rose 2: white cords from above, steps at the left, a ramp at the right, all edged in white.
	cords: {
		sky: [ '#ffb0d0', '#e87fa6' ],
		measure: { cords: 11, wide: 1.48, hung: - 2.72, block: .428, steps: 3, tread: .383, front: .03, deep: 1.24, left: - 1.434, right: 1.434, slope: .156 },
		// How high the floor is where a foot stands.
		ground( x, z ) {

			const { block, steps, tread, front, deep, left, right, slope } = this.measure;
			if ( z > front || z < front - deep ) return 0;
			return x > right ? ( x - right ) * slope : x < left ? block / steps * Math.min( steps, Math.ceil( ( left - x ) / tread ) ) : 0;

		},
		build( g, { cords, wide, hung, block, steps, tread, front, deep, left, right, slope } ) {

			seamless( g, [ '#cc6c96', '#ec6cac', '#f684cc' ], { back: - 3.4, right: [ '#cf7088', '#f0708a', '#f7809f' ], gain: 2.15 } );
			const white = wall( '#fbf3ea', { emissive: '#fbf3ea', emissiveIntensity: .18 } ), red = wall( '#ea5a80' ), top = wall( '#ff86ac' );
			const thread = ( points, r = .012 ) => { for ( let i = 1; i < points.length; i ++ ) { const from = new Vector3( ...points[ i - 1 ] ), to = new Vector3( ...points[ i ] ), one = put( g, new Mesh( new CylinderGeometry( r, r, from.distanceTo( to ) + r, 8 ), white ) ); one.position.lerpVectors( from, to, .5 ); one.quaternion.setFromUnitVectors( new Vector3( 0, 1, 0 ), to.sub( from ).normalize() ); } };
			// They hang in a zigzag, and a line on the floor follows it.
			const feet = Array.from( { length: cords }, ( _, i ) => [ - wide / 2 + wide * i / ( cords - 1 ), .012, hung - ( i % 2 ? .2 : 0 ) ] );
			for ( const [ x, y, z ] of feet ) thread( [ [ x, y, z ], [ x, 7, z ] ], .019 );
			thread( feet, .006 );
			const slab = ( points, material ) => { const shape = new BufferGeometry(); shape.setAttribute( 'position', new BufferAttribute( new Float32Array( points.flat() ), 3 ) ); shape.setIndex( points.length === 4 ? [ 0, 1, 2, 0, 2, 3 ] : [ 0, 1, 2 ] ); shape.computeVertexNormals(); put( g, new Mesh( shape, material ) ).castShadow = true; };
			// The block and its steps down to the floor.
			const far = - 7, back = front - deep;
			for ( let i = 0; i < steps; i ++ ) {

				const h = block * ( 1 - i / steps ), x1 = left - tread * ( steps - 1 - i ), x0 = i ? x1 - tread : far;
				slab( [ [ x0, 0, front ], [ x1, 0, front ], [ x1, h, front ], [ x0, h, front ] ], red );
				slab( [ [ x0, h, front ], [ x1, h, front ], [ x1, h, back ], [ x0, h, back ] ], top );
				slab( [ [ x1, 0, front ], [ x1, 0, back ], [ x1, h, back ], [ x1, h, front ] ], red );
				thread( [ [ x0, h, front ], [ x1, h, front ], [ x1, h - block / steps, front ] ] );

			}
			thread( [ [ far, .008, front ], [ left, .008, front ] ], .006 );
			// The ramp rises out of the picture.
			const end = 7, high = ( end - right ) * slope;
			slab( [ [ right, 0, front ], [ end, 0, front ], [ end, high, front ] ], red );
			slab( [ [ right, 0, front ], [ end, high, front ], [ end, high, back ], [ right, 0, back ] ], top );
			thread( [ [ right, .006, front ], [ end, high, front ] ] );
			thread( [ [ right, .008, front ], [ end, .008, front ] ], .006 );

		},
		light: PINK_LONG
	},

	// Rose 3: a seamless rose space and three low steps along its front.
	rose: {
		sky: [ '#ffb9cb', '#f39aa5' ],
		measure: { width: 4.8, front: 1.75, step: .1, tread: .3 },
		build( g, { width, front, step, tread } ) {

			// The dancers stand on the top step, so the floor round the steps lies lower.
			seamless( g, ROSE, { dip: step * 3 } );
			for ( let i = 0; i < 3; i ++ ) {

				const deep = 5.9 + i * tread, across = width + i * .42, tread_ = put( g, new Mesh( new BoxGeometry( across, step, deep ), [ 0, 0, i ? '#ecaaa6' : ROSE[ 0 ], 0, '#dd6c6a', 0 ].map( c => wall( c || '#df6d6b' ) ) ), 0, - step * ( i + .5 ), front - 5.9 / 2 + i * tread / 2 );
				tread_.castShadow = true;

			}

		},
		light: {
			key: { at: [ - 3.2, 7.5, 6 ], to: [ 0, .5, 0 ], power: 330, angle: .62, colour: '#fff4ee' },
			fill: { at: [ 4, 5, 7.5 ], to: [ 0, 1, - 1 ], power: 170, angle: .75, colour: '#ffeef0' },
			rim: { at: [ 2.5, 6.5, - 3.6 ], to: [ 0, 1, 0 ], power: 60, angle: .9, colour: '#ffe4ec' },
			hemisphere: [ '#fff1f4', '#f2a4a8', 1.75 ], environment: .5
		}
	},

	// Black 1: a spiral drawn on a dark floor. Every turn is about twice as wide as the one before.
	spiral: {
		sky: [ '#1c1a26', '#0a0608' ], dark: true,
		measure: { turns: 3.75, start: .237, growth: 2.084, line: .042, tail: 9 },
		build( g, m ) {

			darkFloor( g, '#382c38', 1.2, 7 );
			const points = SETS.spiral.path( m ), left = new Vector3(), way = new Vector3(), position = [], index = [];
			points.forEach( ( [ x, z ], i ) => {

				const a = points[ Math.max( 0, i - 1 ) ], b = points[ Math.min( points.length - 1, i + 1 ) ];
				way.set( b[ 0 ] - a[ 0 ], 0, b[ 1 ] - a[ 1 ] ).normalize();
				left.set( way.z, 0, - way.x ).multiplyScalar( m.line / 2 );
				position.push( x + left.x, .004, z + left.z, x - left.x, .004, z - left.z );
				if ( i ) index.push( i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2 );

			} );
			const line = new BufferGeometry();
			line.setAttribute( 'position', new BufferAttribute( new Float32Array( position ), 3 ) );
			line.setIndex( index );
			line.computeVertexNormals();
			put( g, new Mesh( line, wall( '#f0ece2', { side: DoubleSide, emissive: '#f0ece2', emissiveIntensity: .12 } ) ) );

		},
		// The way out from the middle, as [ x, z ] points; after the last turn it runs off to the right at the back.
		path( { turns, start, growth, tail } ) {

			const points = [], n = Math.round( turns * 72 );
			for ( let i = 0; i <= n; i ++ ) {

				// It ends at the back, heading to the right (x+).
				const t = i / n * turns, a = Math.PI + ( turns - t ) * Math.PI * 2, r = start * growth ** t;
				points.push( [ Math.sin( a ) * r, Math.cos( a ) * r ] );

			}
			const [ x, z ] = points.at( - 1 ), [ px, pz ] = points.at( - 2 ), l = Math.hypot( x - px, z - pz ), dx = ( x - px ) / l, dz = ( z - pz ) / l;
			for ( let i = 1; i <= 24; i ++ ) { const s = i / 24 * tail; points.push( [ x + dx * s, z + dz * s - s * s * .004 ] ); }
			return points;

		},
		light: {
			key: { at: [ - 1.6, 8.5, 4.2 ], to: [ 0, .2, - .4 ], power: 480, angle: .5, colour: '#fff2e2' },
			fill: { at: [ 4.5, 3.4, 5.5 ], to: [ 0, 1, 0 ], power: 90, angle: .5, colour: '#dfe8ff' },
			rim: { at: [ - 3, 4.5, - 5 ], to: [ 0, 1.1, 0 ], power: 130, angle: .6, colour: '#dbe4ff' },
			hemisphere: [ '#6b6a86', '#241018', .28 ], environment: .5
		}
	},

	// Black 2: nothing but the dark.
	void: {
		sky: [ '#15131c', '#080406' ], dark: true,
		measure: {},
		build( g ) { darkFloor( g, '#2a1412', .2, 6.2 ); },
		light: {
			key: { at: [ - 2.5, 6.2, 6.5 ], to: [ 0, .9, 0 ], power: 330, angle: .5, colour: '#fff3e6' },
			fill: { at: [ 4.2, 3.2, 7 ], to: [ 0, 1.2, 0 ], power: 130, angle: .5, colour: '#eaf0ff' },
			rim: { at: [ 0, 5, - 5 ], to: [ 0, 1.2, 0 ], power: 90, angle: .7, colour: '#cdd8ff' },
			hemisphere: [ '#565064', '#2a0f14', .22 ], environment: .5
		}
	},

	// Black 3, and the first moment of 4: a floor of tiles that lies askew.
	tiles: {
		sky: [ '#1c1a26', '#46523f' ], dark: true,
		measure: { tile: .69, turn: 0, radius: 5.5, middle: - .5 },
		build( g, { tile, turn, radius, middle } ) {

			const inks = [ '#a9b59f', '#76908a', '#37363a' ].map( c => new Color( c ) );
			const paint = picture( wall( '#ffffff', { roughness: .72, vertexColors: true } ), 1024, 1024, ( u, v ) => {

				const line = Math.min( u % .5, .5 - u % .5, v % .5, .5 - v % .5 );
				return line < .0165 ? inks[ 2 ] : inks[ ( u < .5 ) === ( v < .5 ) ? 0 : 1 ];

			} );
			paint.map.wrapS = paint.map.wrapT = RepeatWrapping;
			paint.map.repeat.setScalar( 24 / ( tile * 2 ) );
			paint.map.anisotropy = 16;
			paint.vertexColors = true; // the light on the floor ends softly
			const floor = put( g, pool( radius, paint, r => fall( r, radius - 1.5, radius ) ) );
			const { position, uv } = floor.geometry.attributes;
			for ( let i = 0; i < uv.count; i ++ ) uv.setXY( i, position.getX( i ) / 24 + .5, position.getY( i ) / 24 + .5 );
			floor.position.z = middle;
			// Nothing goes under it, except a figure from another picture: see the start of Black 4.
			floor.renderOrder = - 1;
			paint.depthWrite = false;
			floor.rotation.set( - Math.PI / 2, 0, turn * Math.PI / 180 );

		},
		light: {
			key: { at: [ - 1.5, 8.6, 5 ], to: [ 0, 0, - 1.2 ], power: 460, angle: .78, colour: '#fff6e6' },
			fill: { at: [ 3.6, 2.8, 9 ], to: [ 0, 1.2, - 1 ], power: 190, angle: .55, colour: '#fff4e2' },
			rim: { at: [ - 2.5, 5.4, - 8.5 ], to: [ 0, 1.1, - 2 ], power: 150, angle: .65, colour: '#ffe9c4' },
			hemisphere: [ '#6b6a72', '#565e4c', .32 ], environment: .75
		}
	},

	// Black 4: the light finds the Abstract One and nothing else.
	night: {
		sky: [ '#1b1a22', '#050304' ], dark: true,
		measure: {},
		build( g ) { darkFloor( g, '#040203', .1, 2.4 ); },
		light: {
			key: { at: [ - 3.4, 4.6, 4.6 ], to: [ 0, 1.1, 0 ], power: 210, angle: .34, colour: '#fff3df' },
			fill: { at: [ 3.6, 2.2, 5 ], to: [ 0, 1.2, 0 ], power: 34, angle: .4, colour: '#cfdcff' },
			rim: { at: [ 2.8, 3.8, - 4 ], to: [ 0, 1.2, 0 ], power: 90, angle: .5, colour: '#dbe6ff' },
			hemisphere: [ '#3a3a48', '#0a0506', .1 ], environment: .62
		}
	}

};
// His near view shows the ramp and nothing else.
// The tiles lie at another angle in every shot of Black 3.
for ( const turn of [ - 42, - 27, 30 ] ) SETS[ 'tiles' + turn ] = { ...SETS.tiles, measure: { ...SETS.tiles.measure, turn } };
// In the last three it is seen as wide, with a straight far edge.
for ( const turn of [ 22, 28, 38 ] ) SETS[ 'tiles' + turn ] = { ...SETS.tiles, measure: { ...SETS.tiles.measure, turn, radius: 14, middle: 8 } };
SETS.pink = { ...SETS.rose, build: g => seamless( g, ROSE ) }; // the same space without the steps
// Black 2: three steps to the right and a ramp to the left, seen only by their white edges. Solved from the lines in the film.
SETS.climb = {
	...SETS.void,
	measure: { rise: .14, run: .372, first: .7, front: .7, back: - .5, foot: - .9, slope: .131, edge: - 1.3 },
	build( g, m ) {

		darkFloor( g, '#2a1412', .2, 6.2 );
		const paint = wall( '#f0ece2', { emissive: '#f0ece2', emissiveIntensity: .3 } ), dark = wall( '#16090c', { roughness: 1 } );
		const bar = ( x0, y0, x1, y1, z, thick = .016 ) => { const long = Math.hypot( x1 - x0, y1 - y0 ), mesh = put( g, new Mesh( new BoxGeometry( long + thick, thick, thick ), paint ), ( x0 + x1 ) / 2, ( y0 + y1 ) / 2, z ); mesh.rotation.z = Math.atan2( y1 - y0, x1 - x0 ); };
		for ( let i = 0; i < 3; i ++ ) {

			const x = m.first + i * m.run, y = i * m.rise, end = i < 2 ? x + m.run : 7;
			put( g, new Mesh( new BoxGeometry( 7 - x, m.rise, m.front - m.back ), dark ), ( x + 7 ) / 2, y + m.rise / 2 - .004, ( m.front + m.back ) / 2 );
			if ( i ) bar( x, y, x, y + m.rise, m.front );
			bar( x, y + m.rise, end, y + m.rise, m.front );

		}
		// The front of the first step is white.
		put( g, new Mesh( new BoxGeometry( .008, m.rise, m.front - m.back ), wall( '#cfe0bc', { emissive: '#cfe0bc', emissiveIntensity: .25 } ) ), m.first - .004, m.rise / 2, ( m.front + m.back ) / 2 );
		const long = 5, ramp = put( g, new Mesh( new BoxGeometry( long, .02, 1.3 ), dark ), m.foot - long / 2, long / 2 * m.slope - .012, m.edge - .65 );
		ramp.rotation.z = - Math.atan( m.slope );
		bar( m.foot, .004, m.foot - long, long * m.slope, m.edge, .036 );

	},
	ground: ( x, z ) => {

		const m = SETS.climb.measure;
		if ( z < m.front && z > m.back - .3 && x > m.first ) return m.rise * Math.min( 3, 1 + Math.floor( ( x - m.first ) / m.run ) );
		return z < m.edge && x < m.foot ? ( m.foot - x ) * m.slope : 0;

	}
};
// The Abstract One in the film: a lamp on either side and hardly any from the front, so that every form has two bright flanks and a
// dark middle, and what is black is gone.
SETS.halves = {
	...SETS.night, build() {},
	light: {
		key: { at: [ - 4.8, 2.1, .75 ], to: [ .15, 1.15, 0 ], power: 130, angle: .4, colour: '#f3f1dc', shadow: 0 },
		fill: { at: [ 4.8, 2.1, .9 ], to: [ .15, 1.15, 0 ], power: 125, angle: .4, colour: '#fff0dc', shadow: 0 },
		rim: { at: [ - 1.2, 3.4, 5 ], to: [ .15, 1.2, 0 ], power: 9, angle: .4, colour: '#e8ecff', shadow: 0 },
		hemisphere: [ '#3a3a48', '#0a0506', .04 ], environment: .22
	}
};
SETS.dark = { ...SETS.night, build() {} }; // no floor at all, for near views
SETS.ramp = { ...SETS.cords, measure: { ...SETS.cords.measure, cords: 0 } };

// Its walls meet at a right angle. The ceiling comes down towards the corner, by rises along the walls and by ridge in
// the middle, metres to a metre: beside the disc the film shows it lower than the disc is high.
// shaped: one lamp leads, and shade gathers towards the edges and the corner.
function room( { disc, back, low, rises, ridge, bright, shaped = false } ) {

	return {
		sky: [ '#fff0a0', '#ecd25a' ],
		measure: { back, wall: 9, low, rises, ridge, disc },
		build( g, { back, wall: long, low, rises, ridge, disc: r } ) {

			const deep = long * Math.SQRT1_2, high = low + deep * rises, top = low + deep * ridge, tone = f => shaped ? f : undefined, near = ( d, reach, much ) => 1 - much * Math.exp( - d / reach ), floor = put( g, shaded( 14, 14, [ '#d5b900', '#d3bf04', '#d8c509', '#d8c90b' ] ), 0, 0, back + 6.2 );
			floor.rotation.x = - Math.PI / 2;
			put( g, skewed( [ [ - deep, 0, back + deep ], [ 0, 0, back ], [ - deep, high, back + deep ], [ 0, low, back ] ], [ '#e9b005', '#d9bf0a', '#f2c60b', '#dfcf14' ], tone( ( u, v ) => near( v, .1, .3 ) * near( 1 - u, .05, .22 ) * ( .7 + .42 * u ) ) ) );
			put( g, skewed( [ [ 0, 0, back ], [ deep, 0, back + deep ], [ 0, low, back ], [ deep, high, back + deep ] ], [ '#b6b718', '#c0b40f', '#bfc324', '#c9c019' ], tone( ( u, v ) => near( v, .1, .3 ) * near( u, .05, .22 ) * ( 1.08 - .44 * u ) ) ) );
			const roof = side => skewed( side < 0 ? [ [ - deep, low, back ], [ 0, low, back ], [ - deep, high, back + deep ], [ 0, top, back + deep ] ] : [ [ 0, low, back ], [ deep, low, back ], [ 0, top, back + deep ], [ deep, high, back + deep ] ], [ '#ecd01c', '#ead222', '#f0cd16', '#eecf1c' ] );
			for ( const side of [ - 1, 1 ] ) { const one = put( g, roof( side ) ); if ( ridge ) one.material.emissive.set( '#8a7400' ); }
			if ( ridge ) g.traverse( part => { if ( part.isMesh && part !== floor ) part.receiveShadow = false; } );
			if ( ! r ) return;
			const plate = put( g, new Mesh( new CylinderGeometry( r, r, .03, 128 ), wall( '#e9ef58', { emissive: '#e2ee40', emissiveIntensity: .24 } ) ), 0, r, back + r + .06 );
			plate.rotation.x = Math.PI / 2;

		},
		light: shaped ? {
			key: { at: [ - 2.8, 6.2, 4.4 ], to: [ 0, .5, .2 ], power: 178, angle: .6, colour: '#fffdf8', soft: 8 },
			fill: { at: [ 3.2, 2.8, 7 ], to: [ 0, 1.2, 0 ], power: 34, angle: .55, colour: '#dfe9ff', soft: 8 },
			rim: { at: [ 1.5, 6, - 2 ], to: [ 0, 1.2, .4 ], power: 26, angle: .8, colour: '#fff0b0' },
			hemisphere: [ '#eef3ff', '#dccb96', .38 ], environment: .54
		} : {
			key: { at: [ - 1.6, 7.2, 4.6 ], to: [ 0, .5, .2 ], power: 150 * bright, angle: .62, colour: '#fffaf0', soft: 8 },
			fill: { at: [ 3, 3, 7 ], to: [ 0, 1.2, 0 ], power: 80 * bright, angle: .55, colour: '#f6f8ff', soft: 8 },
			rim: { at: [ 1.5, 6, - 2 ], to: [ 0, 1.2, .4 ], power: 26, angle: .8, colour: '#fff0b0' },
			hemisphere: [ '#f4f7ff', '#ece2b8', .45 * bright ], environment: .78 * bright
		}
	};

}
// A round floor that sinks into the dark towards its edge, so that no horizon shows.
const fall = ( r, from, to ) => { const t = Math.min( 1, Math.max( 0, ( r - from ) / ( to - from ) ) ); return ( 1 - t * t * ( 3 - 2 * t ) ) ** 2; };
function pool( radius, material, light, colour = '#ffffff' ) {

	const geometry = new RingGeometry( 0, radius, 96, 48 ), { position } = geometry.attributes, ink = new Color( colour ), out = new Float32Array( position.count * 3 );
	for ( let i = 0; i < position.count; i ++ ) { const k = light( Math.hypot( position.getX( i ), position.getY( i ) ) ); out[ i * 3 ] = ink.r * k; out[ i * 3 + 1 ] = ink.g * k; out[ i * 3 + 2 ] = ink.b * k; }
	geometry.setAttribute( 'color', new BufferAttribute( out, 3 ) );
	return new Mesh( geometry, material );

}
function darkFloor( g, colour, from, to ) {

	// Hardly any shine: at a low angle a black floor would otherwise reflect the room and show where it ends.
	put( g, pool( 9, new MeshPhysicalMaterial( { roughness: .9, specularIntensity: .08, vertexColors: true } ), r => fall( r, from, to ), colour ) ).rotation.x = - Math.PI / 2;

}

// A title, filling the view of a camera at [ 0, 1, 4 ] that looks at [ 0, 1, 0 ].
export function titleCard( [ word, ...lines ], [ ground, ink ] ) {

	const material = new MeshBasicMaterial( { color: ground, toneMapped: false } );
	if ( typeof document !== 'undefined' ) {

		const canvas = document.createElement( 'canvas' ), c = canvas.getContext( '2d' );
		canvas.width = 2048;
		canvas.height = 1536;
		c.fillStyle = ground;
		c.fillRect( 0, 0, 2048, 1536 );
		c.fillStyle = ink;
		c.textAlign = 'center';
		const font = '"Futura", "Century Gothic", "Avenir Next", "Helvetica Neue", sans-serif', few = lines.length < 2;
		c.font = `500 ${ few ? 180 : 90 }px ${ font }`;
		c.fillText( word.toLowerCase(), 1024, lines[ 0 ] ? ( few ? 760 : 420 ) : 820 );
		c.font = `400 ${ few ? 58 : 50 }px ${ font }`;
		lines.forEach( ( line, i ) => c.fillText( line.toLowerCase(), 1024, ( few ? 900 : 560 ) + i * 78 ) );
		material.map = new CanvasTexture( canvas );
		material.map.colorSpace = SRGBColorSpace;
		material.map.anisotropy = 8;
		material.color.set( '#ffffff' );

	}
	const sheet = new Mesh( new PlaneGeometry( 4, 3 ), material );
	sheet.position.set( 0, 1, 0 );
	return sheet;

}

// One set of lamps for all the dances: they are moved and dimmed between them. The number of lamps never changes, so
// that nothing has to be prepared anew at a cut.
export class Lights extends Group {

	constructor( renderer, { shadow = 2048 } = {} ) {

		super();
		this.name = 'Light';
		this.hemisphere = new HemisphereLight();
		this.add( this.hemisphere );
		this.lamps = {};
		this.power = { key: 0, fill: 0, rim: 0, hemisphere: 0 };
		for ( const [ name, size, radius ] of [ [ 'key', shadow, 5 ], [ 'fill', shadow / 2, 7 ], [ 'rim', shadow / 2, 4 ] ] ) {

			const lamp = this.lamps[ name ] = new SpotLight( '#ffffff', 0, 0, .5, .85, 2 );
			lamp.name = name;
			lamp.castShadow = true;
			lamp.shadow.mapSize.setScalar( size );
			lamp.shadow.radius = radius;
			lamp.shadow.camera.near = 1;
			lamp.shadow.camera.far = 45; // past the backdrop, which would lie in shadow beyond it
			lamp.shadow.bias = - .0012;
			lamp.shadow.normalBias = .035;
			this.add( lamp, lamp.target );

		}
		this.maps = {};
		this.maker = renderer?.isWebGLRenderer ? new PMREMGenerator( renderer ) : null;

	}

	set( name, set ) {

		const { light } = set;
		for ( const lamp of [ 'key', 'fill', 'rim' ] ) {

			const { at, to, power, angle, colour, soft = 5, shadow = 1 } = light[ lamp ], spot = this.lamps[ lamp ];
			spot.position.set( ...at );
			spot.target.position.set( ...to );
			spot.intensity = this.power[ lamp ] = power;
			spot.angle = angle;
			spot.shadow.radius = soft;
			spot.shadow.intensity = shadow;
			spot.color.set( colour );

		}
		const [ sky, ground, power ] = light.hemisphere;
		this.hemisphere.color.set( sky );
		this.hemisphere.groundColor.set( ground );
		this.hemisphere.intensity = this.power.hemisphere = power;
		return this.maker && ( this.maps[ name ] ??= this.surroundings( set ) );

	}

	dim( power ) {

		for ( const key in this.lamps ) this.lamps[ key ].intensity = this.power[ key ] * power;
		this.hemisphere.intensity = this.power.hemisphere * power;

	}

	// What the metal and the lacquer mirror: the colour of the row, and the studio's soft boxes.
	surroundings( { sky: [ high, low ], light, dark = false } ) {

		const scene = new Scene(), shell = new Mesh( new BoxGeometry( 12, 8, 12 ), [ high, high, high, low, high, high ].map( colour => new MeshBasicMaterial( { color: new Color( colour ).lerp( new Color( '#c9cdd2' ), .5 ).multiplyScalar( dark ? .4 : 1 ), side: BackSide } ) ) );
		scene.add( shell );
		for ( const [ x, y, z, w, h, power ] of [ [ - 3.4, 2.6, 4, 3.4, 2.4, 7 ], [ 3.8, 1.6, 3.4, 1.4, 3.2, 4 ], [ 0, 3.8, 0, 4, 2, 5 ], [ 2.5, 2.4, - 4.6, 2.4, .9, 4 ], [ 0, .2, 5.6, 5, 2, .9 ] ] ) {

			const box = new Mesh( new PlaneGeometry( w, h ), new MeshBasicMaterial( { color: new Color( light.key.colour ).multiplyScalar( power * ( dark ? 1.7 : 1 ) ), side: DoubleSide } ) );
			box.position.set( x, y, z );
			box.lookAt( 0, 0, 0 );
			scene.add( box );

		}
		return this.maker.fromScene( scene, .03 ).texture;

	}

	dispose() { this.maker?.dispose(); for ( const key in this.maps ) this.maps[ key ].dispose(); for ( const key in this.lamps ) this.lamps[ key ].dispose(); }

}
