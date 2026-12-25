// Shows the film beside the figure that performs it, and frames them both.
// The film is whatever the capture controls play: one from the Mediathèque, a
// video of yours, or your camera. What the tracker sees is drawn over it. The
// camera comes close while only the performer's head and arms are in the film,
// and steps back when the legs join in.
// @param marks = true
// @param screen = 0.6 (0.3..0.8)
// @param sway = 0.5 (0..1)
// @label marks = "What the tracker sees"
// @label screen = "Size of the film"
// @label sway = "Moving camera"
const screen = /** @type {import('three').Mesh} */ ( this );
const V = THREE.Vector3;
const lens = /** @type {import('three').PerspectiveCamera} */ ( camera );
const rig = scene.getObjectByName( 'Figure' );
const bone = Object.fromEntries( rig.getObjectsByProperty( 'isBone', true ).map( bone => [ bone.name, bone ] ) );
const material = /** @type {import('three').MeshBasicMaterial} */ ( screen.material );
const empty = material.color.clone();
const clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );

// --- What the tracker sees ---------------------------------------------------

const LIMBS = [ 11, 12, 11, 13, 13, 15, 12, 14, 14, 16, 11, 23, 12, 24, 23, 24, 23, 25, 25, 27, 27, 31, 24, 26, 26, 28, 28, 32 ];
const HAND = [ 0, 1, 1, 2, 2, 3, 3, 4, 0, 5, 5, 6, 6, 7, 7, 8, 5, 9, 9, 10, 10, 11, 11, 12, 9, 13, 13, 14, 14, 15, 15, 16, 13, 17, 0, 17, 17, 18, 18, 19, 19, 20 ];
const drawn = ( Kind, Look, color, count, look ) => {

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute( 'position', new THREE.BufferAttribute( new Float32Array( count * 3 ), 3 ).setUsage( THREE.DynamicDrawUsage ) );
	const mark = new Kind( geometry, new Look( { color, transparent: true, depthTest: false, ...look } ) );
	mark.frustumCulled = false;
	mark.raycast = () => {};
	mark.position.z = .001;
	mark.renderOrder = 1;
	return mark;

};
const limbs = drawn( THREE.LineSegments, THREE.LineBasicMaterial, 0x6fb7c4, LIMBS.length + HAND.length * 2, { opacity: .95 } );
const face = drawn( THREE.Points, THREE.PointsMaterial, 0xff6a3d, 478, { size: 2, sizeAttenuation: false, opacity: .8 } );

// The tracker also guesses at what is outside the picture.
const sees = ( { x, y, visibility = 1 } ) => visibility > .5 && x >= 0 && x <= 1 && y >= 0 && y <= 1;

function showMarks() {

	const get = name => player?.streams?.get( 'vision.' + name + '.landmarks' );
	// The screen is one unit wide and high, whatever its scale.
	const put = ( mark, points ) => {

		const { position } = mark.geometry.attributes;
		points.forEach( ( { x, y }, i ) => position.setXYZ( i, x - .5, .5 - y, 0 ) );
		position.needsUpdate = true;
		mark.geometry.setDrawRange( 0, points.length );

	};
	const lines = [], join = ( points, pairs ) => {

		for ( let i = 0; points && i < pairs.length; i += 2 ) {

			const a = points[ pairs[ i ] ], b = points[ pairs[ i + 1 ] ];
			if ( a && b && sees( a ) && sees( b ) ) lines.push( a, b );

		}

	};
	if ( params.marks ) { join( get( 'pose' ), LIMBS ); join( get( 'leftHand' ), HAND ); join( get( 'rightHand' ), HAND ); }
	put( limbs, lines );
	put( face, ( params.marks && get( 'face' ) || [] ).filter( sees ) );

}

// --- The film ----------------------------------------------------------------

let texture = null, ratio = 4 / 3;

