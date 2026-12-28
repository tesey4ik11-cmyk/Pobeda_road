import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mergeGeometries } from './street-arc.js?v=2026-12-25-19';

// Original silhouettes, in metres. Forward is local -Z.
export const MODELS=[
  {name:'ВАЗ-2106',color:0x9c3224,length:4.16,width:1.62,mass:1050,belt:.88,top:1.43,base:2.43,wind:[-1.08,-.57,.65,1.15],power:4.6,max:31},
  {name:'Нива',color:0x657652,length:3.72,width:1.69,mass:1250,belt:.98,top:1.66,base:2.22,wind:[-1.04,-.54,1.31,1.7],power:4.2,max:28},
  {name:'УАЗ-452',color:0xb8bba1,length:4.43,width:1.94,mass:1750,belt:1.26,top:2.12,base:2.3,wind:[-2.15,-1.98,2.02,2.15],power:3.4,max:24},
  {name:'Лада Веста',color:0x275782,length:4.41,width:1.76,mass:1230,belt:.94,top:1.49,base:2.64,wind:[-1.36,-.45,.49,1.64],power:6.4,max:36},
  {name:'ГАЗ-24 Волга',color:0x292f39,length:4.73,width:1.8,mass:1420,belt:.91,top:1.49,base:2.8,wind:[-1.22,-.67,.68,1.32],power:5,max:32},
  {name:'ВАЗ-2104',color:0xb7d2ba,length:4.115,width:1.62,mass:1020,belt:.91,top:1.445,base:2.424,wind:[-1.11,-.59,1.79,1.98],power:4.1,max:29},
  {name:'ВАЗ-2109',color:0x984650,length:4.006,width:1.65,mass:945,belt:.9,top:1.402,base:2.46,wind:[-1.31,-.54,1.14,1.86],power:5.2,max:33},
];
const templates=new Map();
function makeParts(index) {
  if(templates.has(index)) return templates.get(index);
  const model=MODELS[index], {length,width,belt,top,base,wind}=model;
  const L=length/2,W=width/2,[a,b,c,d]=wind;
  const wagon=index===5,hatch=index===6;
  const van=index===2,modern=index===3||hatch,suv=index===1;
  const radius=van?.39:suv?.366:.318;
  const paint=[],trim=[],glass=[],tail=[],wheel=[];
  const chrome=0xb6b8b6,black=0x141619,white=0xfff4d0;
  function add(list,geo,x,y,z,color=0xffffff){
    geo.translate(x,y,z);
    if(list===trim||list===wheel) {
      const col=new T.Color(color), attr=new T.BufferAttribute(new Float32Array(geo.attributes.position.count*3),3);
      for(let i=0;i<attr.count;i++) attr.setXYZ(i,col.r,col.g,col.b);
      geo.setAttribute('color',attr);
    }
    list.push(geo);
  }
  const box=(list,w,h,t,...args)=>add(list,new T.BoxGeometry(w,h,t),...args);
  function shell(list,points,w,bevel){
    const shape=new T.Shape(points.map(([z,y])=>new T.Vector2(-z,y)));
    const geo=new T.ExtrudeGeometry(shape,{depth:w-2*bevel,bevelThickness:bevel,bevelSize:bevel,bevelSegments:3});
    geo.translate(0,0,-w/2+bevel).rotateY(Math.PI/2);
    add(list,geo,0,0,0);
  }
  const sill=van?.47:suv?.4:.33;
  shell(paint,[[-L+.06,sill],[-L+.06,belt-(modern?.27:.1)],[-L+.2,belt-(modern?.18:.06)],[a,belt-.05],[L-.17,belt-.04],[L-.06,belt-.12],[L-.06,sill]],width,.055);
  shell(glass,[[a,belt],[b,top-.12],[c,top-.12],[d,belt]],width-.14,.035);
  shell(paint,[[b-.02,top-.103],[b+.12,top-.052],[c-.12,top-.052],[c+.02,top-.103]],width-.13,.048);
  const center=(top+belt-.1)/2;
  for(const s of [-1,1]) {
    const x=s*(W-.056);
    for(const z of van?[-1.03,-.05,1.05]:[suv?.28:.06])
      box(paint,.064,top-belt-.04,van?.18:.092,x,center,z);
    for(const [low,high] of [[a,b],[d,c]]){
      const size=Math.hypot(high-low,top-belt-.1);
      add(paint,new T.BoxGeometry(.074,size,.102).rotateX(Math.atan2(high-low,top-belt-.1)),x,center,(low+high)/2);
    }
    box(trim,.024,.035,length-.17,s*W,belt-.11,0,modern?black:chrome);
    box(trim,.035,.075,length-.42,s*W,sill+.04,0,black);
    for(const z of van?[-1.18,.38]:suv?[.1]:[-.13,.91])
      box(trim,.05,.034,.176,s*W,belt-.18,z,chrome);
    box(trim,.17,.118,.145,s*(W+.063),belt+.12,b-.08,black);
    box(trim,.135,.077,.022,s*(W+.063),belt+.12,b,chrome);
    for(const z of [-base/2,base/2]) {
      const arch=new T.TorusGeometry(radius+.037,.044,6,24,Math.PI).rotateY(Math.PI/2);
      add(trim,arch,s*W,radius,z,suv||van?black:chrome);
    }
    if(van) {
      box(paint,.08,.72,.26,x,center,1.98);
      box(trim,.029,.045,4.24,s*W,1.15,0,chrome);
    }
    // Rubber window seals, door shut lines and side repeaters.
    box(trim,.03,.026,d-a,x+s*.009,belt+.012,(a+d)/2,black);
    for(const z of van?[-1.03,1.05]:suv?[.28]:[.06,1.09])
      box(trim,.012,belt-sill-.12,.016,s*(W+.002),(belt+sill)/2+.04,z,0x353639);
    box(trim,.022,.054,.107,s*W,belt-.16,-base*.39,0xf5a041);
    if(wagon||hatch){
      box(paint,.068,top-belt-.06,.083,x,center,1.07);
      box(trim,.026,.072,length-.29,s*W,belt-.254,0,black);
      if(wagon){
        box(trim,.042,.044,2.1,s*.61,top+.035,.59,chrome);
        for(const z of [-.35,1.49]) box(trim,.054,.09,.062,s*.61,top,z,black);
      }
    }
    if(wagon||hatch) {
      box(trim,.46,.184,.076,s*.547,.682,-L,black);
      box(trim,.365,.135,.085,s*.52,.682,-L-.012,white);
      box(trim,.071,.133,.087,s*.735,.682,-L-.012,0xfaa534);
    } else if(modern) box(trim,.5,.115,.065,s*.59,.678,-L,white);
    else for(const offset of index===0?[-.116,.116]:[0]) {
      const x=s*(W-.204)+offset;
      const r=index===0?.092:.119;
      add(trim,new T.CylinderGeometry(r+.023,r+.023,.074,20).rotateX(Math.PI/2),x,van?.93:.69,-L,chrome);
      add(trim,new T.CylinderGeometry(r,r,.084,20).rotateX(Math.PI/2),x,van?.93:.69,-L-.012,white);
    }
    box(tail,van||wagon?.14:modern?.47:.345,van||wagon?.38:.147,.064,s*(W-(van?.13:.218)),van?.88:belt-.191,L);
    box(trim,.098,.061,.072,s*(W-.119),van?1.013:belt-.18,L,0xffab42);
  }
  if(hatch) box(trim,width-.13,.055,.18,0,top-.058,c+.077,black);
  box(trim,.14,.046,.048,0,belt-.165,L+.012,black);
  add(trim,new T.CylinderGeometry(.038,.038,.21,10).rotateX(Math.PI/2),-.43,sill-.037,L-.055,0x505054);
  for(const end of [-1,1]){
    for(const pos of [-.214,.214]) box(trim,.019,.082,.01,pos,sill+.237,end*(L+.08),black);
    box(trim,.091,.053,.027,0,belt-.11,end*(L+.026),chrome);
    box(trim,width+.04,.121,.137,0,sill+.083,end*L,modern||suv?black:chrome);
    box(trim,.51,.133,.05,0,sill+.237,end*(L+.052),0xece9da);
  }
  box(trim,modern?.98:.78,van?.45:.226,.04,0,van?.917:.694,-L,black);
  for(let j=-1;j<=1;j++) box(trim,.75,.017,.028,0,(van?.917:.694)+j*.065,-L-.025,chrome);
  box(trim,width-.22,.039,.037,0,belt-.096,L,chrome);
  if(van) {
    box(paint,.106,.8,.108,0,center,L-.07);
    box(trim,.022,.7,.035,0,.91,L,black);
  }
  for(const [r,w,col] of [[radius,.218,black],[radius*.644,.23,chrome],[radius*.485,.234,0x44484a],[radius*.26,.25,chrome]])
    add(wheel,new T.CylinderGeometry(r,r,w,24).rotateZ(Math.PI/2),0,0,0,col);
  for(let j=0;j<5;j++)add(wheel,new T.BoxGeometry(.24,.027,radius*1.1).rotateX(j*Math.PI/5),0,0,0,chrome);
  const parts={paint:mergeGeometries(paint),trim:mergeGeometries(trim),glass:mergeGeometries(glass),tail:mergeGeometries(tail),wheel:mergeGeometries(wheel),radius,axles:[]};
  const fixed=[parts.trim];
  for(const side of [-1,1])for(const z of [-base/2,base/2]) {
    const pos=[(W-.053)*side,radius,z];
    parts.axles.push(pos);
    fixed.push(parts.wheel.clone().translate(...pos));
  }
  parts.parked=mergeGeometries(fixed);
  templates.set(index,parts);
  return parts;
}

const trimMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.22});
const glassMat=new T.MeshStandardMaterial({color:0x274257,roughness:.15,metalness:.42});
const tailMat=new T.MeshStandardMaterial({color:0xb31008,emissive:0xff1306,emissiveIntensity:.23});
const paintMat=new T.MeshStandardMaterial({roughness:.29,metalness:.28});
let environment;
function addReflections(){
  if(environment)return;
  const canvas=document.createElement('canvas');
  canvas.width=256;canvas.height=128;
  const ctx=canvas.getContext('2d'),g=ctx.createLinearGradient(0,0,0,128);
  for(const [y,color] of [[0,'#4279af'],[.47,'#fff9e6'],[.52,'#514f45'],[1,'#28282a']])g.addColorStop(y,color);
  ctx.fillStyle=g;ctx.fillRect(0,0,256,128);
  for(let i=0;i<256;i+=9) {
    ctx.fillStyle=i%2?'#484f4c':'#716b5f';
    ctx.fillRect(i,66,8,-4-10*Math.sin(i*3)**2);
  }
  environment=new T.CanvasTexture(canvas);
  environment.mapping=T.EquirectangularReflectionMapping;
  environment.colorSpace=T.SRGBColorSpace;
  for(const m of [glassMat,paintMat,trimMat])m.envMap=environment;
}

