import * as THREE from 'three';
import { BVHLoader } from 'three/addons/loaders/BVHLoader.js';
import { AddObjectCommand } from '../commands/AddObjectCommand.js';
import { ConvertSkeletonCommand, skeletonState } from '../commands/ConvertSkeletonCommand.js';
import { MultiCmdsCommand } from '../commands/MultiCmdsCommand.js?v=user-data-section-2';
import { SetValueCommand } from '../commands/SetValueCommand.js';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { timelineData } from '../../../engine/animation/TimelineData.js';
import { armatureBones, isArmature } from '../../../engine/rigging/Armature.js';
import { armatureFromBVH, armatureFromSkeleton } from '../../../engine/rigging/SkeletonImport.js';
import { retargetMotion } from '../../../engine/rigging/Retarget.js';

function checkEditable( editor, object ) {

	if ( ! object || editor.objectByUuid( object.uuid ) !== object ) throw new Error( 'Choose an object in the scene.' );
	if ( editor.streams.playing || editor.modalTransform?.active || editor.viewTools?.armature.drag || hasRestriction( object, 'locked' ) || hasRestriction( object, 'disabled' ) ) {

		throw new Error( 'Finish the current operation and choose an editable object.' );

	}

}

function timelineCommand( editor, change ) {

	const timeline = structuredClone( timelineData( editor.scene ) );
	change( timeline );
	const command = new SetValueCommand( editor, editor.scene, 'userData', { ...editor.scene.userData, timeline } );
	command.updatable = false;
	return command;

}

function motionStrip( timeline, object, clip, start ) {

	const strip = {
		id: THREE.MathUtils.generateUUID(), name: clip.name || 'Motion', start,
		duration: Math.max( 1 / ( timeline.fps || 30 ), clip.duration ), tracks: [], animation: { object: object.uuid, clip: clip.uuid }
	};
	timeline.clips.push( strip );
	return strip;

}

// Show the new motion at the playhead instead of the rest pose.
const showMotion = editor => editor.timeline?.seek( editor.timeline.time );

const readBVH = ( text, options ) => armatureFromBVH( THREE, BVHLoader, text, { fps: 30, ...options } );

/** Add a BVH take as its own armature, with its clip on the timeline at the playhead. One undo step. */
export function importMotion( editor, text, options = {} ) {

	if ( editor.streams.playing ) throw new Error( 'Stop Play before importing motion.' );
	const { rig, clip, scale, height } = readBVH( text, options );
	const strip = timelineCommand( editor, timeline => motionStrip( timeline, rig, clip, editor.timeline?.time ?? 0 ) );
	editor.execute( new MultiCmdsCommand( editor, [ new AddObjectCommand( editor, rig ), strip ] ), 'Import Motion' );
	showMotion( editor );
	return { rig, clip, scale, height };

}

/** Objects under `root` that directly hold bones no armature tool has authored yet. */
export function plainSkeletons( root ) {

	const holders = [];
	root?.traverse( object => {

		if ( ! object.isBone && ! isArmature( object ) && object.children.some( child => child.isBone && ! child.userData.armatureBone ) ) holders.push( object );

	} );
	return holders;

}

/** Make the skeletons inside an imported model posable. The model keeps its look, clips and scripts. */
export function convertSkeleton( editor, object ) {

	checkEditable( editor, object );
	const holders = plainSkeletons( object );
	if ( ! holders.length ) throw new Error( 'Select an imported model with a skeleton.' );
	const bones = new Set( holders.flatMap( holder => holder.getObjectsByProperty( 'isBone', true ).map( bone => bone.uuid ).concat( holder.uuid ) ) );
	if ( timelineData( editor.scene ).clips.some( clip => ( clip.tracks || [] ).some( track => bones.has( track.target.object ) &&
		! ( holders.some( holder => holder.uuid === track.target.object ) && track.target.kind === 'object' ) ) ) ) {

		throw new Error( 'Remove this skeleton’s own timeline keys first. They were made for its old bone axes. Imported clips are fine.' );

	}
	// Clips usually sit on the model's root, above the object that holds the bones.
	let owner = object;
	for ( let parent = object; parent && parent !== editor.scene; parent = parent.parent ) if ( parent.animations.length ) owner = parent;
	const ids = new Map();
	const convert = () => {

		const before = skeletonState( owner );
		try {

			let clips = owner.animations;
			for ( const holder of holders ) clips = armatureFromSkeleton( THREE, holder, { clips } ).clips;
			owner.animations = clips.map( clip => {

				const next = clip.clone();
				next.uuid = THREE.MathUtils.generateUUID();
				ids.set( clip.uuid, next.uuid );
				return next;

			} );
			const userData = { ...owner.userData };
			delete userData.vrmRest; // Measured in the old bone axes. Pose tracking measures it again.
			owner.userData = userData;
			return new ConvertSkeletonCommand( editor, owner, before, skeletonState( owner ) );

		} catch ( error ) {

			new ConvertSkeletonCommand( editor, owner, before, before ).undo();
			throw error;

		}

	};
	const command = editor.timeline ? editor.timeline.withBase( convert ) : convert();
	const strips = timelineCommand( editor, timeline => {

		for ( const clip of timeline.clips ) if ( clip.animation && ids.has( clip.animation.clip ) ) clip.animation.clip = ids.get( clip.animation.clip );

	} );
	editor.history.execute( new MultiCmdsCommand( editor, [ command, strips ] ), 'Convert to Armature' );
	return holders;

}

/** Every clip that moves an armature's bones: `[ { rig, owner, clip } ]`. */
export function armatureMotions( scene ) {

	const motions = [];
	scene.traverse( rig => {

		if ( ! isArmature( rig ) ) return;
		const bones = armatureBones( rig );
		const names = new Set( bones.flatMap( bone => [ bone.uuid, bone.name ] ) );
		for ( let owner = rig; owner; owner = owner.parent ) for ( const clip of owner.animations ) {

			if ( clip.tracks.some( track => names.has( track.name.slice( 0, track.name.lastIndexOf( '.' ) ) ) ) ) motions.push( { rig, owner, clip } );

		}

	} );
	return motions;

}

function addMotion( editor, rig, clip, start, label ) {

	const animations = new SetValueCommand( editor, rig, 'animations', [ ...rig.animations, clip ] );
	animations.updatable = false;
	const strip = timelineCommand( editor, timeline => motionStrip( timeline, rig, clip, start ) );
	editor.execute( new MultiCmdsCommand( editor, [ animations, strip ] ), label );
	showMotion( editor );

}

/** Fit a clip from one armature to another and place it on the timeline. */
export function applyMotion( editor, source, clip, rig, { start, ...options } = {} ) {

	checkEditable( editor, rig );
	if ( ! isArmature( rig ) || ! isArmature( source ) ) throw new Error( 'Choose two armatures.' );
	const result = retargetMotion( THREE, source, clip, rig, options );
	const played = timelineData( editor.scene ).clips.find( strip => strip.animation?.clip === clip.uuid );
	addMotion( editor, rig, result.clip, start ?? played?.start ?? editor.timeline?.time ?? 0, 'Apply Motion' );
	return result;

}

/** Fit a BVH take straight onto an armature, without adding the performer's own skeleton. */
export function applyMotionFile( editor, text, rig, { scale, name, start, ...options } = {} ) {

	checkEditable( editor, rig );
	const source = readBVH( text, { scale, name, fps: options.fps } );
	const result = retargetMotion( THREE, source.rig, source.clip, rig, options );
	addMotion( editor, rig, result.clip, start ?? editor.timeline?.time ?? 0, 'Apply Motion' );
	return result;

}
