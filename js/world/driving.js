import { MODELS, playerCar, serviceCar, ownedCar, Fleet } from './vehicles.js?v=2026-12-29-31';
import {CARS,PAINTS} from '../content/economy.js?v=2026-12-29-31';
import { heading, right, makeBody, resolveContact, contact, advanceVelocity } from './vehicle-physics.js?v=2026-12-29-31';
import { cameraClearFraction } from './camera-collision.js?v=2026-12-29-31';
import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

export class Driving {
  constructor(player,toast) {
    this.p=player; this.world=player.world; this.toast=toast;
    this.world.vehiclePhysics=this;
    this.models=MODELS.map((_,i)=>playerCar(i));
    for(const car of this.models) {this.world.scene.add(car.root);car.root.visible=false;}
    Object.assign(this,this.models[0]);
    this.selected=0; this.active=false; this.backup=[];
    this.serviceRigs={};this.serviceSpots=[];
    this.meter=document.getElementById('speedometer');
    this.hint=document.getElementById('car-hint');
    this.moving=(this.world.traffic?.cars||[]).map((state,i)=>({
      i,state,fleet:this.world.traffic.mesh,model:i%MODELS.length,matrix:new T.Matrix4()
    }));
    const fleets=[this.world.cars,this.world.motorostroiteley?.getObjectByName('moto-cars')].filter(Boolean);
    this.spots=fleets.flatMap(fleet=>Array.from({length:fleet.count},(_,i)=>{
      const m=new T.Matrix4(); fleet.getMatrixAt(i,m);
      const e=m.elements, model=i%MODELS.length;
      const spot={i,fleet,model,x:e[12],z:e[14],yaw:Math.atan2(e[8],e[10])};
      spot.body=makeBody(spot.x,spot.z,spot.yaw,MODELS[model],'parked',e[13]);
      spot.body.owner=spot;
      return spot;
    })).filter(s=>Number.isFinite(s.x));
    const accepted=[];
    this.spots=this.spots.filter(s=>{
      if(accepted.some(b=>contact(s.body,b,.8))) {
        s.fleet.setMatrixAt(s.i,new T.Matrix4().makeScale(0,0,0));return false;
      }
      accepted.push(s.body);return true;
    });
  }

  bodies(except=null) {
    const list=this.spots.map(s=>s.body);
    for(const s of this.serviceSpots)list.push(s.body);
    if(this.personal?.body && !list.includes(this.personal.body)) list.push(this.personal.body);
    for(const s of this.world.traffic?.cars||[]) if(s.body&&!s.taken) list.push(s.body);
    return list.filter(b=>b&&b!==except);
  }

  canPlace(body,margin=0,ignore=null) {
    return !this.bodies(body).some(other=>other!==ignore&&contact(body,other,margin));
  }

  footBody() {
    const p=this.p.position;
    return {x:p.x,z:p.z,y:p.y,yaw:0,halfLength:.34,halfWidth:.34,
      vx:0,vz:0,omega:0,invMass:0,invInertia:0};
  }

  trafficBodies(body) {
    const others=this.bodies(body);
    if(!this.active) others.push(this.footBody());
    return others;
  }

  syncBody(body) {
    const spot=body.owner;
    if(!spot) return;
    Object.assign(spot,{x:body.x,z:body.z,yaw:body.yaw});
    body.y=this.world.sampleHeight(body.x,body.z)+.025;
    if(spot===this.current) {
      this.yaw=body.yaw;
      if(this.active) {
        this.p.position.set(body.x,body.y-.025,body.z);
        const f=heading(body.yaw);this.speed=body.vx*f.x+body.vz*f.z;
      }
      this.root.position.set(body.x,body.y+.02,body.z);
      this.root.rotation.y=body.yaw;
    } else if(spot.service){
      const root=spot.rig.root;root.position.set(body.x,body.y,body.z);root.rotation.y=body.yaw;
    } else if(spot.fleet) {
      const m=new T.Matrix4().makeRotationY(body.yaw).setPosition(body.x,body.y,body.z);
      spot.fleet.setMatrixAt(spot.i,m);
    }
  }

