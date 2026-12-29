import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import {ColliderGrid} from './buildings.js?v=2026-12-29-31';
import {CARS} from '../content/economy.js?v=2026-12-29-31';
import {ownedCar} from './vehicles.js?v=2026-12-29-31';

const dimensions={dealer:[11,8],tuning:[9,7],cafe:[9,7],club:[10,8]};
const transform=(s,u,v)=>({x:s.x+Math.cos(s.yaw)*u+Math.sin(s.yaw)*v,
  z:s.z-Math.sin(s.yaw)*u+Math.cos(s.yaw)*v});

function signTexture(name,club=false){
  const c=document.createElement('canvas');c.width=768;c.height=120;
  const ctx=c.getContext('2d');ctx.fillStyle=club?'#39254d':'#243239';ctx.fillRect(0,0,768,120);
  ctx.fillStyle='#f2e5c7';ctx.font='bold 54px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(name,384,60,730);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;return map;
}

// The youth centre is already in the city data at 50-летия Победы, 25А.
function attachedVenue(world,id,ref){
  const pad=world.buildingPads.find(p=>String(p.building?.hn||'').toUpperCase()==='25А'&&/50.*победы/i.test(p.building.st||''));
  if(!pad)return null;
  const poly=pad.building.p,cx=poly.reduce((n,p)=>n+p[0],0)/poly.length,cz=poly.reduce((n,p)=>n+p[1],0)/poly.length;
  const choices=[];
  for(let i=0;i<poly.length;i++){
    const [x,z]=poly[i],[u,v]=poly[(i+1)%poly.length],len=Math.hypot(u-x,v-z);if(len<5)continue;
    const mx=(x+u)/2,mz=(z+v)/2;let nx=(v-z)/len,nz=-(u-x)/len;
    if((mx-cx)*nx+(mz-cz)*nz<0){nx=-nx;nz=-nz;}
    for(const d of [2.4,4,6]){
      const q={x:mx+nx*d,z:mz+nz*d};if(!world.isWalkable(q.x,q.z))continue;
      choices.push({...q,mx,mz,nx,nz,score:Math.hypot(q.x-ref.x,q.z-ref.z)+(world.isOnRoad(q.x,q.z)?12:0)});break;
    }
  }
  const p=choices.sort((a,b)=>a.score-b.score)[0];if(!p)return null;
  const group=new T.Group();group.name='city-venue-'+id;
  const sign=new T.Mesh(new T.PlaneGeometry(3.9,.65),new T.MeshStandardMaterial({map:signTexture(ref.name,id==='club'),emissive:0x75634a,emissiveIntensity:.13}));
  sign.position.set(p.mx+p.nx*.15,pad.padY+2.65,p.mz+p.nz*.15);sign.rotation.y=Math.atan2(p.nx,p.nz);group.add(sign);world.scene.add(group);
  return {...ref,x:p.x,z:p.z};
}

function nearestRoad(world,p){
  let best=null,dist=Infinity;
  for(const r of world.city.roads||[])for(let i=1;i<r.p.length;i++){
    const [x,z]=r.p[i-1],[a,b]=r.p[i],dx=a-x,dz=b-z;
    const t=Math.max(0,Math.min(1,((p.x-x)*dx+(p.z-z)*dz)/(dx*dx+dz*dz||1)));
    const q={x:x+t*dx,z:z+t*dz},d=Math.hypot(q.x-p.x,q.z-p.z);
    if(d<dist){dist=d;best=q;}
  }
  return best||p;
}

function findSite(world,ref,w,d){
  const road=nearestRoad(world,ref);let best=null,score=Infinity;
  for(let radius=0;radius<=66&&radius<=score;radius+=3)for(let i=0;i<(radius?16:1);i++){
    const angle=i*Math.PI/8,x=ref.x+radius*Math.cos(angle),z=ref.z+radius*Math.sin(angle);
    const yaw=Math.atan2(road.x-x,road.z-z),site={x,z,yaw};
    let min=Infinity,max=-Infinity,valid=true;
    for(let u=-w/2-1;u<=w/2+1&&valid;u+=1.3)for(let v=-d/2-1;v<=d/2+1;v+=1.3){
      const p=transform(site,u,v);
      if(!world.isWalkable(p.x,p.z)||world.isOnRoad(p.x,p.z)){valid=false;break;}
      const h=world.sampleHeight(p.x,p.z);min=Math.min(min,h);max=Math.max(max,h);
    }
    if(!valid||max-min>1.3)continue;
    const entry=transform(site,0,d/2+1.7);
    if(!world.isWalkable(entry.x,entry.z))continue;
    const s=radius+(max-min)*7+Math.hypot(entry.x-road.x,entry.z-road.z)*.22;
    if(s<score){score=s;best={...site,entry,base:max+.035,low:min-.10};}
  }
  return best;
}

