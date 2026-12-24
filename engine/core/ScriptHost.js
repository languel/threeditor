import * as THREE from 'three';
import { hasRestriction } from '../scene/ObjectRestrictions.js';
import { liveScript, scriptSourceForExecution } from '../scripting/ScriptParams.js';
import { createP5Sketch } from '../scripting/P5Sketch.js';

// Lifecycle events a script may return. Hosts add their own with on().
export const SCRIPT_EVENTS = [ 'init', 'start', 'stop', 'keydown', 'keyup', 'pointerdown', 'pointerup', 'pointermove', 'update' ];

// Scripts of any other type, such as a song, belong to the add-on that knows the language.
export function runsScript( { type } ) {

	return ! type || type === 'p5';

}

// Body for p5 sketch scripts: runs the global-mode source in a p5 instance and
// projects its canvas onto the host mesh as a live texture. Loading is async,
// so update() no-ops until the texture exists.
function p5ScriptBody( source ) {

	return `
const __p5target = this;
let __p5api = null;
let __p5texture = null;
let __p5prevMap = null;
let __p5material = null;
createP5Sketch( ${ JSON.stringify( source ) } ).then( ( api ) => {

	__p5api = api;
	const canvas = api.canvas;
	if ( ! canvas ) return;
	__p5texture = new THREE.CanvasTexture( canvas );
	__p5texture.colorSpace = THREE.SRGBColorSpace;
	if ( __p5target.isMesh && __p5target.material ) {

		__p5material = __p5target.material;
		__p5prevMap = __p5material.map || null;
		__p5material.map = __p5texture;
		__p5material.needsUpdate = true;

	}

} ).catch( ( error ) => console.error( 'p5 sketch failed:', error ) );
function update( event ) {

	if ( __p5texture ) __p5texture.needsUpdate = true;

}
function stop() {

	try { __p5api?.remove(); } catch ( error ) { console.warn( 'p5 cleanup:', error ); }
	__p5api = null;
	__p5texture = null;
	if ( __p5material ) {

		__p5material.map = __p5prevMap;
		__p5material.needsUpdate = true;
		__p5material = null;

	}

}
return { events: { update, stop }, setParameters: null };`;

}

// Compiles object scripts (project JSON "scripts": { uuid: [ { source, ... } ] })
// into per-event handler lists. A script body runs once with `this` bound to its
// object and receives THREE, player, renderer, scene, camera and its params.
export class ScriptHost {

	constructor( { importModule, prepareScript } = {} ) {

		this.importModule = importModule;
		this.prepareScript = prepareScript;
		this.handlers = Object.fromEntries( SCRIPT_EVENTS.map( name => [ name, [] ] ) );
		this.listeners = {}; // host handlers survive reloads
		this.parameters = new Map(); // "uuid:index" -> { values, apply, inline, actions, watches }
		this.attached = 0;

	}

	// context: { player, renderer, scene, camera }
	load( scripts = {}, context ) {

		this.clear();
		const { scene } = context;
		const names = [ 'THREE', 'player', 'renderer', 'scene', 'camera' ];
		const values = [ THREE, context.player, context.renderer, scene, context.camera ];
		if ( this.importModule ) {

			names.push( '__publishImport' );
			values.push( this.importModule );

		}
		const returned = '{' + SCRIPT_EVENTS.map( name => name + ':' + name ).join( ',' ) + '}';

		for ( const uuid in scripts ) {

			const object = context.camera?.uuid === uuid ? context.camera : scene.getObjectByProperty( 'uuid', uuid, true );
			if ( object === undefined ) {

				console.warn( 'ScriptHost: script without object.', uuid );
				continue;

			}
			scripts[ uuid ].forEach( ( script, index ) => {

				if ( script.generated || script.enabled === false || hasRestriction( object, 'disabled' ) || ! runsScript( script ) ) return;
				try {

					this.compile( object, uuid, index, script, names, values, returned );

				} catch ( error ) {

					console.error( `Script ${ script.name || index } on ${ object.name || uuid }:`, error );

				}

			} );

		}

	}

