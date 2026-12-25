// GNM Character — a threeditor add-on that turns Google's GNM model files into a character.
//
// GNM (https://github.com/google/GNM, Apache-2.0) is a parametric human: a mesh that is linear in
// identity and expression, skinned to joints. This add-on reads the published .npz files in the
// browser, fixes one identity, and leaves an ordinary skinned mesh whose 51 face shapes carry the
// names MediaPipe's face tracker reports. Nothing GNM-specific remains, so the character plays in
// Play mode, on published pages and in the phone view without the model files or this add-on.
//
// It ships no model data. The files come from https://huggingface.co/google/gnm-v4 :
//   gnm_openxr_head.npz                        a head
//   …with gnm_head.npz and gnm_body.npz        a whole body; the head files supply the face shapes

const SOURCE = 'https://huggingface.co/google/gnm-v4';
const FILES = [ 'gnm_openxr_head.npz', 'gnm_head.npz', 'gnm_body.npz' ];
const FOLDER = 'v4_0'; // each release of the model has its own
export const fileURL = name => `${ SOURCE }/resolve/main/${ FOLDER }/${ name }`;

// ---- .npz: a zip of .npy arrays. Each array is read only when asked for, since a file can hold
// hundreds of megabytes of bases that a character doesn't need.

const types = { f4: Float32Array, f8: Float64Array, i1: Int8Array, u1: Uint8Array, b1: Uint8Array, i2: Int16Array, u2: Uint16Array, i4: Int32Array, u4: Uint32Array };
// JavaScript has no matching array for these, or none that mixes with ordinary numbers.
const converted = {
	f2: ( view, at ) => halfToNumber( view.getUint16( at, true ) ),
	i8: ( view, at ) => Number( view.getBigInt64( at, true ) ),
	u8: ( view, at ) => Number( view.getBigUint64( at, true ) )
};

function halfToNumber( bits ) {

	const sign = bits & 0x8000 ? - 1 : 1, exponent = bits >> 10 & 31, fraction = bits & 1023;
	if ( exponent === 0 ) return sign * fraction * 2 ** - 24;
	if ( exponent === 31 ) return fraction ? NaN : sign * Infinity;
	return sign * ( 1 + fraction / 1024 ) * 2 ** ( exponent - 15 );

}

// NumPy saves an array column by column when that is how it lies in memory.
function rowOrder( data, shape ) {

	const out = new data.constructor( data.length ), index = shape.map( () => 0 );
	const strides = shape.map( ( _, d ) => shape.slice( 0, d ).reduce( ( a, b ) => a * b, 1 ) );
	for ( let i = 0, from = 0; i < data.length; i ++ ) {

		out[ i ] = data[ from ];
		for ( let d = shape.length - 1; d >= 0; d -- ) {

			from += strides[ d ];
			if ( ++ index[ d ] < shape[ d ] ) break;
			from -= strides[ d ] * shape[ d ];
			index[ d ] = 0;

		}

	}
	return out;

}

export function parseNpy( bytes ) {

	if ( String.fromCharCode( ...bytes.subarray( 1, 6 ) ) !== 'NUMPY' ) throw new Error( 'This is not a NumPy array.' );
	const view = new DataView( bytes.buffer, bytes.byteOffset, bytes.byteLength );
	const wide = bytes[ 6 ] > 1;
	const start = wide ? 12 : 10;
	const end = start + ( wide ? view.getUint32( 8, true ) : view.getUint16( 8, true ) );
	const header = new TextDecoder().decode( bytes.subarray( start, end ) );
	const type = /'descr':\s*'([<>|=]?)(\w)(\d+)'/.exec( header );
	const shape = ( /'shape':\s*\(([^)]*)\)/.exec( header )?.[ 1 ] ?? '' ).split( ',' ).filter( part => part.trim() ).map( Number );
	if ( ! type || type[ 1 ] === '>' ) throw new Error( 'This NumPy array has a type the add-on can’t read.' );
	const columns = /'fortran_order':\s*True/.test( header ) && shape.length > 1;
	const count = shape.reduce( ( a, b ) => a * b, 1 );
	const [ , , kind, size ] = type;

	if ( kind === 'U' || kind === 'S' ) {

		const width = Number( size ), data = [];
		for ( let i = 0; i < count; i ++ ) {

			let text = '';
			for ( let c = 0; c < width; c ++ ) {

				const code = kind === 'U' ? view.getUint32( end + ( i * width + c ) * 4, true ) : bytes[ end + i * width + c ];
				if ( code ) text += String.fromCodePoint( code );

			}
			data.push( text );

		}
		return { shape, data: columns ? rowOrder( data, shape ) : data };

	}

	const step = Number( size ), Type = types[ kind + size ], convert = converted[ kind + size ];
	if ( ! Type && ! convert ) throw new Error( `NumPy type ${ kind }${ size } isn’t supported.` );
	if ( bytes.length < end + count * step ) throw new Error( 'This NumPy array is cut short.' );
	const data = convert ? Float64Array.from( { length: count }, ( _, i ) => convert( view, end + i * step ) ) : new Type( bytes.slice( end, end + count * step ).buffer );
	return { shape, data: columns ? rowOrder( data, shape ) : data };

}

