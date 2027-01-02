import fs from 'node:fs';import vm from 'node:vm';import assert from 'node:assert/strict';
const ctx=vm.createContext({Math,Number,Array,Boolean});vm.runInContext(fs.readFileSync(new URL('./bodydrum.editor.js',import.meta.url),'utf8')+'\nthis.Detector=BodyDrumGesture;',ctx);
const hand=(x,y=0,z=.08)=>({x,y,z,visibility:1});
const pose=(x,offset=0,visible=true)=>{let a=Array.from({length:33},()=>hand(3+offset));a[23]=hand(-.2+offset);a[24]=hand(.2+offset);a[15]=a[19]={...hand(x+offset),visibility:visible?1:0};a[16]=a[20]=hand(1+offset);return a};
let d=new ctx.Detector();assert.equal(d.update(pose(-.7),0).length,0);assert.equal(d.update(pose(-.48),.033).length,0);let hit=d.update(pose(-.25),.066);assert.equal(hit.length,1);assert.equal(hit[0].zone,'leftHip');
assert.equal(d.update(pose(-.2),.099).length,0);assert.equal(d.update(pose(-.2),.132).length,0);assert.equal(d.update(pose(-.2,0,false),.165).length,0);assert.equal(d.update(pose(-.2),.198).length,0);assert.equal(d.update(pose(-.7),.3).length,0);assert.equal(d.update(pose(-.25),.333).length,1);
d.reset();d.update(pose(-.7),0);assert.equal(d.update(pose(-.7,8),.033).length,0); // whole-body translation
d.reset();d.update(pose(-.7),0);assert.equal(d.update(pose(-.25),1.0).length,0); // seek gap
console.log('Body drum gesture checks passed: contact, hold, dropout, rearm, translation, seeking.');
