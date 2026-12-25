// The workshop: ways of making costume parts and hanging them on a figure. Every measurement is in metres.

import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DataTexture, Group, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, RepeatWrapping, SphereGeometry, SRGBColorSpace, TorusGeometry, TubeGeometry, Vector2, Vector3 } from 'three';
import { materials as M } from './materials.js';
import { facePaint, handGeometry, headGeometry, shoeGeometry } from './people.js';
import { Dancer } from './dancer.js';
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

	head( { paint, scale = 1, hidden = false, skin } = {} ) {

		const head = this.on( 'head', new Mesh( headGeometry(), M.skin( { map: facePaint( { ...paint, ...( skin ? { skin } : {} ) } ) } ) ) );
		head.scale.setScalar( scale );
		head.visible = ! hidden;
		return head;

	}

	hands( kind, material, sides = [ 'L', 'R' ], scale = 1 ) {

		return sides.map( side => {

			const hand = this.on( side + 'wrist', new Mesh( handGeometry( kind, side ), material ) );
			hand.scale.setScalar( scale );
			return hand;

		} );

	}

	shoes( kind, left, right = left ) {

		const { ankle, foot } = this.figure.size;
		return [ [ 'L', left ], [ 'R', right ] ].map( ( [ side, material ] ) => this.on( side + 'ankle', new Mesh( shoeGeometry( kind, ankle, foot ), material ) ) );

	}

	// Tights: hip to ankle, with the shape of a dancer's leg.
	legs( material, { full = 1, start, end = .985, thigh = .078, knee = .053, calf = .053, ankle = .034, colour } = {} ) {

		const shape = profile( [ [ 0, thigh * 1.06 ], [ .12, thigh * 1.04 ], [ .3, thigh * .86 ], [ .5, knee ], [ .57, knee * .93 ], [ .68, calf ], [ .8, calf * .82 ], [ .93, ankle ], [ 1, ankle * 1.04 ] ].map( ( [ s, r ] ) => [ s, r * full ] ) );
		const { size } = this.figure, top = start ?? - thigh * .8 / ( size.thigh + size.shin );
		return [ 'L', 'R' ].map( side => this.tube( [ side + 'hip', side + 'knee', side + 'ankle' ], {
			material, start: top, end, colour, rings: 52, fillet: .06, dome: top < 0,
			shape: ( s, a ) => { const r = domed( shape, s, top ), back = Math.max( 0, - Math.sin( a ) ); return [ r * .97, r * ( 1 + ( s > .55 ? .16 * back * Math.exp( - ( ( ( s - .68 ) / .1 ) ** 2 ) ) : 0 ) ), s > .55 ? - .004 : 0 ]; }
		} ) );

	}

	arms( material, { upper = .046, elbow = .036, fore = .037, wrist = .0245, end = 1.0, colour, fillet = .05, rings = 44, shape, yoke = false } = {} ) {

		const { size } = this.figure, start = - upper / ( size.upperArm + size.foreArm );
		const along = shape ?? profile( [ [ 0, upper ], [ .1, upper * 1.08 ], [ .3, upper ], [ .53, elbow ], [ .66, fore ], [ .85, ( fore + wrist ) / 2 ], [ 1, wrist ] ] );
		// In a leotard the shoulder slopes from the neck into the arm without a seam; a number for yoke says how far out it begins, for an open neck.
		if ( yoke ) for ( const side of [ 'L', 'R' ] ) this.tube( [ 'neck', side + 'shoulder', side + 'elbow' ], { material, start: yoke === true ? .04 : yoke, end: .8, rings: 34, fillet: .085, dome: true,
			shape: profile( [ [ 0, upper * .62 ], [ .2, upper * .86 ], [ .38, upper * 1.05 ], [ .55, upper * 1.05 ], [ .7, upper * 1.0 ], [ .8, upper * .8 ] ] ) } );
		// The top of the sleeve closes over the shoulder in a dome.
		const round = s => domed( along, s, start );
		return [ 'L', 'R' ].map( side => this.tube( [ side + 'shoulder', side + 'elbow', side + 'wrist' ], { material, start, end, colour, rings, fillet, dome: true, shape: round } ) );

	}

	// The trunk in a leotard, from the crotch to the neck: [ place, across, deep, forward ] rows.
	trunk( material, { rows, colour, start = 0, end = 1, rings = 48 } = {} ) {

		const [ across, deep, forward ] = [ 1, 2, 3 ].map( k => profile( rows.map( row => [ row[ 0 ], row[ k ] ?? 0 ] ) ) );
		return this.tube( [ 'neck', 'chest', 'waist', 'hips', 'crotch' ], { material, colour, start, end, rings, sides: 40, fillet: .07, shape: s => [ across( s ), deep( s ), forward( s ) ] } );

	}

	// The neck, between the head and whatever the trunk wears.
	throat( material, radius = .052, end = .85 ) {

		// Above, it starts inside the neck of the head, whose line it follows down and back into the trunk.
		const back = profile( [ [ 0, - .034 ], [ .3, - .026 ], [ .55, - .012 ], [ 1, 0 ] ] ), wide = profile( [ [ 0, .042 ], [ .16, .046 ], [ .34, radius ], [ 1, radius * 1.12 ] ] );
		return this.tube( [ 'head', 'neck', 'chest' ], { material: typeof material === 'string' ? M.skin( { color: material } ) : material, start: 0, end, rings: 24, sides: 32, fillet: .04, shape: s => [ wide( s ), wide( s ), back( s ) ] } );

	}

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
