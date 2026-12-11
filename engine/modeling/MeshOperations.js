// Polygon-level mesh operations shared by the modifier stack, Play, and the
// editor's undoable mesh commands: Catmull-Clark and simple subdivision, the
// reverse of a regular subdivision, voxel remeshing, and quadric decimation.
//
// Each operation reads a BufferGeometry, rebuilds its polygons, and returns a
// new indexed BufferGeometry. Buffer vertices that share a position become one
// point; their other attributes (UVs, colors) stay per face corner so seams
// survive. Normals are recomputed. Output geometry records how many triangles
// each polygon uses in `userData.faceTriangles`, so a later operation can read
// the quads back instead of guessing them from triangle pairs.

const DROPPED = new Set( [ 'position', 'normal', 'tangent' ] );
export const MESH_OPERATION_LIMIT = 2000000;

// Corner attribute storage. Corner ids start as buffer vertex ids.
function cornerStore( geometry ) {

	const attrs = [];
	for ( const [ name, attribute ] of Object.entries( geometry.attributes ) ) {

		if ( DROPPED.has( name ) || attribute.isInterleavedBufferAttribute && ! attribute.data ) continue;
		const data = new Array( attribute.count * attribute.itemSize );
		for ( let i = 0; i < attribute.count; i ++ ) for ( let c = 0; c < attribute.itemSize; c ++ ) data[ i * attribute.itemSize + c ] = attribute.getComponent( i, c );
		attrs.push( { name, itemSize: attribute.itemSize, normalized: attribute.normalized, data } );

	}
	return { attrs, count: geometry.attributes.position.count };

}

function mixCorners( store, ids, weights ) {

	const id = store.count ++;
	for ( const attr of store.attrs ) for ( let c = 0; c < attr.itemSize; c ++ ) {

		let value = 0;
		for ( let i = 0; i < ids.length; i ++ ) value += attr.data[ ids[ i ] * attr.itemSize + c ] * weights[ i ];
		attr.data[ id * attr.itemSize + c ] = value;

	}
	return id;

}

function cornerKey( store, id ) {

	let key = '';
	for ( const attr of store.attrs ) for ( let c = 0; c < attr.itemSize; c ++ ) key += attr.data[ id * attr.itemSize + c ] + ',';
	return key;

}

const sub = ( a, b ) => [ a[ 0 ] - b[ 0 ], a[ 1 ] - b[ 1 ], a[ 2 ] - b[ 2 ] ];
const dot = ( a, b ) => a[ 0 ] * b[ 0 ] + a[ 1 ] * b[ 1 ] + a[ 2 ] * b[ 2 ];
const cross = ( a, b ) => [ a[ 1 ] * b[ 2 ] - a[ 2 ] * b[ 1 ], a[ 2 ] * b[ 0 ] - a[ 0 ] * b[ 2 ], a[ 0 ] * b[ 1 ] - a[ 1 ] * b[ 0 ] ];
const length = a => Math.hypot( a[ 0 ], a[ 1 ], a[ 2 ] );
const unit = a => { const l = length( a ); return l > 0 ? [ a[ 0 ] / l, a[ 1 ] / l, a[ 2 ] / l ] : [ 0, 0, 0 ]; };
const distanceSq = ( a, b ) => ( a[ 0 ] - b[ 0 ] ) ** 2 + ( a[ 1 ] - b[ 1 ] ) ** 2 + ( a[ 2 ] - b[ 2 ] ) ** 2;
const edgeKey = ( a, b ) => a < b ? a + '_' + b : b + '_' + a;

// Newell normal: length is twice the polygon's area.
function polygonNormal( points, ids ) {

	const n = [ 0, 0, 0 ];
	for ( let i = 0; i < ids.length; i ++ ) {

		const a = points[ ids[ i ] ], b = points[ ids[ ( i + 1 ) % ids.length ] ];
		n[ 0 ] += ( a[ 1 ] - b[ 1 ] ) * ( a[ 2 ] + b[ 2 ] );
		n[ 1 ] += ( a[ 2 ] - b[ 2 ] ) * ( a[ 0 ] + b[ 0 ] );
		n[ 2 ] += ( a[ 0 ] - b[ 0 ] ) * ( a[ 1 ] + b[ 1 ] );

	}
	return n;

}

// Read a BufferGeometry as polygons. Triangles of one polygon come from the
// authored modeling map, from `faceTriangles`, or from pairing adjacent
// coplanar triangles whose shared edge is their diagonal.
export function readPolygonMesh( geometry, { quads = true } = {} ) {

	const position = geometry.attributes.position;
	if ( ! position ) throw new Error( 'The mesh has no positions.' );
	const index = geometry.index;
	const triangleCount = Math.floor( ( index ? index.count : position.count ) / 3 );
	const points = [], pointOf = new Int32Array( position.count ), byPosition = new Map();
	// Weld within a tolerance relative to the mesh size: generated seams
	// (a sphere's 0 and 2π meridians) differ in the last bits.
	if ( ! geometry.boundingBox ) geometry.computeBoundingBox();
	const extent = geometry.boundingBox.isEmpty() ? 1 : geometry.boundingBox.max.distanceTo( geometry.boundingBox.min ) || 1;
	const step = extent * 1e-6;
	for ( let i = 0; i < position.count; i ++ ) {

		const x = position.getX( i ), y = position.getY( i ), z = position.getZ( i );
		const key = Math.round( x / step ) + ',' + Math.round( y / step ) + ',' + Math.round( z / step );
		let id = byPosition.get( key );
		if ( id === undefined ) { id = points.length; byPosition.set( key, id ); points.push( [ x, y, z ] ); }
		pointOf[ i ] = id;

	}
	const store = cornerStore( geometry );
	const triangles = [];
	for ( let t = 0; t < triangleCount; t ++ ) {

		const corners = [ 0, 1, 2 ].map( j => index ? index.getX( t * 3 + j ) : t * 3 + j );
		triangles.push( { corners, points: corners.map( c => pointOf[ c ] ), material: 0 } );

	}
	const grouped = geometry.groups.length > 0;
	for ( const group of geometry.groups ) {

		for ( let t = Math.floor( group.start / 3 ); t < Math.min( triangleCount, Math.floor( ( group.start + group.count ) / 3 ) ); t ++ ) triangles[ t ].material = group.materialIndex ?? 0;

	}

	// Triangle groups that form one polygon each.
	let groups = null;
	const authored = geometry.userData?.triangleFaces;
	const counts = geometry.userData?.faceTriangles;
	if ( Array.isArray( authored ) && authored.length === triangleCount ) {

		const byFace = new Map();
		authored.forEach( ( face, t ) => { if ( ! byFace.has( face ) ) byFace.set( face, [] ); byFace.get( face ).push( t ); } );
		groups = [ ...byFace.values() ];

	} else if ( counts !== undefined ) {

		const list = typeof counts === 'number' ? ( counts > 0 && triangleCount % counts === 0 ? new Array( triangleCount / counts ).fill( counts ) : null ) : counts;
		if ( list && list.reduce( ( n, c ) => n + c, 0 ) === triangleCount ) {

			groups = []; let t = 0;
			for ( const c of list ) { groups.push( Array.from( { length: c }, ( _, i ) => t + i ) ); t += c; }

		}

	}
	if ( ! groups ) groups = quads ? pairTriangles( triangles, points, store ) : triangles.map( ( _, t ) => [ t ] );

	const faces = [];
	for ( const group of groups ) {

		const face = group.length === 1 ? null : polygonFromTriangles( group.map( t => triangles[ t ] ) );
		if ( face ) faces.push( { ...face, material: triangles[ group[ 0 ] ].material } );
		else for ( const t of group ) faces.push( { points: triangles[ t ].points.slice(), corners: triangles[ t ].corners.slice(), material: triangles[ t ].material } );

	}
	// Degenerate triangles (repeated points) carry no surface.
	return { points, faces: faces.filter( face => new Set( face.points ).size === face.points.length ), store, grouped };

}

