import { Color } from 'three';
import { timelineBinding } from '../animation/TimelineBindings.js';
import { scriptParams, scriptParamValue } from '../scripting/ScriptParams.js';

// A route's target of kind 'parameter' is any property that the timeline can
// key: { kind: 'parameter', parameter: a timeline target, as?, values? }. as says
// how a number becomes its value: 'number' by default, 'toggle' (on and off by
// turns, one for each press), 'switch' (on from the middle), 'whole', 'hue', or
// 'choice' (one of values).

// The value for a parameter, or undefined to leave it as it is. presses counts
// how often the control was pressed since the last call.
export function parameterValue( { as = 'number', values }, number, current, presses = 0 ) {

	if ( as === 'toggle' ) return presses % 2 ? ! current : undefined;
	if ( ! Number.isFinite( number ) ) return undefined;
	if ( as === 'switch' ) return number >= .5;
	if ( as === 'whole' ) return Math.round( number );
	if ( as === 'choice' ) return values?.[ Math.max( 0, Math.min( values.length - 1, Math.round( number ) ) ) ];
	if ( as === 'hue' ) {

		const color = new Color( current ), hsl = color.getHSL( {} );
		// Gray, black and white have no hue to turn.
		color.setHSL( ( number / 360 % 1 + 1 ) % 1, hsl.s < .02 ? 1 : hsl.s, hsl.l < .02 || hsl.l > .98 ? .5 : hsl.l );
		return typeof current === 'number' ? color.getHex() : '#' + color.getHexString();

	}
	return Array.isArray( current ) ? current.map( () => number ) : number;

}

// How to read and write a parameter while the scene runs. context is the
// timeline's: { object, scripts, getParam, setParam }.
export function parameterBinding( context, target ) {

	if ( target?.kind !== 'script' ) return target && timelineBinding( context, target );
	// Constants with a control have no track, but they can change too.
	const scripts = context.scripts[ target.object ] || [];
	const index = target.scriptId ? scripts.findIndex( script => script.timelineId === target.scriptId ) : target.index, script = scripts[ index ];
	if ( ! script || script.enabled === false ) return undefined;
	return {
		read: () => context.getParam( target.object, index, target.property ) ?? authored( script, target.property ),
		write: value => context.setParam( target.object, index, target.property, value )
	};

}

function authored( script, name ) {

	const field = scriptParams( script.source ).find( field => field.name === name );
	return field && scriptParamValue( script, field );

}
