import { addNode, connectNodes, createGraph, dataflowOrder, indexGraph, planDataflow } from './NodeGraph.js?v=planar-compositor';
import { expandNodeGroups } from './NodeGroups.js?v=planar-compositor';
import { VALUE_NODES } from './ValueNodes.js';
import { movieLandmarkInputs, movieLandmarkOutputs, movieTrackInputs, movieTrackOutputs } from './MovieTrackNodes.js?v=movie-landmarks';
import { parseMoviePlaneReference, PLANE_CORNERS } from '../animation/MoviePlanes.js?v=structure-solve';
import { UNIT_QUAD } from '../animation/PlanarMapping.js?v=planar-overlays';
import { BLENDER_FISHEYE_PROJECTIONS, LENS_PROJECTIONS, sensorLensFields } from './LensProjection.js?v=blender-fisheye';

const renderLayers = 'compositor.renderLayers';
const output = 'compositor.output';
export const COMPOSITOR_VIEWER = 'compositor.viewer';
const image = { image: { type: 'image', label: 'Image' } };
const depth = { depth: { type: 'depth', label: 'Depth' } };
const surfaceUV = { uv: { type: 'surface-uv', label: 'UV' } };
const objectIndex = { index: { type: 'object-index', label: 'Object Index' } };
const number = ( label, value, min, max ) => ( { type: 'number', label, default: value, min, max } );
const effect = ( label, category, inputs ) => ( { label, category, inputs, outputs: image } );
const choice = ( label, options ) => ( { type: 'string', label, options, default: options[ 0 ] } );
const color = ( label, value ) => ( { type: 'color', label, default: value } );
const mask = { other: { type: 'image', label: 'Mask', optional: true } };
export const pinInputs = [ 'topLeft', 'topRight', 'bottomRight', 'bottomLeft' ];
const pinSockets = Object.fromEntries( pinInputs.map( ( name, index ) => [
	name, { type: 'vec2', label: PLANE_CORNERS[ index ], default: UNIT_QUAD[ index ] }
] ) );
const planeImage = { image: { ...image.image, optional: true } };
const pinned = { ...image, mask: { type: 'image', label: 'Plane Mask' } };
const axes = {
	x: number( 'X', 0, -4, 4 ),
	y: number( 'Y', 0, -4, 4 )
};
const principal = { shiftX: number( 'Center X Shift', 0, -.5, .5 ), shiftY: number( 'Center Y Shift', 0, -.5, .5 ) };
const lensOrientation = {
	yaw: number( 'Yaw (°)', 0, -360, 360 ), pitch: number( 'Pitch (°)', 0, -360, 360 ), roll: number( 'Roll (°)', 0, -360, 360 ),
	...principal
};
const fisheyeFov = number( 'Fisheye FOV (°)', 180, 1, 360 );
export const panoramaInputs = {
	projection: { ...choice( 'Projection', LENS_PROJECTIONS.filter( item => ! BLENDER_FISHEYE_PROJECTIONS.includes( item ) ) ), default: 'Equirectangular' },
	hFov: number( 'Horizontal FOV (°)', 360, 1, 360 ), vFov: number( 'Vertical FOV (°)', 180, 1, 180 ),
	lensFov: fisheyeFov, ...lensOrientation,
	...Object.fromEntries( [ 0, 90, 0, 0, 0 ].map( ( value, index ) => [ 'lensK' + index, number( 'Polynomial K' + index, value, -720, 720 ) ] ) )
};
const blenderFisheyeInputs = {
	projection: choice( 'Projection', BLENDER_FISHEYE_PROJECTIONS ),
	lensFov: fisheyeFov, ...lensOrientation,
	...Object.fromEntries( sensorLensFields.map( ( [ key, label, value, min, max ] ) => [ key, number( label, value, min, max ) ] ) )
};
const depthRange = {
	start: number( 'Start Distance', 0, 0, 1e6 ),
	end: number( 'End Distance', 25, 0, 1e6 )
};

