// The workshop: ways of making costume parts and hanging them on a figure. Every measurement is in metres.

import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DataTexture, Group, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import { Dancer, dressed } from './dancer.js';
import { Tube, profile } from './tube.js';

export { profile };

// A smooth curve through [ radius, height ] points; a point with a third value 1 stays a corner.
export function curve( points, detail = 8 ) {

	const out = [], part = [];
	const flush = () => {

		if ( part.length < 3 ) out.push( ...part.map( p => new Vector2( p[ 0 ], p[ 1 ] ) ) );
		else {

			const line = new CatmullRomCurve3( part.map( p => new Vector3( p[ 0 ], p[ 1 ], 0 ) ), false, 'centripetal' );
			for ( let i = 0, n = ( part.length - 1 ) * detail; i <= n; i ++ ) { const p = line.getPoint( i / n ); out.push( new Vector2( Math.max( 0, p.x ), p.y ) ); }

		}

	};
	for ( const p of points ) {

		part.push( p );
		if ( p[ 2 ] && part.length > 1 ) { flush(); part.length = 0; part.push( p ); }

	}
	if ( part.length > 1 ) flush();
	return out.filter( ( p, i ) => ! i || p.distanceTo( out[ i - 1 ] ) > 1e-5 );

}

// A limb's outline whose top, above place 0, is rounded off.
export const domed = ( shape, s, start ) => s < 0 && start < 0 ? shape( 0 ) * Math.sqrt( Math.max( 0, 1 - ( s / start ) ** 2 ) ) : shape( s );

export class Costume extends Group {

	constructor( figure ) {

		super();
		this.figure = figure;
		this.tubes = [];
		this.moving = []; // ( time, state ) => {}, for parts with a life of their own
		figure.add( this );

	}

	// Hang an object on a joint.
	on( joint, object, x = 0, y = 0, z = 0 ) {

		object.position.set( x, y, z );
		object.traverse( part => { if ( part.isMesh ) part.castShadow = part.receiveShadow = true; } );
		this.figure.joints[ joint ].add( object );
		return object;

	}

	// Turned on the lathe: an outline of [ radius, height ] points. paint( t, height, radius, angle ) colours it.
	turned( joint, points, material, { sides = 96, detail = 8, paint, scale, at = [ 0, 0, 0 ] } = {} ) {

		const outline = curve( points, detail ), geometry = new LatheGeometry( outline, sides );
		if ( paint ) paintLathe( material, outline, paint );
		if ( scale ) geometry.scale( ...scale ), geometry.computeVertexNormals();
		return this.on( joint, new Mesh( geometry, material ), ...at );

	}

	ball( joint, radius, material, at = [ 0, 0, 0 ], detail = 48 ) {

		return this.on( joint, new Mesh( new SphereGeometry( radius, detail, detail * .75 | 0 ), material ), ...at );

	}

	// A lying ring, such as a padded belt or a rolled edge.
	ring( joint, radius, tube, material, at = [ 0, 0, 0 ], { flat = 1, sides = 96 } = {} ) {

		const geometry = new TorusGeometry( radius, tube, 24, sides );
		geometry.rotateX( Math.PI / 2 );
		if ( flat !== 1 ) geometry.scale( 1, flat, 1 ), geometry.computeVertexNormals();
		return this.on( joint, new Mesh( geometry, material ), ...at );

	}

	// A soft limb; see Tube.
	tube( joints, options ) {

		const tube = new Tube( joints, options );
		this.tubes.push( tube );
		this.add( tube );
		return tube;

	}

	// A whole dancer's body; see Dancer. It goes first, because it says where the head is.
	dancer( options ) {

		const dancer = this.body = new Dancer( this.figure, options );
		this.add( dancer );
		return dancer;

	}

	// The same in the usual garments; see dressed.
	dress( who, outfit, options ) { return this.dancer( { who, garments: dressed( who, outfit ), ...options } ); }

	update( time, state ) {

		if ( this.body ) { this.body.time = time; this.body.update(); }
		for ( const tube of this.tubes ) if ( tube.visible ) tube.follow( this.figure );
		for ( const move of this.moving ) move( time, state );

	}

}

