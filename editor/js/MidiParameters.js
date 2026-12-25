import { parameterBinding } from '../../engine/streams/ParameterRoutes.js';
import { discreteTarget } from '../../engine/animation/TimelineBindings.js';
import { targetId } from '../../engine/animation/TimelineData.js';
import { scriptParams } from '../../engine/scripting/ScriptParams.js';
import { MathUtils } from 'three';
import { SetParameterCommand, writeParameter } from './commands/SetParameterCommand.js';
import { SetScriptValueCommand } from './commands/SetScriptValueCommand.js';
import { SetValueCommand } from './commands/SetValueCommand.js';
import { showParameter } from './animation/TimelineKeyControl.js?v=midiparams';
import { formatControl } from './MidiSync.js?v=midiparams';

// A knob, fader, key or pad on any parameter: right-click its name or value.
// An assignment is a route in the project (Streams, Routes), so it also works
// in Play and on published pages. Here in the editor a turn of a knob is one
// step to undo, and one key with Auto Key on.

const SETTLED = 400; // milliseconds after which a knob counts as let go
const ANGLE = /rotation$/i, WORLD_ANGLE = /^(background|environment)Rotation$/;

export function formatTopic( topic ) { return formatControl( topic.replace( /^midi\./, '' ) ); }

// The range for a number without limits of its own, around what it is now.
export function guessRange( property, value, { min = - Infinity, max = Infinity } = {} ) {

	// Fields show turns in degrees, but they are kept in radians.
	if ( ANGLE.test( property ) ) return [ - Math.PI, Math.PI ];
	if ( Number.isFinite( min ) && Number.isFinite( max ) ) return [ min, max ];
	if ( property === 'position' ) return [ value - 5, value + 5 ];
	const reach = Math.abs( value ) * 2 || 1;
	if ( Number.isFinite( min ) ) return [ min, Math.max( min + 1, reach ) ];
	if ( Number.isFinite( max ) ) return [ Math.min( max - 1, - reach ), max ];
	return value < 0 ? [ - reach, reach ] : [ 0, reach ];

}