export const compositorBlendModes = [ 'Mix', 'Add', 'Subtract', 'Multiply', 'Screen', 'Difference' ];

function validAssetPath( path ) {

	if ( ! path ) return;
	if ( path.includes( '\\' ) || path.split( '/' ).some( segment => ! segment || segment === '.' || segment === '..' ) ) {

		throw new Error( 'Choose a file inside the project.' );

	}

}

export const isCompositorUVMap = path => /\.(exr|png)$/i.test( path );

export const compositorAssetURL = path => 'assets/' + path.split( '/' ).map( encodeURIComponent ).join( '/' );

export const COMPOSITOR_DOMAIN = {
	id: 'compositor', label: 'Compositor', sink: output, validateLinks: dataflowOrder,
	nodes: new Map( [
		[ renderLayers, { label: 'Render Layers', category: 'Input', outputs: { ...image, ...depth, ...surfaceUV, ...objectIndex } } ],
		[ 'compositor.time', { label: 'Scene Time', category: 'Input', outputs: {
			seconds: { type: 'number', label: 'Seconds' }, frame: { type: 'number', label: 'Frame' }
		} } ],
		[ 'compositor.movieLandmark', { label: 'Movie Landmark', category: 'Input', inputs: movieLandmarkInputs, outputs: movieLandmarkOutputs } ],
		[ 'compositor.movieTrack', { label: 'Movie Track', category: 'Input', inputs: movieTrackInputs, outputs: movieTrackOutputs } ],
		[ 'compositor.movieClip', { label: 'Movie Clip', category: 'Input', inputs: {
			clip: { type: 'string', label: 'Movie Strip', default: '', movieClip: true },
			time: { type: 'number', label: 'Sequence Time (s)', optional: true },
			fit: choice( 'Fit', [ 'Contain', 'Cover', 'Stretch' ] ),
			stabilize: { type: 'boolean', label: 'Use Strip Stabilization', default: false }
		}, outputs: {
			...image, alpha: { type: 'image', label: 'Alpha' },
			sourceTime: { type: 'number', label: 'Source Time (s)' }, active: { type: 'boolean', label: 'In Range' }
		} } ],
		[ 'compositor.loadImage', effect( 'Image', 'Input', {
			path: { type: 'string', label: 'Image File', default: '', maxLength: 1024, projectImage: true, validate: validAssetPath },
			fit: choice( 'Fit', [ 'Contain', 'Cover', 'Stretch' ] )
		} ) ],
		[ 'compositor.loadUVMap', { label: 'UV Map Image (STMap)', category: 'Input', inputs: {
			path: { type: 'string', label: 'Map File', default: '', maxLength: 1024, projectUVMap: true, validate( path ) {

				validAssetPath( path );
				if ( path && ! isCompositorUVMap( path ) ) throw new Error( 'Choose an OpenEXR or PNG UV map.' );

			} },
			origin: choice( 'Source Origin', [ 'Bottom Left', 'Top Left' ] ),
			alpha: choice( 'Map Alpha', [ 'Ignore', 'Use Alpha' ] )
		}, outputs: surfaceUV } ],
		[ 'compositor.color', effect( 'RGB', 'Input', { color: color( 'Color', '#ffffff' ),
			alpha: number( 'Alpha', 1, 0, 1 ) } ) ],
		[ 'compositor.grade', effect( 'Color Grade', 'Color', { ...image,
			exposure: number( 'Exposure', 0, -12, 12 ), contrast: number( 'Contrast', 1, 0, 4 ),
			saturation: number( 'Saturation', 1, 0, 4 ) } ) ],
		[ 'compositor.invert', effect( 'Invert', 'Color', { ...image, factor: number( 'Factor', 1, 0, 1 ) } ) ],
		[ 'compositor.levels', effect( 'Levels', 'Color', { ...image,
			black: number( 'Black Point', 0, 0, 1 ), white: number( 'White Point', 1, 0, 4 ),
			gamma: number( 'Gamma', 1, .01, 10 ) } ) ],
		[ 'compositor.transform', effect( 'Transform', 'Distort', { ...image, ...axes,
			angle: number( 'Angle (°)', 0, -3600, 3600 ), scale: number( 'Scale', 1, .001, 8 ) } ) ],
		[ 'compositor.panorama', effect( 'Panorama Reprojection', 'Distort', { ...image, ...panoramaInputs } ) ],
		[ 'compositor.blenderFisheye', effect( 'Blender Fisheye', 'Distort', { ...image, ...blenderFisheyeInputs } ) ],
		[ 'compositor.mapUV', effect( 'Map UV', 'Distort', {
			...image, ...surfaceUV, address: choice( 'Address', [ 'Clip', 'Repeat', 'Extend' ] ),
			filter: choice( 'Filter', [ 'Linear', 'Nearest' ] )
		} ) ],
		[ 'compositor.uvWarp', effect( 'UV Calibration Warp', 'Distort', {
			...image, warp: { type: 'string', label: 'Calibration', default: '', uvWarp: true }
		} ) ],
		[ 'compositor.lensDistortion', effect( 'Lens Distortion', 'Distort', { ...image, ...principal,
			mode: choice( 'Mode', [ 'Undistort', 'Distort' ] ),
			k1: number( 'Radial K1', 0, -4, 4 ), k2: number( 'Radial K2', 0, -4, 4 ), k3: number( 'Radial K3', 0, -4, 4 ),
			p1: number( 'Tangential P1', 0, -1, 1 ), p2: number( 'Tangential P2', 0, -1, 1 )
		} ) ],
		[ 'compositor.cornerPin', { label: 'Corner Pin', category: 'Distort', outputs: pinned, inputs: { ...planeImage, ...pinSockets } } ],
		[ 'compositor.planeTrack', { label: 'Plane Track Deform', category: 'Distort', outputs: pinned, inputs: {
			...planeImage,
			plane: { type: 'string', label: 'Plane', default: '', moviePlane: true, validate( value ) {

				if ( value && ! parseMoviePlaneReference( value ) ) throw new Error( 'Choose a saved movie plane.' );

			} },
			time: { type: 'number', label: 'Sequence Time (s)', optional: true }
		} } ],
		[ 'compositor.blur', effect( 'Blur', 'Filter', { ...image, radius: number( 'Radius', 4, 0, 128 ) } ) ],
		[ 'compositor.vignette', effect( 'Vignette', 'Filter', { ...image, factor: number( 'Strength', 0.5, 0, 1 ) } ) ],
		[ 'compositor.luminance', effect( 'RGB to BW', 'Converter', image ) ],
		[ 'compositor.alpha', effect( 'Alpha to BW', 'Converter', image ) ],
		[ 'compositor.uvImage', effect( 'UV to Image', 'Converter', surfaceUV ) ],
		[ 'compositor.objectMask', effect( 'Object Mask', 'Mask', {
			...objectIndex, object: { type: 'object', label: 'Object', default: '', compositorObject: true }
		} ) ],
		[ 'compositor.depthRange', effect( 'Depth Range', 'Converter', { ...depth, ...depthRange,
			invert: { type: 'boolean', label: 'Invert', default: false } } ) ],
		[ 'compositor.depthFog', effect( 'Depth Fog', 'Filter', { ...image, ...depth, ...depthRange,
			color: color( 'Fog Color', '#c4d6ef' ), factor: number( 'Strength', 1, 0, 1 ) } ) ],
		[ 'compositor.threshold', effect( 'Luminance Threshold', 'Mask', { ...image, level: number( 'Threshold', 0.5, 0, 1 ) } ) ],
		[ 'compositor.ellipse', effect( 'Ellipse Mask', 'Mask', { ...axes,
			width: number( 'Width', .5, .001, 4 ), height: number( 'Height', .5, .001, 4 ), softness: number( 'Feather', .1, 0, 1 ) } ) ],
		[ 'compositor.setAlpha', effect( 'Set Alpha', 'Mask', { ...image, ...mask,
			mode: choice( 'Mode', [ 'Multiply', 'Replace' ] ), alpha: number( 'Alpha', 1, 0, 1 ) } ) ],
		[ 'compositor.chromaKey', effect( 'Chroma Key', 'Mask', { ...image, color: color( 'Key Color', '#00ff00' ),
			level: number( 'Tolerance', .22, 0, 1.5 ), softness: number( 'Softness', .08, 0, 1 ) } ) ],
		[ 'compositor.mix', effect( 'Mix', 'Mix', { ...image, other: { type: 'image', label: 'Second Image' },
			blend: choice( 'Blend', compositorBlendModes ),
			factor: number( 'Factor', 0.5, 0, 1 ) } ) ],
		[ 'compositor.over', effect( 'Alpha Over', 'Mix', { ...image, other: { type: 'image', label: 'Foreground' },
			factor: number( 'Opacity', 1, 0, 1 ) } ) ],
		[ COMPOSITOR_VIEWER, { label: 'Viewer', category: 'Output', inputs: {
			...image, name: { type: 'string', label: 'Name', default: 'Viewer', maxLength: 64 }
		} } ],
		[ output, { label: 'Composite', fixed: true, inputs: image } ],
		...VALUE_NODES
	] )
};

