// Motion Director: a threeditor add-on that directs a motion model as you would a dancer.
//
// Select a humanoid armature, describe the movement, choose a drawn path for the
// floor and capture the poses it must pass through. Each Generate adds a take as
// an ordinary captured strip, so the timeline, retargeting and pose tools refine it.
//
// Two models can make a take. ARDY Mini runs in this page on WebGPU and follows words.
// NVIDIA Kimodo also follows paths and poses, and runs outside the page: see
// tools/kimodo/server.py. The add-on speaks Kimodo's own constraint format and reads BVH.

const FPS = 30, MAX_SECONDS = 10, MIN_SECONDS = 1;
const PATH_STEP = 8; // Frames between path guides. Gaps leave room for weight shifts.
const KEY = 'motionDirector';

const ARDY = {
	model: 'https://huggingface.co/intsuc/Llama-3-ARDY-Mini-Core40-Browser/resolve/1c21362effeecec0454bfc0d818661525ae6b387',
	terms: 'https://huggingface.co/intsuc/Llama-3-ARDY-Mini-Core40-Browser/blob/1c21362effeecec0454bfc0d818661525ae6b387/MODEL_TERMS.md',
	megabytes: { fp16: 690, fp32: 725 }, // The model and the ONNX runtime, as downloaded.
	cache: 'ardy-mini-model-files-v1-' // The runtime's prefix in Cache Storage.
};

export const defaultBrief = { prompt: '', seconds: 5, start: 0, seed: 1, path: '', facePath: true, poses: [] };
export const briefOf = rig => ( { ...defaultBrief, ...rig.userData[ KEY ] } );

/** World points along a drawn path or pencil stroke, or null for any other object. */
export function pathPoints( THREE, object ) {

	const data = object?.geometry?.userData.modeling;
	if ( data?.kind !== 'path' || !( data.points?.length > 1 ) ) return null;
	let points = data.points.map( point => new THREE.Vector3( ...point ) );
	if ( data.smooth && points.length > 2 ) points = new THREE.CatmullRomCurve3( points, !! data.closed ).getPoints( points.length * 12 );
	else if ( data.closed ) points.push( points[ 0 ].clone() );
	object.updateWorldMatrix( true, false );
	return points.map( point => point.applyMatrix4( object.matrixWorld ) );

}

// Even speed along a flattened path. at( u ) returns the place and direction at u from 0 to 1.
function floorPath( points ) {

	const flat = points.map( ( { x, z } ) => [ x, z ] ).filter( ( p, i, all ) => ! i || Math.hypot( p[ 0 ] - all[ i - 1 ][ 0 ], p[ 1 ] - all[ i - 1 ][ 1 ] ) > 1e-6 );
	const lengths = [ 0 ];
	for ( let i = 1; i < flat.length; i ++ ) lengths.push( lengths[ i - 1 ] + Math.hypot( flat[ i ][ 0 ] - flat[ i - 1 ][ 0 ], flat[ i ][ 1 ] - flat[ i - 1 ][ 1 ] ) );
	const length = lengths.at( - 1 );
	if ( !( length > .01 ) ) throw new Error( 'The floor path is too short. Draw it across the floor.' );
	const place = distance => {

		let i = 1;
		while ( i < flat.length - 1 && lengths[ i ] < distance ) i ++;
		const t = Math.max( 0, Math.min( 1, ( distance - lengths[ i - 1 ] ) / ( lengths[ i ] - lengths[ i - 1 ] ) ) );
		return [ 0, 1 ].map( axis => flat[ i - 1 ][ axis ] + ( flat[ i ][ axis ] - flat[ i - 1 ][ axis ] ) * t );

	};
	return { length, at( u ) {

		const distance = Math.max( 0, Math.min( 1, u ) ) * length, reach = Math.min( .05, length / 4 );
		const a = place( Math.max( 0, distance - reach ) ), b = place( Math.min( length, distance + reach ) );
		return { point: place( distance ), angle: Math.atan2( b[ 0 ] - a[ 0 ], b[ 1 ] - a[ 1 ] ) };

	} };

}

/** The figure's pose as it looks now, with IK and constraints solved. */
export function capturePose( THREE, engine, scene, rig ) {

	return engine.withArmaturePose( THREE, scene, () => Object.fromEntries( engine.armatureBones( rig ).map( bone =>
		[ bone.uuid, { position: bone.position.toArray(), quaternion: bone.quaternion.toArray() } ] ) ) );

}

// How a model's skeleton stands next to the figure.
function matchSkeleton( THREE, engine, model, rig ) {

	const modelParts = engine.humanoidParts( model ), figureParts = engine.humanoidParts( rig );
	const modelFrames = engine.boneRestFrames( THREE, model ), figureFrames = engine.boneRestFrames( THREE, rig );
	const modelBody = engine.bodyFrame( THREE, modelParts, modelFrames ), figureBody = engine.bodyFrame( THREE, figureParts, figureFrames );
	const turn = modelBody.clone().multiply( figureBody.clone().invert() ); // From the figure's axes to Kimodo's.
	const legs = ( parts, frames ) => [ 'l', 'r' ].reduce( ( sum, side ) => {

		const at = part => frames.get( parts[ side ][ part ] ).head;
		return sum + at( 'thigh' ).distanceTo( at( 'shin' ) ) + at( 'shin' ).distanceTo( at( 'foot' ) );

	}, 0 );
	const scale = legs( modelParts, modelFrames ) / legs( figureParts, figureFrames );
	const home = figureFrames.get( figureParts.hips ).head.clone().applyQuaternion( turn ).multiplyScalar( scale );
	return { modelFrames, turn, scale, home, toModel: point => rig.worldToLocal( point.clone() ).applyQuaternion( turn ).multiplyScalar( scale ) };

}

