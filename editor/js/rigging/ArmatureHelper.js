import * as THREE from 'three';
import {
	BufferGeometry, Float32BufferAttribute, Line, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, OctahedronGeometry, Vector3
} from 'three';
import { boneVisibleInCollections } from './BoneCollections.js';
import { armatureOf } from './Armature.js?v=armature-apply';
import { boneDeformSettings } from './BoneEnvelopes.js';
import { bendFrames, bendHandles } from './BendyBones.js';

const head = [ 0, 0, 0 ];
const tail = [ 0, 1, 0 ];
const crossSection = [ [ .14, .25, 0 ], [ 0, .25, .14 ], [ - .14, .25, 0 ], [ 0, .25, - .14 ] ];
const lines = crossSection.flatMap( ( point, i ) => [ ...head, ...point, ...point, ...tail, ...point, ...crossSection[ ( i + 1 ) % 4 ] ] );

function envelopeGuide( headRadius, tailRadius ) {

	const positions = [];
	const slices = 24;
	const point = ( radius, y, angle ) => [ radius * Math.cos( angle ), y, radius * Math.sin( angle ) ];
	for ( let i = 0; i < slices; i ++ ) {

		const a = i / slices * Math.PI * 2, b = ( i + 1 ) / slices * Math.PI * 2;
		for ( const [ radius, y ] of [ [ headRadius, 0 ], [ tailRadius, 1 ] ] ) {

			positions.push( ...point( radius, y, a ), ...point( radius, y, b ) );

		}
		if ( i % 6 !== 0 ) continue;
		positions.push( ...point( headRadius, 0, a ), ...point( tailRadius, 1, a ) );
		for ( const [ radius, y, sign ] of [ [ headRadius, 0, - 1 ], [ tailRadius, 1, 1 ] ] ) {

			const meridian = angle => point( radius * Math.cos( angle ), y + sign * radius * Math.sin( angle ), a );
			for ( let step = 0; step < 6; step ++ ) {

				positions.push( ...meridian( step * Math.PI / 12 ), ...meridian( ( step + 1 ) * Math.PI / 12 ) );

			}

		}

	}
	return new BufferGeometry().setAttribute( 'position', new Float32BufferAttribute( positions, 3 ) );

}

