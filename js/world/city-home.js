import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import {makeCityInterior} from './city-interiors.js?v=2026-12-29-31';

export class CityHome {
  constructor(game){this.game=game;this.inside=false;this.cache=new Map();this.streetAngle=0;}
  approach(){}
  enter(kind='property'){
    if(this.inside)return false;
    const g=this.game,style=g.state.economy.property?.style||0,decor=g.state.economy.decor;
    const key=kind+':'+style+':'+decor;
    if(!this.cache.has(key))this.cache.set(key,makeCityInterior(kind,style,decor));
    this.room=this.cache.get(key);this.kind=kind;this.inside=true;this.dance=false;
    this.x=this.room.spawn.x;this.z=this.room.spawn.z;this.yaw=0;this.pitch=0;
    this.outside={x:g.player.position.x,z:g.player.position.z,yaw:g.player.camYaw};
    g.input.resetTouch();g.input.keys.clear();g.input.mouseDelta.x=g.input.mouseDelta.y=0;g.releasePointer();
    g.player.humanoid.group.visible=false;g.hud.setPrompt(null);document.body.classList.add('at-city-interior');
    if(['dealer','tuning','cafe'].includes(kind))g.showVenue(kind);
    return true;
  }
  atExit(){return this.inside&&Math.hypot(this.x-this.room.exit.x,this.z-this.room.exit.z)<1.2;}
  interact(){
    if(this.atExit()){this.leave();return;}
    if(this.kind==='club'&&Math.abs(this.x)<3.2&&this.z<2&&this.z>-3.2){this.dance=!this.dance;return;}
    if(['dealer','tuning','cafe'].includes(this.kind))this.game.showVenue(this.kind);
  }
  clear(x,z){return !this.room.obstacles.some(o=>Math.abs(x-o.x)<o.w/2+.24&&Math.abs(z-o.z)<o.d/2+.24);}
  update(dt){
    const g=this.game,i=g.input;
    this.yaw-=i.mouseDelta.x*.0024;this.pitch=T.MathUtils.clamp(this.pitch-i.mouseDelta.y*.0024,-1.3,1.3);
    i.mouseDelta.x=i.mouseDelta.y=0;
    const f=i.axis('forward')-i.axis('back'),r=i.axis('right')-i.axis('left'),
      speed=i.isDown('run')?3.2:1.9,steps=Math.max(1,Math.ceil(dt*speed/.12)),step=dt*speed/steps/Math.max(1,Math.hypot(f,r));
    const dx=step*(-Math.sin(this.yaw)*f+Math.cos(this.yaw)*r),dz=step*(-Math.cos(this.yaw)*f-Math.sin(this.yaw)*r);
    for(let n=0;n<steps;n++){if(this.clear(this.x+dx,this.z))this.x+=dx;if(this.clear(this.x,this.z+dz))this.z+=dz;}
    const dancing=this.kind==='club'&&Math.abs(this.x)<3.3&&this.z<2&&this.z>-3.3;
    g.hud.setPrompt(this.atExit()?{label:'выйти на улицу'}:dancing?{label:this.dance?'остановить танец':'танцевать'}:
      ['dealer','tuning','cafe'].includes(this.kind)?{label:'открыть меню'}:null);
    if(!dancing)this.dance=false;
    if(this.room.lights.length){const t=g.state.playTime;
      this.room.lights.forEach((l,n)=>{l.color.setHSL((t*.075+n*.4)%1,.76,.58);l.intensity=27+8*Math.sin(t*3+n);});}
  }
  render(){
    const {player,pipeline}=this.game,cam=this.cam??=new T.PerspectiveCamera(74,1,.04,100);
    if(cam.aspect!==player.camera.aspect){cam.aspect=player.camera.aspect;cam.updateProjectionMatrix();}
    const bob=this.dance?Math.sin(this.game.state.playTime*8)*.055:0;
    cam.position.set(this.x,1.57+bob,this.z);cam.rotation.set(this.pitch,this.yaw,0,'YXZ');
    pipeline.render(this.room.scene,cam);
  }
  leave(){
    if(!this.inside)return;const g=this.game,p=this.outside;
    this.inside=false;this.dance=false;g.input.resetTouch();g.input.keys.clear();
    document.body.classList.remove('at-city-interior');g.player.spawn(p.x,p.z,p.yaw);
    g.player.humanoid.group.visible=g.player.cameraMode!=='first';g.hud.setPrompt(null);g.save();
  }
}
