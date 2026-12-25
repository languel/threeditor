// A soft limb: a tube round a chain of joints, bent through a fillet instead of a crease, so that padded sleeves,
// trousers and tights keep their volume when an elbow, a knee or the waist bends. Shaped anew on every frame.

import { BufferAttribute, BufferGeometry, Color, Mesh, Quaternion, Vector3 } from 'three';

const a = new Vector3(), b = new Vector3(), centre = new Vector3(), tangent = new Vector3(), u = new Vector3(), v = new Vector3(), bend = new Vector3(), first = new Vector3(), end = new Vector3();
const turn = new Quaternion();

export class Tube extends Mesh {

	// joints: names of the figure's joints, from the top of the limb down; the last is only a point.
	// shape( s, angle ) => radius, or [ across, deep, forward ] for an ellipse moved forward. s runs 0..1 along the limb.
	// dome: the first rings lie closer together, for a limb whose top is rounded off.
	// colour( s, angle ) => a CSS colour or Color. fillet: how far from a joint the bend reaches, in metres.
	constructor( joints, { shape, colour, rings = 48, sides = 28, fillet = .07, start = 0, end = 1, dome = false, material } ) {

		super( new BufferGeometry(), material );
		Object.assign( this, { joints, shape, rings, sides, fillet } );
		const place = i => { const t = i / rings; return start + ( end - start ) * ( dome ? t * t / ( t + .14 ) * 1.14 : t ); };
		this.places = Array.from( { length: rings + 1 }, ( _, i ) => place( i ) );
		const count = ( rings + 1 ) * ( sides + 1 ), index = [], uv = new Float32Array( count * 2 );
		const position = new BufferAttribute( new Float32Array( count * 3 ), 3 ), normal = new BufferAttribute( new Float32Array( count * 3 ), 3 );
		position.usage = normal.usage = 35048; // DynamicDraw
		const paint = colour && new Float32Array( count * 3 ), ink = new Color();
		// The form at rest, in metres, for the grain of the cloth: it must not swim as the limb moves.
		const rest = new Float32Array( count * 3 );
		this.radii = new Float32Array( count * 3 );
		for ( let i = 0, n = 0; i <= rings; i ++ ) for ( let j = 0; j <= sides; j ++, n ++ ) {

			const s = this.places[ i ], angle = j / sides * Math.PI * 2, r = shape( s, angle );
			this.radii.set( Array.isArray( r ) ? [ r[ 0 ], r[ 1 ], r[ 2 ] ?? 0 ] : [ r, r, 0 ], n * 3 );
			uv.set( [ j / sides, s ], n * 2 );
			rest.set( [ Math.cos( angle ) * this.radii[ n * 3 ], - s * .6, Math.sin( angle ) * this.radii[ n * 3 + 1 ] ], n * 3 );
			if ( paint ) ink.set( colour( s, angle ) ).toArray( paint, n * 3 );
			if ( i < rings && j < sides ) index.push( n, n + 1, n + sides + 1, n + 1, n + sides + 2, n + sides + 1 );

		}
		this.geometry.setAttribute( 'position', position );
		this.geometry.setAttribute( 'normal', normal );
		this.geometry.setAttribute( 'uv', new BufferAttribute( uv, 2 ) );
		this.geometry.setAttribute( 'grain', new BufferAttribute( rest, 3 ) );
		if ( paint ) this.geometry.setAttribute( 'color', new BufferAttribute( paint, 3 ) );
		this.geometry.setIndex( index );
		this.frustumCulled = false;
		this.castShadow = this.receiveShadow = true;

	}