  // Solve nearby pairs repeatedly so a car cannot push a second car through a third.
  collide(body) {
    let hit=false;
    const others=this.trafficBodies(body);
    for(let iteration=0;iteration<3;iteration++) {
      let touched=false;
      for(const other of others) {
        if(Math.abs(body.x-other.x)>8 || Math.abs(body.z-other.z)>8) continue;
        if(!contact(body,other)) continue;
        const snapshot=b=>({x:b.x,z:b.z,yaw:b.yaw,vx:b.vx,vz:b.vz,omega:b.omega});
        const old=snapshot(other),oldBody=snapshot(body);
        resolveContact(body,other); touched=hit=true;
        if(other.invMass && !this.clear(other.x,other.z,other.yaw)) {
          Object.assign(other,old);Object.assign(body,oldBody);
          const im=other.invMass,ii=other.invInertia;
          other.invMass=other.invInertia=0;
          resolveContact(body,other);
          other.invMass=im;other.invInertia=ii;
        }
        this.syncBody(other);
      }
      if(!touched) break;
    }
    return hit;
  }

  stepParked(dt) {
    if(dt<=0) return;
    for(const spot of [...this.spots,...this.serviceSpots]) {
      const b=spot.body;
      if(!b||b.kind!=='parked') continue;
      const friction=Math.exp(-2.3*dt);
      b.vx*=friction;b.vz*=friction;b.omega*=friction;
      if(Math.hypot(b.vx,b.vz)<.035 && Math.abs(b.omega)<.02) {
        b.vx=b.vz=b.omega=0; continue;
      }
      const steps=Math.max(1,Math.ceil(Math.hypot(b.vx,b.vz)*dt/.3));
      for(let i=0;i<steps;i++) {
        const old={x:b.x,z:b.z,yaw:b.yaw};
        advanceVelocity(b,dt/steps);
        if(!this.clear(b.x,b.z,b.yaw)) {Object.assign(b,old);b.vx=b.vz=b.omega=0;break;}
        b.y=this.world.sampleHeight(b.x,b.z)+.025;
        this.collide(b);
      }
      this.syncBody(b);
    }
    if(this.personal?.body?.kind==='parked' && this.current===this.personal) {
      // Called vehicles without a fleet slot are rendered by the player car object.
      const b=this.personal.body;
      if(Math.hypot(b.vx,b.vz)>.01) {
        advanceVelocity(b,dt);const f=Math.exp(-2.3*dt);
        b.vx*=f;b.vz*=f;this.collide(b);this.syncBody(b);
      }
    }
  }

  nearest() {
    const pos=this.p.position; let nearest=null,best=4.2;
    const consider=item=>{const d=Math.hypot(item.x-pos.x,item.z-pos.z);if(d<best){best=d;nearest=item;}};
    for(const item of this.spots) consider(item);
    for(const item of this.serviceSpots)consider(item);
    if(this.personal) consider(this.personal);
    for(const car of this.moving) {
      if(!car.state.body||car.state.taken) continue;
      const b=car.state.body;
      car.x=b.x;car.z=b.z;car.yaw=b.yaw;consider(car);
    }
    return nearest;
  }

  updateHint(enabled) {
    const item=enabled&&!this.active?this.nearest():null;
    this.hint.hidden=!item;
    if(item) this.hint.textContent='F · Сесть в '+(item.rig?.model.name||MODELS[item.model].name);
  }

  reserve(item,color) {
    let block=this.backup.find(b=>b.next[item.model]<b.fleet.count);
    if(!block) {
      block={fleet:new Fleet(5*MODELS.length),next:MODELS.map((_,i)=>i)};
      block.fleet.name='left-by-player';this.world.scene.add(block.fleet);this.backup.push(block);
    }
    const {x,z,yaw,model}=item, i=block.next[model];
    block.next[model]+=MODELS.length;block.fleet.setColorAt(i,color);
    const spot={x,z,yaw,model,i,fleet:block.fleet};
    spot.body=item.body||makeBody(x,z,yaw,MODELS[model],'parked',this.world.sampleHeight(x,z));
    spot.body.owner=spot;spot.body.kind='parked';
    this.spots.push(spot);return spot;
  }