function facade(world,id,s,w,d,name){
  const group=new T.Group();group.name='city-venue-'+id;group.position.set(s.x,s.base,s.z);group.rotation.y=s.yaw;
  const mats=new Map(),material=(color,opts={})=>{
    const key=color+':'+JSON.stringify(opts);if(!mats.has(key))mats.set(key,new T.MeshStandardMaterial({color,roughness:.7,...opts}));return mats.get(key);
  };
  const box=(color,x,y,z,a,b,c,opts={})=>{const mesh=new T.Mesh(new T.BoxGeometry(a,b,c),material(color,opts));
    mesh.position.set(x,y,z);mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);return mesh;};
  const dark=0x323d42,trim=id==='club'?0x75499d:id==='tuning'?0xc16e34:id==='cafe'?0x916345:0x366680;
  box(0x74746b,0,(s.low-s.base)/2,0,w+.3,Math.max(.15,s.base-s.low),d+.3);
  box(0x777b79,0,.03,0,w,.08,d);
  box(dark,0,1.8,-d/2,w,3.6,.18);
  for(const side of [-1,1])box(dark,side*w/2,1.8,0,.18,3.6,d);
  box(0x4b5152,0,3.65,0,w+.4,.24,d+.4);
  box(trim,0,3.18,d/2,w,.65,.24);
  if(id==='tuning'){
    box(0x596366,0,1.43,d/2,w-.4,2.85,.13);
    for(let i=0;i<9;i++)box(0x828b8c,0,.22+i*.30,d/2+.08,w-.65,.025,.035);
  }else{
    const glass=new T.MeshStandardMaterial({color:id==='club'?0x453951:0x91abb3,transparent:true,opacity:.43,roughness:.14,metalness:.18,side:T.DoubleSide,depthWrite:false});
    const pane=new T.Mesh(new T.PlaneGeometry(w-.3,2.85),glass);pane.position.set(0,1.48,d/2);group.add(pane);
    for(const x of [-w/2+.1,-w/4,0,w/4,w/2-.1])box(dark,x,1.47,d/2+.03,.075,2.9,.09);
    box(dark,0,.12,d/2+.02,w,.20,.14);
    if(id==='dealer'){
      const car=ownedCar(CARS[0],null);car.root.position.set(0,.08,-.45);car.root.rotation.y=.23;group.add(car.root);
    }
    if(id==='cafe'){
      box(0x76513c,0,.59,-d/2+.65,w-.7,1.12,.8);
      box(0xb5a58e,0,1.17,-d/2+.65,w-.6,.09,.9);
      for(const x of [-w*.28,w*.28]){
        box(0x5e493c,x,.38,0,.19,.72,.19);
        box(0xa17b54,x,.75,0,1.05,.10,.95);
        for(const z of [-.85,.85]){
          box(0x715741,x,.38,z,.48,.12,.48);
          box(0x715741,x,.65,z+Math.sign(z)*.19,.48,.52,.08);
        }
      }
    }
  }
  const map=signTexture(name,id==='club');
  const sign=new T.Mesh(new T.PlaneGeometry(w*.91,.72),new T.MeshStandardMaterial({map,emissive:0x8e7950,emissiveIntensity:.13}));
  sign.position.set(0,3.22,d/2+.14);group.add(sign);
  world.scene.add(group);
  const polygon=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]].map(([u,v])=>{
    const p=transform(s,u,v);return [p.x,p.z];});
  const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
  world.colliders.push({polygon,bounds:{minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)},padY:s.base,floors:1});
  world.colliderGrid=new ColliderGrid(world.colliders);
}

export function placeVenues(world,venues){
  const entries={};
  for(const [id,[w,d]] of Object.entries(dimensions)){
    const ref=venues[id];
    if(id==='cafe'||id==='club'){
      const attached=attachedVenue(world,id,ref);if(attached){entries[id]=attached;continue;}
    }
    const site=findSite(world,ref,w,d);if(!site)continue;
    facade(world,id,site,w,d,ref.name);entries[id]={...ref,...site.entry};
  }
  return entries;
}
