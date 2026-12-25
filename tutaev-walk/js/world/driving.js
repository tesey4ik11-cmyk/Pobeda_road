import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

function sedan() {
  const root = new T.Group();
  const paint = new T.MeshPhysicalMaterial({color:0x155579, metalness:.36, roughness:.26, clearcoat:1});
  const glass = new T.MeshStandardMaterial({color:0x233d50, roughness:.14, metalness:.48});
  const rubber = new T.MeshStandardMaterial({color:0x16181b});
  const alloy = new T.MeshStandardMaterial({color:0xbac2cb, metalness:.45, roughness:.31});
  const rear = new T.MeshStandardMaterial({color:0xa01008, emissive:0xff1605});
  const white = new T.MeshBasicMaterial({color:0xfff4db});
  function add(geo,mat,x,y,z,parent=root) {
    const m = new T.Mesh(geo,mat);
    m.position.set(x,y,z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const box = (w,h,d,...args)=>add(new T.BoxGeometry(w,h,d),...args);
  function shell(points,width,mat) {
    const shape = new T.Shape(points.map(([z,y])=>new T.Vector2(-z,y)));
    const geo = new T.ExtrudeGeometry(shape,{depth:width,bevelThickness:.055,bevelSize:.055,bevelSegments:4});
    geo.translate(0,0,-width/2).rotateY(Math.PI/2);
    add(geo,mat,0,0,0);
  }
  shell([[-2.08,.38],[-2.11,.66],[-1.95,.79],[-1,.9],[1.97,.91],[2.09,.77],[2.06,.39]],1.68,paint);
  shell([[-1.18,.92],[-.44,1.39],[.57,1.39],[1.39,.92]],1.46,glass);
  box(1.52,.066,1.12,paint,0,1.46,.06);
  box(1.64,.15,.06,rubber,0,.49,-2.16);
  box(1.69,.105,.07,rubber,0,.41,2.13);
  box(.48,.12,.04,white,0,.66,2.16);
  // Sky, horizon and silhouettes for the clear coat and tinted windows.
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=256;
  const ctx=canvas.getContext('2d');
  const sky=ctx.createLinearGradient(0,0,0,256);
  for(const [t,color] of [[0,'#4279af'],[.47,'#fff9e6'],[.52,'#514f45'],[1,'#28282a']]) sky.addColorStop(t,color);
  ctx.fillStyle=sky;
  ctx.fillRect(0,0,512,256);
  for(let i=0;i<512;i+=13) {
    ctx.fillStyle=i%3?'#484f4c':'#716b5f';
    ctx.fillRect(i,132,12,-8-19*Math.sin(i*3)**2);
  }
  const env=new T.CanvasTexture(canvas);
  env.mapping=T.EquirectangularReflectionMapping;
  env.colorSpace=T.SRGBColorSpace;
  for(const mat of [paint,glass,alloy]) mat.envMap=env;
  box(1.73,.038,.075,alloy,0,.865,2.1);
  box(.52,.16,.035,rubber,0,.66,2.136);
  box(1.58,.045,.125,paint,0,.975,1.94);
  const shade=add(new T.PlaneGeometry(3.2,6),null,0,.012,0);
  shade.rotation.x=-Math.PI/2;
  shade.castShadow=false;
  const blur=document.createElement('canvas');
  blur.width=blur.height=128;
  const c=blur.getContext('2d');
  const grad=c.createRadialGradient(64,64,26,64,64,64);
  grad.addColorStop(0,'rgba(0,0,0,.78)');
  grad.addColorStop(1,'rgba(0,0,0,0)');
  c.fillStyle=grad;
  c.fillRect(0,0,128,128);
  shade.material=new T.MeshBasicMaterial({map:new T.CanvasTexture(blur),transparent:true,depthWrite:false});
  const wheels=[];
  for(const s of [-1,1]) {
    box(.055,.5,.085,rubber,s*.786,1.18,.13);
    box(.18,.115,.22,paint,s*.93,1.04,-.78);
    box(.49,.12,.07,rear,s*.6,.76,2.14);
    box(.45,.095,.08,white,s*.62,.69,-2.14);
    for(const z of [-1.36,1.36]) {
      const axle=new T.Group();
      root.add(axle);
      axle.position.set(.84*s,.34,z);
      const wheel=new T.Group();
      axle.add(wheel);
      for(const [r,w,mat] of [[.346,.235,rubber],[.216,.245,alloy],[.153,.25,rubber]]) {
        add(new T.CylinderGeometry(r,r,w,28),mat,0,0,0,wheel).rotation.z=Math.PI/2;
      }
      for(let i=0;i<5;i++) box(.26,.04,.37,alloy,0,0,0,wheel).rotation.x=i*Math.PI/5;
      wheels.push({wheel,axle});
    }
  }
  return {root,paint,rear,wheels};
}

export class Driving {
  constructor(player,toast) {
    this.p=player;
    this.world=player.world;
    this.toast=toast;
    Object.assign(this,sedan());
    this.world.scene.add(this.root);
    this.root.visible=false;
    this.active=false;
    this.meter=document.getElementById('speedometer');
    this.fleet=this.world.cars;
    this.spots=Array.from({length:this.fleet.count},(_,i)=>{
      const m=new T.Matrix4();
      this.fleet.getMatrixAt(i,m);
      return {i,x:m.elements[12],z:m.elements[14],yaw:Math.atan2(m.elements[8],m.elements[10])};
    });
  }

  clear(x,z,yaw) {
    const {world:w}=this;
    for(const offset of [-1.22,0,1.22]) {
      const a=x+offset*Math.sin(yaw), b=z+offset*Math.cos(yaw);
      const [rx,rz]=w.resolveCollision(a,b,.92);
      if(Math.hypot(rx-a,rz-b)>.01 || w.isWaterAt(a,b) || w.isPointBlocked(a,b)) return false;
    }
    return true;
  }

  road() {
    const {x,z}=this.p.position;
    let best=120, spot;
    for(const road of this.world.city.roads) {
      if(['footway','path'].includes(road.k)) continue;
      for(let i=1;i<road.p.length;i++) {
        const [a,b]=road.p[i-1], [c,d]=road.p[i];
        const u=c-a,v=d-b;
        const t=T.MathUtils.clamp(((x-a)*u+(z-b)*v)/(u*u+v*v||1),0,1);
        const px=a+t*u,pz=b+t*v,dist=Math.hypot(px-x,pz-z);
        if(dist>=best) continue;
        let yaw=Math.atan2(u,v);
        if(Math.cos(yaw-this.p.camYaw)<0) yaw+=Math.PI;
        if(!this.clear(px,pz,yaw) || !this.clear(px-4*Math.sin(yaw),pz-4*Math.cos(yaw),yaw)) continue;
        best=dist;
        spot={x:px,z:pz,yaw};
      }
    }
    return spot;
  }

  toggle() {
    if(this.active) {
      if(Math.abs(this.speed)>1) return this.toast('Остановитесь для выхода · Пробел — ручник');
      const {x,z}=this.p.position;
      for(const side of [-1,1,-1.6,1.6]) {
        const a=x+side*1.72*Math.cos(this.yaw), b=z-side*1.72*Math.sin(this.yaw);
        if(this.world.isWaterAt(a,b)||this.world.isPointBlocked(a,b)) continue;
        this.active=false;
        this.meter.hidden=true;
        this.p.humanoid.group.visible=this.p.cameraMode==='third';
        this.p.spawn(a,b,this.yaw);
        return;
      }
      return this.toast('Нужно больше места для выхода');
    }
    const p=this.p;
    let spot, distance=4;
    for(const item of [...this.spots,...(this.personal?[this.personal]:[])]) {
      const d=Math.hypot(item.x-p.position.x,item.z-p.position.z);
      if(d<distance && this.clear(item.x,item.z,item.yaw)) {spot=item;distance=d;}
    }
    spot??=this.road();
    if(!spot) return this.toast('Подойдите ближе к дороге');
    if(this.current?.i!=null) this.storeCar(false);
    if(spot.i!=null) this.personal=null;
    this.current=spot;
    if(spot.i!=null) {
      this.fleet.getColorAt(spot.i,this.paint.color);
      this.storeCar(true);
    } else {
      this.personal=spot;
      this.paint.color.set(0x155579);
    }
    this.speed=this.steer=0;
    this.active=this.root.visible=true;
    p.position.set(spot.x,this.world.sampleHeight(spot.x,spot.z),spot.z);
    this.yaw=p.camYaw=spot.yaw;
    p.camPitch=.26;
    p.humanoid.group.visible=false;
    p.velocityY=0;
    this.update(0);
    this.toast('W/S — газ и задний ход · A/D — поворот · Пробел — ручник · F — выйти');
  }

  storeCar(hide) {
    const {i,x,z,yaw}=this.current;
    const m=new T.Matrix4().makeRotationY(yaw).setPosition(x,this.world.sampleHeight(x,z)+.04,z);
    this.fleet.setMatrixAt(i,hide?m.makeScale(0,0,0):m);
    this.fleet.instanceMatrix.needsUpdate=true;
  }

  update(dt) {
    const {p,world:w}=this, pos=p.position;
    const down=k=>Number(p.input.isDown(k));
    const gas=down('forward')-down('back'), brake=down('jump');
    const slowing=gas*this.speed<0;
    const drag=brake?16:slowing?11:gas?0:1.9;
    if(drag) this.speed=Math.sign(this.speed)*Math.max(0,Math.abs(this.speed)-drag*dt);
    else this.speed=T.MathUtils.clamp(this.speed+gas*dt*6,-8,29);
    if(!w.isOnRoad(pos.x,pos.z) && this.speed>9) this.speed=Math.max(9,this.speed-14*dt);
    this.steer=T.MathUtils.damp(this.steer,down('left')-down('right'),7,dt);
    const steps=Math.max(1,Math.ceil(Math.abs(this.speed*dt)/.34));
    for(let i=0;i<steps;i++) {
      const ds=this.speed*dt/steps;
      const yaw=this.yaw+ds*this.steer*.23/(1+Math.abs(this.speed)*.105);
      const x=pos.x-ds*Math.sin(yaw),z=pos.z-ds*Math.cos(yaw);
      if(!this.clear(x,z,yaw)) {this.speed=0;break;}
      this.yaw=yaw;
      pos.set(x,w.sampleHeight(x,z),z);
    }
    Object.assign(this.current,{x:pos.x,z:pos.z,yaw:this.yaw});
    this.root.position.copy(pos);
    this.root.position.y+=.045;
    const sx=Math.sin(this.yaw),cz=Math.cos(this.yaw);
    const height=d=>w.sampleHeight(pos.x-d*sx,pos.z-d*cz);
    this.root.rotation.set(Math.atan2(height(1.35)-height(-1.35),2.7),this.yaw,-this.steer*this.speed*.002,'YXZ');
    this.rear.emissiveIntensity=brake||slowing?3:.28;
    for(const {wheel,axle} of this.wheels) {
      wheel.rotation.x-=this.speed*dt/.346;
      if(axle.position.z<0) axle.rotation.y=this.steer*.43;
    }
    p.humanoid.group.position.copy(pos);
    p.humanoid.group.rotation.y=this.yaw;
    p.humanoid.group.visible=false;
    p.updateLook(dt);
    const delta=this.yaw-p.camYaw;
    p.camYaw+=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-dt*5));
    const hood=p.cameraMode==='first';
    const dist=hood?-.85:6.6+Math.abs(this.speed)*.055;
    const x=pos.x+Math.sin(p.camYaw)*dist,z=pos.z+Math.cos(p.camYaw)*dist;
    const y=hood?pos.y+1.55:Math.max(w.sampleHeight(x,z)+.8,pos.y+1.24+dist*Math.sin(Math.max(.09,p.camPitch)));
    p.camera.position.set(x,y,z);
    p.camera.lookAt(pos.x-5*Math.sin(p.camYaw),pos.y+(hood?1.32:.76),pos.z-5*Math.cos(p.camYaw));
    this.meter.hidden=false;
    this.meter.textContent=(this.speed<0?'R':'D')+'   '+Math.round(Math.abs(this.speed)*3.6)+' км/ч';
  }
}