  selectCar() {
    if(this.active&&this.current?.service)return this.toast('Модель служебной машины менять нельзя');
    if(this.active && Math.abs(this.speed)>.3) return this.toast('Остановитесь для смены машины');
    this.selected=(this.selected+1)%MODELS.length;
    if(this.active) {
      if(this.current.i!=null) {
        this.selected=this.current.model;
        return this.toast('Выбор модели доступен для вызванной машины');
      }
      const old=this.current.body;
      const b=makeBody(old.x,old.z,old.yaw,MODELS[this.selected],'player',old.y);
      if(!this.canPlace(b,.05,old)) {
        this.selected=this.current.model;
        return this.toast('Для этой машины мало места');
      }
      b.owner=this.current;this.current.body=b;this.current.model=this.selected;
      this.root.visible=false;Object.assign(this,this.models[this.selected]);
      this.paint.color.set(this.model.color);this.root.visible=true;this.update(0);
    }
    this.toast(MODELS[this.selected].name+' · C — следующая модель');
  }

  clear(x,z,yaw) {return this.world.vehicleClear(x,z,yaw);}

  road() {
    const {x,z}=this.p.position;let best=120,spot;
    for(const road of this.world.city.roads) {
      if(['footway','path'].includes(road.k)) continue;
      for(let i=1;i<road.p.length;i++) {
        const [a,b]=road.p[i-1],[c,d]=road.p[i],u=c-a,v=d-b;
        const t=T.MathUtils.clamp(((x-a)*u+(z-b)*v)/(u*u+v*v||1),0,1);
        const px=a+t*u,pz=b+t*v,dist=Math.hypot(px-x,pz-z);
        if(dist>=best) continue;
        let yaw=Math.atan2(-u,-v);
        if(Math.cos(yaw-this.p.camYaw)<0) yaw+=Math.PI;
        const f=heading(yaw),body=makeBody(px,pz,yaw,MODELS[this.selected],'player',this.world.sampleHeight(px,pz));
        if(!this.clear(px,pz,yaw)||!this.clear(px+4*f.x,pz+4*f.z,yaw)||!this.canPlace(body,1)) continue;
        best=dist;spot={x:px,z:pz,yaw,model:this.selected,body};body.owner=spot;
      }
    }
    return spot;
  }

  parkCurrent() {
    if(!this.current?.body) return;
    this.p.input.setDriving(false);
    this.active=false;this.current.body.kind='parked';
    this.current.body.vx=this.current.body.vz=this.current.body.omega=0;
    this.speed=0;this.syncBody(this.current.body);
    this.meter.hidden=true;
  }

  toggle() {
    if(this.active) {
      if(Math.abs(this.speed)>1) return this.toast('Остановитесь для выхода · Пробел — ручник');
      const b=this.current.body,r=right(b.yaw);
      for(const side of [-1,1,-1.6,1.6]) {
        const x=b.x+side*1.72*r.x,z=b.z+side*1.72*r.z;
        if(this.world.isWaterAt(x,z)||this.world.isPointBlocked(x,z)) continue;
        const foot={x,z,y:b.y,yaw:0,halfLength:.35,halfWidth:.35};
        if(this.bodies().some(o=>o!==b&&contact(foot,o))) continue;
        this.parkCurrent();this.p.humanoid.group.visible=this.p.cameraMode==='third';
        this.p.spawn(x,z,b.yaw);return;
      }
      return this.toast('Нужно больше места для выхода');
    }
    const spot=this.nearest()??this.road();
    if(!spot) return this.toast('Подойдите ближе к дороге');
    this.enter(spot);
  }

  callService(type){
    if(!['taxi','ambulance','fire'].includes(type))return false;
    return this.callSpecial(type,()=>serviceCar(type));
  }

  resetSpecial(){
    if(this.current?.service){this.current=null;this.personal=null;Object.assign(this,this.models[0]);this.root.visible=false;}
    for(const rig of Object.values(this.serviceRigs))this.world.scene.remove(rig.root);
    this.serviceRigs={};this.serviceSpots=[];
  }

  callOwned(id,finish){
    const spec=CARS.find(c=>c.id===id);if(!spec)return false;
    const paint=PAINTS.find(p=>p.id===finish.paint),key='owned:'+id;
    if(this.active){this.toast('Сначала выйдите из автомобиля');return false;}
    const old=this.serviceRigs[key];
    if(old){
      const spot=this.serviceSpots.find(s=>s.service===key);
      if(this.current===spot)this.current=null;
      this.serviceSpots=this.serviceSpots.filter(s=>s!==spot);this.world.scene.remove(old.root);delete this.serviceRigs[key];
    }
    return this.callSpecial(key,()=>ownedCar(spec,{color:paint?.color,kit:finish.kit}),spec.profile);
  }

