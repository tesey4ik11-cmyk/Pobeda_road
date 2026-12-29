import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mulberry32 } from '../core/utils.js?v=2026-12-29-31';
import { Fleet, MODELS } from './vehicles.js?v=2026-12-29-31';
import { makeBody, heading, right, angleDelta, followingSpeed } from './vehicle-physics.js?v=2026-12-29-31';

// Round the lane centreline, keeping its length in metres for continuous motion.
function makeLane(raw,width,reverse=false) {
  const src=reverse?[...raw].reverse():raw;
  const pts=src.filter((p,i)=>!i||Math.hypot(p[0]-src[i-1][0],p[1]-src[i-1][1])>.1);
  if(pts.length<2) return null;
  const dirs=pts.slice(1).map((p,i)=>{
    const x=p[0]-pts[i][0],z=p[1]-pts[i][1],l=Math.hypot(x,z);
    return {x:x/l,z:z/l};
  });
  const offset=Math.min(width/2-1.25,Math.max(1.2,width*.2));
  const shifted=pts.map(([x,z],i)=>{
    const a=dirs[Math.max(0,i-1)],b=dirs[Math.min(dirs.length-1,i)];
    let nx=-a.z-b.z,nz=a.x+b.x,l=Math.hypot(nx,nz);
    if(l<.2) {nx=-b.z;nz=b.x;l=1;}
    nx/=l;nz/=l;
    const m=Math.min(offset*1.6,offset/Math.max(.63,nx*(-b.z)+nz*b.x));
    return [x+nx*m,z+nz*m];
  });
  const smooth=[shifted[0]];
  for(let i=1;i<shifted.length-1;i++) {
    const a=shifted[i-1],b=shifted[i],c=shifted[i+1];
    const l1=Math.hypot(b[0]-a[0],b[1]-a[1]),l2=Math.hypot(c[0]-b[0],c[1]-b[1]);
    if(l1<.1||l2<.1) continue;
    const d=Math.min(8,l1*.32,l2*.32);
    const p=[b[0]+(a[0]-b[0])*d/l1,b[1]+(a[1]-b[1])*d/l1];
    const q=[b[0]+(c[0]-b[0])*d/l2,b[1]+(c[1]-b[1])*d/l2];
    smooth.push(p);
    for(let j=1;j<=4;j++) {
      const t=j/4,u=1-t;
      smooth.push([u*u*p[0]+2*u*t*b[0]+t*t*q[0],u*u*p[1]+2*u*t*b[1]+t*t*q[1]]);
    }
  }
  smooth.push(shifted[shifted.length-1]);
  const points=[smooth[0]],lengths=[0];
  for(const p of smooth.slice(1)) {
    const a=points[points.length-1],d=Math.hypot(p[0]-a[0],p[1]-a[1]);
    if(d>.01) {points.push(p);lengths.push(lengths[lengths.length-1]+d);}
  }
  const length=lengths[lengths.length-1];
  return length>8?{points,lengths,length,start:src[0],end:src[src.length-1]}:null;
}

function pose(lane,d) {
  const {points,lengths,length}=lane;
  d=Math.max(0,Math.min(length,d));
  let lo=0,hi=lengths.length-1;
  while(hi-lo>1) {const mid=(lo+hi)>>1;if(lengths[mid]<=d) lo=mid;else hi=mid;}
  const a=points[lo],b=points[hi],l=lengths[hi]-lengths[lo],t=(d-lengths[lo])/l;
  const dx=b[0]-a[0],dz=b[1]-a[1];
  return {x:a[0]+dx*t,z:a[1]+dz*t,yaw:Math.atan2(-dx,-dz)};
}

