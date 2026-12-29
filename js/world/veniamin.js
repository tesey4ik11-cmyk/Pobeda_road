import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mergeGeometries } from './street-arc.js?v=2026-12-29-31';

// Моторостроителей, 74. Ось X направлена от звонницы к алтарю.
// План и восточный фасад — Яндекс, 57.86165,39.50958. Запад — sobory.ru/photo/377861.
const X=-1123,Z=715, pi=Math.PI;
export function locateChurch(city){
  const b=city.buildings?.find(v=>v.hn==='74' && /моторостроител/i.test(v.st));
  if(b){
    b.veniamin=true;
    // На панораме перед оградой открытый газон и навесы южнее дорожки.
    const old=city.buildings.find(o=>!o.hn && o.p?.[0]?.[0]===-1075 && o.p[0][1]===700.7);
    if(old){
      old.veniamin=true;
      old.p=[[-1081,727],[-1079,727],[-1079,732],[-1081,732]];
    }
    city.trees=city.trees?.filter(([x,z])=>x!==-1070 || z!==696);
    b.p=[[-11,-2.7],[-7,-2.7],[-7,-5.7],[14,-5.7],[17,-4.8],[19,-3],[20,0],[19,3],[17,4.8],[14,5.7],[-7,5.7],[-7,2.7],[-11,2.7]].map(([x,z])=>[X+x,Z+z]);
  }
  return b;
}

function masonry(){
  const c=document.createElement('canvas');
  c.width=c.height=512;
  const g=c.getContext('2d');
  g.fillStyle='#bc9580';g.fillRect(0,0,512,512);
  for(let j=0;j<32;j++)for(let i=-1;i<10;i++){
    const l=48+5*Math.sin(i*37+j*18.7);
    g.fillStyle='hsl('+(17+3*Math.sin(i+j*8))+' 48% '+l+'%)';
    g.fillRect(i*51.2+(j%2)*25.6,j*16,49.5,14.4);
  }
  const map=new T.CanvasTexture(c);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return map;
}