/** Open an .npz Blob or Uint8Array: `{ names, has( name ), read( name ) → { shape, data } }`. */
export async function openNpz( source ) {

	const blob = source instanceof Blob ? source : new Blob( [ source ] );
	const slice = async ( from, to ) => new Uint8Array( await blob.slice( from, to ).arrayBuffer() );
	const viewOf = bytes => new DataView( bytes.buffer, bytes.byteOffset, bytes.byteLength );

	const tailStart = Math.max( 0, blob.size - 65557 );
	const tail = await slice( tailStart, blob.size ), tailView = viewOf( tail );
	let at = tail.length - 22;
	while ( at >= 0 && tailView.getUint32( at, true ) !== 0x06054b50 ) at --;
	if ( at < 0 ) throw new Error( 'This is not an .npz file, or its download didn’t finish.' );
	const directorySize = tailView.getUint32( at + 12, true ), directoryStart = tailView.getUint32( at + 16, true );
	if ( directoryStart === 0xffffffff ) throw new Error( '.npz files over 4 GB aren’t supported.' );

	const directory = await slice( directoryStart, directoryStart + directorySize ), view = viewOf( directory );
	const entries = new Map();
	for ( let p = 0; p + 46 <= directory.length && view.getUint32( p, true ) === 0x02014b50; ) {

		const nameLength = view.getUint16( p + 28, true );
		const name = new TextDecoder().decode( directory.subarray( p + 46, p + 46 + nameLength ) );
		entries.set( name.replace( /\.npy$/, '' ), { method: view.getUint16( p + 10, true ), size: view.getUint32( p + 20, true ), offset: view.getUint32( p + 42, true ) } );
		p += 46 + nameLength + view.getUint16( p + 30, true ) + view.getUint16( p + 32, true );

	}

	return {
		names: [ ...entries.keys() ],
		has: name => entries.has( name ),
		async read( name ) {

			const entry = entries.get( name );
			if ( ! entry ) throw new Error( `This file has no ${ name }.` );
			const local = viewOf( await slice( entry.offset, entry.offset + 30 ) );
			const from = entry.offset + 30 + local.getUint16( 26, true ) + local.getUint16( 28, true );
			const packed = blob.slice( from, from + entry.size );
			if ( entry.method !== 0 && entry.method !== 8 ) throw new Error( 'This .npz uses a compression the add-on can’t read.' );
			const stream = entry.method === 8 ? packed.stream().pipeThrough( new DecompressionStream( 'deflate-raw' ) ) : packed;
			return parseNpy( new Uint8Array( await ( entry.method === 8 ? new Response( stream ) : stream ).arrayBuffer() ) );

		}
	};

}

// ---- Face shapes. Each name MediaPipe (and ARKit) reports, as the GNM OpenXR shapes that make it.
// Left and right are the performer's own. An eye looking "in" looks toward the nose.

const both = name => [ name + '_l', name + '_r' ];
const sided = ( arkit, openxr ) => [ [ arkit + 'Left', [ openxr + '_l' ] ], [ arkit + 'Right', [ openxr + '_r' ] ] ];
export const FACE_SHAPES = Object.fromEntries( [
	[ 'browInnerUp', both( 'inner_brow_raiser' ) ],
	...sided( 'browDown', 'brow_lowerer' ),
	...sided( 'browOuterUp', 'outer_brow_raiser' ),
	[ 'cheekPuff', both( 'cheek_puff' ) ],
	...sided( 'cheekSquint', 'cheek_raiser' ),
	...sided( 'eyeBlink', 'eyes_closed' ),
	...sided( 'eyeLookDown', 'eyes_look_down' ),
	[ 'eyeLookInLeft', [ 'eyes_look_right_l' ] ], [ 'eyeLookInRight', [ 'eyes_look_left_r' ] ],
	[ 'eyeLookOutLeft', [ 'eyes_look_left_l' ] ], [ 'eyeLookOutRight', [ 'eyes_look_right_r' ] ],
	...sided( 'eyeLookUp', 'eyes_look_up' ),
	...sided( 'eyeSquint', 'lid_tightener' ),
	...sided( 'eyeWide', 'upper_lid_raiser' ),
	[ 'jawForward', [ 'jaw_thrust' ] ],
	[ 'jawLeft', [ 'jaw_sideways_left' ] ], [ 'jawRight', [ 'jaw_sideways_right' ] ],
	[ 'jawOpen', [ 'jaw_drop' ] ],
	[ 'mouthClose', [ 'lips_toward' ] ],
	...sided( 'mouthDimple', 'dimpler' ),
	...sided( 'mouthFrown', 'lip_corner_depressor' ),
	[ 'mouthFunnel', [ 'lip_funneler_lb', 'lip_funneler_lt', 'lip_funneler_rb', 'lip_funneler_rt' ] ],
	[ 'mouthLeft', [ 'mouth_left' ] ], [ 'mouthRight', [ 'mouth_right' ] ],
	...sided( 'mouthLowerDown', 'lower_lip_depressor' ),
	...sided( 'mouthPress', 'lip_pressor' ),
	[ 'mouthPucker', both( 'lip_pucker' ) ],
	[ 'mouthRollLower', [ 'lip_suck_lb', 'lip_suck_rb' ] ],
	[ 'mouthRollUpper', [ 'lip_suck_lt', 'lip_suck_rt' ] ],
	[ 'mouthShrugLower', [ 'chin_raiser_b' ] ],
	[ 'mouthShrugUpper', [ 'chin_raiser_t' ] ],
	...sided( 'mouthSmile', 'lip_corner_puller' ),
	...sided( 'mouthStretch', 'lip_stretcher' ),
	...sided( 'mouthUpperUp', 'upper_lip_raiser' ),
	...sided( 'noseSneer', 'nose_wrinkler' )
] );