function polygonFromTriangles( triangles ) {

	const next = new Map();
	for ( const triangle of triangles ) for ( let j = 0; j < 3; j ++ ) {

		const a = triangle.points[ j ], b = triangle.points[ ( j + 1 ) % 3 ];
		const key = a + '>' + b, reverse = b + '>' + a;
		if ( next.has( reverse ) ) next.delete( reverse );
		else next.set( key, { a, b, corner: triangle.corners[ j ] } );

	}
	const from = new Map();
	for ( const edge of next.values() ) { if ( from.has( edge.a ) ) return null; from.set( edge.a, edge ); }
	const start = next.values().next().value;
	if ( ! start ) return null;
	const points = [], corners = [];
	let edge = start;
	do {

		points.push( edge.a ); corners.push( edge.corner );
		edge = from.get( edge.b );
		if ( ! edge || points.length > from.size ) return null;

	} while ( edge !== start );
	return points.length === from.size && points.length === triangles.length + 2 ? { points, corners } : null;

}

function pairTriangles( triangles, points, store ) {

	const normals = triangles.map( t => unit( polygonNormal( points, t.points ) ) );
	const byEdge = new Map();
	triangles.forEach( ( t, i ) => {

		for ( let j = 0; j < 3; j ++ ) {

			const key = edgeKey( t.points[ j ], t.points[ ( j + 1 ) % 3 ] );
			if ( ! byEdge.has( key ) ) byEdge.set( key, [] );
			byEdge.get( key ).push( i );

		}

	} );
	const longest = ( t, a, b ) => {

		const shared = distanceSq( points[ a ], points[ b ] );
		for ( let j = 0; j < 3; j ++ ) {

			const p = t.points[ j ], q = t.points[ ( j + 1 ) % 3 ];
			if ( edgeKey( p, q ) !== edgeKey( a, b ) && distanceSq( points[ p ], points[ q ] ) > shared * ( 1 + 1e-6 ) ) return false;

		}
		return true;

	};
	const sharedEdge = ( t, u ) => {

		const common = t.points.filter( p => u.points.includes( p ) );
		return common.length === 2 ? common : null;

	};
	const used = new Uint8Array( triangles.length );
	const pairable = ( i, j, minimum ) => {

		const t = triangles[ i ], u = triangles[ j ];
		if ( used[ i ] || used[ j ] || t.material !== u.material ) return false;
		const edge = sharedEdge( t, u );
		if ( ! edge || byEdge.get( edgeKey( ...edge ) ).length !== 2 ) return false;
		if ( dot( normals[ i ], normals[ j ] ) < minimum || ! longest( t, ...edge ) || ! longest( u, ...edge ) ) return false;
		// A seam along the diagonal keeps the triangles apart.
		for ( const p of edge ) if ( cornerKey( store, t.corners[ t.points.indexOf( p ) ] ) !== cornerKey( store, u.corners[ u.points.indexOf( p ) ] ) ) return false;
		return true;

	};
	const groups = [];
	for ( let i = 0; i < triangles.length; i ++ ) {

		if ( used[ i ] ) continue;
		if ( i + 1 < triangles.length && pairable( i, i + 1, Math.cos( Math.PI / 6 ) ) ) {

			used[ i ] = used[ i + 1 ] = 1; groups.push( [ i, i + 1 ] );

		}

	}
	for ( let i = 0; i < triangles.length; i ++ ) {

		if ( used[ i ] ) continue;
		const t = triangles[ i ];
		for ( let j = 0; j < 3 && ! used[ i ]; j ++ ) {

			for ( const other of byEdge.get( edgeKey( t.points[ j ], t.points[ ( j + 1 ) % 3 ] ) ) ) {

				if ( other !== i && pairable( i, other, .9995 ) ) { used[ i ] = used[ other ] = 1; groups.push( [ i, other ] ); break; }

			}

		}
		if ( ! used[ i ] ) { used[ i ] = 1; groups.push( [ i ] ); }

	}
	return groups;

}

function triangulate( THREE, points, face ) {

	const n = face.points.length;
	if ( n === 3 ) return [ [ 0, 1, 2 ] ];
	if ( n === 4 ) {

		const [ a, b, c, d ] = face.points.map( id => points[ id ] );
		return distanceSq( b, d ) < distanceSq( a, c ) * ( 1 - 1e-9 ) ? [ [ 1, 2, 3 ], [ 1, 3, 0 ] ] : [ [ 0, 1, 2 ], [ 0, 2, 3 ] ];

	}
	const normal = unit( polygonNormal( points, face.points ) );
	const helper = Math.abs( normal[ 0 ] ) < .9 ? [ 1, 0, 0 ] : [ 0, 1, 0 ];
	const u = unit( cross( helper, normal ) ), v = cross( normal, u );
	const outline = face.points.map( id => new THREE.Vector2( dot( points[ id ], u ), dot( points[ id ], v ) ) );
	const triangles = THREE.ShapeUtils.triangulateShape( outline, [] );
	return triangles.length === n - 2 ? triangles : Array.from( { length: n - 2 }, ( _, i ) => [ 0, i + 1, i + 2 ] );

}

