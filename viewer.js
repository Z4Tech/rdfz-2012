import * as T from 'three'
import {GLTFLoader} from './vendor/three/examples/jsm/loaders/GLTFLoader.js'
import {b2t,grid,local,grove,lights} from './environment.js'
const $=id=>document.getElementById(id),canvas=$('view'),scene=new T.Scene(),cam=new T.PerspectiveCamera(36,1,.1,2400)
const compact=matchMedia('(pointer:coarse), (max-width:760px)')
const touch=compact.matches
const renderer=new T.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:!touch})
renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.99
const json=n=>fetch('assets/'+n+'.json').then(r=>r.json())
const [glb,plan,vegetation,walls,fences]=await Promise.all([new GLTFLoader().loadAsync('assets/rdfz_2012_campus.glb',e=>{
 const progress=e.total?Math.min(100,Math.round(e.loaded*100/e.total)):0
 document.querySelector('#load span').textContent=progress===100?'正在绘制校园 …':progress?'正在下载校园模型 · '+progress+'%':'正在下载校园模型 · '+(e.loaded/1048576).toFixed(1)+' MB'
}),json('site_master_2012'),json('trees_2012'),json('collision'),json('fences')])
walls.push(...fences)
const model=glb.scene;scene.add(model)
await grove(scene,vegetation.trees,plan.features)
if(touch)scene.traverse(o=>{if(o.isDirectionalLight)o.shadow.mapSize.setScalar(2048)})
else $('shadow').classList.add('on')
const light=lights(scene,renderer,model)
let day=0,fly=true,dof=null,dirty=true,index=0,pitch=0,yaw=0,roll=0,jump=0,vy=0
const held=new Set()
const presets=[
 ['全景',[-305,-430,335],[-32,0,4],31],
 ['东门',[253,-9,2],[222,-1,8],57],
 ['逸夫楼',[78,32,2],[99,23,7],51],
 ['庭院',[117.3,19.85,1.7],[135,24,3],68],
 ['教室',[133.36,9,1.7],[124,8,1.52],72],
 ['高中楼',[-145,-4,2],[-59,-4,15],43],
 ['操场',[-66,0,15],[-225,10,13],37],
 ['花园',[53,-7.9,1.7],[95,-8.6,2.5],65],
 ['微缩',[-189,-182,136],[35,6,5],23]
]
const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
const rt=()=>new T.WebGLRenderTarget(1,1,{type:hdr?T.HalfFloatType:T.UnsignedByteType})
const first=rt(),second=rt(),quad=new T.Scene(),screen=new T.OrthographicCamera(-1,1,1,-1,0,1)
first.samples=touch||!hdr?0:4
first.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType)
const mat=new T.ShaderMaterial({uniforms:{depthMap:{value:first.depthTexture},nearPlane:{value:.13},pixel:{value:new T.Vector2()},focal:{value:1},night:{value:false},src:{value:null},axis:{value:new T.Vector2()},power:{value:0},finalPass:{value:false}},
 vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
 fragmentShader:`varying vec2 st;
 uniform sampler2D src;
 uniform vec2 axis;
 uniform float power;
 uniform bool finalPass;
 uniform sampler2D depthMap;
 uniform float nearPlane,focal;
 uniform vec2 pixel;
 uniform bool night;
 vec2 safeUV(vec2 uv){return clamp(uv,pixel*1.5,vec2(1.)-pixel*1.5);}
 vec3 sampleHDR(vec2 at){
  vec3 value=texture2D(src,safeUV(at)).rgb;
  return any(isnan(value))||any(isinf(value))?vec3(0.):clamp(value,vec3(0.),vec3(12.));
 }
 float rangeAt(vec2 uv){
  float z=texture2D(depthMap,safeUV(uv)).r;
  return 2400.*nearPlane/(2400.*(1.-z)+nearPlane*z);
 }
 // Opposed taps cancel the depth gradient of an unoccluded sloping surface.
 float contact(){
  float z=rangeAt(st);
  if(z>1200.)return 1.;
  float span=clamp(z*.012,.38,4.);
  float scale=clamp(focal*span/z,3.,24.);
  float a=0.;
  for(int i=0;i<7;i++){
   float angle=float(i)*2.4;
   vec2 offset=vec2(cos(angle),sin(angle))*pixel*scale*(.22+.126*float(i));
   float x=z-rangeAt(st+offset),y=z-rangeAt(st-offset);
   float d=max(x,y),concave=max(x+y,0.);
   a+=smoothstep(.005,.19,concave/span)*(1.-smoothstep(.25,1.6,d/span));
  }
  return 1.-min(.54,a*.112);
 }
 void main(){
 float k=power*smoothstep(.075,.535,abs(st.y-.51+.045*(st.x-.5)));
 vec3 c=sampleHDR(st);
 if(k>.02){
  float total=1.;
  for(int i=1;i<=8;i++){
   float t=float(i)/8.;float w=exp(-2.7*t*t);
   vec2 d=axis*(t*k);c+=w*(sampleHDR(st+d)+sampleHDR(st-d));total+=w*2.;
  }
  c/=total;
 }
 if(!finalPass)c*=mix(1.,contact(),1.-smoothstep(2.,14.,k));
 if(finalPass&&night){
  vec3 glow=vec3(0.);
  for(int i=0;i<12;i++){
   float a=float(i)*2.4;
   vec2 d=vec2(cos(a),sin(a))*pixel*(1.+float(i)*.66);
   glow+=max(sampleHDR(st+d)-vec3(.48),0.);
  }
  c+=glow*.024;
 }
 gl_FragColor=vec4(c,1.);
 if(finalPass){
  gl_FragColor.rgb*=1.07-.49*dot(st-.5,st-.5);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
 }
 }`})
