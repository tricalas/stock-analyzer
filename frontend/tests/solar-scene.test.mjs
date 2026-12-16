import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const require = createRequire(import.meta.url);
const __dirname = require("node:path").dirname(fileURLToPath(import.meta.url));
// Deterministic tests for the perspective camera, interaction runtime and safe framing.
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const source = fs.readFileSync(path.join(__dirname,'../src/lib/solarScene.ts'),'utf8');
const code = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const listeners = new Map(), nextFrames = new Map();
let nextFrame = 1, clock = 0, viewWidth=930, viewHeight=730, resizeCallback;
const exportsObj = {};
const element = () => ({style:{setProperty(k,v){this[k]=v}},dataset:{}});
const bodies = Object.fromEntries(['sun','mars','earth','jupiter','saturn'].map(id=>[id,element()]));
const canvas = {width:0,height:0,getContext:()=>new Proxy({}, {get:()=>()=>{},set:()=>true})};
const bounds=()=>({width:viewWidth,height:viewHeight,left:0,top:0,bottom:viewHeight});
const home = {...element(),getBoundingClientRect:bounds,addEventListener:(type,fn)=>listeners.set(type,fn),removeEventListener:type=>listeners.delete(type)};
let captured = null;
const stage = {
  dataset:{},getBoundingClientRect:bounds,
  querySelector:selector=>selector.includes('orbits')?canvas:selector.includes('panel')?null:bodies[selector.match(/"(.*?)"/)[1]],
  querySelectorAll:()=>[], closest:()=>home,
  setPointerCapture:id=>{captured=id},hasPointerCapture:id=>captured===id,releasePointerCapture:()=>{captured=null},
  addEventListener:(type,fn)=>{listeners.set(type,fn)},removeEventListener:type=>{listeners.delete(type)}
};
const media = {matches:false,addEventListener(){},removeEventListener(){}};
class ResizeObserver {constructor(fn){resizeCallback=fn} observe(){}disconnect(){}}
class IntersectionObserver {constructor(fn){this.fn=fn}observe(){this.fn([{isIntersecting:true}])}disconnect(){}}
vm.runInNewContext(code,{
 exports:exportsObj,window:{devicePixelRatio:1,matchMedia:()=>media},ResizeObserver,IntersectionObserver,
 requestAnimationFrame:fn=>{const id=nextFrame++;nextFrames.set(id,fn);return id},cancelAnimationFrame:id=>nextFrames.delete(id)
});
const {projectPoint,projectBody,bodySize,fitSolarFrame,SOLAR_BODIES,INITIAL_CAMERA,MAX_ZOOM,MIN_ZOOM,clampZoom,mountSolarScene} = exportsObj;
const frame = (count=50)=>{for(let i=0;i<count;i++){clock+=16.7;const pending=[...nextFrames.values()];nextFrames.clear();pending.forEach(fn=>fn(clock));}};
const loc = id => [parseFloat(bodies[id].style.left),parseFloat(bodies[id].style.top),parseFloat(bodies[id].style.width)];
const near = projectPoint(0,400,730,930,INITIAL_CAMERA), far = projectPoint(0,-400,730,930,INITIAL_CAMERA);
assert(near.scale>far.scale, 'near objects must be larger');
assert(near.y>far.y, 'near objects must be lower in tilted plane');
assert.equal(clampZoom(9),MAX_ZOOM);assert.equal(clampZoom(.1),MIN_ZOOM);
let tested=0;
// Test the full sprite, hover ring, label and outer orbit bounds instead of just the planet centre.
for(const [w,h] of [[1440,700],[930,730],[630,515],[715,800],[355,480],[320,300],[1200,280],[560,260]]){
 for(const yaw of [0,.4,1.57,3.14,4.72,6.2])for(const pitch of [.12,.66,1.28])for(const zoom of [MIN_ZOOM,1,MAX_ZOOM]){
  const camera={yaw,pitch,zoom,panX:300,panY:-300};const fitted=fitSolarFrame(w,h,camera);const labelWidth=w<500?99:128,labelHeight=w<500?39:51;
  const visible=(x0,y0,x1,y1,label)=>assert(x0>=-.05&&y0>=-.05&&x1<=w+.05&&y1<=h+.05,`${label} clips: ${w}x${h} yaw=${yaw},pitch=${pitch},zoom=${zoom} (${[x0,y0,x1,y1].map(x=>x.toFixed(1))})`);
  for(const b of SOLAR_BODIES){const p=projectBody(b,w,h,camera,fitted),size=bodySize(b,p,w,h),r=size*(b.id==='sun'?.53:.67),lx=b.id==='sun'?r:Math.max(r,labelWidth/2),by=b.id==='sun'?r:Math.max(r,size/2+labelHeight);visible(p.x-lx,p.y-r,p.x+lx,p.y+by,b.id);}
  for(let i=0;i<120;i++){const a=i/120*Math.PI*2, r=SOLAR_BODIES[SOLAR_BODIES.length-1].radius,p=projectPoint(r*Math.cos(a),r*Math.sin(a),h,w,camera,fitted);visible(p.x-1,p.y-1,p.x+1,p.y+1,'outer orbit');}
  tested++;
 }
}
let zoom=100;
const scene=mountSolarScene(stage,z=>{zoom=z});
const start=loc('earth');
let prevented=false;
listeners.get('wheel')({target:{closest:()=>null},deltaMode:0,deltaY:-180,preventDefault(){prevented=true}});
frame();assert(prevented);assert(zoom>100);assert(loc('earth')[2]>start[2]);
scene.reset();frame();assert.equal(zoom,100);
listeners.get('pointermove')({pointerType:'mouse',clientX:850,clientY:550});frame();assert(Math.abs(loc('earth')[0]-start[0])>2,'mouse parallax');
listeners.get('pointerleave')();frame();
listeners.get('pointerdown')({button:0,pointerId:1,clientX:300,clientY:300,target:{closest:()=>null}});
listeners.get('pointermove')({pointerId:1,clientX:460,clientY:380,pointerType:'mouse'});frame();assert(Math.abs(loc('earth')[0]-start[0])>20,'drag orbits');
listeners.get('pointerup')({pointerId:1});assert.equal(captured,null);
scene.reset();frame();scene.select('earth');frame(90);assert(zoom>=116);assert(loc('earth')[2]>start[2]);
// Resize the stage while zoomed/selected: camera must automatically refit it.
viewWidth=350;viewHeight=500;resizeCallback();frame(90);for(const b of SOLAR_BODIES){const [x,y,d]=loc(b.id);assert(x-d/2>=0&&x+d/2<=viewWidth&&y-d/2>=0&&y+d/2<=viewHeight,`${b.id} clipped after rotation/resize`)}
viewWidth=930;viewHeight=730;resizeCallback();scene.reset();frame(90);assert(Math.abs(loc('earth')[0]-start[0])<1);assert(Math.abs(loc('earth')[2]-start[2])<1);
scene.destroy();assert.equal(listeners.size,0);assert.equal(nextFrames.size,0);
console.log(`PASS: ${tested} viewport/orientation/zoom envelopes; pointer, wheel, drag, focus, resize, reset and cleanup.`);
