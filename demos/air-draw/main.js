// Draw in 3D with your body. A host three.js app that owns its renderer,
// scene and loop, and uses the threeditor engine for:
//   - MediaStreams: a webcam or video, tracked by MediaPipe, published on the
//     engine's stream bus (video.frame, vision.hand.*, vision.pose.*);
//   - a script attached with engine.addScript, with the same contract as an
//     editor script (`this` is the object, update({ time }), keydown(event));
//   - a camera controller for orbiting around the drawing.
// Two modes: pinch to draw with a hand, or trails that follow body joints
// continuously, in the spirit of Bill T. Jones's Ghostcatching (1999).
// README.md builds this file step by step, for students to reproduce.
import * as THREE from 'three';
import { Engine, MediaStreams, createCameraController } from '../../engine/index.js';
import { BONES as HAND_BONES, PinchDetector, handSize, pinchPoint, pinchRatio, previewHand, smooth, toWorld } from './hand.js';
import { DEFAULT_JOINTS, JOINTS, POSE_BONES, bodyToWorld, previewPose } from './pose.js';

const ui = Object.fromEntries( [ 'mode', 'source', 'picker', 'feed', 'credit', 'pinch', 'pinchRow', 'joints', 'trailRow', 'trail', 'paint', 'undo', 'clear', 'save', 'status' ].map( id => [ id, document.getElementById( id ) ] ) );
const MEDIATHEQUE = 'https://languel.github.io/mediatheque/';

// --- 1. The host app: renderer, scene, camera, lights -----------------------
const renderer = new THREE.WebGLRenderer( { antialias: true } );
renderer.setPixelRatio( devicePixelRatio );
renderer.toneMapping = THREE.NeutralToneMapping;
document.body.prepend( renderer.domElement );

const scene = new THREE.Scene();
scene.background = new THREE.Color( 0x11131a );
scene.add( new THREE.HemisphereLight( 0xdfe8ff, 0x302838, 2.2 ) );
const sun = new THREE.DirectionalLight( 0xffffff, 2 );
sun.position.set( 3, 5, 4 );
scene.add( sun );
const grid = new THREE.GridHelper( 10, 20, 0x3a4157, 0x252a39 );
grid.position.y = - 2.4;
scene.add( grid );

const camera = new THREE.PerspectiveCamera( 50, 1, .05, 100 );
camera.position.set( 0, 0, 7.5 );

// --- 2. The engine, its stream bus and a media source -----------------------
const engine = new Engine( { scene, camera, renderer } );
await engine.load();
const bus = engine.streams;
const media = new MediaStreams( bus ); // publishes video.frame and vision.* on the bus
const state = { mode: 'pinch', aspect: 4 / 3, preview: true, landmarks: null, bones: HAND_BONES };

// --- 3. What we draw: skeletons and strokes ---------------------------------
// A skeleton is joint spheres (one InstancedMesh) and bones (LineSegments).
class Skeleton {

	constructor( count, bones, color ) {

		this.bones = bones;
		this.group = new THREE.Group();
		this.joints = new THREE.InstancedMesh( new THREE.SphereGeometry( .04, 12, 8 ), new THREE.MeshStandardMaterial( { color } ), count );
		this.lines = new THREE.LineSegments( new THREE.BufferGeometry().setAttribute( 'position', new THREE.BufferAttribute( new Float32Array( bones.length * 6 ), 3 ) ), new THREE.LineBasicMaterial( { color, transparent: true, opacity: .6 } ) );
		this.joints.frustumCulled = this.lines.frustumCulled = false;
		this.group.add( this.joints, this.lines );

	}

	pose( world ) {

		const matrix = new THREE.Matrix4();
		world.forEach( ( p, i ) => this.joints.setMatrixAt( i, matrix.makeTranslation( ...p ) ) );
		this.joints.instanceMatrix.needsUpdate = true;
		const line = this.lines.geometry.attributes.position;
		this.bones.forEach( ( [ a, b ], i ) => { line.setXYZ( i * 2, ...world[ a ] ); line.setXYZ( i * 2 + 1, ...world[ b ] ); } );
		line.needsUpdate = true;

	}

}

