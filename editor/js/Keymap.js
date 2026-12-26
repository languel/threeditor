import { bakePhysics } from './physics/PhysicsTools.js?v=physics';
import { shadingModes } from './ViewportShading.js?v=overlays';
import { handleGraphShortcut } from './nodes/GraphKeyboard.js';
import { hoveredTimelineProperty } from './animation/TimelineKeyControl.js?v=physics';
import { MultiCmdsCommand } from './commands/MultiCmdsCommand.js?v=midiparams';
import { RemoveObjectCommand } from './commands/RemoveObjectCommand.js';
import { SetPositionCommand } from './commands/SetPositionCommand.js';
import { SetRotationCommand } from './commands/SetRotationCommand.js';
import * as THREE from 'three';
import { hasRestriction, isVisible } from '../../engine/scene/ObjectRestrictions.js';

// A selects what the current mode works on: in Pencil mode every visible
// Pencil stroke (strokes drawn on a surface are that object's children),
// otherwise the scene's top-level objects.
function selectAllTargets( editor ) {

	const selectable = object => isVisible( object ) && ! hasRestriction( object, 'unselectable' );
	if ( editor.viewTools.mode !== 'pencil' ) return editor.scene.children.filter( selectable );
	const strokes = [];
	editor.scene.traverseVisible( object => { if ( object.userData.pencilStroke && selectable( object ) ) strokes.push( object ); } );
	return strokes;

}
import { canJoinMeshes, joinObjects } from './modeling/JoinObjects.js?v=midiparams';
import { canGroupSelection, canParentSelection, groupSelection } from './ObjectParenting.js?v=midiparams';
import { canDuplicateObjects, duplicateObjects } from './DuplicateObjects.js?v=physics';
import { armatureOf } from '../../engine/rigging/Armature.js';
import { createBoneIKTarget, setBoneIK } from './rigging/ArmatureTools.js?v=midiparams';
import { applyArmaturePose, copyArmaturePose } from './rigging/ArmaturePoseTools.js?v=midiparams';
import { canApplyObjectTransforms } from './modeling/ApplyTransforms.js?v=midiparams';
import { canRunMeshOperation, runMeshOperation } from './modeling/MeshOperations.js?v=midiparams';

const meshOperationActions = { meshSubdivide: 'subdivide', meshUnsubdivide: 'unsubdivide', meshRemesh: 'remesh', meshDecimate: 'decimate' };

const mac = /Mac|iPhone|iPad/.test( navigator.platform );
const control = mac ? 'ctrl' : 'mod';
const transportActions = [ 'transportToggle', 'transportToggleAlternate', 'transportRewind', 'transportStop', 'transportStopAlternate' ];
// Transport keys reach past the code editor. Off the Mac, Home and End move the text cursor there.
const worksInCode = ( id, event ) => transportActions.includes( id ) && ( mac || ! [ 'Home', 'End' ].includes( event.key ) ) && !! event.target.closest?.( '.CodeMirror' );

const alignCameraShortcut = control + '+alt+numpad0';
const topologySelectionActions = {
 linkedUnderPointer: 'linked', deselectLinkedUnderPointer: 'subtract', selectLinked: 'linked',
 selectMore: 'more', selectLess: 'less'
};

