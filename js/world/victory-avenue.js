import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { makeStreetChain, mergeGeometries } from './street-arc.js?v=2026-12-28-26';
import { makePlazaTexture } from './moto-textures.js?v=2026-12-28-26';
import { isVictoryAvenue, roadWidth, sampleLane, victorySignalColor } from './avenue-layout.js?v=2026-12-28-26';
import { spatialInstances, spatialMesh } from '../graphics/spatial-batches.js?v=2026-12-28-26';

const Y=new T.Vector3(0,1,0),Z=new T.Vector3(0,0,1);
const v=(x,y,z)=>new T.Vector3(x,y,z);
const vec=(p,y)=>v(p[0],y,p[1]);
const add=(p,d,s)=>[p[0]+d[0]*s,p[1]+d[1]*s];
const right=d=>[-d[1],d[0]];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

function instances(group,geometry,material,matrices,name,shadows=true) {
  if(!matrices.length)return;
  const mesh=new T.InstancedMesh(geometry,material,matrices.length);
  matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
  mesh.name=name;mesh.castShadow=shadows;mesh.receiveShadow=true;
  group.add(spatialInstances(mesh));
}
function transform(pos,yaw=0) {
  return new T.Matrix4().compose(pos,new T.Quaternion().setFromAxisAngle(Y,yaw),v(1,1,1));
}
function beam(a,b,w,h) {
  const d=b.clone().sub(a),len=d.length();
  return new T.Matrix4().compose(a.clone().add(b).multiplyScalar(.5),
    new T.Quaternion().setFromUnitVectors(Z,d.normalize()),v(w,h,len+.012));
}
function closest(samples,p) {
  let best=null,dd=Infinity;
  for(const s of samples) {
    const dx=s.end[0]-s.start[0],dz=s.end[1]-s.start[1];
    const t=Math.max(0,Math.min(1,((p[0]-s.start[0])*dx+(p[1]-s.start[1])*dz)/(dx*dx+dz*dz)));
    const q=[s.start[0]+dx*t,s.start[1]+dz*t],d=dist(q,p);
    if(d<dd){dd=d;best={point:q,dir:s.dir,distance:d};}
  }
  return best;
}