export function createCompositorGraph() {

	const graph = createGraph( COMPOSITOR_DOMAIN );
	const source = addNode( graph, renderLayers, 32, 64 );
	const target = addNode( graph, output, 528, 64 );
	const grade = addNode( graph, 'compositor.grade', 280, 64 );
	const connect = ( from, to ) => connectNodes( graph, COMPOSITOR_DOMAIN, { node: from.id, socket: 'image' }, { node: to.id, socket: 'image' } );
	connect( source, grade );
	connect( grade, target );
	return graph;

}

export function planCompositor( graph, viewer ) {

	graph = expandNodeGroups( graph, COMPOSITOR_DOMAIN );
	const { nodes } = indexGraph( graph, COMPOSITOR_DOMAIN );
	if ( nodes.size > 128 ) throw new Error( 'A compositor graph can contain up to 128 nodes.' );
	const outputs = [ ...nodes.values() ].filter( node => node.type === output );
	if ( outputs.length !== 1 ) throw new Error( 'A compositor graph needs one Composite output.' );
	if ( viewer && nodes.get( viewer )?.type !== COMPOSITOR_VIEWER ) throw new Error( 'The compositor Viewer was not found.' );
	return planDataflow( graph, COMPOSITOR_DOMAIN, viewer || outputs[ 0 ].id );

}

export function activeCompositorGraph( scene ) {

	return scene?.userData?.compositorEnabled !== false ? scene?.userData?.compositorGraph : null;

}

export function compositorImagePaths( plan, type ) {

	const sources = type ? [ type ] : [ 'compositor.loadImage', 'compositor.loadUVMap' ];
	return new Set( ( plan?.steps ?? [] ).flatMap( ( { node, bindings } ) =>
		sources.includes( node.type ) ? bindings.filter( binding => binding.name === 'path' && ! binding.from && binding.value )
			.map( binding => binding.value ) : [] ) );

}

export function compositorClipPaths( plan, sequence ) {

	const byId = new Map( ( sequence?.strips ?? [] ).filter( strip => strip.kind !== 'audio' ).map( strip => [ strip.id, strip.path ] ) );
	const paths = new Set();
	for ( const { node, bindings } of plan?.steps ?? [] ) {

		if ( node.type !== 'compositor.movieClip' ) continue;
		const path = byId.get( bindings.find( binding => binding.name === 'clip' )?.value );
		if ( path ) paths.add( path );

	}
	return paths;

}
