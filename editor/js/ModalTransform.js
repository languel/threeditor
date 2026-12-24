import { absoluteSnap, automaticAxis, constraintHint, createSnapBaseMarker, createTransformPointer, endsConstraintDrag, individualSnap, isConstraintDrag, modalSnapMode, pickTransformSnapBase, showSnapBase, showTransformPointer,
 snapBaseHint, snapBasePoint, snapOptions, startConstraintDrag, trackballDelta, transformFeature, transformHints, transformModes, transformNumber, transformSurfaceNormal } from './modeling/TransformGesture.js?v=asset-picker-glyphs';
import { ProportionalObjects, createProportionalCircle, resizeProportional, showProportionalCircle } from './modeling/Proportional.js?v=pivots-1';
import * as THREE from 'three';
import { SetPositionCommand } from './commands/SetPositionCommand.js';
import { SetRotationCommand } from './commands/SetRotationCommand.js';
import { SetScaleCommand } from './commands/SetScaleCommand.js';
import { MultiCmdsCommand } from './commands/MultiCmdsCommand.js?v=user-data-section-2';
import { hasRestriction, isVisible } from '../../engine/scene/ObjectRestrictions.js';
import { groundOffset } from './modeling/GroundPlacement.js?v=armature-curves';

function ModalTransform( editor ) {
 let mode=null,states=[],originals=[],objects=[],selection=[],axis=null,plane=false,local=false,numeric='',precision=false,x=0,y=0,startX=0,startY=0,lastX=0,lastY=0,commitPreview=null;
 let pointer, trackball, auto, snapBase, pickingBase, restEdit, bases;
 const proportional=new ProportionalObjects(editor);
 let circle, held;
 const notice=document.createElement('div');notice.className='navigation-notice';notice.hidden=true;
 let marker, transformPointer;
 function movingSnapBase(){

  if(!snapBase)return null;
  const state=states[0];
  const start=state.position.clone();
  if(state.o.parent)state.o.parent.localToWorld(start);
  return state.o.getWorldPosition(new THREE.Vector3()).sub(start).add(snapBase);

 }
 function updateMarker(){

  if(!marker)return;
  showSnapBase(marker,editor.viewLayout.navigation,mode&&!pickingBase?movingSnapBase():null);
  showTransformPointer(transformPointer,editor.viewLayout,pickingBase?null:mode,pointer);
  circle ||= createProportionalCircle(document.getElementById('viewport'));
  showProportionalCircle(circle,editor,editor.viewLayout.navigation,mode&&!restEdit&&states[0]?states[0].o.getWorldPosition(new THREE.Vector3()):null);

 }
 editor.signals.sceneRendered.add(updateMarker);
 const snapshot=o=>({o,position:o.position.clone(),rotation:o.rotation.clone(),scale:o.scale.clone()});
 function label(){

  const name = mode === 'translate' ? 'Grab' : mode === 'scale' ? 'Scale' : trackball ? 'Trackball' : 'Rotate';
  const locked = axis && ( plane ? 'XYZ'.replace( axis.toUpperCase(), '' ) + ' plane' : axis.toUpperCase() + ' axis' );
  const constraint = constraintHint( auto, locked && locked + ( local ? ' (local)' : '' ) );
  const base = snapBaseHint( pickingBase, snapBase, mode === 'translate' );
  const size = editor.config.getKey( 'settings/proportional' ) && ! restEdit ? 'Proportional size ' + Number( editor.config.getKey( 'settings/proportionalSize' ) ).toFixed( 2 ) + ' · wheel or Page Up/Down resize' : '';
  notice.textContent = [ name, constraint, numeric, base, size, transformHints ].filter( Boolean ).join( ' · ' );
  updateMarker();

 }
 function rebase(){

  const usePivot=!restEdit && mode!=='translate' && editor.config.getKey('settings/transformPivot')!=='individual' &&
   editor.selector.usesGroupPivot() && selection.length===editor.selector.selection.length;
  if(!restEdit&&objects.length)editor.selector.updateGroup();
  states=(usePivot?[editor.selector.group]:objects).map(snapshot);
  startX=lastX;startY=lastY;x=0;y=0;numeric='';
  // Snap Base candidates: the transform center, the median and active origins, and each object's bounds corners.
  const origins=objects.map(o=>o.getWorldPosition(new THREE.Vector3()));
  const median=origins.reduce((sum,point)=>sum.add(point),new THREE.Vector3()).divideScalar(Math.max(1,origins.length));
  const closest=[...origins];
  if(!restEdit)for(const o of objects){const box=new THREE.Box3().setFromObject(o,true);if(box.isEmpty())continue;for(let i=0;i<8;i++)closest.push(new THREE.Vector3(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z));}
  const center=editor.selector.usesGroupPivot()?editor.selector.group.position.clone():origins[0]||median;
  const active=editor.selected&&objects.includes(editor.selected)?editor.selected.getWorldPosition(new THREE.Vector3()):null;
  bases={closest,center,median,active};
  if(!restEdit)proportional.begin(objects,states[0].o);

 }
 function start(next,commit=null){
  if(mode||editor.flyControls?.active||editor.viewTools?.mode||!editor.renderer)return;
  if(editor.modeling?.editMode){editor.modeling.startModal(next);return;}
  const armature=editor.viewTools.armature;
  restEdit=armature.editing;
  if(restEdit&&!armature.begin())return;
  selection=editor.selector.selection.filter(o=>o.parent&&o!==editor.camera&&o!==editor.scene&&isVisible(o)&&!hasRestriction(o,'locked'));
  if(!restEdit&&selection.some(object=>editor.viewportVisibility?.allows(object,editor.viewLayout.navigation)===false))return;
  objects=restEdit?[armature.proxy]:selection.filter(o=>(!armature.mode||armature.selectedBones.includes(o))&&
   !selection.some(parent=>parent!==o&&isAncestor(parent,o)));
  if(!objects.length)return;
  originals=objects.map(snapshot);
  mode=next;axis=null;plane=false;local=false;precision=false;trackball=false;auto=null;snapBase=null;pickingBase=false;
  rebase();
  const viewport=document.getElementById('viewport');
  marker ||= createSnapBaseMarker(viewport);
  transformPointer ||= createTransformPointer(viewport);
  // While the timeline plays, the objects stay in hand and Auto Key records the motion.
  held=restEdit||commit?null:editor.timeline?.hold?.(()=>({mode,objects,near:proportional.states.map(state=>state.object),spread:states[0]?.o===editor.selector.group,
   turns:mode==='translate'&&snapOptions(editor.config).align&&editor.config.getKey('settings/transformSnap')!=null}));
  commitPreview=commit;editor.controls.enabled=false;viewport.appendChild(notice);notice.hidden=false;label();
 }
 function isAncestor(a,o){for(let p=o.parent;p;p=p.parent)if(p===a)return true;return false;}
 function update(){
  const layout=editor.viewLayout, frame=layout.navigation||layout.frames[0];if(!frame)return;
  const cam=frame.camera;cam.updateWorldMatrix(true,false);const q=cam.getWorldQuaternion(new THREE.Quaternion());
  const viewRight=new THREE.Vector3(1,0,0).applyQuaternion(q),viewUp=new THREE.Vector3(0,1,0).applyQuaternion(q);
  const axes={x:new THREE.Vector3(1,0,0),y:new THREE.Vector3(0,1,0),z:new THREE.Vector3(0,0,1)};
  const options=snapOptions(editor.config);
  const snapActive=modalSnapMode(editor.config,pointer?.ctrlKey);
  const snapMode=mode==='translate'&&!options.affect.has('translate')?null:snapActive;
  const snap=snapMode==='grid'||snapMode==='increment'?editor.config.getKey('settings/gridStep'):Number.isFinite(snapMode)?snapMode:null;
  const selected = object => ( restEdit ? selection : objects ).some( root => root === object || isAncestor( root, object ) );
  const quantize=(value,step)=>numeric===''&&step?Math.round(value/step)*step:value;
  const inFrame=pointer&&layout.at(pointer.clientX,pointer.clientY)===frame;
  // Geometry snapping finds one target, and the Snap Base point of the selection moves onto it.
  const feature=snapActive&&snap===null&&!Number.isFinite(snapActive)&&numeric===''&&inFrame&&(mode!=='translate'||options.affect.has('translate'))&&
   (mode==='translate'||options.affect.has(mode))?transformFeature(editor,frame,pointer,snapActive,snapBase||bases.center,object=>!selected(object)):null;
  const featureBase=feature&&(snapBase||snapBasePoint(options.base,bases,feature));
  const normalAt=feature&&mode==='translate'&&options.align&&!restEdit?transformSurfaceNormal(editor,frame,pointer,object=>!selected(object)):null;
  for(const state of states){const o=state.o;
   if(mode==='translate'){
    const distance=Math.max(0.1,cam.getWorldPosition(new THREE.Vector3()).distanceTo(o.getWorldPosition(new THREE.Vector3())));const factor=distance*0.002;
    let dir=axis?axes[axis].clone():null;if(dir&&local)dir.applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion()));
    const rect=layout.clientRect(frame);
    const raycaster=new THREE.Raycaster();const pivot=o.parent?o.parent.localToWorld(state.position.clone()):state.position.clone();
    const normal=dir&&plane?dir.clone():cam.getWorldDirection(new THREE.Vector3());
    const movementPlane=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,pivot);
    function intersect(px,py){raycaster.setFromCamera(new THREE.Vector2((px-rect.left)/rect.width*2-1,1-(py-rect.top)/rect.height*2),cam);return raycaster.ray.intersectPlane(movementPlane,new THREE.Vector3());}
    const from=intersect(startX,startY),to=intersect(startX+x,startY+y);
    let offset=from&&to?to.sub(from):viewRight.clone().multiplyScalar(x*factor).addScaledVector(viewUp,-y*factor);
    if(dir){const along=offset.dot(dir);offset=plane?offset.addScaledVector(dir,-along):dir.clone().multiplyScalar(along);if(!plane&&offset.lengthSq()<1e-10&&(x||y))offset.copy(dir).multiplyScalar((x-y)*factor);}
    if(numeric!=='' && numeric!=='-' && numeric!=='.' && numeric!=='-.'){const amount=Number(numeric);if(Number.isFinite(amount)){if(dir&&!plane)offset.copy(dir);else {if(!offset.lengthSq())offset.copy(viewRight);if(dir&&plane)offset.addScaledVector(dir,-offset.dot(dir));if(!offset.lengthSq()&&dir)offset.crossVectors(dir,Math.abs(dir.y)<0.9?new THREE.Vector3(0,1,0):new THREE.Vector3(1,0,0));}offset.normalize().multiplyScalar(amount);}}
    else if(precision)offset.multiplyScalar(0.1);
    if(numeric===''){
     const anchor=snapBase||pivot;
     if(snap){
      const absolute=absoluteSnap(snapMode,options);
      if(dir&&!plane){
       const origin=absolute?anchor.dot(dir):0;
       offset.copy(dir).multiplyScalar(quantize(origin+offset.dot(dir),snap)-origin);
      }else{
       const origin=absolute?anchor:new THREE.Vector3();
       offset.set(quantize(origin.x+offset.x,snap)-origin.x,quantize(origin.y+offset.y,snap)-origin.y,quantize(origin.z+offset.z,snap)-origin.z);
       if(dir)offset.addScaledVector(dir,-offset.dot(dir));
      }
     }else if(feature){
      offset.copy(feature).sub(featureBase);
      if(dir){const along=offset.dot(dir);if(plane)offset.addScaledVector(dir,-along);else offset.copy(dir).multiplyScalar(along);}
     }
    }
    o.position.copy(state.position);if(o.parent){const base=o.parent.localToWorld(state.position.clone());o.position.copy(o.parent.worldToLocal(base.add(offset)));}else o.position.add(offset);
    // Face Project and Face Nearest place each object on its own.
    if(snapMode&&options.individual&&numeric===''&&!restEdit){
     o.updateMatrixWorld(true);
     const placed=individualSnap(editor,frame,o.getWorldPosition(new THREE.Vector3()),options.individual,object=>!selected(object));
     if(placed)o.position.copy(o.parent?o.parent.worldToLocal(placed):placed);
    }
    o.rotation.copy(state.rotation);
    if(normalAt){
     const world=o.getWorldQuaternion(new THREE.Quaternion());
     const up=new THREE.Vector3(0,1,0).applyQuaternion(world);
     const turn=new THREE.Quaternion().setFromUnitVectors(up,normalAt);
     const parent=o.parent?.getWorldQuaternion(new THREE.Quaternion())||new THREE.Quaternion();
     o.quaternion.copy(parent.invert().multiply(turn.multiply(world)));
    }
   }else if(mode==='rotate'){
    const value=numeric!==''&&Number.isFinite(Number(numeric))?THREE.MathUtils.degToRad(Number(numeric)):x*0.01*(precision?0.1:1);
    o.rotation.copy(state.rotation);
    const fine = precision ? .1 : 1;
    const parent = o.parent?.getWorldQuaternion( new THREE.Quaternion() ) || new THREE.Quaternion();
    const normal = axis ? axes[axis].clone() : cam.getWorldDirection(new THREE.Vector3()).negate();
    if(axis&&local)normal.applyQuaternion(o.quaternion).applyQuaternion(parent);
    let angle=quantize(value,snap!==null?(precision?options.fineAngle:options.angle):null);
    if(feature&&numeric===''){
     // Turn the snap base toward the target around the pivot.
     const center=o.getWorldPosition(new THREE.Vector3());
     const from=featureBase.clone().sub(center),to=feature.clone().sub(center);
     from.addScaledVector(normal,-from.dot(normal));to.addScaledVector(normal,-to.dot(normal));
     if(from.lengthSq()>1e-10&&to.lengthSq()>1e-10)angle=Math.atan2(from.clone().cross(to).dot(normal),from.dot(to));
    }
    const delta=trackball?trackballDelta(cam,x*fine,y*fine):
     new THREE.Quaternion().setFromAxisAngle(normal,angle);
    o.quaternion.premultiply(delta.premultiply(parent.clone().invert()).multiply(parent));
   }
   else {o.scale.copy(state.scale);let raw=numeric!==''&&Number.isFinite(Number(numeric))?Number(numeric):1+x*0.01*(precision?0.1:1);
    if(feature&&numeric===''){
     // Scale so the snap base reaches the target's distance from the pivot.
     const center=o.getWorldPosition(new THREE.Vector3());
     const reach=featureBase.distanceTo(center);
     if(reach>1e-6)raw=feature.distanceTo(center)/reach;
    }
    const f=quantize(raw,snap!==null ? .1 : null);if(axis){for(const component of ['x','y','z'])if((component===axis)!==plane)o.scale[component]*=f;}else o.scale.multiplyScalar(f);}
   o.updateMatrixWorld(true);editor.signals.objectChanged.dispatch(o);
  }
  if(!restEdit){proportional.update(mode,cam);for(const state of proportional.states)editor.signals.objectChanged.dispatch(state.object);}
 }
 function finish(accept){
  if(!mode)return;
  const editing=restEdit;
  const recorded=accept&&held?.end(true);
  const commands=[];
  const fields={position:SetPositionCommand,rotation:SetRotationCommand,scale:SetScaleCommand};
  if(!editing&&!recorded)for(const state of originals){
   for(const key of Object.keys(fields)){
    const current=state.o[key];
    if(current.equals(state[key]))continue;
    if(accept)commands.push(new fields[key](editor,state.o,current,state[key]));
    else current.copy(state[key]);
   }
   if(!accept){state.o.updateMatrixWorld(true);editor.signals.objectChanged.dispatch(state.o);}
  }
  if(recorded)proportional.end();
  else if(!editing)commands.push(...proportional.finish(accept,(key,object,value,old)=>new fields[key](editor,object,value,old)));
  if(!accept)held?.end(false);
  held=null;
  if(circle)circle.hidden=true;
  mode=null;restEdit=false;states=[];originals=[];objects=[];selection=[];notice.hidden=true;marker.hidden=true;transformPointer.hidden=true;editor.controls.enabled=!editor.flyControls?.active;
  const commit=commitPreview;commitPreview=null;
  if(editing)editor.viewTools.armature.finish(accept);
  else if(commands.length){
   if(commit)commit();
   else editor.execute(commands.length===1?commands[0]:new MultiCmdsCommand(editor,commands));
  }
  if(editor.selector.usesGroupPivot())editor.selector.updateGroup();
 }

 function updatePointer(event){
  pointer=event;x=lastX-startX;y=lastY-startY;precision=event.shiftKey;
  if(auto&&!auto.locked){
   const frame=editor.viewLayout.navigation;
   if(frame){
    const basis=local?states[0].o.getWorldQuaternion(new THREE.Quaternion()):new THREE.Quaternion();
    const pivot=states[0].o.getWorldPosition(new THREE.Vector3());
    const choosePlane=auto.button===undefined?event.shiftKey&&mode!=='rotate':auto.plane;
    const lock=automaticAxis(frame,pivot,basis,auto,event,choosePlane);
    if(lock){axis=lock.toLowerCase();plane=choosePlane;auto.locked=true;trackball=false;label();}
   }
  }
  if(!pickingBase&&(!auto||auto.locked&&auto.button!==undefined))update();
  updateMarker();
 }

 function groundSelection(){
  const offset=groundOffset(editor.scene,objects);
  if(offset)for(const object of objects){
   const point=object.getWorldPosition(new THREE.Vector3());
   point.y+=offset;
   object.position.copy(object.parent?object.parent.worldToLocal(point):point);
   object.updateMatrixWorld(true);
  }
  finish(true);
 }

 window.addEventListener('pointermove',e=>{lastX=e.clientX;lastY=e.clientY;pointer=e;if(mode)updatePointer(e);},true);
 window.addEventListener('keydown',e=>{
  if(!mode)return;
  const key=e.key.toLowerCase();e.preventDefault();e.stopImmediatePropagation();
  if(key==='alt'){
   if(!e.repeat&&!pickingBase&&!auto)auto=startConstraintDrag({clientX:lastX,clientY:lastY,shiftKey:e.shiftKey},mode);
   label();return;
  }
  if((key==='pageup'||key==='pagedown')&&editor.config.getKey('settings/proportional')&&!restEdit){
   resizeProportional(editor,key==='pageup');label();update();updateMarker();return;
  }
  if(key==='escape'||key==='enter'){
   if(pickingBase){pickingBase=false;label();return;}
   finish(key==='enter');return;
  }
  if(!e.repeat&&transformModes.has(key)){
   const next=transformModes.get(key);
   if(next==='translate'&&mode==='translate'&&!editor.viewTools.armature.mode&&!pickingBase){groundSelection();return;}
   if(next===mode&&mode!=='rotate')return;
   trackball=next===mode&&mode==='rotate'&&!trackball;
   mode=next;axis=null;plane=false;local=false;auto=null;snapBase=null;pickingBase=false;
   rebase();updateMarker();label();return;
  }else if(key==='b'&&mode==='translate'&&!e.repeat)pickingBase=!pickingBase;
  else if(key==='tab'&&e.shiftKey&&!e.repeat)editor.toggleTransformSnap?.();
  else if('xyz'.includes(key)&&key.length===1&&!e.repeat){
   const wantPlane=e.shiftKey&&mode!=='rotate';
   trackball=false;
   if(axis===key&&plane===wantPlane){
    if(!local)local=true;
    else{axis=null;plane=false;local=false;}
   }else{axis=key;plane=wantPlane;local=false;}
  }else {
   const input=transformNumber(numeric,key);
   if(trackball&&input!==numeric&&input)trackball=false;
   numeric=input;
  }
  label();updateMarker();updatePointer({clientX:lastX,clientY:lastY,shiftKey:e.shiftKey,ctrlKey:e.ctrlKey});
 },true);
 window.addEventListener('keyup',e=>{
  if(!mode)return;
  if(e.key==='Alt'&&auto&&auto.button===undefined){
   if(auto.locked){snapBase=movingSnapBase();rebase();}
   auto=null;label();
  }
  if(['Shift','Control'].includes(e.key))updatePointer({clientX:lastX,clientY:lastY,shiftKey:e.shiftKey,ctrlKey:e.ctrlKey});
 },true);
 window.addEventListener('pointerdown',e=>{
  if(!mode)return;
  if(![0,1,2].includes(e.button))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(e.button===2)editor.suppressContextMenuUntil=performance.now()+500;
  const frame=editor.viewLayout.navigation;
  if(isConstraintDrag(e)){
   if(frame&&!pickingBase&&editor.viewLayout.at(e.clientX,e.clientY)===frame){
    if(e.button===0){lastX=e.clientX;lastY=e.clientY;snapBase=movingSnapBase();rebase();}
    auto=startConstraintDrag(e,mode);label();
   }
   return;
  }
  if(pickingBase){
   if(e.button===2){pickingBase=false;label();return;}
   if(!frame||editor.viewLayout.at(e.clientX,e.clientY)!==frame)return;
   const pivot=states[0].o.getWorldPosition(new THREE.Vector3());
   const base=pickTransformSnapBase(editor,frame,e,pivot);
   if(!base)return;
   snapBase=base;pickingBase=false;lastX=e.clientX;lastY=e.clientY;rebase();
   if(editor.config.getKey('settings/transformSnap')==null)editor.toggleTransformSnap?.();
   updateMarker();label();return;
  }
  finish(e.button===0);
 },true);
 for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{
  if(!mode||!endsConstraintDrag(auto,e))return;
  const accept=e.type==='pointerup'&&auto.button===0&&auto.locked;
  auto=null;e.stopImmediatePropagation();
  if(accept)finish(true);else label();
 },true);
 window.addEventListener('contextmenu',e=>{if(mode)e.preventDefault();},true);
 window.addEventListener('wheel',e=>{
  if(!mode||restEdit||!editor.config.getKey('settings/proportional'))return;
  e.preventDefault();e.stopImmediatePropagation();
  resizeProportional(editor,e.deltaY<0);label();update();updateMarker();
 },{capture:true,passive:false});
 return {start,cancel:()=>finish(false),get active(){return mode!==null;}};
}
export { ModalTransform };
