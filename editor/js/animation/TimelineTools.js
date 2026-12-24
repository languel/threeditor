import { MathUtils } from 'three';
import { availableTargets } from '../../../engine/animation/TimelineBindings.js';
import { bakeAnimation, bakeStrip } from '../../../engine/animation/KeyBake.js';
import { BLEND_MODES } from '../../../engine/animation/StripBlend.js';
import { targetId, timelineData } from '../../../engine/animation/TimelineData.js';
import { addStrip, duplicateLinked, editStrip, editTrack, INTERPOLATIONS, makeAction, setKeys, unlinkAction } from '../../../engine/animation/TimelineEdit.js';
import { MODIFIERS, setModifiers } from '../../../engine/animation/TimelineCurves.js';
import { EASING_DIRECTIONS } from '../../../engine/animation/Easing.js';
import { deleteKeys, findKeys, HANDLE_TYPES, KEY_TYPES, keySpan, moveKeys, setKeyStyle } from '../../../engine/animation/TimelineKeys.js';
import { LOOP_MODES, loopStrips } from '../../../engine/animation/KeyLoop.js';
import { relaxKeys, simplifyKeys, smoothKeys } from '../../../engine/animation/KeyRefine.js';
import { EXTRAPOLATION } from '../../../engine/animation/TimelineStrips.js';

