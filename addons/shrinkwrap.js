// Shrinkwrap — a threeditor add-on that wraps or drapes one mesh onto another.
//
// It is built only on the public add-on API (docs/addons.md) and imports
// nothing, so it runs in the editor, in Play mode, in published ZIPs and
// single-file pages, and in any app that loads the project with the engine.
//
// Editor: the Shrinkwrap tab in the viewport sidebar (N) is its panel. Select the mesh to wrap, choose
// a target, and Wrap (an undoable bake) or Link (the runtime keeps wrapping it
// while either object moves). Agents get threeditor_addon_example_shrinkwrap_wrap.

const MODES = [ 'nearest', 'project', 'drape' ];

// Wrap source onto target. Returns world-space positions for source's
// vertices, or null when target has no triangles. rest: local positions to
// start from (defaults to the source geometry's current positions).
// smooth relaxes the wrapped mesh that many times, keeping it on the surface,
// so vertices that collapsed onto the same edge spread out like fabric.
export function shrinkwrap( THREE, source, target, { mode = 'nearest', offset = 0, strength = 1, smooth = 0, rest } = {} ) {

	source.updateWorldMatrix( true, false );
	target.updateWorldMatrix( true, false );
	const triangles = worldTriangles( THREE, target );
	if ( ! triangles.length ) return null;

	const position = source.geometry.getAttribute( 'position' );
	const normal = source.geometry.getAttribute( 'normal' );
	const base = rest ?? position.array;
	if ( mode === 'drape' ) return drape( THREE, source, base, triangles, { offset, strength, smooth } );
	const normalMatrix = new THREE.Matrix3().getNormalMatrix( source.matrixWorld );
	const out = new Float32Array( position.count * 3 );
	const point = new THREE.Vector3(), direction = new THREE.Vector3(), hit = new THREE.Vector3(), closest = new THREE.Vector3();
	const ray = new THREE.Ray();
	const cache = new Map(); // shared positions (unindexed seams) wrap once
	const starts = [], wrapped = [], group = new Int32Array( position.count );

	for ( let i = 0; i < position.count; i ++ ) {

		point.fromArray( base, i * 3 ).applyMatrix4( source.matrixWorld );
		const key = `${ point.x.toFixed( 5 ) },${ point.y.toFixed( 5 ) },${ point.z.toFixed( 5 ) }`;
		let at = cache.get( key );
		if ( at === undefined ) {

			let best = null;
			if ( mode === 'project' && normal ) {

				direction.fromBufferAttribute( normal, i ).applyMatrix3( normalMatrix ).normalize();
				best = castBoth( ray, point, direction, triangles, hit );

			}
			if ( ! best ) best = nearest( point, triangles, closest );
			at = wrapped.length;
			cache.set( key, at );
			starts.push( point.clone() );
			wrapped.push( best.point.clone().addScaledVector( best.triangle.normal, offset ) );

		}
		group[ i ] = at;

	}

	if ( smooth > 0 ) relax( source.geometry, group, wrapped, triangles, offset, smooth, closest );

	for ( let i = 0; i < position.count; i ++ ) {

		point.copy( starts[ group[ i ] ] ).lerp( wrapped[ group[ i ] ], strength ).toArray( out, i * 3 );

	}
	return out;

}

