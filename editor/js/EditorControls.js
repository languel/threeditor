import * as THREE from 'three';

// Wheel, swipe and pinch zoom, as the natural logarithm of the change in distance.
const NOTCH = Math.log( 1.1 ); // one step of a mouse wheel
const NOTCH_INTERVAL = 50; // ms; a wheel that reports faster than this zooms no faster
const SWIPE = 0.002; // per pixel of a two-finger swipe
const PINCH = 0.0035; // per unit of a pinch; 0.01 would follow the fingers exactly
const GLIDE = 90; // ms; how long the view takes to cover most (63%) of the zoom still to come
const MAX_PENDING = 0.7; // the most zoom that can still be to come: about double or half the distance

class EditorControls extends THREE.EventDispatcher {

	constructor( object ) {

		super();

		// API

		this.enabled = true;
		this.center = new THREE.Vector3();
		this.panSpeed = 0.002;
		this.zoomSpeed = 0.1;
		this.zoomRate = () => 1; // the user's zoom speed, for every gesture that zooms
		this.rotationSpeed = 0.005;
		this.navigationMode = () => 'basic';
		this.emptySpaceDrag = () => this.navigationMode() === 'basic' ? 'orbit' : 'select';
		this.emulateThreeButton = () => false;
		this.canNavigate = () => true;
		this.canStartNavigation = () => true;
		this.navigationGesture = event => {

			if ( event.pointerType === 'touch' ) return null;
			const basic = this.navigationMode() === 'basic';
			const emulated = this.emulateThreeButton() && event.button === 0 && event.altKey;
			if ( event.button === 1 || emulated ) {

				if ( event.shiftKey ) return 'pan';
				if ( event.ctrlKey || event.metaKey || basic && ! emulated && this.emptySpaceDrag() === 'orbit' ) return 'zoom';
				return 'rotate';

			}
			return basic && event.button === 2 ? 'pan' : null;

		};

		// internals

		var scope = this;
		var vector = new THREE.Vector3();
		var delta = new THREE.Vector3();
		var box = new THREE.Box3();

		var STATE = { NONE: - 1, ROTATE: 0, ZOOM: 1, PAN: 2 };
		var state = STATE.NONE;

		var center = this.center;
		var position = new THREE.Vector3();
		var orientation = new THREE.Quaternion();
		var centers = new WeakMap( [ [ object, center ] ] );
		var pointer = new THREE.Vector2();
		var pointerOld = new THREE.Vector2();
		var spherical = new THREE.Spherical();
		var sphere = new THREE.Sphere();

		var pointers = [];
		var pointerPositions = {};
		let emulatedPress;

		var domElement = null;

		// events

		var changeEvent = { type: 'change' };

		this.setCamera = function ( camera ) {

			if ( object !== camera ) {

				state = STATE.NONE;
				stopGlide();

			}
			object = camera;
			center = this.center = this.getCenter( camera );

		};

		this.getCenter = function ( camera = object ) {

			if ( ! centers.has( camera ) ) {

				const pivot = camera.getWorldPosition( new THREE.Vector3() );
				pivot.addScaledVector( camera.getWorldDirection( new THREE.Vector3() ), 4 );
				centers.set( camera, pivot );

			}
			return centers.get( camera );

		};

		function setWorldPosition( point ) {

			object.position.copy( point );
			if ( object.parent ) object.parent.worldToLocal( object.position );
			object.updateWorldMatrix( true, false );

		}

		this.focus = function ( target ) {

			if ( ! scope.enabled || ! scope.canNavigate() || target === object ) return;
			stopGlide();
			var distance;

			if ( target instanceof THREE.Box3 ) box.copy( target );
			else box.setFromObject( target );

			if ( box.isEmpty() === false ) {

				box.getCenter( center );
				distance = Math.max( 0.1, box.getBoundingSphere( sphere ).radius );

			} else {

				// Focusing on an Group, AmbientLight, etc

				if ( ! target.matrixWorld ) return;
				center.setFromMatrixPosition( target.matrixWorld );
				distance = 0.1;

			}

			delta.set( 0, 0, 1 );
			delta.applyQuaternion( object.getWorldQuaternion( orientation ) );
			delta.multiplyScalar( distance * 4 );

			setWorldPosition( vector.copy( center ).add( delta ) );

			if ( object.isOrthographicCamera ) {

				object.zoom = ( object.top - object.bottom ) / ( distance * 2 );
				object.updateProjectionMatrix();

			}

			scope.dispatchEvent( changeEvent );

		};

		this.pan = function ( delta ) {

			if ( ! scope.enabled || ! scope.canNavigate() ) return;
			stopGlide();
			object.getWorldPosition( position );
			var distance = object.isOrthographicCamera
				? ( object.top - object.bottom ) / object.zoom
				: position.distanceTo( center );

			delta.multiplyScalar( distance * scope.panSpeed );
			delta.applyQuaternion( object.getWorldQuaternion( orientation ) );

			setWorldPosition( position.add( delta ) );
			center.add( delta );

			scope.dispatchEvent( changeEvent );

		};

		this.zoom = function ( delta ) {

			if ( ! scope.enabled || ! scope.canNavigate() ) return;
			if ( object.isOrthographicCamera ) {

				object.zoom = Math.max( 0.0001, object.zoom * Math.pow( 0.95, delta.z ) );
				object.updateProjectionMatrix();

			} else {

				object.getWorldPosition( position );
				var distance = position.distanceTo( center );

				delta.multiplyScalar( distance * scope.zoomSpeed );

				if ( delta.length() > distance ) return;

				delta.applyQuaternion( object.getWorldQuaternion( orientation ) );

				setWorldPosition( position.add( delta ) );

			}

			scope.dispatchEvent( changeEvent );

		};

		// Gliding zoom. A wheel event only adds to the zoom still to come; each frame
		// covers part of it. The view moves evenly however unevenly events arrive, and
		// eases out after the last one. The total is what the events asked for.

		let pending = 0;
		let glideFrame = null;
		let glideTime = 0;
		const glidePosition = new THREE.Vector3();

		function stopGlide() {

			if ( glideFrame !== null ) domElement?.ownerDocument.defaultView?.cancelAnimationFrame( glideFrame );
			glideFrame = null;
			pending = 0;

		}

		function glideZoom( amount ) {

			if ( ! amount || ! scope.enabled || ! scope.canNavigate() ) return;
			amount *= scope.zoomRate();
			if ( pending * amount < 0 ) pending = 0; // a change of direction takes over at once
			pending = Math.max( - MAX_PENDING, Math.min( MAX_PENDING, pending + amount ) );

			const view = domElement.ownerDocument.defaultView;
			if ( ! view ) {

				zoomBy( pending );
				pending = 0;

			} else if ( glideFrame === null ) {

				glideTime = 0;
				object.getWorldPosition( glidePosition );
				glideFrame = view.requestAnimationFrame( glide );

			}

		}

		function glide( time ) {

			glideFrame = null;
			// Stop when a tool takes over, or something else has moved the camera.
			if ( ! scope.enabled || ! scope.canNavigate() ||
				object.getWorldPosition( position ).distanceTo( glidePosition ) > 1e-6 * ( 1 + position.length() ) ) return stopGlide();

			const elapsed = glideTime ? time - glideTime : 16;
			glideTime = time;
			const step = Math.abs( pending ) < 0.0005 ? pending : pending * ( 1 - Math.exp( - elapsed / GLIDE ) );
			pending -= step;
			zoomBy( step );
			object.getWorldPosition( glidePosition );
			if ( pending ) glideFrame = domElement.ownerDocument.defaultView.requestAnimationFrame( glide );

		}

		function zoomBy( amount ) {

			if ( object.isOrthographicCamera ) {

				// Half as fast as a perspective view, as in zoom().
				object.zoom = Math.max( 0.0001, object.zoom * Math.exp( - amount / 2 ) );
				object.updateProjectionMatrix();

			} else {

				object.getWorldPosition( position );
				setWorldPosition( position.sub( center ).multiplyScalar( Math.exp( amount ) ).add( center ) );

			}

			scope.dispatchEvent( changeEvent );

		}

		this.rotate = function ( delta ) {

			if ( ! scope.enabled || ! scope.canNavigate() ) return;
			stopGlide();
			object.getWorldPosition( vector ).sub( center );

			spherical.setFromVector3( vector );

			spherical.theta += delta.x * scope.rotationSpeed;
			spherical.phi += delta.y * scope.rotationSpeed;

			spherical.makeSafe();

			vector.setFromSpherical( spherical );

			setWorldPosition( vector.add( center ) );

			object.lookAt( center );

			scope.dispatchEvent( changeEvent );

		};

		//

		function onPointerDown( event ) {

			if ( scope.enabled === false || ! scope.canNavigate() || ! scope.canStartNavigation( event ) ) return;
			const action = scope.navigationGesture( event ) ?? ( event.button === 0 && scope.emptySpaceDrag() === 'orbit' ?
				( event.shiftKey ? 'pan' : 'rotate' ) : null );
			if ( event.pointerType !== 'touch' && ( ! action || pointers.length ) ) return;
			stopGlide();
			if ( event.pointerType !== 'touch' && event.button === 1 ) event.preventDefault();

			if ( pointers.length === 0 ) {

				domElement.setPointerCapture( event.pointerId );

				domElement.ownerDocument.addEventListener( 'pointermove', onPointerMove );
				domElement.ownerDocument.addEventListener( 'pointerup', onPointerUp );
				domElement.ownerDocument.addEventListener( 'pointercancel', onPointerUp );
				domElement.addEventListener( 'lostpointercapture', onPointerUp );

			}

			//

			if ( isTrackingPointer( event ) ) return;

			//

			addPointer( event );

			if ( event.pointerType === 'touch' ) {

				onTouchStart( event );

			} else {

				state = STATE[ action.toUpperCase() ];
				pointerOld.set( event.clientX, event.clientY );
				emulatedPress = event.button === 0 && event.altKey && scope.emulateThreeButton() ? event : null;

			}

		}

		function onPointerMove( event ) {

			if ( scope.enabled === false || ! isTrackingPointer( event ) ) return;

			if ( event.pointerType === 'touch' ) {

				onTouchMove( event );

			} else {

				if ( emulatedPress && Math.hypot( event.clientX - emulatedPress.clientX, event.clientY - emulatedPress.clientY ) < 4 ) return;
				emulatedPress = null;
				onMouseMove( event );

			}

		}

		function onPointerUp( event ) {

			if ( ! isTrackingPointer( event ) ) return;
			removePointer( event );

			switch ( pointers.length ) {

				case 0:

					removeNavigationListeners();
					if ( domElement.hasPointerCapture( event.pointerId ) ) domElement.releasePointerCapture( event.pointerId );
					state = STATE.NONE;
					const press = emulatedPress;
					emulatedPress = null;
					if ( press && event.type === 'pointerup' &&
						Math.hypot( event.clientX - press.clientX, event.clientY - press.clientY ) < 4 ) scope.onEmulatedClick?.( press );

					break;

				case 1:

					var pointerId = pointers[ 0 ];
					var position = pointerPositions[ pointerId ];

					// minimal placeholder event - allows state correction on pointer-up
					onTouchStart( { pointerId: pointerId, pageX: position.x, pageY: position.y } );

					break;

			}

		}

		function removeNavigationListeners() {

			domElement.ownerDocument.removeEventListener( 'pointermove', onPointerMove );
			domElement.ownerDocument.removeEventListener( 'pointerup', onPointerUp );
			domElement.ownerDocument.removeEventListener( 'pointercancel', onPointerUp );
			domElement.removeEventListener( 'lostpointercapture', onPointerUp );

		}

		// mouse

		function onMouseMove( event ) {

			pointer.set( event.clientX, event.clientY );

			var movementX = pointer.x - pointerOld.x;
			var movementY = pointer.y - pointerOld.y;

			if ( state === STATE.ROTATE ) {

				scope.rotate( delta.set( - movementX, - movementY, 0 ) );

			} else if ( state === STATE.ZOOM ) {

				scope.zoom( delta.set( 0, 0, movementY * .08 * scope.zoomRate() ) );

			} else if ( state === STATE.PAN ) {

				scope.pan( delta.set( - movementX, movementY, 0 ) );

			}

			pointerOld.set( event.clientX, event.clientY );

		}

		function onMouseUp() {

			state = STATE.NONE;

		}

		// Trackpads send smooth pixel deltas: Chromium and WebKit report
		// wheelDeltaY as -3 × deltaY for them, and Firefox uses pixel mode
		// only for them. Once a gesture is seen as a trackpad's, keep it so
		// until its events stop, so one gesture never switches meaning.
		let trackpadUntil = 0;
		let lastWheel = - Infinity;
		function isTrackpad( event ) {

			const now = performance.now();
			const smooth = event.wheelDeltaY !== undefined ?
				event.wheelDeltaY === - 3 * event.deltaY && event.wheelDeltaX === - 3 * event.deltaX :
				event.deltaMode === 0;
			if ( smooth || event.deltaX !== 0 || now < trackpadUntil && event.deltaMode === 0 ) trackpadUntil = now + 160;
			return now < trackpadUntil;

		}

		function onMouseWheel( event ) {

			if ( scope.enabled === false ) return;

			event.preventDefault();

			const now = performance.now();
			const sinceLast = now - lastWheel;
			lastWheel = now;

			// A pinch arrives as Ctrl + wheel. A mouse wheel with Ctrl held sends far
			// larger steps, which the limit brings down to one notch.
			if ( ( event.ctrlKey || event.metaKey ) && event.deltaMode === 0 ) {

				glideZoom( Math.max( - NOTCH, Math.min( NOTCH, event.deltaY * PINCH ) ) );

			} else if ( event.deltaMode === 0 && isTrackpad( event ) ) {

				// Blender navigation on a trackpad: two-finger drag orbits, Shift pans.
				if ( scope.navigationMode() !== 'blender' ) glideZoom( Math.max( - NOTCH, Math.min( NOTCH, event.deltaY * SWIPE ) ) );
				else if ( event.shiftKey ) scope.pan( delta.set( event.deltaX, - event.deltaY, 0 ) );
				else scope.rotate( delta.set( event.deltaX, event.deltaY, 0 ) );

			} else {

				// Mice report a notch in very different sizes, so only its direction counts.
				glideZoom( Math.sign( event.deltaY ) * NOTCH * Math.min( 1, sinceLast / NOTCH_INTERVAL ) );

			}

		}

		// Keep Safari's own pinch-to-zoom from scaling the page over the viewport.
		function onGesture( event ) {

			event.preventDefault();

		}

		function contextmenu( event ) {

			event.preventDefault();

		}

		this.connect = function ( element ) {

			if ( domElement !== null ) this.disconnect();

			domElement = element;

			domElement.addEventListener( 'contextmenu', contextmenu );
			domElement.addEventListener( 'dblclick', onMouseUp );
			domElement.addEventListener( 'wheel', onMouseWheel, { passive: false } );
			domElement.addEventListener( 'gesturestart', onGesture );
			domElement.addEventListener( 'gesturechange', onGesture );

			domElement.addEventListener( 'pointerdown', onPointerDown );

		};

		this.disconnect = function () {

			stopGlide();
			domElement.removeEventListener( 'contextmenu', contextmenu );
			domElement.removeEventListener( 'dblclick', onMouseUp );
			domElement.removeEventListener( 'wheel', onMouseWheel );
			domElement.removeEventListener( 'gesturestart', onGesture );
			domElement.removeEventListener( 'gesturechange', onGesture );

			domElement.removeEventListener( 'pointerdown', onPointerDown );
			removeNavigationListeners();
			for ( const id of pointers ) if ( domElement.hasPointerCapture( id ) ) domElement.releasePointerCapture( id );
			pointers = [];
			pointerPositions = {};
			emulatedPress = null;
			state = STATE.NONE;

			domElement = null;

		};

		// touch

		var touches = [ new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3() ];
		var prevTouches = [ new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3() ];

		var prevDistance = null;

		function onTouchStart( event ) {

			trackPointer( event );

			switch ( pointers.length ) {

				case 1:
					touches[ 0 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					touches[ 1 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					break;

				case 2:

					var position = getSecondPointerPosition( event );

					touches[ 0 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					touches[ 1 ].set( position.x, position.y, 0 ).divideScalar( window.devicePixelRatio );
					prevDistance = touches[ 0 ].distanceTo( touches[ 1 ] ) / 10; // the same scale as in onTouchMove
					break;

			}

			prevTouches[ 0 ].copy( touches[ 0 ] );
			prevTouches[ 1 ].copy( touches[ 1 ] );

		}


		function onTouchMove( event ) {

			trackPointer( event );

			function getClosest( touch, touches ) {

				var closest = touches[ 0 ];

				for ( var touch2 of touches ) {

					if ( closest.distanceTo( touch ) > touch2.distanceTo( touch ) ) closest = touch2;

				}

				return closest;

			}

			switch ( pointers.length ) {

				case 1:
					touches[ 0 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					touches[ 1 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					scope.rotate( touches[ 0 ].sub( getClosest( touches[ 0 ], prevTouches ) ).multiplyScalar( - 1 ) );
					break;

				case 2:

					var position = getSecondPointerPosition( event );

					touches[ 0 ].set( event.pageX, event.pageY, 0 ).divideScalar( window.devicePixelRatio );
					touches[ 1 ].set( position.x, position.y, 0 ).divideScalar( window.devicePixelRatio );
					// Divide by 10 to offset inherent over-sensitivity (https://github.com/mrdoob/three.js/issues/32442)
					var distance = touches[ 0 ].distanceTo( touches[ 1 ] ) / 10;
					scope.zoom( delta.set( 0, 0, ( prevDistance - distance ) * scope.zoomRate() ) );
					prevDistance = distance;


					var offset0 = touches[ 0 ].clone().sub( getClosest( touches[ 0 ], prevTouches ) );
					var offset1 = touches[ 1 ].clone().sub( getClosest( touches[ 1 ], prevTouches ) );
					offset0.x = - offset0.x;
					offset1.x = - offset1.x;

					scope.pan( offset0.add( offset1 ) );

					break;

			}

			prevTouches[ 0 ].copy( touches[ 0 ] );
			prevTouches[ 1 ].copy( touches[ 1 ] );

		}

		function addPointer( event ) {

			pointers.push( event.pointerId );

		}

		function removePointer( event ) {

			delete pointerPositions[ event.pointerId ];

			for ( var i = 0; i < pointers.length; i ++ ) {

				if ( pointers[ i ] == event.pointerId ) {

					pointers.splice( i, 1 );
					return;

				}

			}

		}

		function isTrackingPointer( event ) {

			for ( var i = 0; i < pointers.length; i ++ ) {

				if ( pointers[ i ] == event.pointerId ) return true;

			}

			return false;

		}

		function trackPointer( event ) {

			var position = pointerPositions[ event.pointerId ];

			if ( position === undefined ) {

				position = new THREE.Vector2();
				pointerPositions[ event.pointerId ] = position;

			}

			position.set( event.pageX, event.pageY );

		}

		function getSecondPointerPosition( event ) {

			var pointerId = ( event.pointerId === pointers[ 0 ] ) ? pointers[ 1 ] : pointers[ 0 ];

			return pointerPositions[ pointerId ];

		}

	}

	fromJSON( json, camera ) {

		if ( json.center !== undefined ) this.getCenter( camera ).fromArray( json.center );

	}

	toJSON( camera ) {

		return {
			center: this.getCenter( camera ).toArray()
		};

	}

}

export { EditorControls };