// Build an indexed BufferGeometry. `smoothAngle` (radians) limits which
// neighboring faces share a normal; Infinity smooths everything.
export function writePolygonMesh( THREE, mesh, { smoothAngle = Math.PI / 3 } = {} ) {

	const { points, store } = mesh;
	const faces = mesh.grouped ? mesh.faces.map( ( face, i ) => [ face, i ] ).sort( ( a, b ) => a[ 0 ].material - b[ 0 ].material || a[ 1 ] - b[ 1 ] ).map( ( [ face ] ) => face ) : mesh.faces;
	const faceNormals = faces.map( face => polygonNormal( points, face.points ) );
	const units = faceNormals.map( unit );
	const around = points.map( () => [] );
	faces.forEach( ( face, f ) => { for ( const p of face.points ) around[ p ].push( f ); } );
	const threshold = Number.isFinite( smoothAngle ) ? Math.cos( smoothAngle ) : - 2;
	const smoothNormals = new Map();
	const cornerNormal = ( f, p ) => {

		if ( threshold === - 2 ) {

			if ( ! smoothNormals.has( p ) ) {

				const sum = [ 0, 0, 0 ];
				for ( const g of around[ p ] ) for ( let c = 0; c < 3; c ++ ) sum[ c ] += faceNormals[ g ][ c ];
				smoothNormals.set( p, unit( sum ) );

			}
			return smoothNormals.get( p );

		}
		const sum = [ 0, 0, 0 ];
		for ( const g of around[ p ] ) if ( dot( units[ g ], units[ f ] ) >= threshold ) for ( let c = 0; c < 3; c ++ ) sum[ c ] += faceNormals[ g ][ c ];
		const n = unit( sum );
		return length( n ) ? n : units[ f ];

	};
	const positions = [], normals = [], channels = store.attrs.map( () => [] ), indices = [], faceTriangles = [];
	const vertexOf = new Map();
	const groups = [];
	for ( const [ f, face ] of faces.entries() ) {

		const ids = face.points.map( ( p, j ) => {

			const normal = cornerNormal( f, p );
			const key = p + '|' + cornerKey( store, face.corners[ j ] ) + '|' + normal.join( ',' );
			let vertex = vertexOf.get( key );
			if ( vertex === undefined ) {

				vertex = positions.length / 3;
				vertexOf.set( key, vertex );
				positions.push( ...points[ p ] );
				normals.push( ...normal );
				store.attrs.forEach( ( attr, a ) => { for ( let c = 0; c < attr.itemSize; c ++ ) channels[ a ].push( attr.data[ face.corners[ j ] * attr.itemSize + c ] ); } );

			}
			return vertex;

		} );
		const start = indices.length;
		const triangles = triangulate( THREE, points, face );
		for ( const triangle of triangles ) indices.push( ...triangle.map( j => ids[ j ] ) );
		faceTriangles.push( triangles.length );
		if ( mesh.grouped ) {

			const last = groups.at( -1 );
			if ( last?.materialIndex === face.material ) last.count += indices.length - start;
			else groups.push( { start, count: indices.length - start, materialIndex: face.material } );

		}

	}
	if ( positions.length / 3 > MESH_OPERATION_LIMIT ) throw new Error( 'The result would exceed ' + MESH_OPERATION_LIMIT.toLocaleString( 'en-US' ) + ' vertices.' );
	const geometry = new THREE.BufferGeometry();
	geometry.setIndex( positions.length / 3 > 65535 ? new THREE.Uint32BufferAttribute( indices, 1 ) : new THREE.Uint16BufferAttribute( indices, 1 ) );
	geometry.setAttribute( 'position', new THREE.Float32BufferAttribute( positions, 3 ) );
	geometry.setAttribute( 'normal', new THREE.Float32BufferAttribute( normals, 3 ) );
	store.attrs.forEach( ( attr, a ) => geometry.setAttribute( attr.name, new THREE.Float32BufferAttribute( channels[ a ], attr.itemSize, attr.normalized ) ) );
	for ( const group of groups ) geometry.addGroup( group.start, group.count, group.materialIndex );
	geometry.userData.faceTriangles = faceTriangles.every( n => n === faceTriangles[ 0 ] ) && faceTriangles.length ? faceTriangles[ 0 ] : faceTriangles;
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();
	return geometry;

}

function edgeTable( faces ) {

	const edges = new Map();
	faces.forEach( ( face, f ) => {

		for ( let i = 0; i < face.points.length; i ++ ) {

			const a = face.points[ i ], b = face.points[ ( i + 1 ) % face.points.length ];
			const key = edgeKey( a, b );
			let edge = edges.get( key );
			if ( ! edge ) { edge = { id: edges.size, a, b, faces: [] }; edges.set( key, edge ); }
			edge.faces.push( f );

		}

	} );
	return edges;

}

// One subdivision step of point positions. Returns the new points (original
// points first, then one per edge, then one per face) and the edge table.
function subdividePoints( points, faces, smooth ) {

	const edges = edgeTable( faces );
	const facePoints = faces.map( face => {

		const p = [ 0, 0, 0 ];
		for ( const id of face.points ) for ( let c = 0; c < 3; c ++ ) p[ c ] += points[ id ][ c ] / face.points.length;
		return p;

	} );
	const edgePoints = [];
	for ( const edge of edges.values() ) {

		const a = points[ edge.a ], b = points[ edge.b ];
		edgePoints[ edge.id ] = smooth && edge.faces.length === 2 ?
			[ 0, 1, 2 ].map( c => ( a[ c ] + b[ c ] + facePoints[ edge.faces[ 0 ] ][ c ] + facePoints[ edge.faces[ 1 ] ][ c ] ) / 4 ) :
			[ 0, 1, 2 ].map( c => ( a[ c ] + b[ c ] ) / 2 );

	}
	let moved = points;
	if ( smooth ) {

		const sums = points.map( () => ( { faces: [ 0, 0, 0 ], faceCount: 0, mids: [ 0, 0, 0 ], edgeCount: 0, boundary: [] } ) );
		faces.forEach( ( face, f ) => { for ( const id of face.points ) { const s = sums[ id ]; s.faceCount ++; for ( let c = 0; c < 3; c ++ ) s.faces[ c ] += facePoints[ f ][ c ]; } } );
		for ( const edge of edges.values() ) {

			for ( const [ id, other ] of [ [ edge.a, edge.b ], [ edge.b, edge.a ] ] ) {

				const s = sums[ id ];
				s.edgeCount ++;
				for ( let c = 0; c < 3; c ++ ) s.mids[ c ] += ( points[ id ][ c ] + points[ other ][ c ] ) / 2;
				if ( edge.faces.length !== 2 ) s.boundary.push( other );

			}

		}
		moved = points.map( ( v, id ) => {

			const s = sums[ id ];
			if ( s.boundary.length === 2 ) return [ 0, 1, 2 ].map( c => ( 6 * v[ c ] + points[ s.boundary[ 0 ] ][ c ] + points[ s.boundary[ 1 ] ][ c ] ) / 8 );
			if ( s.boundary.length || ! s.faceCount || s.faceCount !== s.edgeCount ) return v.slice();
			const n = s.edgeCount;
			return [ 0, 1, 2 ].map( c => ( s.faces[ c ] / s.faceCount + 2 * s.mids[ c ] / n + ( n - 3 ) * v[ c ] ) / n );

		} );

	}
	return { points: [ ...moved, ...edgePoints, ...facePoints ], edges };

}

