// Pinch pen: an object script for the threeditor editor.
// 1. Add a small sphere (Add → Mesh → Sphere), name it Pen, scale it to 0.1.
// 2. Open the Script Editor on it and paste this whole file.
// 3. Streams → MediaPipe: choose the webcam, select Hand, Enable MediaPipe.
// 4. Press Play. Pinch thumb and index finger to draw tubes.
// It is the demo's drawing logic in one file: no imports, and `this` is the Pen.

const SPAN = 4; // world units covered by the video's height
const ASPECT = 4 / 3; // video width / height
let drawing = false;
let stroke = null;
let points = [];

const distance = ( a, b ) => Math.hypot( ( a.x - b.x ) * ASPECT, a.y - b.y );

function update() {

	const hand = player.streams.get( 'vision.hand.landmarks' );
	if ( ! hand ) { drawing = false; return; }

	// Pen position: between thumb tip (4) and index tip (8), mirrored.
	const x = ( .5 - ( hand[ 4 ].x + hand[ 8 ].x ) / 2 ) * SPAN * ASPECT;
	const y = ( .5 - ( hand[ 4 ].y + hand[ 8 ].y ) / 2 ) * SPAN;
	// Depth: a bigger hand (wrist to middle knuckle) is closer to the camera.
	const size = distance( hand[ 0 ], hand[ 9 ] );
	const z = Math.max( - 2.5, Math.min( 2.5, ( size - .21 ) * 28 ) );
	this.position.lerp( new THREE.Vector3( x, y, z ), .45 );

	// Pinch with hysteresis: close below 0.25, open above 0.4.
	const ratio = distance( hand[ 4 ], hand[ 8 ] ) / size;
	if ( ! drawing && ratio < .25 ) {

		drawing = true;
		points = [];
		stroke = new THREE.Mesh( new THREE.BufferGeometry(), new THREE.MeshStandardMaterial( { color: new THREE.Color().setHSL( Math.random(), .75, .62 ) } ) );
		stroke.name = 'Stroke';
		scene.add( stroke );

	} else if ( drawing && ratio > .4 ) drawing = false;
	if ( ! drawing ) return;

	const last = points.at( - 1 );
	if ( last && last.distanceTo( this.position ) < .03 ) return;
	points.push( this.position.clone() );
	if ( points.length < 2 ) return;
	stroke.geometry.dispose();
	stroke.geometry = new THREE.TubeGeometry( new THREE.CatmullRomCurve3( points ), points.length * 3, .05, 8 );

}