export function createBoneHelper( editor, bone ) {

	const geometry = new BufferGeometry();
	geometry.setAttribute( 'position', new Float32BufferAttribute( lines, 3 ) );
	const material = new LineBasicMaterial( { color: 0xaeb8c8, depthTest: false, toneMapped: false } );
	const helper = new LineSegments( geometry, material );
	helper.type = 'ArmatureBoneHelper';
	helper.isSkeletonHelper = true;
	helper.matrixAutoUpdate = false;
	helper.frustumCulled = false;
	helper.renderOrder = 3;
	helper.userData.object = bone;

	const point = new Vector3();
	const hitGeometry = new OctahedronGeometry( 1 );
	const hitPositions = hitGeometry.attributes.position;
	for ( let index = 0; index < hitPositions.count; index ++ ) {

		point.fromBufferAttribute( hitPositions, index );
		hitPositions.setXYZ( index, point.x * .17, .25 + point.y * ( point.y > 0 ? .75 : .25 ), point.z * .17 );

	}
	const picker = new Mesh( hitGeometry, new MeshBasicMaterial( { visible: false } ) );
	picker.name = 'picker';
	picker.userData.object = bone;
	helper.add( picker );
	const jointGeometry = new OctahedronGeometry( .045 );
	const joints = [ 'head', 'tail' ].map( ( part, index ) => {

		const marker = new Mesh( jointGeometry, new MeshBasicMaterial( { depthTest: false, toneMapped: false } ) );
		marker.position.y = index;
		marker.renderOrder = 4;
		marker.visible = false;
		helper.add( marker );
		return { marker, part };

	} );

	const update = helper.updateMatrixWorld;
	const scale = new Vector3();
	let guides, guideRest;
	let bendGuide;
	helper.updateMatrixWorld = function ( force ) {

		bone.updateWorldMatrix( true, false );
		const workspace = editor.viewTools?.armature;
		const editing = workspace?.editing && workspace.rig.getObjectById( bone.id );
		const rest = editing ? workspace.restFor( bone ) : bone.userData.armatureBone;
		this.matrix.copy( bone.matrixWorld ).scale( scale.setScalar( rest.length ) );
		this.matrixWorldNeedsUpdate = true;
		this.material.color.setHex( editor.selected === bone ? 0x65b5ff : editor.selector.selection.includes( bone ) ? 0x4089c1 : 0xaeb8c8 );
		const visible = helper.visible && editor.selector.selection.includes( bone ) && rest.deform !== false &&
			armatureOf( bone )?.userData.armature.showBoneEnvelopes;
		if ( visible && guideRest !== rest ) {

			const { headRadius, tailRadius, distance } = boneDeformSettings( rest );
			guides ??= [ .8, .38 ].map( opacity => {

				const line = new LineSegments( new BufferGeometry(), new LineBasicMaterial( { color: 0x65b5ff, transparent: true, opacity, depthTest: false } ) );
				line.renderOrder = 3;
				line.frustumCulled = false;
				helper.add( line );
				return line;

			} );
			[ 0, distance ].forEach( ( extra, index ) => {

				guides[ index ].geometry.dispose();
				guides[ index ].geometry = envelopeGuide( ( headRadius + extra ) / rest.length, ( tailRadius + extra ) / rest.length );

			} );
			guideRest = rest;

		}
		for ( const guide of guides ?? [] ) guide.visible = !! visible;
		if ( helper.visible && rest.bend?.segments > 1 && editor.selector.selection.includes( bone ) ) {

			const handles = bendHandles( bone );
			for ( const handle of handles ) handle?.updateWorldMatrix( true, false );
			const frames = bendFrames( THREE, rest, editing ? null : bone.userData.armatureBendPose, bone.matrixWorld,
				...handles.map( handle => handle?.matrixWorld ) );
			if ( frames ) {

				if ( ! bendGuide ) {

					const curve = new BufferGeometry().setAttribute( 'position', new Float32BufferAttribute( new Float32Array( 33 * 3 ), 3 ) );
					bendGuide = new Line( curve, new LineBasicMaterial( { color: 0x81e8d6, depthTest: false, toneMapped: false } ) );
					bendGuide.frustumCulled = false;
					bendGuide.renderOrder = 4;
					helper.add( bendGuide );

				}
				const positions = bendGuide.geometry.attributes.position;
				frames.forEach( ( frame, index ) => {

					point.setFromMatrixPosition( frame ).divideScalar( rest.length );
					positions.setXYZ( index, point.x, point.y, point.z );

				} );
				positions.needsUpdate = true;
				bendGuide.geometry.setDrawRange( 0, frames.length );

			}
			if ( bendGuide ) bendGuide.visible = !! frames;

		} else if ( bendGuide ) bendGuide.visible = false;
		for ( const { marker, part } of joints ) {

			marker.visible = !! editing && ( part === 'tail' || ! rest.connected || ! boneVisibleInCollections( bone.parent ) );
			const active = editing && editor.selector.selection.includes( bone ) && ( workspace.part === 'body' || workspace.part === part );
			marker.material.color.setHex( active ? 0x65b5ff : 0xaeb8c8 );

		}
		update.call( this, force );

	};
	helper.dispose = () => {

		geometry.dispose();
		material.dispose();
		hitGeometry.dispose();
		picker.material.dispose();
		jointGeometry.dispose();
		for ( const { marker } of joints ) marker.material.dispose();
		for ( const guide of guides ?? [] ) {

			guide.geometry.dispose();
			guide.material.dispose();

		}
		bendGuide?.geometry.dispose();
		bendGuide?.material.dispose();

	};
	return helper;

}