function subdivideOnce( mesh, smooth ) {

	const { points, edges } = subdividePoints( mesh.points, mesh.faces, smooth );
	const P = mesh.points.length, E = edges.size;
	const faces = [];
	mesh.faces.forEach( ( face, f ) => {

		const n = face.points.length;
		const center = mixCorners( mesh.store, face.corners, face.corners.map( () => 1 / n ) );
		const mids = face.points.map( ( a, i ) => mixCorners( mesh.store, [ face.corners[ i ], face.corners[ ( i + 1 ) % n ] ], [ .5, .5 ] ) );
		const edgeIds = face.points.map( ( a, i ) => P + edges.get( edgeKey( a, face.points[ ( i + 1 ) % n ] ) ).id );
		for ( let i = 0; i < n; i ++ ) {

			const previous = ( i + n - 1 ) % n;
			faces.push( {
				points: [ face.points[ i ], edgeIds[ i ], P + E + f, edgeIds[ previous ] ],
				corners: [ face.corners[ i ], mids[ i ], center, mids[ previous ] ],
				material: face.material
			} );

		}

	} );
	return { ...mesh, points, faces };

}

const finite = ( value, fallback ) => Number.isFinite( value ) ? value : fallback;

export function subdivideGeometry( THREE, geometry, { level = 1, smooth = true } = {} ) {

	const levels = Math.max( 0, Math.min( 6, Math.round( finite( level, 1 ) ) ) );
	let mesh = readPolygonMesh( geometry );
	for ( let i = 0; i < levels; i ++ ) {

		const estimate = mesh.faces.reduce( ( n, face ) => n + face.points.length * 4, 0 );
		if ( estimate > MESH_OPERATION_LIMIT ) throw new Error( 'Subdivision level ' + levels + ' would exceed ' + MESH_OPERATION_LIMIT.toLocaleString( 'en-US' ) + ' vertices. Lower the level.' );
		mesh = subdivideOnce( mesh, smooth );

	}
	return writePolygonMesh( THREE, mesh, { smoothAngle: smooth && levels ? Infinity : Math.PI / 3 } );

}

// Undo one level of subdivision. A once-subdivided mesh is all quads, and
// every quad has an original vertex (V), an edge point (E), the face point (F)
// and another edge point, in that cyclic order. Label the points, then rebuild
// each original face from the quads around its face point.
function unsubdivideOnce( mesh, smooth ) {

	const { faces } = mesh;
	const nonQuads = faces.filter( face => face.points.length !== 4 ).length;
	if ( nonQuads ) throw new Error( 'Unsubdivide needs an all-quad mesh, but ' + nonQuads + ' of ' + faces.length + ' faces are not quads.' );
	if ( ! faces.length ) throw new Error( 'The mesh has no faces.' );
	const facesOf = mesh.points.map( () => [] );
	faces.forEach( ( face, f ) => face.points.forEach( p => facesOf[ p ].push( f ) ) );
	const fail = id => {

		const p = mesh.points[ id ].map( v => +v.toFixed( 3 ) ).join( ', ' );
		return new Error( 'Unsubdivide can\'t find a regular subdivision pattern near point (' + p + '). Only meshes made by subdividing can be reversed.' );

	};
	// Connected parts are labeled independently.
	const part = new Int32Array( faces.length ).fill( - 1 );
	const parts = [];
	for ( let seed = 0; seed < faces.length; seed ++ ) {

		if ( part[ seed ] >= 0 ) continue;
		const list = [ seed ]; part[ seed ] = parts.length;
		for ( let i = 0; i < list.length; i ++ ) for ( const p of faces[ list[ i ] ].points ) for ( const g of facesOf[ p ] ) if ( part[ g ] < 0 ) { part[ g ] = parts.length; list.push( g ); }
		parts.push( list );

	}
	const pattern = [ 0, 1, 2, 1 ]; // V, E, F, E
	const result = [], points = [], compact = new Map();
	for ( const list of parts ) {

		// Each consistent labeling is a candidate. On a regular grid the V and F
		// roles can swap, so keep the one whose re-subdivision best matches.
		let best = null, conflict = faces[ list[ 0 ] ].points[ 0 ];
		for ( let s = 0; s < 4; s ++ ) {

			const candidate = labelPart( faces, facesOf, list, s, pattern );
			if ( candidate.conflict !== undefined ) { conflict = candidate.conflict; continue; }
			const coarse = coarsenPart( mesh, faces, facesOf, list, candidate.labels, smooth );
			if ( coarse.conflict !== undefined ) { conflict = coarse.conflict; continue; }
			if ( ! best || coarse.residual < best.residual ) best = coarse;

		}
		if ( ! best ) throw fail( conflict );
		for ( const [ id, position ] of best.positions ) { compact.set( id, points.length ); points.push( position ); }
		for ( const face of best.faces ) result.push( { ...face, points: face.points.map( id => compact.get( id ) ) } );

	}
	return { ...mesh, points, faces: result };

}

function labelPart( faces, facesOf, list, rotation, pattern ) {

	const labels = new Map(), done = new Set();
	const rotations = face => [ 0, 1, 2, 3 ].filter( s => face.points.every( ( p, i ) => ! labels.has( p ) || labels.get( p ) === pattern[ ( i - s + 4 ) % 4 ] ) );
	const assign = ( f, s ) => { faces[ f ].points.forEach( ( p, i ) => { if ( ! labels.has( p ) ) labels.set( p, pattern[ ( i - s + 4 ) % 4 ] ); } ); done.add( f ); };
	assign( list[ 0 ], rotation );
	const queue = [ list[ 0 ] ];
	while ( queue.length ) {

		const f = queue.shift();
		for ( const p of faces[ f ].points ) for ( const g of facesOf[ p ] ) {

			if ( done.has( g ) ) continue;
			const options = rotations( faces[ g ] );
			if ( ! options.length ) return { conflict: p };
			// Faces touching only at a point wait until an edge neighbor fixes them.
			if ( options.length > 1 ) continue;
			assign( g, options[ 0 ] ); queue.push( g );

		}

	}
	for ( const f of list ) if ( ! done.has( f ) ) return { conflict: faces[ f ].points[ 0 ] };
	return { labels };

}

