// The stage for each dance, and its light. Schlemmer asked for coloured hangings: lemon yellow, rose, black. The rooms,
// steps and floor drawings inside them are from the television film of about 1968–70 (see ../DOSSIER.md). Lengths in metres, taken from its frames.

import { BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PMREMGenerator, RepeatWrapping, RingGeometry, Scene, SpotLight, SRGBColorSpace, Vector3 } from 'three';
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
function skewed( corners, colours ) {

	const cloth = shaded( 1, 1, colours ), { position } = cloth.geometry.attributes, [ a, b, c, d ] = corners.map( p => new Vector3( ...p ) ), low = new Vector3(), high = new Vector3();
	for ( let i = 0; i < position.count; i ++ ) {

		const u = position.getX( i ) + .5, v = position.getY( i ) + .5;
		low.lerpVectors( a, b, u ).lerp( high.lerpVectors( c, d, u ), v ).toArray( position.array, i * 3 );

	}
	cloth.geometry.computeVertexNormals();
	return cloth;

}

export const SETS = {

	// Yellow 1: a square corridor that ends in a pale wall.
	corridor: {
		sky: [ '#ffe27a', '#e3b83a' ],
		// Half the width at the back wall and there where the camera stands, and the height at both: the walls draw together.
		measure: { back: - 8.25, narrow: 1.02, low: 2.05, front: 3.35, wide: 3.65, high: 3.9 },
		build( g, { back, narrow, low, front, wide, high } ) {

			const past = 5, k = ( past - back ) / ( front - back ), w = narrow + ( wide - narrow ) * k, h = low + ( high - low ) * k;
			const sheet = ( corners, colours ) => put( g, skewed( corners, colours ) );
			sheet( [ [ - w, 0, past ], [ w, 0, past ], [ - narrow, 0, back ], [ narrow, 0, back ] ], [ '#b39310', '#b19611', '#b69207', '#b0970d' ] );
			sheet( [ [ - narrow, low, back ], [ narrow, low, back ], [ - w, h, past ], [ w, h, past ] ], [ '#e0c912', '#dacd21', '#e3d41c', '#ddd92e' ] );
			sheet( [ [ - w, 0, past ], [ - narrow, 0, back ], [ - w, h, past ], [ - narrow, low, back ] ], [ '#b79207', '#bc980a', '#bd9c0e', '#bc9b0c' ] );
			sheet( [ [ narrow, 0, back ], [ w, 0, past ], [ narrow, low, back ], [ w, h, past ] ], [ '#9d911f', '#9c9224', '#a19726', '#a49e30' ] );
			const end = put( g, new Mesh( new PlaneGeometry( narrow * 2, low ), wall( '#ded75c', { emissive: '#dcd860', emissiveIntensity: .4 } ) ), 0, low / 2, back + .01 );
			end.receiveShadow = false;

		},
		light: {
			key: { at: [ - .6, 6.8, 3.4 ], to: [ 0, .4, - .4 ], power: 150, angle: .7, colour: '#fffaf0', soft: 8 },
			fill: { at: [ 2.4, 3.2, 6.5 ], to: [ 0, 1.1, - .6 ], power: 90, angle: .55, colour: '#f6f8ff', soft: 8 },
			rim: { at: [ - 1.4, 3.4, - 6 ], to: [ 0, 1.2, 0 ], power: 14, angle: .8, colour: '#fff8dc', soft: 8 },
			hemisphere: [ '#f4f7ff', '#e6d9ae', .45 ], environment: .72
		}
	},

	// Yellow 2: the corner of a room with a pale disc standing in it.
	disc: { ...room( { disc: 1.32 } ) },
	// Yellow 4: the bare corner.
	corner: { ...room( { disc: 0 } ) },

	// Rose 3: a seamless rose space and three low steps along its front.
	rose: {
		sky: [ '#ffb9cb', '#f39aa5' ],
		measure: { width: 4.8, front: 1.75, step: .1, tread: .3 },
		build( g, { width, front, step, tread } ) {

			// Floor, a wide curve, wall: one sheet of cloth.
			const outline = [ [ 9, 0 ], [ - 4.2, 0 ] ];
			for ( let i = 1; i <= 16; i ++ ) { const a = i / 16 * Math.PI / 2; outline.push( [ - 4.2 - Math.sin( a ) * 3, 3 - Math.cos( a ) * 3 ] ); }
			outline.push( [ - 7.2, 11 ] );
			const position = [], colour = [], index = [], low = new Color( '#e79a96' ), mid = new Color( '#f2a0ae' ), high = new Color( '#f6b4cd' ), ink = new Color();
			outline.forEach( ( [ z, y ], i ) => {

				if ( y === 0 ) ink.copy( low ); else ink.copy( mid ).lerp( high, Math.min( 1, y / 5 ) );
				for ( const x of [ - 14, 14 ] ) { position.push( x, y, z ); colour.push( ...ink.toArray() ); }
				if ( i ) index.push( i * 2 - 2, i * 2 - 1, i * 2 + 1, i * 2 - 2, i * 2 + 1, i * 2 );

			} );
			const cloth = new BufferGeometry();
			cloth.setAttribute( 'position', new BufferAttribute( new Float32Array( position ), 3 ) );
			cloth.setAttribute( 'color', new BufferAttribute( new Float32Array( colour ), 3 ) );
			cloth.setIndex( index );
			cloth.computeVertexNormals();
			// The dancers stand on the top step, so the floor round the steps lies lower.
			put( g, new Mesh( cloth, wall( '#ffffff', { vertexColors: true, side: DoubleSide } ) ), 0, - step * 3, 0 );
			for ( let i = 0; i < 3; i ++ ) {

				const deep = 5.9 + i * tread, across = width + i * .42, tread_ = put( g, new Mesh( new BoxGeometry( across, step, deep ), [ 0, 0, '#ecaaa6', 0, '#dd6c6a', 0 ].map( c => wall( c || '#df6d6b' ) ) ), 0, - step * ( i + .5 ), front - 5.9 / 2 + i * tread / 2 );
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
		measure: { turns: 3.75, start: .2, growth: 2.17, line: .034, tail: 9 },
		build( g, m ) {

			darkFloor( g, '#3a2030', 1.5, 8.6 );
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
		build( g ) { darkFloor( g, '#43191f', .2, 6.2 ); },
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
		measure: { tile: .78, turn: 14 },
		build( g, { tile, turn } ) {

			const inks = [ '#bccba4', '#87a097', '#3f3e41' ].map( c => new Color( c ) );
			const paint = picture( wall( '#ffffff', { roughness: .72, vertexColors: true } ), 1024, 1024, ( u, v ) => {

				const line = Math.min( u % .5, .5 - u % .5, v % .5, .5 - v % .5 );
				return line < .0165 ? inks[ 2 ] : inks[ ( u < .5 ) === ( v < .5 ) ? 0 : 1 ];

			} );
			paint.map.wrapS = paint.map.wrapT = RepeatWrapping;
			paint.map.repeat.setScalar( 24 / ( tile * 2 ) );
			paint.map.anisotropy = 16;
			const floor = put( g, pool( 5.4, paint, r => fall( r, 3.4, 5.9 ) ) );
			const { position, uv } = floor.geometry.attributes;
			for ( let i = 0; i < uv.count; i ++ ) uv.setXY( i, position.getX( i ) / 24 + .5, position.getY( i ) / 24 + .5 );
			floor.position.z = - .5;
			floor.rotation.set( - Math.PI / 2, 0, turn * Math.PI / 180 );

		},
		light: {
			key: { at: [ - 1.5, 8.2, 5.5 ], to: [ 0, 0, 1.4 ], power: 380, angle: .66, colour: '#fff6e6' },
			fill: { at: [ 3.6, 2.8, 11 ], to: [ 0, 1.2, 3 ], power: 150, angle: .55, colour: '#fff4e2' },
			rim: { at: [ - 2.5, 5, - 5.5 ], to: [ 0, 1.1, 0 ], power: 120, angle: .65, colour: '#ffe9c4' },
			hemisphere: [ '#6b6a72', '#565e4c', .32 ], environment: .75
		}
	},

	// Black 4: the light finds the Abstract One and nothing else.
	night: {
		sky: [ '#1b1a22', '#050304' ], dark: true,
		measure: {},
		build( g ) { darkFloor( g, '#0a0607', .2, 4.6 ); },
		light: {
			key: { at: [ - 3.4, 4.6, 4.6 ], to: [ 0, 1.1, 0 ], power: 210, angle: .34, colour: '#fff3df' },
			fill: { at: [ 3.6, 2.2, 5 ], to: [ 0, 1.2, 0 ], power: 34, angle: .4, colour: '#cfdcff' },
			rim: { at: [ 2.8, 3.8, - 4 ], to: [ 0, 1.2, 0 ], power: 90, angle: .5, colour: '#dbe6ff' },
			hemisphere: [ '#3a3a48', '#0a0506', .1 ], environment: .62
		}
	}

};

function room( { disc } ) {

	return {
		sky: [ '#fff0a0', '#ecd25a' ],
		measure: { back: - 2.7, wall: 9, height: 3.3, disc },
		build( g, { back, wall: long, height, disc: r } ) {

			const half = long / 2 * Math.SQRT1_2, floor = put( g, shaded( 14, 14, [ '#d5b900', '#d3bf04', '#d8c509', '#d8c90b' ] ), 0, 0, back + 6.2 );
			floor.rotation.x = - Math.PI / 2;
			const left = put( g, shaded( long, height, [ '#e9b005', '#d9bf0a', '#f2c60b', '#dfcf14' ] ), - half, height / 2, back + half );
			left.rotation.y = Math.PI / 4;
			const right = put( g, shaded( long, height, [ '#b6b718', '#c0b40f', '#bfc324', '#c9c019' ] ), half, height / 2, back + half );
			right.rotation.y = - Math.PI / 4;
			put( g, shaded( 14, 14, [ '#ecd01c', '#ead222', '#f0cd16', '#eecf1c' ] ), 0, height, back + 6.2 ).rotation.x = Math.PI / 2;
			if ( ! r ) return;
			const plate = put( g, new Mesh( new CylinderGeometry( r, r, .03, 128 ), wall( '#f4f07a', { emissive: '#ece95e', emissiveIntensity: .22 } ) ), 0, r, back + r + .06 );
			plate.rotation.x = Math.PI / 2;

		},
		light: {
			key: { at: [ - 1.6, 7.2, 4.6 ], to: [ 0, .5, .2 ], power: 150, angle: .62, colour: '#fffaf0', soft: 8 },
			fill: { at: [ 3, 3, 7 ], to: [ 0, 1.2, 0 ], power: 80, angle: .55, colour: '#f6f8ff', soft: 8 },
			rim: { at: [ 1.5, 6, - 2 ], to: [ 0, 1.2, .4 ], power: 26, angle: .8, colour: '#fff0b0' },
			hemisphere: [ '#f4f7ff', '#ece2b8', .45 ], environment: .78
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

	put( g, pool( 9, wall( '#ffffff', { roughness: .82, vertexColors: true } ), r => fall( r, from, to ), colour ) ).rotation.x = - Math.PI / 2;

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
			lamp.shadow.camera.far = 18;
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

			const { at, to, power, angle, colour, soft = 5 } = light[ lamp ], spot = this.lamps[ lamp ];
			spot.position.set( ...at );
			spot.target.position.set( ...to );
			spot.intensity = this.power[ lamp ] = power;
			spot.angle = angle;
			spot.shadow.radius = soft;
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
