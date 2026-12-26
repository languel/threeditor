import { glyphButton } from './modeling/ModelControls.js?v=physics';
import * as THREE from 'three';
import { withArmatureDeformation } from '../../engine/rigging/ArmatureDeformation.js';

const components = [ 'X', 'Y', 'Z', 'W' ];
const pageSize = 100;

function dataset( object, domain ) {

	const display = object?.geometry ? object : object?.children.find( child => child.userData.nodeComponentOutput );
	const geometry = display?.geometry;
	if ( domain === 'triangles' ) {

		if ( ! display?.isMesh || ! geometry?.attributes.position ) return;
		const index = geometry.getIndex();
		const count = Math.floor( ( index?.count ?? geometry.attributes.position.count ) / 3 );
		return {
			count, columns: [ 'A', 'B', 'C' ],
			read: row => Array.from( { length: 3 }, ( _, corner ) => index?.getX( row * 3 + corner ) ?? row * 3 + corner )
		};

	}
	if ( domain === 'instances' ) {

		if ( ! display?.isInstancedMesh ) return;
		const matrix = new THREE.Matrix4();
		const position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
		const euler = new THREE.Euler();
		return {
			count: display.count,
			columns: [ ...components.slice( 0, 3 ).map( axis => 'Location ' + axis ),
				...components.slice( 0, 3 ).map( axis => 'Rotation ' + axis + ' (°)' ),
				...components.slice( 0, 3 ).map( axis => 'Scale ' + axis ) ],
			read: row => {

				display.getMatrixAt( row, matrix );
				matrix.decompose( position, rotation, scale );
				euler.setFromQuaternion( rotation );
				return [ ...position, ...[ euler.x, euler.y, euler.z ].map( THREE.MathUtils.radToDeg ), ...scale ];

			}
		};

	}
	const position = geometry?.attributes.position;
	if ( ! position ) return;
	const channels = Object.entries( geometry.attributes ).filter( ( [ , attribute ] ) =>
		! attribute.isInstancedBufferAttribute && ! attribute.data?.isInstancedInterleavedBuffer && attribute.getComponent );
	const descriptors = channels.flatMap( ( [ name, attribute ] ) => Array.from( { length: Math.min( 16, attribute.itemSize ) },
		( _, component ) => ( { title: attribute.itemSize === 1 ? name : name + ' ' + ( components[ component ] ?? component + 1 ),
			attribute, component } ) ) );
	return {
		count: position.count,
		columns: descriptors.map( column => column.title ),
		read: row => descriptors.map( ( { attribute, component } ) => row < attribute.count ? attribute.getComponent( row, component ) : null )
	};

}

export function geometrySpreadsheetPage( scene, object, domain, page = 0, evaluated = true ) {

	const read = () => {

		const source = dataset( object, domain );
		const count = source?.count ?? 0;
		const index = Math.max( 0, Math.min( page, Math.ceil( count / pageSize ) - 1 ) );
		const first = index * pageSize;
		const rows = Array.from( { length: Math.min( pageSize, count - first ) },
			( _, offset ) => [ first + offset, ...source.read( first + offset ) ] );
		return { object: object?.uuid ?? null, count, page: index, pageSize, columns: [ 'Index', ...source?.columns ?? [] ], rows };

	};
	return evaluated && object ? withArmatureDeformation( THREE, scene, read ) : read();

}

export function openGeometrySpreadsheet( editor ) {

	const panel = document.createElement( 'div' );
	panel.className = 'node-domain-editor';
	const toolbar = document.createElement( 'div' );
	toolbar.className = 'node-graph-toolbar editor-2d-header';
	const domain = document.createElement( 'select' );
	domain.setAttribute( 'aria-label', 'Geometry domain' );
	for ( const [ value, label ] of [ [ 'vertices', 'Vertices' ], [ 'triangles', 'Triangles' ], [ 'instances', 'Instances' ] ] ) {

		domain.add( new Option( label, value ) );

	}
	const source = document.createElement( 'select' );
	source.setAttribute( 'aria-label', 'Geometry source' );
	source.add( new Option( 'Evaluated', 'evaluated' ) );
	source.add( new Option( 'Authored', 'authored' ) );
	const pin = document.createElement( 'button' );
	const previous = document.createElement( 'button' );
	const next = document.createElement( 'button' );
	glyphButton( pin, 'Pin Object', 'uvPin' );
	glyphButton( previous, 'Previous Page', 'left' );
	glyphButton( next, 'Next Page', 'right' );
	const stats = document.createElement( 'output' );
	stats.className = 'editor-2d-target';
	toolbar.append( pin, domain, source, stats, previous, next );
	const scroll = document.createElement( 'div' );
	scroll.className = 'editor-data-table';
	const table = document.createElement( 'table' );
	const empty = document.createElement( 'p' );
	empty.textContent = 'Select a geometry object or a host with Geometry Nodes output.';
	scroll.append( table, empty );
	panel.append( toolbar, scroll );
	let page = 0, pinned, pending;
	const format = new Intl.NumberFormat( undefined, { maximumSignificantDigits: 7, useGrouping: false } );
	const selected = () => pinned || editor.selected || editor.selector.selection[ 0 ];
	const refresh = () => {

		const object = selected();
		if ( pinned && ! editor.objectByUuid( pinned.uuid ) ) pinned = undefined;
		let data;
		try {

			data = geometrySpreadsheetPage( editor.scene, object, domain.value, page, source.value === 'evaluated' );

		} catch ( error ) {

			empty.textContent = error.message;
			stats.textContent = '';
			empty.hidden = false;
			table.hidden = true;
			return;

		}
		page = data.page;
		const name = object?.name || object?.type || '';
		stats.textContent = name ? name + ' · ' + data.count.toLocaleString() + ' rows' : '';
		pin.disabled = ! object;
		glyphButton( pin, pinned ? 'Unpin Object' : 'Pin Object', 'uvPin' );
		pin.setAttribute( 'aria-pressed', String( !! pinned ) );
		previous.disabled = page === 0;
		next.disabled = ( page + 1 ) * data.pageSize >= data.count;
		table.hidden = ! data.count;
		empty.hidden = !! data.count;
		empty.textContent = object ? 'No ' + domain.options[ domain.selectedIndex ].text.toLowerCase() + ' on this object.' :
			'Select a geometry object or a host with Geometry Nodes output.';
		table.replaceChildren();
		if ( ! data.count ) return;
		const head = table.createTHead().insertRow();
		for ( const label of data.columns ) {

			const cell = document.createElement( 'th' );
			cell.textContent = label;
			head.append( cell );

		}
		const body = table.createTBody();
		for ( const values of data.rows ) {

			const row = body.insertRow();
			for ( const value of values ) row.insertCell().textContent = value === null ? '—' : format.format( value );

		}

	};
	const schedule = () => { pending ??= requestAnimationFrame( () => { pending = undefined; refresh(); } ); };
	pin.onclick = () => { pinned = pinned ? undefined : selected(); refresh(); };
	previous.onclick = () => { page --; refresh(); };
	next.onclick = () => { page ++; refresh(); };
	domain.onchange = source.onchange = () => { page = 0; refresh(); };
	const signals = [ editor.signals.objectSelected, editor.signals.geometryChanged, editor.signals.objectChanged,
		editor.signals.sceneGraphChanged, editor.signals.timelineFrameChanged ];
	for ( const signal of signals ) signal.add( schedule );
	refresh();
	editor.editWorkspace.mount( 'spreadsheet', null, panel, () => {

		for ( const signal of signals ) signal.remove( schedule );
		if ( pending !== undefined ) cancelAnimationFrame( pending );

	} );

}
