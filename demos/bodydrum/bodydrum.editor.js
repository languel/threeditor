// Body drum: a small, independent first study after the 2011 depth/OSC bodydrum patch.
// Add Script to an object in threeditor. Streams → MediaPipe → Pose, then Play.
// This source listens to the current camera's body landmarks, not recorded audio.
// @panel
// @param engine = "https://languel.github.io/dzhambore/engine/"
// @label engine = "Engine files"
// @param source = "webcam" (webcam|depth)
// @label source = "Motion input"
// @param radius = 0.18 (0.07..0.35)
// @label radius = "Strike radius (m)"
// @param speed = 0.30 (0.05..1.5)
// @label speed = "Minimum approach (m/s)"
// @param cooldown = 120 (60..350)
// @label cooldown = "Rearm delay (ms)"
// @param volume = 0.65 (0..1)
// @label volume = "Output gain"

const clamp = (n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const norm = (a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const seen = p=>Boolean(p)&&[p.x,p.y,p.z].every(Number.isFinite)&&(p.visibility??1)>=.5;
class BodyDrumGesture {
  constructor(){this.hands=[null,null];this.lastT=null}
  reset(){this.hands=[null,null];this.lastT=null}
  update(points,t,opt={}){
    if(!Array.isArray(points)||points.length<25||!Number.isFinite(t)){this.reset();return []}
    const dt=this.lastT===null?0:t-this.lastT;this.lastT=t;
    const r=opt.radius??.18,vMin=opt.speed??.30,cool=(opt.cooldown??120)/1000;
    const zones=[points[23],points[24]],events=[];
    if(!zones.every(seen)){this.reset();return []}
    for(let h=0;h<2;h++){
      const wrist=points[15+h],tip=points[19+h],hand=seen(tip)?tip:wrist;
      if(!seen(hand)){this.hands[h]=null;continue}
      const distances=zones.map(z=>norm(hand,z)),inside=distances.map(d=>d<=r),outside=distances.every(d=>d>r*1.40);
      let last=this.hands[h];
      if(!last||dt<=0||dt>.25){this.hands[h]={distances,armed:outside,lastStrike:-Infinity};continue}
      // Body-relative distance: translating the whole dancer does not make a hit.
      if(outside&&t-last.lastStrike>=cool)last.armed=true;
      const which=distances[0]<distances[1]?0:1,approach=(last.distances[which]-distances[which])/dt;
      if(last.armed&&inside[which]&&last.distances[which]>r&&approach>=vMin&&t-last.lastStrike>=cool){
        events.push({hand:h===0?'left':'right',zone:which===0?'leftHip':'rightHip',channel:which,note:which===0?48:55,velocity:Math.round(clamp(28+approach*38,28,120)),approach,time:t});
        last.armed=false;last.lastStrike=t;
      }
      // A slowly entered zone also consumes the arm; holding contact cannot machine-gun.
      if(inside.some(Boolean))last.armed=false;
      last.distances=distances;
    }
    return events;
  }
}
const gesture=new BodyDrumGesture();
let ac=null,synth=null,output=null,gone=false,lastVideo=null,lastWall=null,lastSource=null;
async function start(){
  try{
    ac=new AudioContext({latencyHint:'interactive'});
    await ac.resume(); // Play is the brief user activation.
    const base=params.engine;
    const {createSynth}=await import(base+'dzhambore.js');
    if(gone)return;
    const made=await createSynth(ac,{worklet:base+'worklet.js'});
    if(gone){made.dispose();return}
    output=ac.createGain();output.gain.value=params.volume;
    const limit=ac.createDynamicsCompressor();limit.threshold.value=-12;limit.ratio.value=6;
    made.output.connect(output);output.connect(limit);limit.connect(ac.destination);
    await made.lockProgram(0,'tapan');await made.lockProgram(1,'tarabuka');
    if(gone){made.dispose();return}
    synth=made;
  }catch(e){if(!gone)console.error('Body drum audio:',e)}
}
function update(){
  if(params.source!==lastSource){gesture.reset();lastVideo=null;lastWall=null;lastSource=params.source}
  const packet=params.source==='depth'?player.streams.get('bodydrum.pose'):null;
  const points=params.source==='depth'?packet?.points:player.streams.get('vision.pose.world'),videoTime=params.source==='depth'?packet?.time:player.streams.get('video.time');
  if(!points?.length||!Number.isFinite(videoTime)){gesture.reset();lastVideo=null;lastWall=null;return}
  const wall=performance.now()/1000;
  if(lastVideo===videoTime){if(lastWall!==null&&wall-lastWall>.25)gesture.reset();return}
  if(lastVideo!==null&&(videoTime<lastVideo||videoTime-lastVideo>.25))gesture.reset();
  lastVideo=videoTime;lastWall=wall;
  for(const event of gesture.update(points,videoTime,params)){
    player.streams.emit('bodydrum.hit',event);
    if(synth&&ac.state==='running'){const when=ac.currentTime;synth.noteOn(event.channel,event.note,event.velocity,when);synth.noteOff(event.channel,event.note,when+.14)}
  }
  if(output&&ac)output.gain.setTargetAtTime(clamp(params.volume,0,1),ac.currentTime,.035);
}
function stop(){
  gone=true;gesture.reset();lastVideo=null;lastWall=null;
  synth?.dispose();synth=null;ac?.close();ac=null;
}