// Rebuild the original faces of one part from its labels and fit the coarse
// positions. `residual` measures how far re-subdividing lands from the mesh.
function coarsenPart( mesh, faces, facesOf, list, labels, smooth ) {

	// Every E point joins exactly two V points (non-manifold edges included).
	const edgeEnds = new Map();
	for ( const f of list ) faces[ f ].points.forEach( ( p, i, ids ) => {

		if ( labels.get( p ) !== 1 ) return;
		if ( ! edgeEnds.has( p ) ) edgeEnds.set( p, new Set() );
		for ( const q of [ ids[ ( i + 1 ) % 4 ], ids[ ( i + 3 ) % 4 ] ] ) if ( labels.get( q ) === 0 ) edgeEnds.get( p ).add( q );

	} );
	for ( const [ p, ends ] of edgeEnds ) if ( ends.size !== 2 ) return { conflict: p };
	const coarse = [], facePoint = [], edgePoint = new Map();
	for ( const [ p, label ] of labels ) {

		if ( label !== 2 ) continue;
		const quads = facesOf[ p ].map( f => {

			const face = faces[ f ], at = face.points.indexOf( p );
			const r = i => ( at + 2 + i ) % 4; // rotate so the F point sits at index 2
			return { v: face.points[ r( 0 ) ], corner: face.corners[ r( 0 ) ], next: face.points[ r( 1 ) ], previous: face.points[ r( 3 ) ], material: face.material };

		} );
		const byPrevious = new Map( quads.map( q => [ q.previous, q ] ) );
		if ( byPrevious.size !== quads.length ) return { conflict: p };
		const ring = [];
		let q = quads[ 0 ];
		do { ring.push( q ); q = byPrevious.get( q.next ); } while ( q && q !== quads[ 0 ] && ring.length <= quads.length );
		if ( q !== quads[ 0 ] || ring.length !== quads.length || ring.length < 3 ) return { conflict: p };
		ring.forEach( ( q, i ) => edgePoint.set( edgeKey( q.v, ring[ ( i + 1 ) % ring.length ].v ), q.next ) );
		facePoint.push( p );
		coarse.push( { points: ring.map( q => q.v ), corners: ring.map( q => q.corner ), material: ring[ 0 ].material } );

	}
	// Fit in part-local indices so large meshes with many parts stay fast.
	const ids = [ ...labels.keys() ].filter( p => labels.get( p ) === 0 );
	const local = new Map( ids.map( ( id, i ) => [ id, i ] ) );
	const localFaces = coarse.map( face => ( { points: face.points.map( id => local.get( id ) ) } ) );
	const target = ids.map( id => mesh.points[ id ] );
	const positions = target.map( point => point.slice() );
	let size = 0;
	for ( const point of target ) size = Math.max( size, length( point ) );
	let refined = subdividePoints( positions, localFaces, smooth );
	if ( smooth ) {

		// The Catmull-Clark vertex rule is a contraction, so correcting each
		// coarse point by its remaining error converges.
		for ( let iteration = 0; iteration < 200; iteration ++ ) {

			let error = 0;
			for ( let i = 0; i < positions.length; i ++ ) for ( let c = 0; c < 3; c ++ ) {

				const delta = target[ i ][ c ] - refined.points[ i ][ c ];
				positions[ i ][ c ] += delta;
				error = Math.max( error, Math.abs( delta ) );

			}
			refined = subdividePoints( positions, localFaces, smooth );
			if ( error <= 1e-7 * Math.max( 1, size ) ) break;

		}

	}
	let residual = 0;
	const P = positions.length, E = refined.edges.size;
	const compare = ( fine, value ) => { residual = Math.max( residual, Math.sqrt( distanceSq( mesh.points[ fine ], value ) ) ); };
	target.forEach( ( _, i ) => compare( ids[ i ], refined.points[ i ] ) );
	for ( const edge of refined.edges.values() ) compare( edgePoint.get( edgeKey( ids[ edge.a ], ids[ edge.b ] ) ), refined.points[ P + edge.id ] );
	facePoint.forEach( ( fine, f ) => compare( fine, refined.points[ P + E + f ] ) );
	return { faces: coarse, positions: ids.map( ( id, i ) => [ id, positions[ i ] ] ), residual };

}

export function unsubdivideGeometry( THREE, geometry, { level = 1, smooth = true } = {} ) {

	const levels = Math.max( 1, Math.min( 6, Math.round( finite( level, 1 ) ) ) );
	let mesh = readPolygonMesh( geometry );
	let reversed = 0;
	for ( ; reversed < levels; reversed ++ ) {

		try { mesh = unsubdivideOnce( mesh, smooth ); }
		catch ( error ) {

			if ( ! reversed ) throw error;
			break;

		}

	}
	const result = writePolygonMesh( THREE, mesh, { smoothAngle: smooth ? Infinity : Math.PI / 3 } );
	result.userData.unsubdividedLevels = reversed;
	return result;

}

// Voxel remesh: sample a signed distance field on a regular grid and extract
// its zero surface with surface nets, one quad per crossed grid edge.
function closestOnTriangle( p, a, b, c ) {

	const ab = sub( b, a ), ac = sub( c, a ), ap = sub( p, a );
	const d1 = dot( ab, ap ), d2 = dot( ac, ap );
	if ( d1 <= 0 && d2 <= 0 ) return a;
	const bp = sub( p, b ), d3 = dot( ab, bp ), d4 = dot( ac, bp );
	if ( d3 >= 0 && d4 <= d3 ) return b;
	const vc = d1 * d4 - d3 * d2;
	if ( vc <= 0 && d1 >= 0 && d3 <= 0 ) { const v = d1 / ( d1 - d3 ); return [ a[ 0 ] + ab[ 0 ] * v, a[ 1 ] + ab[ 1 ] * v, a[ 2 ] + ab[ 2 ] * v ]; }
	const cp = sub( p, c ), d5 = dot( ab, cp ), d6 = dot( ac, cp );
	if ( d6 >= 0 && d5 <= d6 ) return c;
	const vb = d5 * d2 - d1 * d6;
	if ( vb <= 0 && d2 >= 0 && d6 <= 0 ) { const w = d2 / ( d2 - d6 ); return [ a[ 0 ] + ac[ 0 ] * w, a[ 1 ] + ac[ 1 ] * w, a[ 2 ] + ac[ 2 ] * w ]; }
	const va = d3 * d6 - d5 * d4;
	if ( va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0 ) { const w = ( d4 - d3 ) / ( d4 - d3 + d5 - d6 ); return [ b[ 0 ] + ( c[ 0 ] - b[ 0 ] ) * w, b[ 1 ] + ( c[ 1 ] - b[ 1 ] ) * w, b[ 2 ] + ( c[ 2 ] - b[ 2 ] ) * w ]; }
	const denominator = 1 / ( va + vb + vc ), v = vb * denominator, w = vc * denominator;
	return [ a[ 0 ] + ab[ 0 ] * v + ac[ 0 ] * w, a[ 1 ] + ab[ 1 ] * v + ac[ 1 ] * w, a[ 2 ] + ab[ 2 ] * v + ac[ 2 ] * w ];

}

export const REMESH_VOXEL_LIMIT = 8000000;

