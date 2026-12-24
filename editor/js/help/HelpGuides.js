// The guides in docs/ that the help shows, in order, and the page for each editor.

export const GUIDES = [
	[ 'start.md', 'Getting started' ],
	[ 'editor-reference.md', 'The editor' ],
	[ 'interactive-scenes.md', 'Code, animation and publishing' ],
	[ 'projection-mapping.md', 'Projection mapping' ],
	[ 'phone.md', 'Phone' ],
	[ 'addons.md', 'Add-ons' ],
	[ 'design.md', 'Design principles' ],
	[ 'development.md', 'Developing threeditor' ]
];

const reference = 'editor-reference.md#', scenes = 'interactive-scenes.md#', projection = 'projection-mapping.md#';

export const VIEW_TOPICS = {
	viewport: reference + 'workspace',
	image: projection + 'image-and-vector-editing',
	uv: projection + 'target-silhouettes-warp-and-uvs',
	mask: projection + 'multi-shape-mask-editor',
	warp: projection + 'target-silhouettes-warp-and-uvs',
	nodes: reference + 'geometry-nodes',
	compositor: reference + 'compositor',
	shader: reference + 'shader-graph',
	logic: reference + 'logic-nodes',
	timeline: scenes + 'navigate-and-play-the-timeline',
	dope: scenes + 'dope-sheet',
	curves: scenes + 'curve-editor',
	nla: scenes + 'nonlinear-animation',
	drivers: reference + 'typed-math-and-drivers',
	movie: scenes + 'movie-editor-and-tracking',
	script: scenes + 'code-scripts-and-animation',
	console: reference + 'outliner-and-properties',
	outliner: reference + 'outliner-and-properties',
	properties: reference + 'outliner-and-properties',
	files: 'addons.md#project-folders',
	assets: reference + 'asset-browser',
	spreadsheet: reference + 'outliner-and-properties',
	streams: scenes + 'streams-and-devices',
	project: scenes + 'publish',
	settings: reference + 'shortcuts-and-navigation',
	help: 'start.md#get-help-anywhere'
};

// The quick tour: what to say, and the control or area to point at.
export const TOUR = [
	[ 'This is the 3D view. Middle-drag looks around, the wheel zooms, and a click selects.', '#workspace-viewport' ],
	[ 'Every area starts with a glyph that names its editor. Click it to put another editor there.', '.workspace-editor-trigger' ],
	[ 'Add puts objects, lights, cameras and curves in the scene. Shift+A opens it at the pointer.', '[data-scene-add-menu] > .title' ],
	[ 'The Outliner lists every object in the scene. What is selected is orange in the 3D view.', '#outliner' ],
	[ 'Properties shows the settings of the selected object. The diamonds beside them keep keyframes.', '.sidebar-inspector' ],
	[ 'The timeline plays the scene. Space starts and pauses it, and I keys the selected object where it is.', '#animation' ],
	[ 'Workspaces arrange the editors for a kind of work: modeling, nodes, animation, or code and music.', '#menubar .workspace-tabs' ],
	[ 'F3 finds any command by name. Right-click a button to give it a shortcut or a MIDI control.', '' ],
	[ 'Point at anything and press F1 to read about it. Examples under File are good to take apart.', '[data-help-menu] > .title' ]
];
