import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { createVehicleParts, createDistantVehicleParts } from './vehicle-mesh.js?v=2026-12-29-31';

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
const distantTemplates=new Map();
function makeParts(index) {
  if(!templates.has(index)) templates.set(index,createVehicleParts(MODELS[index],index));
  return templates.get(index);
}

const trimMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.48,metalness:.22});
const interiorMat=new T.MeshStandardMaterial({vertexColors:true,roughness:.86,metalness:.02});
const glassMat=new T.MeshStandardMaterial({color:0xffffff,roughness:.12,metalness:.38,side:T.DoubleSide,envMapIntensity:1.15});
const tailMat=new T.MeshStandardMaterial({color:0xb31008,emissive:0xff1306,emissiveIntensity:.035});
const coarse=globalThis.matchMedia?.('(pointer: coarse)').matches;
const paintMat=coarse
  ?new T.MeshStandardMaterial({roughness:.27,metalness:.36,envMapIntensity:.85})
  :new T.MeshPhysicalMaterial({roughness:.26,metalness:.39,clearcoat:.85,clearcoatRoughness:.22,envMapIntensity:.85});
const farPaintMat=new T.MeshStandardMaterial({roughness:.31,metalness:.3,envMapIntensity:.8});
const plateMat=new T.MeshStandardMaterial({roughness:.55,metalness:.05});
let environment;
function addReflections(){
  if(environment)return;
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=256;
  const ctx=canvas.getContext('2d'),g=ctx.createLinearGradient(0,0,0,256);
  for(const [y,color] of [[0,'#527da9'],[.32,'#a8c6df'],[.48,'#e5e3d6'],[.51,'#8a8678'],[.72,'#59564c'],[1,'#343638']])g.addColorStop(y,color);
  ctx.fillStyle=g;ctx.fillRect(0,0,512,256);
  // A low-frequency skyline gives the paint and glass a broken horizon.
  for(let i=0;i<512;i+=8) {
    const h=7+Math.abs(Math.sin(i*1.7))*18;
    ctx.fillStyle=i%3?'#74756b':'#8c897b';ctx.fillRect(i,126-h,8,h+4);
    ctx.fillStyle='#a5a396';
    for(let j=0;j<3;j++)ctx.fillRect(i+1,126-h+3+j*5,2,2);
  }
  ctx.globalAlpha=.22;ctx.fillStyle='#ffffff';
  for(let i=0;i<20;i++)ctx.fillRect((i*97)%512,28+(i*19)%54,28+(i%4)*11,2);
  ctx.globalAlpha=1;
  environment=new T.CanvasTexture(canvas);
  environment.mapping=T.EquirectangularReflectionMapping;
  environment.colorSpace=T.SRGBColorSpace;
  for(const m of [glassMat,paintMat,farPaintMat,trimMat]){m.envMap=environment;m.needsUpdate=true;}
  const glazing=document.createElement('canvas');glazing.width=512;glazing.height=256;
  const gc=glazing.getContext('2d'),sky=gc.createLinearGradient(0,0,20,256);
  for(const [p,c] of [[0,'#7896aa'],[.32,'#829dab'],[.53,'#657c87'],[.57,'#50636b'],[1,'#344449']])sky.addColorStop(p,c);
  gc.fillStyle=sky;gc.fillRect(0,0,512,256);
  let seed=8123;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  // Soft reflected cloud bands and the broken line of buildings and trees.
  gc.globalAlpha=.12;gc.fillStyle='#dce5e4';
  for(let i=0;i<32;i++) {
    gc.beginPath();gc.ellipse(rand()*512,rand()*105,12+rand()*55,1+rand()*3,-.08,0,Math.PI*2);gc.fill();
  }
  gc.globalAlpha=.27;
  for(let x=0;x<512;x+=8+rand()*12) {
    const w=8+rand()*16,h=3+rand()*21;
    gc.fillStyle=rand()<.5?'#30414a':'#44545b';gc.fillRect(x,144-h,w,h+17);
    gc.fillStyle='#a2aa9e';gc.fillRect(x+2,147-h,2,2);
  }
  gc.globalAlpha=.12;
  const glare=gc.createLinearGradient(0,0,512,200);
  glare.addColorStop(0,'#ffffff00');glare.addColorStop(.38,'#ffffff00');
  glare.addColorStop(.46,'#ffffff');glare.addColorStop(.55,'#ffffff00');glare.addColorStop(1,'#ffffff00');
  gc.fillStyle=glare;gc.fillRect(0,0,512,256);gc.globalAlpha=1;
  glassMat.map=new T.CanvasTexture(glazing);glassMat.map.colorSpace=T.SRGBColorSpace;
  const plates=document.createElement('canvas');plates.width=plates.height=512;
  const pc=plates.getContext('2d');
  const numbers=['А 742 МК','К 319 ОР','Н 628 ЕТ','М 451 СХ','Р 806 ВА','С 273 НР','Е 914 КТ'];
  for(let i=0;i<numbers.length;i++) {
    const y=i*64;
    pc.fillStyle='#e7e7dc';pc.fillRect(0,y,512,64);
    pc.strokeStyle='#313537';pc.lineWidth=3;pc.strokeRect(4,y+4,504,56);
    pc.fillStyle='#24282a';pc.font='bold 43px Arial, sans-serif';pc.textAlign='center';pc.textBaseline='middle';
    pc.fillText(numbers[i],201,y+33,375);
    pc.fillRect(398,y+5,3,54);
    pc.font='bold 24px Arial, sans-serif';pc.fillText('76',454,y+21);
    pc.font='bold 12px Arial, sans-serif';pc.fillText('RUS',427,y+47);
    for(const [j,col] of ['#eeeeea','#376ab2','#bd3833'].entries()) {
      pc.fillStyle=col;pc.fillRect(454,y+39+j*4,32,4);
    }
  }
  plateMat.map=new T.CanvasTexture(plates);plateMat.map.colorSpace=T.SRGBColorSpace;
}