function junction(from,to) {
  const cut=Math.min(6,from.length*.2,to.length*.2);
  const a=pose(from,from.length-cut),b=pose(to,cut),fa=heading(a.yaw),fb=heading(b.yaw);
  const control=Math.min(cut*1.3,Math.hypot(b.x-a.x,b.z-a.z)*.65);
  const points=[[a.x,a.z]],lengths=[0];
  for(let i=1;i<=12;i++) {
    const t=i/12,u=1-t;
    const p=[u**3*a.x+3*u*u*t*(a.x+fa.x*control)+3*u*t*t*(b.x-fb.x*control)+t**3*b.x,
      u**3*a.z+3*u*u*t*(a.z+fa.z*control)+3*u*t*t*(b.z-fb.z*control)+t**3*b.z];
    const q=points[points.length-1];points.push(p);
    lengths.push(lengths[lengths.length-1]+Math.hypot(p[0]-q[0],p[1]-q[1]));
  }
  return {cut,points,lengths,length:lengths[lengths.length-1],next:to,nextD:cut,bridge:true};
}

export function createTraffic(roads,terrain,count=7,surfaceAt=null,clear=null,signalStop=null) {
  const lanes=[];
  for(const road of roads||[]) {
    const width=Math.max(4,Number(road.w)||6.5);
    if(!road.spawnHint&&!['primary','secondary','tertiary','residential'].includes(String(road.k).toLowerCase())) continue;
    if(width<5.5||!Array.isArray(road.p)) continue;
    const raw=road.p.filter(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
    if(raw.length<2) continue;
    for(const reverse of (road.oneway?[false]:[false,true])) {
      const lane=makeLane(raw,width,reverse);
      if(lane){lane.street=road.l;lanes.push(lane);}
    }
  }
  // Match road ends at shared junctions. Reversing into the same lane is excluded.
  const starts=new Map(),cell=(x,z)=>Math.floor(x/3)+','+Math.floor(z/3);
  for(const lane of lanes) {
    const key=cell(...lane.start);if(!starts.has(key)) starts.set(key,[]);starts.get(key).push(lane);
  }
  for(const lane of lanes) {
    const [x,z]=lane.end,candidates=[],a=pose(lane,lane.length);
    for(let dx=-1;dx<=1;dx++) for(let dz=-1;dz<=1;dz++) {
      for(const next of starts.get(cell(x+dx*3,z+dz*3))||[]) {
        if(next===lane||Math.hypot(next.start[0]-x,next.start[1]-z)>2.1) continue;
        const b=pose(next,0),turn=Math.abs(angleDelta(b.yaw,a.yaw));
        if(turn<2.35) candidates.push({next,turn});
      }
    }
    lane.links=candidates.sort((a,b)=>a.turn-b.turn).map(c=>c.next);
  }
  // Sample local road sections so traffic can populate every district of the
  // full city, including roads far from the original start area.
  const spawnCells=new Map(),cellSize=160;
  for(const lane of lanes) for(let d=0;d<lane.length;d+=70) {
    const end=Math.min(lane.length,d+70),p=pose(lane,(d+end)/2);
    const key=Math.floor(p.x/cellSize)+','+Math.floor(p.z/cellSize);
    if(!spawnCells.has(key)) spawnCells.set(key,[]);
    spawnCells.get(key).push({lane,start:d,end});
  }
  const group=new T.Group();group.name='traffic';
  const mesh=new Fleet(count);group.add(mesh);
  const colors=[0x8a2f2f,0x2f4a6a,0xcfcfcf,0x2f3a33,0x6a6a6a,0xb8a468,0x4a2f4f];
  const random=mulberry32(5150),matrix=new T.Matrix4(),q=new T.Quaternion(),pos=new T.Vector3(),scale=new T.Vector3(1,1,1),up=new T.Vector3(0,1,0);
  const cars=Array.from({length:count},(_,i)=>{
    mesh.setColorAt(i,new T.Color(colors[i%colors.length]));
    return {body:null,taken:false,lane:null,plan:null,d:0,speed:0,desired:7+random()*6,retry:0};
  });
  const height=(x,z)=>typeof surfaceAt==='function'?surfaceAt(x,z):terrain.sampleHeight(x,z);
  const hide=i=>mesh.setMatrixAt(i,matrix.makeScale(0,0,0));
  const render=(i,b)=>{
    pos.set(b.x,b.y,b.z);q.setFromAxisAngle(up,b.yaw);matrix.compose(pos,q,scale);mesh.setMatrixAt(i,matrix);
  };
  // During an indoor visit, keep some of the existing fleet on the street below.
  // Never replace a vehicle taken by the player or bypass placement/traffic physics.
  let focus=[];
  function focusStreet(name,eye){
    focus=[];
    if(!name)return;
    for(const lane of lanes){
      if(lane.street!==name)continue;
      let best=Infinity,at=0;
      for(let j=1;j<lane.points.length;j++){
        const [x,z]=lane.points[j-1],[u,v]=lane.points[j];
        const dx=u-x,dz=v-z;
        const t=Math.max(0,Math.min(1,((eye.x-x)*dx+(eye.z-z)*dz)/(dx*dx+dz*dz)));
        const distance=Math.hypot(x+t*dx-eye.x,z+t*dz-eye.z);
        if(distance<best){best=distance;at=lane.lengths[j-1]+t*Math.hypot(dx,dz);}
      }
      if(best<53 && at>12)focus.push({lane,at});
    }
    if(focus.length)cars.slice(0,3).forEach((s,i)=>{
      if(s.taken)return;
      s.body=null;s.retry=0;s.initialView=true;hide(i);
    });
  }
  function spawn(s,i,player,yaw,physics) {
    if(!lanes.length) return false;
    const fx=-Math.sin(yaw),fz=-Math.cos(yaw);
    const local=[];
    for(let x=Math.floor((player.x-240)/cellSize);x<=Math.floor((player.x+240)/cellSize);x++)
      for(let z=Math.floor((player.z-240)/cellSize);z<=Math.floor((player.z+240)/cellSize);z++)
        local.push(...(spawnCells.get(x+','+z)||[]));
    if(!local.length) return false;
    for(let k=0;k<75;k++) {
      const preferred=i<3 && focus.length && k<32 ? focus[i%focus.length] : null;
      const section=preferred || local[Math.floor(random()*local.length)],lane=section.lane;
      const lead=s.initialView?[9,23,56][i]:83;
      const d=preferred ? Math.max(2,preferred.at-lead-random()*(3+k)) :
        section.start+random()*(section.end-section.start);
      const p=pose(lane,d),dx=p.x-player.x,dz=p.z-player.z,dist=Math.hypot(dx,dz);
      if(preferred ? (dist>185||(!s.initialView&&dist<55)) :
          (dist<50||dist>190||(dx*fx+dz*fz)/dist<.05)) continue;
      if(lane.length-d<12 || (clear&&!clear(p.x,p.z,p.yaw))) continue;
      const b=makeBody(p.x,p.z,p.yaw,MODELS[i%MODELS.length],'traffic',height(p.x,p.z)+.028);
      if(physics&&!physics.canPlace(b,2.2)) continue;
      s.initialView=false;s.lane=lane;s.d=d;s.body=b;s.body.index=i;s.speed=0;s.taken=false;s.plan=null;
      render(i,b);return true;
    }
    return false;
  }
  function advance(s,h,physics) {
    const b=s.body,oldNom=pose(s.lane,s.d),f=heading(b.yaw);
    const others=physics?physics.trafficBodies(b):cars.map(c=>c.body).filter(o=>o&&o!==b);
    const v=Math.max(0,b.vx*f.x+b.vz*f.z);
    if(!s.lane.bridge&&!s.plan&&s.lane.links?.length&&s.lane.length-s.d<30) {
      const links=s.lane.links,choice=random()<.72?links[0]:links[Math.floor(random()*links.length)];
      s.plan=junction(s.lane,choice);
    }
    const oldRoute={lane:s.lane,d:s.d,plan:s.plan};
    const endSpeed=s.plan||s.lane.bridge?Infinity:Math.sqrt(2*5.2*Math.max(0,s.lane.length-s.d-1));
    const curveSpeed=s.lane.bridge?5.5:s.plan&&s.lane.length-s.d<18?8:Infinity;
    const stop=signalStop?signalStop(b.x,b.z,f.x,f.z):Infinity;
    const signalSpeed=Math.sqrt(2*5.2*Math.max(0,stop));
    const target=Math.min(followingSpeed(b,others,s.desired),endSpeed,curveSpeed,signalSpeed);
    s.speed=v<target?Math.min(target,v+2.7*h):Math.max(target,v-7.5*h);
    let remaining=s.speed*h;
    for(let transitions=0;transitions<3;transitions++) {
      const limit=s.plan&&!s.lane.bridge?s.lane.length-s.plan.cut:s.lane.length;
      const room=Math.max(0,limit-s.d);
      if(remaining<=room) {s.d+=remaining;break;}
      remaining-=room;
      if(s.lane.bridge) {const bridge=s.lane;s.lane=bridge.next;s.d=bridge.nextD;s.plan=null;}
      else if(s.plan) {s.lane=s.plan;s.d=0;s.plan=null;}
      else {s.d=limit;break;}
    }
    const nom=pose(s.lane,s.d),decay=Math.exp(-1.5*h);
    const old={x:b.x,z:b.z,yaw:b.yaw,y:b.y};
    b.x=nom.x+(b.x-oldNom.x)*decay;
    b.z=nom.z+(b.z-oldNom.z)*decay;
    b.yaw=nom.yaw+angleDelta(b.yaw,oldNom.yaw)*decay+b.omega*h;
    b.omega*=Math.exp(-3.8*h);
    const dir=heading(b.yaw),r=right(b.yaw);
    const slip=(b.vx*r.x+b.vz*r.z)*Math.exp(-5*h);
    b.vx=dir.x*s.speed+r.x*slip;b.vz=dir.z*s.speed+r.z*slip;
    if(clear&&!clear(b.x,b.z,b.yaw)) {
      Object.assign(b,old);Object.assign(s,oldRoute);
      s.speed=0;b.vx=b.vz=b.omega=0;return;
    }
    b.y=height(b.x,b.z)+.028;
    if(physics) physics.collide(b);
    if(clear&&!clear(b.x,b.z,b.yaw)) {
      Object.assign(b,old);Object.assign(s,oldRoute);s.speed=0;b.vx=b.vz=b.omega=0;
    }
  }
  function update(dt,playerPos,camYaw=0,physics=null) {
    if(!playerPos||!lanes.length) return;
    const steps=Math.max(1,Math.ceil(dt/.025)),h=dt/steps;
    for(let i=0;i<cars.length;i++) {
      const s=cars[i];
      if(s.taken) {s.taken=false;s.body=null;s.retry=.6;hide(i);}
      if(s.body) {
        const d=Math.hypot(s.body.x-playerPos.x,s.body.z-playerPos.z);
        const facing=(s.body.x-playerPos.x)*(-Math.sin(camYaw))+(s.body.z-playerPos.z)*(-Math.cos(camYaw));
        if((d>205 || (d>115&&facing<-.25*d)) && (!physics||!physics.active||physics.current?.body!==s.body)) {
          s.body=null;s.retry=.4;hide(i);
        }
      }
      if(!s.body) {
        s.retry-=dt;
        if(s.retry<=0) {if(!spawn(s,i,playerPos,camYaw,physics)) s.retry=.8;}
        if(!s.body) continue;
      }
      for(let j=0;j<steps&&h>0;j++) advance(s,h,physics);
      render(i,s.body);
    }
  }
  return {group,mesh,cars,update,focusStreet};
}