// Turned parts are painted with a picture, so that the edges of the colours stay sharp close up. A paint that looks only
// at the place along the outline gives rings and needs a single column.
function paintLathe( material, outline, paint ) {

	let total = 0;
	const lengths = outline.map( ( p, i ) => total += i ? p.distanceTo( outline[ i - 1 ] ) : 0 ), last = outline.length - 1;
	return picture( material, paint.length > 1 ? 2048 : 1, 1024, ( u, v ) => {

		const at = v * last, i = Math.min( last - 1, Math.floor( at ) ), k = at - i, mix = ( a, b ) => a + ( b - a ) * k;
		return paint( mix( lengths[ i ], lengths[ i + 1 ] ) / total, mix( outline[ i ].y, outline[ i + 1 ].y ), mix( outline[ i ].x, outline[ i + 1 ].x ), u * Math.PI * 2 );

	} );

}
// Gives a material a picture painted by a function of the surface's two coordinates.
export function picture( material, width, height, paint ) {

	const data = new Uint8Array( width * height * 4 ), ink = new Color(), out = {};
	for ( let j = 0, n = 0; j < height; j ++ ) for ( let i = 0; i < width; i ++, n += 4 ) {

		ink.set( paint( ( i + .5 ) / width, ( j + .5 ) / height ) ).getRGB( out, SRGBColorSpace );
		data[ n ] = out.r * 255 + .5; data[ n + 1 ] = out.g * 255 + .5; data[ n + 2 ] = out.b * 255 + .5; data[ n + 3 ] = 255;

	}
	const map = new DataTexture( data, width, height );
	map.colorSpace = SRGBColorSpace;
	map.wrapS = RepeatWrapping;
	map.generateMipmaps = true;
	map.minFilter = LinearMipmapLinearFilter;
	map.magFilter = LinearFilter;
	map.anisotropy = 8;
	map.needsUpdate = true;
	material.map = map;
	material.vertexColors = false;
	return material;

}

// Bands of colour: [ [ upTo, colour ], ... ] with soft or sharp edges.
export function bands( list, soft = 0 ) {

	const inks = list.map( ( [ to, colour ] ) => [ to, new Color( colour ) ] ), out = new Color();
	return t => {

		let i = 0;
		while ( i < inks.length - 1 && t > inks[ i ][ 0 ] ) i ++;
		out.copy( inks[ i ][ 1 ] );
		if ( soft && i < inks.length - 1 ) { const near = ( t - inks[ i ][ 0 ] ) / soft + 1; if ( near > 0 ) out.lerp( inks[ i + 1 ][ 1 ], near * .5 ); }
		return out;

	};

}

// A thin flat or bowed panel from an outline in the plane of two axes, with thickness.
export function tubeAlong( points, radius, { closed = false, segments = 160, sides = 10 } = {} ) {

	return new TubeGeometry( new CatmullRomCurve3( points.map( p => new Vector3( ...p ) ), closed, 'centripetal' ), segments, radius, sides, closed );

}

// A surface from a function ( u, v ) => [ x, y, z ].
export function sheet( at, across, along ) {

	const position = new Float32Array( ( across + 1 ) * ( along + 1 ) * 3 ), uv = new Float32Array( ( across + 1 ) * ( along + 1 ) * 2 ), index = [];
	for ( let j = 0, n = 0; j <= along; j ++ ) for ( let i = 0; i <= across; i ++, n ++ ) {

		position.set( at( i / across, j / along ), n * 3 );
		uv.set( [ i / across, j / along ], n * 2 );
		if ( i < across && j < along ) index.push( n, n + 1, n + across + 1, n + 1, n + across + 2, n + across + 1 );

	}
	const geometry = new BufferGeometry();
	geometry.setAttribute( 'position', new BufferAttribute( position, 3 ) );
	geometry.setAttribute( 'uv', new BufferAttribute( uv, 2 ) );
	geometry.setIndex( index );
	geometry.computeVertexNormals();
	return geometry;

}
