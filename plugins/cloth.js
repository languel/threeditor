// Cloth — a threeditor plugin that simulates any mesh or pencil stroke as cloth
// with NeDO, the Neural Deformable Optimizer, running on WebGPU.
//
// The solver is three-drape (https://github.com/serdarozturk/three-drape,
// Apache-2.0), bundled in vendor/three-drape/ with its pretrained weights. It
// loads the first time something is simulated, so the plugin costs nothing
// until then.
//
// Editor: Plugins → Cloth… opens a panel. Select meshes and mark them Cloth or
// Collider, then Simulate to watch them in the viewport, and Bake to keep the
// current shape as an undoable edit. Marked objects also simulate in Play mode
// and in published pages. Agents get threeditor_plugin_example_cloth_*.

const PRESETS = {
	silk: { density: 0.08, stretchStiffness: 6, areaStiffness: 12, bendStiffness: 2e-4, friction: 0.3 },
	cotton: { density: 0.2, stretchStiffness: 10, areaStiffness: 20, bendStiffness: 1e-3, friction: 0.6 },
	denim: { density: 0.4, stretchStiffness: 30, areaStiffness: 60, bendStiffness: 1e-2, friction: 0.8 },
	rubber: { density: 0.6, stretchStiffness: 4, areaStiffness: 8, bendStiffness: 5e-2, friction: 0.9 }
};
const PINS = [ 'none', 'top', 'bottom', 'left', 'right', 'ends' ];
const HOSTED = 'https://languel.github.io/threeditor/plugins/cloth.js';