/**
 * Turn a brief into a request for the Kimodo server.
 *
 * `skeleton` is the server's `/skeleton` answer. `path` is a list of world points, or null.
 * Returns `{ request, origin, lift }`; `takeClip` needs the last two to put the take back in place.
 */
export function buildRequest( THREE, engine, { rig, brief, skeleton, path = null } ) {

	const seconds = Number( brief.seconds );
	if ( !( seconds >= MIN_SECONDS && seconds <= MAX_SECONDS ) ) throw new Error( `Choose a length from ${ MIN_SECONDS } to ${ MAX_SECONDS } seconds.` );
	if ( ! brief.prompt.trim() && ! brief.poses.length && ! path ) throw new Error( 'Describe the movement, choose a floor path or add a pose.' );
	const frames = Math.round( seconds * FPS ), last = frames - 1;
	const model = engine.armatureFromBVH( THREE, engine.BVHLoader, skeleton.bvh, { name: 'Kimodo', scale: .01 } ).rig;
	const { modelFrames, home, toModel } = matchSkeleton( THREE, engine, model, rig );
	// Standing hips meet standing hips. Limb lengths differ, so matching the feet would sink one of them.
	const lift = skeleton.hips - home.y;
	const walk = path && floorPath( path.map( toModel ) );

	const posed = new Map(); // One pose per frame. A later one at the same frame wins.
	for ( const pose of brief.poses ) if ( pose.time >= 0 && pose.time <= seconds + 1e-6 ) posed.set( Math.min( last, Math.round( pose.time * FPS ) ), pose );
	const indices = [ ...posed.keys() ].sort( ( a, b ) => a - b );
	const poses = indices.length ? modelPoses( THREE, engine, rig, model, modelFrames, indices.map( index => posed.get( index ) ), skeleton.joints ) : [];
	poses.forEach( ( pose, i ) => {

		pose.root[ 1 ] += lift;
		if ( ! walk ) return;
		const { point, angle } = walk.at( indices[ i ] / last );
		[ pose.root[ 0 ], pose.root[ 2 ] ] = point;
		if ( brief.facePath ) {

			const yaw = new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 1, 0 ), angle - pose.heading );
			pose.rotations[ 0 ].premultiply( yaw );
			pose.heading = angle;

		}

	} );

	const start = walk ? walk.at( 0 ) : null;
	const first = indices[ 0 ] === 0 ? poses[ 0 ] : null;
	const origin = start ? start.point : first ? [ first.root[ 0 ], first.root[ 2 ] ] : [ home.x, home.z ];
	const local = ( [ x, z ] ) => [ x - origin[ 0 ], z - origin[ 1 ] ];
	const constraints = [];
	if ( poses.length ) constraints.push( {
		type: 'fullbody', frame_indices: indices,
		root_positions: poses.map( ( { root: [ x, y, z ] } ) => [ x - origin[ 0 ], y, z - origin[ 1 ] ] ),
		smooth_root_2d: poses.map( ( { root } ) => local( [ root[ 0 ], root[ 2 ] ] ) ),
		local_joints_rot: poses.map( pose => pose.rotations.map( axisAngle ) )
	} );
	if ( walk ) {

		const guides = [];
		for ( let frame = 0; frame < last; frame += PATH_STEP ) guides.push( frame );
		guides.push( last );
		const free = guides.filter( frame => ! posed.has( frame ) ).map( frame => ( { frame, ...walk.at( frame / last ) } ) );
		if ( free.length ) constraints.push( {
			type: 'root2d', frame_indices: free.map( guide => guide.frame ), smooth_root_2d: free.map( guide => local( guide.point ) ),
			...( brief.facePath ? { global_root_heading: free.map( ( { angle } ) => [ Math.cos( angle ), Math.sin( angle ) ] ) } : {} )
		} );

	}
	return {
		request: { prompt: brief.prompt.trim(), frames, seed: Math.round( brief.seed ), heading: first ? first.heading : start && brief.facePath ? start.angle : 0, constraints },
		origin, lift
	};

}

function axisAngle( q ) {

	const sign = q.w < 0 ? - 1 : 1;
	const sine = Math.hypot( q.x, q.y, q.z );
	const factor = sine < 1e-9 ? 2 * sign : 2 * Math.atan2( sine, sign * q.w ) / sine * sign;
	return [ q.x * factor, q.y * factor, q.z * factor ];

}