// Agent tools for the timeline. Each one is the same edit the Nonlinear
// Animation view makes, in one undo step.
export function addTimelineTools( editor, add ) {

	const str = { type: 'string' }, flag = { type: 'boolean' };
	const number = ( description, limits = {} ) => ( { type: 'number', description, ...limits } );
	const target = { type: 'object', required: [ 'object', 'kind', 'property' ], description: 'What to animate, as timeline_targets lists it. Bones: { kind: "bone", object: rig uuid, bone: name, property: "location" | "quaternion" | "scale" }, with values relative to the rest pose.', additionalProperties: true,
		properties: { object: str, kind: str, property: str, bone: str, component: { type: 'integer', minimum: 0, maximum: 3 } } };
	const settings = {
		name: str, start: number( 'Scene seconds', { minimum: 0 } ), layer: { type: 'integer', description: 'Track number. Higher tracks lie over lower ones.' },
		scale: number( 'Stretch: 2 plays at half speed and doubles the length', { exclusiveMinimum: 0 } ), repeat: number( 'Number of cycles; changes the length', { exclusiveMinimum: 0 } ),
		duration: number( 'Seconds on the timeline. Trims, or shows more cycles.', { exclusiveMinimum: 0 } ), reverse: flag,
		mirror: { type: 'boolean', description: 'Swap left and right bones and reflect across the rig X axis' },
		influence: number( 'Weight', { minimum: 0, maximum: 1 } ), fadeIn: number( 'Seconds', { minimum: 0 } ), fadeOut: number( 'Seconds', { minimum: 0 } ),
		blend: { type: 'string', enum: BLEND_MODES, description: 'combine lays corrections over the motion below; bone rotations multiply in the bone\'s own space' },
		extrapolate: { type: 'string', enum: EXTRAPOLATION, description: 'What shows outside the strip' }, mute: flag,
		moveX: number( 'Places the whole phrase on the floor, on a strip that uses replace blending. In the units of the rig\'s parent' ), moveZ: number( 'As moveX' ), turn: number( 'Degrees about the vertical through the rig\'s origin, before the move' ),
		target: { type: 'string', description: 'Rig uuid to play the motion on instead of the one it was made on, matched by bone name. Empty string clears it.' }
	};
	const read = target => editor.timeline.read( target );
	const summary = ( { tracks, ...item } ) => ( { ...item, tracks: ( tracks ?? [] ).map( ( { target, keys } ) => ( { target, keys: keys.length, from: keys[ 0 ]?.time, to: keys.at( - 1 )?.time } ) ) } );

	add( 'timeline_get', 'Read the scene timeline: strips (clips), shared actions, tracks, markers, drivers, and the editor playhead. summary leaves out the key values, which can be thousands.', { summary: flag }, [], ( { summary: short } = {} ) => {

		const data = timelineData( editor.scene );
		return { ...data, ...( short ? { clips: data.clips.map( summary ), actions: ( data.actions ?? [] ).map( summary ) } : {} ), playhead: editor.timeline.time };

	}, true );
	add( 'timeline_targets', 'List the parameters of an object that can be keyed or driven, with their current values.', { object: str }, [ 'object' ], ( { object } ) =>
		availableTargets( editor.objectByUuid( object ), editor.scripts ).map( ( { label, ...target } ) => ( { target, label, value: read( target ) } ) ), true );
	add( 'timeline_sources', 'List the motion that can be placed on the timeline: shared actions, and captured or imported clips with the object that owns each.', {}, [], () => {

		const { actions, captured } = editor.timeline.sources();
		return { actions: actions.map( ( { id, name } ) => ( { id, name } ) ), captured: captured.map( ( { object, clip } ) => ( { object: object.uuid, objectName: object.name, clip: clip.uuid, name: clip.name, duration: clip.duration } ) ) };

	}, true );
	add( 'timeline_add_strip', 'Place an action, a captured clip, or a new empty strip on the timeline. Give action, or animation { object, clip }, or neither. One source can be placed many times, for example on several figures with different start, scale and mirror. Supports undo.', {
		action: str, animation: { type: 'object', required: [ 'object', 'clip' ], properties: { object: str, clip: str } }, ...settings
	}, [], ( { action, animation, duration, ...rest } ) => editor.timeline.edit( 'Add strip', doc => {

		const id = MathUtils.generateUUID();
		if ( ! action && ! animation ) {

			doc.clips.push( { id, name: 'Strip', start: 0, duration: 3, tracks: [] } );
			return editStrip( doc, id, { ...rest, ...( duration ? { duration } : {} ) } );

		}
		const clip = animation && editor.objectByUuid( animation.object )?.animations.find( clip => clip.uuid === animation.clip );
		if ( animation && ! clip ) throw new Error( 'Captured clip was not found.' );
		addStrip( doc, { id, action, animation, duration: clip?.duration, ...rest, name: rest.name ?? clip?.name } );
		return duration ? editStrip( doc, id, { duration } ) : doc.clips.at( - 1 );

	} ) );
	add( 'timeline_edit_strip', 'Change a strip: move, retime, repeat, reverse, mirror, blend, hold, fade, mute, or play it on another rig. Supports undo.', { id: str, ...settings }, [ 'id' ],
		( { id, ...patch } ) => editor.timeline.edit( 'Edit strip', doc => editStrip( doc, id, patch ) ) );
	add( 'timeline_edit_clip', 'Duplicate, split, or trim a strip at a time in seconds; duplicateLinked shares the keys with the copy; storeAction moves its keys into a shared action; makeSingleUser gives it its own copy; delete removes it. time is needed for all but the last three. Supports undo.', {
		id: str, operation: { type: 'string', enum: [ 'duplicate', 'duplicateLinked', 'split', 'trimStart', 'trimEnd', 'storeAction', 'makeSingleUser', 'delete' ] }, time: number( 'Scene seconds', { minimum: 0 } )
	}, [ 'id', 'operation' ], ( { id, operation, time } ) => {

		const run = {
			duplicateLinked: doc => duplicateLinked( doc, id, { id: MathUtils.generateUUID(), actionId: MathUtils.generateUUID(), start: time } ),
			storeAction: doc => makeAction( doc, id, MathUtils.generateUUID() ),
			makeSingleUser: doc => unlinkAction( doc, id ),
			delete: doc => {

				if ( ! doc.clips.some( clip => clip.id === id ) ) throw new Error( 'Timeline clip was not found.' );
				doc.clips = doc.clips.filter( clip => clip.id !== id );
				return { deleted: id };

			}
		}[ operation ];
		return run ? editor.timeline.edit( 'Edit strip', run ) : editor.timeline.editClip( id, operation, time );

	} );
	add( 'timeline_chain_strips', 'Play strips one after another, in order of their start. Strips of the same figure overlap and cross-fade, and each is moved and turned on the floor (moveX, moveZ, turn) to carry on from where the one before it is. Returns the strips that changed. Supports undo.', {
		strips: { type: 'array', items: str, minItems: 2 }, overlap: number( 'Seconds of cross-fade. Default 0.5', { minimum: 0 } ), align: { type: 'boolean', description: 'Match place and facing. Default true' }
	}, [ 'strips' ], ( { strips, ...options } ) => editor.timeline.chain( strips, options ).map( summary ) );
	add( 'timeline_plant_feet', 'Stop the feet of a figure from sliding while they are on the floor, above all where strips cross-fade. Finds the steps in each strip and writes leg corrections on a strip of their own above, leaving the motion as it is. Run it again after moving or editing the strips; it replaces its earlier result. Needs a figure with two arms and two legs. Returns the steps found and how far the feet slid before and after, in world units. Supports undo.', {
		strips: { type: 'array', items: str, minItems: 1, description: 'The strips to cover, from the start of the first to the end of the last' }, limit: number( 'Farthest a foot may be moved, as a share of the leg. Default 0.25', { minimum: 0, maximum: 1 } )
	}, [ 'strips' ], ( { strips, ...options } ) => {

		const planted = editor.timeline.plant( strips, options );
		if ( ! planted.length ) throw new Error( 'These strips move no figure with an armature.' );
		return planted.map( ( { object, strip, steps, slide } ) => ( { object, strip: strip?.id, steps, slide } ) );

	} );
	add( 'timeline_refine_keys', 'Smooth, exaggerate, relax or simplify keyframes: every key of the given strips, or only those on some targets or between two scene times. smooth pulls keys toward the average around them, exaggerate pushes them away from it, relax evens the speed along the path between them, and simplify removes keys that straight interpolation recreates, or with round, that smooth curves do. Captured motion needs timeline_bake_strip first. Supports undo.', {
		strips: { type: 'array', items: str, minItems: 1 }, targets: { type: 'array', items: target }, from: number( 'First scene second to include' ), to: number( 'Last scene second to include' ),
		operation: { type: 'string', enum: [ 'smooth', 'exaggerate', 'relax', 'simplify' ] }, round: flag, amount: number( 'smooth and relax: 0 to 1, default 0.5. exaggerate: 0.25 makes departures from the average a quarter larger, the default', { minimum: 0 } ),
		size: number( 'Seconds on each side to average over. Default 0.25 to smooth and 1 to exaggerate', { exclusiveMinimum: 0 } ),
		angle: number( 'simplify: largest rotation error in degrees. Default 1', { minimum: 0 } ), distance: number( 'simplify: largest other error, as a share of how far the channel moves. Default 0.01', { minimum: 0 } )
	}, [ 'strips', 'operation' ], ( { strips, targets, from, to, operation, amount, size, angle, distance, round } ) => editor.timeline.edit( operation[ 0 ].toUpperCase() + operation.slice( 1 ) + ' keyframes', doc => {

		const keys = findKeys( doc, { strips, channels: targets?.map( targetId ), from, to } ), span = keySpan( doc, keys );
		if ( ! span ) throw new Error( 'No keyframes match. Captured motion has none until timeline_bake_strip turns it into keys.' );
		if ( operation === 'simplify' ) return { before: span.count, after: keySpan( doc, simplifyKeys( doc, keys, { angle, distance, round } ) ).count };
		if ( operation === 'relax' ) relaxKeys( doc, keys, { amount } );
		else smoothKeys( doc, keys, operation === 'smooth' ? { amount, size } : { amount: - ( amount ?? .25 ), size: size ?? 1 } );
		return { changed: span.count };

	} ) );
	add( 'timeline_loop_strips', 'Make strips repeat without a jump: every keyed channel, rotations included, ends as it begins, in value and speed. end moves the end to the start, start the start to the end, middle both halfway, and mirror adds the motion again backwards. Captured motion needs timeline_bake_strip first. Supports undo.', {
		strips: { type: 'array', items: str, minItems: 1 }, mode: { type: 'string', enum: LOOP_MODES }, blend: number( 'Seconds of recorded motion that bend to meet the other end. Default 1', { exclusiveMinimum: 0 } )
	}, [ 'strips' ], ( { strips, mode, blend } ) => editor.timeline.edit( 'Loop seamlessly', doc => ( { channels: loopStrips( doc, strips, { mode, blend } ) } ) ) );
	add( 'timeline_edit_track', 'Name, mute or solo a track (layer). While any track is solo, only solo tracks play. Supports undo.', {
		layer: { type: 'integer' }, name: str, mute: flag, solo: flag
	}, [ 'layer' ], ( { layer, ...patch } ) => editor.timeline.edit( 'Edit track', doc => editTrack( doc, layer, patch ) ) );
	add( 'timeline_set_keys', 'Write keyframes for one parameter on a strip, at scene seconds inside the strip. On a strip whose blending is not replace, values are offsets. replace clears the channel first. Supports undo.', {
		strip: str, target, replace: flag,
		keys: { type: 'array', items: { type: 'object', required: [ 'time', 'value' ], properties: { time: number( 'Scene seconds' ), value: { description: 'Same shape as the current value' }, interpolation: { type: 'string', enum: INTERPOLATIONS } } } }
	}, [ 'strip', 'target', 'keys' ], ( { strip, target, keys, replace } ) => {

		const example = read( target );
		if ( example === undefined ) throw new Error( 'This target cannot be animated.' );
		return editor.timeline.edit( 'Set keyframes', doc => setKeys( doc, strip, { target, keys, replace, example } ) );

	} );
	add( 'timeline_edit_keys', 'Change many keyframes at once: every key of the given strips, or only those on some targets or between two scene times. scale stretches around pivot, then offset moves; both take scene seconds. interpolation and type restyle them; delete removes them. Keys replace others they land on. Supports undo.', {
		strips: { type: 'array', items: str, minItems: 1 }, targets: { type: 'array', items: target }, from: number( 'First scene second to include' ), to: number( 'Last scene second to include' ),
		offset: number( 'Seconds to move by' ), scale: number( 'Stretch factor', { minimum: 0 } ), pivot: number( 'Scene seconds that stay put while scaling. Default: the first chosen key' ),
		interpolation: { type: 'string', enum: INTERPOLATIONS }, easing: { type: 'string', enum: EASING_DIRECTIONS, description: 'Which end the named easing curves act on' },
		handles: { type: 'string', enum: HANDLE_TYPES, description: 'Handles of Bézier keys. auto follows the neighboring keys without overshooting.' }, type: { type: 'string', enum: KEY_TYPES }, delete: flag
	}, [ 'strips' ], ( { strips, targets, from, to, offset, scale, pivot, interpolation, easing, handles, type, delete: remove } ) => editor.timeline.edit( remove ? 'Delete keyframes' : 'Edit keyframes', doc => {

		let keys = findKeys( doc, { strips, channels: targets?.map( targetId ), from, to } );
		const span = keySpan( doc, keys );
		if ( ! span ) throw new Error( 'No keyframes match. Captured motion has none until timeline_bake_strip turns it into keys.' );
		if ( remove ) deleteKeys( doc, keys );
		else {

			if ( interpolation || easing || handles || type ) setKeyStyle( doc, keys, { interpolation, easing, handles, type } );
			if ( offset || scale !== undefined ) keys = moveKeys( doc, keys, { offset, scale, pivot: pivot ?? span.start } );

		}
		return { changed: span.count, ...( remove ? {} : keySpan( doc, keys ) ) };

	} ) );
	add( 'timeline_set_modifiers', 'Replace the curve modifiers on one keyed channel of a strip; an empty list removes them. cycles repeats the keys past their ends (offset carries on from where each cycle ended), noise adds repeatable random motion in the channel\'s unit or in degrees for rotations, stepped holds each value for step seconds. The keys stay as they are. Supports undo.', {
		strip: str, target, modifiers: { type: 'array', items: { type: 'object', required: [ 'type' ], properties: { type: { type: 'string', enum: Object.keys( MODIFIERS ) }, mute: flag, mode: { type: 'string', enum: [ 'repeat', 'offset', 'mirror' ] }, before: flag, after: flag,
			strength: number( 'noise amount' ), size: number( 'noise: seconds between changes', { exclusiveMinimum: 0 } ), seed: { type: 'integer' }, step: number( 'stepped: seconds', { exclusiveMinimum: 0 } ) } } }
	}, [ 'strip', 'target', 'modifiers' ], ( { strip, target, modifiers } ) => editor.timeline.edit( 'Edit curve modifiers', doc => setModifiers( doc, strip, targetId( target ), modifiers ).modifiers ?? [] ) );
	add( 'timeline_bake_strip', 'Turn a strip of captured motion into editable keyframes, leaving out samples that straight interpolation recreates. Bones become channels relative to the rest pose. The strip must use replace blending. Supports undo.', {
		id: str, angle: number( 'Largest rotation error per bone in degrees. Default 0.25', { minimum: 0 } ), distance: number( 'Largest position or scale error, as a share of how far the channel moves. Default 0.002', { minimum: 0 } )
	}, [ 'id' ], ( { id, angle, distance } ) => editor.timeline.edit( 'Bake strip to keys', doc => {

		const source = doc.clips.find( clip => clip.id === id )?.animation, owner = source && editor.objectByUuid( source.object );
		const animation = owner?.animations.find( item => item.uuid === source.clip );
		if ( ! animation ) throw new Error( 'This strip plays no captured motion.' );
		const { tracks, skipped } = bakeAnimation( owner, animation, { angle, distance } );
		bakeStrip( doc, id, tracks );
		return { channels: tracks.length, keys: tracks.reduce( ( sum, track ) => sum + track.keys.length, 0 ), skipped };

	} ) );
	add( 'timeline_set_markers', 'Replace the timeline markers. A marker with a camera uuid cuts to that camera. Supports undo.', {
		markers: { type: 'array', items: { type: 'object', required: [ 'frame', 'name' ], properties: { id: str, frame: { type: 'integer', minimum: 0 }, name: str, camera: str } } }
	}, [ 'markers' ], ( { markers } ) => editor.timeline.edit( 'Set markers', doc => {

		doc.markers = markers.map( ( { id, frame, name, camera } ) => ( { id: id ?? MathUtils.generateUUID(), frame, name, ...( camera ? { camera } : {} ) } ) );
		return doc.markers;

	} ) );
	add( 'timeline_trace', 'Read the path of objects or bones through the timeline without moving the playhead: world positions at even steps, distance traveled, and top speed. For a whole figure, give its rig, and its hips or other traveling bone is followed. Drivers, constraints, IK and physics are left out.', {
		objects: { type: 'array', items: str, minItems: 1, description: 'Object or bone uuids' }, from: number( 'Scene seconds', { minimum: 0 } ), to: number( 'Scene seconds', { minimum: 0 } ), step: number( 'Seconds between samples. Default 0.25', { exclusiveMinimum: 0 } )
	}, [ 'objects', 'from', 'to' ], ( { objects, from, to, step = .25 } ) => {

		const { trace } = editor.timeline, { fps } = timelineData( editor.scene ), stride = Math.max( 1, Math.round( step * fps ) );
		if ( ! ( to > from ) || ( to - from ) * fps / stride * objects.length > 5000 ) throw new Error( 'Choose a range of at most 5000 samples, with to after from.' );
		return objects.map( uuid => {

			const object = editor.objectByUuid( uuid );
			if ( ! object ) throw new Error( `Object ${ uuid } was not found.` );
			const node = object.isBone ? object : trace.traveler( object ), flat = trace.path( node, Math.round( from * fps ), Math.round( to * fps ), stride );
			const positions = Array.from( { length: flat.length / 3 }, ( _, i ) => flat.slice( i * 3, i * 3 + 3 ).map( value => Math.round( value * 1e4 ) / 1e4 ) );
			const legs = positions.slice( 1 ).map( ( place, i ) => Math.hypot( ...place.map( ( value, axis ) => value - positions[ i ][ axis ] ) ) );
			return { object: uuid, follows: node.name || node.type, step: stride / fps, distance: legs.reduce( ( sum, leg ) => sum + leg, 0 ), topSpeed: legs.reduce( ( top, leg ) => Math.max( top, leg ), 0 ) * fps / stride, positions };

		} );

	}, true );
	add( 'timeline_set_tempo', 'Set the timeline\'s tempo and time signature, for its bars ruler, snapping and the songs that play with it. null leaves one to the song. Supports undo.', {
		tempo: { type: [ 'number', 'null' ], minimum: 20, maximum: 400, description: 'Quarter notes a minute' }, signature: { type: [ 'string', 'null' ], description: 'Such as 4/4 or 6/8' }
	}, [], patch => {

		editor.timeline.setMeter( Object.fromEntries( [ 'tempo', 'signature' ].filter( key => key in patch ).map( key => [ key, patch[ key ] ?? undefined ] ) ) );
		return editor.timeline.meter;

	} );
	add( 'timeline_seek', 'Move the playhead to a time in seconds and show the scene there.', { time: number( 'Scene seconds', { minimum: 0 } ) }, [ 'time' ], ( { time } ) => {

		editor.timeline.seek( time );
		return { playhead: editor.timeline.time };

	} );

}
