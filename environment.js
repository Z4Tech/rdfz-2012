import * as T from 'three'
import {Sky} from './vendor/three/examples/jsm/objects/Sky.js'
export const b2t=(x,y,z=0)=>new T.Vector3(x,z,-y)
const angle=5.5*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
export const grid=(x,y,z=0)=>b2t(x*c-y*s,x*s+y*c,z)
export const local=p=>[p.x*c-p.z*s,-p.x*s-p.z*c]
export async function grove(scene,trees,features,lite=false){
 let seed=39
 const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const sprig=await new T.TextureLoader().loadAsync('assets/sprig.png')
 sprig.colorSpace=T.SRGBColorSpace;sprig.anisotropy=2
 // Thin cutouts surround the shaded core of each bough. Soft upward normals
 // avoid dark straight seams when two crossed sprigs meet.
 const sheet=new T.PlaneGeometry(1,1)
 const normals=sheet.attributes.normal
 for(let i=0;i<4;i++)normals.setXYZ(i,(i%2-.5)*.65,.54,.77)
 const leaves=new T.InstancedMesh(sheet,new T.MeshLambertMaterial({
  map:sprig,side:T.DoubleSide,alphaTest:.2,alphaToCoverage:true
 }),trees.length*(lite?52:158))
 // Diffuse transmission keeps backlit clusters legible from the avenue.
 leaves.material.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
   'outgoingLight += diffuseColor.rgb * vec3(.14,.16,.105) * min(1.,length(ambientLightColor)+.62);\n#include <opaque_fragment>')
 }
 const wood=new T.InstancedMesh(new T.CylinderGeometry(.57,1,1,7),new T.MeshStandardMaterial({roughness:1}),trees.length*(lite?17:26))
 const bark=document.createElement('canvas');bark.width=bark.height=256
 const bc=bark.getContext('2d');bc.fillStyle='#d5c5b7';bc.fillRect(0,0,256,256)
 for(let i=0;i<3200;i++){
  const g=50+Math.floor(205*rnd());bc.fillStyle='rgba('+g+','+g+','+g+',.47)'
  bc.fillRect(rnd()*256,rnd()*256,1+3*rnd(),5+45*rnd())
 }
 wood.material.map=new T.CanvasTexture(bark);wood.material.bumpMap=wood.material.map;wood.material.bumpScale=.03
 const coreGeo=new T.IcosahedronGeometry(1,1)
 const pos=coreGeo.attributes.position,shade=[]
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i)
  const k=1+.22*Math.sin(5*x+14*y-25*z)
  pos.setXYZ(i,x*k,y*k,z*k)
  const value=.54+.32*y+.19*rnd()
  shade.push(value,value,value*.91)
 }
 coreGeo.setAttribute('color',new T.Float32BufferAttribute(shade,3))
 const core=new T.InstancedMesh(coreGeo,new T.MeshLambertMaterial({vertexColors:true}),trees.length*(lite?8:14))
 for(const obj of [core,wood,leaves]){obj.count=0;obj.castShadow=obj.receiveShadow=true;scene.add(obj)}
 const matrix=new T.Matrix4(),quat=new T.Quaternion(),dim=new T.Vector3(),Y=b2t(0,0,1)
 function add(mesh,p,q,w,h,d,col){
  mesh.setMatrixAt(mesh.count,matrix.compose(p,q,dim.set(w,h,d)))
  mesh.setColorAt(mesh.count++,col)
 }
 function limb(a,b,r){
  const axis=b.clone().sub(a),len=axis.length()
  add(wood,a.clone().lerp(b,.5),quat.setFromUnitVectors(Y,axis.normalize()),r,len,r,new T.Color(0x755a46).multiplyScalar(.6+.8*rnd()))
 }
 const tex=document.createElement('canvas');tex.width=lite?1024:3072;tex.height=lite?576:1728
 const ctx=tex.getContext('2d');ctx.setTransform(tex.width/768,0,0,-tex.width/768,tex.width/2,tex.height/2)
 for(const radius of [16,4]){
  ctx.filter='blur('+radius+'px)';ctx.fillStyle='rgba(15,29,28,.53)'
  for(const f of features.filter(f=>['building','context'].includes(f.kind)&&!f.variant)){
   ctx.beginPath();for(const ring of [f.polygon_xy_m,...f.holes_xy_m]){ring.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.closePath()}ctx.fill('evenodd')
  }
 }
 ctx.filter='none'
 for(const {x,y,r,h,type} of trees){
  const p=grid(x,y),pine=type==='pine',shrub=type==='shrub'
  const grad=ctx.createRadialGradient(p.x,-p.z,0,p.x,-p.z,r*1.68)
  grad.addColorStop(0,'rgba(5,22,14,.82)');grad.addColorStop(.48,'rgba(11,31,20,.45)');grad.addColorStop(1,'rgba(8,25,12,0)')
  ctx.fillStyle=grad;ctx.fillRect(p.x-2*r,-p.z-2*r,4*r,4*r)
  const color=new T.Color({green:0x608751,ginkgo:0xb89730,blossom:0xe796ae,shrub:0x377449,pine:0x3b6850}[type]).offsetHSL(.059*rnd()-.03,0,rnd()*.115-.063)
  const trunk=r*(shrub?.045:pine?.083:.067),bend=(rnd()-.5)*trunk*2
  const fork=grid(x+bend,y,h*(pine?.24:.32)),tip=grid(x,y,h*(pine?.91:.73))
  limb(p,fork,trunk);limb(fork,tip,trunk*.71)
  const count=lite?(pine?8:shrub?4:7):pine?14:shrub?7:11,phase=rnd()*6.283
  for(let i=0;i<count;i++){
   const v=(i+.5)/count,a=phase+i*2.39996
   const d=r*(pine?.69*(1-v)+.07:Math.sqrt(1-v*v)*(.53+rnd()*.29))
   const z=h*(pine?.28+v*.65:shrub?.28+v*.49:.47+v*.405)
   const center=grid(x+Math.cos(a)*d,y+Math.sin(a)*d,z)
   const join=fork.clone().lerp(tip,v*.89),elbow=join.clone().lerp(center,.55)
   elbow.y-=h*.034;elbow.x+=(rnd()-.5)*r*.24
   limb(join,elbow,trunk*.44);if(!pine)limb(elbow,center,trunk*.23)
   const size=r*(pine?.49-.27*v:shrub?.48:.39+.14*rnd())
   const tint=color.clone().multiplyScalar(.6+.69*v+.21*rnd())
   add(core,center,quat.setFromAxisAngle(Y,a),size*.48,size*(shrub?.31:.55),size*.47,tint)
   const n=lite?5:pine?11:14
   for(let j=0;j<n;j++){
    const b=a+j*2.4,t=2*(j+.5)/n-1,rr=Math.sqrt(1-t*t)*size*(.72+.36*rnd())
    const loc=center.clone().add(grid(Math.cos(b)*rr,Math.sin(b)*rr,size*t*(shrub?.57:.92)))
    const q=quat.setFromEuler(new T.Euler(-t*1.25+(rnd()-.5)*.75,Math.PI/2-b-.096,rnd()*6.28,'YXZ'))
    const w=size*(1.08+rnd()*.76)*(lite?1.25:1)
    add(leaves,loc,q,w,w*(.76+rnd()*.42),1,tint.clone().multiplyScalar((1.72+.37*t)*(.81+rnd()*.57)))
   }
  }
 }
 // Locate trimmed hedge tops directly on the model's existing shrub faces.
 scene.traverse(o=>{
  if(!o.isMesh||!['green','shrub'].includes(o.material?.name))return
  const attr=o.geometry.attributes.position,idx=o.geometry.index
  const get=i=>new T.Vector3().fromBufferAttribute(attr,idx?idx.getX(i):i).applyMatrix4(o.matrixWorld)
  for(let i=0;i<(idx?idx.count:attr.count);i+=3){
   const tri=new T.Triangle(get(i),get(i+1),get(i+2))
   if(tri.getNormal(new T.Vector3()).y<.8)continue
   const amount=Math.floor(tri.getArea()*(lite?4:20))
   for(let j=0;j<amount;j++){
    let u=rnd(),v=rnd();if(u+v>1){u=1-u;v=1-v}
    const pt=tri.a.clone().multiplyScalar(1-u-v).addScaledVector(tri.b,u).addScaledVector(tri.c,v)
    add(leaves,pt,quat.setFromEuler(new T.Euler(-rnd()*1.55,rnd()*6,rnd()*6)),.49,.43,1,new T.Color(0x467e31).multiplyScalar(.9+rnd()))
   }
  }
 })
 const ao=new T.Mesh(new T.PlaneGeometry(768,432),new T.MeshBasicMaterial({map:new T.CanvasTexture(tex),transparent:true,depthWrite:false}))
 ao.rotation.x=-Math.PI/2;ao.position.y=.134;scene.add(ao)
}
export function lights(scene,renderer,model,lite=false){
 const sky=new Sky();sky.scale.setScalar(1500);scene.add(sky)
 const u=sky.material.uniforms
 u.turbidity.value=5;u.rayleigh.value=1.4;u.mieCoefficient.value=.004
 const sun=new T.DirectionalLight(),fill=new T.HemisphereLight(0xfffefa,0xc6b89f,1.4)
 scene.add(sun,fill);sun.castShadow=true;renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false
 const sh=sun.shadow
 Object.assign(sh.camera,{left:-345,right:345,top:225,bottom:-225,near:1,far:1350});sh.camera.updateProjectionMatrix()
 sh.mapSize.setScalar(lite?1024:4096);sh.bias=-.000065;sh.normalBias=.11
 const pm=lite?null:new T.PMREMGenerator(renderer),env=new T.Scene();env.add(sky.clone())
 let old
 const stadium=[]
 for(const x of [-219,-70])for(const y of [-49,34]){
  const lamp=new T.SpotLight(0xfff4d4,0,132,.81,.56)
  lamp.position.copy(grid(x,y,24));lamp.target.position.copy(grid((x-145)/2,(y-5)/2,0));scene.add(lamp,lamp.target);stadium.push(lamp)
 }
 for(const [x,y] of [[108,23],[129,8],[122,13],[142,13]]){
  const bulb=new T.PointLight(0xfff4db,14,12);bulb.position.copy(grid(x,y,3.15));scene.add(bulb)
 }
 const mats=new Set()
 model.traverse(o=>{if(o.isMesh){o.receiveShadow=true;o.castShadow=true;mats.add(o.material)
  const m=o.material
  if(m.map)m.map.anisotropy=6
  if(m.name==='wireMesh'){m.transparent=true;m.depthWrite=false;m.side=T.DoubleSide;m.forceSinglePass=true;o.castShadow=false}
  if(['gateType','badge','wall','south'].includes(m.name)){m.transparent=false;m.alphaTest=.36;m.depthWrite=true}
  if(['glass','blueglass','lit','entryGlass'].includes(m.name)){
   m.roughness=.21;m.metalness=.27
   if(m.name==='lit')m.emissiveMap=m.map
  }
  if(m.map&&['shrub','green','brick','road','stone','granite','yifu','grass','paving','roof','tile'].includes(m.name)){
   m.bumpMap=m.map;m.bumpScale=['grass','brick'].includes(m.name)?.009:.008
  }
 }})
 return i=>{
  const dir=[grid(-.66,-1.05,1.02),grid(-1,-.41,.32),grid(.5,-.85,.17)][i].normalize()
  u.sunPosition.value.copy(dir);u.rayleigh.value=[1.4,2.6,1][i]
  env.children[0].material.uniforms.sunPosition.value.copy(dir)
  if(pm){old?.dispose();old=pm.fromScene(env,.05,1,2200);scene.environment=old.texture}
  scene.environmentIntensity=[.057,.043,.014][i]
  sun.position.copy(dir.multiplyScalar(690));sun.color.setHex([0xffe8c2,0xffad68,0x9abefa][i]);sun.intensity=[3.7,3.46,.78][i]
  fill.color.setHex([0xd2e6ff,0xe3cced,0x7c9ade][i]);fill.intensity=[1.03,.7,.86][i]
  sky.visible=i!==2;scene.background=new T.Color(0x142a54)
  scene.fog=new T.FogExp2([0xd6e6ea,0xf2c099,0x21345b][i],[.00027,.00034,.00068][i])
  for(const m of mats)if(['lit','flood','blueglass','entryGlass'].includes(m.name)){
   m.emissive.setHex(m.name==='flood'?0xfff7df:0xffb75c);m.emissiveIntensity=(m.name==='flood'?3:m.name==='lit'?5.5:.24)*[0,.17,1.45][i]
  }
  stadium.forEach(l=>l.intensity=i===2?6200:0)
  renderer.shadowMap.needsUpdate=true
 }
}