export function playerCar(index) {
  return makeCar(MODELS[index],makeParts(index));
}

function makeCar(model,parts){
  addReflections();
  const root=new T.Group(),paint=paintMat.clone(),rear=tailMat.clone(),wheels=[];
  const glazing=glassMat.clone();
  glazing.transparent=true;glazing.opacity=.53;glazing.depthWrite=false;glazing.metalness=.19;
  root.name=model.name;
  paint.color.set(model.color);
  for(const [key,material] of [['paint',paint],['trim',trimMat],['interior',interiorMat],['tail',rear],['glass',glazing],['plate',plateMat]])
    root.add(new T.Mesh(parts[key],material));
  for(const pos of parts.axles) {
    const axle=new T.Group(),wheel=new T.Mesh(parts.wheel,trimMat);
    axle.position.set(...pos); axle.add(wheel); root.add(axle); wheels.push({wheel,axle});
  }
  root.traverse(m=>{if(m.isMesh)m.castShadow=m.receiveShadow=true;});
  const windows=root.children.find(m=>m.material===glazing);
  windows.castShadow=false;windows.receiveShadow=false;windows.renderOrder=2;
  const blur=document.createElement('canvas');blur.width=blur.height=64;
  const ctx=blur.getContext('2d'),grad=ctx.createRadialGradient(32,32,12,32,32,32);
  grad.addColorStop(0,'rgba(0,0,0,.82)');grad.addColorStop(1,'rgba(0,0,0,0)');
  ctx.fillStyle=grad;ctx.fillRect(0,0,64,64);
  const shade=new T.Mesh(new T.PlaneGeometry(3.2,model.length+1.6),new T.MeshBasicMaterial({map:new T.CanvasTexture(blur),transparent:true,depthWrite:false}));
  shade.rotation.x=-Math.PI/2;shade.position.y=.018;root.add(shade);
  return {root,paint,rear,wheels,model,radius:parts.radius};
}

