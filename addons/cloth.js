// Cloth — a threeditor add-on that simulates any mesh or pencil stroke as cloth
// with NeDO, the Neural Deformable Optimizer, running on WebGPU.
//
// The solver is three-drape (https://github.com/serdarozturk/three-drape,
// Apache-2.0), bundled in vendor/three-drape/ with its pretrained weights. It
// loads the first time something is simulated, so the add-on costs nothing
// until then.
//
// It is also the exemplar for add-on UI (docs/addons.md):
// - Settings live in userData: each mesh's role and cloth settings in
//   userData.cloth or userData.clothCollider, and the scene-wide wind and
//   gravity in the Scene's userData.clothWorld.
// - Properties → Add-ons shows them as standard property rows (FIELDS below).
//   Wind and gravity are read every frame, so they are keyable and drivable on
//   the Timeline; settings read only when the simulation starts are not.
// - The Outliner marks cloth and colliders, right-click menus mark objects and
//   run the simulation, and the tool strip gets a play/stop button.
// - The Cloth tab in the viewport sidebar (N) is the panel for the whole simulation: Simulate, Reset,
//   Bake and Stop. Bake keeps the current shape as an undoable edit.
// Marked objects also simulate in Play mode and published pages. Agents get
// threeditor_addon_example_cloth_*.

const PRESETS = {
	silk: { density: 0.08, stretchStiffness: 6, areaStiffness: 12, bendStiffness: 2e-4, friction: 0.3 },
	cotton: { density: 0.2, stretchStiffness: 10, areaStiffness: 20, bendStiffness: 1e-3, friction: 0.6 },
	denim: { density: 0.4, stretchStiffness: 30, areaStiffness: 60, bendStiffness: 1e-2, friction: 0.8 },
	rubber: { density: 0.6, stretchStiffness: 4, areaStiffness: 8, bendStiffness: 5e-2, friction: 0.9 }
};
const PINS = [ 'none', 'top', 'bottom', 'left', 'right', 'ends' ];

// A cloth's material: a preset, with any of these set on the mesh overriding
// it (userData.cloth.density and so on). NeDO reads them every step, so they
// can change, be keyed and be driven while the cloth moves. The ranges stay
// near the presets; the network was trained on fabric, so far outside them it
// may misbehave (three-drape stops a step that diverges).
export const MATERIAL = [
	{ key: 'density', label: 'Density', min: 0.01, max: 2, step: 0.01, unit: 'kg/m²', title: 'Mass per area: heavier cloth falls faster and swings less in wind' },
	{ key: 'stretchStiffness', label: 'Stretch', min: 0.5, max: 100, step: 0.5, precision: 1, title: 'How much it resists stretching. Low is elastic, like rubber.' },
	{ key: 'areaStiffness', label: 'Area', min: 0.5, max: 200, step: 0.5, precision: 1, title: 'How much it resists growing or shrinking in area' },
	{ key: 'bendStiffness', label: 'Bend', min: 0, max: 0.1, step: 0.0001, precision: 4, title: 'How stiffly it folds. Silk is 0.0002, rubber 0.05.' },
	{ key: 'friction', label: 'Friction', min: 0, max: 1.5, step: 0.01, title: 'Grip against colliders, the floor and itself' }
];