// Degrees an eye turns at full gaze, and the axis and sign: the limits GNM's own EyeLookConverter uses.
const GAZE = {
	eyeLookDownLeft: [ 'left_eye', 0, 30 ], eyeLookDownRight: [ 'right_eye', 0, 30 ],
	eyeLookUpLeft: [ 'left_eye', 0, - 15 ], eyeLookUpRight: [ 'right_eye', 0, - 15 ],
	eyeLookInLeft: [ 'left_eye', 1, - 30 ], eyeLookInRight: [ 'right_eye', 1, 30 ],
	eyeLookOutLeft: [ 'left_eye', 1, 35 ], eyeLookOutRight: [ 'right_eye', 1, - 35 ]
};

// ---- Building

// Seeded normal numbers, so a character can be made again from its seed.
export function normals( seed, count ) {

	let state = seed >>> 0;
	const random = () => {

		state = state + 0x6d2b79f5 >>> 0;
		let t = Math.imul( state ^ state >>> 15, 1 | state );
		t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t;
		return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296;

	};
	return Float32Array.from( { length: count }, () => Math.sqrt( - 2 * Math.log( 1 - random() ) ) * Math.cos( 2 * Math.PI * random() ) );

}

// Each identity component is scaled in standard deviations, except bone lengths, which GNM Body mixes through a matrix.
function randomIdentity( names, mapping, seed, amount ) {

	const z = normals( seed, names.length ).map( value => Math.max( - 2.5, Math.min( 2.5, value ) ) * amount );
	const bones = names.flatMap( ( name, i ) => name.startsWith( 'skel_' ) ? [ i ] : [] );
	if ( ! mapping || ! bones.length ) return z;
	const mixed = bones.map( ( _, column ) => bones.reduce( ( sum, from, row ) => sum + z[ from ] * mapping.data[ row * bones.length + column ], 0 ) );
	bones.forEach( ( to, i ) => { z[ to ] = mixed[ i ]; } );
	return z;

}

function addBasis( out, basis, weights ) {

	const size = out.length;
	for ( let k = 0; k < weights.length; k ++ ) {

		const weight = weights[ k ], from = k * size;
		if ( weight ) for ( let i = 0; i < size; i ++ ) out[ i ] += weight * basis[ from + i ];

	}
	return out;

}

// Solve ( TᵀT + λI ) X = TᵀS for the weights that rebuild each source shape from the target's
// components: the same least squares as GNM's OpenXRToPCAConverter.
async function shapeWeights( target, targets, source, sources, coordinates, lambda = 1e-4 ) {

	const size = target.length / targets, n = coordinates.length;
	const rows = Array.from( { length: targets }, ( _, k ) => { const row = new Float32Array( n ); for ( let i = 0; i < n; i ++ ) row[ i ] = target[ k * size + coordinates[ i ] ]; return row; } );
	const right = Array.from( { length: sources }, ( _, k ) => { const row = new Float32Array( n ); for ( let i = 0; i < n; i ++ ) row[ i ] = source[ k * size + coordinates[ i ] ]; return row; } );
	const dot = ( a, b ) => { let sum = 0; for ( let i = 0; i < n; i ++ ) sum += a[ i ] * b[ i ]; return sum; };
	const L = Array.from( { length: targets }, () => new Float64Array( targets ) );
	const X = Array.from( { length: sources }, () => new Float64Array( targets ) );
	for ( let i = 0; i < targets; i ++ ) {

		for ( let j = 0; j <= i; j ++ ) L[ i ][ j ] = dot( rows[ i ], rows[ j ] ) + ( i === j ? lambda : 0 );
		for ( let s = 0; s < sources; s ++ ) X[ s ][ i ] = dot( rows[ i ], right[ s ] );
		if ( i % 16 === 15 ) await new Promise( resolve => setTimeout( resolve ) ); // keep the page responsive

	}
	for ( let i = 0; i < targets; i ++ ) for ( let j = 0; j <= i; j ++ ) {

		let sum = L[ i ][ j ];
		for ( let k = 0; k < j; k ++ ) sum -= L[ i ][ k ] * L[ j ][ k ];
		L[ i ][ j ] = i === j ? Math.sqrt( sum ) : sum / L[ j ][ j ];

	}
	for ( const x of X ) {

		for ( let i = 0; i < targets; i ++ ) { for ( let k = 0; k < i; k ++ ) x[ i ] -= L[ i ][ k ] * x[ k ]; x[ i ] /= L[ i ][ i ]; }
		for ( let i = targets - 1; i >= 0; i -- ) { for ( let k = i + 1; k < targets; k ++ ) x[ i ] -= L[ k ][ i ] * x[ k ]; x[ i ] /= L[ i ][ i ]; }

	}
	return X;

}

const variantOf = async file => file.has( 'variant' ) ? ( await file.read( 'variant' ) ).data[ 0 ] : '';