export function playerCar(index) {
  addReflections();
  const root=new T.Group(),parts=makeParts(index),paint=paintMat.clone(),rear=tailMat.clone(),wheels=[];
  root.name=MODELS[index].name;
  paint.color.set(MODELS[index].color);
  for(const [key,material] of [['paint',paint],['trim',trimMat],['tail',rear],['glass',glassMat]])
    root.add(new T.Mesh(parts[key],material));
  for(const pos of parts.axles) {
    const axle=new T.Group(),wheel=new T.Mesh(parts.wheel,trimMat);
    axle.position.set(...pos); axle.add(wheel); root.add(axle); wheels.push({wheel,axle});
  }
  root.traverse(m=>{if(m.isMesh)m.castShadow=m.receiveShadow=true;});
  const blur=document.createElement('canvas');blur.width=blur.height=64;
  const ctx=blur.getContext('2d'),grad=ctx.createRadialGradient(32,32,12,32,32,32);
  grad.addColorStop(0,'rgba(0,0,0,.82)');grad.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);
  const shade=new T.Mesh(new T.PlaneGeometry(3.2,MODELS[index].length+1.6),new T.MeshBasicMaterial({map:new T.CanvasTexture(blur),transparent:true,depthWrite:false}));
  shade.rotation.x=-Math.PI/2;shade.position.y=.018;root.add(shade);
  return {root,paint,rear,wheels,model:MODELS[index],radius:parts.radius};
}