export function remeshGeometry( THREE, geometry, { voxelSize = .1, quads = true, smooth = 1 } = {} ) {

	const h = finite( voxelSize, .1 );
	if ( ! ( h > 0 ) ) throw new Error( 'Voxel size must be greater than zero.' );
	const mesh = readPolygonMesh( geometry, { quads: false } );
	const triangles = mesh.faces.map( face => face.points.map( p => mesh.points[ p ] ) );
	if ( ! triangles.length ) throw new Error( 'The mesh has no faces to remesh.' );
	const min = [ Infinity, Infinity, Infinity ], max = [ - Infinity, - Infinity, - Infinity ];
	for ( const point of mesh.points ) for ( let c = 0; c < 3; c ++ ) { min[ c ] = Math.min( min[ c ], point[ c ] ); max[ c ] = Math.max( max[ c ], point[ c ] ); }
	const origin = min.map( v => v - 2 * h );
	const dims = [ 0, 1, 2 ].map( c => Math.ceil( ( max[ c ] - min[ c ] ) / h ) + 5 );
	const total = dims[ 0 ] * dims[ 1 ] * dims[ 2 ];
	if ( total > REMESH_VOXEL_LIMIT ) throw new Error( 'A voxel size of ' + +h.toPrecision( 3 ) + ' needs ' + total.toLocaleString( 'en-US' ) + ' voxels; the limit is ' + REMESH_VOXEL_LIMIT.toLocaleString( 'en-US' ) + '. Increase the voxel size.' );
	const [ nx, ny, nz ] = dims;
	const at = ( i, j, k ) => i + nx * ( j + ny * k );
	const grid = ( i, j, k ) => [ origin[ 0 ] + i * h, origin[ 1 ] + j * h, origin[ 2 ] + k * h ];

	// Unsigned distance in a narrow band around the surface.
	const band = 1.75 * h;
	const distance = new Float32Array( total ).fill( Infinity );
	for ( const [ a, b, c ] of triangles ) {

		const lo = [ 0, 1, 2 ].map( axis => Math.max( 0, Math.floor( ( Math.min( a[ axis ], b[ axis ], c[ axis ] ) - band - origin[ axis ] ) / h ) ) );
		const hi = [ 0, 1, 2 ].map( axis => Math.min( dims[ axis ] - 1, Math.ceil( ( Math.max( a[ axis ], b[ axis ], c[ axis ] ) + band - origin[ axis ] ) / h ) ) );
		for ( let k = lo[ 2 ]; k <= hi[ 2 ]; k ++ ) for ( let j = lo[ 1 ]; j <= hi[ 1 ]; j ++ ) for ( let i = lo[ 0 ]; i <= hi[ 0 ]; i ++ ) {

			const p = grid( i, j, k ), d = Math.sqrt( distanceSq( p, closestOnTriangle( p, a, b, c ) ) );
			const n = at( i, j, k );
			if ( d < distance[ n ] ) distance[ n ] = d;

		}

	}

	// Inside or outside by ray parity along each axis; the majority wins so a
	// ray grazing an edge or a small hole doesn't flip a whole row.
	// Nearly closed meshes still have an inside; a few open edges are holes the
	// three-axis vote below steps over.
	const edges = [ ...edgeTable( mesh.faces ).values() ];
	const closed = edges.filter( edge => edge.faces.length !== 2 ).length <= edges.length * .01;
	const votes = new Uint8Array( total );
	if ( closed ) for ( let axis = 0; axis < 3; axis ++ ) {

		const u = ( axis + 1 ) % 3, v = ( axis + 2 ) % 3;
		const rows = new Map();
		const jitter = [ h * 1.37e-4, h * 2.91e-4 ];
		for ( const tri of triangles ) {

			const lo = Math.max( 0, Math.ceil( ( Math.min( tri[ 0 ][ u ], tri[ 1 ][ u ], tri[ 2 ][ u ] ) - origin[ u ] - jitter[ 0 ] ) / h ) );
			const hi = Math.min( dims[ u ] - 1, Math.floor( ( Math.max( tri[ 0 ][ u ], tri[ 1 ][ u ], tri[ 2 ][ u ] ) - origin[ u ] - jitter[ 0 ] ) / h ) );
			const lo2 = Math.max( 0, Math.ceil( ( Math.min( tri[ 0 ][ v ], tri[ 1 ][ v ], tri[ 2 ][ v ] ) - origin[ v ] - jitter[ 1 ] ) / h ) );
			const hi2 = Math.min( dims[ v ] - 1, Math.floor( ( Math.max( tri[ 0 ][ v ], tri[ 1 ][ v ], tri[ 2 ][ v ] ) - origin[ v ] - jitter[ 1 ] ) / h ) );
			for ( let a = lo; a <= hi; a ++ ) for ( let b = lo2; b <= hi2; b ++ ) {

				const pu = origin[ u ] + a * h + jitter[ 0 ], pv = origin[ v ] + b * h + jitter[ 1 ];
				// Barycentric coordinates in the (u, v) projection.
				const [ p0, p1, p2 ] = tri;
				const d = ( p1[ v ] - p2[ v ] ) * ( p0[ u ] - p2[ u ] ) + ( p2[ u ] - p1[ u ] ) * ( p0[ v ] - p2[ v ] );
				if ( Math.abs( d ) < 1e-20 ) continue;
				const w0 = ( ( p1[ v ] - p2[ v ] ) * ( pu - p2[ u ] ) + ( p2[ u ] - p1[ u ] ) * ( pv - p2[ v ] ) ) / d;
				const w1 = ( ( p2[ v ] - p0[ v ] ) * ( pu - p2[ u ] ) + ( p0[ u ] - p2[ u ] ) * ( pv - p2[ v ] ) ) / d;
				const w2 = 1 - w0 - w1;
				if ( w0 < 0 || w1 < 0 || w2 < 0 ) continue;
				const key = a + b * dims[ u ];
				if ( ! rows.has( key ) ) rows.set( key, [] );
				rows.get( key ).push( w0 * p0[ axis ] + w1 * p1[ axis ] + w2 * p2[ axis ] );

			}

		}
		const cell = [ 0, 0, 0 ];
		for ( const [ key, hits ] of rows ) {

			hits.sort( ( x, y ) => x - y );
			cell[ u ] = key % dims[ u ]; cell[ v ] = Math.floor( key / dims[ u ] );
			let inside = false, next = 0;
			for ( let s = 0; s < dims[ axis ]; s ++ ) {

				const x = origin[ axis ] + s * h;
				while ( next < hits.length && hits[ next ] < x ) { inside = ! inside; next ++; }
				if ( inside ) { cell[ axis ] = s; votes[ at( cell[ 0 ], cell[ 1 ], cell[ 2 ] ) ] ++; }

			}

		}

	}
	// Open surfaces have no inside; they become a closed shell half a voxel thick.
	const sdf = new Float32Array( total );
	for ( let n = 0; n < total; n ++ ) {

		const d = Math.min( distance[ n ], band );
		sdf[ n ] = closed ? ( votes[ n ] >= 2 ? - d : d ) : d - h * .5;

	}

	// Surface nets: one vertex per cell whose corners change sign.
	const vertexOf = new Int32Array( ( nx - 1 ) * ( ny - 1 ) * ( nz - 1 ) ).fill( - 1 );
	const cellAt = ( i, j, k ) => i + ( nx - 1 ) * ( j + ( ny - 1 ) * k );
	const points = [];
	const cubeEdges = [ [ 0, 1 ], [ 2, 3 ], [ 4, 5 ], [ 6, 7 ], [ 0, 2 ], [ 1, 3 ], [ 4, 6 ], [ 5, 7 ], [ 0, 4 ], [ 1, 5 ], [ 2, 6 ], [ 3, 7 ] ];
	const corner = ( i, j, k, c ) => [ i + ( c & 1 ), j + ( c >> 1 & 1 ), k + ( c >> 2 & 1 ) ];
	for ( let k = 0; k < nz - 1; k ++ ) for ( let j = 0; j < ny - 1; j ++ ) for ( let i = 0; i < nx - 1; i ++ ) {

		const values = Array.from( { length: 8 }, ( _, c ) => sdf[ at( ...corner( i, j, k, c ) ) ] );
		const negative = values.filter( value => value < 0 ).length;
		if ( ! negative || negative === 8 ) continue;
		const sum = [ 0, 0, 0 ];
		let count = 0;
		for ( const [ a, b ] of cubeEdges ) {

			if ( ( values[ a ] < 0 ) === ( values[ b ] < 0 ) ) continue;
			const t = values[ a ] / ( values[ a ] - values[ b ] );
			const pa = corner( i, j, k, a ), pb = corner( i, j, k, b );
			for ( let c = 0; c < 3; c ++ ) sum[ c ] += pa[ c ] + ( pb[ c ] - pa[ c ] ) * t;
			count ++;

		}
		vertexOf[ cellAt( i, j, k ) ] = points.length;
		points.push( [ 0, 1, 2 ].map( c => origin[ c ] + sum[ c ] / count * h ) );

	}
	const faces = [];
	const quad = ( ids, flip ) => {

		if ( ids.some( id => id < 0 ) ) return;
		if ( flip ) ids.reverse();
		faces.push( { points: ids, corners: [ 0, 0, 0, 0 ], material: 0 } );

	};
	for ( let k = 1; k < nz - 1; k ++ ) for ( let j = 1; j < ny - 1; j ++ ) for ( let i = 1; i < nx - 1; i ++ ) {

		const inside = sdf[ at( i, j, k ) ] < 0;
		if ( inside !== sdf[ at( i + 1, j, k ) ] < 0 ) quad( [ cellAt( i, j - 1, k - 1 ), cellAt( i, j, k - 1 ), cellAt( i, j, k ), cellAt( i, j - 1, k ) ].map( c => vertexOf[ c ] ), ! inside );
		if ( inside !== sdf[ at( i, j + 1, k ) ] < 0 ) quad( [ cellAt( i - 1, j, k - 1 ), cellAt( i - 1, j, k ), cellAt( i, j, k ), cellAt( i, j, k - 1 ) ].map( c => vertexOf[ c ] ), ! inside );
		if ( inside !== sdf[ at( i, j, k + 1 ) ] < 0 ) quad( [ cellAt( i - 1, j - 1, k ), cellAt( i, j - 1, k ), cellAt( i, j, k ), cellAt( i - 1, j, k ) ].map( c => vertexOf[ c ] ), ! inside );

	}
	if ( ! faces.length ) throw new Error( 'The voxel size is too large for this mesh; nothing was left. Lower the voxel size.' );

	// Taubin smoothing evens out the grid steps without shrinking the shape.
	const neighbors = points.map( () => new Set() );
	for ( const face of faces ) for ( let i = 0; i < 4; i ++ ) { const a = face.points[ i ], b = face.points[ ( i + 1 ) % 4 ]; neighbors[ a ].add( b ); neighbors[ b ].add( a ); }
	const relax = factor => {

		const next = points.map( ( point, i ) => {

			if ( ! neighbors[ i ].size ) return point;
			const average = [ 0, 0, 0 ];
			for ( const j of neighbors[ i ] ) for ( let c = 0; c < 3; c ++ ) average[ c ] += points[ j ][ c ] / neighbors[ i ].size;
			return point.map( ( v, c ) => v + ( average[ c ] - v ) * factor );

		} );
		points.splice( 0, points.length, ...next );

	};
	for ( let i = 0; i < Math.max( 0, Math.min( 10, Math.round( finite( smooth, 1 ) ) ) ); i ++ ) { relax( .5 ); relax( - .53 ); }

	let result = faces;
	if ( ! quads ) {

		result = [];
		for ( const face of faces ) {

			const [ a, b, c, d ] = face.points;
			const split = distanceSq( points[ b ], points[ d ] ) < distanceSq( points[ a ], points[ c ] ) ? [ [ b, c, d ], [ b, d, a ] ] : [ [ a, b, c ], [ a, c, d ] ];
			for ( const ids of split ) result.push( { points: ids, corners: [ 0, 0, 0 ], material: 0 } );

		}

	}
	const store = { attrs: [], count: 1 };
	return writePolygonMesh( THREE, { points, faces: result, store, grouped: mesh.grouped }, { smoothAngle: Infinity } );

}