async function groupsOf( file ) {

	const names = ( await file.read( 'vertex_group_names' ) ).data, { data, shape } = await file.read( 'vertex_groups' );
	const count = shape[ 1 ];
	return ( name, v ) => { const g = names.indexOf( name ); return g >= 0 && data[ g * count + v ] > 0; };

}

const looks = {
	Skin: { color: 0xc99a83, roughness: .62 },
	Sclera: { color: 0xf1ece6, roughness: .3 },
	Iris: { color: 0x5b4030, roughness: .3 },
	Pupil: { color: 0x050505, roughness: .3 },
	Cornea: { color: 0xffffff, roughness: .05, transparent: true, opacity: .12, depthWrite: false },
	Teeth: { color: 0xe6dccb, roughness: .35 },
	Tongue: { color: 0xb5605c, roughness: .45 }
};

/**
 * Build a character from opened GNM files: one head file with OpenXR shapes, or that plus the
 * head and body files. `identity` is `{ seed, amount }` or an array of GNM identity weights.
 * Returns `{ root, meshes, face, report }`: a Group holding the root bone and one or two skinned meshes.
 */
export async function buildCharacter( THREE, files, { identity = {}, name = 'GNM character', progress = () => {} } = {} ) {

	const byVariant = {};
	for ( const file of files ) byVariant[ await variantOf( file ) ] = file;
	const { openxr_head: shapesFile, head, body } = byVariant;
	if ( ! shapesFile ) throw new Error( 'Add gnm_openxr_head.npz. It holds the named face shapes.' );
	if ( body && ! head ) throw new Error( 'Add gnm_head.npz too. It connects the named face shapes to the body.' );
	const main = body ?? shapesFile;

	progress( 'Reading the model' );
	const get = async key => ( await main.read( key ) ).data;
	const [ template, templateJoints, jointNames, parents, identityNames, triangles, inside ] = await Promise.all( [
		get( 'template_vertex_positions' ), get( 'template_joint_positions' ), get( 'joint_names' ), get( 'joint_parent_indices' ),
		get( 'identity_names' ), get( 'triangles' ), groupsOf( main )
	] );
	const V = template.length / 3, J = jointNames.length;

	progress( 'Shaping the person' );
	const mapping = main.has( 'skeletal_pca_mapping' ) ? await main.read( 'skeletal_pca_mapping' ) : null;
	const person = Array.isArray( identity ) || ArrayBuffer.isView( identity ) ? Float32Array.from( identity ) :
		randomIdentity( identityNames, mapping, identity.seed ?? 1, identity.amount ?? 0 );
	if ( person.length !== identityNames.length ) throw new Error( `This model takes ${ identityNames.length } identity weights.` );
	const positions = Float64Array.from( template ), joints = Float64Array.from( templateJoints );
	if ( person.some( Boolean ) ) {

		addBasis( positions, await get( 'vertex_identity_basis' ), person );
		addBasis( joints, await get( 'joint_identity_basis' ), person );

	}

	progress( 'Making the face shapes' );
	const face = Object.keys( FACE_SHAPES );
	const xrNames = ( await shapesFile.read( 'expression_names' ) ).data.map( text => text.toLowerCase() );
	const missing = Object.values( FACE_SHAPES ).flat().filter( shape => ! xrNames.includes( shape ) );
	if ( missing.length ) throw new Error( `This file lacks the face shapes ${ missing.join( ', ' ) }.` );
	const xrBasis = ( await shapesFile.read( 'expression_basis' ) ).data;
	let basis = xrBasis, weightsOf = shape => xrNames.map( candidate => FACE_SHAPES[ shape ].includes( candidate ) ? 1 : 0 );
	if ( body ) {

		const headBasis = await head.read( 'expression_basis' );
		if ( headBasis.data.length / headBasis.shape[ 0 ] !== xrBasis.length / xrNames.length ) throw new Error( 'The two head files have different meshes. Use files from one GNM version.' );
		const inHead = await groupsOf( head ), coordinates = [];
		const whole = ( await head.read( 'vertex_group_names' ) ).data.includes( 'head' );
		for ( let v = 0; v < headBasis.shape[ 1 ]; v ++ ) {

			const used = whole ? inHead( 'head', v ) : inHead( 'skin', v ) || inHead( 'lower_teeth_and_gums', v ) || inHead( 'tongue', v );
			if ( used && ! inHead( 'upper_teeth_and_gums', v ) ) coordinates.push( v * 3, v * 3 + 1, v * 3 + 2 );

		}
		const solved = await shapeWeights( headBasis.data, headBasis.shape[ 0 ], xrBasis, xrNames.length, coordinates );
		const bodyBasis = await body.read( 'expression_basis' );
		if ( bodyBasis.shape[ 0 ] !== headBasis.shape[ 0 ] ) throw new Error( 'The head and body files have different expressions. Use files from one GNM version.' );
		basis = bodyBasis.data;
		weightsOf = shape => FACE_SHAPES[ shape ].reduce( ( sum, part ) => sum.map( ( value, i ) => value + solved[ xrNames.indexOf( part ) ][ i ] ), new Array( headBasis.shape[ 0 ] ).fill( 0 ) );

	}
	const deltas = face.map( shape => addBasis( new Float64Array( V * 3 ), basis, weightsOf( shape ) ) );

	// GNM turns eyeballs with joints. Trackers report gaze as shapes, so give those shapes the turn as well.
	face.forEach( ( shape, s ) => {

		if ( ! GAZE[ shape ] ) return;
		const [ eye, axis, degrees ] = GAZE[ shape ], joint = jointNames.indexOf( eye );
		if ( joint < 0 ) return;
		const ball = [];
		for ( let v = 0; v < V; v ++ ) if ( inside( eye, v ) ) ball.push( v );
		if ( ball.some( v => Math.hypot( deltas[ s ][ v * 3 ], deltas[ s ][ v * 3 + 1 ], deltas[ s ][ v * 3 + 2 ] ) > 1e-3 ) ) return; // already turns
		const centre = new THREE.Vector3().fromArray( joints, joint * 3 ), point = new THREE.Vector3();
		const turn = new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3().setComponent( axis, 1 ), degrees * Math.PI / 180 );
		for ( const v of ball ) {

			point.fromArray( positions, v * 3 ).sub( centre ).applyQuaternion( turn ).add( centre );
			for ( let c = 0; c < 3; c ++ ) deltas[ s ][ v * 3 + c ] = point.getComponent( c ) - positions[ v * 3 + c ];

		}

	} );

	progress( 'Attaching the skeleton' );
	const bones = [], root = new THREE.Group();
	root.name = name;
	for ( let j = 0; j < J; j ++ ) {

		const bone = new THREE.Bone(), parent = parents[ j ];
		bone.name = jointNames[ j ];
		bone.position.fromArray( joints, j * 3 );
		if ( parent >= 0 && parent !== j ) {

			if ( parent > j ) throw new Error( 'This model lists a joint before its parent.' );
			bone.position.sub( new THREE.Vector3().fromArray( joints, parent * 3 ) );
			bones[ parent ].add( bone );

		} else root.add( bone );
		bones.push( bone );

	}

	// three.js skins with four joints per vertex. GNM uses more in places, so keep the strongest four.
	const { data: weights, shape: [ weightJoints ] } = await main.read( 'skinning_weights' );
	if ( weightJoints !== J ) throw new Error( 'This model’s skin weights don’t match its joints.' );
	const skinIndex = new Uint16Array( V * 4 ), skinWeight = new Float32Array( V * 4 );
	let dropped = 0;
	for ( let v = 0; v < V; v ++ ) {

		const strongest = [];
		let total = 0;
		for ( let j = 0; j < J; j ++ ) { const w = weights[ j * V + v ]; if ( w > 0 ) { strongest.push( [ w, j ] ); total += w; } }
		strongest.sort( ( a, b ) => b[ 0 ] - a[ 0 ] );
		const kept = strongest.slice( 0, 4 ).reduce( ( sum, [ w ] ) => sum + w, 0 );
		if ( ! kept ) { skinWeight[ v * 4 ] = 1; continue; }
		dropped = Math.max( dropped, 1 - kept / total );
		strongest.slice( 0, 4 ).forEach( ( [ w, j ], i ) => { skinIndex[ v * 4 + i ] = j; skinWeight[ v * 4 + i ] = w / kept; } );

	}

	// Shade across the seams this cut makes, so work out normals on the uncut surface.
	const surface = new THREE.BufferGeometry();
	surface.setAttribute( 'position', new THREE.Float32BufferAttribute( positions, 3 ) );
	surface.setIndex( Array.from( triangles ) );
	surface.computeVertexNormals();
	const normal = surface.getAttribute( 'normal' ).array;

	// The part the face shapes move becomes its own mesh. A phone then stores shapes for the head, not the whole body.
	const moves = new Uint8Array( V );
	for ( const delta of deltas ) for ( let i = 0; i < delta.length; i ++ ) if ( Math.abs( delta[ i ] ) > 1e-5 ) moves[ i / 3 | 0 ] = 1;
	const regions = Object.keys( looks );
	const regionOf = ( a, b, c ) => {

		const all = group => inside( group, a ) && inside( group, b ) && inside( group, c );
		if ( all( 'eye_exteriors' ) ) return 'Cornea';
		if ( all( 'eye_interiors' ) ) return all( 'pupils' ) ? 'Pupil' : all( 'irises' ) ? 'Iris' : 'Sclera';
		if ( all( 'upper_teeth_and_gums' ) || all( 'lower_teeth_and_gums' ) ) return 'Teeth';
		return all( 'tongue' ) ? 'Tongue' : 'Skin';

	};
	const uvs = main.has( 'triangle_uvs' ) ? await get( 'triangle_uvs' ) : null;
	const parts = { Head: {}, Body: {} };
	for ( let t = 0; t < triangles.length; t += 3 ) {

		const [ a, b, c ] = triangles.subarray( t, t + 3 );
		const part = moves[ a ] || moves[ b ] || moves[ c ] || ! body ? parts.Head : parts.Body;
		( part[ regionOf( a, b, c ) ] ??= [] ).push( t, t + 1, t + 2 );

	}
	const materials = {};
	const material = region => materials[ region ] ??= Object.assign( new THREE.MeshStandardMaterial( looks[ region ] ), { name: region } );
	const skeleton = new THREE.Skeleton( bones );
	root.updateMatrixWorld( true );
	skeleton.calculateInverses();

	const meshes = [];
	for ( const [ label, groups ] of Object.entries( parts ) ) {

		const used = regions.filter( region => groups[ region ] );
		if ( ! used.length ) continue;
		// One vertex per corner that differs in position or texture coordinate.
		const corners = [], index = [], seen = new Map(), geometry = new THREE.BufferGeometry();
		used.forEach( ( region, i ) => {

			geometry.addGroup( index.length, groups[ region ].length, i );
			for ( const corner of groups[ region ] ) {

				const key = triangles[ corner ] + ( uvs ? `/${ uvs[ corner * 2 ] }/${ uvs[ corner * 2 + 1 ] }` : '' );
				if ( ! seen.has( key ) ) { seen.set( key, corners.length ); corners.push( corner ); }
				index.push( seen.get( key ) );

			}

		} );
		const gather = ( Type, from, size, scale = 1 ) => {

			const out = new Type( corners.length * size );
			corners.forEach( ( corner, i ) => { for ( let c = 0; c < size; c ++ ) out[ i * size + c ] = scale === 1 ? from[ triangles[ corner ] * size + c ] : Math.round( from[ triangles[ corner ] * size + c ] * scale ); } );
			return out;

		};
		geometry.setIndex( index );
		geometry.setAttribute( 'position', new THREE.BufferAttribute( gather( Float32Array, positions, 3 ), 3 ) );
		geometry.setAttribute( 'normal', new THREE.BufferAttribute( gather( Float32Array, normal, 3 ), 3 ) );
		geometry.setAttribute( 'skinIndex', new THREE.BufferAttribute( gather( Uint16Array, skinIndex, 4 ), 4 ) );
		geometry.setAttribute( 'skinWeight', new THREE.BufferAttribute( gather( Float32Array, skinWeight, 4 ), 4 ) );
		if ( uvs ) geometry.setAttribute( 'uv', new THREE.BufferAttribute( Float32Array.from( corners.flatMap( corner => [ uvs[ corner * 2 ], uvs[ corner * 2 + 1 ] ] ) ), 2 ) );
		if ( label === 'Head' ) {

			// Whole numbers in steps of 0.03 mm. Projects are saved as text, where long decimals would be several times larger.
			geometry.morphTargetsRelative = true;
			geometry.morphAttributes.position = deltas.map( ( delta, s ) => Object.assign( new THREE.BufferAttribute( gather( Int16Array, delta, 3, 32767 ), 3, true ), { name: face[ s ] } ) );

		}
		const mesh = new THREE.SkinnedMesh( geometry, used.map( material ) );
		mesh.name = `${ name } ${ label }`;
		mesh.normalizeSkinWeights();
		root.add( mesh );
		mesh.bind( skeleton, new THREE.Matrix4() );
		meshes.push( mesh );

	}
	root.userData.gnm = { source: SOURCE, license: 'Apache-2.0', variant: body ? 'body' : 'openxr_head', ...( Array.isArray( identity ) || ArrayBuffer.isView( identity ) ? {} : { seed: identity.seed ?? 1, amount: identity.amount ?? 0 } ) };

	const headMesh = meshes[ 0 ], vertices = meshes.map( mesh => mesh.geometry.getAttribute( 'position' ).count );
	return { root, meshes, face: headMesh, report: {
		vertices: vertices.reduce( ( a, b ) => a + b, 0 ), triangles: triangles.length / 3, joints: J, shapes: face.length,
		droppedWeight: dropped,
		// three.js keeps each shape as four 32-bit numbers per vertex on the graphics card.
		shapeMemory: vertices[ 0 ] * face.length * 16
	} };

}

