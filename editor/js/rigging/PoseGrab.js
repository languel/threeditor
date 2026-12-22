import * as THREE from 'three';
import { modelButton, modelField } from '../modeling/ModelControls.js?v=asset-picker-glyphs';
import { hasRestriction } from '../../../engine/scene/ObjectRestrictions.js';
import { armatureBones } from '../../../engine/rigging/Armature.js';
import { withArmaturePose } from '../../../engine/rigging/ArmaturePose.js';
import { beginBodyPose, correctionReach, posePins, saveCorrectedMotion, setPosePins, togglePosePins } from './BodyPoseTools.js?v=motion-layers';

const dragDistance = 3;

// Pose Mode: drag a joint and the rest of the figure follows.
export class PoseGrab {

	constructor( view ) {

		this.view = view;
		this.editor = view.editor;
		this.drag = null;
		window.addEventListener( 'keydown', event => {

			if ( ! this.drag || event.key !== 'Escape' ) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			this.finish( false );

		}, true );
		for ( const name of [ 'startPlayer', 'editorCleared', 'projectLoaded', 'viewportCameraChanged' ] ) this.editor.signals[ name ].add( () => this.finish( false ) );

	}

	get enabled() { return this.view.armature.mode === 'pose' && this.editor.config.getKey( 'settings/poseGrab' ) !== false; }

	buildControls( parent ) {

		const { editor, view } = this;
		const { armature } = view;
		const setting = ( label, glyph, key, title ) => {

			const field = modelField( parent, label, glyph, 'checkbox', editor.config.getKey( key ) !== false );
			field.title = title;
			field.onchange = () => editor.config.setKey( key, field.checked );

		};
		setting( 'Grab Joints', 'toolSelect', 'settings/poseGrab', 'Drag a joint in the viewport and the body follows. Hold Alt while dragging to move toward or away from you.' );
		setting( 'Joint Limits', 'rotate', 'settings/poseLimits', 'Stop shoulders, hips, wrists, ankles and the head where a body would.' );
		modelButton( parent, 'Pin or Unpin Hand or Foot', 'uvPin', () => view.run( () => togglePosePins( editor, armature.rig, armature.selectedBones ) ) );
		if ( posePins( armature.rig ).length ) modelButton( parent, 'Clear Pins', 'delete', () => view.run( () => setPosePins( editor, armature.rig, [] ) ) );

		setting( 'Correct Motion', 'layers', 'settings/poseCorrections', 'Over captured or keyed motion, keep each drag as a correction on a strip above it.' );
		const reach = modelField( parent, 'Correction Reach', 'timelineSnap', 'number', Number.isFinite( correctionReach( editor ) ) ? correctionReach( editor ) : 0 );
		Object.assign( reach, { min: 0, step: .1, title: 'Seconds a correction eases in and out. 0 covers the whole take.' } );
		reach.onchange = () => {

			if ( reach.valueAsNumber >= 0 ) editor.config.setKey( 'settings/correctionReach', reach.valueAsNumber );

		};
		modelButton( parent, 'Save Corrected Motion as Clip', 'save', () => view.run( () => saveCorrectedMotion( editor, armature.rig ) ) );

	}

	// The nearest joint under the pointer. A bone's far end stands for the next bone's joint when it has one.
	pick( rect, camera, x, y ) {

		const { armature } = this.view, { rig } = armature;
		const cursor = new THREE.Vector2( x, y );
		const project = point => {

			const screen = point.project( camera );
			return screen.z >= - 1 && screen.z <= 1 ? new THREE.Vector2( rect.left + ( screen.x + 1 ) * rect.width / 2, rect.top + ( 1 - screen.y ) * rect.height / 2 ) : null;

		};
		let best, closest = 12;
		for ( const bone of armatureBones( rig ) ) {

			if ( ! bone.userData.armatureBone || ! armature.selectable( bone ) || hasRestriction( bone, 'locked' ) || hasRestriction( bone, 'disabled' ) ) continue;
			const { length } = bone.userData.armatureBone;
			const head = project( bone.getWorldPosition( new THREE.Vector3() ) ), tail = project( bone.localToWorld( new THREE.Vector3( 0, length, 0 ) ) );
			if ( ! head || ! tail ) continue;
			const line = tail.clone().sub( head ), size = line.lengthSq();
			const along = size ? THREE.MathUtils.clamp( cursor.clone().sub( head ).dot( line ) / size, 0, 1 ) : 0;
			const distance = cursor.distanceTo( head.clone().addScaledVector( line, along ) );
			// Where bones meet, the one that starts there wins.
			if ( distance + along * 2 >= closest ) continue;
			closest = distance + along * 2;
			best = { bone, part: along > .5 ? 'tail' : 'head' };

		}
		if ( best?.part !== 'tail' ) return best;
		const { bone } = best;
		const next = bone.children.find( child => child.isBone && child.userData.armatureBone && armature.selectable( child ) &&
			Math.hypot( child.position.x, child.position.z ) < bone.userData.armatureBone.length * .05 && child.position.y > bone.userData.armatureBone.length * .9 );
		return { ...best, handle: next && { bone: next, part: 'head' } };

	}