// Quadric edge-collapse decimation (Garland and Heckbert) that keeps one
// endpoint of each collapsed edge. Boundaries and attribute seams carry extra
// constraint planes, so open edges and UV seams hold their shape.
function quadric( n, d, weight = 1 ) {

	const [ a, b, c ] = n;
	return [ a * a, a * b, a * c, a * d, b * b, b * c, b * d, c * c, c * d, d * d ].map( v => v * weight );

}

function addQuadric( q, r ) { for ( let i = 0; i < 10; i ++ ) q[ i ] += r[ i ]; }

function quadricError( q, p ) {

	const [ x, y, z ] = p;
	return q[ 0 ] * x * x + 2 * q[ 1 ] * x * y + 2 * q[ 2 ] * x * z + 2 * q[ 3 ] * x + q[ 4 ] * y * y + 2 * q[ 5 ] * y * z + 2 * q[ 6 ] * y + q[ 7 ] * z * z + 2 * q[ 8 ] * z + q[ 9 ];

}

class Heap {

	constructor() { this.items = []; }
	push( item ) {

		const items = this.items;
		items.push( item );
		let i = items.length - 1;
		while ( i > 0 ) { const parent = ( i - 1 ) >> 1; if ( items[ parent ].cost <= item.cost ) break; items[ i ] = items[ parent ]; i = parent; }
		items[ i ] = item;

	}
	pop() {

		const items = this.items, top = items[ 0 ], last = items.pop();
		if ( items.length ) {

			let i = 0;
			for ( ;; ) {

				let child = 2 * i + 1;
				if ( child >= items.length ) break;
				if ( child + 1 < items.length && items[ child + 1 ].cost < items[ child ].cost ) child ++;
				if ( items[ child ].cost >= last.cost ) break;
				items[ i ] = items[ child ]; i = child;

			}
			items[ i ] = last;

		}
		return top;

	}
	get size() { return this.items.length; }

}