// A single registry drives both shortcut execution and the settings list.
const definitions = [
 ['save','Save project','File','mod+s','mod+s'],
 ['translate','Move / grab','Transform','w','g'], ['rotate','Rotate','Transform','e','r'], ['scale','Scale','Transform','r','s'],
 ['applyTransforms','Apply Transforms…','Transform','',control+'+a'],
 ['proportional','Toggle Proportional Editing','Transform','','o'], ['proportionalFalloff','Cycle Proportional Falloff','Transform','','shift+o'],
 ['addMenu','Open Add menu','Workspace','','shift+a'], ['contextMenu','Open object context menu','Workspace','',''],
 ['addComponent','Add Component','Workspace','',''],
 ['palette','Open command palette','Workspace','f3','f3'], ['paletteAlternate','Open command palette (alternate)','Workspace','mod+k','mod+k'],
 ['undo','Undo','Edit','mod+z','mod+z'], ['redo','Redo','Edit','mod+shift+z','mod+shift+z'],
 ['adjustLastOperation','Adjust Last Operation','Modeling','f9','f9'],
 ['delete','Delete selection','Edit','delete','x'], ['deleteBack','Delete selection (Backspace)','Edit','backspace','delete'],
 ['clearSelection','Clear selection','Selection','escape','escape'],
 ['pencilTool','Toggle Pencil','Modeling','d','d'],
 ['pencilRedraw','Redraw Curves with the Pencil','Modeling','',''],
 ['pencilReference','Lock or release Pencil reference or Sculpt target','Modeling','b','b'],
 ['sculptBrush','Toggle Sculpt Brush','Modeling','',''],
 ['jointPen','Toggle Joint Pen','Modeling','',''], ['bakePhysics','Bake Physics to Keyframes','Animation','',''],
 ['selectionCycle','Cycle selection tools','Modeling','','w'], ['selectionBox','Box select tool','Modeling','b','b'],
 ['selectionCircle','Circle select tool','Modeling','c','c'], ['selectionLasso','Lasso select tool','Modeling','shift+b','shift+b'],
 ['selectAll','Select all','Selection','a','a'], ['selectNone','Deselect all','Selection','','alt+a'],
 ['focus','Frame selection','View','f','numpaddecimal'], ['frameAll','Frame all','View','','home'], ['perspective','Perspective camera','View','p',''], ['orthographic','Orthographic camera','View','o',''], ['projection','Toggle perspective / orthographic','View','','numpad5'],
 ['viewFront','Front view','View','','numpad1'], ['viewBack','Back view','View','',control+'+numpad1'], ['viewRight','Right view','View','','numpad3'], ['viewLeft','Left view','View','',control+'+numpad3'], ['viewTop','Top view','View','','numpad7'], ['viewBottom','Bottom view','View','',control+'+numpad7'], ['viewCamera','Toggle active camera view','View','numpad0','numpad0'],
 ['alignActiveCamera','Align active camera to view','View',alignCameraShortcut,alignCameraShortcut],
 ['setActiveCamera','Set selected camera as active','View','',control+'+numpad0'],
 ['orbitLeft','Orbit left','Navigation','','numpad4'], ['orbitRight','Orbit right','Navigation','','numpad6'], ['orbitUp','Orbit up','Navigation','','numpad8'], ['orbitDown','Orbit down','Navigation','','numpad2'], ['flipView','Opposite view','Navigation','','numpad9'],
 ['panLeft','Pan left','Navigation','',control+'+numpad4'], ['panRight','Pan right','Navigation','',control+'+numpad6'], ['panUp','Pan up','Navigation','',control+'+numpad8'], ['panDown','Pan down','Navigation','',control+'+numpad2'], ['zoomIn','Zoom in','Navigation','','numpadadd'], ['zoomOut','Zoom out','Navigation','','numpadsubtract'],
 ['shadingPie','Viewport shading menu','View','','z'], ['toggleWireframe','Toggle wireframe','View','','shift+z'],
 ['toggleXRay','Toggle X-Ray','View','','alt+z'],
 ['navigationPie','View navigation menu','View','','backquote'], ['fly','Fly active camera','View','backquote','shift+backquote'], ['shading','Cycle viewport shading','View','z',''], ['shadingBack','Cycle viewport shading backward','View','shift+z',''],
 ['play','Play Scene','Playback','alt+p','alt+shift+p'], ['presentation','Presentation mode','Playback','mod+alt+p','mod+alt+p'],
 ['renameObject','Rename Object','Hierarchy','f2','f2'],
 ['parentObject','Set Parent','Hierarchy','',control+'+p'], ['groupObjects','Group Selected','Hierarchy','mod+g',control+'+g'],
 ['clearParent','Clear Parent','Hierarchy','','alt+p'],
 ['addBoneIK','Add IK to Bone','Rigging','','shift+i'],
 ['poseMode','Toggle Pose Mode','Rigging','',control+'+tab'],
 ['extrudeBone','Extrude Bone','Rigging','','e'],
 ['deleteBones','Delete Bones','Rigging','delete','x'],
 ['deleteBonesAlternate','Delete Bones (alternate)','Rigging','','delete'],
 ['subdivideBones','Subdivide Bones','Rigging','',''],
 ['symmetrizeBones','Symmetrize Bones','Rigging','',''],
 ['moveBonesToCollection','Move to Bone Collection','Rigging','','m'],
 ['editBoneCollectionMembership','Bone Collection Membership','Rigging','','shift+m'],
 ['copyBonePose','Copy Pose','Rigging','mod+c',control+'+c'],
 ['pasteBonePose','Paste Pose','Rigging','mod+v',control+'+v'],
 ['pasteBonePoseFlipped','Paste Pose Flipped','Rigging','mod+shift+v',control+'+shift+v'],
 ['parentBones','Set Bone Parent','Rigging','',control+'+p'],
 ['clearBoneParent','Clear Bone Parent','Rigging','','alt+p'],
 ['clearPoseLocation','Clear Pose Location','Rigging','','alt+g'],
 ['clearPoseRotation','Clear Pose Rotation','Rigging','','alt+r'],
 ['clearPoseScale','Clear Pose Scale','Rigging','','alt+s'],
 ['code','Open Script Window','Workspace','',''], ['sidebar','Toggle right dock','Workspace','',''], ['timeline','Toggle timeline','Workspace','',''],
 ['viewportSidebar','Toggle Viewport Sidebar','View','','n'],
 ['viewportToolbar','Toggle Viewport Toolbar','View','','t'],
 ['viewportOverlays','Toggle Viewport Overlays','View','','alt+shift+z'],
 ['maximizeArea','Toggle Maximize Area','Workspace',control+'+space',control+'+space'],
 ['workspaceMode','Switch Object / Edit mode','Modeling','tab','tab'],
 ['transferMode','Switch to Object Under Pointer','Modeling','alt+q','alt+q'],
 ['modePie','Switch interaction mode','Modeling','shift+q','shift+q'], ['toolPie','Current tool menu','Modeling','shift+space','shift+space'],
 ['hideSelection','Hide selected in viewport','Visibility','','h'],
 ['hideUnselected','Hide unselected in viewport','Visibility','','shift+h'],
 ['revealHidden','Reveal hidden in viewport','Visibility','','alt+h'],
 ['localView','Toggle Local View','View','','numpaddivide'],
 ['localViewAlternate','Toggle Local View (slash)','View','','/'],
 ['selectVertex','Vertex select','Modeling','1','1'], ['selectEdge','Edge select','Modeling','2','2'], ['selectFace','Face select','Modeling','3','3'],
 ['linkedUnderPointer','Select linked under pointer','Modeling','','l'],
 ['deselectLinkedUnderPointer','Deselect linked under pointer','Modeling','','shift+l'],
 ['selectLinked','Select linked','Modeling','',control+'+l'],
 ['selectMore','Select more','Modeling','',control+'+numpadadd'],
 ['selectLess','Select less','Modeling','',control+'+numpadsubtract'],
 ['invertMeshSelection','Invert element selection','Modeling','mod+i',control+'+i'],
 ['separateMesh','Separate mesh','Modeling','','p'],
 ['meshSubdivide','Subdivide mesh','Modeling','',''], ['meshUnsubdivide','Unsubdivide mesh','Modeling','',''],
 ['meshRemesh','Remesh mesh','Modeling','',''], ['meshDecimate','Decimate mesh','Modeling','',''],
 ['surfacePaintMode','Surface paint','Modeling','1',''], ['meshEditMode','Enter mesh edit mode','Modeling','2',''],
 ['meshSculptMode','Sculpt selected geometry','Modeling','3',''], ['topologyPen','Toggle topology pen','Modeling','6','6'],
 ['weldPoints','Weld modeling vertices','Modeling','m','m'], ['brushSmaller','Decrease brush radius','Modeling','[','['], ['brushLarger','Increase brush radius','Modeling',']',']'],
 ['brushWeaker','Decrease brush strength','Modeling','shift+[','shift+['], ['brushStronger','Increase brush strength','Modeling','shift+]','shift+]'],
 ['toolbar','Hide top toolbar and menu bar','Workspace','',''], ['settings','Open settings','Workspace','',''],
 ['duplicate','Duplicate Objects','Edit','','shift+d'],
 ['joinMeshes','Join meshes','Edit','',control+'+j'],
 ['objectNames','Toggle object names','View','shift+l','alt+shift+l'],
 ['toggleSnap','Toggle magnet snapping','Transform','shift+tab','shift+tab'], ['orientationPie','Open orientation menu','Transform',',',','],
 ['placementPie','Open placement menu','Transform','shift+,','shift+,'],
 ['gridPie','Open grid menu','View','shift+g','shift+g'], ['snapPie','Open snap target menu','View','shift+.','shift+.'], ['cursorSnapPie','Snap selection and 3D Cursor','View','','shift+s'], ['pivotPie','Open pivot menu','View','.','.'],
 ['grid','Toggle grid','Transform','alt+g','alt+g'], ['cameraHelpers','Toggle camera helpers','View','',''], ['lightHelpers','Toggle light helpers','View','',''], ['skeletonHelpers','Toggle skeleton helpers','View','',''],
 ['timelineInsertKey','Insert timeline keyframe','Animation','i','i'],
 ['animationPlayReverse','Play animation in reverse','Animation','',control+'+shift+space'],
 ['frameStepBack','Step back','Animation','','arrowleft'], ['frameStepForward','Step forward','Animation','','arrowright'],
 ['keyframePrevious','Jump to previous keyframe','Animation','','arrowdown'], ['keyframeNext','Jump to next keyframe','Animation','','arrowup'],
 ['frameJumpStart','Jump to start','Animation','','shift+arrowleft'], ['frameJumpEnd','Jump to end','Animation','','shift+arrowright'],
 ['markerAdd','Add Marker','Timeline','','m'], ['markerRename','Rename Marker','Timeline','','f2'], ['markerDelete','Delete Marker, Clip or Keyframe','Timeline','','x'],
 ['timelineDelete','Delete in Timeline (Delete)','Timeline','delete','delete'], ['timelineDeleteBack','Delete in Timeline (Backspace)','Timeline','backspace','backspace'],
 ['markerDuplicate','Duplicate Marker, Clip or Keyframe','Timeline','','shift+d'], ['markerBindCamera','Bind Camera to Markers','Timeline','',control+'+b'],
 ['stripDuplicateLinked','Duplicate Strip Linked','Timeline','','alt+d'], ['stripSplit','Split Strip','Timeline','','y'], ['stripMute','Mute Strip','Timeline','','h'],
 ['timelineBoxSelect','Box Select in Timeline','Timeline','b','b'],
 ['keysCopy','Copy Keyframes or Clips','Timeline','',control+'+c'], ['keysPaste','Paste Keyframes or Clips','Timeline','',control+'+v'],
 ['timelineSelectAll','Select All in Timeline','Timeline','a','a'], ['timelineSelectNone','Deselect All in Timeline','Timeline','','alt+a'], ['timelineInvertSelection','Invert Timeline Selection','Timeline','',control+'+i'],
 ['loopToggle','Turn Loop On or Off','Timeline','shift+l','shift+l'], ['loopSetStart','Set Loop Start','Timeline','shift+i','shift+i'], ['loopSetEnd','Set Loop End','Timeline','shift+o','shift+o'],
 ['loopSelection','Loop Selection','Timeline','alt+l','alt+l'], ['loopClear','Clear Loop','Timeline','alt+shift+l','alt+shift+l'], ['loopFrame','Frame Loop','Timeline','l','l'],
 ['playbackSlower','Slower Playback','Animation','',''], ['playbackFaster','Faster Playback','Animation','',''], ['playbackNormal','Normal Playback Speed','Animation','',''],
 ['timelineShowSeconds','Show Seconds','Timeline','',control+'+t'], ['timelineShowBars','Show Bars and Beats','Timeline','',''], ['frameSetStart','Set Start Frame','Timeline','',control+'+home'], ['frameSetEnd','Set End Frame','Timeline','',control+'+end'],
 ['animationPlay','Play animation','Animation','','space'], ['animationPause','Pause animation','Animation','',''], ['animationStop','Stop animation','Animation','',''],
 // The same keys as Artist Model Studio. They also work while typing code (see worksInCode).
 ['transportToggle','Play / pause the transport','Transport','end','end'], ['transportToggleAlternate','Play / pause the transport (alternate)','Transport','alt+space','alt+space'],
 ['transportRewind','Rewind to the start','Transport','home','home'],
 ['transportStop','Stop and rewind','Transport','shift+home','shift+home'], ['transportStopAlternate','Stop and rewind (alternate)','Transport','alt+shift+space','alt+shift+space'],
 ['codeRun','Run or update the open code','Transport',control+'+enter',control+'+enter'], ['codeStop','Pause; again, back to the start','Transport',control+'+.',control+'+.']
];