// Drape: let each point fall straight down (world -Y) onto the target, or onto
// the floor under the target past its edges, then relax the sheet under
// tension while it stays on or above the target, like fabric thrown over it.
function drape( THREE, source, base, triangles, { offset, strength, smooth } ) {

	const position = source.geometry.getAttribute( 'position' );
	let top = - Infinity, floor = Infinity;
	for ( const t of triangles ) for ( const v of [ t.a, t.b, t.c ] ) {

		top = Math.max( top, v.y );
		floor = Math.min( floor, v.y );

	}
	const ray = new THREE.Ray( new THREE.Vector3(), new THREE.Vector3( 0, - 1, 0 ) );
	const hit = new THREE.Vector3();
	// Only upward-facing triangles can hold the cloth up; skip the rest per ray.
	const support = triangles.filter( t => t.normal.y > 1e-4 );
	const height = ( x, z ) => {

		ray.origin.set( x, top + 1, z );
		let best = floor + offset;
		for ( const t of support ) {

			if ( ray.intersectTriangle( t.a, t.b, t.c, false, hit ) ) best = Math.max( best, hit.y + offset * t.normal.y );

		}
		return best;

	};

	const cache = new Map(), starts = [], points = [], group = new Int32Array( position.count );
	const point = new THREE.Vector3();
	for ( let i = 0; i < position.count; i ++ ) {

		point.fromArray( base, i * 3 ).applyMatrix4( source.matrixWorld );
		const key = `${ point.x.toFixed( 5 ) },${ point.y.toFixed( 5 ) },${ point.z.toFixed( 5 ) }`;
		let at = cache.get( key );
		if ( at === undefined ) {

			at = points.length;
			cache.set( key, at );
			starts.push( point.clone() );
			points.push( new THREE.Vector3( point.x, height( point.x, point.z ), point.z ) );

		}
		group[ i ] = at;

	}

	if ( smooth > 0 ) {

		const neighbours = adjacency( source.geometry, group, points.length );
		const next = points.map( p => p.clone() );
		for ( let step = 0; step < smooth; step ++ ) {

			points.forEach( ( p, i ) => {

				const around = neighbours[ i ];
				if ( ! around.size ) return next[ i ].copy( p );
				next[ i ].set( 0, 0, 0 );
				for ( const j of around ) next[ i ].add( points[ j ] );
				next[ i ].divideScalar( around.size ).lerp( p, 0.5 );
				// Tension can pull the cloth sideways and down, never through the target.
				next[ i ].y = Math.max( next[ i ].y, height( next[ i ].x, next[ i ].z ) );

			} );
			points.forEach( ( p, i ) => p.copy( next[ i ] ) );

		}

	}

	const out = new Float32Array( position.count * 3 );
	for ( let i = 0; i < position.count; i ++ ) point.copy( starts[ group[ i ] ] ).lerp( points[ group[ i ] ], strength ).toArray( out, i * 3 );
	return out;

}

function adjacency( geometry, group, size ) {

	const neighbours = Array.from( { length: size }, () => new Set() );
	const index = geometry.index;
	const count = index ? index.count : geometry.getAttribute( 'position' ).count;
	const at = n => group[ index ? index.getX( n ) : n ];
	for ( let n = 0; n + 2 < count; n += 3 ) {

		const a = at( n ), b = at( n + 1 ), c = at( n + 2 );
		neighbours[ a ].add( b ).add( c );
		neighbours[ b ].add( a ).add( c );
		neighbours[ c ].add( a ).add( b );

	}
	return neighbours;

}

// Laplacian relaxation on the surface: move each point halfway to the average
// of its mesh neighbours, then back onto the target (plus offset).
function relax( geometry, group, points, triangles, offset, iterations, closest ) {

	const neighbours = adjacency( geometry, group, points.length );
	const next = points.map( point => point.clone() );
	for ( let step = 0; step < iterations; step ++ ) {

		points.forEach( ( point, i ) => {

			const around = neighbours[ i ];
			if ( ! around.size ) return next[ i ].copy( point );
			next[ i ].set( 0, 0, 0 );
			for ( const j of around ) next[ i ].add( points[ j ] );
			next[ i ].divideScalar( around.size ).lerp( point, 0.5 );
			const best = nearest( next[ i ], triangles, closest );
			next[ i ].copy( best.point ).addScaledVector( best.triangle.normal, offset );

		} );
		points.forEach( ( point, i ) => point.copy( next[ i ] ) );

	}

}

// A new geometry for source, wrapped. Normals are recomputed.
export function wrappedGeometry( THREE, source, target, settings ) {

	const world = shrinkwrap( THREE, source, target, settings );
	if ( ! world ) throw new Error( 'The target has no triangles' );
	const geometry = source.geometry.clone();
	writeLocal( THREE, source, geometry, world );
	return geometry;

}