const figure = new THREE.Group();
figure.name = 'Figure';
scene.add( figure );
const handSkeleton = new Skeleton( 21, HAND_BONES, 0x9fb4ff );
const bodySkeleton = new Skeleton( 33, POSE_BONES, 0x8a93ad );
const pen = new THREE.Mesh( new THREE.SphereGeometry( .09, 20, 14 ), new THREE.MeshStandardMaterial( { color: 0xffffff, emissive: 0x222222 } ) );
figure.add( handSkeleton.group, bodySkeleton.group, pen );

const drawing = new THREE.Group();
drawing.name = 'Drawing';
scene.add( drawing );

// A stroke is a tube along a smooth curve through its points.
class Stroke {

	constructor( color, radius = .05 ) {

		this.points = [];
		this.radius = radius;
		this.mesh = new THREE.Mesh( new THREE.BufferGeometry(), new THREE.MeshStandardMaterial( { color, roughness: .35, metalness: .05 } ) );
		this.mesh.name = 'Stroke';
		drawing.add( this.mesh );

	}

	// Add a point if it moved far enough. Returns whether it was added.
	add( position ) {

		const point = new THREE.Vector3( ...position );
		if ( this.points.at( - 1 )?.distanceTo( point ) < .03 ) return false; // skip tiny moves
		this.points.push( point );
		return true;

	}

	// Rebuild the tube. Do it once per update, after adding and trimming.
	build() {

		this.mesh.geometry.dispose();
		this.mesh.geometry = this.points.length < 2 ? new THREE.BufferGeometry()
			: new THREE.TubeGeometry( new THREE.CatmullRomCurve3( this.points ), this.points.length * 3, this.radius, 8, false );

	}

	remove() {

		this.mesh.geometry.dispose();
		this.mesh.material.dispose();
		drawing.remove( this.mesh );

	}

}

const strokes = [];
const undo = () => { const stroke = strokes.pop(); trails.fading.delete( stroke ); stroke?.remove(); };
const clear = () => { while ( strokes.length ) undo(); pinch.stroke = null; trails.clear(); };

// --- 4. Pinch mode: draw with thumb and index finger ------------------------
const pinch = {

	detector: new PinchDetector( { close: .25, open: .4 } ),
	pen: null, // smoothed pen position
	stroke: null, // the stroke being drawn

	update( points ) {

		const size = handSize( points, state.aspect );
		handSkeleton.pose( points.map( point => toWorld( point, size, { aspect: state.aspect } ) ) );

		const ratio = pinchRatio( points, state.aspect );
		ui.pinch.value = Math.min( ratio, 1.2 );
		const pinched = this.detector.update( ratio );
		this.pen = smooth( this.pen, toWorld( pinchPoint( points ), size, { aspect: state.aspect } ) );
		pen.position.set( ...this.pen );
		pen.scale.setScalar( pinched ? .7 : 1 );
		if ( ! pinched ) return this.end();

		// Long tubes get slow to rebuild, so a long stroke continues as a new
		// one. The preview keeps only its last few strokes.
		if ( this.stroke?.points.length >= 300 ) this.stroke = null;
		if ( state.preview && ! this.stroke ) while ( strokes.length >= 6 ) strokes.shift().remove();
		if ( ! this.stroke ) {

			this.stroke = new Stroke( new THREE.Color().setHSL( ( strokes.length * .13 ) % 1, .75, .62 ) );
			strokes.push( this.stroke );

		}
		if ( this.stroke.add( this.pen ) ) this.stroke.build();
		pen.material.color.copy( this.stroke.mesh.material.color );

	},

	end() {

		if ( this.stroke && this.stroke.points.length < 2 ) strokes.splice( strokes.indexOf( this.stroke ), 1 )[ 0 ].remove();
		this.stroke = null;
		pen.material.color.set( 0xffffff );

	}

};