// Captured poses on Kimodo's skeleton: hips in metres and each joint's turn from the T-pose, relative to its parent.
function modelPoses( THREE, engine, rig, model, modelFrames, poses, joints ) {

	// One pose per second, so retargeting reads each pose exactly once.
	const times = poses.map( ( _, i ) => i );
	const tracks = engine.armatureBones( rig ).flatMap( bone => {

		const rest = { position: bone.userData.armatureBone.position, quaternion: bone.userData.armatureBone.quaternion };
		const values = property => poses.flatMap( pose => ( pose.bones[ bone.uuid ] ?? rest )[ property ] );
		return [ new THREE.VectorKeyframeTrack( bone.uuid + '.position', times, values( 'position' ) ),
			new THREE.QuaternionKeyframeTrack( bone.uuid + '.quaternion', times, values( 'quaternion' ) ) ];

	} );
	const { clip } = engine.retargetMotion( THREE, rig, new THREE.AnimationClip( 'Poses', times.at( - 1 ), tracks ), model, { fps: 1, floor: false } );
	const sampler = new engine.MotionSampler( model, clip );
	const index = joints.map( name => sampler.indexOf( name ) );
	if ( index.includes( - 1 ) ) throw new Error( 'The Kimodo server sent a skeleton with missing joints.' );
	const undoRest = sampler.bones.map( bone => modelFrames.get( bone ).quaternion.clone().invert() );
	return times.map( time => {

		sampler.sample( time );
		const turned = sampler.bones.map( ( _, i ) => sampler.worldRotations[ i ].clone().multiply( undoRest[ i ] ) );
		const forward = new THREE.Vector3();
		const at = name => sampler.worldPositions[ sampler.indexOf( name ) ];
		// Kimodo reads a body's direction across the hip joints.
		forward.subVectors( at( 'LeftLeg' ), at( 'RightLeg' ) ).setY( 0 );
		return {
			root: sampler.worldPositions[ index[ 0 ] ].toArray(), heading: Math.atan2( - forward.z, forward.x ),
			rotations: index.map( i => sampler.parents[ i ] < 0 ? turned[ i ] : turned[ sampler.parents[ i ] ].clone().invert().multiply( turned[ i ] ) )
		};

	} );

}

/** Fit the server's BVH answer to the figure, where the brief placed it. */
export function takeClip( THREE, engine, { rig, bvh, origin, lift, name } ) {

	const { rig: model, clip } = engine.armatureFromBVH( THREE, engine.BVHLoader, bvh, { name, scale: .01 } );
	// The file's outer joint never moves, so it can carry the whole take back into place.
	const outer = engine.armatureBones( model )[ 0 ], rest = outer.userData.armatureBone;
	// Kimodo writes the hips' full position, and BVHLoader adds the joint's offset to it again.
	const offset = engine.boneRestFrames( THREE, model ).get( engine.humanoidParts( model ).hips ).head;
	outer.userData.armatureBone = { ...rest, position: [ origin[ 0 ] - offset.x, - lift - offset.y, origin[ 1 ] - offset.z ] };
	return engine.retargetMotion( THREE, model, clip, rig, { fps: FPS, floor: false, name } ).clip;

}

/**
 * Fit ARDY Mini's answer to the figure.
 *
 * `motion` is `{ fps, frames, joints, rotations, shift }`: joint positions in metres, each joint's turn from
 * the T-pose relative to its parent as row-major 3×3 matrices, and an optional correction for the whole body.
 * `skeleton` is the model manifest's. The take starts where the figure stands, or at the beginning of `path`.
 */
export function browserTakeClip( THREE, engine, { rig, motion, skeleton, path = null, facePath = true, name } ) {

	const { fps, frames, joints, rotations, shift } = motion, count = skeleton.joint_names.length, hips = skeleton.root_index;
	const model = new THREE.Group();
	model.name = 'ARDY Mini';
	const bones = skeleton.joint_names.map( joint => Object.assign( new THREE.Bone(), { name: joint } ) );
	bones.forEach( ( bone, i ) => {

		const parent = skeleton.parents[ i ];
		bone.position.fromArray( skeleton.neutral_joints[ i ] );
		if ( parent >= 0 ) bone.position.sub( new THREE.Vector3( ...skeleton.neutral_joints[ parent ] ) );
		( bones[ parent ] ?? model ).add( bone );

	} );

	const times = Array.from( { length: frames }, ( _, frame ) => frame / fps );
	const place = Array.from( { length: frames }, ( _, frame ) => new THREE.Vector3().fromArray( joints, ( frame * count + hips ) * 3 ).add( new THREE.Vector3().fromArray( shift ?? [ 0, 0, 0 ], shift ? frame * 3 : 0 ) ) );
	const matrix = new THREE.Matrix4();
	const turns = bones.map( ( _, joint ) => times.map( ( _, frame ) => {

		const [ a, b, c, d, e, f, g, h, i ] = rotations.subarray( ( frame * count + joint ) * 9 );
		return new THREE.Quaternion().setFromRotationMatrix( matrix.set( a, b, c, 0, d, e, f, 0, g, h, i, 0, 0, 0, 0, 1 ) );

	} ) );
	// The fit reads only the rest pose, so it can be measured before the take is put in place.
	const { home, toModel } = matchSkeleton( THREE, engine, engine.armatureFromSkeleton( THREE, model.clone(), { clips: [] } ).rig, rig );
	const start = path ? floorPath( path.map( toModel ) ).at( 0 ) : null;
	if ( start && facePath ) {

		const hip = side => new THREE.Vector3().fromArray( joints, skeleton.joint_names.indexOf( side + 'UpLeg' ) * 3 );
		const across = hip( 'Left' ).sub( hip( 'Right' ) );
		const yaw = new THREE.Quaternion().setFromAxisAngle( new THREE.Vector3( 0, 1, 0 ), start.angle - Math.atan2( - across.z, across.x ) );
		for ( const point of place ) point.applyQuaternion( yaw );
		for ( const turn of turns[ hips ] ) turn.premultiply( yaw );

	}
	const [ x, z ] = start?.point ?? [ home.x, home.z ];
	const move = new THREE.Vector3( x - place[ 0 ].x, 0, z - place[ 0 ].z );
	for ( const point of place ) point.add( move );
	const tracks = [
		new THREE.VectorKeyframeTrack( bones[ hips ].uuid + '.position', times, place.flatMap( point => point.toArray() ) ),
		...bones.map( ( bone, i ) => new THREE.QuaternionKeyframeTrack( bone.uuid + '.quaternion', times, turns[ i ].flatMap( turn => turn.toArray() ) ) )
	];
	const { clips: [ clip ] } = engine.armatureFromSkeleton( THREE, model, { clips: [ new THREE.AnimationClip( name, times.at( - 1 ), tracks ) ] } );
	return engine.retargetMotion( THREE, model, clip, rig, { fps: FPS, name } ).clip;

}

