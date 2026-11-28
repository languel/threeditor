import { addNode, connectNodes, createGraph, dataflowOrder, indexGraph, planDataflow } from './NodeGraph.js';
import { expandNodeGroups } from './NodeGroups.js?v=editor-baseline';

const renderLayers = 'compositor.renderLayers';
const output = 'compositor.output';
const image = { image: { type: 'image', label: 'Image' } };
const number = ( label, value, min, max ) => ( { type: 'number', label, default: value, min, max } );
const effect = ( label, category, inputs ) => ( { label, category, inputs, outputs: image } );

export const COMPOSITOR_DOMAIN = {
	id: 'compositor', label: 'Compositor', sink: output, validateLinks: dataflowOrder,
	nodes: new Map( [
		[ renderLayers, { label: 'Render Layers', category: 'Input', outputs: image } ],
		[ 'compositor.color', effect( 'RGB', 'Input', { color: { type: 'color', label: 'Color', default: '#ffffff' },
			alpha: number( 'Alpha', 1, 0, 1 ) } ) ],
		[ 'compositor.grade', effect( 'Color Grade', 'Color', { ...image,
			exposure: number( 'Exposure', 0, -12, 12 ), contrast: number( 'Contrast', 1, 0, 4 ),
			saturation: number( 'Saturation', 1, 0, 4 ) } ) ],
		[ 'compositor.invert', effect( 'Invert', 'Color', { ...image, factor: number( 'Factor', 1, 0, 1 ) } ) ],
		[ 'compositor.blur', effect( 'Blur', 'Filter', { ...image, radius: number( 'Radius', 4, 0, 128 ) } ) ],
		[ 'compositor.vignette', effect( 'Vignette', 'Filter', { ...image, factor: number( 'Strength', 0.5, 0, 1 ) } ) ],
		[ 'compositor.luminance', effect( 'RGB to BW', 'Converter', image ) ],
		[ 'compositor.threshold', effect( 'Luminance Threshold', 'Mask', { ...image, level: number( 'Threshold', 0.5, 0, 1 ) } ) ],
		[ 'compositor.mix', effect( 'Mix', 'Mix', { ...image, other: { type: 'image', label: 'Second Image' },
			factor: number( 'Factor', 0.5, 0, 1 ) } ) ],
		[ 'compositor.over', effect( 'Alpha Over', 'Mix', { ...image, other: { type: 'image', label: 'Foreground' },
			factor: number( 'Opacity', 1, 0, 1 ) } ) ],
		[ output, { label: 'Composite', fixed: true, inputs: image } ]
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

export function planCompositor( graph ) {

	graph = expandNodeGroups( graph, COMPOSITOR_DOMAIN );
	const { nodes } = indexGraph( graph, COMPOSITOR_DOMAIN );
	if ( nodes.size > 128 ) throw new Error( 'A compositor graph can contain up to 128 nodes.' );
	const outputs = [ ...nodes.values() ].filter( node => node.type === output );
	if ( outputs.length !== 1 ) throw new Error( 'A compositor graph needs one Composite output.' );
	return planDataflow( graph, COMPOSITOR_DOMAIN, outputs[ 0 ].id );

}