// --- 5. Trails mode: every selected joint leaves a line ---------------------
const trails = {

	active: new Map(), // joint name → its current stroke
	pens: new Map(), // joint name → smoothed position
	fading: new Set(), // ended trails, shrinking away from the tail

	selected() {

		return [ ...ui.joints.querySelectorAll( 'input:checked' ) ].map( input => input.value );

	},

	update( points ) {

		const world = points.map( point => bodyToWorld( point, { aspect: state.aspect, depth: .5 } ) );
		bodySkeleton.pose( world );
		const keep = ui.paint.checked, length = Number( ui.trail.value );
		const names = this.selected();
		for ( const name of [ ...this.active.keys() ] ) if ( ! names.includes( name ) ) this.end( name );

		for ( const name of names ) {

			const index = JOINTS[ name ];
			// Skip points MediaPipe can't see, so lines break instead of jumping.
			if ( ( points[ index ].visibility ?? 1 ) < .5 ) { this.end( name ); continue; }
			const at = smooth( this.pens.get( name ), world[ index ], .6 );
			this.pens.set( name, at );

			let stroke = this.active.get( name );
			// A big jump means tracking lost the joint or found someone else:
			// start a new line rather than stretch a tube across the screen.
			if ( stroke?.points.length && stroke.points.at( - 1 ).distanceTo( new THREE.Vector3( ...at ) ) > 1 ) {

				this.end( name );
				stroke = null;
				this.pens.set( name, at );

			}
			if ( keep && stroke?.points.length >= 300 ) {

				// Painting: freeze the full tube and continue from its last point.
				const last = stroke.points.at( - 1 );
				stroke = this.start( name );
				stroke.points.push( last.clone() );

			}
			stroke ??= this.start( name );
			if ( ! stroke.add( at ) ) continue;
			if ( ! keep ) stroke.points.splice( 0, stroke.points.length - length ); // a trail forgets its tail
			stroke.build();

		}

		// Ended trails shrink a little every update until they are gone.
		for ( const stroke of this.fading ) {

			stroke.points.splice( 0, 3 );
			if ( stroke.points.length < 2 ) {

				this.fading.delete( stroke );
				strokes.splice( strokes.indexOf( stroke ), 1 )[ 0 ].remove();

			} else stroke.build();

		}

	},

	start( name ) {

		const hue = Object.keys( JOINTS ).indexOf( name ) / Object.keys( JOINTS ).length;
		const stroke = new Stroke( new THREE.Color().setHSL( hue, .7, .62 ), .035 );
		strokes.push( stroke );
		this.active.set( name, stroke );
		return stroke;

	},

	end( name ) {

		const stroke = this.active.get( name );
		if ( stroke && stroke.points.length < 2 ) strokes.splice( strokes.indexOf( stroke ), 1 )[ 0 ].remove();
		else if ( stroke && ! ui.paint.checked ) this.fading.add( stroke ); // painting keeps ended lines
		this.active.delete( name );
		this.pens.delete( name );

	},

	clear() {

		this.active.clear();
		this.pens.clear();
		this.fading.clear();

	}

};

// --- 6. The script: read the bus, hand the landmarks to the mode ------------
// As in the editor, `this` is the object the script is attached to.
let seen = null; // the landmark array handled last frame
engine.addScript( figure, {

	update( { time } ) {

		const topic = state.mode === 'pinch' ? 'hand' : 'pose';
		if ( state.preview ) bus.publish( 'demo.' + topic + '.landmarks', ( topic === 'hand' ? previewHand : previewPose )( time / 1000 ) );
		const points = bus.get( 'vision.' + topic + '.landmarks' ) ?? ( state.preview ? bus.get( 'demo.' + topic + '.landmarks' ) : null );
		state.landmarks = points;
		this.visible = !! points;
		handSkeleton.group.visible = pen.visible = state.mode === 'pinch';
		bodySkeleton.group.visible = state.mode === 'trails';
		if ( ! points ) { pinch.end(); for ( const name of [ ...trails.active.keys() ] ) trails.end( name ); return; }
		if ( points === seen ) return; // tracking runs slower than rendering
		seen = points;
		( state.mode === 'pinch' ? pinch : trails ).update( points );

	},

	keydown( event ) {

		if ( event.key === 'z' ) undo();
		if ( event.key === 'c' ) clear();

	}

} );