/** Takes made for a figure, oldest first: `[ { clip, strip, seed, prompt } ]`. */
export function takesOf( rig, timeline ) {

	return rig.animations.filter( clip => clip.userData?.[ KEY ] ).map( clip => ( {
		clip, strip: timeline.clips.find( strip => strip.animation?.clip === clip.uuid && ! strip.target ), ...clip.userData[ KEY ]
	} ) ).filter( take => take.strip );

}

async function ask( server, path, body ) {

	let response;
	try {

		response = await fetch( server.replace( /\/+$/, '' ) + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( body ) } : {} );

	} catch {

		throw new Error( `Kimodo isn’t answering at ${ server }. Start tools/kimodo/server.py on this computer.` );

	}
	if ( ! response.ok ) throw new Error( ( await response.text() ).slice( 0, 300 ) || `Kimodo stopped with error ${ response.status }.` );
	return response;

}

/**
 * ARDY Mini in this page. `state.status` is checking, unavailable, missing, downloading or ready.
 *
 * Only `download()` may fetch the model, and only a person's click calls it. `generate()` refuses instead.
 */
export function browserModel( { load, changed = () => {}, storage = globalThis.caches } ) {

	const state = { status: 'checking', progress: 0, megabytes: 0, reason: '' };
	let runtime = null, variant = '', abort = null, opening = null, closed = false;
	const set = change => { Object.assign( state, change ); changed(); };
	const address = () => `${ ARDY.model }/${ variant }/`;

	// A finished download leaves a marker. Reading it needs no network.
	async function saved() {

		for ( const name of await storage?.keys() ?? [] ) {

			if ( ! name.startsWith( ARDY.cache ) ) continue;
			const entries = await ( await storage.open( name ) ).keys();
			if ( entries.some( ( { url } ) => url.startsWith( address() ) && url.includes( 'ardy-model-cache-complete' ) ) ) return true;

		}
		return false;

	}

	async function check() {

		try {

			const { getWebGpuCapabilities, preferredModelVariant } = await load();
			variant = preferredModelVariant( ( await getWebGpuCapabilities() ).shaderF16 );
			set( { status: await saved() ? 'ready' : 'missing', megabytes: ARDY.megabytes[ variant ] } );

		} catch ( error ) {

			set( { status: 'unavailable', reason: error.message } );

		}

	}

	async function open( signal, onProgress ) {

		const { BrowserArdyRuntime, loadModelAssets, markModelCacheComplete } = await load();
		const assets = await loadModelAssets( address(), onProgress, signal );
		const opened = await BrowserArdyRuntime.create( assets, { signal } );
		if ( closed ) { await opened.dispose(); throw new Error( 'Motion Director was turned off.' ); }
		runtime = opened;
		await markModelCacheComplete( assets );

	}

	const ready = check();
	return {
		state, ready,

		async download() {

			await ready;
			if ( state.status !== 'missing' ) return;
			abort = new AbortController();
			set( { status: 'downloading', progress: 0 } );
			// Ask the browser not to clear a download this size on its own.
			navigator.storage?.persist?.().catch( () => {} );
			try {

				await open( abort.signal, ( { stage, completed, total } ) => {

					const progress = stage === 'downloading-model' ? Math.floor( completed / total * 100 ) : 100;
					if ( progress !== state.progress ) set( { progress } );

				} );
				set( { status: 'ready' } );

			} catch ( error ) {

				const stopped = abort.signal.aborted;
				set( { status: 'missing' } );
				if ( ! stopped ) throw error;

			} finally {

				abort = null;

			}

		},

		cancel: () => abort?.abort(),

		async generate( { prompt, seconds, seed } ) {

			await ready;
			if ( state.status === 'unavailable' ) throw new Error( `ARDY Mini can’t run here. ${ state.reason }` );
			if ( state.status === 'downloading' ) throw new Error( 'ARDY Mini is still downloading.' );
			const missing = () => new Error( 'ARDY Mini isn’t downloaded yet. A person needs to click its Download button under N → Motion → Takes.' );
			if ( state.status !== 'ready' ) throw missing();
			const { fetchModelManifest, inspectModelCache, postprocessMotion } = await load();
			if ( ! runtime ) {

				// The browser may have cleared part of it since. Never fetch it again unasked.
				if ( ! ( await inspectModelCache( await fetchModelManifest( address() ) ) ).complete ) { set( { status: 'missing' } ); throw missing(); }
				opening ??= open().finally( () => { opening = null; } );
				await opening;

			}
			const { skeleton, dimensions, generation } = runtime.manifest;
			const frames = Math.round( seconds * dimensions.fps );
			if ( frames > generation.max_frames ) throw new Error( `ARDY Mini makes takes up to ${ generation.max_frames / dimensions.fps } seconds long.` );
			const made = await runtime.generate( { prompt, seed, durationFrames: Math.max( frames, generation.min_frames ) } );
			if ( ! made.localRotations ) throw new Error( 'ARDY Mini sent a take without joint rotations.' );
			const at = joint => skeleton.joint_names.indexOf( joint );
			const { rootTranslations } = postprocessMotion( {
				positions: made.joints, frameCount: made.frameCount, jointCount: skeleton.joint_names.length, rootJointIndex: skeleton.root_index,
				...( made.footContacts ? { contacts: { values: made.footContacts, channels: 4, jointIndices: [ 'LeftFoot', 'LeftToeBase', 'RightFoot', 'RightToeBase' ].map( at ) } } : {} )
			} );
			// A take shorter than the model's shortest is cut to length.
			return { skeleton, motion: { fps: dimensions.fps, frames, joints: made.joints, rotations: made.localRotations, shift: rootTranslations } };

		},

		async remove() {

			await runtime?.dispose();
			runtime = null;
			await ( await load() ).clearModelCache();
			set( { status: 'missing', progress: 0 } );

		},

		dispose() {

			closed = true;
			abort?.abort();
			runtime?.dispose();
			runtime = null;

		}
	};

}