/** Stream routes that let the face tracker drive a character's shapes. */
export function faceRoutes( THREE, mesh ) {

	return Object.keys( FACE_SHAPES ).map( shape => ( {
		id: THREE.MathUtils.generateUUID(), name: 'Face · ' + shape, enabled: true, source: 'vision.face.blendshape.' + shape,
		target: { kind: 'morph', uuid: mesh.uuid, morph: shape }
	} ) );

}

/** What a scene needs for the capture controls to drive a character's body, hands and face in Play. */
export function performance( rig, mesh ) {

	return { mode: 'figure', rig: rig.uuid, face: mesh.uuid, intro: 'Perform with your body and face. The camera image stays on your device.' };

}

// ---- Google's files, kept by the browser after the first download

const openCache = () => globalThis.caches?.open( 'threeditor-gnm-v4' ).catch( () => null );

async function request( name, options ) {

	let response;
	try { response = await fetch( fileURL( name ), options ); } catch { /* offline or blocked */ }
	if ( response?.ok ) return response;
	const reason = response ? `Hugging Face answered ${ response.status } for ${ name }.` : `${ name } could not be reached.`;
	throw Object.assign( new Error( `The download failed: ${ reason }` ), { download: true } );

}

/** Which model files this browser still has to download, and their size in bytes when the server tells. */
async function pendingFiles() {

	const cache = await openCache(), pending = [];
	for ( const name of FILES ) if ( ! await cache?.match( fileURL( name ) ) ) pending.push( name );
	const sizes = await Promise.all( pending.map( async name => {

		const response = await request( name, { method: 'HEAD' } );
		return Number( response.headers.get( 'content-length' ) );

	} ) );
	return { pending, size: sizes.every( Boolean ) ? sizes.reduce( ( a, b ) => a + b, 0 ) : 0 };

}

