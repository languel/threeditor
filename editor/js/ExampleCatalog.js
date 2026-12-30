import { projectionExamples } from '../examples/projection/catalog.js';
import { galleryExamples } from '../examples/gallery/catalog.js?v=dda-cinema';

// Ordered folders and lessons. Paths resolve relative to editor/ on every host.
const exampleCatalog = [
	{ title: 'airensemble', file: '../demos/airensemble/scene.json', play: true },
	{ title: 'threejs', children: [
		{ title: 'Arkanoid', file: 'examples/threejs/arkanoid.app.json' },
		{ title: 'Camera', file: 'examples/threejs/camera.app.json' },
		{ title: 'Particles', file: 'examples/threejs/particles.app.json' },
		{ title: 'Pong', file: 'examples/threejs/pong.app.json' },
		{ title: 'Shaders', file: 'examples/threejs/shaders.app.json' }
	] },
	{ title: 'streams', children: [
		{ title: 'Arduino A0', file: 'examples/streams/arduino-a0.app.json' },
		{ title: 'MIDI and audio', file: 'examples/streams/midi-audio.app.json' },
		{ title: 'Video pinboard', file: 'examples/streams/pinboard.app.json' },
		{ title: 'Pose reach plane', file: 'examples/streams/pose-reach.app.json' },
		{ title: 'Laser harp', file: 'examples/streams/laser-harp.app.json' },
		{ title: 'Body drum', file: 'examples/streams/body-drum.app.json' },
		{ title: 'Humanoid pose driver', file: 'examples/streams/humanoid-pose.app.json' },
		{ title: 'One-line portrait', file: 'examples/streams/one-line.app.json' },
		{ title: 'Serpentine particles', file: 'examples/streams/serpentine-particles.app.json' }
	] },
	{ title: 'Capture', children: [
		{ title: 'Face in one line', file: 'examples/capture/face-line.app.json' },
		{ title: 'Body in one line', file: 'examples/capture/body-line.app.json' },
		{ title: 'Hold the camera', file: 'examples/capture/camera-walk.app.json' },
		{ title: 'A film performs', file: 'examples/capture/film-figure.app.json' }
	] },
	{ title: 'Music', children: [
		{ title: 'First song', file: 'examples/music/first-song.app.json', play: true },
		{ title: 'Score wheel', file: 'examples/music/score-wheel.app.json', play: true },
		{ title: 'Strings', file: 'examples/music/strings.app.json', play: true },
		{ title: 'Balkan band', file: '../demos/balkan-band/scene.json', play: true },
		{ title: 'Balkan skein', file: '../demos/balkan-skein/scene.json', play: true },
		{ title: 'Balkan one line', file: '../demos/balkan-oneline/scene.json', play: true },
		{ title: 'Balkan forms', file: '../demos/balkan-forms/scene.json', play: true }
	] },
	{ title: 'Performer', children: [
		{ title: 'iz, a dancer', file: '../demos/iz/scene.json', play: true }
	] },
	{ title: 'Lighting', children: [
		{ title: 'Pool of light', file: 'examples/lighting/pool-of-light.app.json' },
		{ title: 'Soft horizon', file: 'examples/lighting/soft-horizon.app.json' },
		{ title: 'Dark studio stage', file: 'examples/lighting/dark-studio-stage.app.json' },
		{ title: 'Sculpture on a sweep', file: 'examples/lighting/sculpture-sweep.app.json' }
	] },
	{ title: 'Projection mapping', children: projectionExamples },
	{ title: 'Captured spaces', children: galleryExamples },
	{ title: 'lessons', children: [
		{ title: '00 · A spinning cube', file: 'examples/lessons/00-cube.app.json' },
		{ title: '01 · Anatomy of a scene', file: 'examples/lessons/01-anatomy.app.json' },
		{ title: '02 · Recorded body landmarks', file: 'examples/lessons/02-body.app.json' },
		{ title: '03 · Triadic costumes', file: 'examples/lessons/03-triadic.app.json' },
		{ title: '04 · Paint marks in space', file: 'examples/lessons/04-paint.app.json' },
		{ title: 'Stairs with Repeat', file: 'examples/lessons/06-repeat-stairs.app.json' },
		{ title: 'A simulated pinwheel', file: 'examples/lessons/07-simulation-pinwheel.app.json' },
		{ title: 'An animated TSL glaze', file: 'examples/lessons/08-animated-glaze.app.json' },
		{ title: 'A keyboard-controlled gate', file: 'examples/lessons/09-keyboard-gate.app.json' },
		{ title: 'A field-colored wave', file: 'examples/lessons/10-field-colored-wave.app.json' },
		{ title: 'A proximity garden', file: 'examples/lessons/11-proximity-garden.app.json' },
		{ title: 'A stream-reactive sculpture', file: 'examples/lessons/12-stream-pulse.app.json' },
		{ title: 'A tapered curve sweep', file: 'examples/lessons/13-tapered-curve.app.json' },
		{ title: 'A pointer and gamepad control deck', file: 'examples/lessons/14-interactive-control-deck.app.json' },
		{ title: 'Reusable ripple groups', file: 'examples/lessons/15-reusable-ripples.app.json' },
		{ title: 'A generative Empty', file: 'examples/lessons/16-generative-empty.app.json' },
		{ title: 'A bending signal flag', file: 'examples/lessons/17-armature-flag.app.json' },
		{ title: 'A machine of joints', file: 'examples/lessons/24-joint-machine.app.json' },
		{ title: 'A Rapier pendulum', file: 'examples/lessons/18-rapier-pendulum.app.json' },
		{ title: 'A reach-controlled arm', file: 'examples/lessons/19-inverse-kinematics.app.json' },
		{ title: 'A tracking boom', file: 'examples/lessons/20-bone-constraints.app.json' },
		{ title: 'A prop handoff', file: 'examples/lessons/21-child-of-handoff.app.json' },
		{ title: 'Controls from comments', file: 'examples/lessons/22-controls-from-comments.app.json', play: true },
		{ title: 'Every control', file: 'examples/lessons/23-every-control.app.json', play: true },
		{ title: 'Serpentine particles', file: 'examples/lessons/serpentine-particles.app.json' },
		{ title: '05 · Fox woodland loop', file: '../demos/fox-follow/scene.json', assets: [ { path: 'fox.glb', file: '../demos/fox-follow/assets/fox.glb' } ] },
		{ title: '06 · Ghost fox · Snow grass', file: '../demos/ghostfox/scene.json', assets: [ { path: 'fox.glb', file: '../demos/fox-follow/assets/fox.glb' } ] }
	] }
];

function exampleResources( entries = exampleCatalog ) {
	return entries.flatMap( entry => entry.children ? exampleResources( entry.children ) : [ entry.file, ...( entry.assets || [] ).map( asset => asset.file ) ] );
}

// What the editor opens on a first visit, before the browser has a project of its own.
const firstExample = exampleCatalog[ 0 ];

export { exampleCatalog, exampleResources, firstExample };