// Engine modules sit next to the add-on. A blob-loaded copy finds them by its saved address.
const addressOf = addon => addon.url || new URL( 'addons/motion-director.js', document.baseURI ).href;
let loading = null;
function loadEngine( addon ) {

	loading ??= ( async () => {

		const base = addressOf( addon );
		const load = path => import( /* @vite-ignore */ new URL( path, base ).href );
		const [ armature, pose, humanoid, imports, retarget, sampler, timeline, loader ] = await Promise.all( [
			...[ 'Armature', 'ArmaturePose', 'Humanoid', 'SkeletonImport', 'Retarget', 'MotionSampler' ].map( name => load( `../engine/rigging/${ name }.js` ) ),
			load( '../engine/animation/TimelineData.js' ), import( 'three/addons/loaders/BVHLoader.js' )
		] );
		return { ...armature, ...pose, ...humanoid, ...imports, ...retarget, ...sampler, ...timeline, ...loader };

	} )().catch( error => { loading = null; throw error; } );
	return loading;

}

const button = ( label, title, run ) => {

	const element = document.createElement( 'button' );
	element.type = 'button';
	element.className = 'Button';
	element.textContent = label;
	element.title = title;
	element.onclick = run;
	return element;

};

const row = ( label, control ) => {

	const element = document.createElement( 'label' );
	element.className = 'md-row';
	const text = document.createElement( 'span' );
	text.textContent = label;
	element.append( text, control );
	return element;

};

const STYLE = `.md-panel { display: grid; gap: 8px; }
.md-panel textarea { box-sizing: border-box; width: 100%; min-height: 64px; resize: vertical; font: inherit; }
.md-row { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 8px; align-items: center; }
.md-row input[type="number"], .md-row select { box-sizing: border-box; width: 100%; min-width: 0; }
.md-row input[type="checkbox"], .md-line input { justify-self: start; }
.md-line { display: flex; align-items: center; gap: 6px; }
.md-line > :first-child { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: left; }
.md-list { display: grid; gap: 4px; }
.md-panel p { margin: 0; }`;