export function buildChurch(terrain,colliders,y){
  const group=new T.Group();
  group.name='Храм Вениамина — Моторостроителей, 74';
  group.position.set(X,y,Z);
  const ground=(x,z)=>terrain.meshHeightAt(X+x,Z+z)-y;
  const batches=new Map(),brick='brick',edge=0x9c5037,trim=0xd38a5d,roof=0x444752,
    base=0x903f32,dark=0x251e20,gold=0xd8ad62,iron=0x883b32;
  function put(g,c,x,h,z,a=0,tilt=0){
    if(c===brick){
      const {position:p,normal:n,uv}=g.attributes;
      for(let i=0;i<p.count;i++){
        const u=Math.abs(n.getX(i))>.7?p.getZ(i):p.getX(i);
        uv.setXY(i,u/2.65,(p.getY(i)+h)/2.65);
      }
    }
    g.rotateZ(tilt).rotateY(a).translate(x,h,z);
    if(!batches.has(c))batches.set(c,[]);
    batches.get(c).push(g);
  }
  const box=(c,x,h,z,w,t,d,a=0,r=0)=>put(new T.BoxGeometry(w,t,d),c,x,h,z,a,r);
  const round=(c,x,h,z,r,t,top=r)=>put(new T.CylinderGeometry(top,r,t,32),c,x,h,z);
  function block(x,z,w,d,a=0,height=3){
    const polygon=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>[
      X+x+u*w/2*Math.cos(a)+v*d/2*Math.sin(a),Z+z+v*d/2*Math.cos(a)-u*w/2*Math.sin(a)]);
    const xs=polygon.map(p=>p[0]),zs=polygon.map(p=>p[1]);
    colliders.push({polygon,bounds:{minX:Math.min(...xs),maxX:Math.max(...xs),minZ:Math.min(...zs),maxZ:Math.max(...zs)},padY:y,topY:y+height,floors:1});
  }
  function arch(x,h,z,a,r,c,width=.16){
    for(let i=0;i<16;i++){
      const b=pi*(i+.5)/16,u=r*Math.cos(b);
      box(c,x+u*Math.cos(a),h+r*Math.sin(b),z-u*Math.sin(a),r*.21,width,.24,a,b-pi/2);
    }
  }
  function windowAt(x,z,a,h=3.1,t=2.24,r=.51){
    const panel=(c,u,v,w,l,d)=>box(c,x+u*Math.cos(a),v,z-u*Math.sin(a),w,l,d,a);
    panel(dark,0,h+t/2,2*r,t,.14);
    put(new T.CylinderGeometry(r,r,.13,24).rotateX(pi/2),dark,x,h+t,z,a);
    arch(x,h+t,z,a,r+.11,edge,.24);
    arch(x,h+t,z,a,r+.28,trim,.09);
    for(const s of [-1,1])panel(edge,s*(r+.1),h+t/2,.17,t,.22);
    panel(roof,0,h,2*r+.55,.13,.39);
    panel(0x816451,0,h+(t+r)/2,.05,t+r,.19);
    for(const v of [.47,1])panel(0x816451,0,h+t*v,r*2,.05,.19);
  }
  function dome(x,z,h,k){
    round(brick,x,h+1.6*k,z,1.08*k,3.2*k);
    for(const v of [0,.24,2.85,3.14])round(edge,x,h+v*k,z,1.23*k,.15*k);
    const profile=[[1.19,3.2],[1.27,3.53],[1.6,4.03],[1.69,4.5],[1.6,4.98],[1.3,5.48],[.76,6.03],[.22,6.68],[.07,7.23]];
    put(new T.LatheGeometry(profile.map(([r,v])=>new T.Vector2(r*k,v*k)),32),0x212431,x,h,z);
    round(gold,x,h+7.86*k,z,.054*k,2.24*k);
    for(const [v,w,r] of [[8.62,.65,0],[8.02,1.34,0],[7.44,.78,-.32]])
      box(gold,x,h+v*k,z,w*k,.086*k,.085*k,1.05,r);
  }
  // Трапезная, четверик, притвор.
  for(const [x,w,d,t] of [[-2.85,8.5,10.8,8.3],[7.8,12.8,11.4,13.2],[-9.1,5.2,5.4,11.4]]){
    block(x,0,w,d,0,t);
    box(brick,x,t/2,0,w,t,d);
    box(base,x,.76,0,w+.12,2.6,d+.12);
    for(const [v,c] of [[2.04,edge],[2.28,trim],[2.4,roof],[t-.45,edge],[t-.17,trim],[t,roof]])
      box(c,x,v,0,w+.4,.14,d+.4);
    if(t>12)put(new T.CylinderGeometry(2.6,8.45,3.3,4).rotateY(pi/4).scale(1.11,1,1),roof,x,t+1.65,0);
    else if(t<10)for(const s of [-1,1])box(roof,x,9.21,s*2.85,6.12,.18,w+.32,pi/2,s*.32);
  }
  for(const s of [-1,1]){
    for(const x of [-5.1,-.95,3.5,7.8,12.1]){
      const z=s*(x<0?5.43:5.73);
      windowAt(x,z,0);
      box(dark,x,1,z+s*.05,.75,.52,.12);
      if(x>0){
        if(x===7.8)windowAt(x,z,0,8.15,2.45,.65);
        else box(trim,x,9.6,z,1.1,1.85,.13);
        arch(x,11.19,z,0,1.84,edge,.28);
        for(const q of [-1,1])box(roof,x+q,13.22,z,2.7,.2,.77,0,-q*.67);
      }
      for(let j=-4;j<=4;j++)box(trim,x+j*.4,7.08,z,.19,1.05,.17);
    }
    for(const x of [-7,-2.9,1.57,5.66,9.94,14]){
      const h=x<0?8.2:12.8;
      box(brick,x,h/2,s*(x<0?5.43:5.73),.41,h,.39);
    }
    for(const x of [3.2,12.4])dome(x,s*4.25,13.65,.71);
  }
  dome(7.8,0,16.3,1.18);
  // Полукруглая апсида, обращённая к улице.
  round(brick,14.2,4.46,0,5.69,8.92);
  round(base,14.2,.77,0,5.76,2.6);
  for(const v of [2.05,2.32,7.44,8.67,8.91])round(v===8.91?roof:edge,14.2,v,0,5.92,.17);
  for(let i=-18;i<=18;i++){
    const a=pi*i/36;
    box(trim,14.2+5.73*Math.cos(a),8.06,5.73*Math.sin(a),.18,1.06,.22,pi/2-a);
    if(i%8===0)windowAt(14.2+5.7*Math.cos(a),5.7*Math.sin(a),pi/2-a);
    if(Math.abs(i)===6)box(dark,14.2+5.77*Math.cos(a),1,5.77*Math.sin(a),.58,.51,.15,pi/2-a);
  }
  for(const [h,r,t,u] of [[9.45,6,1.02,5.2],[10.45,5.2,1,3.6],[11.3,3.6,.7,.08]])
    round(roof,14.2,h,0,r,t,u);
  // Сквозные арки звонницы.
  for(const s of [-1,1]){
    for(const q of [-1,1])box(brick,-9.1+s*2.08,13.1,q*2.08,1.1,4,1.1);
    arch(-9.1,14,s*2.08,0,2.04,edge,1.06);
    arch(-9.1+s*2.08,14,0,pi/2,2.04,edge,1.06);
    for(const q of [-1,1]){
      box(roof,-9.1+q*1.35,16.1,s*2.11,3.55,.18,1.4,0,-q*.61);
      box(roof,-9.1+s*2.11,16.1,-q*1.35,3.55,.18,1.4,pi/2,-q*.61);
    }
  }
  box(roof,-9.1,15,0,4.6,.22,.33);
  round(0x886538,-9.1,14,0,1,1.95,.36);
  round(gold,-9.1,13,0,1.08,.16);
  box(roof,-9.1,16.49,0,3.9,.75,3.9);
  dome(-9.1,0,16.91,.86);
  windowAt(-11.74,0,pi/2,2.08,2.49,1.68);
  arch(-11.76,8.5,0,pi/2,1.3,edge,.33);
  for(let i=0;i<13;i++){
    const x=-16.6+i*.39,h=(i+1)*.16;
    box(0x99928a,x,h/2,0,.4,h,4.72);
    terrain.walkIndex.add([[x-.2,-2.35],[x+.2,-2.35],[x+.2,2.35],[x-.2,2.35]].map(([u,v])=>[u+X,v+Z]),0,h+y);
    for(const s of [-1,1])box(edge,x,(h+.72)/2,s*2.49,.4,h+.72,.32);
  }
  for(const s of [-1,1])block(-14.25,s*2.49,5,.32);

  // Ограда с проездами, мощение и подход к тротуару.
  function strip(x,z,u,v,w=0){
    const len=Math.hypot(u-x,v-z),a=Math.atan2(z-v,u-x);
    const n=Math.ceil(len/(w?1.1:.155));
    if(!w)block((x+u)/2,(z+v)/2,len,.15,a,1.9);
    for(let i=0;i<=(w?n-1:n);i++){
      const f=(i+(w?.5:0))/n,b=x+(u-x)*f,c=z+(v-z)*f,h=ground(b,c);
      if(w)box(0xbab1a1,b,h-.027,c,len/n+.012,.15,w,a);
      else {
        const post=i%15===0||i===n;
        box(iron,b,h+.95,c,post?.102:.032,post?2.16:1.75,post?.102:.032);
        if(i%15===0&&i<n){
          const l=Math.min(15,n-i)*len/n;
          for(const k of [.31,1.57,1.73])box(iron,b+l*Math.cos(a)/2,h+k,c-l*Math.sin(a)/2,l,.049,.05,a);
        }
      }
    }
  }
  for(const p of [[-23,-16,30,-13.6],[30,-13.6,28,-1.7],[27.4,2.4,25,18.3],[25,18.3,-23,19.5],[-23,19.5,-23,2.6],[-23,-2.6,-23,-16],
    [-26,0,-13,0,6],[19,0,29,0,5],[31,-14,26,21,1.7],[27,6,51,0,1.55],
    [-20,-5,9,-11,1.4],[9,-11,23,-2,1.4],[-20,5,6,12,1.5],[6,12,23,2,1.5],
    [6,12,6,5,4],[10,-6,10,-14,3],[-20,-6,-20,6,6],[22,-3,22,14,1.4],[-18,5,-18,16,1.4]] )strip(...p);
  for(const s of [-1,1]){
    strip(-9,s*6.3,15,s*6.3,1.8);
    strip(15,s*6.3,20,s*4,1.8);
    strip(20,s*4,21,0,1.8);
    strip(-9,s*6.3,-16,s*3,1.8);
  }
  for(const [x,z,w,d] of [[-19.5,-11.5,4.8,6.1],[-21,15,3.55,6],[-10,17,4.6,2.6],[23.36,13.7,3.85,5.75]]){
    const h=ground(x,z);
    block(x,z,w,d);
    for(let j=0;j<17;j++)box(j%2?0x935039:0x80422c,x,h+.16*j,z,w,.18,d);
    for(const s of [-1,1]){
      box(0x782d2c,x+s*w/4,h+3.1,z,w*.62+.24,.16,d+.48,0,-s*.48);
      if(s===1)for(let j=0;j<8;j++)box(0x864532,x,h+2.67+j*w*.031,z,w*(1-j/8),w*.034,d);
      box(0xe4ddcd,x+s*(w/2+.03),h+1.47,z, .13,1.29,1.38);
      for(const q of [-1,1])box(0x374555,x+s*(w/2+.08),h+1.47,z+q*.308,.08,1.08,.54);
    }
    box(dark,x,h+1,z-d/2,.93,2,.15);
  }
  for(let i=0;i<10;i++){
    const x=i<6?15+i*2.35:26.8-(i-6)*.36,z=i<6?-11.6:-9+(i-6)*2,h=ground(x,z);
    for(let j=0;j<3;j++)round(0x36592c,x,h+.75+j*.47,z,.64-j*.11,1.35,.04);
  }
  for(const [x,z] of [[43,14.5],[41,26]]){
    const h=ground(x,z);
    for(const s of [-1,1])for(const q of [-1,1])box(0x916141,x+s*.84,h+1.12,z+q*2.35,.11,2.4,.11);
    box(0x823535,x,h+2.35,z,2.28,.15,5.25,0,-.12);
    box(0xb78a58,x+.68,h+.54,z,.45,1.04,4.7);
    box(0x754836,x+.7,h+1.06,z,.75,.11,4.9);
    block(x,z,1.9,4.8);
  }
  strip(-20,0,-31,0,1.7);
  strip(50,.25,53,-.42,1.55);
  const map=masonry();
  for(const [c,parts] of batches){
    const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial(c===brick?{map}:{color:c,roughness:c===roof||c===0x212431?.42:.85}));
    if(c===roof||c===0x212431)mesh.userData.seasonRole='roof';
    mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
  }
  return group;
}