function comboFromEvent( event ) {
 if ( ['Shift','Control','Alt','Meta'].includes( event.key ) ) return '';
 let key = event.key.toLowerCase();
 if ( event.code === 'Backquote' ) key = 'backquote';
 else if ( event.code?.startsWith( 'Numpad' ) ) key = event.code.toLowerCase();
 else if ( event.code === 'BracketLeft' ) key = '[';
 else if ( event.code === 'BracketRight' ) key = ']';
 else if ( event.code === 'Comma' ) key = ',';
 else if ( event.code === 'Period' ) key = '.';
 else if ( event.code === 'Space' ) key = 'space';
 else if ( event.altKey && event.code?.startsWith( 'Key' ) ) key = event.code.slice( 3 ).toLowerCase();
 else if ( key === ' ' ) key = 'space';
 const mod = /Mac|iPhone|iPad/.test( navigator.platform ) ? event.metaKey : event.ctrlKey;
 const other = /Mac|iPhone|iPad/.test( navigator.platform ) ? event.ctrlKey : event.metaKey;
 return [ mod && 'mod', other && ( mod ? 'other' : ( event.metaKey ? 'meta' : 'ctrl' ) ), event.altKey && 'alt', event.shiftKey && 'shift', key ].filter( Boolean ).join( '+' );
}
function formatCombo( combo ) { return combo ? combo.replaceAll('mod', /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl').replaceAll('backquote','` / ~').replaceAll('numpad','Num ') : 'Unassigned'; }

class Keymap {
 constructor( editor ) {
  this.editor=editor; this.actions=[]; this.listeners=new Set(); this.recording=false;
  this.preset=editor.config.getKey('settings/keymapPreset') || 'blender';
  this.overrides=editor.config.getKey('settings/keymapOverrides') || {};
  const legacy={translate:'w',rotate:'e',scale:'r',undo:'z',focus:'f',perspective:'p',orthographic:'o',selectAll:'a'};
  if (!editor.config.getKey('settings/keymapMigrated')) {
   const basic={...(this.overrides.basic||{})};
   for(const [id,original] of Object.entries(legacy)){const value=editor.config.getKey('settings/shortcuts/'+id);if(value && value!==original) basic[id]=id==='undo'?'mod+'+value:value;}
   this.overrides={...this.overrides,basic}; editor.config.setKey('settings/keymapOverrides',this.overrides,'settings/keymapMigrated',true);
  }
  for(const [id,label,category,basic,blender] of definitions) this.register({id,label,category,defaults:{basic,blender},run:()=>this.run(id)});
  const trackPointer = event => {
   if ( event.pointerType === 'touch' || event.target.closest?.( '.context-menu' ) ) return;
   this.pointer = { x: event.clientX, y: event.clientY };
  };
  document.addEventListener( 'pointermove', trackPointer, true );
  document.addEventListener( 'pointerdown', trackPointer, true );
  window.addEventListener('keydown',e=>{if(this.recording||e.repeat||e.isComposing||editor.modalTransform?.active||editor.flyControls?.active||document.body.classList.contains('presenting')||document.querySelector('dialog[open]'))return;if(handleGraphShortcut(e,this.pointerTarget))return;const combo=comboFromEvent(e);const action=this.actions.find(a=>(['palette','paletteAlternate','save','maximizeArea'].includes(a.id)||worksInCode(a.id,e))&&combo&&this.combo(a.id)===combo);if(action){e.preventDefault();e.stopPropagation();action.run();}},true);
  document.addEventListener('keydown',e=>this.onKey(e));
 }
 register(action){if(!this.actions.some(a=>a.id===action.id))this.actions.push(action);}
 combo(id){const overrides=this.overrides[this.preset]||{};return Object.hasOwn(overrides,id)?overrides[id]:(this.actions.find(a=>a.id===id)?.defaults[this.preset]||'');}
 setPreset(preset){this.preset=preset;this.editor.config.setKey('settings/keymapPreset',preset);this.changed();}
 rebind(id,combo){const map={...(this.overrides[this.preset]||{})};for(const a of this.actions)if(a.id!==id && combo && this.combo(a.id)===combo)map[a.id]='';map[id]=combo;this.overrides={...this.overrides,[this.preset]:map};this.save();}
 reset(){this.overrides={...this.overrides,[this.preset]:{}};this.save();}
 save(){this.editor.config.setKey('settings/keymapOverrides',this.overrides);this.changed();}
 changed(){for(const fn of this.listeners)fn();}
 onKey(e){
  if(this.recording||e.defaultPrevented||e.isComposing||e.repeat)return;
  const t=e.target;if(t?.isContentEditable||t?.closest?.('input, textarea, select, .CodeMirror, [contenteditable="true"], dialog[open]'))return;
  const combo = comboFromEvent( e );
  const available = a => this.actionAvailable( a.id ) && this.inArea( a );
  // Over the timeline its own shortcuts come first, such as A for its keyframes.
  const matches = this.actions.filter( a => combo && this.combo( a.id ) === combo && available( a ) );
  let action = matches.find( a => a.category === 'Timeline' ) ?? matches[ 0 ];
  if ( ! action && this.preset === 'blender' && this.editor.config.getKey( 'settings/emulateNumpad' ) && /^Digit[0-9]$/.test( e.code ) ) {

   const digit = e.code.at( -1 );
   const emulated = combo.includes( '+' ) ? combo.slice( 0, combo.lastIndexOf( '+' ) + 1 ) + 'numpad' + digit : 'numpad' + digit;
   action = this.actions.find( a => this.combo( a.id ) === emulated && available( a ) );

  }
  if(!action||(document.body.classList.contains('presenting') && !['presentation','favoriteScriptParameters','viewportOverlays'].includes(action.id)))return;
  if(t?.closest?.('button') && [' ', 'Enter'].includes(e.key))return;
  e.preventDefault();action.run();
 }
 get pointerTarget() {
  return this.pointer && document.elementFromPoint( this.pointer.x, this.pointer.y );
 }
 get viewFrame() {
  if ( ! this.pointer || ! this.pointerTarget?.closest( '#viewport' ) ) return;
  const layout = this.editor.viewLayout;
  const frame = layout?.at( this.pointer.x, this.pointer.y, 'area' );
  if ( frame && layout.isViewportPane?.( frame.key ) !== false ) return frame;
 }
 get viewPane() {
  const layout = this.editor.viewLayout;
  return this.viewFrame?.key ?? layout?.navigation?.key ??
   layout?.frames.find( frame => layout.isViewportPane?.( frame.key ) !== false )?.key;
 }
 get overEditableViewport() {
  const target = this.pointerTarget;
  if ( this.editor.editWorkspace?.exclusive || target && ( ! target.closest( '#viewport, #toolbar' ) || target.closest( '.viewport-edit-workspace' ) ) ) return false;
  return ! this.editor.viewportSplit || this.viewFrame?.director !== false;
 }
 inArea( action ) {
  const { category, id } = action;
  const target = this.pointerTarget;
  const inViewport = ( ! target || target.closest( '#viewport, #toolbar' ) && ! target.closest( '.viewport-edit-workspace' ) ) && ! this.editor.editWorkspace?.exclusive;
  const inOutliner = !! target?.closest( '#outliner' ) && ! this.editor.modeling?.editMode && ! this.editor.viewTools?.mode;
  const inSourcePane = this.editor.viewportSplit && this.viewFrame?.director === false;
  if ( id === 'navigationPie' ) return inViewport && ( ! target || !! this.viewFrame );
  if ( id === 'fly' ) return inViewport;
  if ( [ 'favoriteScriptParameters', 'viewportOverlays' ].includes( id ) && target?.closest( '#player' ) ) return true; // Play covers the viewport
  // The scene's Pencil and brush keys and tool menu also work over animation curves.
  if ( [ 'toolPie', 'pencilTool' ].includes( id ) && this.editor.timeline?.overCurves || id === 'pencilReference' && this.editor.timeline?.redrawsCurves || id.startsWith( 'brush' ) && this.editor.timeline?.sculptsCurves ) return true;
  // Timeline shortcuts work over the timeline; frame stepping also over the 3D view, as in Blender.
  if ( [ 'keysCopy', 'keysPaste' ].includes( id ) && this.editor.timeline?.view === 'drivers' ) return false;
  if ( [ 'timelineSelectAll', 'timelineSelectNone', 'timelineInvertSelection' ].includes( id ) && this.editor.timeline?.view === 'drivers' ) return false;
  if ( id === 'timelineBoxSelect' && ! [ 'timeline', 'nla' ].includes( this.editor.timeline?.view ) ) return false;
  if ( category === 'Timeline' ) return !! target?.closest( '#animation' );
  if ( id === 'frameAll' && target?.closest( '#animation' ) ) return true; // Home frames the timeline
  if ( [ 'frameStepBack', 'frameStepForward', 'keyframePrevious', 'keyframeNext', 'frameJumpStart', 'frameJumpEnd' ].includes( id ) ) return inViewport || !! target?.closest( '#animation' );
  if ( category === 'Navigation' ) return this.overEditableViewport;
  if ( category === 'Visibility' ) return inOutliner || this.overEditableViewport;
  if ( category === 'Hierarchy' || category === 'Rigging' ) return inOutliner || this.overEditableViewport;
  if ( category === 'View' ) {
   const movesView = [ 'focus', 'frameAll', 'localView', 'localViewAlternate', 'toggleXRay', 'viewportSidebar', 'viewportToolbar' ].includes( id );
   return inViewport && ( ! inSourcePane || ! movesView );
  }
  if ( [ 'Transform', 'Modeling' ].includes( category ) || [ 'addMenu', 'contextMenu' ].includes( id ) ) return this.overEditableViewport;
  if ( category === 'Selection' || [ 'delete', 'deleteBack', 'duplicate', 'joinMeshes' ].includes( id ) ) return inOutliner || this.overEditableViewport;
  return true;
 }
 actionAvailable(id){
  const e=this.editor,m=e.modeling;
  const armature = e.viewTools?.armature;
  if ( id === 'adjustLastOperation' ) return !! e.primitiveAdjustment?.available();
  if ( id === 'applyTransforms' ) return canApplyObjectTransforms( e );
  if ( this.actions.find( action => action.id === id )?.available?.() === false ) return false;
  if ( id === 'poseMode' ) return !!armatureOf(e.selected) && !e.streams.playing && !e.modalTransform?.active;
  if ( id === 'extrudeBone' ) return armature?.canTransform;
  if ( ['deleteBones','deleteBonesAlternate','subdivideBones','symmetrizeBones'].includes(id) ) return armature?.canEditTopology;
  if ( id === 'moveBonesToCollection' || id === 'editBoneCollectionMembership' ) return armature?.mode && armature.selectedBones.length > 0 && !e.streams.playing && !e.modalTransform?.active;
  if ( ['copyBonePose','pasteBonePose','pasteBonePoseFlipped'].includes(id) ) {
   return armature?.mode === 'pose' && !e.streams.playing && !e.modalTransform?.active &&
    (id === 'copyBonePose' ? armature.selectedBones.length > 0 : !!e.armaturePoseClipboard);
  }
  if ( id === 'parentBones' ) return armature?.canTransform && armature.selectedBones.length > 1;
  if ( id === 'clearBoneParent' ) return armature?.canTransform && armature.selectedBones.some(bone=>bone.parent.isBone);
  if ( id.startsWith('clearPose') ) return armature?.mode === 'pose' && armature.selectedBones.length > 0;
  if ( id === 'grid' && armature?.mode === 'pose' ) return false;
  if ( id === 'addMenu' && armature?.mode === 'pose' ) return false;
  if ( armature?.mode && [ 'selectionCycle', 'selectionBox', 'selectionLasso', 'selectionCircle' ].includes( id ) ) return false;
  if ( armature?.mode && ['delete','deleteBack','duplicate','parentObject','clearParent','groupObjects','joinMeshes'].includes(id) ) return false;
  if ( armature?.editing && id === 'addBoneIK' ) return false;
  if ( id === 'duplicate' ) return canDuplicateObjects( e );
  if ( id === 'parentObject' || id === 'clearParent' ) return canParentSelection( e, id === 'clearParent' );
  if ( id === 'groupObjects' ) return canGroupSelection( e );
  if ( id === 'addBoneIK' ) {

   const bone = e.selected;
   return !! bone?.userData.armatureBone && !! armatureOf( bone ) && ! bone.userData.armatureIK && ! m.editMode &&
    ! e.viewTools.mode && ! e.streams.playing && ! hasRestriction( bone, 'locked' ) && ! hasRestriction( bone, 'disabled' ) &&
    ! [ bone, bone.parent ].some( item => item?.userData.armaturePhysics?.mode === 'dynamic' );

  }
  if ( id === 'renameObject' ) {
   const object = e.selector.selection.at( -1 );
   return !! object?.parent && ! m.editMode && ! e.viewTools.mode && ! e.streams.playing && ! hasRestriction( object, 'locked' );
  }
  if ( id === 'addComponent' ) return !! e.selected && e.selected !== e.camera && ! e.streams?.playing;
  if ( Object.hasOwn( topologySelectionActions, id ) ) {

   if ( ! m?.canSelectTopology || e.editWorkspace?.exclusive || e.streams?.playing || e.flyControls?.active ) return false;
   return id.endsWith( 'UnderPointer' ) ? !! this.pointer && this.viewFrame === m.frame : m.indices.length > 0;

  }
  if ( id === 'localView' || id === 'localViewAlternate' ) return !!e.viewportVisibility.local || e.selector.selection.some( object => object !== e.scene && object !== e.camera && isVisible( object ) );
  if ( id === 'invertMeshSelection' ) return !! m?.canSelectTopology;
  if ( id === 'separateMesh' ) return !! m?.canSeparate;
  if ( Object.hasOwn( meshOperationActions, id ) ) return canRunMeshOperation( e ) && ! e.viewTools?.mode && ! armature?.mode;
  if ( id === 'joinMeshes' ) return canJoinMeshes( e );
  if ( [ 'hideSelection', 'hideUnselected', 'revealHidden' ].includes( id ) ) {

   if ( m?.editMode || e.viewTools?.mode ) return false;
   return id === 'revealHidden' ? e.viewportVisibility.hidden.size > 0 : e.selector.selection.some( object => object !== e.scene && object !== e.camera );

  }
  if(id==='setActiveCamera')return e.selected?.isCamera && e.selected!==e.camera && isVisible(e.selected);
  if ( id === 'pencilTool' && e.timeline?.overCurves || id === 'pencilReference' && e.timeline?.redrawsCurves ) return true;
  if ( id === 'pencilReference' ) return !!e.viewTools?.canLockPencilReference;
  if ( id === 'selectionBox' && e.viewTools?.canLockPencilReference ) return false;
  if ( id === 'sculptBrush' && e.viewTools?.sculptButton?.disabled ) return false;
  if ( [ 'transferMode', 'sculptBrush', 'jointPen' ].includes( id ) && e.streams?.playing ) return false;
  if ( id === 'bakePhysics' ) return Boolean( e.timeline?.physics?.simulated );
  if ( [ 'transferMode', 'sculptBrush', 'jointPen', 'pencilTool', 'selectionCycle', 'selectionBox', 'selectionCircle', 'selectionLasso' ].includes( id ) )
   return !m?.gesture && !m?.drag && !e.viewTools?.pointer && !e.modalTransform?.active && !e.flyControls?.active;
  if ( id === 'toggleXRay' ) return e.viewportShading === 'solid';
  const elementSelect = ['selectVertex','selectEdge','selectFace'].includes(id);
  if(!elementSelect&&!['surfacePaintMode','meshEditMode','meshSculptMode','topologyPen','weldPoints','brushSmaller','brushLarger','brushWeaker','brushStronger'].includes(id))return true;
  if(id.startsWith('brush')&&e.timeline?.sculptsCurves)return true;
  if(!m||e.editWorkspace?.exclusive||e.streams?.playing||e.flyControls?.active||m.gesture||m.drag||e.viewTools.pointer)return false;
  if(elementSelect)return m.editMode&&m.canEdit()&&!e.viewTools.mode&&(!m.isPencilStroke||id==='selectVertex');
  if(id==='topologyPen')return m.canEdit()&&!!m.data.faces?.length;
  if(id==='weldPoints')return m.canEdit()&&m.data.kind==='mesh'&&!m.data.profile&&m.indices.length>=2;
  if(id==='brushWeaker'||id==='brushStronger')return ['paint','pencil'].includes(e.viewTools.mode)||(m.brush&&m.brush!=='freehand');
  if(id==='brushSmaller'||id==='brushLarger')return e.viewTools.mode==='paint'||e.viewTools.mode==='pencil'||(m.brush&&m.brush!=='freehand')||m.selectionTool==='circle';
  return true;
 }

 registerMenu(menu){
  for(const [mi,group] of [...menu.querySelectorAll(':scope > .menu, :scope > .app-menus > .menu')].entries()){
   const category=group.querySelector(':scope > .title')?.textContent.trim();if(!category)continue;
   if ( group.hasAttribute( 'data-scene-add-menu' ) ) {

    // Keep existing shortcut IDs in registration order, independent of the layout.
    for ( const [ index, action ] of this.editor.sceneAddMenu.actions.entries() ) {

     action.keymapId = `menu.${mi}.${index}`;
     this.register( { ...action, id: action.keymapId, category: 'Menu · ' + category, defaults: { basic: '', blender: '' } } );

    }
    continue;

   }
   let i=0;
   for(const el of group.querySelectorAll('.options .option, .options .inactive')){
    if(el.classList.contains('submenu-title') || el.dataset.keymapAction)continue;
    const label=[...el.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent.trim()).join(' ').trim();if(!label)continue;
    const parent=el.parentElement?.closest('.submenu-title');const section=parent?[...parent.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent.trim()).join(' ').trim():category;
    const id=`menu.${mi}.${i++}`;el.dataset.keymapAction=id;this.register({id,label,section,category:'Menu · '+category,defaults:{basic:'',blender:''},run:()=>{
     if ( !el.classList.contains('inactive') ) el.click();
    }});
   }
  }
  this.changed();
 }
 useDirectorView( pane ) {
  const e = this.editor, layout = e.viewLayout;
  if ( pane ) layout.activeKey = pane;
  const primary = e.viewportSplit && pane === 'director';
  if ( primary ? e.directorPaneCamera !== e.camera : e.viewportSource || e.viewportCamera !== e.camera ) {
   e.setViewportCamera( e.camera.uuid, pane );
  }
  return e.getDirectorCamera( pane );
 }
 run(id,pane=this.viewPane){const e=this.editor,s=e.signals;
  if ( Object.hasOwn( topologySelectionActions, id ) ) {

   if ( this.actionAvailable( id ) ) e.modeling.selectTopology( topologySelectionActions[ id ], id.endsWith( 'UnderPointer' ) ? this.pointer : undefined );
   return;

  }
  switch(id){
   case 'adjustLastOperation':e.primitiveAdjustment?.open();break;
   case 'renameObject':if(this.actionAvailable(id)&&!e.renameInOutliner?.(e.selector.selection.at(-1)))e.contextMenu?.openRename(this.pointer);break;
   case 'groupObjects':if(this.actionAvailable(id))e.viewTools.run(()=>groupSelection(e));break;
   case 'parentObject':case 'clearParent':if(this.actionAvailable(id))e.contextMenu?.openParent(id==='clearParent',this.pointer);break;
   case 'viewportSidebar':e.viewportSidebar?.toggle();break;
   case 'viewportToolbar':e.viewTools?.toggleToolbar();break;
   case 'viewportOverlays':e.toggleViewportOverlays();break;
   case 'proportional':e.toggleProportional?.();break;
   case 'proportionalFalloff':e.cycleProportionalFalloff?.();break;
   case 'addComponent':if(this.actionAvailable(id))e.openComponentPicker?.();break;
   case 'poseMode':if(this.actionAvailable(id))e.viewTools.setWorkspaceMode(e.viewTools.armature.mode==='pose'?'object':'pose');break;
   case 'extrudeBone':if(this.actionAvailable(id))e.viewTools.run(()=>e.viewTools.armature.extrude());break;
   case 'deleteBones':case 'deleteBonesAlternate':if(this.actionAvailable(id))e.contextMenu?.openDeleteBones(this.pointer);break;
   case 'subdivideBones':if(this.actionAvailable(id))e.viewTools.run(()=>e.viewTools.armature.changeTopology('subdivide'));break;
   case 'symmetrizeBones':if(this.actionAvailable(id))e.viewTools.run(()=>e.viewTools.armature.changeTopology('symmetrize'));break;
   case 'moveBonesToCollection':case 'editBoneCollectionMembership':if(this.actionAvailable(id))e.contextMenu?.openBoneCollections(id==='moveBonesToCollection',this.pointer);break;
   case 'copyBonePose':
    if(this.actionAvailable(id))e.viewTools.run(()=>copyArmaturePose(e,e.viewTools.armature.rig,e.viewTools.armature.selectedBones));break;
   case 'pasteBonePose':case 'pasteBonePoseFlipped':
    if(this.actionAvailable(id))e.viewTools.run(()=>applyArmaturePose(e,e.viewTools.armature.rig,{flipped:id==='pasteBonePoseFlipped'}));break;
   case 'parentBones':case 'clearBoneParent':if(this.actionAvailable(id))e.contextMenu?.openBoneParent(id==='clearBoneParent',this.pointer);break;
   case 'clearPoseLocation':case 'clearPoseRotation':case 'clearPoseScale':
    if(this.actionAvailable(id))e.viewTools.run(()=>e.viewTools.armature.clearPose(id.slice(9).toLowerCase()));break;
   case 'addBoneIK':{
    if(!this.actionAvailable(id)) break;
    const bone=e.selected, target=e.selector.selection.findLast(object=>object!==bone&&object!==e.scene&&object!==e.camera);
    try { if(target)setBoneIK(e,bone,{target:target.uuid});else createBoneIKTarget(e,bone); }
    catch(error){ console.warn(error.message); }
    break;
   }
   case 'maximizeArea':e.workspaceArea?.toggle();break;
   case 'joinMeshes':e.viewTools.run(()=>joinObjects(e));break;
   case 'meshSubdivide':case 'meshUnsubdivide':case 'meshRemesh':case 'meshDecimate':if(this.actionAvailable(id))e.viewTools.run(()=>runMeshOperation(e,meshOperationActions[id]));break;
   case 'separateMesh':if(this.actionAvailable(id))e.contextMenu?.openSeparate(this.pointer);break;
   case 'invertMeshSelection':if(this.actionAvailable(id))e.modeling.invertElementSelection();break;
   case 'selectVertex':case 'selectEdge':case 'selectFace':e.modeling.setSelectionMode(id.slice(6).toLowerCase());break;
   case 'pencilTool':if(e.timeline?.overCurves)e.timeline.togglePencil();else e.viewTools.togglePencil();break;
   case 'jointPen':if(this.actionAvailable(id))e.viewTools.setMode(e.viewTools.mode==='joints'?'':'joints');break;
   case 'bakePhysics':bakePhysics(e).catch(error=>e.viewTools.run(()=>{throw error;}));break;
   case 'sculptBrush':if(this.actionAvailable(id))e.viewTools.run(()=>e.viewTools.toggleSculptTool());break;
   case 'transferMode':if(this.actionAvailable(id))e.viewTools.switchToPointer(this.pointer);break;
   case 'pencilRedraw':e.viewTools.togglePencilRedraw();break;
   case 'pencilReference':if(e.timeline?.redrawsCurves)e.timeline.curves.toggleReference();else e.viewTools.togglePencilReference(this.pointer);break;
   case 'selectionCycle':case 'selectionBox':case 'selectionCircle':case 'selectionLasso':
    e.viewTools.chooseSelectionTool(id.slice(9).toLowerCase());break;
   case 'clearSelection':if(e.viewTools.armature.mode)e.viewTools.armature.selectAll(false);else if(e.modeling?.object)e.modeling.selectPoints(false);else e.select(null);break;
   case 'surfacePaintMode':e.viewTools.setMode(e.viewTools.mode==='paint'?'':'paint');break;
   case 'meshEditMode':e.viewTools.setWorkspaceMode('edit');break;
   case 'meshSculptMode':e.viewTools.setWorkspaceMode('sculpt');break;
   case 'topologyPen':e.modeling.togglePen();break;case 'weldPoints':e.modeling.weld();break;
   case 'brushWeaker':case 'brushStronger':e.viewTools.adjustBrushStrength(id==='brushWeaker'?-.05:.05);break;
   case 'brushSmaller':case 'brushLarger':e.viewTools.resizeBrush(id==='brushSmaller'?1/1.2:1.2);break;
   case 'save':e.saveProject?.();break;
   case 'addMenu':e.contextMenu?.openAdd();break;case 'contextMenu':e.contextMenu?.openObject();break;case 'palette':case 'paletteAlternate':e.contextMenu?.openPalette();break;
   case 'applyTransforms':e.contextMenu?.openApply(this.pointer);break;
   case 'translate':case 'rotate':case 'scale': if(this.preset!=='blender'||e.transformGizmoMode!=='combined')s.transformModeChanged.dispatch(id);if(this.preset==='blender')e.modalTransform?.start(id);break;
   case 'undo':e.undo();break;case 'redo':e.redo();break;
   case 'delete':case 'deleteBack':{if(e.viewTools.armature.mode)break;if(e.modeling?.editMode){const m=e.modeling;if(m.canEdit()&&m.data.kind!=='vertices'&&m.indices.length)m.removeSelection();break;}const cmds=[];for(const obj of e.selector.selection){if(!obj.parent)continue;cmds.push(new RemoveObjectCommand(e,obj));if(obj.isSpotLight||obj.isDirectionalLight)cmds.push(new RemoveObjectCommand(e,obj.target));}if(cmds.length)e.execute(cmds.length===1?cmds[0]:new MultiCmdsCommand(e,cmds));break;}
   case 'selectAll':{if(e.viewTools.armature.mode){e.viewTools.armature.selectAll(true);break;}if(e.modeling?.editMode){e.modeling.selectPoints(true);break;}const objects=selectAllTargets(e);if(this.preset==='basic'&&objects.length&&objects.every(o=>e.selector.selection.includes(o)))e.deselect();else e.selector.setSelection(objects);break;}
   case 'selectNone':if(e.viewTools.armature.mode)e.viewTools.armature.selectAll(false);else if(e.modeling?.editMode)e.modeling.selectPoints(false);else e.deselect();break;
   case 'focus':{
    if ( e.viewportSplit && pane && e.selected ) e.controls.setCamera( this.useDirectorView( pane ) );
    if ( e.viewTools.armature.mode ) { e.viewTools.armature.focus(); break; }
    const model = e.modeling;
    if ( model.editMode && model.object && model.indices.length ) {
     model.object.updateWorldMatrix( true, false );
     const bounds = new THREE.Box3(), point = new THREE.Vector3();
     for ( const index of model.indices ) bounds.expandByPoint( point.fromArray( model.data.points[ index ] ).applyMatrix4( model.object.matrixWorld ) );
     e.focus( bounds );
    } else if ( e.selector.selection.length > 1 ) e.focus( e.selector.getSelectionBox( new THREE.Box3() ) );
    else if ( e.selected ) e.focus( e.selected );
    break;
   }
   case 'frameAll':if(this.pointerTarget?.closest('#animation'))e.timeline?.commands?.timelineFrameAll?.();else e.focus(e.scene);break;
   case 'localView':case 'localViewAlternate':e.viewportVisibility.toggleLocal();break;
   case 'hideSelection':case 'hideUnselected':if(this.actionAvailable(id))e.viewportVisibility.hide(id==='hideUnselected');break;
   case 'revealHidden':if(this.actionAvailable(id))e.viewportVisibility.reveal();break;
   case 'perspective':case 'orthographic':case 'projection':{
    const camera = this.useDirectorView( pane );
    const type = id === 'projection' ? ( camera.isPerspectiveCamera ? 'orthographic' : 'perspective' ) : id;
    e.setCameraType( type, camera );
    break;
   }
   case 'viewFront':case 'viewBack':case 'viewRight':case 'viewLeft':case 'viewTop':case 'viewBottom':{
    const cam=e.setCameraType('orthographic',this.useDirectorView(pane));
    const center=e.controls.getCenter(cam);const distance=Math.max(0.1,cam.position.distanceTo(center));
    const dirs={viewFront:[0,0,1],viewBack:[0,0,-1],viewRight:[1,0,0],viewLeft:[-1,0,0],viewTop:[0,1,0],viewBottom:[0,-1,0]};
    cam.up.set(0,Math.abs(dirs[id][1])?0:1,Math.abs(dirs[id][1])?-1:0);cam.position.copy(center).add(new THREE.Vector3(...dirs[id]).multiplyScalar(distance));cam.lookAt(center);cam.updateMatrixWorld(true);s.viewportCameraChanged.dispatch();break;
   }
   case 'viewCamera':{
    const director=e.viewportSplit&&pane==='director';
    const current=director?e.directorPaneCamera:e.viewportCamera;
    const active=director?e.activeDirectorCamera:e.activeSceneCamera;
    const source=!director&&e.viewportSource;
    const camera=current!==e.camera||source&&!e.viewportSplit?e.camera:active||(source?e.camera:null);
    if(camera){
     if(pane)e.viewLayout.activeKey=pane;
     e.setViewportCamera(camera.uuid,pane);
    }
    break;
   }
   case 'setActiveCamera':if(this.actionAvailable(id))e.setViewportCamera(e.selected.uuid,pane);break;
   case 'alignActiveCamera':{
    const camera = e.activeSceneCamera, view = this.viewFrame?.camera || e.viewLayout?.navigation?.camera || e.viewportCamera;
    if ( ! camera || camera === view || hasRestriction( camera, 'locked' ) ) break;
    const position = view.getWorldPosition( new THREE.Vector3() );
    const orientation = view.getWorldQuaternion( new THREE.Quaternion() );
    if ( camera.parent ) {
     camera.parent.worldToLocal( position );
     orientation.premultiply( camera.parent.getWorldQuaternion( new THREE.Quaternion() ).invert() );
    }
    const rotation = new THREE.Euler().setFromQuaternion( orientation, camera.rotation.order );
    e.execute( new MultiCmdsCommand( e, [ new SetPositionCommand( e, camera, position ), new SetRotationCommand( e, camera, rotation ) ] ) );
    e.controls.getCenter( camera ).copy( e.controls.getCenter( this.viewFrame?.director ? e.camera : view ) );
    e.setViewportCamera( camera.uuid );
    break;
   }
   case 'orbitLeft':case 'orbitRight':case 'orbitUp':case 'orbitDown':{
    const step = Math.PI / 12 / e.controls.rotationSpeed;
    e.controls.rotate( new THREE.Vector3( id === 'orbitLeft' ? -step : id === 'orbitRight' ? step : 0, id === 'orbitUp' ? -step : id === 'orbitDown' ? step : 0, 0 ) );
    break;
   }
   case 'flipView':{
    const view = e.viewLayout?.navigation?.camera || e.viewportCamera;
    const offset = view.getWorldPosition( new THREE.Vector3() ).sub( e.controls.center );
    const phi = new THREE.Spherical().setFromVector3( offset ).phi;
    const speed = e.controls.rotationSpeed;
    e.controls.rotate( new THREE.Vector3( Math.PI / speed, ( Math.PI - 2 * phi ) / speed, 0 ) );
    break;
   }
   case 'panLeft':case 'panRight':case 'panUp':case 'panDown':e.controls.pan(new THREE.Vector3(id==='panLeft'?-35:id==='panRight'?35:0,id==='panUp'?35:id==='panDown'?-35:0,0));break;
   case 'zoomIn':case 'zoomOut':e.controls.zoom(new THREE.Vector3(0,0,id==='zoomIn'?-1:1));break;
   case 'fly':e.flyControls?.start(this.viewFrame);break;
   case 'toggleWireframe':
    if(e.viewportShading==='wireframe')e.setViewportShading(this.previousShading||'solid');
    else {this.previousShading=e.viewportShading;e.setViewportShading('wireframe');}
    break;
   case 'toggleXRay':e.toggleViewportXRay();break;
   case 'shading':case 'shadingBack':{
    const modes=shadingModes.map(([value])=>value);
    const index=modes.indexOf(e.viewportShading);
    e.setViewportShading(modes[(index+(id==='shading'?1:-1)+modes.length)%modes.length]);break;
   }
   case 'play': if(document.getElementById('player').style.display==='none')s.startPlayer.dispatch(this.viewFrame?.key);else s.stopPlayer.dispatch();break;
   case 'presentation':e.player?.present();break;
   case 'code':e.codePanel.open();break;
   case 'sidebar':case 'timeline':case 'toolbar':case 'settings':{const names={sidebar:'Toggle right sidebar',timeline:'Toggle animation timeline',toolbar:'Hide top toolbar and menu bar',settings:e.strings.getKey('sidebar/settings')};document.querySelector('.panel-toggles button[aria-label="'+names[id]+'"]')?.click();break;}
   case 'duplicate':e.viewTools.run(()=>duplicateObjects(e,this.preset==='blender'&&this.overEditableViewport));break;
   case 'objectNames':e.setViewportObjectNames(!e.config.getKey('settings/showObjectNames'));break;
   case 'workspaceMode':e.viewTools?.toggleWorkspaceMode();break;
   case 'toggleSnap':e.toggleTransformSnap?.();break;
   case 'toolPie':e.openTransformPie?.('tool',undefined,{hold:true});break;
   case 'navigationPie':if(pane)e.openTransformPie?.('navigation',pane);break;
   case 'modePie':case 'shadingPie':case 'placementPie':case 'orientationPie':case 'gridPie':case 'snapPie':case 'cursorSnapPie':case 'pivotPie':e.openTransformPie?.(id.slice(0,-3));break;
   case 'grid':e.toggleTransformGrid?.();break;
   case 'cameraHelpers':case 'lightHelpers':case 'skeletonHelpers':e.shortcutToggleHelper?.(id);break;
   case 'timelineInsertKey':e.timeline?.insertKey( hoveredTimelineProperty() );break;
   case 'transportToggle':case 'transportToggleAlternate':e.animationCommands?.animationPlay();break;
   case 'transportRewind':e.timeline?.commands?.rewind();break;
   case 'transportStop':case 'transportStopAlternate':e.animationCommands?.animationStop();break;
   // Without code to run they start and pause the transport. Pressed twice they do no harm.
   case 'codeRun':if(!e.codePanel?.run()&&!e.timeline?.playing)e.animationCommands?.animationPlay();break;
   case 'codeStop':if(e.timeline?.playing||!e.codePanel?.stop())e.animationCommands?.pauseOrReset();break;
   case 'animationPlay':case 'animationPause':case 'animationStop':e.animationCommands?.[id]?.();break;
   case 'animationPlayReverse':case 'frameStepBack':case 'frameStepForward':case 'keyframePrevious':case 'keyframeNext':case 'frameJumpStart':case 'frameJumpEnd':
   case 'markerAdd':case 'markerRename':case 'markerDelete':case 'timelineDelete':case 'timelineDeleteBack':case 'markerDuplicate':case 'markerBindCamera':case 'stripDuplicateLinked':case 'stripSplit':case 'stripMute':case 'keysCopy':case 'keysPaste':case 'timelineSelectAll':case 'timelineSelectNone':case 'timelineInvertSelection':case 'timelineBoxSelect':case 'timelineShowSeconds':case 'timelineShowBars':case 'frameSetStart':case 'frameSetEnd':case 'loopToggle':case 'loopSetStart':case 'loopSetEnd':case 'loopSelection':case 'loopClear':case 'loopFrame':case 'playbackSlower':case 'playbackFaster':case 'playbackNormal':e.timeline?.commands?.[id]?.();break;
  }
 }
}
export { Keymap, comboFromEvent, formatCombo };