// --- 7. The feed panel: the video and the landmarks MediaPipe found ---------
const feed = ui.feed.getContext( '2d' );
function drawFeed() {

	const { width, height } = ui.feed;
	feed.fillStyle = '#0b0d12';
	feed.fillRect( 0, 0, width, height );
	// Fit the video's aspect inside the panel, mirrored like a selfie view.
	const w = Math.min( width, height * state.aspect ), h = w / state.aspect;
	feed.save();
	feed.translate( ( width + w ) / 2, ( height - h ) / 2 );
	feed.scale( - 1, 1 );
	if ( media.frame && ! state.preview ) feed.drawImage( media.frame, 0, 0, w, h );
	const points = state.landmarks;
	if ( points ) {

		feed.strokeStyle = '#9fb4ff';
		feed.lineWidth = 2;
		feed.beginPath();
		for ( const [ a, b ] of state.bones ) {

			feed.moveTo( points[ a ].x * w, points[ a ].y * h );
			feed.lineTo( points[ b ].x * w, points[ b ].y * h );

		}
		feed.stroke();
		const dots = state.mode === 'pinch' ? [ [ pinchPoint( points ), pinch.detector.pinched ? '#ffd166' : '#ffffff', pinch.detector.pinched ? 7 : 4 ] ]
			: trails.selected().map( name => [ points[ JOINTS[ name ] ], '#' + ( trails.active.get( name )?.mesh.material.color.getHexString() ?? 'ffffff' ), 5 ] );
		for ( const [ p, color, radius ] of dots ) {

			feed.fillStyle = color;
			feed.beginPath();
			feed.arc( p.x * w, p.y * h, radius, 0, Math.PI * 2 );
			feed.fill();

		}

	}
	feed.restore();

}

// --- 8. Sources: preview, webcam, a mediatheque clip or a video file --------
let catalog = [];
const tracker = () => state.mode === 'pinch' ? 'hand' : 'pose';

// Mediatheque clips tagged for this mode's tracker, short ones first.
function fillSources() {

	const want = state.mode === 'pinch' ? 'hands' : 'pose';
	// Rank clips for this mode first (dance for trails, single performers),
	// then smaller files, and keep the list short.
	const score = item => ( state.mode === 'trails' && item.demos.includes( 'motion-trails' ) ? 2 : 0 ) +
		( item.tags?.includes( 'dance' ) ? 1 : 0 ) + ( item.tags?.includes( 'single' ) ? 1 : 0 );
	const clips = catalog.filter( item => item.kind === 'video' && item.demos?.includes( want ) && item.media && ( item.duration ?? 0 ) <= 60 )
		.sort( ( a, b ) => score( b ) - score( a ) || ( a.bytes ?? 0 ) - ( b.bytes ?? 0 ) ).slice( 0, 16 );
	const group = ui.source.querySelector( 'optgroup' );
	group.replaceChildren( ...clips.map( item => new Option( `${ item.title } · ${ Math.round( item.duration ) } s`, 'clip:' + item.id ) ) );
	group.hidden = ! clips.length;

}

async function useSource( value ) {

	ui.source.disabled = ui.mode.disabled = true;
	ui.credit.textContent = '';
	try {

		if ( value === 'preview' ) {

			media.stop();
			await media.track( null );
			state.preview = true;
			state.aspect = 4 / 3;
			ui.status.textContent = 'Preview: a made-up ' + ( state.mode === 'pinch' ? 'hand' : 'dancer' ) + '. Choose a source above.';

		} else {

			let source = { camera: true };
			if ( value === 'file' ) {

				const file = await pickFile();
				if ( ! file ) throw new Error( 'no file chosen' );
				source = { file };

			} else if ( value.startsWith( 'clip:' ) ) {

				const item = catalog.find( entry => entry.id === value.slice( 5 ) );
				ui.status.textContent = 'Downloading ' + item.title + '…';
				const blob = await ( await fetch( MEDIATHEQUE + item.media ) ).blob();
				source = { file: new File( [ blob ], item.id.replace( /\W+/g, '-' ) + '.webm', { type: blob.type } ) };
				ui.credit.textContent = item.credit ?? item.title;

			}
			ui.status.textContent = 'Starting the video…';
			// A fresh <video> per source: the browser lets a video element feed
			// Web Audio only once, and MediaStreams connects files for sound.
			const video = Object.assign( document.createElement( 'video' ), { playsInline: true, loop: true } );
			await media.start( video, source );
			state.aspect = video.videoWidth / video.videoHeight || state.aspect;
			state.preview = false;
			ui.status.textContent = 'Loading the MediaPipe ' + tracker() + ' model…';
			await media.track( tracker() );
			ui.status.textContent = state.mode === 'pinch' ? 'Pinch thumb and index finger to draw.' : 'Every ticked joint leaves a trail.';

		}

	} catch ( error ) {

		console.error( error );
		ui.source.value = 'preview';
		await useSource( 'preview' );
		ui.status.textContent = 'Couldn\'t start that source (' + error.message + '). Showing the preview instead.';

	}
	ui.source.disabled = ui.mode.disabled = false;
	clear();

}

