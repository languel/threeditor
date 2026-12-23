import { UIPanel, UIBreak, UIText } from './libs/ui.js';
import { isProjector } from '../../engine/assets/Projector.js';
import { readModelGeometry } from './modeling/ModelGeometry.js?v=smooth-simplify';

// Scene statistics, Blender style: with a selection each count reads
// "selected / total". In edit mode the rows count the edited mesh's elements.

const topologyCache = new WeakMap();

// Vertices, edges and faces of a geometry. Editable meshes report their
// polygons; other meshes weld coincident positions so a cube with split
// normals still counts 8 vertices rather than 24 or 36.
function topology( geometry, object ) {

	const version = geometry.attributes.position?.version ?? 0;
	const cached = topologyCache.get( geometry );
	if ( cached && cached.version === version && cached.index === geometry.index && cached.mesh === object.isMesh ) return cached;

	const model = geometry.userData.modeling ? readModelGeometry( geometry ) : null;
	let result;
	if ( model?.points ) {

		const faces = model.faces || [];
		const edges = loopEdges( faces, model.points.length );
		result = { vertices: model.points.length, edges: edges.size, faces: faces.length };

	} else {

		const position = geometry.attributes.position;
		const count = position?.count || 0;
		const weld = new Map();
		const ids = new Uint32Array( count );
		for ( let i = 0; i < count; i ++ ) {

			const key = position.getX( i ).toFixed( 5 ) + ',' + position.getY( i ).toFixed( 5 ) + ',' + position.getZ( i ).toFixed( 5 );
			if ( ! weld.has( key ) ) weld.set( key, weld.size );
			ids[ i ] = weld.get( key );

		}
		const edges = new Set();
		let faces = 0;
		if ( object.isMesh && count ) {

			const index = geometry.index;
			const length = index ? index.count : count;
			const at = i => ids[ index ? index.getX( i ) : i ];
			for ( let i = 0; i + 2 < length; i += 3 ) {

				const a = at( i ), b = at( i + 1 ), c = at( i + 2 );
				edges.add( edgeKey( a, b ) ).add( edgeKey( b, c ) ).add( edgeKey( c, a ) );
				faces ++;

			}

		}
		result = { vertices: weld.size, edges: edges.size, faces };

	}
	const position = geometry.attributes.position;
	result.triangles = object.isMesh ? ( geometry.index ? geometry.index.count : position?.count || 0 ) / 3 : 0;
	result.version = version;
	result.index = geometry.index;
	result.mesh = object.isMesh;
	topologyCache.set( geometry, result );
	return result;

}

function edgeKey( a, b ) {

	return a < b ? a + ':' + b : b + ':' + a;

}

// Edges of polygon loops; a mesh without faces is an open stroke of points.
function loopEdges( faces, points ) {

	const edges = new Map();
	for ( const face of faces ) for ( let i = 0; i < face.length; i ++ ) {

		const a = face[ i ], b = face[ ( i + 1 ) % face.length ];
		edges.set( edgeKey( a, b ), [ a, b ] );

	}
	for ( let i = 0; ! faces.length && i < points - 1; i ++ ) edges.set( edgeKey( i, i + 1 ), [ i, i + 1 ] );
	return edges;

}

