import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import {CARS} from '../content/economy.js?v=2026-12-29-31';
import {ownedCar} from './vehicles.js?v=2026-12-29-31';

export function makeCityInterior(kind,style=0,decor='warm'){
  const scene=new T.Scene(),obstacles=[],lights=[];scene.name=kind;
  const palette={warm:[0xe0cdb1,0x936b47,0x567b72],cool:[0xd9e1e4,0x6d7781,0x477b9a],classic:[0xe4d6c2,0x76513a,0x854d4b]}[decor];
  const [wall,wood,accent]=palette||[0xe0cdb1,0x936b47,0x567b72];
  const sizes={property:[10,8],cafe:[11,8],club:[14,11],dealer:[16,12],tuning:[14,10]};
  const [w,d]=sizes[kind],materials=new Map();
  function mat(c,opts={}){
    if(typeof c==='object')return c;
    const key=c+':'+JSON.stringify(opts);if(!materials.has(key))materials.set(key,new T.MeshStandardMaterial({color:c,roughness:.78,...opts}));
    return materials.get(key);
  }
  function box(c,x,y,z,a,b,e,solid=false,opts={}){
    const o=new T.Mesh(new T.BoxGeometry(a,b,e),mat(c,opts));o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;scene.add(o);
    if(solid)obstacles.push({x,z,w:a,d:e});return o;
  }
  function cylinder(c,x,y,z,r,h,solid=false){
    const o=new T.Mesh(new T.CylinderGeometry(r,r,h,20),mat(c));o.position.set(x,y,z);scene.add(o);
    if(solid)obstacles.push({x,z,w:r*2,d:r*2});return o;
  }
  box(kind==='club'?0x242332:wood,0,-.10,0,w,.2,d);
  box(kind==='club'?0x242332:wall,0,1.55,-d/2,w,3.1,.18,true);
  box(wall,-w/2,1.55,0,.18,3.1,d,true);box(wall,w/2,1.55,0,.18,3.1,d,true);
  for(const s of [-1,1])box(wall,s*(w/4+.4),1.55,d/2,w/2-.8,3.1,.18,true);
  box(wall,0,2.7,d/2,1.6,.8,.18);
  box(0xece7de,0,3.15,0,w+.18,.15,d+.18);
  for(const s of [-1,1])box(wood,s*(w/2-.11),.09,0,.06,.18,d-.2);
  box(wood,0,.09,-d/2+.11,w-.2,.18,.06);
  // Window panes with a view painted on a procedural skyline.
  function windowAt(x,z,rot=0){
    const group=new T.Group();group.position.set(x,1.72,z);group.rotation.y=rot;scene.add(group);
    const c=document.createElement('canvas');c.width=256;c.height=160;const g=c.getContext('2d');
    const grad=g.createLinearGradient(0,0,0,160);grad.addColorStop(0,'#83afd0');grad.addColorStop(.65,'#d7e3de');grad.addColorStop(1,'#697866');g.fillStyle=grad;g.fillRect(0,0,256,160);
    for(let i=0;i<13;i++){const h=15+(i*19+style*7)%37;g.fillStyle=i%2?'#77847e':'#8c958a';g.fillRect(i*21,120-h,19,h+12);}
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
    const pane=new T.Mesh(new T.PlaneGeometry(1.7,1.25),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));group.add(pane);
    for(const u of [-.87,0,.87]){const m=new T.Mesh(new T.BoxGeometry(.045,1.33,.06),mat(0xe6e1d6));m.position.x=u;group.add(m);}
    for(const v of [-.65,.65]){const m=new T.Mesh(new T.BoxGeometry(1.8,.05,.06),mat(0xe6e1d6));m.position.y=v;group.add(m);}
  }
  if(kind==='property'){
    windowAt(-2,-d/2+.11);windowAt(2,-d/2+.11);
    // Two possible room arrangements share a wide doorway.
    const px=style%2?1.2:1.6;
    box(wall,px,1.55,-2.35,.14,3.1,3.3,true);
    box(wall,px,1.55,2.45,.14,3.1,3.1,true);box(wall,px,2.75,.10,.14,.7,1.8);
    box(accent,-1.8,.014,-.8,3.1,.028,2.5);
    box(accent,-3.9,.45,-.8,1.05,.72,2.25,true);box(accent,-4.32,.86,-.8,.24,.68,2.25);
    for(const z of [-1.85,.25])box(accent,-3.9,.72,z,1.05,.37,.22);
    box(wood,-2.1,.42,-.8,.95,.15,.65,true);box(0x303436,.65,1.25,-2.9,.08,.72,1.08,true);
    box(wood,.63,.36,-2.9,.4,.7,1.4,true);
    box(wood,-3.6,.47,2.8,2.1,.91,.72,true);box(0xb9b8ad,-3.6,.96,2.8,2.15,.09,.77);
    box(0x545e5d,-4.1,1.18,2.8,.45,.36,.45);
    box(wood,3.45,.28,-1.65,1.65,.53,2.2,true);box(0xe5dfcf,3.45,.61,-1.65,1.62,.24,2.18);
    box(accent,3.45,.76,-1.12,1.6,.11,1.06);box(0xf0e9d8,3.45,.78,-2.42,1.26,.15,.45);
    box(wood,4.35,.8,2.3,.8,1.6,1.7,true);
  }else if(kind==='cafe'){
    windowAt(-2,-d/2+.11);windowAt(2,-d/2+.11);
    box(wood,0,.55,-2.6,5,1.1,.8,true);box(0xb7b4a9,0,1.13,-2.6,5.1,.1,.9);
    for(const x of [-3.4,0,3.4]){
      cylinder(wood,x,.73,.45,.64,.12,true);cylinder(0x49443a,x,.36,.45,.15,.7);
      for(const z of [-.65,1.55]){box(accent,x,.42,z,.48,.12,.48,true);box(accent,x,.68,z+Math.sign(z-.45)*.19,.48,.5,.09);}
    }
  }else if(kind==='club'){
    box(0x34314a,0,.018,-.5,6,.035,5);
    const colors=[0x8c4ac9,0x32b5bc,0xe66b9c,0x556ce0];
    for(let i=0;i<6;i++)for(let j=0;j<5;j++){
      const m=new T.MeshStandardMaterial({color:colors[(i+j)%4],emissive:colors[(i+j)%4],emissiveIntensity:.7});
      box(m,i-2.5,.045,j-2.5,.93,.045,.93);
    }
    for(const s of [-1,1]){
      box(0x393344,s*5,.43,-1,1,.85,5,true);
      const m=new T.PointLight(colors[s===1?0:1],35,11,2);m.position.set(s*4,2.6,-1);scene.add(m);lights.push(m);
      box(mat(colors[s===1?0:1],{emissive:colors[s===1?0:1],emissiveIntensity:1.7}),s*(w/2-.15),2.6,0,.08,.12,d-1);
    }
    box(0x33303c,0,.6,-d/2+.7,5,1.2,1,true);
  }else{
    box(kind==='tuning'?0x777e81:0xb8b8b2,0,.012,0,w-.5,.024,d-.5);
    const spec=CARS[kind==='tuning'?1:0],car=ownedCar(spec,{kit:kind==='tuning'});
    car.root.position.set(0,.045,-1);car.root.rotation.y=.35;scene.add(car.root);
    obstacles.push({x:0,z:-1,w:3.1,d:5.7});
    box(wood,-w/2+1,.5,1,1.2,1,3,true);box(0x333d43,-w/2+1,1.12,1,.65,.36,.08);
    for(const s of [-1,1])box(0xdac994,s*3,.03,-1,.06,.03,6);
  }
  scene.add(new T.HemisphereLight(0xfff3dd,0x8c8075,kind==='club'?.45:1.5));
  const sun=new T.DirectionalLight(0xffefd7,kind==='club'?.35:2);sun.position.set(-4,7,-4);scene.add(sun);
  if(kind!=='club'){const l=new T.PointLight(0xffdfae,28,12,2);l.position.set(0,2.8,0);scene.add(l);}
  return {scene,obstacles,lights,exit:{x:0,z:d/2-.55},spawn:{x:0,z:d/2-1.3}};
}
