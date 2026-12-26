import * as THREE from 'three';
import { physicsJointSettings } from '../../../engine/rigging/ArmaturePhysicsConfig.js';

const ROOM = 160; // line segments
const X = new THREE.Vector3( 1, 0, 0 ), Z = new THREE.Vector3( 0, 0, 1 );

// Draws a joint for what it is: a hinge's circle and axis, a slider's rail, a
// spring's coil, a rope with its slack. ends() tells where it holds on while
// the scene is simulated. scale() is the size of a mark at a point.
export function createJointHelper( object, { ends = () => undefined, scale, selected = () => false } ) {

	const helper = new THREE.LineSegments( new THREE.BufferGeometry().setAttribute( 'position', new THREE.Float32BufferAttribute( new Float32Array( ROOM * 6 ), 3 ) ),
		new THREE.LineBasicMaterial( { depthTest: false, toneMapped: false } ) );
	helper.matrixAutoUpdate = false;
	helper.frustumCulled = false;
	helper.renderOrder = 3;
	helper.userData.object = object;
	const { position } = helper.geometry.attributes;
	let used = 0;
	const line = ( a, b ) => {

		if ( used >= ROOM ) return;
		a.toArray( position.array, used * 6 );
		b.toArray( position.array, used * 6 + 3 );
		used ++;

	};
	const path = ( count, point ) => { for ( let i = 0; i < count; i ++ ) line( point( i / count ), point( ( i + 1 ) / count ) ); };

	const update = helper.updateMatrixWorld;
	helper.updateMatrixWorld = function ( force ) {

		used = 0;
		const settings = physicsJointSettings( object.userData.physicsJoint );
		if ( settings ) shape( settings );
		helper.geometry.setDrawRange( 0, used * 2 );
		position.needsUpdate = true;
		helper.material.color.set( selected() ? 0xff8c1a : settings?.a ? 0x6fd0c0 : 0x808a94 );
		update.call( helper, force );

	};

	function shape( settings ) {

		object.updateWorldMatrix( true, false );
		const near = new THREE.Vector3(), turn = new THREE.Quaternion();
		object.matrixWorld.decompose( near, turn, new THREE.Vector3() );
		let far = new THREE.Vector3().fromArray( settings.end ).applyMatrix4( object.matrixWorld );
		const now = ends( object );
		if ( now ) {

			near.copy( now.near );
			far = now.far;
			turn.premultiply( now.turn );

		}
		const size = scale( near ), at = ( x, y, z ) => new THREE.Vector3( x, y, z ).multiplyScalar( size ).applyQuaternion( turn ).add( near );
		const picker = helper.children[ 0 ];
		if ( picker ) {

			picker.position.copy( near );
			picker.scale.setScalar( size * .5 );

		}
		const { type } = settings;
		if ( type === 'hinge' ) {

			path( 24, u => at( Math.cos( u * 2 * Math.PI ), Math.sin( u * 2 * Math.PI ), 0 ) );
			line( at( 0, 0, - 1.4 ), at( 0, 0, 1.4 ) );
			if ( settings.motor === 'speed' ) {

				const side = Math.sign( settings.speed ) || 1, arc = u => side * u * 1.5 * Math.PI;
				path( 18, u => at( Math.cos( arc( u ) ) * 1.5, Math.sin( arc( u ) ) * 1.5, 0 ) );
				const tip = arc( 1 ), back = tip - side * .35;
				for ( const r of [ 1.2, 1.8 ] ) line( at( Math.cos( tip ) * 1.5, Math.sin( tip ) * 1.5, 0 ), at( Math.cos( back ) * r, Math.sin( back ) * r, 0 ) );

			}

		} else if ( type === 'ball' ) {

			for ( let axis = 0; axis < 3; axis ++ ) path( 20, u => at( ...[ 0, 1, 2 ].map( i => i === axis ? 0 : i === ( axis + 1 ) % 3 ? Math.cos( u * 2 * Math.PI ) : Math.sin( u * 2 * Math.PI ) ) ) );

		} else if ( type === 'weld' ) {

			for ( const [ a, b ] of [ [ 1, 1 ], [ 1, - 1 ] ] ) line( at( a * .8, b * .8, 0 ), at( - a * .8, - b * .8, 0 ) );
			line( at( 0, 0, .8 ), at( 0, 0, - .8 ) );

		} else if ( type === 'slider' ) {

			// The rail stays with what holds it.
			const along = X.clone().applyQuaternion( object.getWorldQuaternion( new THREE.Quaternion() ) );
			const across = Z.clone().applyQuaternion( object.getWorldQuaternion( new THREE.Quaternion() ) ).cross( along ).multiplyScalar( size );
			const [ min, max ] = settings.limits ? [ settings.min, settings.max ] : [ - 6 * size, 6 * size ];
			const a = far.clone().addScaledVector( along, min ), b = far.clone().addScaledVector( along, max );
			line( a, b );
			if ( settings.limits ) for ( const point of [ a, b ] ) line( point.clone().add( across ), point.clone().sub( across ) );
			path( 4, u => at( ...[ Math.cos( u * 2 * Math.PI ), Math.sin( u * 2 * Math.PI ), 0 ].map( value => value * .6 ) ) );

		} else {

			const between = far.clone().sub( near ), distance = between.length();
			if ( type === 'rope' ) {

				// Slack hangs down: a parabola of about the rope's length.
				const length = settings.length || distance, sag = Math.sqrt( Math.max( 0, length * length - distance * distance ) * 3 / 16 );
				path( 32, u => near.clone().addScaledVector( between, u ).add( new THREE.Vector3( 0, - 4 * sag * u * ( 1 - u ), 0 ) ) );

			} else {

				const side = new THREE.Vector3( 0, 1, 0 ).cross( between );
				if ( side.lengthSq() < 1e-6 * distance * distance ) side.set( 1, 0, 0 ).cross( between );
				side.normalize();
				const up = between.clone().normalize().cross( side ), width = size * .6;
				path( 120, u => {

					const wide = width * Math.min( 1, u * 10, ( 1 - u ) * 10 ), angle = u * 2 * Math.PI * 10;
					return near.clone().addScaledVector( between, u ).addScaledVector( side, Math.cos( angle ) * wide ).addScaledVector( up, Math.sin( angle ) * wide );

				} );

			}
			for ( const point of [ near, far ] ) for ( let axis = 0; axis < 3; axis ++ ) {

				const tick = new THREE.Vector3().setComponent( axis, size * .3 );
				line( point.clone().add( tick ), point.clone().sub( tick ) );

			}

		}

	}

	helper.update = () => helper.updateMatrixWorld( true );
	helper.dispose = () => { helper.geometry.dispose(); helper.material.dispose(); };
	return helper;

}