function writeLocal( THREE, source, geometry, world ) {

	const inverse = source.matrixWorld.clone().invert();
	const position = geometry.getAttribute( 'position' );
	const v = new THREE.Vector3();
	for ( let i = 0; i < position.count; i ++ ) {

		v.fromArray( world, i * 3 ).applyMatrix4( inverse );
		position.setXYZ( i, v.x, v.y, v.z );

	}
	position.needsUpdate = true;
	geometry.computeVertexNormals();
	geometry.computeBoundingBox();
	geometry.computeBoundingSphere();

}

function worldTriangles( THREE, mesh ) {

	const geometry = mesh.geometry;
	const position = geometry?.getAttribute( 'position' );
	if ( ! position ) return [];
	const index = geometry.index;
	const count = index ? index.count : position.count;
	const vertex = n => new THREE.Vector3().fromBufferAttribute( position, index ? index.getX( n ) : n ).applyMatrix4( mesh.matrixWorld );
	const triangles = [];
	for ( let n = 0; n + 2 < count; n += 3 ) {

		const triangle = new THREE.Triangle( vertex( n ), vertex( n + 1 ), vertex( n + 2 ) );
		if ( triangle.getArea() < 1e-12 ) continue;
		triangle.normal = triangle.getNormal( new THREE.Vector3() );
		triangles.push( triangle );

	}
	return triangles;

}

function nearest( point, triangles, closest ) {

	let best = null, distance = Infinity;
	for ( const triangle of triangles ) {

		triangle.closestPointToPoint( point, closest );
		const d = closest.distanceToSquared( point );
		if ( d < distance ) {

			distance = d;
			best = { point: closest.clone(), triangle };

		}

	}
	return best;

}

function castBoth( ray, origin, direction, triangles, hit ) {

	let best = null, distance = Infinity;
	for ( const sign of [ 1, - 1 ] ) {

		ray.origin.copy( origin );
		ray.direction.copy( direction ).multiplyScalar( sign );
		for ( const triangle of triangles ) {

			if ( ! ray.intersectTriangle( triangle.a, triangle.b, triangle.c, false, hit ) ) continue;
			const d = hit.distanceToSquared( origin );
			if ( d < distance ) {

				distance = d;
				best = { point: hit.clone(), triangle };

			}

		}

	}
	return best;

}

const isMesh = object => object?.isMesh && ! object.isSkinnedMesh && object.geometry?.getAttribute( 'position' );