export function decimateGeometry( THREE, geometry, { ratio = .5 } = {} ) {

	const keep = Math.max( 0, Math.min( 1, finite( ratio, .5 ) ) );
	const mesh = readPolygonMesh( geometry, { quads: false } );
	const { points, store } = mesh;
	const tris = [];
	for ( const face of mesh.faces ) for ( const t of triangulate( THREE, points, face ) ) tris.push( { p: t.map( i => face.points[ i ] ), c: t.map( i => face.corners[ i ] ), m: face.material, alive: true } );
	const target = Math.max( 1, Math.round( tris.length * keep ) );
	if ( target >= tris.length ) return writePolygonMesh( THREE, { ...mesh, faces: tris.map( t => ( { points: t.p, corners: t.c, material: t.m } ) ) } );
	const keys = new Map();
	const key = c => { let k = keys.get( c ); if ( k === undefined ) { k = cornerKey( store, c ); keys.set( c, k ); } return k; };
	const trisOf = points.map( () => new Set() );
	tris.forEach( ( t, i ) => t.p.forEach( p => trisOf[ p ].add( i ) ) );
	const quadrics = points.map( () => new Array( 10 ).fill( 0 ) );
	let size = 0;
	for ( const point of points ) size = Math.max( size, length( point ) );
	for ( const t of tris ) {

		const n = cross( sub( points[ t.p[ 1 ] ], points[ t.p[ 0 ] ] ), sub( points[ t.p[ 2 ] ], points[ t.p[ 0 ] ] ) );
		const area = length( n ) / 2;
		if ( ! area ) continue;
		const u = unit( n );
		const q = quadric( u, - dot( u, points[ t.p[ 0 ] ] ), area );
		for ( const p of t.p ) addQuadric( quadrics[ p ], q );

	}
	// Boundary and seam edges: a constraint plane through the edge,
	// perpendicular to the face.
	const sharp = new Set(), sharpPoints = new Uint8Array( points.length );
	const edgeTris = new Map();
	tris.forEach( ( t, i ) => { for ( let j = 0; j < 3; j ++ ) { const k = edgeKey( t.p[ j ], t.p[ ( j + 1 ) % 3 ] ); if ( ! edgeTris.has( k ) ) edgeTris.set( k, [] ); edgeTris.get( k ).push( i ); } } );
	for ( const [ k, list ] of edgeTris ) {

		const [ a, b ] = k.split( '_' ).map( Number );
		let isSharp = list.length !== 2;
		if ( ! isSharp ) {

			const [ s, t ] = list.map( i => tris[ i ] );
			isSharp = [ a, b ].some( p => key( s.c[ s.p.indexOf( p ) ] ) !== key( t.c[ t.p.indexOf( p ) ] ) ) || s.m !== t.m;

		}
		if ( ! isSharp ) continue;
		sharp.add( k ); sharpPoints[ a ] = sharpPoints[ b ] = 1;
		const t = tris[ list[ 0 ] ];
		const faceNormal = unit( cross( sub( points[ t.p[ 1 ] ], points[ t.p[ 0 ] ] ), sub( points[ t.p[ 2 ] ], points[ t.p[ 0 ] ] ) ) );
		const edge = sub( points[ b ], points[ a ] );
		const n = unit( cross( edge, faceNormal ) );
		const q = quadric( n, - dot( n, points[ a ] ), dot( edge, edge ) * 100 );
		addQuadric( quadrics[ a ], q ); addQuadric( quadrics[ b ], q );

	}
	const version = new Int32Array( points.length );
	const alive = new Uint8Array( points.length ).fill( 1 );
	const heap = new Heap();
	const neighborsOf = p => { const set = new Set(); for ( const i of trisOf[ p ] ) for ( const q of tris[ i ].p ) if ( q !== p ) set.add( q ); return set; };
	const push = ( a, b ) => {

		const q = quadrics[ a ].map( ( v, i ) => v + quadrics[ b ][ i ] );
		const ab = quadricError( q, points[ b ] ), ba = quadricError( q, points[ a ] );
		const [ from, to, cost ] = ab <= ba ? [ a, b, ab ] : [ b, a, ba ];
		heap.push( { cost, from, to, va: version[ from ], vb: version[ to ] } );

	};
	for ( const k of edgeTris.keys() ) { const [ a, b ] = k.split( '_' ).map( Number ); push( a, b ); }
	let count = tris.length;
	const canCollapse = ( from, to ) => {

		const shared = [ ...trisOf[ from ] ].filter( i => tris[ i ].p.includes( to ) );
		if ( ! shared.length ) return false;
		// Link condition: the endpoints may share only the opposite corners of their shared triangles.
		const common = [ ...neighborsOf( from ) ].filter( q => neighborsOf( to ).has( q ) );
		if ( common.length !== shared.length ) return false;
		// A sharp point moves only along a sharp edge.
		if ( sharpPoints[ from ] && ! sharp.has( edgeKey( from, to ) ) ) return false;
		for ( const i of trisOf[ from ] ) {

			const t = tris[ i ];
			if ( t.p.includes( to ) ) continue;
			const before = cross( sub( points[ t.p[ 1 ] ], points[ t.p[ 0 ] ] ), sub( points[ t.p[ 2 ] ], points[ t.p[ 0 ] ] ) );
			const moved = t.p.map( p => p === from ? points[ to ] : points[ p ] );
			const after = cross( sub( moved[ 1 ], moved[ 0 ] ), sub( moved[ 2 ], moved[ 0 ] ) );
			if ( length( after ) < 1e-12 * size * size || dot( unit( before ), unit( after ) ) < .2 ) return false;

		}
		return true;

	};
	while ( count > target && heap.size ) {

		const { from, to, va, vb } = heap.pop();
		if ( ! alive[ from ] || ! alive[ to ] || version[ from ] !== va || version[ to ] !== vb ) continue;
		if ( ! canCollapse( from, to ) ) continue;
		// Corners of `from` in the same wedge as a collapsed triangle take
		// that triangle's corner at `to`, so UVs stay continuous.
		const wedges = new Map();
		for ( const i of [ ...trisOf[ from ] ] ) {

			const t = tris[ i ];
			if ( ! t.p.includes( to ) ) continue;
			wedges.set( key( t.c[ t.p.indexOf( from ) ] ), t.c[ t.p.indexOf( to ) ] );
			t.alive = false; count --;
			for ( const p of t.p ) trisOf[ p ].delete( i );

		}
		for ( const i of trisOf[ from ] ) {

			const t = tris[ i ], j = t.p.indexOf( from );
			t.p[ j ] = to;
			const wedge = wedges.get( key( t.c[ j ] ) );
			if ( wedge !== undefined ) t.c[ j ] = wedge;
			trisOf[ to ].add( i );

		}
		if ( sharp.has( edgeKey( from, to ) ) ) {

			for ( const q of neighborsOf( to ) ) if ( sharp.has( edgeKey( from, q ) ) ) sharp.add( edgeKey( to, q ) );

		}
		trisOf[ from ].clear();
		alive[ from ] = 0;
		addQuadric( quadrics[ to ], quadrics[ from ] );
		version[ to ] ++;
		for ( const q of neighborsOf( to ) ) push( to, q );

	}
	const faces = tris.filter( t => t.alive ).map( t => ( { points: t.p, corners: t.c, material: t.m } ) );
	return writePolygonMesh( THREE, { ...mesh, faces } );

}

export function polygonStats( geometry ) {

	const mesh = readPolygonMesh( geometry );
	const quads = mesh.faces.filter( face => face.points.length === 4 ).length;
	const triangles = mesh.faces.filter( face => face.points.length === 3 ).length;
	// `other` counts the triangles of larger polygons.
	const other = mesh.faces.reduce( ( n, face ) => n + ( face.points.length > 4 ? face.points.length - 2 : 0 ), 0 );
	return { points: mesh.points.length, faces: mesh.faces.length, quads, triangles, ...( other ? { other } : {} ) };

}
