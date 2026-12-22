import { EASING_CURVES } from './Easing.js';
import { BLEND_MODES } from './StripBlend.js';
import { clipCycle, clipRepeat, clipScale, clipSourceTime, clipTracks, putKey, targetId } from './TimelineData.js';
import { EXTRAPOLATION } from './TimelineStrips.js';

// Edits to a timeline document. They change the document they are given, so
// callers pass a copy: the editor wraps them in undo, and agent tools and
// scripts use the same functions.

const clamp = ( value, min, max ) => Math.min( max, Math.max( min, value ) );
const frame = doc => 1 / ( doc.fps || 30 );

export function findStrip( doc, id ) {

	const clip = doc.clips.find( clip => clip.id === id );
	if ( ! clip ) throw new Error( 'Timeline clip was not found.' );
	return clip;

}

const flag = name => ( doc, clip, value ) => {

	if ( value ) clip[ name ] = true;
	else delete clip[ name ];

};
const choice = ( name, options ) => ( doc, clip, value ) => {

	if ( ! options.includes( value ) ) throw new Error( `${ name } must be one of: ${ options.join( ', ' ) }.` );
	if ( value === options[ 0 ] ) delete clip[ name ];
	else clip[ name ] = value;

};
const place = name => ( doc, clip, value ) => {

	const move = { x: 0, z: 0, turn: 0, ...clip.move, [ name ]: value };
	if ( move.x || move.z || move.turn ) clip.move = move;
	else delete clip.move;

};
const seconds = name => ( doc, clip, value ) => { clip[ name ] = clamp( value, 0, clip.duration ); };

// Fix the length of one cycle before an edit that depends on it.
function keepCycle( clip ) {

	clip.sourceDuration ??= clipCycle( clip );

}

const fields = {
	name: ( doc, clip, value ) => { clip.name = String( value ).trim() || clip.name; },
	start: ( doc, clip, value ) => { clip.start = Math.max( 0, value ); },
	layer: ( doc, clip, value ) => { clip.layer = clamp( Math.round( value ), - 99, 99 ); },
	// Stretching keeps the repeats, so the strip changes length with its scale.
	scale: ( doc, clip, value ) => {

		const next = clamp( value, .01, 100 ), factor = next / clipScale( clip );
		clip.scale = next;
		clip.duration = Math.max( frame( doc ), clip.duration * factor );

	},
	repeat: ( doc, clip, value ) => {

		keepCycle( clip );
		clip.duration = Math.max( frame( doc ), clip.sourceDuration * clipScale( clip ) * clamp( value, .01, 1000 ) );

	},
	// Trims, or shows more cycles of a strip that repeats.
	duration: ( doc, clip, value ) => { clip.duration = Math.max( frame( doc ), value ); },
	reverse: ( doc, clip, value ) => {

		keepCycle( clip );
		flag( 'reverse' )( doc, clip, value );

	},
	// The strip's place on the floor; see StripMove.js.
	moveX: place( 'x' ), moveZ: place( 'z' ), turn: place( 'turn' ),
	influence: ( doc, clip, value ) => { clip.influence = clamp( value, 0, 1 ); },
	fadeIn: seconds( 'fadeIn' ), fadeOut: seconds( 'fadeOut' ),
	blend: choice( 'blend', BLEND_MODES ), extrapolate: choice( 'extrapolate', EXTRAPOLATION ),
	mute: flag( 'mute' ), mirror: flag( 'mirror' ),
	target: ( doc, clip, value ) => {

		if ( value ) clip.target = String( value );
		else delete clip.target;

	}
};
const numeric = new Set( [ 'start', 'layer', 'scale', 'repeat', 'duration', 'influence', 'fadeIn', 'fadeOut', 'moveX', 'moveZ', 'turn' ] );
export const STRIP_FIELDS = Object.keys( fields );

export function editStrip( doc, id, patch ) {

	const clip = findStrip( doc, id );
	for ( const name of Object.keys( patch ) ) {

		if ( ! Object.hasOwn( fields, name ) ) throw new Error( `Unknown strip setting: ${ name }.` );
		if ( numeric.has( name ) && ! Number.isFinite( patch[ name ] ) ) throw new Error( `${ name } must be a number.` );

	}
	// In the order above, so scale and repeat settle the length before the fades clamp to it.
	for ( const name of STRIP_FIELDS ) if ( patch[ name ] !== undefined ) fields[ name ]( doc, clip, patch[ name ] );
	for ( const name of [ 'fadeIn', 'fadeOut' ] ) if ( clip[ name ] > clip.duration ) clip[ name ] = clip.duration;
	return clip;

}

// Move a strip's first frame, in either direction, without moving what it plays.
export function trimStripStart( clip, time ) {

	const start = Math.max( 0, time ), by = ( start - clip.start ) / clipScale( clip );
	if ( clip.sourceDuration > 0 ) clip.phase = ( ( ( clip.phase ?? 0 ) + by ) % clip.sourceDuration + clip.sourceDuration ) % clip.sourceDuration;
	else clip.sourceOffset = ( clip.sourceOffset ?? 0 ) + by;
	clip.duration += clip.start - start;
	clip.start = start;
	return clip;

}

export const stripValues = clip => ( { scale: clipScale( clip ), repeat: clipRepeat( clip ), reverse: !! clip.reverse, blend: clip.blend ?? 'replace',
	extrapolate: clip.extrapolate ?? 'nothing', influence: clip.influence ?? 1, layer: clip.layer ?? 0, mute: !! clip.mute, mirror: !! clip.mirror,
	moveX: clip.move?.x ?? 0, moveZ: clip.move?.z ?? 0, turn: clip.move?.turn ?? 0 } );