export function buildVictoryAvenue(layout,terrain,isBlocked=()=>false,
  {buildings=[],pads=[],shops=[],roads=[],infrastructure=null,colliders=[]}={}) {
  const group=new T.Group();group.name='Проспект 50-летия Победы';
  const steel=new T.MeshStandardMaterial({color:0x929999,roughness:.69,metalness:.34});
  const metal=new T.MeshStandardMaterial({color:0x535b5d,roughness:.62,metalness:.5});
  const box=new T.BoxGeometry(1,1,1),posts=[],rails=[],bars=[],caps=[];
  const height=p=>terrain.meshHeightAt(...p);
  const samples=new Map(layout.avenues.map(r=>[r,sampleLane(r,2)]));
  const nearCross=(p)=>layout.junctions.some(j=>dist(p,[j.x,j.z])<Math.max(9,roadWidth(j.crossRoad)/2+5));
  // The mapped railing follows the median between Motorostroiteley and
  // Tereshkovoy. Do not extend it along unverified sections of the avenue.
  const postAt=(p,y)=>{
    posts.push(new T.Matrix4().compose(vec(p,y+.5),new T.Quaternion(),v(.065,1,.065)));
    caps.push(new T.Matrix4().compose(vec(p,y+1.02),new T.Quaternion(),v(.095,.05,.095)));
  };
  for(const fence of infrastructure?.fences || [])for(let j=1;j<fence.p.length;j++) {
    const start=fence.p[j-1],end=fence.p[j],length=dist(start,end),n=Math.ceil(length/2);
    for(let k=0;k<n;k++) {
      const point=t=>[start[0]+(end[0]-start[0])*t,start[1]+(end[1]-start[1])*t];
      const a=point(k/n),b=point((k+1)/n),mid=point((k+.5)/n);
      if(nearCross(mid) || terrain.waterAt?.(...mid) || isBlocked(...mid,.25) ||
        [a,b].some(p=>terrain.roadIndex?.hit(...p,{drivable:true,margin:.35})))continue;
      const ya=height(a)+.045,yb=height(b)+.045;
      for(const h of [.18,.94])rails.push(beam(vec(a,ya+h),vec(b,yb+h),.045,.05));
      postAt(a,ya);
      if(k===n-1)postAt(b,yb);
      bars.push(beam(vec(a,ya+.22),vec(b,yb+.90),.032,.035));
      bars.push(beam(vec(a,ya+.90),vec(b,yb+.22),.032,.035));
      const d=[(b[0]-a[0])/dist(a,b),(b[1]-a[1])/dist(a,b)],r=right(d);
      const polygon=[add(a,r,-.075),add(b,r,-.075),add(b,r,.075),add(a,r,.075)];
      const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
      colliders.push({polygon,bounds:{minX:Math.min(...xs),maxX:Math.max(...xs),
        minZ:Math.min(...zs),maxZ:Math.max(...zs)},padY:Math.min(ya,yb),
        topY:Math.max(ya,yb)+1.04,floors:1});
    }
  }
  instances(group,box,steel,posts,'Стойки ограды');
  instances(group,box,steel,rails,'Поручни ограды');
  instances(group,box,steel,bars,'Диагонали ограды',false);
  instances(group,box,steel,caps,'Оголовки стоек');
  group.userData.fencePanels=rails.length/2;

  // Street luminaires stand along the outer kerbs only.
  const lampMatrices=[];
  for(const road of layout.avenues) {
    let next=13;
    for(const s of samples.get(road)) {
      if(s.distance<next)continue;
      next+=32;
      const m=layout.medianAt(s.point,s.dir,road);
      if(!m || nearCross(s.point))continue;
      const out=[-m.normal[0],-m.normal[1]],p=add(s.point,out,roadWidth(road)/2+.85);
      if(terrain.roadIndex?.hit(...p,{drivable:true,margin:.45}) || isBlocked(...p,.4) || terrain.waterAt?.(...p))continue;
      lampMatrices.push(transform(vec(p,height(p)),Math.atan2(-out[0],-out[1])));
    }
  }
  const lampParts=[
    new T.CylinderGeometry(.065,.13,7,9).translate(0,3.5,0),
    new T.CylinderGeometry(.19,.22,.38,10).translate(0,.19,0),
    new T.BoxGeometry(.09,.09,1.35).translate(0,6.83,.62),
    new T.BoxGeometry(.31,.17,.72).translate(0,6.8,1.35)
  ];
  instances(group,mergeGeometries(lampParts),metal,lampMatrices,'Уличные светильники');
  const diffuser=new T.BoxGeometry(.24,.025,.59).translate(0,6.705,1.35);
  instances(group,diffuser,new T.MeshStandardMaterial({color:0xd9d8c8,roughness:.36}),
    lampMatrices,'Рассеиватели',false);

  const signals=new T.Group();signals.name='Светофоры проспекта';group.add(signals);
  const pole=mergeGeometries([
    new T.CylinderGeometry(.065,.085,3.72,10).translate(0,1.86,-.11),
    new T.CylinderGeometry(.14,.17,.24,10).translate(0,.12,-.11)
  ]);
  const mast=mergeGeometries([
    new T.CylinderGeometry(.075,.13,5.48,10).translate(0,2.74,-.11),
    new T.CylinderGeometry(.20,.24,.42,10).translate(0,.21,-.11),
    new T.BoxGeometry(3.35,.105,.105).translate(-1.61,5.36,-.11),
    new T.BoxGeometry(.08,.38,.08).translate(-3.23,5.18,-.11)
  ]);
  const caseGeo=mergeGeometries([
    new T.BoxGeometry(.52,1.28,.07).translate(0,3.23,.015),
    new T.BoxGeometry(.39,1.13,.23).translate(0,3.23,.10)
  ]);
  const shades=[];
  for(const y of [3.59,3.23,2.87]) {
    shades.push(new T.BoxGeometry(.33,.045,.30).translate(0,y+.15,.23));
    for(const x of [-.16,.16])shades.push(new T.BoxGeometry(.035,.17,.22).translate(x,y+.075,.20));
  }
  const visor=mergeGeometries(shades);
  const lensGeo=new T.CylinderGeometry(.124,.124,.035,20).rotateX(Math.PI/2);
  const batches=new Map(),all=[],crossSigns=[],stopPositions=[],stopIndices=[],stopColors=[],approaches=[];
  function roadPaint(p,d,width,length,color=0xdcd9ca) {
    const r=right(d),h=length/2,corners=[add(add(p,r,-width/2),d,-h),add(add(p,r,width/2),d,-h),
      add(add(p,r,width/2),d,h),add(add(p,r,-width/2),d,h)];
    const levels=corners.map(q=>terrain.roadSurfaceAt?.(...q));
    if(levels.some(y=>!Number.isFinite(y)))return;
    const i=stopPositions.length/3;
    const col=new T.Color(color);
    corners.forEach((q,k)=>{
      stopPositions.push(q[0],levels[k]+.017,q[1]);stopColors.push(col.r,col.g,col.b);
    });
    stopIndices.push(i,i+2,i+1,i,i+3,i+2);
  }
  function zebra(p,d,width) {
    const r=right(d),n=Math.floor((width-.5)/.83);
    for(let i=0;i<n;i++)roadPaint(add(p,r,(i-(n-1)/2)*.83),d,.42,2.5,i%2?0xd9bf78:0xdcd9ca);
    for(const extra of [.85,1.65,2.5]) {
      const q=add(p,r,width/2+extra);
      if(terrain.roadIndex?.hit(...q,{drivable:true,margin:.4}) || isBlocked(...q,.4) || terrain.waterAt?.(...q))continue;
      crossSigns.push(transform(vec(q,height(q)),Math.atan2(-d[0],-d[1])));
      break;
    }
  }
  function addSignal(p,d,width,axis,offset,oneWay,match) {
    if(!terrain.roadIndex?.hit(...p,{drivable:true,matches:match}))return;
    zebra(add(p,d,2.7),d,oneWay?width:width/2);
    const r=right(d),side=width/(oneWay?2:4);
    const base=add(p,r,side+.85);
    let pos=null;
    for(const shift of [0,.8,1.6,2.5]) {
      const q=add(base,r,shift);
      if(!terrain.roadIndex?.hit(...q,{drivable:true,margin:.36}) && !isBlocked(...q,.45) && !terrain.waterAt?.(...q)) {pos=q;break;}
    }
    if(!pos)return;
    const yaw=Math.atan2(-d[0],-d[1]),matrix=transform(vec(pos,height(pos)),yaw);
    const key=offset+':'+axis;
    if(!batches.has(key))batches.set(key,{axis,offset,matrices:[]});
    batches.get(key).matrices.push(matrix);
    all.push(pos);
    const stop=add(p,r,oneWay?0:width/4);
    roadPaint(add(stop,d,1.2),d,oneWay?width-.55:width/2-.45,.28);
    approaches.push({p:add(stop,d,1.2),dir:d,width:oneWay?width:width/2,axis,offset});
  }
  layout.junctions.forEach((j,index)=>{
    const signalized=infrastructure?.signals
      ? infrastructure.signals.some(s=>dist(s.p,[j.x,j.z])<18)
      : /моторостроител|комсомольск/i.test(j.name);
    const marked=signalized||/розы люксембург/i.test(j.name);
    if(!marked)return;
    const center=[j.x,j.z],offset=(index%3)*7;
    const directions=[];
    for(const road of layout.avenues) {
      const c=closest(samples.get(road),center);
      if(!c||c.distance>20||directions.some(d=>d[0]*c.dir[0]+d[1]*c.dir[1]>.8))continue;
      directions.push(c.dir);
      const p=add(c.point,c.dir,-(roadWidth(j.crossRoad)/2+3.2));
      if(signalized)addSignal(p,c.dir,roadWidth(road),0,offset,true,isVictoryAvenue);
      else if(terrain.roadIndex?.hit(...p,{drivable:true,matches:isVictoryAvenue}))
        zebra(add(p,c.dir,2.7),c.dir,roadWidth(road));
    }
    const crossSamples=sampleLane(j.crossRoad,2),c=closest(crossSamples,center);
    if(c)for(const sign of [-1,1]) {
      const d=[j.crossDir[0]*sign,j.crossDir[1]*sign],p=add(c.point,d,-11.5);
      const match=r=>r===j.crossRoad || Boolean(j.name && r.l===j.name);
      if(signalized)addSignal(p,d,roadWidth(j.crossRoad),1,offset,false,match);
    }
  });
  const dark=new T.MeshStandardMaterial({color:0x24292a,roughness:.72,metalness:.2});
  const colors=[0xff3425,0xffbb27,0x24d36b],off=[0x3c201b,0x40331a,0x183522];
  const states=[];
  for(const {axis,offset,matrices} of batches.values()) {
    instances(signals,axis===0?mast:pole,metal,matrices,'Опоры светофоров');
    instances(signals,caseGeo,dark,matrices,'Корпуса светофоров');
    instances(signals,visor,dark,matrices,'Козырьки светофоров');
    const heads=axis===0?matrices.map(m=>m.clone().multiply(new T.Matrix4().makeTranslation(-3.23,1.85,0))):[];
    instances(signals,caseGeo,dark,heads,'Навесные корпуса');
    instances(signals,visor,dark,heads,'Навесные козырьки');
    for(let i=0;i<3;i++) {
      const material=new T.MeshStandardMaterial({color:off[i],roughness:.35,emissive:colors[i]});
      const transforms=[...matrices,...heads].map(m=>m.clone().multiply(new T.Matrix4().makeTranslation(0,3.59-i*.36,.235)));
      instances(signals,lensGeo,material,transforms,'Сигналы',false);
      states.push({axis,offset,index:i,material});
    }
  }
  if(stopPositions.length) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(stopPositions,3));
    g.setAttribute('color',new T.Float32BufferAttribute(stopColors,3));
    g.setIndex(stopIndices);g.computeVertexNormals();
    const mesh=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.95,side:T.DoubleSide}));
    mesh.name='Стоп-линии';mesh.receiveShadow=true;signals.add(spatialMesh(mesh));
  }
  if(crossSigns.length) {
    const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
    const c=canvas.getContext('2d');
    c.fillStyle='#d5df29';c.fillRect(0,0,128,128);
    c.fillStyle='#24569a';c.fillRect(10,10,108,108);
    c.fillStyle='#f0eee3';c.beginPath();c.moveTo(64,20);c.lineTo(112,108);c.lineTo(16,108);c.closePath();c.fill();
    c.strokeStyle='#20272a';c.fillStyle='#20272a';c.lineWidth=5;c.lineCap='round';
    for(let i=0;i<5;i++){c.beginPath();c.moveTo(31+i*14,98);c.lineTo(39+i*14,98);c.stroke();}
    c.beginPath();c.arc(66,46,6,0,Math.PI*2);c.fill();
    for(const line of [[[65,54],[59,72],[73,82],[78,94]],[[59,72],[49,85],[43,94]],
      [[63,57],[74,68],[85,70]],[[61,57],[51,64],[46,75]]]) {
      c.beginPath();line.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke();
    }
    const texture=new T.CanvasTexture(canvas);texture.colorSpace=T.SRGBColorSpace;
    const support=mergeGeometries([
      new T.CylinderGeometry(.035,.045,2.85,8).translate(0,1.425,-.035),
      new T.BoxGeometry(.74,.74,.055).translate(0,2.55,0)
    ]);
    instances(signals,support,metal,crossSigns,'Знаки переходов');
    instances(signals,new T.PlaneGeometry(.72,.72).translate(0,2.55,.03),
      new T.MeshStandardMaterial({map:texture,roughness:.65}),crossSigns,'Лица знаков',false);
  }
  // The Dodo storefront is visible on the orange corner building in panorama 613.
  const building=buildings.find(b=>/50[ -]*летия победы/i.test(b.st||'') && String(b.hn).toLowerCase()==='9а');
  const shop=shops.find(s=>s.name==='Додо Пицца');
  const pad=pads.find(p=>p.building===building);
  if(building && shop && pad) {
    let area=0,best=null;
    for(let i=0;i<building.p.length;i++) {
      const a=building.p[i],b=building.p[(i+1)%building.p.length];
      area+=a[0]*b[1]-b[0]*a[1];
    }
    for(let i=0;i<building.p.length;i++) {
      const a=building.p[i],b=building.p[(i+1)%building.p.length],dx=b[0]-a[0],dz=b[1]-a[1];
      const len=Math.hypot(dx,dz);if(len<7)continue;
      const t=Math.max(3/len,Math.min(1-3/len,((shop.x-a[0])*dx+(shop.z-a[1])*dz)/(len*len)));
      const p=[a[0]+t*dx,a[1]+t*dz],d=dist(p,[shop.x,shop.z]);
      if(!best||d<best.distance)best={p,dx:dx/len,dz:dz/len,distance:d,a,b,len};
    }
    if(best && best.distance<20) {
      const sign=area>0?-1:1,nx=-best.dz*sign,nz=best.dx*sign;
      const q=add(best.p,[nx,nz],.30),yaw=Math.atan2(nx,nz);
      const canvas=document.createElement('canvas');canvas.width=512;canvas.height=64;
      const c=canvas.getContext('2d');c.fillStyle='#be4c21';c.fillRect(0,0,512,64);
      c.fillStyle='#f9e9d4';c.font='bold 43px Arial, sans-serif';c.textBaseline='middle';c.textAlign='center';
      c.fillText('ДОДО ПИЦЦА',256,34,470);
      const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;
      const signGroup=new T.Group();signGroup.position.copy(vec(q,pad.padY+2.67));signGroup.rotation.y=yaw;
      const backing=new T.Mesh(new T.BoxGeometry(4.85,.64,.12),new T.MeshStandardMaterial({color:0xb34b24,roughness:.7}));
      const face=new T.Mesh(new T.PlaneGeometry(4.72,.59),new T.MeshStandardMaterial({map:tex,roughness:.65}));
      face.position.z=.066;signGroup.add(backing,face);group.add(signGroup);
      const positions=[],uv=[],indices=[];
      function pave(a,b,c,d) {
        const mid=[(a[0]+b[0]+c[0]+d[0])/4,(a[1]+b[1]+c[1]+d[1])/4];
        if(terrain.roadIndex?.hit(...mid,{drivable:true,margin:.4}) || isBlocked(...mid,.2))return;
        const corners=[a,b,c,d],n=positions.length/3;
        for(const [x,z] of corners)positions.push(x,height([x,z])+.145,z);
        const w=dist(a,b)/2.8,h=dist(a,d)/2.8;
        uv.push(0,0,w,0,w,h,0,h);indices.push(n,n+1,n+2,n,n+2,n+3);
        terrain.walkIndex?.add(corners,.145);
      }
      const n=[nx,nz],start=add(best.a,[best.dx,best.dz],.15);
      for(let s=0;s<best.len-.3;s+=2) {
        const a=add(start,[best.dx,best.dz],s),b=add(start,[best.dx,best.dz],Math.min(s+2,best.len-.3));
        pave(add(a,n,.35),add(b,n,.35),add(b,n,3.3),add(a,n,3.3));
      }
      // The frontage is linked to the nearby pedestrian boulevard.
      const motor=makeStreetChain(roads,/моторостроител/i);
      if(motor) {
        const a=add(best.p,n,3.3),p=motor.at(motor.project(...a).s);
        const len=dist(a,p),dir=[(p[0]-a[0])/len,(p[1]-a[1])/len],side=right(dir);
        for(let s=0;s<len-14;s+=2) {
          const x=add(a,dir,s),y=add(a,dir,Math.min(s+2,len-14));
          pave(add(x,side,-1.05),add(x,side,1.05),add(y,side,1.05),add(y,side,-1.05));
        }
      }
      if(positions.length) {
        const g=new T.BufferGeometry();
        g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
        g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeVertexNormals();
        const map=makePlazaTexture();map.wrapS=map.wrapT=T.RepeatWrapping;
        const paving=new T.Mesh(g,new T.MeshStandardMaterial({map,roughness:.95,side:T.DoubleSide,
          polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
        paving.receiveShadow=true;group.add(paving);
      }
    }
  }
  let last='';
  group.updateSignals=time=>{
    const phaseKey=[0,7,14].map(offset=>Math.floor((time+offset)%46)).join(',');
    if(phaseKey===last)return;
    last=phaseKey;
    for(const s of states) {
      const active=victorySignalColor(time,s.offset,s.axis);
      const on=s.index===active;
      s.material.color.setHex(on?colors[s.index]:off[s.index]);
      s.material.emissiveIntensity=on?.75:0;
    }
  };
  group.userData.signalCount=all.length;
  group.stopDistance=(x,z,dx,dz,time)=>{
    let nearest=Infinity;
    for(const a of approaches) {
      if(dx*a.dir[0]+dz*a.dir[1]<.75)continue;
      const vx=a.p[0]-x,vz=a.p[1]-z,along=vx*dx+vz*dz,side=Math.abs(vx*dz-vz*dx);
      if(along< -1.5||along>35||side>a.width/2+.5)continue;
      const color=victorySignalColor(time,a.offset,a.axis);
      if(color===2 || (color===1 && along<7))continue;
      nearest=Math.min(nearest,Math.max(0,along-2.5));
    }
    return nearest;
  };
  group.updateSignals(0);
  return group;
}