quad.add(new T.Mesh(new T.PlaneGeometry(2,2),mat))
let baseFov=31,zoom=1
const stick=new T.Vector2(), presses=new Map(), contacts=new Map()
function frame(){
 const fit=cam.aspect<1.3?Math.min(index===0?3.8:1.75,Math.pow(1.3/cam.aspect,index===0?1.12:.62)):1
 cam.fov=T.MathUtils.clamp(2*Math.atan(Math.tan(baseFov*Math.PI/360)*fit/zoom)*180/Math.PI,12,98)
 cam.updateProjectionMatrix();dirty=true
}
function centerSelection(){
 const row=$('views'),item=row.querySelector('.on')
 if(item)row.scrollLeft+=item.getBoundingClientRect().left+item.offsetWidth/2-innerWidth/2
}
function resize(){
 const ratio=Math.min(devicePixelRatio,touch?Math.min(1.5,Math.sqrt(850000/(innerWidth*innerHeight))):1.6)
 renderer.setPixelRatio(ratio);renderer.setSize(innerWidth,innerHeight,false)
 first.setSize(canvas.width,canvas.height);second.setSize(canvas.width,canvas.height)
 cam.aspect=innerWidth/innerHeight;frame();centerSelection()
}
window.onresize=resize;resize()
function render(){
 const blur=dof??(!touch&&fly&&cam.position.y>42)
 $('blur').classList.toggle('on',blur)
 cam.near=cam.position.y>80?4:.13;cam.updateProjectionMatrix()
 if(touch&&!blur){
  renderer.setRenderTarget(null);renderer.render(scene,cam);map();dirty=false;return
 }
 renderer.setRenderTarget(first);renderer.render(scene,cam)
 const u=mat.uniforms
 u.nearPlane.value=cam.near;u.pixel.value.set(1/canvas.width,1/canvas.height)
 u.focal.value=canvas.height*.5*cam.projectionMatrix.elements[5];u.night.value=day===2
 u.power.value=blur?canvas.height*.024:0
 u.src.value=first.texture;u.finalPass.value=false;u.axis.value.set(1/canvas.width,0)
 renderer.setRenderTarget(second);renderer.render(quad,screen)
 u.src.value=second.texture;u.finalPass.value=true;u.axis.value.set(0,1/canvas.height)
 renderer.setRenderTarget(null);renderer.render(quad,screen)
 map();dirty=false
}
function rotate(){
 pitch=T.MathUtils.clamp(pitch,-1.56,1.56)
 cam.rotation.set(pitch,yaw,roll,'YXZ');dirty=true
}
function mode(v){
 fly=v;roll=0;jump=vy=0;dof=null
 if(!fly){
  if(blocked(...local(cam.position)))cam.position.copy(grid(232,0,1.72))
  cam.position.y=1.72;pitch=Math.max(-.18,pitch)
 }
 $('mode').textContent=(compact.matches?'':'F　')+(fly?'飞行':'步行')
 $('mode').title=fly?'切换为步行':'切换为飞行'
 $('lift').hidden=!fly;presses.clear();rotate()
}
function preset(i){
 const [name,p,t,f]=presets[i];index=i
 cam.position.copy(grid(...p));cam.lookAt(grid(...t));cam.rotation.reorder('YXZ')
 yaw=cam.rotation.y;pitch=cam.rotation.x;baseFov=f;zoom=1;frame();mode(i===0||i===6||i===8)
 $('place').textContent=name;$('info').hidden=true
 const row=$('views')
 Array.from(row.children).forEach((el,j)=>el.classList.toggle('on',i===j))
 centerSelection()
 dismiss()
}
presets.forEach(([name],i)=>{const b=document.createElement('button');b.innerHTML='<i>'+(i+1)+'</i>'+name;b.onclick=()=>preset(i);$('views').append(b)})
const inset=document.querySelector('aside')
function panel(id,el,open){
 $(id).setAttribute('aria-expanded',String(open));$(id).classList.toggle('on',open);el.classList.toggle('open',open)
}
function dismiss(){
 panel('locate',inset,false);panel('settings',$('tools'),false)
 $('instructions').hidden=$('info').hidden=true
}
for(const [id,el] of [['locate',inset],['settings',$('tools')]]){
 $(id).onclick=()=>{const show=!el.classList.contains('open');dismiss();panel(id,el,show)}
}
$('dismiss').onclick=dismiss
$('sun').onclick=()=>{day=(day+1)%3;light(day);$('sun').textContent=['☀　晴朗午后','◒　日落黄昏','☾　华灯初上'][day];dirty=true}
$('blur').onclick=()=>{dof=!$('blur').classList.contains('on');dirty=true}
$('shadow').onclick=()=>{
 const on=$('shadow').classList.toggle('on')
 scene.traverse(o=>{if(o.isDirectionalLight){const s=o.shadow;s.map?.dispose();s.map=null;s.mapSize.setScalar(on?4096:2048)}})
 renderer.shadowMap.needsUpdate=true;dirty=true
}
$('mode').onclick=()=>mode(!fly)
$('close').onclick=()=>$('info').hidden=true
$('help').onclick=()=>{const show=$('instructions').hidden;dismiss();$('instructions').hidden=!show}
function inside(r,x,y){
 let hit=false
 for(let i=1;i<r.length;i++){
  const [a,b]=r[i-1],[c,d]=r[i]
  if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))hit=!hit
 }
 return hit
}
function blocked(x,y){
 return walls.some(w=>inside(w.outer,x,y)&&!w.holes.some(r=>inside(r,x,y)))
}
function walk(delta){
 let [x,y]=local(cam.position),[dx,dy]=local(delta)
 let n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/.18))
 const clear=(x,y)=>![[0,0],[.18,0],[-.18,0],[0,.18],[0,-.18]].some(([i,j])=>blocked(x+i,y+j))
 while(n>0){
  const stepX=dx/n,stepY=dy/n
  if(clear(x+stepX,y))x+=stepX
  if(clear(x,y+stepY))y+=stepY
  dx-=stepX;dy-=stepY;n--
 }
 cam.position.copy(grid(x,y,1.72+jump));dirty=true
}
function move(delta){
 if(fly){cam.position.add(delta);cam.position.y=T.MathUtils.clamp(cam.position.y,1,750);dirty=true}
 else walk(delta)
}
window.addEventListener('keydown',e=>{
 if(e.code==='Space')e.preventDefault()
 if(e.repeat)return
 held.add(e.code)
 if(/^Digit[1-9]$/.test(e.code))preset(+e.key-1)
 if(e.code==='KeyF')mode(!fly)
 if(e.code==='KeyH')$('hud').hidden=!$('hud').hidden
 if(e.code==='Space'&&!fly&&!jump)vy=4.7
})
window.onkeyup=e=>held.delete(e.code)
const pad=$('stick'),thumb=pad.querySelector('span')
let padID=null
function centerPad(){
 padID=null;stick.set(0,0);thumb.style.transform=''
}
function padMove(e){
 if(e.pointerId!==padID)return
 const b=pad.getBoundingClientRect(),r=b.width*.3
 stick.set((e.clientX-b.left-b.width/2)/r,(e.clientY-b.top-b.height/2)/r).clampLength(0,1)
 thumb.style.transform='translate('+stick.x*r+'px,'+stick.y*r+'px)'
 if(stick.length()<.1)stick.set(0,0)
}
pad.onpointerdown=e=>{
 if(padID!==null)return
 padID=e.pointerId;pad.setPointerCapture(padID);padMove(e);dismiss()
}
pad.onpointermove=padMove
pad.onlostpointercapture=pad.onpointerup=pad.onpointercancel=e=>{if(padID===e.pointerId)centerPad()}
for(const [id,dir] of [['up',1],['down',-1]]){
 const b=$(id)
 b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);presses.set(e.pointerId,dir)}
 b.onlostpointercapture=b.onpointerup=b.onpointercancel=e=>presses.delete(e.pointerId)
}
function resetInput(){held.clear();centerPad();presses.clear();contacts.clear()}
window.onblur=resetInput
document.addEventListener('visibilitychange',resetInput)
function span(){
 const [a,b]=contacts.values()
 return Math.max(16,Math.hypot(a.x-b.x,a.y-b.y))
}
canvas.onpointerdown=e=>{
 if(document.pointerLockElement||contacts.size>=2)return
 dismiss()
 canvas.setPointerCapture(e.pointerId)
 contacts.set(e.pointerId,{x:e.clientX,y:e.clientY,dist:0})
 if(contacts.size>1)for(const pt of contacts.values())pt.dist=Infinity
}
canvas.onpointermove=e=>{
 const pt=contacts.get(e.pointerId)
 if(!pt&&!document.pointerLockElement)return
 const x=pt?e.clientX-pt.x:e.movementX,y=pt?e.clientY-pt.y:e.movementY
 const before=contacts.size===2?span():0
 if(pt){pt.x=e.clientX;pt.y=e.clientY;pt.dist+=Math.hypot(x,y)}
 if(before){zoom=T.MathUtils.clamp(zoom*span()/before,.65,5);frame();return}
 if(e.pointerType==='touch'&&pt?.dist<5)return
 const gain=e.pointerType==='touch'?Math.min(.006,2.4/Math.min(innerWidth,innerHeight)):.003
 yaw-=x*gain;pitch-=y*gain;rotate()
}
canvas.onpointerup=e=>{
 const pt=contacts.get(e.pointerId)
 contacts.delete(e.pointerId)
 if(pt&&pt.dist<(e.pointerType==='touch'?9:4))pick(e)
}
canvas.onlostpointercapture=canvas.onpointercancel=e=>contacts.delete(e.pointerId)
canvas.ondblclick=()=>{if(!compact.matches)canvas.requestPointerLock?.()?.catch(()=>{})}
canvas.onwheel=e=>{
 e.preventDefault()
 const d=cam.getWorldDirection(new T.Vector3())
 if(!fly){d.y=0;d.normalize()}
 move(d.multiplyScalar(-Math.sign(e.deltaY)*(fly?Math.max(2,cam.position.y*.09):1.25)))
}
const names={Admin:'办公楼',ArtPalace:'艺术宫',SouthResearch:'科研南楼',CapsuleGym:'大棚馆',Library:'图书馆',SwimmingPool:'游泳馆',Cafeteria:'食堂与礼堂',EastGate:'东门',OldYifu2012:'老逸夫教学楼',HighSchool:'高中楼',ScienceLab:'科学实验楼',SouthTeaching:'初中楼与 ICC',WestDorm:'西侧钟楼宿舍',Sports:'大操场',NorthOldBar:'北侧排房',EastGateNorth:'校门北楼',BikeShed:'自行车棚',SouthBar:'南侧校舍',Staff:'教工宿舍',Storage:'储藏室',Craft:'手工教室',Southwest:'西南校舍',Annex:'附楼',Grandstands:'北看台',Rostrum:'主席台'}
const notes={OldYifu2012:'2013 年拆除。可由西门进入内院，再从南翼门洞进入走廊和示范教室。',HighSchool:'操场东侧，红砖立面与白色网格。',WestDorm:'双翼围绕中央钟塔。',ScienceLab:'西侧屋顶设直径约 9 米的天文穹顶。',EastGate:'以 2012 年校门照片与广场边界推定双柱位置。',SouthTeaching:'西段八层，东段六层。',Sports:'西侧为钟楼宿舍，东侧为高中楼。北侧两座看台之间是主席台。',Rostrum:'位于北侧两座看台之间，面向球场中线。外观尚未核实，台面尺寸、顶棚和陈设为推定。'}
function pick(e){
 const ray=new T.Raycaster();ray.setFromCamera({x:e.clientX/innerWidth*2-1,y:1-2*e.clientY/innerHeight},cam)
 for(const {object} of ray.intersectObject(model)){
  let o=object
  while(o.parent&&o.parent!==model)o=o.parent
  if(!o.visible)continue
  const k=o.name.replace('BLDG_',''),d=plan.features.find(f=>f.id===o.name)
  $('info').hidden=!names[k];if(!names[k])break
  $('name').textContent=names[k]
  $('desc').textContent=(d?.floors?'约 '+d.floors+' 层　·　'+d.height_estimate_m+' m　':'')+(notes[k]||'根据校园影像及平面资料复原。')
  break
 }
}
function map(){
 const cv=$('map'),ctx=cv.getContext('2d')
 ctx.setTransform(1,0,0,1,270,120);ctx.clearRect(-270,-120,540,240)
 for(const f of plan.features){
  if(!['building','sport','garden','boundary','road','plaza'].includes(f.kind))continue
  ctx.beginPath()
  for(const r of [f.centerline_xy_m||f.polygon_xy_m,...f.holes_xy_m||[]]){
   r.forEach(([x,y],i)=>{const p=b2t(x,y);ctx[i?'lineTo':'moveTo'](p.x*.94,p.z*.94)})
  }
  if(f.centerline_xy_m){ctx.lineWidth=f.width_m*.94;ctx.strokeStyle='#b9c1ba';ctx.stroke()}
  else {ctx.fillStyle=({boundary:'#e7e8dd',building:'#657971',garden:'#9bbb76',sport:'#c68a71',plaza:'#c0b6aa'})[f.kind]
   if(f.id==='Pitch')ctx.fillStyle='#6d9b69'
   ctx.fill('evenodd')}
 }
 const d=cam.getWorldDirection(new T.Vector3()),p=cam.position.clone()
 if(p.y>80&&d.y<-.15)p.addScaledVector(d,-p.y/d.y)
 ctx.translate(T.MathUtils.clamp(p.x*.94,-258,258),T.MathUtils.clamp(p.z*.94,-108,108));ctx.rotate(Math.atan2(d.z,d.x))
 ctx.beginPath();ctx.moveTo(16,0);ctx.lineTo(-10,10);ctx.lineTo(-5,0);ctx.lineTo(-10,-10);ctx.closePath();ctx.fillStyle='#b52f1e';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=3;ctx.stroke()
}
let prev=performance.now()
function tick(now){
 const dt=Math.min(.1,(now-prev)*.001);prev=now
 const key=k=>+held.has('Key'+k)
 const lift=fly?[...presses.values()].reduce((a,b)=>a+b,0):0
 const v=new T.Vector3(key('D')-key('A')+stick.x,fly?key('E')-key('Q'):0,key('S')-key('W')+stick.y)
 if(fly&&(key('Z')||key('X'))){roll+=dt*(key('Z')-key('X'));rotate()}
 if(v.lengthSq()||vy||jump||lift){
  if(!fly){jump=Math.max(0,jump+vy*dt);vy=jump?vy-dt*10:0}
  if(fly)v.applyQuaternion(cam.quaternion)
  else v.applyAxisAngle(b2t(0,0,1),yaw)
  v.y+=lift
  move(v.clampLength(0,1).multiplyScalar(dt*(fly?Math.max(10,cam.position.y*.45):3.8)*(held.has('ShiftLeft')||held.has('ShiftRight')?3:1)))
 }
 if(dirty)render()
 requestAnimationFrame(tick)
}
light(0);preset(0);render();$('load').hidden=true;requestAnimationFrame(tick)
// Move along one straight grid segment using the normal walk collision solver.
export function walkTo(x,y,lookX,lookY){
 const [a,b]=local(cam.position)
 walk(grid(x-a,y-b))
 const [u,v]=local(cam.position)
 cam.lookAt(grid(lookX,lookY,1.72));cam.rotation.reorder('YXZ');yaw=cam.rotation.y;pitch=cam.rotation.x
 return [u,v]
}