// Keep accessories untinted. Each silhouette uses four draw calls, independent of fleet size.
export class Fleet extends T.Group {
  constructor(count, { cullRadius = 0 } = {}) {
    super();
    addReflections();
    this.count=count;
    this.cullRadius=cullRadius;
    if(cullRadius) {
      this.transforms=Array.from({length:count},()=>new T.Matrix4().makeScale(0,0,0));
      this.colors=Array.from({length:count},()=>new T.Color(0xffffff));
      this.slots=new Int32Array(count).fill(-1);
      this.lastCullX=this.lastCullZ=Infinity;
    }
    this.batches=[];
    for(let i=0;i<Math.min(MODELS.length,count);i++) {
      const parts=makeParts(i),n=Math.ceil((count-i)/MODELS.length);
      const batch=[];
      for(const [key,mat] of [['paint',paintMat],['parked',trimMat],['glass',glassMat],['tail',tailMat]]) {
        const mesh=new T.InstancedMesh(parts[key],mat,n);
        mesh.castShadow=mesh.receiveShadow=true;
        mesh.frustumCulled=false;
        mesh.name=MODELS[i].name+' '+key;
        for(let j=0;j<n;j++)mesh.setMatrixAt(j,new T.Matrix4().makeScale(0,0,0));
        batch.push(mesh);this.add(mesh);
      }
      this.batches.push(batch);
      if(cullRadius) for(const mesh of batch) mesh.count=0;
    }
  }
  setMatrixAt(i,m) {
    if(this.cullRadius) {
      this.transforms[i].copy(m);
      const slot=this.slots[i];
      if(slot<0) {this.lastCullX=Infinity;return;}
      for(const mesh of this.batches[i%MODELS.length]) {
        mesh.setMatrixAt(slot,m);mesh.instanceMatrix.needsUpdate=true;
      }
      return;
    }
    for(const mesh of this.batches[i%MODELS.length]) {
      mesh.setMatrixAt(Math.floor(i/MODELS.length),m);
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  getMatrixAt(i,m){
    if(this.cullRadius) {m.copy(this.transforms[i]);return;}
    this.batches[i%MODELS.length][0].getMatrixAt(Math.floor(i/MODELS.length),m);
  }
  setColorAt(i,c){
    if(this.cullRadius) {
      this.colors[i].copy(c);
      const slot=this.slots[i],mesh=this.batches[i%MODELS.length][0];
      if(slot>=0) {mesh.setColorAt(slot,c);mesh.instanceColor.needsUpdate=true;}
      return;
    }
    const mesh=this.batches[i%MODELS.length][0];
    mesh.setColorAt(Math.floor(i/MODELS.length),c);
    mesh.instanceColor.needsUpdate=true;
  }
  getColorAt(i,c){
    if(this.cullRadius) {c.copy(this.colors[i]);return;}
    this.batches[i%MODELS.length][0].getColorAt(Math.floor(i/MODELS.length),c);
  }
  updateVisibility(position) {
    if(!this.cullRadius || !position || Math.hypot(position.x-this.lastCullX,position.z-this.lastCullZ)<15) return;
    this.lastCullX=position.x;this.lastCullZ=position.z;
    this.slots.fill(-1);
    const counts=new Int32Array(MODELS.length),r2=this.cullRadius**2;
    for(let i=0;i<this.count;i++) {
      const m=this.transforms[i],e=m.elements;
      if(Math.hypot(e[0],e[1],e[2])<.01 || (e[12]-position.x)**2+(e[14]-position.z)**2>r2) continue;
      const model=i%MODELS.length,slot=counts[model]++;
      this.slots[i]=slot;
      for(const mesh of this.batches[model]) mesh.setMatrixAt(slot,m);
      this.batches[model][0].setColorAt(slot,this.colors[i]);
    }
    this.batches.forEach((batch,model)=>{
      for(const mesh of batch) {mesh.count=counts[model];mesh.instanceMatrix.needsUpdate=true;}
      if(batch[0].instanceColor) batch[0].instanceColor.needsUpdate=true;
    });
  }
}