function ViewportInfo( editor ) {

	const signals = editor.signals;
	const strings = editor.strings;
	const number = value => editor.utils.formatNumber( value );

	const container = new UIPanel();
	container.setId( 'info' );
	container.setPosition( 'absolute' );
	container.setLeft( '10px' );
	container.setBottom( '50px' );
	container.setFontSize( '12px' );
	container.setColor( '#fff' );
	container.setTextTransform( 'lowercase' );

	const text = ( key, fallback ) => {

		const value = strings.getKey( key );
		return value && value !== key ? value : fallback;

	};
	const row = ( unit, hidden = false ) => {

		const value = new UIText( '0' ).setTextAlign( 'right' ).setWidth( '84px' ).setMarginRight( '6px' ).setHidden( hidden );
		const label = new UIText( unit ).setHidden( hidden );
		container.add( value, label, new UIBreak() );
		return { value, label };

	};

	// What the viewport looks through: the Director, a scene camera, or a light.
	const viewRow = row( '' );
	viewRow.label.setTextTransform( 'none' );
	const objectsRow = row( text( 'viewport/info/objects', 'objects' ) );
	const verticesRow = row( text( 'viewport/info/vertices', 'vertices' ) );
	const edgesRow = row( 'edges' );
	const facesRow = row( 'faces' );
	const trianglesRow = row( text( 'viewport/info/triangles', 'triangles' ) );
	const frametimeRow = row( text( 'viewport/info/rendertime', 'render time' ) );
	const samplesRow = row( text( 'viewport/info/samples', 'samples' ), true );

	const pluralRules = new Intl.PluralRules( editor.config.getKey( 'language' ) );

	function show( target, selected, total, one, many ) {

		target.value.setValue( selected === null ? number( total ) : number( selected ) + ' / ' + number( total ) );
		target.label.setValue( pluralRules.select( total ) === 'one' ? one : many );

	}

	function sceneCounts() {

		const selection = new Set( editor.selector?.selection || [] );
		const keys = [ 'vertices', 'edges', 'faces', 'triangles' ];
		const totals = { objects: 0, vertices: 0, edges: 0, faces: 0, triangles: 0 };
		const selected = { objects: 0, vertices: 0, edges: 0, faces: 0, triangles: 0 };
		const visit = ( object, inSelection ) => {

			if ( ! object.visible ) return;
			const picked = inSelection || selection.has( object );
			totals.objects ++;
			if ( selection.has( object ) ) selected.objects ++;
			if ( ( object.isMesh || object.isPoints || object.isLine ) && object.geometry?.attributes?.position ) {

				const counts = topology( object.geometry, object );
				for ( const key of keys ) {

					totals[ key ] += counts[ key ];
					if ( picked ) selected[ key ] += counts[ key ];

				}

			}
			for ( const child of object.children ) visit( child, picked );

		};
		for ( const child of editor.scene.children ) visit( child, false );
		return { totals, selected, hasSelection: selected.objects > 0 };

	}

	function editCounts( model ) {

		const points = model.data.points.length;
		const chosen = new Set( model.indices );
		const faces = model.data.faces || [];
		const edges = loopEdges( faces, points );
		let selectedEdges = 0;
		for ( const [ a, b ] of edges.values() ) if ( chosen.has( a ) && chosen.has( b ) ) selectedEdges ++;
		const selectedFaces = faces.filter( face => face.every( index => chosen.has( index ) ) );
		const triangles = loops => loops.reduce( ( sum, face ) => sum + Math.max( 0, face.length - 2 ), 0 );
		return {
			totals: { vertices: points, edges: edges.size, faces: faces.length, triangles: triangles( faces ) },
			selected: { vertices: chosen.size, edges: selectedEdges, faces: selectedFaces.length, triangles: triangles( selectedFaces ) }
		};

	}

	let pending = false;
	function update() {

		if ( pending ) return;
		pending = true;
		requestAnimationFrame( () => {

			pending = false;
			refresh();

		} );

	}

	function refresh() {

		const scene = sceneCounts();
		show( objectsRow, scene.hasSelection ? scene.selected.objects : null, scene.totals.objects,
			text( 'viewport/info/object', 'object' ), text( 'viewport/info/objects', 'objects' ) );

		const model = editor.modeling;
		const editing = Boolean( model?.editMode && model.object && model.data?.points );
		const counts = editing ? editCounts( model ) : scene;
		const partial = editing || scene.hasSelection;
		const part = key => partial ? counts.selected[ key ] : null;
		show( verticesRow, part( 'vertices' ), counts.totals.vertices,
			text( 'viewport/info/vertex', 'vertex' ), text( 'viewport/info/vertices', 'vertices' ) );
		show( edgesRow, part( 'edges' ), counts.totals.edges, 'edge', 'edges' );
		show( facesRow, part( 'faces' ), counts.totals.faces, 'face', 'faces' );
		show( trianglesRow, part( 'triangles' ), counts.totals.triangles,
			text( 'viewport/info/triangle', 'triangle' ), text( 'viewport/info/triangles', 'triangles' ) );

	}

	signals.objectAdded.add( update );
	signals.objectRemoved.add( update );
	signals.objectChanged.add( update );
	signals.objectSelected.add( update );
	signals.geometryChanged.add( update );
	signals.sceneGraphChanged.add( update );
	signals.modelingSelectionChanged.add( update );
	signals.editorCleared.add( update );

	// Entering or leaving edit mode has no signal of its own; watch for it.
	let editKey = '';
	signals.sceneRendered.add( frametime => {

		frametimeRow.value.setValue( Number( frametime ).toFixed( 2 ) );
		const layout = editor.viewLayout, frame = layout?.navigation ?? layout?.frames[ 0 ];
		if ( frame ) {

			const { source, camera, director } = frame;
			viewRow.value.setValue( ! source || source.isCamera ? 'camera' : isProjector( source ) ? 'projector' : 'light' );
			viewRow.label.setValue( ( source || camera ).name || ( director ? 'Director' : 'Unnamed' ) );

		}
		const model = editor.modeling;
		const key = model?.editMode ? model.object?.uuid + ':' + model.selectionMode : '';
		if ( key !== editKey ) {

			editKey = key;
			update();

		}

	} );

	signals.pathTracerUpdated.add( function ( samples ) {

		if ( typeof samples === 'string' ) {

			samplesRow.value.setValue( '' );
			samplesRow.label.setValue( samples );
			return;

		}
		samples = Math.floor( samples );
		samplesRow.value.setValue( samples );
		samplesRow.label.setValue( pluralRules.select( samples ) === 'one' ? text( 'viewport/info/sample', 'sample' ) : text( 'viewport/info/samples', 'samples' ) );

	} );

	signals.viewportShadingChanged.add( function () {

		const realistic = editor.viewportShading === 'realistic';
		samplesRow.value.setHidden( ! realistic );
		samplesRow.label.setHidden( ! realistic );
		container.setBottom( realistic ? '62px' : '50px' );

	} );

	update();
	return container;

}

export { ViewportInfo };