async function modelFiles( progress ) {

	const cache = await openCache(), blobs = [];
	for ( const name of FILES ) {

		const kept = await cache?.match( fileURL( name ) );
		if ( kept ) { blobs.push( await kept.blob() ); continue; }
		const response = await request( name );
		const chunks = [], reader = response.body.getReader();
		let size = 0;
		try {

			for ( let part = await reader.read(); ! part.done; part = await reader.read() ) {

				chunks.push( part.value );
				size += part.value.length;
				progress( `Downloading ${ name }: ${ Math.round( size / 1e6 ) } MB` );

			}

		} catch { throw Object.assign( new Error( `The download failed: the connection broke during ${ name }.` ), { download: true } ); }
		const blob = new Blob( chunks );
		await cache?.put( fileURL( name ), new Response( blob ) ).catch( () => {} ); // a full disk only costs the next visit a download
		blobs.push( blob );

	}
	return blobs;

}

// Engine modules sit next to the add-on. A blob-loaded copy finds them by its saved address.
const engineModule = ( addon, path ) => import( /* @vite-ignore */ new URL( `../engine/${ path }`, addon.url || new URL( 'addons/gnm-character.js', document.baseURI ) ).href );

export default {

	id: 'threeditor.gnm-character',
	name: 'GNM Character',
	version: '1.1.0',
	description: 'Makes a character with 51 tracked face shapes and a skeleton from Google’s GNM model files.',

	editor( { addon, editor, THREE, commands, execute, selection, addPanel, addTool, on } ) {

		const routesOf = () => editor.scene.userData.streamRoutes ?? [];
		const faceMesh = () => {

			let found = null;
			for ( const object of selection() ) object.traverse( child => { if ( child.morphTargetDictionary?.jawOpen !== undefined ) found ??= child; } );
			return found;

		};
		const following = mesh => routesOf().some( route => route.target?.uuid === mesh.uuid && route.source?.startsWith( 'vision.face.blendshape.' ) );

		async function make( blobs, options ) {

			const files = await Promise.all( [ ...blobs ].map( openNpz ) );
			const result = await buildCharacter( THREE, files, options );
			// A body becomes an armature, so it can be posed, keyed, retargeted and performed. A head alone has nothing to pose.
			if ( result.root.userData.gnm.variant === 'body' ) ( await engineModule( addon, 'rigging/SkeletonImport.js' ) ).armatureFromSkeleton( THREE, result.root );
			execute( new commands.AddObjectCommand( editor, result.root ), 'Add GNM character' );
			return { uuid: result.root.uuid, face: result.face.uuid, ...result.report };

		}

		function follow( mesh, live ) {

			const others = routesOf().filter( route => ! ( route.target?.uuid === mesh.uuid && route.source?.startsWith( 'vision.face.blendshape.' ) ) );
			const userData = { ...editor.scene.userData, streamRoutes: live ? [ ...others, ...faceRoutes( THREE, mesh ) ] : others };
			execute( new commands.SetValueCommand( editor, editor.scene, 'userData', userData ), live ? 'Follow face tracker' : 'Stop following face tracker' );

		}

		const rigOf = mesh => {

			let rig = mesh;
			while ( rig && ! rig.userData.armature ) rig = rig.parent;
			return rig;

		};
		const performing = mesh => editor.scene.userData.capture?.face === mesh.uuid;

		// Play then offers the camera and recording controls. They write the shapes themselves, so routes would only compete.
		function perform( mesh, live ) {

			const rig = rigOf( mesh );
			if ( ! rig ) throw new Error( 'Only a character with a body can perform. Make one from all three files.' );
			const { capture, ...rest } = editor.scene.userData;
			const streamRoutes = routesOf().filter( route => route.target?.uuid !== mesh.uuid );
			const steps = [ new commands.SetValueCommand( editor, editor.scene, 'userData', live ? { ...rest, streamRoutes, capture: performance( rig, mesh ) } : rest ) ];
			let lit = Boolean( editor.scene.environment );
			editor.scene.traverse( object => { lit ||= object.isLight; } );
			if ( live && ! lit ) {

				// The editor lights an unlit scene for you. Play does not.
				const sky = new THREE.HemisphereLight( 0xffffff, 0x6b6460, 1.6 ), key = new THREE.DirectionalLight( 0xfff1e0, 2.2 );
				sky.name = 'Sky';
				sky.position.set( 0, 3, 0 );
				key.name = 'Key light';
				key.position.set( 1.5, 3, 3 );
				steps.push( ...[ sky, key ].map( light => new commands.AddObjectCommand( editor, light, null, false ) ) );

			}
			execute( new commands.MultiCmdsCommand( editor, steps ), live ? 'Perform with body and face' : 'Stop performing' );

		}

		addPanel( {
			title: 'GNM Character',
			tab: 'GNM',
			render( element ) {

				element.innerHTML = `
					<p>A person from <a href="${ SOURCE }" target="_blank" rel="noopener">Google’s GNM model</a>. Leave the files empty to download the model, or choose <b>gnm_openxr_head.npz</b> for a head only. With <b>gnm_head.npz</b> and <b>gnm_body.npz</b> it makes a whole body.</p>
					<label style="display:grid;gap:2px;margin-bottom:6px">Model files <input class="gnm-files" type="file" accept=".npz" multiple></label>
					<label style="display:grid;gap:2px;margin-bottom:6px" title="The same number makes the same person">Person <input class="gnm-seed" type="number" min="0" step="1" value="1"></label>
					<label style="display:grid;gap:2px;margin-bottom:10px" title="Zero is the average person">Variation <input class="gnm-amount" type="range" min="0" max="1" step="0.05" value="0.6"></label>
					<div style="display:flex;gap:6px;flex-wrap:wrap">
						<button type="button" class="Button gnm-make">Make character</button>
						<button type="button" class="Button gnm-perform" title="Drive the selected character’s body, hands and face from the camera in Play mode"></button>
						<button type="button" class="Button gnm-follow" title="Drive the selected character’s face from the camera in Play mode"></button>
					</div>
					<p class="gnm-status" role="status" style="margin-top:8px"></p>`;
				const $ = selector => element.querySelector( selector );
				const status = text => { $( '.gnm-status' ).textContent = text; };
				// The browser can often download what the page could not.
				const offerFiles = () => {

					const links = FILES.map( name => `<a href="${ fileURL( name ) }" target="_blank" rel="noopener">${ name }</a>` ).join( ', ' );
					$( '.gnm-status' ).insertAdjacentHTML( 'beforeend', `<br>Try again, or download ${ links } yourself and choose them under <b>Model files</b>. They are also on <a href="${ SOURCE }/tree/main/${ FOLDER }" target="_blank" rel="noopener">the model page</a>.` );

				};
				const makeButton = $( '.gnm-make' );
				let agreed = false; // to the size of the download
				const refresh = () => {

					const mesh = faceMesh();
					$( '.gnm-perform' ).disabled = ! mesh || ! rigOf( mesh );
					$( '.gnm-perform' ).textContent = mesh && performing( mesh ) ? 'Stop performing' : 'Perform with body and face';
					$( '.gnm-follow' ).disabled = ! mesh;
					$( '.gnm-follow' ).textContent = mesh && following( mesh ) ? 'Stop following' : 'Follow face tracker';

				};
				const reset = () => { agreed = false; makeButton.textContent = 'Make character'; };
				$( '.gnm-files' ).onchange = reset;
				makeButton.onclick = async () => {

					makeButton.disabled = true;
					try {

						let blobs = $( '.gnm-files' ).files;
						if ( ! blobs.length ) {

							if ( ! agreed ) {

								status( 'Looking for the model' );
								const { pending, size } = await pendingFiles();
								if ( pending.length ) {

									agreed = true;
									makeButton.textContent = size ? `Download ${ Math.round( size / 1e6 ) } MB and make` : 'Download and make';
									status( 'The model comes from Hugging Face. This browser keeps it for next time.' );
									makeButton.disabled = false;
									return;

								}

							}
							blobs = await modelFiles( status );

						}
						reset();
						const made = await make( blobs, { identity: { seed: Number( $( '.gnm-seed' ).value ) || 0, amount: Number( $( '.gnm-amount' ).value ) }, progress: status } );
						editor.focus( editor.scene.getObjectByProperty( 'uuid', made.uuid ) );
						status( `${ made.vertices.toLocaleString() } vertices, ${ made.joints } joints, ${ made.shapes } face shapes.` );

					} catch ( error ) { reset(); status( error.message ); if ( error.download ) offerFiles(); }
					makeButton.disabled = false;
					refresh();

				};
				$( '.gnm-perform' ).onclick = () => {

					const mesh = faceMesh(), live = ! performing( mesh );
					perform( mesh, live );
					status( live ? 'Press Play, then Start with my body and face.' : '' );
					refresh();

				};
				$( '.gnm-follow' ).onclick = () => { const mesh = faceMesh(); follow( mesh, ! following( mesh ) ); refresh(); };
				const listeners = [ 'objectSelected', 'sceneGraphChanged' ].map( signal => on( signal, refresh ) );
				refresh();
				return () => listeners.forEach( remove => remove() );

			}
		} );

		addTool( {
			name: 'make',
			description: 'Make a character from GNM .npz files at URLs this page can read: gnm_openxr_head.npz for a head, plus gnm_head.npz and gnm_body.npz for a whole body.',
			inputSchema: {
				type: 'object',
				properties: {
					urls: { type: 'array', items: { type: 'string' }, minItems: 1 },
					name: { type: 'string' },
					seed: { type: 'integer', minimum: 0, description: 'The same seed makes the same person' },
					amount: { type: 'number', minimum: 0, maximum: 1, description: 'Variation from the average person' },
					followFace: { type: 'boolean', description: 'Drive the face from the face tracker in Play mode' },
					perform: { type: 'boolean', description: 'Offer controls in Play mode that drive body, hands and face from the camera and record takes. Needs a whole body.' }
				},
				required: [ 'urls' ]
			},
			async run( { urls, name, seed = 1, amount = .6, followFace = false, perform: performs = false } ) {

				const blobs = await Promise.all( urls.map( async url => {

					const response = await fetch( url );
					if ( ! response.ok ) throw new Error( `${ url } answered ${ response.status }` );
					return response.blob();

				} ) );
				const made = await make( blobs, { identity: { seed, amount }, ...( name ? { name } : {} ) } );
				const mesh = editor.scene.getObjectByProperty( 'uuid', made.face );
				if ( followFace ) follow( mesh, true );
				if ( performs ) perform( mesh, true );
				return made;

			}
		} );

	}

};