export default {

	id: 'example.shrinkwrap',
	name: 'Shrinkwrap',
	version: '1.2.0',
	description: 'Wraps a mesh onto another mesh, or drapes a sheet over it like cloth, once or live at runtime.',

	options: {
		mode: { type: 'string', choices: MODES, default: 'nearest', label: 'Mode' },
		offset: { type: 'number', default: 0.01, step: 0.005, label: 'Offset' },
		strength: { type: 'number', default: 1, min: 0, max: 1, step: 0.05, label: 'Strength' },
		smooth: { type: 'number', default: 0, min: 0, max: 50, step: 1, label: 'Smooth (iterations)' }
	},

	editor( { editor, THREE, commands, execute, selection, notify, addPanel, addCommand, addTool, on, options: defaults } ) {

		const settings = { ...defaults };
		const meshes = () => {

			const list = [];
			editor.scene.traverse( object => { if ( isMesh( object ) ) list.push( object ); } );
			return list;

		};
		const byUuid = uuid => editor.scene.getObjectByProperty( 'uuid', uuid );

		function wrap( source, target, values = settings ) {

			if ( ! isMesh( source ) || ! isMesh( target ) ) throw new Error( 'Choose two meshes' );
			if ( source === target ) throw new Error( 'Choose a different target' );
			const triangles = ( target.geometry.index?.count ?? target.geometry.getAttribute( 'position' ).count ) / 3;
			if ( source.geometry.getAttribute( 'position' ).count * triangles > 4e7 ) throw new Error( 'These meshes are too dense to wrap here' );
			execute( new commands.SetGeometryCommand( editor, source, wrappedGeometry( THREE, source, target, values ) ), 'Shrinkwrap' );
			return { source: source.uuid, target: target.uuid, vertices: source.geometry.getAttribute( 'position' ).count };

		}

		function link( source, target, values = settings ) {

			if ( ! isMesh( source ) || ! isMesh( target ) ) throw new Error( 'Choose two meshes' );
			const userData = { ...source.userData, shrinkwrap: { target: target.uuid, mode: values.mode, offset: values.offset, strength: values.strength, smooth: values.smooth } };
			execute( new commands.SetValueCommand( editor, source, 'userData', userData ), 'Link shrinkwrap' );

		}

		function unlink( source ) {

			const { shrinkwrap: _, ...userData } = source.userData;
			execute( new commands.SetValueCommand( editor, source, 'userData', userData ), 'Unlink shrinkwrap' );

		}

		// Selected meshes wrap onto the last selected one.
		addCommand( {
			id: 'wrap', label: 'Shrinkwrap Selected onto Active',
			run: () => {

				const selected = selection().filter( isMesh );
				if ( selected.length < 2 ) return notify( 'Select the meshes to wrap, then the target last' );
				const target = selected.at( - 1 );
				for ( const source of selected.slice( 0, - 1 ) ) wrap( source, target );
				notify( `Wrapped ${ selected.length - 1 } onto ${ target.name || 'target' }` );

			}
		} );

		addPanel( {
			title: 'Shrinkwrap',
			render( element ) {

				element.classList.add( 'shrinkwrap-panel' );
				element.innerHTML = `
					<p class="sw-source"></p>
					<label style="display:grid;gap:2px;margin-bottom:6px">Target <select class="sw-target"></select></label>
					<label style="display:grid;gap:2px;margin-bottom:6px">Mode <select class="sw-mode">${ MODES.map( m => `<option>${ m }</option>` ).join( '' ) }</select></label>
					<label style="display:grid;gap:2px;margin-bottom:6px">Offset <input class="sw-offset" type="number" step="0.005"></label>
					<label style="display:grid;gap:2px;margin-bottom:6px">Strength <input class="sw-strength" type="range" min="0" max="1" step="0.05"></label>
					<label style="display:grid;gap:2px;margin-bottom:10px" title="Relax the wrapped mesh on the surface so it spreads like fabric">Smooth <input class="sw-smooth" type="number" min="0" max="50" step="1"></label>
					<div style="display:flex;gap:6px;flex-wrap:wrap">
						<button type="button" class="Button sw-wrap">Wrap</button>
						<button type="button" class="Button sw-link" title="Keep wrapping in Play mode and published pages">Link</button>
						<button type="button" class="Button sw-unlink">Unlink</button>
					</div>
					<p class="sw-status" role="status" style="margin-top:8px"></p>`;
				const $ = selector => element.querySelector( selector );
				const status = text => { $( '.sw-status' ).textContent = text; };
				$( '.sw-mode' ).value = settings.mode;
				$( '.sw-offset' ).value = settings.offset;
				$( '.sw-strength' ).value = settings.strength;
				$( '.sw-smooth' ).value = settings.smooth;
				$( '.sw-mode' ).onchange = event => { settings.mode = event.target.value; };
				$( '.sw-offset' ).onchange = event => { settings.offset = Number( event.target.value ) || 0; };
				$( '.sw-strength' ).oninput = event => { settings.strength = Number( event.target.value ); };
				$( '.sw-smooth' ).onchange = event => { settings.smooth = Math.max( 0, Math.min( 50, Math.round( Number( event.target.value ) || 0 ) ) ); };

				const source = () => selection().find( isMesh );
				function refresh() {

					const current = source();
					const linked = current?.userData.shrinkwrap;
					$( '.sw-source' ).textContent = current ? `Wrap: ${ current.name || 'Mesh' }${ linked ? ' (linked)' : '' }` : 'Select the mesh to wrap.';
					const select = $( '.sw-target' );
					const previous = linked?.target ?? select.value;
					select.replaceChildren( ...meshes().filter( mesh => mesh !== current ).map( mesh => new Option( mesh.name || mesh.uuid.slice( 0, 8 ), mesh.uuid ) ) );
					if ( [ ...select.options ].some( option => option.value === previous ) ) select.value = previous;
					for ( const button of element.querySelectorAll( 'button' ) ) button.disabled = ! current;
					$( '.sw-unlink' ).disabled = ! linked;

				}
				const run = action => () => {

					try {

						const current = source();
						const target = byUuid( $( '.sw-target' ).value );
						if ( action === 'unlink' ) unlink( current );
						else if ( action === 'link' ) link( current, target );
						else wrap( current, target );
						status( { wrap: 'Wrapped.', link: 'Linked: it wraps live in Play mode.', unlink: 'Unlinked.' }[ action ] );

					} catch ( error ) {

						status( error.message );

					}
					refresh();

				};
				$( '.sw-wrap' ).onclick = run( 'wrap' );
				$( '.sw-link' ).onclick = run( 'link' );
				$( '.sw-unlink' ).onclick = run( 'unlink' );
				const listeners = [ 'objectSelected', 'sceneGraphChanged' ].map( name => on( name, refresh ) );
				refresh();
				return () => listeners.forEach( remove => remove() );

			}
		} );

		addTool( {
			name: 'wrap',
			description: 'Wrap a mesh onto another mesh (undoable), or link it so the runtime keeps it wrapped.',
			inputSchema: {
				type: 'object',
				properties: {
					source: { type: 'string', description: 'UUID of the mesh to wrap' },
					target: { type: 'string', description: 'UUID of the mesh to wrap onto' },
					mode: { type: 'string', enum: MODES },
					offset: { type: 'number' },
					strength: { type: 'number', minimum: 0, maximum: 1 },
					smooth: { type: 'integer', minimum: 0, maximum: 50, description: 'Relaxation iterations; spreads the wrapped mesh evenly like fabric' },
					link: { type: 'boolean', description: 'Link instead of baking' }
				},
				required: [ 'source', 'target' ]
			},
			run: ( { source, target, link: live, ...values } ) => {

				const from = byUuid( source ), onto = byUuid( target );
				const merged = { ...settings, ...values };
				if ( live ) {

					link( from, onto, merged );
					return { linked: source, target };

				}
				return wrap( from, onto, merged );

			}
		} );

	},

	// Keep linked meshes wrapped while the scene plays.
	runtime( { THREE, scene } ) {

		const links = [];
		scene.traverse( object => {

			const settings = object.userData.shrinkwrap;
			const target = settings && scene.getObjectByProperty( 'uuid', settings.target );
			if ( ! isMesh( object ) || ! isMesh( target ) ) return;
			object.geometry = object.geometry.clone(); // don't touch a geometry other meshes share
			const position = object.geometry.getAttribute( 'position' );
			links.push( { object, target, settings, rest: position.array.slice(), key: '' } );

		} );
		if ( ! links.length ) return;

		const signature = ( a, b ) => a.matrixWorld.elements.join() + b.matrixWorld.elements.join();
		const update = () => {

			for ( const link of links ) {

				link.object.updateWorldMatrix( true, false );
				link.target.updateWorldMatrix( true, false );
				const key = signature( link.object, link.target );
				if ( key === link.key ) continue;
				link.key = key;
				const world = shrinkwrap( THREE, link.object, link.target, { ...link.settings, rest: link.rest } );
				if ( world ) writeLocal( THREE, link.object, link.object.geometry, world );

			}

		};

		return {
			start: update,
			update,
			seek: update,
			stop() {

				for ( const link of links ) {

					link.object.geometry.getAttribute( 'position' ).array.set( link.rest );
					link.object.geometry.getAttribute( 'position' ).needsUpdate = true;
					link.object.geometry.computeVertexNormals();
					link.key = '';

				}

			}
		};

	}

};
