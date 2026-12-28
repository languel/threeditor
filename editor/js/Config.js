// persist: true reads and saves the settings in localStorage, 'read' reads
// them but keeps changes to this page (a project opened from a play link),
// false uses the defaults (a portable file).
function Config( persist = true ) {

	const name = 'threejs-editor';
	const saved = persist ? window.localStorage : null;
	const localStorage = persist === true ? saved : null;

	const userLanguage = navigator.language.split( '-' )[ 0 ];

	const suggestedLanguage = [ 'fr', 'ja', 'zh', 'ko', 'fa' ].includes( userLanguage ) ? userLanguage : 'en';

	const storage = {
		'language': suggestedLanguage,

		'autosave': true,

		'project/title': '',
		'project/editable': false,
		'project/presentationEditVisible': false,
		'project/presentation': { mode: 'page' },
		'settings/addons': [],
		'settings/trustedAddons': [],
		'project/vr': false,

		'project/camera': 'perspective',

		'project/renderer/type': 'WebGLRenderer',
		'project/renderer/antialias': true,
		'project/renderer/shadows': true,
		'project/renderer/shadowType': 1, // PCF
		'project/renderer/toneMapping': 7, // NeutralToneMapping
		'project/renderer/toneMappingExposure': 1,

		'settings/history': false,
		'settings/keymapPreset': 'blender',
		'settings/keymapOverrides': {},
		'settings/mouseNavigation': 'blender',
		'settings/emptySpaceDrag': 'select',
		'settings/zoomSpeed': 1,
		'settings/scrollInput': 'auto',
		'settings/armatureMirrorX': false,
		'settings/armatureWeightMirrorX': false,
		'settings/partialElementSelection': false,
		'settings/showObjectNames': false,
		'settings/selectionHighlight': 'outline',
		'settings/transformGizmoSize': 0.75,
		'settings/showTransformGizmo': true,
		'settings/gridVisible': true,
		'settings/viewportOverlays': true,
		'settings/overlayStatistics': true,
		'settings/overlayCursor': true,
		'settings/overlayNavigation': true,
		'settings/overlayExtras': true,
		'settings/overlayOutline': true,
		'settings/overlayAxisX': true,
		'settings/overlayAxisZ': true,
		'settings/overlayMotionCurves': true,
		'settings/motionCurvesOfAll': false,
		'settings/overlayMotionPaths': false,
		'settings/motionPathSeconds': 1.5,
		'settings/overlayGhosts': false,
		'settings/ghostCount': 3,
		'settings/ghostStep': 6, // frames
		'settings/viewportToolbar': true,
		'settings/gridStep': 1,
		'settings/modelPlacement': 'object',
		'settings/transformSnap': null,
		'settings/transformSnapTarget': 'grid',
		'settings/transformOrientation': 'global',
		'settings/timelineAutoKey': false,
		'settings/transformPivot': 'median',
		'settings/snapBase': 'closest',
		'settings/snapIndividual': null,
		'settings/snapAbsolute': false,
		'settings/snapAlignRotation': false,
		'settings/snapBackface': false,
		'settings/snapExcludeUnselectable': true,
		'settings/snapAffect': [ 'translate' ],
		'settings/snapRotationIncrement': 5,
		'settings/snapRotationPrecision': 1,
		'settings/proportional': false,
		'settings/proportionalFalloff': 'smooth',
		'settings/proportionalSize': 1,
		'settings/proportionalConnected': false,
		'settings/proportionalProjected': false,
		'settings/emulateThreeButtonMouse': true,
		'settings/emulateNumpad': true,
		'settings/viewportXRay': false,
		'settings/autoHideMenubar': false,
		'settings/theme': 'studio',
		'settings/userThemes': {},
		'settings/uiStyle': 'compact',
		'settings/pencilPresets': [],
		'settings/uiFont': 'system',
		'settings/glyphTabs': true,
		'settings/glyphButtons': true,
		'settings/glyphHeaders': false,
		'settings/glyphFields': false,
		'settings/glyphMenus': false,
		'settings/codeEditor': { font: 'Menlo', fontSize: 13, ligatures: false, completion: true, lint: true, lineNumbers: true, folding: true, wrap: false },

		'settings/shortcuts/translate': 'w',
		'settings/shortcuts/rotate': 'e',
		'settings/shortcuts/scale': 'r',
		'settings/shortcuts/undo': 'z',
		'settings/shortcuts/focus': 'f',
		'settings/shortcuts/perspective': 'p',
		'settings/shortcuts/orthographic': 'o',
		'settings/shortcuts/selectAll': 'a'
	};

	if ( localStorage && localStorage[ name ] === undefined ) {

		localStorage[ name ] = JSON.stringify( storage );

	} else if ( saved && saved[ name ] !== undefined ) {

		const data = JSON.parse( saved[ name ] );

		for ( const key in data ) {

			storage[ key ] = data[ key ];

		}

		// Add-ons were called plugins; carry their settings over once.
		for ( const [ old, key ] of [ [ 'settings/plugins', 'settings/addons' ], [ 'settings/trustedPlugins', 'settings/trustedAddons' ] ] ) {

			if ( data[ old ] !== undefined && data[ key ] === undefined ) storage[ key ] = data[ old ];
			delete storage[ old ];

		}
		// The automatic pivot became Blender's default, Median Point.
		if ( storage[ 'settings/transformPivot' ] === 'auto' ) storage[ 'settings/transformPivot' ] = 'median';
		for ( const key of [ 'settings/transformSnap', 'settings/transformSnapTarget' ] ) {

			if ( storage[ key ] !== 'faceNearest' ) continue;
			storage[ key ] = 'face';
			storage[ 'settings/snapIndividual' ] = 'faceNearest';

		}

	}

	return {

		getKey: function ( key ) {

			return storage[ key ];

		},

		setKey: function () { // key, value, key, value ...

			for ( let i = 0, l = arguments.length; i < l; i += 2 ) {

				storage[ arguments[ i ] ] = arguments[ i + 1 ];

			}

			if ( localStorage ) localStorage[ name ] = JSON.stringify( storage );

			console.log( '[' + /\d\d\:\d\d\:\d\d/.exec( new Date() )[ 0 ] + ']', 'Saved config to LocalStorage.' );

		},

		clear: function () {

			if ( localStorage ) delete localStorage[ name ];

		}

	};

}

export { Config };
