import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import {OlyaHome,portal,freeAt} from './olya-home.js?v=2026-12-29-28';
import {makeMoto81Flat,PLAN_UNIT,ENTRY} from './moto81-flat.js?v=2026-12-29-28';
import {findMoto81,moto81Layout} from './moto81-layout.js?v=2026-12-29-28';

export class Moto81Home extends OlyaHome {
  constructor(game){
    super(game,{skipPlacement:true});
    const pad=findMoto81(game.world.buildingPads),layout=moto81Layout(pad?.building?.p);
    if(!layout)return;
    this.layout=layout;
    const entry=layout.entries[2];
    this.point=d=>({x:entry.x+layout.nx*d,z:entry.z+layout.nz*d});
    this.start={...this.point(6.7),yaw:layout.angle,name:'Моторостроителей, 81 · подъезд 3'};
    this.nx=-layout.nx;this.nz=-layout.nz;
    this.streetAngle=Math.atan2(-this.nx,-this.nz);
    this.front={...layout.balcony,y:pad.padY+9+1.58};
    const m=this.point(2.35);
    this.marker=portal('Квартира','Моторостроителей, 81   •   Подъезд 3   •   Этаж 4');
    this.marker.position.set(m.x,game.world.sampleHeight(m.x,m.z)+.08,m.z);
    game.scene.add(this.marker);
    this.cam=new T.PerspectiveCamera(76,1,.038,780);
    this.outside=new T.PerspectiveCamera(76,1,.038,780);
  }
  enter(){
    if(!this.marker||this.inside)return;
    const g=this.game;
    this.flat??=makeMoto81Flat();
    this.inside=true;this.x=ENTRY.x;this.z=ENTRY.z-64;this.yaw=.04;this.pitch=-.1;
    this.marker.visible=false;g.input.resetTouch();g.input.keys.clear();
    g.input.mouseDelta.x=g.input.mouseDelta.y=0;
    g.hud.setPrompt(null);g.driving.updateHint(false);
    document.body.classList.add('at-olya');
    g.hud.toast('Моторостроителей, 81 · 4 этаж · балкон во двор');
    const landing=this.point(4.2);
    g.player.spawn(landing.x,landing.z,this.layout.angle+Math.PI);
    g.player.humanoid.group.visible=false;
    g.world.traffic?.focusStreet?.('улица В.В.Терешковой',this.front);
    // Use the mapped footways visible from the loggia.
    const points=(g.world.ambientRoadPoints||[]).filter(([x,z])=>{
      const dx=x-this.front.x,dz=z-this.front.z;
      const along=dx*this.layout.ux+dz*this.layout.uz,out=dx*this.nx+dz*this.nz;
      return out>10&&out<42&&Math.abs(along)<29&&g.world.isWalkable(x,z);
    }).sort(([x,z],[u,v])=>Math.hypot(x-this.front.x,z-this.front.z)-Math.hypot(u-this.front.x,v-this.front.z));
    const chosen=[];
    for(const point of points){
      if(chosen.length>=4)break;
      if(chosen.every(([x,z])=>Math.hypot(x-point[0],z-point[1])>5))chosen.push(point);
    }
    for(const [j,[x,z]] of chosen.entries()){
      const npc=g.world.ambientWalkers?.[j];if(!npc||npc.talking)continue;
      const sign=j%2?1:-1;
      npc.position.set(x,g.world.sampleHeight(x,z),z);
      npc.anchor={x,z};npc.target={x:x+sign*this.layout.ux*6,z:z+sign*this.layout.uz*6};
      npc.state='walk';npc.timer=11;npc.stream.fade=1;npc.group.visible=true;npc.group.scale.setScalar(1);
    }
    g.save();
  }
  atExit(){return Math.abs(this.x-ENTRY.x)<72 && this.z>ENTRY.z-62;}
  update(dt){
    const g=this.game,i=g.input;
    this.yaw-=i.mouseDelta.x*.0024;
    this.pitch=T.MathUtils.clamp(this.pitch-i.mouseDelta.y*.0024,-1.45,1.3);
    i.mouseDelta.x=i.mouseDelta.y=0;
    const f=i.axis('forward')-i.axis('back'),r=i.axis('right')-i.axis('left');
    const speed=i.isDown('run')?2.55:1.55;
    const steps=Math.max(1,Math.ceil(dt*speed*PLAN_UNIT/7));
    const dist=dt*PLAN_UNIT*speed/steps/Math.max(1,Math.hypot(f,r));
    const dx=dist*(-Math.sin(this.yaw)*f+Math.cos(this.yaw)*r);
    const dz=dist*(-Math.cos(this.yaw)*f-Math.sin(this.yaw)*r);
    for(let n=0;n<steps;n++){
      if(freeAt(this.flat.obstacles,this.x+dx,this.z,25))this.x+=dx;
      if(freeAt(this.flat.obstacles,this.x,this.z+dz,25))this.z+=dz;
    }
    if(this.z>ENTRY.z-43&&this.atExit()){this.leave();return;}
    g.hud.setPrompt(this.atExit()?{label:'Выйти во двор'}:null);
  }
  leave(){
    if(!this.inside)return;
    const g=this.game;
    this.inside=false;g.input.resetTouch();g.input.keys.clear();
    g.world.traffic?.focusStreet?.(null);
    document.body.classList.remove('at-olya');
    g.player.humanoid.group.visible=g.player.cameraMode!=='first';
    this.marker.visible=true;g.hud.setPrompt(null);
    g.hud.toast('Моторостроителей, 81 · во дворе');
  }
  render(){
    const {player,pipeline,scene}=this.game;
    for(const c of [this.cam,this.outside]){
      if(c.aspect!==player.camera.aspect){c.aspect=player.camera.aspect;c.updateProjectionMatrix();}
    }
    this.cam.position.set(this.x/PLAN_UNIT,1.58,this.z/PLAN_UNIT);
    this.cam.rotation.set(this.pitch,this.yaw,0,'YXZ');
    const u=(this.x-264)/PLAN_UNIT,v=1.55+Math.max(0,-this.z/PLAN_UNIT);
    this.outside.position.set(this.front.x+this.layout.ux*u+this.nx*v,this.front.y,
      this.front.z+this.layout.uz*u+this.nz*v);
    this.outside.rotation.set(this.pitch,this.streetAngle+this.yaw,0,'YXZ');
    if(Math.cos(this.yaw)<-.88&&this.z>25)pipeline.render(this.flat.scene,this.cam);
    else pipeline.render(scene,this.outside,this.flat.scene,this.cam);
  }
}