	follow( figure ) {

		const nodes = this.joints.map( name => figure.joints[ name ] ), last = nodes.length - 1;
		const lengths = [];
		let total = 0;
		for ( let i = 0; i < last; i ++ ) total += lengths[ i ] = nodes[ i ].position.distanceTo( nodes[ i + 1 ].position );
		const { rings, sides, radii } = this, position = this.geometry.attributes.position.array, normal = this.geometry.attributes.normal.array;
		for ( let i = 0, n = 0; i <= rings; i ++ ) {

			let along = this.places[ i ] * total, part = 0;
			while ( part < last - 1 && along > lengths[ part ] ) along -= lengths[ part ++ ];
			const from = nodes[ part ], to = nodes[ part + 1 ];
			tangent.subVectors( to.position, from.position ).normalize();
			centre.copy( from.position ).addScaledVector( tangent, along );
			turn.copy( from.quaternion );
			bend.set( 0, 0, 0 );
			// Inside a fillet: a quadratic arc that leaves one bone and joins the next with their own directions.
			const before = along < this.fillet && part > 0, after = lengths[ part ] - along < this.fillet && part < last - 1;
			if ( before || after ) {

				const joint = after ? part + 1 : part, node = nodes[ joint ];
				const f = Math.min( this.fillet, lengths[ joint - 1 ] / 2, lengths[ joint ] / 2 );
				const offset = after ? along - lengths[ part ] : along;
				if ( Math.abs( offset ) < f ) {

					a.subVectors( node.position, nodes[ joint - 1 ].position ).normalize();
					b.subVectors( nodes[ joint + 1 ].position, node.position ).normalize();
					const t = ( offset + f ) / ( 2 * f );
					centre.copy( node.position ).addScaledVector( a, - f * ( 1 - t ) * ( 1 - t ) ).addScaledVector( b, f * t * t );
					tangent.copy( a ).multiplyScalar( 1 - t ).addScaledVector( b, t ).normalize();
					bend.subVectors( b, a ).divideScalar( 2 * f ); // curvature, towards the inside of the bend
					turn.copy( nodes[ joint - 1 ].quaternion ).slerp( node.quaternion, t * t * ( 3 - 2 * t ) );

				}

			}
			u.set( 1, 0, 0 ).applyQuaternion( turn );
			v.crossVectors( tangent, u ).normalize(); // forward
			u.crossVectors( v, tangent ).normalize();
			if ( i === 0 ) first.copy( tangent ).negate();
			if ( i === rings ) end.copy( tangent );
			for ( let j = 0; j <= sides; j ++, n ++ ) {

				const angle = j / sides * Math.PI * 2, rx = radii[ n * 3 ] * Math.cos( angle ), rz = radii[ n * 3 + 1 ] * Math.sin( angle ) + radii[ n * 3 + 2 ];
				let x = u.x * rx + v.x * rz, y = u.y * rx + v.y * rz, z = u.z * rx + v.z * rz;
				// The inside of a tight bend presses together: it may come near the centre of the bend, never past it.
				const k = x * bend.x + y * bend.y + z * bend.z;
				if ( k > .35 ) {

					const squeeze = ( .35 + .6 * ( 1 - Math.exp( - ( k - .35 ) / .6 ) ) ) / k;
					x *= squeeze; y *= squeeze; z *= squeeze;

				}
				position[ n * 3 ] = centre.x + x;
				position[ n * 3 + 1 ] = centre.y + y;
				position[ n * 3 + 2 ] = centre.z + z;

			}

		}
		const row = sides + 1;
		for ( let i = 0, n = 0; i <= rings; i ++ ) for ( let j = 0; j <= sides; j ++, n ++ ) {

			const up = ( i ? n - row : n ) * 3, down = ( i < rings ? n + row : n ) * 3, left = ( j ? n - 1 : n + sides - 1 ) * 3, right = ( j < sides ? n + 1 : n - sides + 1 ) * 3;
			const ax = position[ down ] - position[ up ], ay = position[ down + 1 ] - position[ up + 1 ], az = position[ down + 2 ] - position[ up + 2 ];
			const bx = position[ right ] - position[ left ], by = position[ right + 1 ] - position[ left + 1 ], bz = position[ right + 2 ] - position[ left + 2 ];
			const x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, l = Math.hypot( x, y, z );
			// A closed end is a point: there the limb's own direction stands in.
			if ( l < 1e-9 ) { ( i ? end : first ).toArray( normal, n * 3 ); continue; }
			normal[ n * 3 ] = x / l;
			normal[ n * 3 + 1 ] = y / l;
			normal[ n * 3 + 2 ] = z / l;

		}
		this.geometry.attributes.position.needsUpdate = this.geometry.attributes.normal.needsUpdate = true;

	}

}
// A radius that passes smoothly through [ place 0..1, radius ] points.
export function profile( points ) {

	return s => {

		if ( s <= points[ 0 ][ 0 ] ) return points[ 0 ][ 1 ];
		let i = 1;
		while ( i < points.length - 1 && s > points[ i ][ 0 ] ) i ++;
		const [ s0, r0 ] = points[ i - 1 ], [ s1, r1 ] = points[ i ], t = Math.min( 1, ( s - s0 ) / ( s1 - s0 ) );
		const slope = k => k <= 0 || k >= points.length - 1 ? 0 : ( points[ k + 1 ][ 1 ] - points[ k - 1 ][ 1 ] ) / ( points[ k + 1 ][ 0 ] - points[ k - 1 ][ 0 ] );
		const h = s1 - s0, m0 = slope( i - 1 ) * h, m1 = slope( i ) * h, t2 = t * t, t3 = t2 * t;
		return ( 2 * t3 - 3 * t2 + 1 ) * r0 + ( t3 - 2 * t2 + t ) * m0 + ( 3 * t2 - 2 * t3 ) * r1 + ( t3 - t2 ) * m1;

	};

}