// Scene-wide solver settings in the Scene's userData.clothWorld, all read every
// step except floor. param is the three-drape parameter; to converts.
export const SOLVER = [
	{ group: 'world', key: 'wind', label: 'Wind', default: 0, min: - 20, max: 20, step: 0.1, unit: 'm/s', slider: true },
	{ group: 'world', key: 'windAngle', label: 'Wind Angle', default: 0, min: 0, max: 360, step: 1, precision: 0, unit: '°', slider: true, title: 'Degrees from +X towards +Z' },
	{ group: 'world', key: 'windDrag', param: 'windDrag', label: 'Air Drag', default: 0.1, min: 0, max: 2, step: 0.01, slider: true, title: 'How strongly the wind pushes the cloth' },
	{ group: 'world', key: 'gravity', label: 'Gravity', default: 9.81, min: 0, max: 20, step: 0.01, unit: 'm/s²' },
	{ group: 'world', key: 'damping', param: 'damping', label: 'Damping', default: 0, min: 0, max: 10, step: 0.05, slider: true, title: 'Slows all motion; settles jittery cloth' },
	{ group: 'world', key: 'floor', label: 'Floor', default: true, keyable: false, title: 'A floor under everything. Used when the simulation starts.' },
	{ group: 'contact', key: 'contactRadius', param: 'contactRadius', label: 'Collision Radius', default: 0.002, min: 0.0005, max: 0.05, step: 0.0005, precision: 4, unit: 'm', title: 'How close cloth gets to colliders and the floor. A cloth can set its own.' },
	{ group: 'contact', key: 'contactStiffness', param: 'contactStiffness', label: 'Contact Stiffness', default: 1000, min: 10, max: 10000, step: 10, precision: 0, title: 'How hard colliders push back' },
	{ group: 'contact', key: 'triangleContact', param: 'triangleContact', label: 'Face Contact', default: false, title: 'Collide cloth faces as well as vertices, so sharp collider edges cannot poke through' },
	{ group: 'contact', key: 'frictionStick', param: 'frictionStick', label: 'Sticky Friction', default: false, title: 'Carry friction across substeps, so cloth grips instead of creeping' },
	{ group: 'contact', key: 'frictionEps', param: 'frictionEps', label: 'Friction Slip', default: 0.01, min: 0.001, max: 0.2, step: 0.001, precision: 3, title: 'How far cloth slides before friction takes full hold' },
	{ group: 'contact', key: 'selfContact', param: 'selfContact', label: 'Self-Collision', default: true, title: 'Cloth cannot pass through itself' },
	{ group: 'contact', key: 'selfContactRadius', param: 'selfContactRadius', label: 'Self Radius', default: 0.002, min: 0.0005, max: 0.05, step: 0.0005, precision: 4, unit: 'm', self: true },
	{ group: 'contact', key: 'selfContactStiffness', param: 'selfContactStiffness', label: 'Self Stiffness', default: 1000, min: 10, max: 10000, step: 10, precision: 0, self: true },
	{ group: 'solver', key: 'stepsPerSecond', param: 'dt', to: value => 1 / value, label: 'Time Step', default: 300, options: { 600: '1/600 s', 300: '1/300 s', 150: '1/150 s', 60: '1/60 s' }, title: 'Smaller steps are more accurate and slower' },
	{ group: 'solver', key: 'maxSubsteps', label: 'Max Substeps', default: 8, min: 1, max: 32, step: 1, precision: 0, title: 'Steps per frame at most. Too few for the time step plays in slow motion.' },
	{ group: 'solver', key: 'iterations', param: 'iterations', to: Math.round, label: 'Iterations', default: 15, min: 1, max: 50, step: 1, precision: 0, title: 'Solver passes per step: more is more accurate and slower' },
	{ group: 'solver', key: 'velocitySmoothing', param: 'velocitySmoothing', label: 'Smoothing', default: 0, min: 0, max: 1, step: 0.01, slider: true, title: 'Blends each step’s velocity with the last, calming flicker' },
	{ group: 'solver', key: 'adaptiveStart', param: 'adaptiveStart', label: 'Fall Start', default: false, title: 'Start each step from a guess that falls under gravity' }
];
const HOSTED = 'https://languel.github.io/threeditor/addons/cloth.js';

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

// Where the add-on itself lives: its own URL when loaded from one, the URL the
// host reports, or the hosted copy for add-ons pasted in as source.
function addonBase( addon ) {

	const own = import.meta.url;
	if ( /^https?:|^file:/.test( own ) ) return own;
	const page = typeof document !== 'undefined' ? document.baseURI : globalThis.location?.href;
	if ( addon?.url ) {

		try { return new URL( addon.url, page ).href; } catch { /* fall through to the hosted copy */ }

	}
	return HOSTED;

}