  callSpecial(type,factory,index=type==='taxi'?3:2){
    if(this.active){this.toast('Сначала выйдите из автомобиля');return false;}
    const previous=this.selected;this.selected=index;
    const spot=this.road();this.selected=previous;
    if(!spot){this.toast('Для служебной машины нужна дорога поблизости');return false;}
    let rig=this.serviceRigs[type];
    if(!rig){rig=factory();this.serviceRigs[type]=rig;this.world.scene.add(rig.root);}
    const old=this.serviceSpots.find(s=>s.service===type);
    if(old){
      this.serviceSpots=this.serviceSpots.filter(s=>s!==old);
      if(this.current===old)this.current=null;
      rig.root.visible=false;
    }
    spot.body=makeBody(spot.x,spot.z,spot.yaw,rig.model,'parked',this.world.sampleHeight(spot.x,spot.z));
    Object.assign(spot,{service:type,rig});spot.body.owner=spot;
    this.serviceSpots.push(spot);this.enter(spot);return true;
  }

  enter(spot){
    const p=this.p;
    let initialSpeed=0;
    if(spot.state) {
      const color=new T.Color();spot.fleet.getColorAt(spot.i,color);
      const b=spot.state.body,f=heading(spot.yaw);
      initialSpeed=b.vx*f.x+b.vz*f.z;
      const item={...spot,body:b};
      spot.state.taken=true;spot.state.body=null;
      spot.fleet.setMatrixAt(spot.i,spot.matrix.makeScale(0,0,0));
      spot=this.reserve(item,color);
    }
    if(this.current && this.current!==spot) {
      if(this.current===this.personal&&!this.current.service) {
        this.current=this.reserve(this.current,this.paint.color);this.personal=null;
      }
      this.current.body.kind='parked';if(!this.current.service)this.storeCar(false);
    }
    if(spot.i!=null) this.personal=null;
    if(!this.current?.service)this.root.visible=false;
    this.current=spot;spot.model??=this.selected;
    if(!spot.body) spot.body=makeBody(spot.x,spot.z,spot.yaw,MODELS[spot.model]);
    spot.body.owner=spot;spot.body.kind='player';
    this.selected=spot.model;Object.assign(this,spot.rig||this.models[this.selected]);
    if(spot.i!=null) {
      spot.fleet.getColorAt(spot.i,this.paint.color);this.storeCar(true);
    } else if(spot.service){this.personal=null;this.root.position.set(spot.x,this.world.sampleHeight(spot.x,spot.z),spot.z);this.root.rotation.y=spot.yaw;}
    else {this.personal=spot;this.paint.color.set(this.model.color);}
    this.speed=initialSpeed;this.steer=0;
    this.active=this.root.visible=true;
    p.input.setDriving(true);
    p.position.set(spot.x,this.world.sampleHeight(spot.x,spot.z),spot.z);
    this.yaw=p.camYaw=spot.yaw;p.camPitch=.26;
    p.humanoid.group.visible=false;p.velocityY=0;
    this.update(0);this.toast(this.model.name+(p.input.isTouch()?' · R — задний ход':' · Пробел — ручник · F — выйти'));
  }

  storeCar(hide) {
    const {i,x,z,yaw}=this.current;
    const m=new T.Matrix4().makeRotationY(yaw).setPosition(x,this.world.sampleHeight(x,z)+.025,z);
    this.current.fleet.setMatrixAt(i,hide?m.makeScale(0,0,0):m);
  }

  walkClear(x,z,y) {
    const foot={x,z,y,yaw:0,halfLength:.34,halfWidth:.34};
    for(let i=0;i<3;i++) {
      let moved=false;
      for(const b of this.bodies()) {
        const hit=contact(foot,b);
        if(!hit) continue;
        foot.x-=hit.normal.x*(hit.depth+.015);foot.z-=hit.normal.z*(hit.depth+.015);moved=true;
      }
      if(!moved) break;
    }
    return [foot.x,foot.z];
  }