// Panel buttons are glyphs in the editor's icon style (24×24 strokes in
// currentColor); the name shows as a tooltip and is the accessible label.
const glyph = paths => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ paths }</svg>`;
const GLYPHS = {
	cloth: glyph( '<path d="M4 4h16c-1 5-1 10 1 16-3-1-5 1-9 0s-6 1-8 0c2-6 2-11 0-16Z"/><path d="M9 4c0 5-1 10 0 15m6-15c0 5 1 10 0 15" opacity=".6"/>' ),
	collider: glyph( '<path d="m3 8 9-4 9 4v9l-9 4-9-4Z"/><path d="m3 8 9 4 9-4m-9 4v9"/>' ),
	unmark: glyph( '<path d="M6 6l12 12M18 6L6 18"/>' ),
	simulate: glyph( '<path d="M7 5l12 7-12 7z"/>' ),
	reset: glyph( '<path d="M4 12a8 8 0 102.4-5.7"/><path d="M4 4v4h4"/>' ),
	bake: glyph( '<path d="M5 12.5l4.5 4.5L19 7.5"/>' ),
	stop: glyph( '<rect x="6" y="6" width="12" height="12" rx="1"/>' )
};
const iconButton = ( name, className, tip ) => `<button type="button" class="Button ${ className }" title="${ tip }" aria-label="${ tip }" style="display:inline-flex;align-items:center;justify-content:center;padding:4px 7px">${ GLYPHS[ name ] }</button>`;

// Where the plugin itself lives: its own URL when loaded from one, the URL the
// host reports, or the hosted copy for plugins pasted in as source.
function pluginBase( plugin ) {

	const own = import.meta.url;
	if ( /^https?:|^file:/.test( own ) ) return own;
	const page = typeof document !== 'undefined' ? document.baseURI : globalThis.location?.href;
	if ( plugin?.url ) {

		try { return new URL( plugin.url, page ).href; } catch { /* fall through to the hosted copy */ }

	}
	return HOSTED;

}

let library = null;
function loadLibrary( plugin ) {

	library ??= ( async () => {

		const base = pluginBase( plugin );
		const module = await import( /* @vite-ignore */ new URL( 'vendor/three-drape/drape.module.js', base ).href );
		const response = await fetch( new URL( 'vendor/three-drape/nedo-48.bin', base ) );
		if ( ! response.ok ) throw new Error( `Could not load the cloth network (${ response.status })` );
		return { Drape: module.Drape, weights: module.parseWeights( await response.arrayBuffer() ) };

	} )();
	library.catch( () => { library = null; } );
	return library;

}

export function isMesh( object ) {

	return !! object?.isMesh && !! object.geometry?.getAttribute?.( 'position' ) && ! object.isInstancedMesh;

}

// Which vertices to pin, as a test on world positions. The edges are measured
// along the object's own longest horizontal axis for left and right, and along
// the stroke's path for ends.
export function pinTest( THREE, mesh, pin = 'none', amount = 0.05 ) {

	if ( pin === 'none' ) return undefined;
	mesh.updateWorldMatrix( true, false );
	const box = new THREE.Box3().setFromObject( mesh, true );
	const size = box.getSize( new THREE.Vector3() );
	const band = axis => Math.max( size[ axis ] * amount, 1e-4 );
	if ( pin === 'top' ) return p => p.y >= box.max.y - band( 'y' );
	if ( pin === 'bottom' ) return p => p.y <= box.min.y + band( 'y' );
	const axis = size.x >= size.z ? 'x' : 'z';
	if ( pin === 'left' ) return p => p[ axis ] <= box.min[ axis ] + band( axis );
	if ( pin === 'right' ) return p => p[ axis ] >= box.max[ axis ] - band( axis );
	if ( pin === 'ends' ) {

		// The first and last few vertices of the position list: a pencil stroke
		// is built along its path, so these are where it starts and ends.
		const count = mesh.geometry.getAttribute( 'position' ).count;
		const ends = Math.max( 2, Math.round( count * amount ) );
		return ( _, index ) => index < ends || index >= count - ends;

	}
	return undefined;

}

export function clothSettings( userData ) {

	const cloth = userData?.cloth;
	if ( ! cloth || typeof cloth !== 'object' ) return null;
	return {
		preset: PRESETS[ cloth.preset ] ? cloth.preset : 'cotton',
		pin: PINS.includes( cloth.pin ) ? cloth.pin : 'none',
		pinAmount: Number.isFinite( cloth.pinAmount ) ? cloth.pinAmount : 0.05
	};

}

// One NeDO world: the marked cloths and colliders of a scene. Geometries of
// the cloth meshes are replaced by private copies so the simulation never
// writes into a geometry that other meshes or the undo history share.
export class ClothWorld {

	// library and backend are for tests: { Drape, weights } already loaded, and
	// 'cpu' to run three-drape's reference solver without a GPU.
	constructor( THREE, scene, { plugin, wind = 0, floor = true, gravity = 9.81, onError = console.error, library, backend = 'webgpu' } = {} ) {

		this.THREE = THREE;
		this.library = library;
		this.backend = backend;
		this.scene = scene;
		this.plugin = plugin;
		this.wind = wind;
		this.floor = floor;
		this.gravity = gravity;
		this.onError = onError;
		this.cloths = [];
		this.drape = null;
		this.running = false;
		this.time = 0;

	}

	static marked( scene ) {

		const cloths = [], colliders = [];
		scene.traverseVisible( object => {

			if ( ! isMesh( object ) ) return;
			if ( clothSettings( object.userData ) ) cloths.push( object );
			else if ( object.userData.clothCollider ) colliders.push( object );

		} );
		return { cloths, colliders };

	}

	async start( { cloths, colliders } = ClothWorld.marked( this.scene ) ) {

		this.stop();
		if ( ! cloths.length ) return 0;
		const { Drape, weights } = this.library ?? await loadLibrary( this.plugin );
		const drape = await Drape.create( { weights, backend: this.backend, params: { gravity: [ 0, - this.gravity, 0 ], wind: [ this.wind, 0, 0 ] } } );
		const THREE = this.THREE;
		if ( this.floor ) {

			// The floor sits under the lowest collider, or under the cloth when
			// nothing else is marked, so draped cloth has somewhere to land.
			const box = new THREE.Box3();
			for ( const object of colliders.length ? colliders : cloths ) box.expandByObject( object, true );
			drape.addPlane( new THREE.Vector3( 0, 1, 0 ), Math.min( 0, box.min.y ) );

		}
		for ( const mesh of colliders ) {

			mesh.updateWorldMatrix( true, false );
			drape.addMesh( mesh, { margin: mesh.userData.clothCollider?.margin ?? 0.01 } );

		}
		for ( const mesh of cloths ) {

			const settings = clothSettings( mesh.userData );
			const original = mesh.geometry;
			const geometry = original.clone();
			mesh.geometry = geometry;
			mesh.updateWorldMatrix( true, false );
			try {

				const cloth = await drape.addCloth( mesh, { pin: pinTest( THREE, mesh, settings.pin, settings.pinAmount ), material: { ...PRESETS[ settings.preset ] } } );
				this.cloths.push( { mesh, original, geometry, cloth } );

			} catch ( error ) {

				mesh.geometry = original;
				geometry.dispose();
				this.onError( `Cloth ${ mesh.name || mesh.uuid }: ${ error.message }` );

			}

		}
		this.drape = drape;
		this.running = true;
		return this.cloths.length;

	}

	step( seconds = 1 / 60 ) {

		if ( ! this.running ) return;
		this.time += seconds;
		return this.drape.step( Math.min( seconds, 1 / 20 ) );

	}

	// The simulated shapes, as geometries to keep.
	baked() {

		return this.cloths.map( ( { mesh, original, geometry } ) => {

			const copy = original.clone();
			copy.setAttribute( 'position', geometry.getAttribute( 'position' ).clone() );
			copy.computeVertexNormals();
			copy.computeBoundingBox();
			copy.computeBoundingSphere();
			return { mesh, geometry: copy };

		} );

	}

	reset() {

		for ( const { cloth } of this.cloths ) cloth.reset();

	}

	// Put every mesh's own geometry back.
	stop() {

		this.running = false;
		for ( const { mesh, original, geometry } of this.cloths.splice( 0 ) ) {

			if ( mesh.geometry === geometry ) mesh.geometry = original;
			geometry.dispose();

		}
		this.drape?.dispose();
		this.drape = null;
		this.time = 0;

	}

}

export default {

	id: 'example.cloth',
	name: 'Cloth',
	version: '1.0.0',
	description: 'Simulates any mesh or pencil stroke as cloth with NeDO, a neural cloth solver, on WebGPU.',

	options: {
		preset: { type: 'string', choices: Object.keys( PRESETS ), default: 'cotton', label: 'Material' },
		pin: { type: 'string', choices: PINS, default: 'top', label: 'Pin' },
		wind: { type: 'number', default: 0, step: 0.5, label: 'Wind (m/s)' },
		floor: { type: 'boolean', default: true, label: 'Floor' }
	},

	editor( { editor, THREE, commands, execute, selection, notify, addPanel, addCommand, addTool, on, onCleanup, plugin, options: defaults } ) {

		const settings = { ...defaults };
		const world = new ClothWorld( THREE, editor.scene, { plugin, wind: settings.wind, floor: settings.floor, onError: notify } );
		let frame = 0, last = 0, pending = false;
		let refreshPanel = () => {};

		const redraw = () => editor.signals.selectionAppearanceChanged.dispatch();
		const setUserData = ( object, change, label ) => {

			const userData = { ...object.userData };
			change( userData );
			execute( new commands.SetValueCommand( editor, object, 'userData', userData ), label );

		};

		function mark( objects, role ) {

			const meshes = objects.filter( isMesh );
			if ( ! meshes.length ) throw new Error( 'Select one or more meshes or pencil strokes' );
			for ( const mesh of meshes ) setUserData( mesh, userData => {

				delete userData.cloth;
				delete userData.clothCollider;
				if ( role === 'cloth' ) userData.cloth = { preset: settings.preset, pin: settings.pin, pinAmount: 0.05 };
				if ( role === 'collider' ) userData.clothCollider = { margin: 0.01 };

			}, role === 'none' ? 'Unmark cloth' : `Mark as ${ role }` );
			refreshPanel();
			return meshes.map( mesh => mesh.uuid );

		}

		function loop( now ) {

			frame = requestAnimationFrame( loop );
			const seconds = last ? Math.min( ( now - last ) / 1000, 1 / 20 ) : 1 / 60;
			last = now;
			if ( pending ) return;
			pending = true;
			Promise.resolve( world.step( seconds ) ).then( redraw, error => { stop(); notify( `Cloth stopped: ${ error.message }` ); } ).finally( () => { pending = false; } );

		}

		async function simulate() {

			if ( world.running ) return world.cloths.length;
			if ( ! navigator.gpu ) throw new Error( 'Cloth needs WebGPU. Try a recent Chrome or Edge.' );
			world.wind = settings.wind;
			world.floor = settings.floor;
			const count = await world.start();
			if ( ! count ) throw new Error( 'Mark at least one mesh as cloth first' );
			last = 0;
			frame = requestAnimationFrame( loop );
			refreshPanel();
			return count;

		}

		function stop() {

			cancelAnimationFrame( frame );
			world.stop();
			redraw();
			refreshPanel();

		}

		function bake() {

			if ( ! world.running ) throw new Error( 'Simulate first, then bake the shape you like' );
			const shapes = world.baked();
			stop();
			for ( const { mesh, geometry } of shapes ) execute( new commands.SetGeometryCommand( editor, mesh, geometry ), 'Bake cloth' );
			return shapes.length;

		}

		onCleanup( () => { cancelAnimationFrame( frame ); world.stop(); } );

		addCommand( { id: 'simulate', label: 'Simulate Cloth', run: () => simulate().then( count => notify( `Simulating ${ count } cloth${ count === 1 ? '' : 's' }` ), error => notify( error.message ) ) } );
		addCommand( { id: 'bake', label: 'Bake Cloth', run: () => { try { notify( `Baked ${ bake() }` ); } catch ( error ) { notify( error.message ); } } } );

		addPanel( {
			title: 'Cloth',
			render( element ) {

				const row = 'display:grid;gap:2px;margin-bottom:6px';
				element.innerHTML = `
					<p class="cl-selection"></p>
					<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
						${ iconButton( 'cloth', 'cl-cloth', 'Mark as cloth' ) }
						${ iconButton( 'collider', 'cl-collider', 'Mark as collider (cloth lands on it)' ) }
						${ iconButton( 'unmark', 'cl-none', 'Unmark' ) }
					</div>
					<label style="${ row }">Material <select class="cl-preset">${ Object.keys( PRESETS ).map( name => `<option>${ name }</option>` ).join( '' ) }</select></label>
					<label style="${ row }" title="Vertices to hold in place. Ends pins where a pencil stroke starts and ends.">Pin <select class="cl-pin">${ PINS.map( name => `<option>${ name }</option>` ).join( '' ) }</select></label>
					<label style="${ row }">Wind (m/s) <input class="cl-wind" type="number" step="0.5"></label>
					<label style="display:flex;gap:6px;align-items:center;margin-bottom:10px"><input class="cl-floor" type="checkbox"> Floor</label>
					<div style="display:flex;gap:6px;flex-wrap:wrap">
						${ iconButton( 'simulate', 'cl-run', 'Simulate' ) }
						${ iconButton( 'reset', 'cl-reset', 'Reset to the start' ) }
						${ iconButton( 'bake', 'cl-bake', 'Bake the current shape (undoable)' ) }
						${ iconButton( 'stop', 'cl-stop', 'Stop' ) }
					</div>
					<p class="cl-status" role="status" style="margin-top:8px"></p>`;
				const $ = selector => element.querySelector( selector );
				const status = text => { $( '.cl-status' ).textContent = text; };
				$( '.cl-preset' ).value = settings.preset;
				$( '.cl-pin' ).value = settings.pin;
				$( '.cl-wind' ).value = settings.wind;
				$( '.cl-floor' ).checked = settings.floor;

				// Changing material or pin updates the selected cloths too.
				const restyle = key => event => {

					settings[ key ] = event.target.value;
					for ( const mesh of selection().filter( object => clothSettings( object.userData ) ) ) {

						setUserData( mesh, userData => { userData.cloth = { ...userData.cloth, [ key ]: settings[ key ] }; }, 'Change cloth' );

					}

				};
				$( '.cl-preset' ).onchange = restyle( 'preset' );
				$( '.cl-pin' ).onchange = restyle( 'pin' );
				$( '.cl-wind' ).onchange = event => {

					settings.wind = Number( event.target.value ) || 0;
					if ( world.drape ) world.drape.params.wind = [ settings.wind, 0, 0 ];

				};
				$( '.cl-floor' ).onchange = event => { settings.floor = event.target.checked; };

				refreshPanel = () => {

					const meshes = selection().filter( isMesh );
					const { cloths, colliders } = ClothWorld.marked( editor.scene );
					const roles = meshes.map( mesh => clothSettings( mesh.userData ) ? 'cloth' : mesh.userData.clothCollider ? 'collider' : 'unmarked' );
					$( '.cl-selection' ).textContent = meshes.length
						? `${ meshes.length } selected (${ [ ...new Set( roles ) ].join( ', ' ) }). Scene: ${ cloths.length } cloth, ${ colliders.length } collider.`
						: `Select meshes or pencil strokes. Scene: ${ cloths.length } cloth, ${ colliders.length } collider.`;
					const current = meshes.map( mesh => clothSettings( mesh.userData ) ).find( Boolean );
					if ( current ) {

						$( '.cl-preset' ).value = current.preset;
						$( '.cl-pin' ).value = current.pin;

					}
					for ( const name of [ '.cl-cloth', '.cl-collider', '.cl-none' ] ) $( name ).disabled = ! meshes.length || world.running;
					$( '.cl-run' ).disabled = world.running || ! cloths.length;
					for ( const name of [ '.cl-reset', '.cl-bake', '.cl-stop' ] ) $( name ).disabled = ! world.running;

				};
				const act = ( run, done ) => async () => {

					try { status( done( await run() ) ); } catch ( error ) { status( error.message ); }
					refreshPanel();

				};
				$( '.cl-cloth' ).onclick = act( () => mark( selection(), 'cloth' ), ids => `Marked ${ ids.length } as cloth.` );
				$( '.cl-collider' ).onclick = act( () => mark( selection(), 'collider' ), ids => `Marked ${ ids.length } as collider.` );
				$( '.cl-none' ).onclick = act( () => mark( selection(), 'none' ), ids => `Unmarked ${ ids.length }.` );
				$( '.cl-run' ).onclick = act( () => { status( 'Loading NeDO…' ); return simulate(); }, count => `Simulating ${ count } cloth${ count === 1 ? '' : 's' }.` );
				$( '.cl-reset' ).onclick = act( () => world.reset(), () => 'Back to the start.' );
				$( '.cl-bake' ).onclick = act( bake, count => `Baked ${ count }. Undo to go back.` );
				$( '.cl-stop' ).onclick = act( stop, () => 'Stopped.' );
				const listeners = [ 'objectSelected', 'sceneGraphChanged', 'objectChanged' ].map( name => on( name, () => refreshPanel() ) );
				refreshPanel();
				return () => { listeners.forEach( remove => remove() ); refreshPanel = () => {}; };

			}
		} );

		addTool( {
			name: 'mark',
			description: 'Mark meshes or pencil strokes as cloth, as colliders for cloth, or unmark them (undoable).',
			inputSchema: {
				type: 'object',
				properties: {
					objects: { type: 'array', items: { type: 'string' }, description: 'UUIDs of meshes' },
					role: { type: 'string', enum: [ 'cloth', 'collider', 'none' ] },
					preset: { type: 'string', enum: Object.keys( PRESETS ) },
					pin: { type: 'string', enum: PINS }
				},
				required: [ 'objects', 'role' ]
			},
			run: ( { objects, role, preset, pin } ) => {

				if ( preset ) settings.preset = preset;
				if ( pin ) settings.pin = pin;
				return { marked: mark( objects.map( uuid => editor.scene.getObjectByProperty( 'uuid', uuid ) ), role ), role };

			}
		} );

		addTool( {
			name: 'simulate',
			description: 'Start, reset, stop or bake the cloth simulation in the editor. Bake keeps the current shape as an undoable edit.',
			inputSchema: { type: 'object', properties: { action: { type: 'string', enum: [ 'start', 'reset', 'stop', 'bake', 'status' ] }, wind: { type: 'number' } }, required: [ 'action' ] },
			run: async ( { action, wind } ) => {

				if ( wind !== undefined ) settings.wind = wind;
				if ( action === 'start' ) return { simulating: await simulate() };
				if ( action === 'reset' ) world.reset();
				if ( action === 'stop' ) stop();
				if ( action === 'bake' ) return { baked: bake() };
				return { running: world.running, cloths: world.cloths.length, seconds: Number( world.time.toFixed( 2 ) ), stepMs: Number( ( world.drape?.lastStepMs ?? 0 ).toFixed( 1 ) ) };

			}
		} );

	},

	// Marked cloth simulates while the scene plays.
	async runtime( { THREE, scene, plugin, options } ) {

		if ( ! ClothWorld.marked( scene ).cloths.length ) return;
		if ( typeof navigator === 'undefined' || ! navigator.gpu ) {

			console.warn( 'Cloth needs WebGPU; the cloth stays still.' );
			return;

		}
		const world = new ClothWorld( THREE, scene, { plugin, wind: options.wind, floor: options.floor } );
		let pending = false;
		return {
			start: () => world.start().catch( error => console.error( `Cloth: ${ error.message }` ) ),
			update( engine, time, delta ) {

				if ( pending || ! world.running ) return;
				pending = true;
				Promise.resolve( world.step( delta > 0 ? delta : 1 / 60 ) ).catch( console.error ).finally( () => { pending = false; } );

			},
			stop: () => world.stop(),
			dispose: () => world.stop()
		};

	}

};