export function editTrack( doc, layer, patch ) {

	const track = { ...( doc.tracks?.find( track => track.layer === layer ) ?? { layer } ) };
	for ( const [ name, value ] of Object.entries( patch ) ) {

		if ( ! [ 'name', 'mute', 'solo' ].includes( name ) ) throw new Error( `Unknown track setting: ${ name }.` );
		if ( value ) track[ name ] = name === 'name' ? String( value ) : true;
		else delete track[ name ];

	}
	const others = ( doc.tracks ?? [] ).filter( item => item.layer !== layer );
	if ( Object.keys( track ).length > 1 ) others.push( track );
	doc.tracks = others.sort( ( a, b ) => a.layer - b.layer );
	return track;

}

// The layers to show as NLA tracks, lowest first.
export function timelineLayers( doc ) {

	return [ ...new Set( [ ...doc.clips.map( clip => clip.layer ?? 0 ), ...( doc.tracks ?? [] ).map( track => track.layer ) ] ) ].sort( ( a, b ) => a - b );

}

// Place an action or a captured AnimationClip. duration is the length of its
// source in seconds; without one, an action uses its last key.
export function addStrip( doc, { id, name, action, animation, start = 0, duration, ...settings } ) {

	const source = action && doc.actions?.find( item => item.id === action );
	if ( action && ! source ) throw new Error( 'Action was not found.' );
	if ( ! action && ! animation ) throw new Error( 'A strip needs an action or an animation.' );
	const length = duration ?? Math.max( 0, ...( source?.tracks ?? [] ).flatMap( track => track.keys.map( key => key.time ) ) );
	const sourceDuration = Math.max( frame( doc ), length );
	const clip = { id, name: name || source?.name || 'Strip', start: Math.max( 0, start ), duration: sourceDuration, sourceDuration, tracks: [],
		...( action ? { action } : { animation: { object: animation.object, clip: animation.clip } } ) };
	doc.clips.push( clip );
	return editStrip( doc, id, settings );

}

// Move a strip's own keys into an action that other strips can share.
export function makeAction( doc, stripId, actionId ) {

	const clip = findStrip( doc, stripId );
	if ( clip.action ) return doc.actions.find( action => action.id === clip.action );
	if ( ! clip.tracks?.length ) throw new Error( 'This strip has no keyframes of its own.' );
	const action = { id: actionId, name: clip.name, tracks: clip.tracks };
	doc.actions = [ ...( doc.actions ?? [] ), action ];
	clip.action = actionId;
	clip.tracks = [];
	keepCycle( clip );
	return action;

}

// Give a strip its own copy of the action it shares (Blender's Make Single User).
export function unlinkAction( doc, stripId ) {

	const clip = findStrip( doc, stripId );
	if ( ! clip.action ) return clip;
	clip.tracks = structuredClone( clipTracks( doc, clip ) );
	delete clip.action;
	return clip;

}

// A copy that keeps sharing the keys, placed at start.
export function duplicateLinked( doc, stripId, { id, actionId, start, ...settings } ) {

	const clip = findStrip( doc, stripId );
	if ( clip.tracks?.length ) makeAction( doc, stripId, actionId );
	const copy = { ...structuredClone( clip ), id, start: Math.max( 0, start ?? clip.start + clip.duration ) };
	doc.clips.splice( doc.clips.indexOf( clip ) + 1, 0, copy );
	return editStrip( doc, id, settings );

}

export const INTERPOLATIONS = [ 'linear', 'ease', 'bezier', 'hold', ...EASING_CURVES ];

const sameShape = ( a, b ) => Array.isArray( a ) ? Array.isArray( b ) && a.length === b.length && b.every( Number.isFinite ) : typeof a === typeof b && ( typeof b !== 'number' || Number.isFinite( b ) );

// Write keys on one channel of a strip, at scene times inside it. example is
// the channel's current value, which new values must match in shape. replace
// clears the channel first; an empty key list with replace removes it.
export function setKeys( doc, stripId, { target, keys, replace = false, example } ) {

	const clip = findStrip( doc, stripId ), tracks = clipTracks( doc, clip );
	if ( clip.animation ) throw new Error( 'Captured motion has no editable keys. Put corrections on a strip above it with combine blending.' );
	for ( const { time, value, interpolation = 'linear' } of keys ) {

		if ( ! ( time >= clip.start - 1e-6 && time <= clip.start + clip.duration + 1e-6 ) ) throw new Error( `Key time ${ time } is outside the strip.` );
		if ( ! INTERPOLATIONS.includes( interpolation ) ) throw new Error( `interpolation must be one of: ${ INTERPOLATIONS.join( ', ' ) }.` );
		if ( example !== undefined && ! sameShape( example, value ) ) throw new Error( `Key values must look like ${ JSON.stringify( example ) }.` );

	}
	const id = targetId( target );
	let track = tracks.find( track => targetId( track.target ) === id );
	if ( ! track ) {

		if ( ! keys.length ) return { keys: [] };
		tracks.push( track = { target, keys: [] } );

	}
	if ( replace ) track.keys = [];
	for ( const { time, value, interpolation = 'linear' } of keys ) {

		const at = clipSourceTime( clip, time );
		putKey( track, at, value, interpolation );
		track.keys.find( key => Math.abs( key.time - at ) < 1e-6 ).interpolation = interpolation;

	}
	if ( ! track.keys.length ) tracks.splice( tracks.indexOf( track ), 1 );
	return track;

}