	/** Returns whether a joint took the press. Anything else is left to selection and navigation. */
	pointerDown( event ) {

		if ( ! this.enabled || this.drag || event.button !== 0 || event.shiftKey || event.ctrlKey || event.altKey || event.target !== this.editor.renderer?.domElement ||
			this.editor.modalTransform?.active || this.editor.flyControls?.active || this.editor.editWorkspace?.exclusive || this.editor.streams.playing || this.editor.timeline?.playing ) return false;
		const frame = this.view.layout.at( event.clientX, event.clientY );
		if ( ! frame ) return false;
		const rect = this.view.layout.clientRect( frame );
		const hit = withArmaturePose( THREE, this.editor.scene, () => this.pick( rect, frame.camera, event.clientX, event.clientY ) );
		if ( ! hit ) return false;
		event.preventDefault();
		event.stopImmediatePropagation();
		document.activeElement.blur?.();
		this.drag = { id: event.pointerId, canvas: event.target, camera: frame.camera, rect, hit, x: event.clientX, y: event.clientY };
		event.target.setPointerCapture( event.pointerId );
		return true;

	}

	pointerMove( event ) {

		const { drag, editor } = this;
		if ( drag?.id !== event.pointerId ) return;
		event.stopImmediatePropagation();
		if ( ! drag.pose ) {

			if ( Math.hypot( event.clientX - drag.x, event.clientY - drag.y ) < dragDistance ) return;
			this.view.armature.selectHit( { bone: drag.hit.bone, part: 'body' }, false );
			this.view.run( () => { drag.pose = beginBodyPose( editor, drag.hit.handle ?? drag.hit, { limits: editor.config.getKey( 'settings/poseLimits' ) !== false } ); } );
			if ( ! drag.pose ) return this.finish( false );
			drag.target = drag.pose.point();

		}
		const { camera, rect, target } = drag;
		const right = new THREE.Vector3().setFromMatrixColumn( camera.matrixWorld, 0 ), up = new THREE.Vector3().setFromMatrixColumn( camera.matrixWorld, 1 );
		const forward = camera.getWorldDirection( new THREE.Vector3() );
		const depth = target.clone().sub( camera.getWorldPosition( new THREE.Vector3() ) ).dot( forward );
		const unit = 2 / rect.height / camera.projectionMatrix.elements[ 5 ] * ( camera.isOrthographicCamera ? 1 : Math.max( depth, camera.near ) );
		target.addScaledVector( right, ( event.clientX - drag.x ) * unit ).addScaledVector( event.altKey ? forward : up, ( drag.y - event.clientY ) * unit );
		drag.x = event.clientX;
		drag.y = event.clientY;
		drag.pose.move( target );
		this.view.render();

	}

	pointerEnd( event ) {

		if ( this.drag?.id !== event.pointerId ) return;
		event.stopImmediatePropagation();
		// Capture can be lost before a quick release arrives. Keep what the user already sees.
		this.finish( event.type !== 'pointercancel' );

	}

	finish( accept ) {

		const { drag } = this;
		if ( ! drag ) return;
		this.drag = null;
		if ( drag.canvas.hasPointerCapture( drag.id ) ) drag.canvas.releasePointerCapture( drag.id );
		if ( ! drag.pose ) {

			if ( accept ) this.view.armature.selectHit( { bone: drag.hit.bone, part: 'body' }, false );

		} else if ( accept ) this.view.run( () => drag.pose.commit() );
		else drag.pose.cancel();
		this.view.render();

	}

}