export default {
	id: 'threeditor.motion-director',
	name: 'Motion Director',
	version: '1.1.0',
	description: 'Direct generated movement with words, a drawn floor path and poses. ARDY Mini runs in the browser after a download you start. Kimodo runs on your computer.',

	options: {
		model: { type: 'string', default: 'ardy', options: { ardy: 'ARDY Mini, in this browser', kimodo: 'Kimodo, on this computer' }, label: 'Model' },
		server: { type: 'string', default: 'http://127.0.0.1:5330', label: 'Kimodo address', preference: true }
	},

	editor( ctx ) {

		const { editor, THREE, commands, execute, notify, addPanel, addTool, on, onCleanup, addon } = ctx;
		const refreshers = new Set();
		const refresh = () => refreshers.forEach( update => update() );
		let busy = null, message = '';
		const skeletons = new Map();
		let runtime = null;
		const inBrowser = ctx.options.model !== 'kimodo';
		const ardy = inBrowser ? browserModel( { changed: refresh, load: () => runtime ??= import( /* @vite-ignore */ new URL( 'vendor/ardy-mini/ardy.module.js', addressOf( addon ) ).href ).catch( error => { runtime = null; throw error; } ) } ) : null;
		if ( ardy ) onCleanup( () => ardy.dispose() );

		const isRig = object => !! object?.userData.armature;
		const figure = () => {

			for ( let object = editor.selected; object; object = object.parent ) if ( isRig( object ) ) return object;
			return null;

		};
		const requireFigure = uuid => {

			const rig = uuid ? editor.objectByUuid( uuid ) : figure();
			if ( ! isRig( rig ) ) throw new Error( 'Select a humanoid armature first.' );
			return rig;

		};
		const paths = () => {

			const found = [];
			editor.scene.traverse( object => { if ( object.geometry?.userData.modeling?.kind === 'path' ) found.push( object ); } );
			return found;

		};
		const setBrief = ( rig, change, label = 'Direct Motion' ) => {

			execute( new commands.SetValueCommand( editor, rig, 'userData', { ...rig.userData, [ KEY ]: { ...briefOf( rig ), ...change } } ), label );
			refresh();

		};
		const setTimeline = ( engine, change ) => {

			const timeline = structuredClone( engine.timelineData( editor.scene ) );
			change( timeline );
			const command = new commands.SetValueCommand( editor, editor.scene, 'userData', { ...editor.scene.userData, timeline } );
			command.updatable = false;
			return command;

		};
		const show = () => editor.timeline?.seek( editor.timeline.time );
		const editable = () => { if ( editor.streams?.playing ) throw new Error( 'Stop Play first.' ); };

		async function addPose( uuid ) {

			const engine = await loadEngine( addon );
			editable();
			const rig = requireFigure( uuid ), brief = briefOf( rig );
			const time = ( editor.timeline?.time ?? 0 ) - brief.start;
			if ( time < - 1e-6 || time > brief.seconds + 1e-6 ) throw new Error( `Move the playhead between ${ brief.start } and ${ brief.start + brief.seconds } seconds.` );
			const pose = { id: THREE.MathUtils.generateUUID(), time: Math.max( 0, Math.round( time * FPS ) / FPS ), bones: capturePose( THREE, engine, editor.scene, rig ) };
			const poses = [ ...brief.poses.filter( other => Math.abs( other.time - pose.time ) > .5 / FPS ), pose ].sort( ( a, b ) => a.time - b.time );
			setBrief( rig, { poses }, 'Add Directed Pose' );
			return { id: pose.id, time: pose.time };

		}

		// Both answer with a function that fits the take to the figure once it has a name.
		async function askKimodo( engine, rig, brief, path ) {

			const server = ctx.options.server;
			if ( ! skeletons.has( server ) ) skeletons.set( server, await ( await ask( server, '/skeleton' ) ).json() );
			const { request, origin, lift } = buildRequest( THREE, engine, { rig, brief, skeleton: skeletons.get( server ), path } );
			const bvh = await ( await ask( server, '/generate', request ) ).text();
			return name => takeClip( THREE, engine, { rig, bvh, origin, lift, name } );

		}

		async function askArdy( engine, rig, brief, path ) {

			if ( ! brief.prompt ) throw new Error( 'Describe the movement. ARDY Mini works from words.' );
			const { skeleton, motion } = await ardy.generate( brief );
			return name => browserTakeClip( THREE, engine, { rig, motion, skeleton, path, facePath: brief.facePath, name } );

		}

		async function generate( uuid ) {

			if ( busy ) throw new Error( 'A take is already being made.' );
			editable();
			const rig = requireFigure( uuid ), brief = briefOf( rig );
			busy = rig;
			message = inBrowser ? 'Making a take in this browser…' : 'Waiting for Kimodo…';
			refresh();
			try {

				const engine = await loadEngine( addon );
				const line = brief.path ? editor.objectByUuid( brief.path ) : null;
				if ( brief.path && ! line ) throw new Error( 'The floor path was deleted. Choose another one.' );
				rig.updateWorldMatrix( true, false );
				const path = line && pathPoints( THREE, line ), prompt = brief.prompt.trim(), seed = Math.round( brief.seed );
				const fit = await ( inBrowser ? askArdy : askKimodo )( engine, rig, { ...brief, prompt, seed }, path );
				if ( editor.objectByUuid( rig.uuid ) !== rig ) throw new Error( 'The figure was removed while the take was being made.' );
				editable();
				const name = `Take ${ takesOf( rig, engine.timelineData( editor.scene ) ).length + 1 }`;
				const clip = fit( name );
				clip.userData = { [ KEY ]: { seed, prompt, model: inBrowser ? 'ardy' : 'kimodo' } };
				const animations = new commands.SetValueCommand( editor, rig, 'animations', [ ...rig.animations, clip ] );
				animations.updatable = false;
				const strip = { id: THREE.MathUtils.generateUUID(), name, start: brief.start, duration: clip.duration, tracks: [], animation: { object: rig.uuid, clip: clip.uuid } };
				const place = setTimeline( engine, timeline => {

					for ( const take of takesOf( rig, timeline ) ) take.strip.mute = true;
					timeline.clips.push( strip );

				} );
				// The next take differs unless the artist types this seed again.
				const next = new commands.SetValueCommand( editor, rig, 'userData', { ...rig.userData, [ KEY ]: { ...briefOf( rig ), seed: seed + 1 } } );
				next.updatable = false;
				execute( new commands.MultiCmdsCommand( editor, [ animations, place, next ] ), 'Generate Take' );
				show();
				message = `${ name } is on the timeline.`;
				return { take: clip.uuid, name, strip: strip.id, seed, duration: clip.duration };

			} catch ( error ) {

				message = error.message;
				throw error;

			} finally {

				busy = null;
				refresh();

			}

		}

		async function chooseTake( id, uuid ) {

			const engine = await loadEngine( addon );
			editable();
			const rig = requireFigure( uuid );
			if ( ! takesOf( rig, engine.timelineData( editor.scene ) ).some( take => take.clip.uuid === id ) ) throw new Error( 'That take is no longer on the timeline.' );
			execute( setTimeline( engine, timeline => {

				for ( const { clip, strip } of takesOf( rig, timeline ) ) {

					if ( clip.uuid === id ) delete strip.mute;
					else strip.mute = true;

				}

			} ), 'Choose Take' );
			show();
			refresh();

		}

		// What ARDY Mini needs or leaves out, with the download offered and never started for someone.
		function ardyNotes( brief ) {

			const { status, megabytes, progress, reason } = ardy.state;
			const note = ( ...content ) => {

				const element = document.createElement( 'p' );
				element.className = 'addon-status';
				element.append( ...content );
				return element;

			};
			const notes = [];
			if ( status === 'unavailable' ) return [ note( `ARDY Mini can’t run here. ${ reason }` ) ];
			if ( status === 'checking' ) return [ note( 'Checking this browser…' ) ];
			if ( status === 'missing' ) {

				const terms = document.createElement( 'a' );
				Object.assign( terms, { href: ARDY.terms, target: '_blank', rel: 'noopener', textContent: 'Model terms' } );
				notes.push(
					note( `ARDY Mini is a ${ megabytes } MB download, kept in this browser. Use Wi-Fi. It hasn’t been tested on phones.` ),
					note( 'Built with Meta Llama 3. Licensed by NVIDIA Corporation under the NVIDIA Open Model License. ', terms ),
					button( `Download ${ megabytes } MB`, 'Download ARDY Mini to this browser', attempt( () => { message = ''; return ardy.download(); } ) )
				);

			} else if ( status === 'downloading' ) notes.push(
				note( progress < 100 ? `Downloading ARDY Mini: ${ progress }% of ${ megabytes } MB` : 'Starting ARDY Mini…' ),
				button( 'Stop', 'Stop the download. It carries on from here next time.', () => ardy.cancel() )
			);
			else {

				if ( brief.path || brief.poses.length ) notes.push( note( `ARDY Mini follows the words only. ${ brief.path ? 'The take starts where the floor path begins. ' : '' }Use Kimodo to follow a path or poses.` ) );
				const remove = button( 'Remove download', `Free the ${ megabytes } MB ARDY Mini uses in this browser`, attempt( () => ardy.remove() ) );
				remove.disabled = !! busy;
				notes.push( remove );

			}
			return notes;

		}

		const attempt = task => () => Promise.resolve().then( task ).catch( error => notify( error.message ) );
		const style = document.createElement( 'style' );
		style.textContent = STYLE;
		document.head.append( style );
		onCleanup( () => style.remove() );

		function panel( element, build ) {

			let engine = null;
			element.classList.add( 'md-panel' );
			const update = () => {

				// Keep the field being typed in.
				if ( element.contains( document.activeElement ) && /^(INPUT|TEXTAREA|SELECT)$/.test( document.activeElement.tagName ) ) return;
				element.replaceChildren();
				const rig = figure();
				if ( rig ) build( element, rig, engine );
				else {

					const hint = document.createElement( 'p' );
					hint.className = 'addon-status';
					hint.textContent = 'Select a humanoid armature.';
					element.append( hint );

				}

			};
			loadEngine( addon ).then( loaded => { engine = loaded; update(); }, error => notify( error.message ) );
			const listeners = [ 'objectSelected', 'sceneGraphChanged', 'objectChanged' ].map( name => on( name, update ) );
			element.addEventListener( 'focusout', () => setTimeout( update ) );
			refreshers.add( update );
			update();
			return () => { listeners.forEach( remove => remove() ); refreshers.delete( update ); };

		}

		addPanel( { id: 'brief', title: 'Direction', tab: 'Motion', render: element => panel( element, ( body, rig ) => {

			const brief = briefOf( rig );
			const prompt = document.createElement( 'textarea' );
			prompt.value = brief.prompt;
			prompt.placeholder = 'A dancer sinks into the left hip, then unfolds the right arm slowly';
			prompt.setAttribute( 'aria-label', 'Movement' );
			prompt.onchange = () => setBrief( rig, { prompt: prompt.value } );
			const number = ( key, min, max, step ) => {

				const input = document.createElement( 'input' );
				Object.assign( input, { type: 'number', min, max, step, value: brief[ key ] } );
				input.onchange = () => {

					const value = Number( input.value );
					if ( input.value === '' || ! Number.isFinite( value ) ) input.value = briefOf( rig )[ key ];
					else setBrief( rig, { [ key ]: Math.max( min, Math.min( max, value ) ) } );

				};
				return input;

			};
			const path = document.createElement( 'select' );
			path.append( new Option( 'None', '' ), ...paths().map( object => new Option( object.name || 'Path', object.uuid ) ) );
			path.value = brief.path;
			path.onchange = () => setBrief( rig, { path: path.value } );
			body.append( prompt, row( 'Seconds', number( 'seconds', MIN_SECONDS, MAX_SECONDS, .5 ) ), row( 'Starts at', number( 'start', 0, 1e5, .1 ) ), row( 'Floor path', path ) );
			if ( brief.path ) {

				const face = document.createElement( 'input' );
				face.type = 'checkbox';
				face.checked = brief.facePath;
				face.onchange = () => setBrief( rig, { facePath: face.checked } );
				body.append( row( 'Face along it', face ) );

			}
			body.append( row( 'Seed', number( 'seed', 0, 2 ** 31 - 1, 1 ) ) );

		} ) } );

		addPanel( { id: 'poses', title: 'Poses', tab: 'Motion', render: element => panel( element, ( body, rig ) => {

			const brief = briefOf( rig ), list = document.createElement( 'div' );
			list.className = 'md-list';
			for ( const pose of brief.poses ) {

				const line = document.createElement( 'div' );
				line.className = 'md-line';
				line.append(
					button( `${ pose.time.toFixed( 2 ) } s`, 'Move the playhead here', () => editor.timeline?.seek( brief.start + pose.time ) ),
					button( 'Remove', 'Remove this pose from the direction', () => setBrief( rig, { poses: briefOf( rig ).poses.filter( other => other.id !== pose.id ) }, 'Remove Directed Pose' ) )
				);
				list.append( line );

			}
			body.append( list, button( 'Add pose at playhead', 'The take will pass through the figure’s current pose at this time', attempt( () => addPose() ) ) );

		} ) } );

		addPanel( { id: 'takes', title: 'Takes', tab: 'Motion', render: element => panel( element, ( body, rig, engine ) => {

			const list = document.createElement( 'div' );
			list.className = 'md-list';
			for ( const take of engine ? takesOf( rig, engine.timelineData( editor.scene ) ) : [] ) {

				const line = document.createElement( 'label' ), text = document.createElement( 'span' ), radio = document.createElement( 'input' );
				line.className = 'md-line';
				text.textContent = `${ take.strip.name } (seed ${ take.seed })`;
				text.title = take.prompt;
				Object.assign( radio, { type: 'radio', name: 'md-take', checked: ! take.strip.mute } );
				radio.onchange = () => { radio.blur(); attempt( () => chooseTake( take.clip.uuid ) )(); };
				line.append( text, radio );
				list.append( line );

			}
			const model = document.createElement( 'select' );
			model.append( new Option( 'ARDY Mini, in this browser', 'ardy' ), new Option( 'Kimodo, on this computer', 'kimodo' ) );
			model.value = inBrowser ? 'ardy' : 'kimodo';
			model.disabled = !! busy || ardy?.state.status === 'downloading';
			model.onchange = () => { model.blur(); attempt( () => ctx.setOptions( { model: model.value } ) )(); };
			const run = button( busy ? 'Generating…' : 'Generate take', 'Make a new take. Earlier takes stay on the timeline, muted.', () => generate().catch( () => {} ) );
			run.disabled = !! busy || !! ardy && ardy.state.status !== 'ready';
			const status = document.createElement( 'p' );
			status.className = 'addon-status';
			status.setAttribute( 'role', 'status' );
			status.textContent = message;
			body.append( list, row( 'Model', model ), ...( ardy ? ardyNotes( briefOf( rig ) ) : [] ), run, status );

		} ) } );

		const armature = { type: 'string', description: 'Armature UUID. Defaults to the selected one.' };
		addTool( {
			name: 'brief', description: 'Set and read the direction for a figure’s generated motion: prompt, length, start, floor path and seed. Omitted values stay. Undoable.',
			inputSchema: { type: 'object', properties: {
				armature, prompt: { type: 'string', description: 'One performer and what they do, in plain words.' },
				seconds: { type: 'number', minimum: MIN_SECONDS, maximum: MAX_SECONDS }, start: { type: 'number', minimum: 0, description: 'Timeline time in seconds.' },
				path: { type: 'string', description: 'UUID of a path or pencil stroke on the floor. Empty for none.' },
				facePath: { type: 'boolean' }, seed: { type: 'integer', minimum: 0 }
			} },
			run( { armature: uuid, ...change } ) {

				const rig = requireFigure( uuid );
				if ( change.path && ! pathPoints( THREE, editor.objectByUuid( change.path ) ) ) throw new Error( 'Choose a drawn path or pencil stroke.' );
				if ( Object.keys( change ).length ) setBrief( rig, change );
				const { poses, ...brief } = briefOf( rig );
				return { armature: rig.uuid, ...brief, poses: poses.map( ( { id, time } ) => ( { id, time } ) ) };

			}
		} );
		addTool( {
			name: 'add_pose', description: 'Capture the figure’s pose at the playhead. Generated takes pass through it at that time. Undoable.',
			inputSchema: { type: 'object', properties: { armature } }, run: ( { armature: uuid } ) => addPose( uuid )
		} );
		addTool( {
			name: 'generate', description: 'Generate a take from the direction and place it on the timeline. Earlier takes are muted, not removed. ARDY Mini follows only the prompt, and a person must have downloaded it first. Kimodo also follows the path and poses, and needs its server. Can take minutes.',
			inputSchema: { type: 'object', properties: { armature } }, run: ( { armature: uuid } ) => generate( uuid )
		} );
		addTool( {
			name: 'choose_take', description: 'Play one generated take and mute the figure’s others. Undoable.',
			inputSchema: { type: 'object', properties: { armature, take: { type: 'string', description: 'Clip UUID returned by generate.' } }, required: [ 'take' ] },
			run: async ( { armature: uuid, take } ) => { await chooseTake( take, uuid ); return { take }; }
		} );

	}
};
