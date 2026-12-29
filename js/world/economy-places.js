import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import {VENUES} from '../content/economy.js?v=2026-12-29-31';
import {resolvePlace} from './career-markers.js?v=2026-12-29-31';
import {placeVenues} from './city-venues.js?v=2026-12-29-31';

const hash=s=>{let h=2166136261;for(const c of s){h^=c.charCodeAt(0);h=Math.imul(h,16777619);}return h>>>0;};
export function apartmentCandidates(pads){
  const result=[];
  for(const pad of pads||[]){
    const b=pad.building,p=b?.p;
    if(!b?.st||!b.hn||!Array.isArray(p)||p.length<3||!(b.f>=3&&b.f<=16))continue;
    if(/моторостроител/i.test(b.st)&&['46','81'].includes(String(b.hn)))continue;
    const x=p.reduce((s,v)=>s+v[0],0)/p.length,z=p.reduce((s,v)=>s+v[1],0)/p.length;
    const id=`${b.st}, ${b.hn} @ ${x.toFixed(1)},${z.toFixed(1)}`;
    result.push({id,address:`${b.st}, ${b.hn}`,x,z,polygon:p,floors:b.f});
  }
  return result.sort((a,b)=>a.id.localeCompare(b.id,'ru'));
}
export function apartmentEntrance(world,c){
  const edges=[];
  for(let i=0;i<c.polygon.length;i++){
    const a=c.polygon[i],b=c.polygon[(i+1)%c.polygon.length],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
    if(len<5)continue;
    const x=(a[0]+b[0])/2,z=(a[1]+b[1])/2;
    let nx=dz/len,nz=-dx/len;if((x-c.x)*nx+(z-c.z)*nz<0){nx=-nx;nz=-nz;}
    for(const d of [2.4,4,6,9]){
      const q={x:x+nx*d,z:z+nz*d};
      if(world.isWalkable(q.x,q.z)){
        edges.push({...q,score:d+(world.isOnRoad(q.x,q.z)?12:0)-Math.min(len,30)*.04});break;
      }
    }
  }
  return edges.sort((a,b)=>a.score-b.score)[0]||null;
}

export class EconomyPlaces {
  constructor(world){
    this.world=world;this.places={};this.signs=[];this.candidates=apartmentCandidates(world.buildingPads);
    const venues=placeVenues(world,VENUES);
    for(const [id,p] of Object.entries(VENUES)){
      const point=venues[id]||resolvePlace(world,p);this.places[id]=point;
      const sign=this.makeSign(p.name,id==='club'?0xb070ed:0x55d7b4);world.scene.add(sign);
      sign.position.set(point.x,world.sampleHeight(point.x,point.z)+.05,point.z);this.signs.push(sign);
    }
    this.propertySign=this.makeSign('Моя квартира',0xe8c878);world.scene.add(this.propertySign);this.propertySign.visible=false;
  }
  makeSign(name,color){
    const g=new T.Group(),ring=new T.Mesh(new T.RingGeometry(1.3,1.55,32),new T.MeshBasicMaterial({color,transparent:true,opacity:.8,side:T.DoubleSide,depthWrite:false}));
    ring.rotation.x=-Math.PI/2;g.add(ring);
    const c=document.createElement('canvas');c.width=512;c.height=100;const ctx=c.getContext('2d');
    ctx.fillStyle='#19241fdd';ctx.fillRect(2,2,508,96);ctx.strokeStyle='#c9a96b';ctx.lineWidth=3;ctx.strokeRect(3,3,506,94);
    ctx.fillStyle='#ffe1a0';ctx.font='600 33px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(name,256,50,490);
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
    const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false}));sprite.position.y=2.6;sprite.scale.set(4.5,.88,1);g.add(sprite);return g;
  }
  listing(seed){
    if(!Number.isSafeInteger(seed)||!this.candidates.length)return null;
    const start=hash(String(seed))%this.candidates.length;
    for(let n=0;n<Math.min(this.candidates.length,150);n++){
      const c=this.candidates[(start+n)%this.candidates.length],entry=apartmentEntrance(this.world,c);
      if(!entry)continue;
      const h=hash(c.id+'#'+seed);return {...entry,id:c.id,address:c.address,price:60000+(h%8)*5000,style:h%3};
    }
    return null;
  }
  property(id){
    const c=this.candidates.find(c=>c.id===id);if(!c)return null;
    const entry=apartmentEntrance(this.world,c);return entry?{...entry,id:c.id,address:c.address}:null;
  }
  showProperty(id){
    const p=id?this.property(id):null;this.places.property=p||null;this.propertySign.visible=!!p;
    if(p)this.propertySign.position.set(p.x,this.world.sampleHeight(p.x,p.z)+.05,p.z);
  }
  update(player,time){
    for(const [id,p] of Object.entries(this.places)){
      if(!p)continue;
      const s=id==='property'?this.propertySign:this.signs[Object.keys(VENUES).indexOf(id)];
      s.visible=Math.hypot(player.x-p.x,player.z-p.z)<100;
      if(s.visible)s.children[0].material.opacity=.66+Math.sin(time*2.5)*.13;
    }
  }
  near(player){
    let found=null,best=8;
    for(const [id,p] of Object.entries(this.places))if(p){
      const d=Math.hypot(player.x-p.x,player.z-p.z);if(d<best){best=d;found=id;}
    }
    return found;
  }
}