// Ground-level comparison cameras, in unrotated campus metres. The numbered
// tour remains available from any study camera.
const studies={
 courts:[[111,-10.8,1.76],[120,-25,1.7],56],
 boundary:[[-128,-44,1.72],[-142,-53,1.9],52],

 track:[[-144,-5.4,157],[-144,-5.3,0],40],
 emblem:[[233,9,11],[223,6.7,14],28],
 frontal:[[250,16.2,1.8],[221,9,8.4],51],
 gate2:[[242,24,2],[221,9,9],51],
 gate:[[244,4,1.8],[221,9,9.4],54],
 yifu:[[82,32,1.85],[99,23,7.2],53],
 school:[[-148,-4,2.5],[-59,-4,14.8],41],
 dorm:[[-127,-33,2.6],[-230,8,15],33],
 tower:[[-153,7,2.5],[-230,14,18],33],
 entry:[[-11,-8,1.85],[-37,-7,5],39],
 library:[[87,18,2],[68,51,6.2],40],
 lab:[[-143,-17,2.5],[-55,-48,13],19],
 south:[[-99,20,1.85],[-110,-62,13],31],
 north:[[-145.3,-24,6],[-145.3,48,3.4],59],
 tiled:[[249,5,2.3],[215,-40,11],44],
 shed:[[14,-100,1.78],[-9,-96,2],42]
}
export function study(id){
 if(!Object.hasOwn(studies,id))return
 const [from,to,fov]=studies[id]
 cam.position.copy(grid(...from));cam.lookAt(grid(...to));cam.rotation.reorder('YXZ')
 yaw=cam.rotation.y;pitch=cam.rotation.x;baseFov=fov;zoom=1;frame();mode(true);dof=false
 $('info').hidden=true;$('hud').hidden=!compact.matches
 for(const el of $('views').children)el.classList.remove('on')
 $('place').textContent=id
}
window.addEventListener('hashchange',()=>study(location.hash.slice(1)))
study(location.hash.slice(1))