const ownedParts=new Map();
export function ownedCar(spec,finish){
  if(!ownedParts.has(spec.id))ownedParts.set(spec.id,createVehicleParts(spec,spec.profile));
  const car=makeCar(spec,ownedParts.get(spec.id)),root=car.root;
  if(finish?.color!=null)car.paint.color.set(finish.color);
  const trim=new T.MeshStandardMaterial({color:0x202426,roughness:.43,metalness:.4});
  const chrome=new T.MeshStandardMaterial({color:0xb8bec3,roughness:.28,metalness:.65});
  const box=(w,h,d,x,y,z,mat)=>{const o=new T.Mesh(new T.BoxGeometry(w,h,d),mat);o.position.set(x,y,z);o.castShadow=true;root.add(o);};
  const lamp=(r,x,y,z,mat)=>{const o=new T.Mesh(new T.CylinderGeometry(r,r,.055,20),mat);
    o.rotation.x=Math.PI/2;o.position.set(x,y,z);root.add(o);};
  const led=new T.MeshStandardMaterial({color:0xe8f1f3,emissive:0x9ab8c9,emissiveIntensity:.23,roughness:.2});
  const red=new T.MeshStandardMaterial({color:0x9c201b,emissive:0x6d0805,emissiveIntensity:.23});
  const W=spec.width/2,L=spec.length/2;
  if(spec.id==='bmw-m5')for(const s of [-1,1]){
    box(.22,.23,.06,s*.13,spec.belt-.22,-L-.06,chrome);
    box(.16,.18,.07,s*.13,spec.belt-.22,-L-.09,trim);
  }
  if(spec.id==='audi-a7'){
    box(1.13,.22,.07,0,spec.belt-.21,-L-.06,chrome);
    box(1.06,.17,.08,0,spec.belt-.21,-L-.08,trim);
    box(1.55,.055,.05,0,spec.belt-.14,L+.02,red);
  }
  if(spec.id==='tank-300'){
    box(1.02,.29,.07,0,spec.belt-.20,-L-.05,trim);
    for(let i=-2;i<=2;i++)box(.046,.22,.035,i*.18,spec.belt-.20,-L-.10,chrome);
    for(const s of [-1,1]){lamp(.15,s*.73,spec.belt-.16,-L-.045,chrome);lamp(.11,s*.73,spec.belt-.16,-L-.08,led);}
  }
  if(spec.id==='tenet-t7'){
    box(1.10,.14,.075,0,spec.belt-.23,-L-.04,trim);
    box(1.56,.055,.06,0,spec.belt-.12,L+.02,red);
  }
  if(spec.id==='ferrari-458'){
    box(1.22,.13,.09,0,spec.belt-.24,-L-.04,trim);
    for(const s of [-1,1]){
      lamp(.125,s*.71,spec.belt-.13,L+.04,red);
      box(.045,.19,.54,s*(W+.008),spec.belt-.19,.72,trim);
      for(let j=0;j<3;j++)box(.055,.014,.43,s*(W+.025),spec.belt-.25+j*.055,.72,chrome);
      box(.35,.035,.065,s*.70,spec.belt-.10,-L-.06,led);
    }
  }
  if(finish?.kit){
    box(spec.width*1.03,.095,.25,0,.33,-L-.08,trim);
    for(const s of [-1,1])box(.095,.12,spec.length*.68,s*(W+.025),.36,0,trim);
    if(spec.profile!==1){
      for(const s of [-1,1])box(.06,.22,.07,s*W*.55,spec.belt+.04,L-.30,trim);
      box(spec.width*.94,.065,.28,0,spec.belt+.16,L-.3,trim);
    }
  }
  car.index=spec.profile;car.lamps=[];return car;
}