	compile( object, uuid, index, script, names, values, returned ) {

		const source = this.prepareScript ? this.prepareScript( script.source ) : script.source;
		const executable = scriptSourceForExecution( script, source );
		const isP5 = script.type === 'p5';
		const live = isP5 ? null : liveScript( executable );
		const body = isP5 ? p5ScriptBody( executable ) :
			live.source + '\nreturn { events: ' + returned + ', setParameters: typeof setParameters === "function" ? setParameters : null, setters: ' +
				live.setters + ', actions: ' + live.actions + ', watches: ' + live.watches + ' };';
		const params = script.parameters && { ...script.parameters };
		const signature = [ ...names, ...( isP5 ? [ 'createP5Sketch' ] : [] ), ...( params ? [ 'params' ] : [] ), ...SCRIPT_EVENTS ];
		const args = [ ...values, ...( isP5 ? [ createP5Sketch ] : [] ), ...( params ? [ params ] : [] ) ];
		const { events, setParameters, setters = {}, actions = {}, watches = {} } = new Function( signature.join( ',' ), body ).call( object, ...args );
		const added = [];

		if ( params || Object.keys( setters ).length || Object.keys( actions ).length || Object.keys( watches ).length ) {

			const inline = live?.values ?? {}; // constants with a control
			this.parameters.set( uuid + ':' + index, {
				inline,
				actions,
				watches,
				object,
				get values() { return { ...params, ...inline }; },
				apply: next => {

					const rest = {};
					for ( const [ name, value ] of Object.entries( next ) ) {

						if ( Object.hasOwn( setters, name ) ) setters[ name ]( inline[ name ] = value );
						else rest[ name ] = value;

					}
					if ( ! params || ! Object.keys( rest ).length ) return;
					if ( setParameters ) setParameters.call( object, rest );
					Object.assign( params, rest );

				}
			} );

		}
		for ( const name in events ) {

			if ( events[ name ] === undefined ) continue;
			if ( ! this.handlers[ name ] ) {

				console.warn( 'ScriptHost: event type not supported (', name, ')' );
				continue;

			}
			const handler = events[ name ].bind( object );
			this.handlers[ name ].push( handler );
			added.push( [ name, handler ] );

		}
		return added;

	}

	// Attach one script to any object, including objects outside the loaded
	// scene. script is { source, parameters? } or plain handlers such as
	// { start() {}, update( event ) {} } called with `this` = object.
	// Returns a function that detaches it (calling its stop handler if playing).
	attach( object, script, context, { uuid = object.uuid, index = 'host:' + ( ++ this.attached ) } = {} ) {

		let added;
		if ( typeof script.source === 'string' ) {

			const names = [ 'THREE', 'player', 'renderer', 'scene', 'camera' ];
			const values = [ THREE, context.player, context.renderer, context.scene, context.camera ];
			if ( this.importModule ) {

				names.push( '__publishImport' );
				values.push( this.importModule );

			}
			const returned = '{' + SCRIPT_EVENTS.map( name => name + ':' + name ).join( ',' ) + '}';
			added = this.compile( object, uuid, index, script, names, values, returned );

		} else {

			added = Object.entries( script ).filter( ( [ , handler ] ) => typeof handler === 'function' )
				.map( ( [ name, handler ] ) => [ name, handler.bind( object ) ] );
			for ( const [ name, handler ] of added ) ( this.handlers[ name ] ??= [] ).push( handler );

		}
		const detach = () => {

			for ( const [ name, handler ] of added ) {

				const list = this.handlers[ name ];
				const at = list?.indexOf( handler ) ?? - 1;
				if ( at !== - 1 ) list.splice( at, 1 );

			}
			this.parameters.delete( uuid + ':' + index );

		};
		detach.handlers = added;
		return detach;

	}

	// Register a host-side handler. Returns a function that removes it.
	on( name, handler ) {

		( this.listeners[ name ] ??= [] ).push( handler );
		return () => {

			const list = this.listeners[ name ];
			const at = list.indexOf( handler );
			if ( at !== - 1 ) list.splice( at, 1 );

		};

	}

	dispatch( name, event ) {

		for ( const handler of this.handlers[ name ] || [] ) handler( event );
		for ( const handler of this.listeners[ name ] || [] ) handler( event );

	}

	getParam( uuid, index, name ) {

		return this.parameters.get( uuid + ':' + index )?.values[ name ];

	}

	// What a variable that a script shows with @watch or @graph holds now.
	readWatch( uuid, index, name ) {

		return this.parameters.get( uuid + ':' + index )?.watches[ name ]?.();

	}

	setParam( uuid, index, name, value ) {

		const entry = this.parameters.get( uuid + ':' + index );
		if ( ! entry ) return false;
		entry.apply( Object.hasOwn( entry.inline, name ) ? { [ name ]: value } : { ...entry.values, [ name ]: value } );
		return true;

	}

	// Call the function behind one of a script's buttons.
	runAction( uuid, index, name ) {

		const entry = this.parameters.get( uuid + ':' + index );
		if ( ! entry || ! Object.hasOwn( entry.actions, name ) ) return false;
		entry.actions[ name ].call( entry.object );
		return true;

	}

	setParameters( uuid, index, parameters ) {

		this.parameters.get( uuid + ':' + index )?.apply( parameters );

	}

	clear() {

		for ( const list of Object.values( this.handlers ) ) list.length = 0;
		this.parameters.clear();

	}

}