  update(dt) {
    const {p,world:w}=this,pos=p.position,b=this.current.body;
    const down=k=>Number(p.input.isDown(k));
    const gas=down('forward')-down('back'),brake=down('jump');
    const slowing=gas*this.speed<0;
    const drag=brake?16:slowing?11:gas?0:1.9;
    if(drag) this.speed=Math.sign(this.speed)*Math.max(0,Math.abs(this.speed)-drag*dt);
    else this.speed=T.MathUtils.clamp(this.speed+gas*dt*this.model.power,-8,this.model.max);
    if(!w.isOnRoad(b.x,b.z) && this.speed>9) this.speed=Math.max(9,this.speed-14*dt);
    this.steer=T.MathUtils.damp(this.steer,down('left')-down('right'),7,dt);
    const steps=Math.max(1,Math.ceil((Math.abs(this.speed)+Math.hypot(b.vx,b.vz))*dt/.32));
    for(let i=0;i<steps&&dt>0;i++) {
      const h=dt/steps,old={x:b.x,z:b.z,yaw:b.yaw};
      const r=right(b.yaw),slip=(b.vx*r.x+b.vz*r.z)*Math.exp(-5*h);
      b.yaw+=this.speed*h*this.steer*.23/(1+Math.abs(this.speed)*.105);
      const f=heading(b.yaw),side=right(b.yaw);
      b.vx=f.x*this.speed+side.x*slip;b.vz=f.z*this.speed+side.z*slip;
      advanceVelocity(b,h);
      if(!this.clear(b.x,b.z,b.yaw)) {
        Object.assign(b,old);b.vx=b.vz=b.omega=0;this.speed=0;break;
      }
      b.y=w.sampleHeight(b.x,b.z)+.025;
      this.collide(b);
      if(!this.clear(b.x,b.z,b.yaw)) {
        Object.assign(b,old);b.vx=b.vz=b.omega=0;
      }
      const dir=heading(b.yaw);
      this.speed=b.vx*dir.x+b.vz*dir.z;
    }
    this.syncBody(b);
    if(this.current?.rig?.lamps?.length){
      const t=performance.now()*.012;
      this.current.rig.lamps.forEach((m,i)=>m.emissiveIntensity=Math.sin(t+i*Math.PI)>0?2.8:.25);
    }
    const sx=Math.sin(this.yaw),cz=Math.cos(this.yaw);
    const height=d=>w.sampleHeight(pos.x-d*sx,pos.z-d*cz);
    this.root.rotation.set(Math.atan2(height(1.35)-height(-1.35),2.7),this.yaw,-this.steer*this.speed*.002,'YXZ');
    this.rear.emissiveIntensity=brake||slowing?3:.28;
    for(const {wheel,axle} of this.wheels) {
      wheel.rotation.x-=this.speed*dt/this.radius;
      if(axle.position.z<0) axle.rotation.y=this.steer*.43;
    }
    p.humanoid.group.position.copy(pos);p.humanoid.group.rotation.y=this.yaw;p.humanoid.group.visible=false;
    p.updateLook(dt);
    const delta=this.yaw-p.camYaw;
    p.camYaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*5));
    const hood=p.cameraMode==='first',dist=hood?-.85:6.6+Math.abs(this.speed)*.055;
    const x=pos.x+Math.sin(p.camYaw)*dist,z=pos.z+Math.cos(p.camYaw)*dist;
    const y=hood?pos.y+this.model.top+.17:Math.max(w.sampleHeight(x,z)+.8,pos.y+1.24+dist*Math.sin(Math.max(.09,p.camPitch)));
    const target={x:pos.x,y:pos.y+1.24,z:pos.z};
    const clear=hood?1:cameraClearFraction(w.colliderGrid,target,{x,y,z},.28);
    p.camera.position.set(target.x+(x-target.x)*clear,target.y+(y-target.y)*clear,target.z+(z-target.z)*clear);
    p.camera.lookAt(pos.x-5*Math.sin(p.camYaw),pos.y+(hood?1.32:.76),pos.z-5*Math.cos(p.camYaw));
    this.meter.hidden=false;
    this.meter.textContent=this.model.name+'  ·  '+(this.speed<0?'R':'D')+'   '+Math.round(Math.abs(this.speed)*3.6)+' км/ч';
  }
}
