# Draw in the air

[Back to threeditor](../../README.md) · [Engine](../../engine/ENGINE.md) · [Try the finished demo](https://languel.github.io/threeditor/demos/air-draw/) · [Body trails](https://languel.github.io/threeditor/demos/air-draw/#trails)

In this tutorial you build a web page that draws in 3D space from a moving body. It has two modes:

- **Pinch to draw:** pinch your thumb and index finger in front of a webcam to draw tubes.
- **Body trails:** chosen joints such as wrists, ankles and the nose leave lines as the body moves, with no gesture needed. This mode is in the spirit of Bill T. Jones's *Ghostcatching* (1999, with Paul Kaiser and Shelley Eshkar), where a dancer's motion became hand-drawn lines.

MediaPipe finds the hand or the body in the video. The [threeditor engine](../../engine/ENGINE.md) runs the video, the tracking and your drawing script inside a three.js app that you own. You can test without a camera by using public-domain films from the [Mediathèque](https://languel.github.io/mediatheque/).

You will learn how to:

- read a live stream of hand landmarks,
- turn landmarks into a skeleton in 3D,
- detect a pinch reliably,
- estimate depth from a single webcam,
- grow tubes along a smooth curve, and
- save the drawing as a project that threeditor can open.

**Contents:** [What you need](#what-you-need) · [1. A three.js page](#1-a-threejs-page) · [2. Add the engine](#2-add-the-engine) · [3. Stream the hand](#3-stream-the-hand) · [4. See the hand](#4-see-the-hand) · [5. Detect a pinch](#5-detect-a-pinch) · [6. Depth and smoothing](#6-depth-and-smoothing) · [7. Draw strokes](#7-draw-strokes) · [8. A preview hand](#8-a-preview-hand) · [9. Test with films from the Mediathèque](#9-test-with-films-from-the-mediathèque) · [10. Body trails](#10-body-trails) · [11. Save for threeditor](#11-save-for-threeditor) · [12. The same idea in the editor](#12-the-same-idea-in-the-editor) · [Troubleshooting](#troubleshooting) · [Ideas to try](#ideas-to-try)

## What you need

- **Browser:** Chrome, Edge, or another recent browser. A webcam is optional: a video file or a Mediathèque clip works too.
- **Code editor:** any text editor.
- **Local web server:** the page loads modules and uses the camera, so open it from `http://localhost`, not as a file. Use either of these:
  - `npx serve`, or
  - `python3 -m http.server 8000`.
- **Starting point:** create a folder with four empty files: `index.html`, `main.js`, `hand.js` and `pose.js`. The finished versions are in this folder.

You don't need to install three.js or the engine. The page loads both from the hosted threeditor site.

## 1. A three.js page

`index.html` needs a canvas, a few buttons and an **import map**. The import map tells the browser where `three` lives, so `import * as THREE from 'three'` works without a bundler.

```html
<!doctype html>
<html lang="en">
<head>
	<meta charset="utf-8">
	<title>Pinch to draw</title>
	<style>body { margin: 0; overflow: hidden; background: #11131a; } canvas { display: block; }</style>
	<script type="importmap">{ "imports": {
		"three": "https://languel.github.io/threeditor/build/three.module.js",
		"three/addons/": "https://languel.github.io/threeditor/examples/jsm/"
	} }</script>
</head>
<body>
	<aside data-player-controls>
		<canvas id="feed" width="320" height="240"></canvas>
		<button id="camera">Start camera</button>
		<p id="status"></p>
	</aside>
	<script type="module" src="./main.js"></script>
</body>
</html>
```

The `data-player-controls` attribute tells the engine not to treat clicks on your buttons as scene input.

In `main.js`, make the renderer, scene, camera and lights, and start a render loop:

```js
import * as THREE from 'three';

const renderer = new THREE.WebGLRenderer( { antialias: true } );
document.body.prepend( renderer.domElement );
const scene = new THREE.Scene();
scene.add( new THREE.HemisphereLight( 0xdfe8ff, 0x302838, 2.2 ) );
const camera = new THREE.PerspectiveCamera( 50, innerWidth / innerHeight, .05, 100 );
camera.position.set( 0, 0, 7.5 );
renderer.setSize( innerWidth, innerHeight );

renderer.setAnimationLoop( () => renderer.render( scene, camera ) );
```

Open the page through your server. You should see an empty dark page and no errors in the console.

## 2. Add the engine

The engine runs scripts and streams inside **your** loop. Your app still owns the renderer, the scene and the loop. Import the engine and create it next to your scene:

```js
import { Engine, MediaStreams, createCameraController } from 'https://languel.github.io/threeditor/engine/index.js';

const engine = new Engine( { scene, camera, renderer } );
await engine.load();
const bus = engine.streams; // the stream bus: named topics you can publish and read
```

Then let the engine take part in every frame:

```js
const controls = createCameraController( camera, renderer.domElement, { mode: 'orbit', target: [ 0, 0, 0 ] } );
const clock = new THREE.Clock();
engine.start();
renderer.setAnimationLoop( () => {

	const delta = clock.getDelta();
	engine.update( delta ); // runs scripts
	controls.update( delta ); // drag to orbit
	engine.render( () => renderer.render( scene, camera ) );

} );
```

## 3. Stream the hand

`MediaStreams` connects a video source to the bus. It publishes each frame as `video.frame`. Once you ask it to track, it also publishes the hand as `vision.hand.landmarks`.

```js
const media = new MediaStreams( bus );

document.getElementById( 'camera' ).addEventListener( 'click', async () => {

	const video = Object.assign( document.createElement( 'video' ), { playsInline: true } );
	await media.start( video, { camera: true } ); // asks for camera permission
	await media.track( 'hand' ); // downloads the MediaPipe hand model once

} );
```

Add `media.tick( performance.now() );` as the first line inside the loop. Each tick reads a frame and runs the tracker, about 20 times a second.

**Check it:** start the camera, hold up a hand, and type `bus.get( 'vision.hand.landmarks' )` in the console. For that to work, expose the bus first with `window.bus = bus` in `main.js`. You get an array of 21 points like `{ x: 0.52, y: 0.61, z: -0.03 }`:

```
         8   12  16  20        fingertips
         7   11  15  19
     4   6   10  14  18
     3   5 - 9 - 13- 17        knuckles
      2          |
       1         |
          0                    wrist
```

- `x` and `y` are fractions of the video frame. `y` points down.
- `z` is depth relative to the wrist; negative values are closer to the camera.
- The landmarks describe the unmirrored camera image. When you move your right hand to the right, `x` gets smaller.

## 4. See the hand

Write the hand math in `hand.js`, apart from three.js and the page. That way you can test it on its own, and reuse it in a script. Start with a function that maps a landmark to world space:

```js
export function toWorld( point, { aspect = 4 / 3, span = 4 } = {} ) {

	return [ ( .5 - point.x ) * span * aspect, ( .5 - point.y ) * span, - point.z * span ];

}
```

- `.5 - x` mirrors the hand, so the screen acts like a mirror.
- `.5 - y` flips y so up is up.
- `span` sets how big the frame is in world units.
- `aspect` is the video's width divided by its height (`video.videoWidth / video.videoHeight`).

To draw the skeleton, list the bones as pairs of landmark indices:

```js
const CHAINS = [ [ 0, 1, 2, 3, 4 ], [ 0, 5, 6, 7, 8 ], [ 5, 9, 10, 11, 12 ], [ 9, 13, 14, 15, 16 ], [ 13, 17, 18, 19, 20 ], [ 0, 17 ] ];
export const BONES = CHAINS.flatMap( chain => chain.slice( 1 ).map( ( to, i ) => [ chain[ i ], to ] ) );
```

In `main.js`, make 21 joint spheres in one `InstancedMesh` and the bones in one `LineSegments`. Then attach a **script** to the hand group that poses them every frame. A script is a set of handlers such as `update`, `keydown`, `start` and `stop`. Inside a handler, `this` is the object the script is attached to. Scripts in the threeditor editor follow the same rules.

```js
engine.addScript( hand, {

	update() {

		const points = bus.get( 'vision.hand.landmarks' );
		this.visible = !! points; // `this` is the hand group
		if ( ! points ) return;
		const world = points.map( p => toWorld( p, { aspect } ) );
		// joints.setMatrixAt( i, new THREE.Matrix4().makeTranslation( ...world[ i ] ) ) for each joint,
		// and two line vertices per bone from BONES; then set needsUpdate.

	}

} );
```

The small panel draws `media.frame` and the landmarks on a 2D canvas, flipped with `scale( -1, 1 )`. That lets you compare what MediaPipe sees with what you see in 3D. `drawFeed` in [main.js](main.js) is the full version.

## 5. Detect a pinch

Measuring the thumb-to-index distance is not enough, because it shrinks as your hand moves away from the camera. Divide it by the hand's own size, from the wrist to the middle knuckle, to get a **ratio** that stays the same at any distance:

```js
export const distance = ( a, b, aspect = 1 ) => Math.hypot( ( a.x - b.x ) * aspect, a.y - b.y );
export const handSize = ( points, aspect ) => distance( points[ 0 ], points[ 9 ], aspect );
export const pinchRatio = ( points, aspect ) => distance( points[ 4 ], points[ 8 ], aspect ) / handSize( points, aspect );
```

The ratio is about 1 when the fingers are spread and under 0.25 when they touch. A single threshold would flicker on and off whenever the ratio hovers around it. Use two thresholds instead, a technique called **hysteresis**:

```js
export class PinchDetector {

	constructor( { close = .25, open = .4 } = {} ) { Object.assign( this, { close, open, pinched: false } ); }

	update( ratio ) {

		if ( ! this.pinched && ratio < this.close ) this.pinched = true;
		else if ( this.pinched && ratio > this.open ) this.pinched = false;
		return this.pinched;

	}

}
```

Show the ratio in a `<meter>` while you test, and adjust `close` and `open` for your hand and camera.

## 6. Depth and smoothing

A webcam has no depth sensor, but your hand **looks bigger** when it's closer to the camera. Turn the hand size into a z coordinate:

```js
const t = Math.min( 1, Math.max( 0, ( size - far ) / ( near - far ) ) ); // 0 far … 1 near
const z = ( t * 2 - 1 ) * depth;
```

The demo uses `near = .3`, `far = .12` and `depth = 2.5`. Print `handSize` at arm's length and close to the camera, then put those values in.

Tracking jitters a little from frame to frame, and the jitter shows up as a wobbly line. Smooth the pen by moving it only part of the way towards each new reading:

```js
export const smooth = ( previous, next, amount = .45 ) => previous ? previous.map( ( v, i ) => v + ( next[ i ] - v ) * amount ) : next.slice();
```

A lower `amount` gives smoother lines that lag behind your hand.

## 7. Draw strokes

A stroke is a list of points with a tube along a smooth curve through them. Each new point rebuilds the tube:

```js
class Stroke {

	constructor( color ) {

		this.points = [];
		this.mesh = new THREE.Mesh( new THREE.BufferGeometry(), new THREE.MeshStandardMaterial( { color } ) );
		scene.add( this.mesh );

	}

	add( position ) {

		const point = new THREE.Vector3( ...position );
		if ( this.points.at( - 1 )?.distanceTo( point ) < .03 ) return; // skip tiny moves
		this.points.push( point );
		if ( this.points.length < 2 ) return;
		this.mesh.geometry.dispose(); // free the old tube's GPU memory
		const curve = new THREE.CatmullRomCurve3( this.points );
		this.mesh.geometry = new THREE.TubeGeometry( curve, this.points.length * 3, .05, 8, false );

	}

}
```

In the script's `update`, start a stroke when the pinch closes, add the smoothed pen position while it stays closed, and finish when it opens. The pinch point is halfway between landmarks 4 and 8. Tracking is slower than rendering, so skip frames where the landmark array hasn't changed (`points === seen`). Add **Undo** (remove the last stroke) and **Clear**, and wire them to the Z and C keys in the script's `keydown` handler.

Rebuilding a tube gets slower as it grows. The demo starts a new stroke after 300 points.

## 8. A preview hand

While you're developing, you can't keep a hand in front of the camera all the time. `previewHand( seconds )` in [hand.js](hand.js) returns 21 made-up landmarks for a hand that traces a figure eight and pinches part of the time. Before the camera starts, publish it on the bus and read it as a fallback:

```js
if ( ! media.element ) bus.publish( 'demo.hand.landmarks', previewHand( time / 1000 ) );
const points = bus.get( 'vision.hand.landmarks' ) ?? ( media.element ? null : bus.get( 'demo.hand.landmarks' ) );
```

The rest of your code can't tell the two apart, so you can work on drawing without a camera. Tests can feed the same fake hand to your code, as in [test/air-draw.test.mjs](../../test/air-draw.test.mjs). The threeditor examples use the same pattern for sensors, MIDI and pose.

## 9. Test with films from the Mediathèque

A preview hand checks your drawing code, but not MediaPipe. For that you need real people on video. The [Mediathèque](https://languel.github.io/mediatheque/) is a public archive of teaching media, including early films of dancers, athletes and a sign-language speech. It serves a machine-readable catalog with CORS enabled, so a page can list clips and stream them directly:

```js
const MEDIATHEQUE = 'https://languel.github.io/mediatheque/';
const catalog = await ( await fetch( MEDIATHEQUE + 'catalog.json' ) ).json();
const clips = catalog.filter( item => item.kind === 'video' && item.demos?.includes( 'pose' ) ); // or 'hands'
```

Each item carries `title`, `media` (its path), `duration`, `tags` such as `dance` or `single`, `demos` such as `pose`, `hands` or `motion-trails`, and a `credit` line. Show the credit while the clip plays.

`MediaStreams` plays files, so download the clip and pass it on as a `File`:

```js
const blob = await ( await fetch( MEDIATHEQUE + item.media ) ).blob();
const file = new File( [ blob ], 'clip.webm', { type: blob.type } );
const video = Object.assign( document.createElement( 'video' ), { playsInline: true, loop: true } );
await media.start( video, { file } );
await media.track( 'pose' );
```

A video file from the student's own computer works the same way: take `file` from an `<input type="file" accept="video/*">`.

**Use a new `<video>` element for every source.** `MediaStreams` connects a file's video element to Web Audio so you can hear it, and a browser allows that only once per element. Reusing one element fails on the second clip with `HTMLMediaElement already connected`.

Good clips to start with:

- **Pinch:** *Signing* (Veditz, 1913). A real signer rarely pinches, so watch the meter, which tells you how close your thresholds are.
- **Trails:** *Annabelle Serpentine Dance* (Edison, 1895) and *The false Maria's dance* (*Metropolis*, 1927). Metropolis cuts away to the crowd, which shows what happens when tracking loses the body.

## 10. Body trails

MediaPipe Pose finds 33 body landmarks. They have the same `x`, `y` and `z` as the hand landmarks, plus a `visibility` score from 0 to 1. [pose.js](pose.js) names the useful ones:

```js
export const JOINTS = { nose: 0, leftWrist: 15, rightWrist: 16, leftAnkle: 27, rightAnkle: 28 /* … */ };
```

Trails mode needs no gesture: every selected joint draws all the time. Track `'pose'` instead of `'hand'` and read `vision.pose.landmarks`. For each selected joint:

1. **Skip it while MediaPipe can't see it.** When `visibility` is below 0.5, end the joint's line, so a hidden wrist breaks the line instead of drawing a jump.
2. **Smooth it** with `smooth()` from step 6.
3. **Start a new line after a big jump.** A move of more than one unit between readings usually means tracking lost the joint or found someone else.
4. **Keep the trail short:** after adding a point, drop the oldest ones with `stroke.points.splice( 0, stroke.points.length - length )`, then rebuild. This makes a tail that follows the joint.
5. **Let ended lines fade:** keep ended strokes in a `fading` set and remove a few points from their start on every update until they are gone.

With **Keep painting** on, nothing is dropped and lines stay, so the dance builds up a drawing. Long paintings use the same trick as long strokes: after 300 points, freeze the tube and continue in a new one from its last point.

Body depth is MediaPipe's `z`, relative to the hips. It is noisy, so the demo scales it down (`depth: .5` in `bodyToWorld`).

Ghostcatching drew one dancer's motion-captured body with lines that looked hand drawn. Try a few joints at a time, change the trail length, and orbit around the result to see the movement in depth.

## 11. Save for threeditor

A threeditor project is JSON. Put the stroke meshes in a scene and write it out with three.js's `toJSON`:

```js
const project = new THREE.Scene();
for ( const stroke of strokes ) project.add( stroke.mesh.clone() );
const json = {
	project: { title: 'Air drawing', renderer: 'WebGLRenderer', cameraController: 'orbit' },
	scene: project.toJSON(), camera: camera.toJSON(), scripts: {}
};
// download JSON.stringify( json ) as air-drawing.app.json
```

Open the file in [threeditor](https://languel.github.io/threeditor/) with **File → Open**. From there you can light the drawing, animate it, add scripts, and publish it.

## 12. The same idea in the editor

You can also build the pen inside threeditor, with no page of your own. [pinch-pen.editor.js](pinch-pen.editor.js) is the drawing logic as one editor script:

1. Add a sphere with **Add → Mesh → Sphere**, name it `Pen`, and scale it to `0.1`.
2. Open the Script Editor on it and paste the file.
3. In **Streams → MediaPipe**, choose the webcam, select **Hand** and turn on **Enable MediaPipe**.
4. Press **Play** and pinch.

The script reads `player.streams` instead of `engine.streams`; in the editor's Play mode, `player` is the engine. Compare the two versions:

- **Your own page:** you control the page, the UI and the loop.
- **The editor:** gives you modeling, the timeline, recording and publishing.

## Troubleshooting

| Problem | Fix |
| --- | --- |
| The camera doesn't start | Open the page from `http://localhost` or `https://`, and allow the camera. Some embedded browsers don't allow cameras at all; use a Mediathèque clip instead. |
| `HTMLMediaElement already connected` | Create a new `<video>` element for each source. |
| A trail shoots across the screen | Tracking jumped. Start a new line when a point moves more than about one unit. |
| Trails flicker on and off | Lower the `visibility` threshold, or pick a clip where the whole body stays in frame. |
| `Failed to resolve module specifier "three"` | The import map must come before the module script, and its URLs must load. |
| The hand appears, but nothing draws | Watch the pinch meter. Adjust `close` and `open` until the meter crosses `close` when your fingers touch. |
| The lines wobble | Lower the `smooth` amount, or raise the minimum distance between points. |
| Depth hardly changes | Measure `handSize` at your near and far positions and use those values for `near` and `far`. |
| Left and right are swapped | Keep the `.5 - x` mirror in `toWorld`, and the `scale( -1, 1 )` in the feed panel. |

## Ideas to try

1. **Ghost figure:** draw lines between joints, such as wrist to wrist or shoulder to ankle, instead of along each joint's path. Ghostcatching's figures were built from strokes like these.
2. **Two hands:** track `holistic` and read `vision.leftHand.landmarks` and `vision.rightHand.landmarks`. Draw with one hand and orbit or pick colors with the other.
3. **Pressure:** make the tube thicker as the pinch tightens. Store a radius for each point and build the tube from rings yourself.
4. **Gestures:** an open palm held for a second clears the drawing. A fist could undo.
5. **Sound:** play a note whose pitch follows the pen's height. See the laser harp example in threeditor's streams examples.
6. **Record:** use the engine's `Recorder` to record the pen and replay the drawing being made. See the [embed demo](../engine-embed/).
