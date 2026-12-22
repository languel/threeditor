import { vrmBoneMap } from './streams/PoseDriver.js';
import * as THREE from 'three';

import { TGALoader } from 'three/addons/loaders/TGALoader.js';

import { AddObjectCommand } from './commands/AddObjectCommand.js';
import { SetSceneCommand } from './commands/SetSceneCommand.js';

import { LoaderUtils } from './LoaderUtils.js';
import { isTextureAsset, storeSourceFiles } from './ProjectAssets.js';

import { scanFileKind, loadScanGeometry } from './assets/ScanFiles.js';
import { markModelReference } from './modeling/ReferenceObjects.js';
import { splatScript, splatFileType } from './assets/SplatObjects.js?v=splat-filters';
import { AddScriptCommand } from './commands/AddScriptCommand.js';
import { MultiCmdsCommand } from './commands/MultiCmdsCommand.js?v=user-data-section-2';
import { GLTFImportDialog } from './GLTFImportDialog.js';
import { importMotion } from './rigging/MotionTools.js';

import { unzipSync, strFromU8 } from 'three/addons/libs/fflate.module.js';
import { appAlert } from './AppDialog.js?v=app-dialogs-2';

function Loader( editor ) {

	const scope = this;

	this.texturePath = '';

	this.loadItemList = function ( items ) {

		LoaderUtils.getFilesFromItemList( items, function ( files, filesMap ) {

			scope.loadFiles( files, filesMap );

		} );

	};

	this.loadAsset = function ( path, options = {} ) {

		const entry = editor.sourceFiles?.get( path );
		if ( ! entry ) return;
		const filesMap = Object.fromEntries( ( entry.batch || [ path ] )
			.filter( key => editor.sourceFiles.has( key ) )
			.map( key => [ key, editor.sourceFiles.get( key ).file ] ) );
		filesMap[ path ] = entry.file;
		return scope.loadFiles( [ entry.file ], filesMap, new Map( [ [ entry.file, path ] ] ), options );

	};

	// Asset-browser placement is explicit: import a model without a scene-replacement dialog.
	this.importGLTFAsset = async function ( path, { position, metadata, canCommit, commit = true, stripPresentation = false } = {} ) {
		const entry = editor.sourceFiles.get( path );
		const urls = [], failed = [];
		const manager = new THREE.LoadingManager();
		manager.onError = url => failed.push( url );
		const base = new URL( './', new URL( path, 'https://assets.invalid/' ) );
		manager.setURLModifier( url => {
			if ( /^(data:|blob:)/.test( url ) ) return url;
			if ( /^(?:\.\.\/)?examples\/jsm\/libs\/(basis|draco)\//.test( url ) ) return THREE.DefaultLoadingManager.resolveURL( url );
			const key = decodeURIComponent( new URL( url, base ).pathname.slice( 1 ) );
			const resource = editor.sourceFiles.get( key );
			if ( ! resource ) throw new Error( 'Missing model dependency: ' + key );
			const objectURL = URL.createObjectURL( resource.file ); urls.push( objectURL ); return objectURL;
		} );
		const loader = await createGLTFLoader( manager );
		try {
			const result = await loader.parseAsync( await entry.file.arrayBuffer(), base.href );
			if ( canCommit && ! canCommit() ) throw new Error( 'The project changed while importing this model. Try again.' );
			if ( failed.length ) throw new Error( 'Model dependency could not be decoded: ' + failed.join( ', ' ) );
			const object = result.scene;
			const bones = vrmBoneMap( result );
			if ( bones && Object.keys( bones ).length ) object.userData.vrmBones = bones;
			if ( stripPresentation ) {
				const remove = []; object.traverse( child => { if ( child.isCamera || child.isLight || child.isHelper ) remove.push( child ); } );
				for ( const child of remove ) child.removeFromParent();
				object.background = null; object.environment = null; object.fog = null;
				object.userData.assetObject = { type: 'model', stripPresentation: true };
			}
			object.name = metadata?.title || entry.file.name;
			object.userData.sourceFile = entry.file.name;
			object.userData.sourceAssetPath = path;
			if ( metadata ) object.userData.asset = metadata;
			object.animations.push( ...result.animations );
			if ( position ) object.position.add( position );
			if ( commit ) editor.execute( new AddObjectCommand( editor, object ) );
			return object;
		} finally {
			loader.dracoLoader.dispose(); loader.ktx2Loader.dispose();
			for ( const url of urls ) URL.revokeObjectURL( url );
		}
	};

	this.loadFiles = function ( files, filesMap, sourcePaths, options = {} ) {

		if ( files.length > 0 ) {

			filesMap = filesMap || LoaderUtils.createFilesMap( files );

			sourcePaths ||= storeSourceFiles( editor, filesMap );

			const normalizeLookupPath = function ( path ) {

				let normalized = String( path || '' ).replace( /\\/g, '/' );
				const queryIndex = normalized.indexOf( '?' );
				if ( queryIndex !== - 1 ) normalized = normalized.slice( 0, queryIndex );
				const hashIndex = normalized.indexOf( '#' );
				if ( hashIndex !== - 1 ) normalized = normalized.slice( 0, hashIndex );

				while ( normalized.startsWith( './' ) ) normalized = normalized.slice( 2 );
				while ( normalized.startsWith( '../' ) ) normalized = normalized.slice( 3 );
				while ( normalized.startsWith( '/' ) ) normalized = normalized.slice( 1 );

				try {

					normalized = decodeURIComponent( normalized );

				} catch ( e ) { /* malformed URI — keep as-is */ }

				normalized = normalized.normalize( 'NFC' );

				return normalized;

			};

			const createFileFinder = function ( map ) {

				const suffixMap = {};
				const warnedAmbiguous = new Set();

				const addCandidate = function ( suffix, candidate ) {

					if ( ! suffixMap[ suffix ] ) suffixMap[ suffix ] = [];
					suffixMap[ suffix ].push( candidate );

				};

				for ( const rawKey in map ) {

					const key = normalizeLookupPath( rawKey );
					const file = map[ rawKey ];
					if ( key === '' || ! file ) continue;

					const parts = key.split( '/' );

					for ( let i = 0; i < parts.length; i ++ ) {

						const suffix = parts.slice( i ).join( '/' );
						if ( suffix !== '' ) addCandidate( suffix, { key, file } );

					}

				}

				for ( const suffix in suffixMap ) {

					suffixMap[ suffix ].sort( function ( a, b ) {

						if ( a.key.length !== b.key.length ) return a.key.length - b.key.length;
						if ( a.key < b.key ) return - 1;
						if ( a.key > b.key ) return 1;
						return 0;

					} );

				}

				return function findFile( url ) {

					const lookup = normalizeLookupPath( url );
					if ( lookup === '' ) return null;

					const candidates = suffixMap[ lookup ];
					if ( ! candidates || candidates.length === 0 ) return null;
					if ( candidates.length === 1 ) return candidates[ 0 ];

					for ( let i = 0; i < candidates.length; i ++ ) {

						if ( candidates[ i ].key === lookup ) return candidates[ i ];

					}

					if ( ! warnedAmbiguous.has( lookup ) ) {

						console.warn( 'Loader: Ambiguous file reference "' + lookup + '". Using "' + candidates[ 0 ].key + '".' );
						warnedAmbiguous.add( lookup );

					}

					return candidates[ 0 ];

				};

			};

			const findFile = createFileFinder( filesMap );

			const manager = new THREE.LoadingManager();
			manager.setURLModifier( function ( url ) {

				const resolved = findFile( url );

				if ( resolved ) {

					console.log( 'Loading', url );

					return URL.createObjectURL( resolved.file );

				}

				return THREE.DefaultLoadingManager.resolveURL( url );

			} );

			manager.addHandler( /\.tga$/i, new TGALoader() );

			const pending = Array.from( files, file => scope.loadFile( file, manager, sourcePaths.get( file ), options ) );
			return Promise.all( pending );

		}

	};

	this.loadFile = function ( file, manager, sourcePath, options = {} ) {

		function addObject( object, script ) {
			object.userData.sourceFile = file.name;
			object.userData.sourceAssetPath = sourcePath;
			if ( options.canCommit && ! options.canCommit() ) return;
			if ( options.position ) object.position.add( options.position );
			if ( options.metadata ) object.userData.asset = options.metadata;
			const add = new AddObjectCommand( editor, object );
			editor.execute( script ? new MultiCmdsCommand( editor, [ add, new AddScriptCommand( editor, object, script ) ] ) : add );
			return object;
		}

		const filename = file.name;
		const extension = filename.split( '.' ).pop().toLowerCase();

		if ( /^(ply|pcd|xyz|spz|sog|rad|splat|vdb)$/.test( extension ) ) {

			return ( async () => {

				const workspace = editor.sourceFiles;
				const kind = extension === 'vdb' ? 'volume' : await scanFileKind( file );
				const script = kind === 'splat' ? splatScript( 'assets/' + sourcePath, splatFileType( filename ) ) : null;
				const scan = script ? new THREE.Group() : kind === 'volume' ? await ( await import( './assets/VolumeReference.js' ) ).loadVolumeReference( file ) : await loadScanGeometry( file, kind );
				if ( script ) scan.userData.assetObject = { type: 'gaussian-splat', path: sourcePath };
				if ( options.reference && kind !== 'volume' ) markModelReference( scan, script ? 'splat' : scan.isPoints ? 'points' : 'mesh' );
				if ( editor.sourceFiles !== workspace || options.canCommit && ! options.canCommit() ) {

					scan.geometry?.dispose();
					scan.material?.dispose();
					return;

				}
				const entry = workspace.get( sourcePath );
				if ( entry && kind ) entry.asset = { ...entry.asset, kind };
				scan.name = options.metadata?.title || ( kind === 'volume' ? scan.name : filename );
				const added = addObject( scan, script );
				if ( entry && kind ) editor.signals.assetsChanged.dispatch();
				return added;

			} )().catch( error => {

				if ( options.canCommit ) throw error;
				console.error( 'Scan import:', error );
				editor.assetBrowser?.status?.( 'Scan import: ' + error.message, true );
				editor.assetBrowser?.reveal?.();

			} );

		}

		const reader = new FileReader();
		reader.addEventListener( 'progress', function ( event ) {

			const size = '(' + editor.utils.formatNumber( Math.floor( event.total / 1000 ) ) + ' KB)';
			const progress = Math.floor( ( event.loaded / event.total ) * 100 ) + '%';

			console.log( 'Loading', filename, size, progress );

		} );

		switch ( extension ) {

			case '3dm':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					const { Rhino3dmLoader } = await import( 'three/addons/loaders/3DMLoader.js' );

					const loader = new Rhino3dmLoader();
					loader.setLibraryPath( 'https://cdn.jsdelivr.net/npm/rhino3dm@8.32.1/' );
					loader.parse( contents, function ( object ) {

						object.name = filename;

						addObject( object );

					}, function ( error ) {

						console.error( error );

					} );

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case '3ds':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const { TDSLoader } = await import( 'three/addons/loaders/TDSLoader.js' );

					const loader = new TDSLoader();
					const object = loader.parse( event.target.result );

					addObject( object );

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case '3mf':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const { ThreeMFLoader } = await import( 'three/addons/loaders/3MFLoader.js' );

					const loader = new ThreeMFLoader();
					const object = loader.parse( event.target.result );

					addObject( object );

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case 'amf':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const { AMFLoader } = await import( 'three/addons/loaders/AMFLoader.js' );

					const loader = new AMFLoader();
					const amfobject = loader.parse( event.target.result );

					addObject( amfobject );

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case 'bvh':

			{

				reader.addEventListener( 'load', function ( event ) {

					try { importMotion( editor, event.target.result, { name: filename.replace( /\.bvh$/i, '' ) } ); }
					catch ( error ) { appAlert( error.message ); }

				}, false );
				reader.readAsText( file );

				break;

			}

			case 'dae':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					const { ColladaLoader } = await import( 'three/addons/loaders/ColladaLoader.js' );

					const loader = new ColladaLoader( manager );
					const collada = loader.parse( contents );

					collada.scene.name = filename;

					addObject( collada.scene );

				}, false );
				reader.readAsText( file );

				break;

			}

			case 'drc':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					const { DRACOLoader } = await import( 'three/addons/loaders/DRACOLoader.js' );

					const loader = new DRACOLoader();
					loader.setDecoderPath( '../examples/jsm/libs/draco/' );
					loader.parse( contents, function ( geometry ) {

						let object;

						if ( geometry.index !== null ) {

							const material = new THREE.MeshStandardMaterial();

							object = new THREE.Mesh( geometry, material );
							object.name = filename;

						} else {

							const material = new THREE.PointsMaterial( { size: 0.01 } );
							material.vertexColors = geometry.hasAttribute( 'color' );

							object = new THREE.Points( geometry, material );
							object.name = filename;

						}

						loader.dispose();
						addObject( object );

					} );

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case 'fbx':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					const { FBXLoader } = await import( 'three/addons/loaders/FBXLoader.js' );

					const loader = new FBXLoader( manager );
					const object = loader.parse( contents );

					addObject( object );

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case 'vrm':
			case 'glb':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					try {

						const dialog = new GLTFImportDialog( editor.strings );
						const options = await dialog.show();

						const loader = await createGLTFLoader();

						loader.parse( contents, '', function ( result ) {

							const scene = result.scene;
							scene.name = filename;
							scene.userData.sourceFile = filename;
							scene.userData.sourceAssetPath = sourcePath;

							scene.animations.push( ...result.animations );

							if ( options.asScene ) {

								editor.execute( new SetSceneCommand( editor, scene ) );

							} else {

								addObject( scene );

							}

							loader.dracoLoader.dispose();
							loader.ktx2Loader.dispose();

						} );

					} catch ( e ) {

						// Import cancelled

					}

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case 'gltf':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					try {

						const dialog = new GLTFImportDialog( editor.strings );
						const options = await dialog.show();

						const loader = await createGLTFLoader( manager );

						loader.parse( contents, '', function ( result ) {

							const scene = result.scene;
							scene.name = filename;
							scene.userData.sourceFile = filename;
							scene.userData.sourceAssetPath = sourcePath;

							scene.animations.push( ...result.animations );

							if ( options.asScene ) {

								editor.execute( new SetSceneCommand( editor, scene ) );

							} else {

								addObject( scene );

							}

							loader.dracoLoader.dispose();
							loader.ktx2Loader.dispose();

						} );

					} catch ( e ) {

						// Import cancelled

					}

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case 'js':
			case 'json':

			{

				reader.addEventListener( 'load', function ( event ) {

					const contents = event.target.result;

					// >= 3.0

					let data;

					try {

						data = JSON.parse( contents );

					} catch ( error ) {

						appAlert( error );
						return;

					}

					handleJSON( data );

				}, false );
				reader.readAsText( file );

				break;

			}

			case 'kmz':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const { KMZLoader } = await import( 'three/addons/loaders/KMZLoader.js' );

					const loader = new KMZLoader();
					const collada = loader.parse( event.target.result );

					collada.scene.name = filename;

					addObject( collada.scene );

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case 'ldr':
			case 'mpd':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const { LDrawLoader } = await import( 'three/addons/loaders/LDrawLoader.js' );

					const loader = new LDrawLoader();
					loader.setPath( '../../examples/models/ldraw/officialLibrary/' );
					loader.parse( event.target.result, function ( group ) {

						group.name = filename;
						// Convert from LDraw coordinates: rotate 180 degrees around OX
						group.rotation.x = Math.PI;

						addObject( group );

					} );

				}, false );
				reader.readAsText( file );

				break;

			}

			case 'md2':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					const { MD2Loader } = await import( 'three/addons/loaders/MD2Loader.js' );

					const geometry = new MD2Loader().parse( contents );
					const material = new THREE.MeshStandardMaterial();

					const mesh = new THREE.Mesh( geometry, material );
					mesh.mixer = new THREE.AnimationMixer( mesh );
					mesh.name = filename;

					mesh.animations.push( ...geometry.animations );
					addObject( mesh );

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case 'obj':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					const { OBJLoader } = await import( 'three/addons/loaders/OBJLoader.js' );

					const object = new OBJLoader().parse( contents );
					object.name = filename;
					object.userData.sourceFile = filename;
					object.userData.sourceAssetPath = sourcePath;

					addObject( object );

				}, false );
				reader.readAsText( file );

				break;

			}

			case 'stl':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					const { STLLoader } = await import( 'three/addons/loaders/STLLoader.js' );

					const geometry = new STLLoader().parse( contents );
					const material = new THREE.MeshStandardMaterial();

					const mesh = new THREE.Mesh( geometry, material );
					mesh.name = filename;

					addObject( mesh );

				}, false );

				if ( reader.readAsBinaryString !== undefined ) {

					reader.readAsBinaryString( file );

				} else {

					reader.readAsArrayBuffer( file );

				}

				break;

			}

			case 'svg':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					const { SVGLoader } = await import( 'three/addons/loaders/SVGLoader.js' );

					const loader = new SVGLoader();
					const paths = loader.parse( contents ).paths;

					//

					const group = new THREE.Group();
					group.name = filename;
					group.scale.multiplyScalar( 0.1 );
					group.scale.y *= - 1;

					let renderOrder = 0;

					for ( let i = 0; i < paths.length; i ++ ) {

						const path = paths[ i ];

						// fill

						const fillMaterial = SVGLoader.createFillMaterial( path );

						if ( fillMaterial ) {

							const shapes = path.toShapes();

							for ( let j = 0; j < shapes.length; j ++ ) {

								const shape = shapes[ j ];

								const geometry = new THREE.ShapeGeometry( shape );
								const mesh = new THREE.Mesh( geometry, fillMaterial );
								mesh.renderOrder = renderOrder ++;

								group.add( mesh );

							}

						}

						// stroke

						const strokeMaterial = SVGLoader.createStrokeMaterial( path );

						if ( strokeMaterial ) {

							for ( const subPath of path.subPaths ) {

								const geometry = SVGLoader.pointsToStroke( subPath.getPoints(), path.userData.style );

								if ( geometry ) {

									const mesh = new THREE.Mesh( geometry, strokeMaterial );
									mesh.renderOrder = renderOrder ++;

									group.add( mesh );

								}

							}

						}

					}

					addObject( group );

				}, false );
				reader.readAsText( file );

				break;

			}

			case 'usd':
			case 'usda':
			case 'usdc':
			case 'usdz':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					const { USDLoader } = await import( 'three/addons/loaders/USDLoader.js' );

					const loader = new USDLoader( manager );
					loader.parse( contents, '', function ( group ) {

						group.name = filename;
						addObject( group );

					} );

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case 'vox':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					const { VOXLoader } = await import( 'three/addons/loaders/VOXLoader.js' );

					const { scene } = new VOXLoader().parse( contents );

					scene.name = filename;

					addObject( scene );

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case 'wrl':

			{

				reader.addEventListener( 'load', async function ( event ) {

					const contents = event.target.result;

					const { VRMLLoader } = await import( 'three/addons/loaders/VRMLLoader.js' );

					const result = new VRMLLoader().parse( contents );

					addObject( result );

				}, false );
				reader.readAsText( file );

				break;

			}

			case 'zip':

			{

				reader.addEventListener( 'load', function ( event ) {

					handleZIP( event.target.result );

				}, false );
				reader.readAsArrayBuffer( file );

				break;

			}

			case 'bin':
			case 'bmp':
			case 'gif':
			case 'jpg':
			case 'jpeg':
			case 'png':
			case 'tga':

				break; // These can be companion files used by other loaders.

			default:

				if ( ! isTextureAsset( file ) ) console.error( 'Unsupported file format (' + extension + ').' );

				break;

		}

	};

	function handleJSON( data ) {

		if ( data.metadata === undefined ) { // 2.0

			data.metadata = { type: 'Geometry' };

		}

		if ( data.metadata.type === undefined ) { // 3.0

			data.metadata.type = 'Geometry';

		}

		if ( data.metadata.formatVersion !== undefined ) {

			data.metadata.version = data.metadata.formatVersion;

		}

		switch ( data.metadata.type.toLowerCase() ) {

			case 'buffergeometry':

			{

				const loader = new THREE.BufferGeometryLoader();
				const result = loader.parse( data );

				const mesh = new THREE.Mesh( result );

				editor.execute( new AddObjectCommand( editor, mesh ) );

				break;

			}

			case 'geometry':

				console.error( 'Loader: "Geometry" is no longer supported.' );

				break;

			case 'object':

			{

				const loader = new THREE.ObjectLoader();
				loader.setResourcePath( scope.texturePath );

				loader.parse( data, function ( result ) {

					editor.execute( new AddObjectCommand( editor, result ) );

				} );

				break;

			}

			case 'app':

				editor.fromJSON( data );

				break;

		}

	}

	async function handleZIP( contents ) {

		const zip = unzipSync( new Uint8Array( contents ) );

		// Build a lookup map with NFC-normalized keys to handle
		// unicode normalization differences (e.g. NFD vs NFC)

		const zipLookup = {};

		for ( const path in zip ) {

			zipLookup[ path.normalize( 'NFC' ) ] = zip[ path ];

		}

		const manager = new THREE.LoadingManager();
		manager.setURLModifier( function ( url ) {

			const normalized = decodeURIComponent( url ).normalize( 'NFC' );
			const file = zipLookup[ normalized ];

			if ( file ) {

				console.log( 'Loading', url );

				const blob = new Blob( [ file.buffer ], { type: 'application/octet-stream' } );
				return URL.createObjectURL( blob );

			}

			return url;

		} );

		// Poly

		if ( zip[ 'model.obj' ] && zip[ 'materials.mtl' ] ) {

			const { MTLLoader } = await import( 'three/addons/loaders/MTLLoader.js' );
			const { OBJLoader } = await import( 'three/addons/loaders/OBJLoader.js' );

			const materials = new MTLLoader( manager ).parse( strFromU8( zip[ 'materials.mtl' ] ) );
			const object = new OBJLoader().setMaterials( materials ).parse( strFromU8( zip[ 'model.obj' ] ) );

			editor.execute( new AddObjectCommand( editor, object ) );
			return;

		}

		//

		for ( const path in zip ) {

			const file = zip[ path ];

			const extension = path.split( '.' ).pop().toLowerCase();

			switch ( extension ) {

				case 'fbx':

				{

					const { FBXLoader } = await import( 'three/addons/loaders/FBXLoader.js' );

					const loader = new FBXLoader( manager );
					const object = loader.parse( file.buffer );

					editor.execute( new AddObjectCommand( editor, object ) );

					break;

				}

				case 'glb':

				{

					try {

						const dialog = new GLTFImportDialog( editor.strings );
						const options = await dialog.show();

						const loader = await createGLTFLoader();

						loader.parse( file.buffer, '', function ( result ) {

							const scene = result.scene;

							scene.animations.push( ...result.animations );

							if ( options.asScene ) {

								editor.execute( new SetSceneCommand( editor, scene ) );

							} else {

								editor.execute( new AddObjectCommand( editor, scene ) );

							}

							loader.dracoLoader.dispose();
							loader.ktx2Loader.dispose();

						} );

					} catch ( e ) {

						// Import cancelled

					}

					break;

				}

				case 'gltf':

				{

					try {

						const dialog = new GLTFImportDialog( editor.strings );
						const options = await dialog.show();

						const loader = await createGLTFLoader( manager );

						loader.parse( strFromU8( file ), '', function ( result ) {

							const scene = result.scene;

							scene.animations.push( ...result.animations );

							if ( options.asScene ) {

								editor.execute( new SetSceneCommand( editor, scene ) );

							} else {

								editor.execute( new AddObjectCommand( editor, scene ) );

							}

							loader.dracoLoader.dispose();
							loader.ktx2Loader.dispose();

						} );

					} catch ( e ) {

						// Import cancelled

					}

					break;

				}

			}

		}

	}

	async function createGLTFLoader( manager ) {

		const { GLTFLoader } = await import( 'three/addons/loaders/GLTFLoader.js' );
		const { DRACOLoader } = await import( 'three/addons/loaders/DRACOLoader.js' );
		const { KTX2Loader } = await import( 'three/addons/loaders/KTX2Loader.js' );
		const { MeshoptDecoder } = await import( 'three/addons/libs/meshopt_decoder.module.js' );

		const dracoLoader = new DRACOLoader();
		dracoLoader.setDecoderPath( '../examples/jsm/libs/draco/gltf/' );

		const ktx2Loader = new KTX2Loader( manager );
		ktx2Loader.setTranscoderPath( '../examples/jsm/libs/basis/' );

		editor.signals.rendererDetectKTX2Support.dispatch( ktx2Loader );

		const loader = new GLTFLoader( manager );
		loader.setDRACOLoader( dracoLoader );
		loader.setKTX2Loader( ktx2Loader );
		loader.setMeshoptDecoder( MeshoptDecoder );

		return loader;

	}

}

export { Loader };