export function MidiParameters( editor ) {

	const { midi, signals } = editor;
	const context = () => editor.timeline.context;
	const routes = () => editor.scene.userData.streamRoutes || [];
	const isFor = ( route, target ) => route?.target?.kind === 'parameter' && route.source?.startsWith( 'midi.' ) && targetId( route.target.parameter ) === targetId( target );
	const routeFor = target => routes().find( route => isFor( route, target ) );

	function save( next, name ) {

		const command = new SetValueCommand( editor, editor.scene, 'userData', { ...editor.scene.userData, streamRoutes: next } );
		command.updatable = false;
		editor.execute( command, name );

	}

	// --- Moving a parameter --------------------------------------------------------

	const held = new Map(); // targetId -> { target, before, value, script, timer }

	function set( target, value ) {

		const id = targetId( target );
		let turn = held.get( id );
		if ( ! turn ) {

			const script = target.kind === 'script' ? scriptOf( target ) : undefined;
			turn = { target, script, before: script ? script.paramValues : parameterBinding( context(), target )?.read() };
			held.set( id, turn );

		}
		turn.value = value;
		if ( turn.script ) {

			turn.script.paramValues = { ...turn.script.paramValues, [ target.property ]: value };
			signals.scriptChanged.dispatch( turn.script, 'paramValues' );

		} else writeParameter( editor, target, value );
		showParameter( target, whole => parameterBinding( context(), whole )?.read() );
		clearTimeout( turn.timer );
		turn.timer = setTimeout( () => settle( id ), SETTLED );

	}

	// The knob rests: what it did becomes one step in the history.
	function settle( id ) {

		const turn = held.get( id );
		if ( ! turn ) return;
		held.delete( id );
		clearTimeout( turn.timer );
		const { target, script, before, value } = turn, object = context().object( target.object );
		if ( ! object || script && ! editor.scripts[ object.uuid ]?.includes( script ) ) return;
		if ( script ) {

			const command = new SetScriptValueCommand( editor, object, script, 'paramValues', script.paramValues );
			command.oldValue = before;
			command.updatable = false;
			editor.execute( command );

		} else if ( before !== undefined ) editor.execute( new SetParameterCommand( editor, target, value, before ) );

	}

	function drop() {

		for ( const { timer } of held.values() ) clearTimeout( timer );
		held.clear();

	}
	signals.startPlayer.add( () => { for ( const id of [ ...held.keys() ] ) settle( id ); }, null, 10 );
	signals.stopPlayer.add( () => editor.streams.hold( editor.scene ) );
	signals.editorCleared.add( drop );
	signals.projectLoaded.add( drop );

	// For the stream router, while the piece isn't playing.
	function binding( target ) {

		const found = parameterBinding( context(), target );
		return found && { read: found.read, write: value => set( target, value ) };

	}

	// --- What a field stands for -----------------------------------------------------

	function scriptOf( target ) {

		const scripts = editor.scripts[ target.object ] || [];
		return target.scriptId ? scripts.find( script => script.timelineId === target.scriptId ) : scripts[ target.index ];

	}

	function parameterOf( { entry, target } ) {

		// These show the turn around the vertical axis only.
		return WORLD_ANGLE.test( target.property ) && ! Number.isInteger( target.component ) && entry ? { ...target, component: 1 } : target;

	}

	// { parameter, as, values?, output } for a field, or undefined where no knob fits.
	function plan( hit ) {

		const parameter = parameterOf( hit ), { node } = hit.entry, { property } = parameter;
		const value = parameterBinding( context(), parameter )?.read();
		const field = parameter.kind === 'script' ? scriptParams( scriptOf( parameter )?.source ?? '' ).find( field => field.name === property ) : undefined;
		if ( value === undefined || parameter.kind === 'script' && ! field ) return;
		const select = node.matches( 'select' ) ? node : node.querySelector( 'select' );
		const values = field?.options ?? ( select && typeof value !== 'boolean' ? [ ...select.options ].map( option => typeof value === 'number' ? Number( option.value ) : option.value ) : undefined );
		if ( values?.length > 1 ) return { parameter, as: 'choice', values, output: [ 0, values.length - 1 ] };
		if ( typeof value === 'boolean' ) return { parameter, as: 'switch', output: [ 0, 1 ] };
		if ( field?.type === 'color' || ! field && /^#[\da-f]{6}$/i.test( value ) ) return { parameter, as: 'hue', output: [ 0, 360 ] };
		const number = Array.isArray( value ) ? value[ 0 ] : value;
		if ( ! Number.isFinite( number ) ) return;
		const limits = field ?? ( hit.input ?? node.querySelector( 'input.Number' ) ?? node ).uiNumber;
		return { parameter, as: discreteTarget( parameter ) ? 'whole' : 'number', output: guessRange( property, number, limits ) };

	}

	// --- The menu -------------------------------------------------------------------

	// Entries for the right-click menu of a parameter.
	function actions( hit, position, title ) {

		if ( ! midi.available ) return [];
		const value = parameterBinding( context(), hit.target )?.read();
		// The name of a vector stands for all its axes. Only sizes change as one.
		const axes = Array.isArray( value ) && ! WORLD_ANGLE.test( hit.target.property ) ? value.map( ( _, component ) => ( { ...hit, target: { ...hit.target, component } } ) ) : [];
		const whole = ! axes.length || /scale$|^repeat$/i.test( hit.target.property ) ? [ hit ] : [];
		return [ ...whole, ...axes ].flatMap( hit => {

			const { component } = hit.target, axis = axes.length && component !== undefined ? ' ' + 'XYZW'[ component ] : '';
			const route = routeFor( parameterOf( hit ) ), name = title + ( axis && ' ·' + axis );
			return [
				{ label: ( route ? `Change MIDI Control${ axis }… · ${ formatTopic( route.source ) }` : `Assign MIDI Control${ axis && ' to' + axis }…` ), section: 'MIDI', disabled: ! plan( hit ), run: () => learn( hit, position, name ) },
				...( route ? [ { label: 'Remove MIDI Control' + axis, section: 'MIDI', run: () => save( routes().filter( other => other !== route ), 'Remove MIDI control' ) } ] : [] )
			];

		} );

	}

	// The next control that moves takes the parameter over.
	async function learn( hit, position, title ) {

		const { dialog } = editor.quickFavorites, planned = plan( hit );
		if ( ! planned ) return;
		const note = dialog.note( '' ), done = dialog.entry( 'Cancel', dialog.close );
		const { parameter, as } = planned;
		if ( parameter.kind === 'script' ) parameter.scriptId = ( scriptOf( parameter ).timelineId ||= MathUtils.generateUUID() );
		delete parameter.option;
		let route = routeFor( parameter );
		const output = [ ...( route?.output ?? planned.output ) ], ranged = as === 'number' || as === 'whole';
		const unit = ANGLE.test( parameter.property ) ? 180 / Math.PI : 1;
		const show = () => {

			note.textContent = route ? formatTopic( route.source ) + '. Move another control to change it.' : 'Move a knob or press a pad on ' + ( midi.device.input?.name || 'the controller' ) + '.';
			done.textContent = route ? 'Done' : 'Cancel';

		};
		const write = next => {

			save( route ? routes().map( other => other === route ? next : other ) : [ ...routes(), next ], 'Assign MIDI control' );
			route = next;
			show();

		};
		const ends = ranged ? [ 'Min', 'Max' ].map( ( label, i ) => dialog.number( label + ( unit === 1 ? '' : ' °' ), Number( ( output[ i ] * unit ).toFixed( 4 ) ), value => {

			output[ i ] = value / unit;
			if ( route ) write( { ...route, output: [ ...output ] } );

		} ) ) : [];
		dialog.open( 'MIDI control for ' + title, position, note, ...ends, done );
		done.focus( { preventScroll: true } );
		if ( ! await dialog.controller( note, done, position, () => learn( hit, position, title ) ) ) return;
		show();
		dialog.listen( topic => {

			if ( route?.source === topic ) return;
			const input = topic.startsWith( 'midi.bend.' ) ? [ - 8192, 8191 ] : [ 0, 127 ];
			// A pad turns a checkbox on and off by turns. A knob or fader has two sides.
			const target = { kind: 'parameter', parameter, as: as === 'switch' && topic.startsWith( 'midi.note.' ) ? 'toggle' : as, ...( planned.values && { values: planned.values } ) };
			write( { source: topic, fallback: '', input, output: [ ...output ], curve: 'linear', smooth: 0, clamp: true, target } );

		} );

	}

	return { actions, binding, routeFor };

}