let library = null;
function loadLibrary( addon ) {

	library ??= ( async () => {

		const base = addonBase( addon );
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

// The scene-wide settings, from the Scene's userData.clothWorld, falling back
// to the add-on's options.
export function worldSettings( scene, defaults = {} ) {

	const world = scene?.userData?.clothWorld ?? {};
	const settings = {};
	for ( const { key, default: fallback } of SOLVER ) {

		const preferred = defaults[ key ] ?? fallback;
		const value = world[ key ];
		settings[ key ] = typeof fallback === 'boolean' ? ( typeof value === 'boolean' ? value : preferred )
			: Number.isFinite( value ) ? value : preferred;

	}
	return settings;

}

// A cloth's material: its preset with the mesh's own values on top.
export function clothMaterial( userData ) {

	const cloth = userData?.cloth ?? {};
	const material = { ...( PRESETS[ cloth.preset ] ?? PRESETS.cotton ) };
	for ( const { key } of MATERIAL ) if ( Number.isFinite( cloth[ key ] ) ) material[ key ] = cloth[ key ];
	return material;

}

// Whether a cloth has its own values rather than only a preset's.
export const customMaterial = userData => MATERIAL.some( ( { key } ) => Number.isFinite( userData?.cloth?.[ key ] ) );

export function clothSettings( userData ) {

	const cloth = userData?.cloth;
	if ( ! cloth || typeof cloth !== 'object' ) return null;
	return {
		preset: PRESETS[ cloth.preset ] ? cloth.preset : 'cotton',
		pin: PINS.includes( cloth.pin ) ? cloth.pin : 'none',
		pinAmount: Number.isFinite( cloth.pinAmount ) ? cloth.pinAmount : 0.05,
		contactRadius: Number.isFinite( cloth.contactRadius ) ? cloth.contactRadius : undefined
	};

}

// One NeDO world: the marked cloths and colliders of a scene. Geometries of
// the cloth meshes are replaced by private copies so the simulation never
// writes into a geometry that other meshes or the undo history share.
export class ClothWorld {

	// library and backend are for tests: { Drape, weights } already loaded, and
	// 'cpu' to run three-drape's reference solver without a GPU.
	constructor( THREE, scene, { addon, onError = console.error, library, backend = 'webgpu', ...settings } = {} ) {

		this.THREE = THREE;
		this.library = library;
		this.backend = backend;
		this.scene = scene;
		this.addon = addon;
		this.settings = { ...worldSettings( null ), ...settings };
		this.onError = onError;
		this.cloths = [];
		this.drape = null;
		this.running = false;
		this.pending = null;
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
		const { Drape, weights } = this.library ?? await loadLibrary( this.addon );
		const drape = await Drape.create( { weights, backend: this.backend, params: this.params() } );
		drape.maxSubsteps = Math.max( 1, Math.round( this.settings.maxSubsteps ) );
		const THREE = this.THREE;
		if ( this.settings.floor ) {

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

				const cloth = await drape.addCloth( mesh, { pin: pinTest( THREE, mesh, settings.pin, settings.pinAmount ), material: clothMaterial( mesh.userData ) } );
				cloth.contactRadius = settings.contactRadius;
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

	// three-drape's parameters from the settings. Wind blows horizontally,
	// windAngle degrees from +X towards +Z.
	params( settings = this.settings ) {

		const angle = settings.windAngle * Math.PI / 180;
		const params = {
			wind: [ settings.wind * Math.cos( angle ), 0, settings.wind * Math.sin( angle ) ],
			gravity: [ 0, - settings.gravity, 0 ]
		};
		for ( const { key, param, to } of SOLVER ) if ( param ) params[ param ] = to ? to( settings[ key ] ) : settings[ key ];
		return params;

	}

	// Change settings while running: the scene's (keyed or driven) and each
	// cloth's material, read again from its mesh.
	setParams( settings = {} ) {

		this.settings = { ...this.settings, ...settings };
		if ( ! this.drape ) return;
		Object.assign( this.drape.params, this.params() );
		this.drape.maxSubsteps = Math.max( 1, Math.round( this.settings.maxSubsteps ) );
		for ( const { mesh, cloth } of this.cloths ) {

			cloth.material = clothMaterial( mesh.userData );
			cloth.contactRadius = clothSettings( mesh.userData )?.contactRadius;

		}

	}

	step( seconds = 1 / 60 ) {

		if ( ! this.running ) return;
		this.time += seconds;
		// A step that is still reading results off the GPU when the world stops
		// fails because stop() frees the buffers; that failure is expected.
		const drape = this.drape;
		const step = this.pending = Promise.resolve( drape.step( Math.min( seconds, 1 / 20 ) ) )
			.catch( error => { if ( this.drape === drape ) throw error; } )
			.finally( () => { if ( this.pending === step ) this.pending = null; } );
		return step;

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
		for ( const { mesh, original, geometry, cloth } of this.cloths.splice( 0 ) ) {

			// three-drape writes into whatever geometry the mesh holds, so a step
			// still in flight must not write into the restored original.
			cloth.write = () => {};
			if ( mesh.geometry === geometry ) mesh.geometry = original;
			geometry.dispose();

		}
		// Free the GPU buffers once any step in flight has finished with them.
		const { drape, pending } = this;
		this.drape = null;
		this.pending = null;
		this.time = 0;
		if ( drape ) pending ? pending.finally( () => drape.dispose() ) : drape.dispose();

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

	editor( ctx ) {

		const { editor, THREE, commands, execute, selection, notify, addPanel, addCommand, addTool, on, onCleanup, addon, options: defaults } = ctx;
		const refresh = () => ctx.refresh?.();

		const settings = { ...defaults }; // material and pin for meshes marked from the panel
		const world = new ClothWorld( THREE, editor.scene, { addon, onError: notify } );
		let frame = 0, last = 0, pending = false;
		const refreshers = new Set(); // panels to update when the simulation starts or stops
		const refreshPanel = () => refreshers.forEach( update => update() );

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

				// Marking keeps a mesh's settings if it already has that role.
				const cloth = clothSettings( userData ), collider = userData.clothCollider;
				delete userData.cloth;
				delete userData.clothCollider;
				if ( role === 'cloth' ) userData.cloth = cloth ?? { preset: settings.preset, pin: settings.pin, pinAmount: 0.05 };
				if ( role === 'collider' ) userData.clothCollider = collider ?? { margin: 0.01 };

			}, role === 'none' ? 'Unmark cloth' : `Mark as ${ role }` );
			refreshPanel();
			refresh();
			return meshes.map( mesh => mesh.uuid );

		}

		function loop( now ) {

			frame = requestAnimationFrame( loop );
			const seconds = last ? Math.min( ( now - last ) / 1000, 1 / 20 ) : 1 / 60;
			last = now;
			if ( pending ) return;
			pending = true;
			// Read every frame, so keyed or driven wind and gravity take effect.
			world.setParams( worldSettings( editor.scene, defaults ) );
			Promise.resolve( world.step( seconds ) ).then( redraw, error => { stop(); notify( `Cloth stopped: ${ error.message }` ); } ).finally( () => { pending = false; } );

		}

		// One start at a time: a second click while NeDO loads waits for the first.
		let starting = null;
		function simulate() {

			if ( world.running ) return Promise.resolve( world.cloths.length );
			if ( starting ) return starting;
			if ( ! navigator.gpu ) return Promise.reject( new Error( 'Cloth needs WebGPU. Try a recent Chrome or Edge.' ) );
			world.settings = worldSettings( editor.scene, defaults );
			starting = world.start().then( count => {

				if ( ! count ) throw new Error( 'Mark at least one mesh as cloth first' );
				cancelAnimationFrame( frame );
				last = 0;
				frame = requestAnimationFrame( loop );
				refreshPanel();
				refresh();
				return count;

			} ).finally( () => { starting = null; } );
			return starting;

		}

		function stop() {

			cancelAnimationFrame( frame );
			world.stop();
			redraw();
			refreshPanel();
			refresh();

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

		// What is what: a glyph after each cloth and collider in the Outliner.
		const roleOf = object => clothSettings( object.userData ) ? 'cloth' : isMesh( object ) && object.userData.clothCollider ? 'collider' : 'none';
		ctx.addBadge?.( { id: 'cloth', glyph: GLYPHS.cloth, match: object => roleOf( object ) === 'cloth',
			title: object => { const { preset, pin } = clothSettings( object.userData ); return `Cloth: ${ customMaterial( object.userData ) ? 'custom' : preset }, pinned ${ pin }`; } } );
		ctx.addBadge?.( { id: 'collider', glyph: GLYPHS.collider, match: object => roleOf( object ) === 'collider', title: 'Cloth collider' } );

		// Settings as property rows in Properties → Add-ons, built like the
		// editor's own. A field with a path edits userData through an undoable
		// command; keyable fields get a key diamond and can be driven.
		const role = {
			label: 'Role', options: { cloth: 'Cloth', collider: 'Collider', none: 'None' }, default: 'none',
			title: 'Cloth is simulated; cloth lands on colliders',
			get: object => roleOf( object ),
			set: ( object, value ) => { if ( world.running ) notify( 'Stop the simulation to change roles' ); else mark( [ object ], value ); }
		};
		const isCloth = object => roleOf( object ) === 'cloth';
		const startOnly = 'Used when the simulation starts';
		const title = name => name.replace( /^./, c => c.toUpperCase() );

		// Material: a preset, or Custom once any value below is the mesh's own.
		// Picking a preset clears those; Custom keeps the values shown.
		const material = {
			label: 'Material', options: { ...Object.fromEntries( Object.keys( PRESETS ).map( name => [ name, title( name ) ] ) ), custom: 'Custom' },
			default: 'cotton', visible: isCloth, title: 'A preset fills in the values below. Change any of them for a custom material.',
			get: object => customMaterial( object.userData ) ? 'custom' : clothSettings( object.userData ).preset,
			set: ( object, value ) => setUserData( object, userData => {

				const cloth = { ...userData.cloth };
				const resolved = clothMaterial( userData );
				for ( const { key } of MATERIAL ) {

					if ( value === 'custom' ) cloth[ key ] = resolved[ key ];
					else delete cloth[ key ];

				}
				if ( value !== 'custom' ) cloth.preset = value;
				userData.cloth = cloth;

			}, value === 'custom' ? 'Custom cloth material' : 'Cloth material' )
		};
		// Material values are read every step, so they can be keyed and driven.
		const materialFields = MATERIAL.map( ( { key, ...spec } ) => ( {
			...spec, path: `cloth.${ key }`, type: 'number', slider: true, visible: isCloth,
			default: object => clothMaterial( object.userData )[ key ]
		} ) );
		const meshFields = [
				material,
				...materialFields,
				{ path: 'cloth.contactRadius', label: 'Collision Radius', type: 'number', min: 0.0005, max: 0.05, step: 0.0005, precision: 4, unit: 'm', visible: isCloth,
					default: () => worldSettings( editor.scene, defaults ).contactRadius, title: 'How close this cloth gets to colliders. Starts at the scene\'s Collision Radius.' },
				{ path: 'cloth.pin', label: 'Pin', options: PINS, default: 'none', keyable: false, visible: isCloth,
					title: 'Vertices held in place. Ends holds where a pencil stroke starts and ends. ' + startOnly },
				{ path: 'cloth.pinAmount', label: 'Pin Amount', default: 0.05, min: 0.01, max: 0.5, step: 0.01, slider: true, keyable: false,
					visible: object => isCloth( object ) && clothSettings( object.userData ).pin !== 'none', title: 'How much of the mesh the pin holds. ' + startOnly },
				{ path: 'clothCollider.margin', label: 'Margin', default: 0.01, min: 0, max: 0.2, step: 0.005, precision: 3, unit: 'm', keyable: false,
					visible: object => roleOf( object ) === 'collider', title: 'How far cloth stays from the surface. ' + startOnly }
		];
		ctx.addObjectSection?.( { id: 'mesh', title: 'Cloth', match: isMesh, fields: [ role, ...meshFields ] } );

		// The Scene's settings, from the SOLVER table, in three sections.
		const selfContact = scene => worldSettings( scene, defaults ).selfContact;
		const worldFields = group => SOLVER.filter( entry => entry.group === group ).map( ( { key, group: _, param: __, to: ___, self, default: fallback, ...spec } ) => ( {
			...spec, path: `clothWorld.${ key }`, default: defaults[ key ] ?? fallback, ...( self ? { visible: selfContact } : {} )
		} ) );
		for ( const [ group, heading ] of [ [ 'world', 'Cloth World' ], [ 'contact', 'Cloth Contact' ], [ 'solver', 'Cloth Solver' ] ] ) {

			ctx.addObjectSection?.( { id: group, title: heading, match: object => object.isScene, fields: worldFields( group ) } );

		}

		// Right-click a selection to mark it, or to run the simulation.
		const meshesIn = objects => objects.filter( isMesh );
		const marked = () => { const { cloths, colliders } = ClothWorld.marked( editor.scene ); return cloths.length + colliders.length; };
		const report = promise => Promise.resolve( promise ).then( count => count && notify( `Simulating ${ count } cloth${ count === 1 ? '' : 's' }` ) );
		ctx.addContextMenuItem?.( { label: 'Mark as Cloth', match: objects => ! world.running && meshesIn( objects ).some( object => roleOf( object ) !== 'cloth' ), run: objects => mark( objects, 'cloth' ) } );
		ctx.addContextMenuItem?.( { label: 'Mark as Cloth Collider', match: objects => ! world.running && meshesIn( objects ).some( object => roleOf( object ) !== 'collider' ), run: objects => mark( objects, 'collider' ) } );
		ctx.addContextMenuItem?.( { label: 'Unmark Cloth', match: objects => ! world.running && meshesIn( objects ).some( object => roleOf( object ) !== 'none' ), run: objects => mark( objects, 'none' ) } );
		ctx.addContextMenuItem?.( { label: 'Simulate Cloth', match: () => ! world.running && marked() > 0, run: () => report( simulate() ) } );
		ctx.addContextMenuItem?.( { label: 'Stop Cloth', match: () => world.running, run: stop } );

		// A play/stop button in the viewport's tool strip while the scene has cloth.
		ctx.addToolbarButton?.( {
			id: 'run', title: 'Simulate cloth', glyph: GLYPHS.cloth,
			visible: () => world.running || ClothWorld.marked( editor.scene ).cloths.length > 0,
			pressed: () => world.running,
			run: () => world.running ? stop() : report( simulate() )
		} );
		on( 'objectChanged', ( object, attribute ) => { if ( attribute === 'userData' ) refresh(); } );

		// The Cloth tab in the viewport sidebar (N), laid out like a Blender
		// add-on: the selected object's role and settings, the simulation, and
		// the scene's settings, with the rarely changed ones collapsed.
		const activeMesh = () => isMesh( editor.selected ) ? editor.selected : null;
		const roleText = { cloth: 'Cloth', collider: 'Collider', none: 'Not simulated' };
		addPanel( {
			id: 'object', title: 'Selected Object', tab: 'Cloth',
			render( element, ui ) {

				const name = document.createElement( 'p' );
				name.className = 'addon-status';
				const roles = document.createElement( 'div' );
				roles.className = 'addon-segmented';
				roles.setAttribute( 'role', 'group' );
				roles.setAttribute( 'aria-label', 'Cloth role of the selection' );
				roles.innerHTML = iconButton( 'cloth', 'cl-cloth', 'Cloth: simulated' ) +
					iconButton( 'collider', 'cl-collider', 'Collider: cloth lands on it' ) +
					iconButton( 'unmark', 'cl-none', 'Not part of the cloth simulation' );
				const fields = document.createElement( 'div' );
				fields.className = 'addon-fields';
				element.append( name, roles, fields );
				for ( const field of meshFields ) ui.field( field, activeMesh, fields );
				const buttons = { cloth: roles.querySelector( '.cl-cloth' ), collider: roles.querySelector( '.cl-collider' ), none: roles.querySelector( '.cl-none' ) };
				for ( const [ kind, button ] of Object.entries( buttons ) ) button.onclick = () => {

					try { mark( selection(), kind ); } catch ( error ) { notify( error.message ); }

				};
				const update = () => {

					const meshes = selection().filter( isMesh ), mesh = activeMesh();
					name.textContent = ! meshes.length ? 'Select meshes or pencil strokes.'
						: `${ mesh?.name || 'Mesh' }: ${ roleText[ roleOf( mesh ?? meshes[ 0 ] ) ] }${ meshes.length > 1 ? ` (+${ meshes.length - 1 } more)` : '' }`;
					for ( const [ kind, button ] of Object.entries( buttons ) ) {

						button.setAttribute( 'aria-pressed', String( !! mesh && roleOf( mesh ) === kind ) );
						button.disabled = ! meshes.length || world.running;

					}

				};
				const listeners = [ 'objectSelected', 'sceneGraphChanged', 'objectChanged' ].map( name => on( name, update ) );
				refreshers.add( update );
				update();
				return () => { listeners.forEach( remove => remove() ); refreshers.delete( update ); };

			}
		} );
		addPanel( {
			id: 'simulation', title: 'Simulation', tab: 'Cloth',
			render( element ) {

				const run = document.createElement( 'div' );
				run.className = 'addon-segmented';
				run.innerHTML = iconButton( 'simulate', 'cl-run', 'Simulate' ) + iconButton( 'reset', 'cl-reset', 'Reset to the start' ) +
					iconButton( 'bake', 'cl-bake', 'Bake the current shape (undoable)' ) + iconButton( 'stop', 'cl-stop', 'Stop' );
				const status = document.createElement( 'p' );
				status.className = 'addon-status';
				status.setAttribute( 'role', 'status' );
				const counts = document.createElement( 'p' );
				counts.className = 'addon-status';
				element.append( run, status, counts );
				const $ = selector => run.querySelector( selector );
				const update = () => {

					const { cloths, colliders } = ClothWorld.marked( editor.scene );
					counts.textContent = `Scene: ${ cloths.length } cloth, ${ colliders.length } collider${ colliders.length === 1 ? '' : 's' }.`;
					$( '.cl-run' ).disabled = world.running || ! cloths.length;
					$( '.cl-run' ).setAttribute( 'aria-pressed', String( world.running ) );
					for ( const name of [ '.cl-reset', '.cl-bake', '.cl-stop' ] ) $( name ).disabled = ! world.running;

				};
				const act = ( task, done ) => async () => {

					try { status.textContent = done( await task() ); } catch ( error ) { status.textContent = error.message; }
					update();

				};
				$( '.cl-run' ).onclick = act( () => { status.textContent = 'Loading NeDO…'; return simulate(); }, count => `Simulating ${ count } cloth${ count === 1 ? '' : 's' }.` );
				$( '.cl-reset' ).onclick = act( () => world.reset(), () => 'Back to the start.' );
				$( '.cl-bake' ).onclick = act( bake, count => `Baked ${ count }. Undo to go back.` );
				$( '.cl-stop' ).onclick = act( stop, () => 'Stopped.' );
				const listeners = [ 'sceneGraphChanged', 'objectChanged' ].map( name => on( name, update ) );
				refreshers.add( update );
				update();
				return () => { listeners.forEach( remove => remove() ); refreshers.delete( update ); };

			}
		} );
		for ( const [ group, title, open ] of [ [ 'world', 'World', true ], [ 'contact', 'Contact', false ], [ 'solver', 'Solver', false ] ] ) {

			addPanel( {
				id: group, title, tab: 'Cloth', open,
				render( element, ui ) {

					for ( const field of worldFields( group ) ) ui.field( field, () => editor.scene );

				}
			} );

		}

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
			description: 'Start, reset, stop or bake the cloth simulation in the editor. Bake keeps the current shape as an undoable edit. wind sets the Scene\'s wind in m/s.',
			inputSchema: { type: 'object', properties: { action: { type: 'string', enum: [ 'start', 'reset', 'stop', 'bake', 'status' ] }, wind: { type: 'number' } }, required: [ 'action' ] },
			run: async ( { action, wind } ) => {

				if ( wind !== undefined ) setUserData( editor.scene, userData => { userData.clothWorld = { ...userData.clothWorld, wind }; }, 'Set cloth wind' );
				if ( action === 'start' ) return { simulating: await simulate() };
				if ( action === 'reset' ) world.reset();
				if ( action === 'stop' ) stop();
				if ( action === 'bake' ) return { baked: bake() };
				return { running: world.running, cloths: world.cloths.length, seconds: Number( world.time.toFixed( 2 ) ), stepMs: Number( ( world.drape?.lastStepMs ?? 0 ).toFixed( 1 ) ) };

			}
		} );

	},

	// Marked cloth simulates while the scene plays.
	async runtime( { THREE, scene, addon, options } ) {

		if ( ! ClothWorld.marked( scene ).cloths.length ) return;
		if ( typeof navigator === 'undefined' || ! navigator.gpu ) {

			console.warn( 'Cloth needs WebGPU; the cloth stays still.' );
			return;

		}
		const world = new ClothWorld( THREE, scene, { addon, ...worldSettings( scene, options ) } );
		let pending = false;
		return {
			start: () => world.start().catch( error => console.error( `Cloth: ${ error.message }` ) ),
			update( engine, time, delta ) {

				if ( pending || ! world.running ) return;
				pending = true;
				world.setParams( worldSettings( scene, options ) ); // keyed settings and materials
				Promise.resolve( world.step( delta > 0 ? delta : 1 / 60 ) ).catch( console.error ).finally( () => { pending = false; } );

			},
			stop: () => world.stop(),
			dispose: () => world.stop()
		};

	}

};
