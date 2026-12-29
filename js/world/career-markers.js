import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import {PLACES} from '../content/career.js?v=2026-12-29-31';

// Move a landmark's interaction point onto nearby accessible ground.
export function resolvePlace(world,place){
  let best=null,score=Infinity;
  for(let r=0;r<=65;r+=r<15?2:5)for(let i=0;i<(r?24:1);i++){
    const angle=i*Math.PI/12,x=place.x+Math.cos(angle)*r,z=place.z+Math.sin(angle)*r;
    if(!world.isWalkable(x,z))continue;
    const road=world.isOnRoad(x,z),s=r+(road?5:0);
    if(s<score){score=s;best={x,z};}
  }
  return {...place,...(best||{x:place.x,z:place.z})};
}

export class CareerMarkers {
  constructor(world){
    this.world=world;this.places={};
    for(const [id,p] of Object.entries(PLACES))this.places[id]=resolvePlace(world,p);
    this.group=new T.Group();this.group.name='career-target';world.scene.add(this.group);
    const ring=new T.Mesh(new T.RingGeometry(2.1,2.4,48),new T.MeshBasicMaterial({color:0x42e7bd,transparent:true,opacity:.85,side:T.DoubleSide,depthWrite:false}));
    ring.rotation.x=-Math.PI/2;ring.position.y=.12;this.group.add(ring);
    const pin=new T.Mesh(new T.OctahedronGeometry(.63),new T.MeshStandardMaterial({color:0x52edc2,emissive:0x0b5b45,roughness:.35}));
    pin.position.y=3.4;this.group.add(pin);this.pin=pin;this.ring=ring;this.group.visible=false;this.point=null;
  }
  show(id,fire=false){
    this.point=this.places[id]||null;this.group.visible=!!this.point;
    if(!this.point)return;
    const {x,z}=this.point;this.group.position.set(x,this.world.sampleHeight(x,z)+.08,z);
    const color=fire?0xff794a:0x42e7bd;
    this.ring.material.color.setHex(color);this.pin.material.color.setHex(color);
  }
  update(time){if(this.group.visible){this.pin.position.y=3.4+Math.sin(time*2.5)*.24;this.pin.rotation.y=time*1.6;}}
}