function pickFile() {

	return new Promise( resolve => {

		ui.picker.value = '';
		ui.picker.onchange = () => resolve( ui.picker.files[ 0 ] );
		ui.picker.oncancel = () => resolve( null );
		ui.picker.click();

	} );

}

async function setMode( mode ) {

	state.mode = mode;
	history.replaceState( null, '', '#' + mode ); // a reload keeps the mode
	state.bones = mode === 'pinch' ? HAND_BONES : POSE_BONES;
	ui.pinchRow.hidden = mode !== 'pinch';
	ui.joints.hidden = ui.trailRow.hidden = mode !== 'trails';
	fillSources();
	// Keep the camera; anything else goes back to the preview, since a clip
	// picked for one tracker may not suit the other.
	if ( ui.source.value !== 'camera' ) ui.source.value = 'preview';
	await useSource( ui.source.value );

}

// Joint checkboxes, built from JOINTS.
// Pairs read right | left, as the mirrored view shows them; the nose spans both.
const jointOrder = [ 'nose', ...[ 'Shoulder', 'Elbow', 'Wrist', 'Index', 'Hip', 'Knee', 'Ankle', 'Foot' ].flatMap( part => [ 'right' + part, 'left' + part ] ) ];
for ( const name of jointOrder ) {

	const label = document.createElement( 'label' );
	if ( name === 'nose' ) label.style.gridColumn = 'span 2';
	label.innerHTML = `<input type="checkbox" value="${ name }"${ DEFAULT_JOINTS.includes( name ) ? ' checked' : '' }> ${ name.replace( /([A-Z])/g, ' $1' ).toLowerCase() }`;
	ui.joints.append( label );

}

ui.mode.addEventListener( 'change', () => setMode( ui.mode.value ) );
ui.source.addEventListener( 'change', () => useSource( ui.source.value ) );
ui.undo.addEventListener( 'click', undo );
ui.clear.addEventListener( 'click', clear );

// --- 9. Save the strokes as a project that threeditor opens -----------------
ui.save.addEventListener( 'click', () => {

	const project = new THREE.Scene();
	project.name = 'Air drawing';
	project.background = scene.background.clone();
	project.add( new THREE.HemisphereLight( 0xdfe8ff, 0x302838, 2.2 ), sun.clone() );
	for ( const stroke of strokes ) if ( stroke.points.length > 1 ) project.add( stroke.mesh.clone() );
	const json = {
		project: { title: 'Air drawing', renderer: 'WebGLRenderer', cameraController: 'orbit' },
		scene: project.toJSON(), camera: camera.toJSON(), viewportCamera: camera.uuid,
		environmentType: 'None', backgroundType: 'Color', scripts: {}, history: { undos: [], redos: [] }
	};
	const link = document.createElement( 'a' );
	link.href = URL.createObjectURL( new Blob( [ JSON.stringify( json ) ], { type: 'application/json' } ) );
	link.download = 'air-drawing.app.json';
	link.click();
	setTimeout( () => URL.revokeObjectURL( link.href ) );

} );

// --- 10. The host loop --------------------------------------------------------
const controls = createCameraController( camera, renderer.domElement, { mode: 'orbit', target: [ 0, 0, 0 ] } );
const resize = () => {

	renderer.setSize( innerWidth, innerHeight );
	camera.aspect = innerWidth / innerHeight;
	camera.updateProjectionMatrix();

};
addEventListener( 'resize', resize );
resize();

const clock = new THREE.Clock();
engine.start();
renderer.setAnimationLoop( () => {

	const delta = clock.getDelta();
	media.tick( performance.now() ); // read a frame and track it (about 20 times a second)
	engine.update( delta ); // runs the script
	controls.update( delta );
	drawFeed();
	engine.render( () => renderer.render( scene, camera ) );

} );

// Start in the mode named in the URL (#trails), and list the mediatheque.
ui.mode.value = location.hash === '#trails' ? 'trails' : 'pinch';
await setMode( ui.mode.value );
fetch( MEDIATHEQUE + 'catalog.json' ).then( response => response.json() ).then( items => { catalog = items; fillSources(); } )
	.catch( () => { ui.source.querySelector( 'optgroup' ).label = 'Mediathèque (offline)'; } );
window.demo = { engine, media, strokes, bus, state, useSource, setMode };