function showFilm() {

	const video = player?.streams?.get( 'capture.video' );
	if ( texture && texture.image !== video ) {

		texture.dispose();
		texture = material.map = null;
		material.color.copy( empty );
		material.needsUpdate = true;

	}
	if ( ! video?.videoWidth || video.readyState < 2 ) return;
	const now = video.videoWidth / video.videoHeight;
	if ( ! texture || Math.abs( now - ratio ) > .001 ) {

		texture?.dispose(); // its size on the graphics card is fixed
		texture = material.map = new THREE.VideoTexture( video );
		texture.colorSpace = THREE.SRGBColorSpace;
		material.color.set( 0xffffff );
		material.needsUpdate = true;
		ratio = now;

	}

}

// --- The picture -------------------------------------------------------------

const a = new V(), b = new V(), aim = new V(), still = new THREE.Quaternion();
let wide = 0; // 0 a portrait, 1 the whole figure
let first = true;

// While the legs are out of the film the figure stands on them as it does at rest.
const stands = () => [ 'Thigh.L', 'Thigh.R', 'Shin.L', 'Shin.R' ].every( name => bone[ name ].quaternion.angleTo( still.fromArray( bone[ name ].userData.armatureBone.quaternion ) ) < .03 );

function frame( time, delta ) {

	wide += ( ( stands() ? 0 : 1 ) - wide ) * ( first ? 1 : 1 - Math.exp( - delta / .8 ) );
	rig.updateWorldMatrix( true, true );
	bone.Head.getWorldPosition( a );
	bone.Hips.getWorldPosition( b );
	const ease = first ? 1 : 1 - Math.exp( - delta / .5 );
	first = false;
	// The part of the figure to show: head to elbows, or all of it with room to reach up.
	const low = THREE.MathUtils.lerp( a.y - .5, rig.position.y - .05, wide ), top = THREE.MathUtils.lerp( a.y + .3, rig.position.y + 2.15, wide );
	aim.lerp( b.set( THREE.MathUtils.lerp( a.x, b.x, wide ), ( low + top ) / 2, THREE.MathUtils.lerp( a.z, b.z, wide ) ), ease );

	const upright = lens.aspect < 1, half = Math.tan( lens.fov * Math.PI / 360 );
	// How much of the picture's height the figure takes, and where its middle is.
	const share = upright ? .46 : .79, tall = Math.max( ( top - low ) / share, upright ? ( .75 + wide * .75 ) / lens.aspect : 0 ), across = tall * lens.aspect, far = tall / 2 / half;
	const x = upright ? 0 : .235, y = upright ? - .16 : .05;
	const middle = a.set( aim.x - x * across, aim.y - y * tall, aim.z );

	// The film hangs a little behind the figure, on the other side or above.
	const back = .15 * tall, deeper = 1 + back / far;
	const room = upright ? [ .92, .34 ] : [ .5, .84 ], size = params.screen / .6;
	const height = Math.min( room[ 1 ] * tall, room[ 0 ] * across / ratio, .62 * tall * size ) * deeper;
	screen.position.set( middle.x + ( upright ? 0 : - .235 * across * deeper ), middle.y + ( upright ? .3 : .05 ) * tall * deeper, middle.z - back );
	screen.quaternion.identity();
	screen.scale.set( height * ratio, height, 1 );

	const drift = params.sway * far * .07;
	camera.position.set( middle.x + Math.sin( time * .23 ) * drift, middle.y + Math.sin( time * .31 + 1 ) * drift * .4, middle.z + far );
	camera.lookAt( middle );
	camera.updateMatrixWorld();

}

function start() { screen.add( limbs, face ); }

function update( event ) {

	if ( lens.isPerspectiveCamera ) frame( event.time / 1000, clamp( event.delta / 1000, 0, .1 ) );
	showFilm();
	showMarks();

}

function stop() {

	limbs.removeFromParent();
	face.removeFromParent();
	for ( const mark of [ limbs, face ] ) { mark.geometry.dispose(); mark.material.dispose(); }
	texture?.dispose();
	material.map = null;
	material.color.copy( empty );

}