// Dedicated service liveries retain the dimensions and collision bodies of their base vehicles.
export function serviceCar(type){
  const index=type==='taxi'?3:2,car=playerCar(index),root=car.root;
  const colors={taxi:0xe8b82f,ambulance:0xf2f1e8,fire:0xb72d24};
  car.paint.color.set(colors[type]);
  const material=color=>new T.MeshStandardMaterial({color,roughness:.48,metalness:.12});
  const stripe=material(type==='fire'?0xf1d36d:type==='taxi'?0x282624:0xc52b30);
  const box=(w,h,d,x,y,z,mat)=>{const m=new T.Mesh(new T.BoxGeometry(w,h,d),mat);
    m.position.set(x,y,z);m.castShadow=true;root.add(m);return m;};
  const model=MODELS[index],W=model.width/2,L=model.length/2;
  for(const s of [-1,1]){
    if(type==='taxi'){
      for(let j=0;j<12;j++)box(.025,.075,.075,s*(W+.009),model.belt-.18,(j-5.5)*.11,stripe);
    }else{
      box(.025,.16,model.length-.36,s*(W+.012),model.belt-.20,0,stripe);
      if(type==='ambulance'){
        box(.03,.38,.12,s*(W+.022),1.55,.65,stripe);
        box(.03,.12,.38,s*(W+.023),1.55,.65,stripe);
      }else for(const z of [.2,.75,1.3])box(.035,.38,.43,s*(W+.025),1.48,z,material(0x9d3028));
    }
  }
  const lamps=[];
  if(type==='taxi')box(.55,.20,.25,0,model.top+.10,0,stripe);
  else{
    box(1.05,.08,.28,0,model.top+.035,-.55,material(0x343b3c));
    for(const s of [-1,1]){
      const m=new T.MeshStandardMaterial({color:0x287ce8,emissive:0x1767dd,emissiveIntensity:.3});
      box(.32,.15,.25,s*.32,model.top+.13,-.55,m);lamps.push(m);
    }
    if(type==='fire'){
      const rail=material(0xc3c5bf);
      for(const s of [-1,1])box(.06,.08,2.1,s*.31,model.top+.13,.72,rail);
      for(let j=0;j<8;j++)box(.65,.055,.05,0,model.top+.13,-.27+j*.27,rail);
    }
  }
  car.model={...model,name:{taxi:'Такси',ambulance:'Скорая помощь',fire:'Пожарная машина'}[type]};
  car.index=index;car.lamps=lamps;root.name=car.model.name;return car;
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
      this.lod=new Uint8Array(count);
      this.detailRadius=globalThis.matchMedia?.('(pointer: coarse)').matches?38:58;
      this.lastCullX=this.lastCullZ=Infinity;
    }
    this.batches=[];
    this.farBatches=[];
    for(let i=0;i<Math.min(MODELS.length,count);i++) {
      const parts=makeParts(i),n=Math.ceil((count-i)/MODELS.length);
      const batch=[];
      for(const [key,mat] of [['paint',paintMat],['parked',trimMat],['glass',glassMat],['tail',tailMat],['plate',plateMat]]) {
        const mesh=new T.InstancedMesh(parts[key],mat,n);
        mesh.castShadow=mesh.receiveShadow=true;
        mesh.frustumCulled=false;
        mesh.name=MODELS[i].name+' '+key;
        for(let j=0;j<n;j++)mesh.setMatrixAt(j,new T.Matrix4().makeScale(0,0,0));
        batch.push(mesh);this.add(mesh);
      }
      this.batches.push(batch);
      if(cullRadius) {
        for(const mesh of batch)mesh.count=0;
        if(!distantTemplates.has(i))distantTemplates.set(i,createDistantVehicleParts(MODELS[i],i));
        const far=distantTemplates.get(i),farBatch=[];
        for(const [key,mat] of [['paint',farPaintMat],['parked',trimMat],['glass',glassMat],['tail',tailMat]]) {
          const mesh=new T.InstancedMesh(far[key],mat,n);
          mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;mesh.count=0;
          mesh.name=MODELS[i].name+' distant '+key;
          farBatch.push(mesh);this.add(mesh);
        }
        this.farBatches.push(farBatch);
      }
    }
  }
  setMatrixAt(i,m) {
    if(this.cullRadius) {
      this.transforms[i].copy(m);
      const slot=this.slots[i];
      if(slot<0) {this.lastCullX=Infinity;return;}
      for(const mesh of (this.lod[i]?this.farBatches:this.batches)[i%MODELS.length]) {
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
      const slot=this.slots[i],mesh=(this.lod[i]?this.farBatches:this.batches)[i%MODELS.length][0];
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
    const counts=new Int32Array(MODELS.length),farCounts=new Int32Array(MODELS.length),r2=this.cullRadius**2;
    for(let i=0;i<this.count;i++) {
      const m=this.transforms[i],e=m.elements;
      if(Math.hypot(e[0],e[1],e[2])<.01 || (e[12]-position.x)**2+(e[14]-position.z)**2>r2) continue;
      const model=i%MODELS.length;
      const far=(e[12]-position.x)**2+(e[14]-position.z)**2>this.detailRadius**2;
      const slot=far?farCounts[model]++:counts[model]++,batch=(far?this.farBatches:this.batches)[model];
      this.slots[i]=slot;
      this.lod[i]=far?1:0;
      for(const mesh of batch)mesh.setMatrixAt(slot,m);
      batch[0].setColorAt(slot,this.colors[i]);
    }
    this.batches.forEach((batch,model)=>{
      for(const mesh of batch) {mesh.count=counts[model];mesh.instanceMatrix.needsUpdate=true;}
      if(batch[0].instanceColor) batch[0].instanceColor.needsUpdate=true;
    });
    this.farBatches.forEach((batch,model)=>{
      for(const mesh of batch){mesh.count=farCounts[model];mesh.instanceMatrix.needsUpdate=true;}
      if(batch[0].instanceColor)batch[0].instanceColor.needsUpdate=true;
    });
  }
}
