/** Детали отмеченных дворов. Геометрия участков и источники хранятся в данных. */
import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { applySurface } from '../graphics/materials.js?v=2026-12-29-28';
import { pointInPolygon, polygonBounds } from '../core/utils.js?v=2026-12-29-28';

export function isDetailedCourtyard(x, z, config) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !config) return false;
  return [...(config.regions || []), ...(config.campuses || []).map(c => c.p)]
    .some(p => Array.isArray(p) && p.length >= 3 && pointInPolygon(x, z, p))
    || isCourtyardStructure(x,z,config,2);
}

// Keep tree trunks clear of roofs and play equipment.
export function isCourtyardStructure(x, z, config, margin = 1) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !config) return false;
  for (const s of config.shelters || []) {
    const a=s.angle || 0, dx=x-s.x, dz=z-s.z;
    const u=dx*Math.cos(a)+dz*Math.sin(a), v=-dx*Math.sin(a)+dz*Math.cos(a);
    if (Math.abs(u)<s.w/2+margin && Math.abs(v)<s.d/2+margin) return true;
  }
  for (const p of config.playAreas || []) {
    if (Math.hypot(x-p.x,z-p.z)<3.6+margin) return true;
  }
  return (config.surfaces || []).some(s=>s.kind==='sport' && pointInPolygon(x,z,s.p));
}

// Branches and overlapping leaf sprays for the mature trees in the surveyed yards.
export function buildCourtyardTrees(trees, terrain) {
  const group=new THREE.Group();
  group.name='courtyard-trees';
  if(!trees?.length || !terrain) return group;
  let seed=38127;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  const tips=[];
  ctx.lineCap='round';
  for(let i=0;i<18;i++) {
    const a=rand()*Math.PI*2,r=35+rand()*65;
    const x=128+Math.cos(a)*r,y=124+Math.sin(a)*r;
    tips.push([x,y]);
    ctx.strokeStyle='#665c40';ctx.lineWidth=1+rand()*1.7;
    ctx.beginPath();ctx.moveTo(128,235);ctx.quadraticCurveTo(120,y+30,x,y);ctx.stroke();
  }
  const leaves=['#729044','#809d4e','#96ae59','#637e36','#a6b963','#58773a','#849746'];
  for(let i=0;i<3000;i++) {
    const [tx,ty]=tips[Math.floor(rand()*tips.length)];
    const a=rand()*Math.PI*2,r=Math.sqrt(rand())*(13+rand()*19);
    const x=tx+Math.cos(a)*r,y=ty+Math.sin(a)*r*.83;
    ctx.fillStyle=leaves[Math.floor(rand()*leaves.length)];
    ctx.beginPath();ctx.ellipse(x,y,1.8+rand()*3.2,1.1+rand()*1.5,rand()*Math.PI,0,Math.PI*2);ctx.fill();
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  const wood=[], foliage=[];
  const up=new THREE.Vector3(0,1,0), q=new THREE.Quaternion(), m=new THREE.Matrix4();
  const v=(x,y,z)=>new THREE.Vector3(x,y,z);
  function branch(a,b,r,color) {
    const dir=b.clone().sub(a),len=dir.length();
    q.setFromUnitVectors(up,dir.multiplyScalar(1/len));
    m.compose(a.clone().add(b).multiplyScalar(.5),q,v(r,len,r));
    wood.push([m.clone(),color]);
  }
  function spray(x,y,z,w,h,angle,tilt,color) {
    q.setFromEuler(new THREE.Euler(tilt,angle,(rand()-.5)*.4,'YXZ'));
    m.compose(v(x,y,z),q,v(w,h,1));
    foliage.push([m.clone(),color]);
  }
  for(const t of trees) {
    const s=(Number(t.scale)||1.65)/1.65,x=t.x,z=t.z,y=terrain.meshHeightAt(x,z);
    const leanX=(rand()-.5)*.45*s,leanZ=(rand()-.5)*.45*s;
    const trunkTop=v(x+leanX,y+4.8*s,z+leanZ);
    branch(v(x,y-.12,z),trunkTop,.24*s,rand()<.5?0x65523d:0x594b3b);
    const rot=rand()*Math.PI*2;
    const color=[0xffffff,0xe2e9cc,0xf2e5c4,0xd4e5cf][Math.floor(rand()*4)];
    for(let i=0;i<6;i++) {
      const a=rot+i*Math.PI/3,r=(1.15+rand()*.65)*s;
      const bx=x+Math.cos(a)*r,bz=z+Math.sin(a)*r,by=y+(4.5+rand()*1.35)*s;
      branch(v(x+leanX*.5,y+(2.2+i*.22)*s,z+leanZ*.5),v(bx,by,bz),.095*s,0x64513c);
      spray(bx,by+.15*s,bz,3.0*s,3.2*s,a,.25+rand()*.6,color);
      spray(bx,by+.05*s,bz,2.9*s,3.1*s,a+Math.PI/2,-.25-rand()*.55,color);
      spray(bx,by+.25*s,bz,2.8*s,3.0*s,a+Math.PI/4,.95,color);
    }
    for(let i=0;i<4;i++)
      spray(x+leanX,y+6.05*s,z+leanZ,3.0*s,3.1*s,rot+i*Math.PI/4,.25+i*.27,color);
  }
  function batch(items,geometry,material,name) {
    const mesh=new THREE.InstancedMesh(geometry,material,items.length);
    const color=new THREE.Color();
    items.forEach(([matrix,c],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color.setHex(c));});
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;mesh.computeBoundingSphere();group.add(mesh);
  }
  batch(wood,new THREE.CylinderGeometry(.63,1,1,7),
    new THREE.MeshStandardMaterial({roughness:1}), 'courtyard-tree-branches');
  batch(foliage,new THREE.PlaneGeometry(1,1),new THREE.MeshStandardMaterial({
    map:texture,alphaTest:.32,side:THREE.DoubleSide,roughness:1,
  }), 'courtyard-tree-leaves');
  return group;
}

export function buildCourtyards({ config, terrain } = {}) {
  const group = new THREE.Group();
  group.name = 'courtyards';
  group.userData.barriers = [];
  if (!config || !terrain) return group;
  const barriers = group.userData.barriers;
  const boxes = [], fine = [], cylinders = [];
  const up = new THREE.Vector3(1, 0, 0);
  const mat = new THREE.Matrix4(), pos = new THREE.Vector3(), scale = new THREE.Vector3();
  const quat = new THREE.Quaternion(), euler = new THREE.Euler();
  const vertical = new THREE.Vector3(0,1,0);
  const ground = (x, z) => terrain.meshHeightAt(x, z);
  const local = (x, z, a, u, v) => [
    x + Math.cos(a)*u - Math.sin(a)*v,
    z + Math.sin(a)*u + Math.cos(a)*v,
  ];
  function box(x,y,z,w,h,d,color,angle=0,tilt=0,small=false) {
    euler.set(tilt,-angle,0,'YXZ');
    quat.setFromEuler(euler);
    mat.compose(pos.set(x,y,z),quat,scale.set(w,h,d));
    (small ? fine : boxes).push([mat.clone(),color]);
  }
  function beam(a,b,w,h,color,small=false) {
    const start=new THREE.Vector3(...a), end=new THREE.Vector3(...b);
    const dir=end.clone().sub(start), length=dir.length();
    if (length<.001) return;
    quat.setFromUnitVectors(up,dir.multiplyScalar(1/length));
    mat.compose(pos.copy(start).add(end).multiplyScalar(.5),quat,scale.set(length,h,w));
    (small ? fine : boxes).push([mat.clone(),color]);
  }
  function cyl(x,y,z,r,h,color) {
    quat.identity();
    mat.compose(pos.set(x,y,z),quat,scale.set(r,h,r));
    cylinders.push([mat.clone(),color]);
  }
  function tube(a,b,r,color) {
    const start=new THREE.Vector3(...a), end=new THREE.Vector3(...b);
    const dir=end.clone().sub(start), length=dir.length();
    if(length<.001) return;
    quat.setFromUnitVectors(vertical,dir.multiplyScalar(1/length));
    mat.compose(pos.copy(start).add(end).multiplyScalar(.5),quat,scale.set(r,length,r));
    cylinders.push([mat.clone(),color]);
  }
  function barrier(ax,az,bx,bz,half,height) {
    const len=Math.hypot(bx-ax,bz-az);
    if (len<.06) return;
    const nx=-(bz-az)/len*half, nz=(bx-ax)/len*half;
    const polygon=[[ax+nx,az+nz],[bx+nx,bz+nz],[bx-nx,bz-nz],[ax-nx,az-nz]];
    const ya=ground(ax,az), yb=ground(bx,bz);
    barriers.push({polygon,bounds:polygonBounds(polygon),padY:Math.min(ya,yb)-.1,
      topY:Math.max(ya,yb)+height,floors:1});
  }
  function solid(x,z,w,d,a,height) {
    const polygon=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]]
      .map(([u,v])=>local(x,z,a,u,v));
    const ys=polygon.map(([px,pz])=>ground(px,pz));
    barriers.push({polygon,bounds:polygonBounds(polygon),padY:Math.min(...ys)-.08,
      topY:Math.max(...ys)+height,floors:1});
  }

  // Metal fencing follows mapped runs. Openings are already cut out in the data.
  const posts=new Set();
  function post(x,z,kind) {
    const key=x.toFixed(1)+','+z.toFixed(1);
    if (posts.has(key)) return;
    posts.add(key);
    const y=ground(x,z);
    box(x,y+.10,z,.32,.28,.32,0x77786f);
    box(x,y+.84,z,.15,1.58,.15,kind==='wall'?0xa59c89:0x56655c);
    box(x,y+1.65,z,.20,.09,.20,0x69746b);
  }
  for (const fence of config.fences || []) {
    const p=fence.p || [];
    for (let i=1;i<p.length;i++) {
      const [ax,az]=p[i-1], [bx,bz]=p[i];
      const length=Math.hypot(bx-ax,bz-az);
      if (length<.1) continue;
      const n=Math.max(1,Math.ceil(length/2.5));
      for (let j=0;j<n;j++) {
        const x1=ax+(bx-ax)*j/n, z1=az+(bz-az)*j/n;
        const x2=ax+(bx-ax)*(j+1)/n, z2=az+(bz-az)*(j+1)/n;
        const y1=ground(x1,z1), y2=ground(x2,z2);
        post(x1,z1,fence.kind); post(x2,z2,fence.kind);
        if (fence.kind==='wall' || fence.kind==='hedge') {
          const color=fence.kind==='wall'?0xa29884:0x496b43;
          beam([x1,y1+.74,z1],[x2,y2+.74,z2],fence.kind==='wall'?.20:.48,1.48,color);
        } else {
          beam([x1,y1+.15,z1],[x2,y2+.15,z2],.16,.22,0x777a70);
          for (const h of [.48,1.36]) {
            beam([x1,y1+h,z1],[x2,y2+h,z2],.055,.065,0x46584e,true);
          }
          const pickets=Math.max(1,Math.floor(Math.hypot(x2-x1,z2-z1)/.23));
          for (let k=1;k<pickets;k++) {
            const t=k/pickets, x=x1+(x2-x1)*t, z=z1+(z2-z1)*t;
            const y=y1+(y2-y1)*t;
            box(x,y+.92,z,.033,1.29,.033,0x40574b,0,0,true);
          }
        }
        barrier(x1,z1,x2,z2,fence.kind==='hedge'?.25:.12,1.7);
      }
    }
  }

  function bench(x,z,a) {
    const y=ground(x,z), c=0x9b6940, metal=0x41494a;
    const put=(u,v,h,w,t,d,color,tilt=0)=>{
      const [px,pz]=local(x,z,a,u,v); box(px,y+h,pz,w,t,d,color,a,tilt);
    };
    for (const u of [-.68,.68]) {
      put(u,0,.24,.085,.48,.55,metal);
      put(u,-.22,.65,.075,.72,.075,metal);
    }
    for (let i=0;i<4;i++) put(0,-.22+i*.145,.49,1.85,.075,.12,c);
    for (let i=0;i<3;i++) put(0,-.26,.66+i*.14,1.85,.105,.065,c);
  }
  function bin(x,z) {
    const y=ground(x,z);
    cyl(x,y+.32,z,.23,.62,0x4c5a51);
    cyl(x,y+.64,z,.26,.055,0x303b36);
  }
  function shelter(s,i) {
    const {x,z,w,d}=s, a=s.angle || 0;
    const corners=[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];
    const ys=corners.map(([u,v])=>ground(...local(x,z,a,u,v)));
    const roofY=Math.max(...ys)+2.35;
    const roof=[0x697775,0x875b45,0x61716c,0x738276][i%4];
    for (const [u,v] of corners) {
      const [px,pz]=local(x,z,a,u*.91,v*.89), y=ground(px,pz);
      box(px,y+.09,pz,.42,.18,.42,0x89887b,a);
      box(px,(y+roofY)/2,pz,.16,roofY-y,.16,0x71523a,a);
      solid(px,pz,.2,.2,a,roofY-y);
    }
    // Two pitched roof sheets and a ridge cover.
    const pitch=.21, rise=d*.25*Math.sin(pitch);
    for (const side of [-1,1]) {
      const [px,pz]=local(x,z,a,0,side*d*.245);
      box(px,roofY+rise,pz,w+.65,.14,d*.53,roof,a,side*pitch);
      for (let u=-w/2;u<=w/2;u+=.48) {
        const [rx,rz]=local(x,z,a,u,side*d*.245);
        box(rx,roofY+rise+.075,rz,.035,.035,d*.53,roof,a,side*pitch,true);
      }
      const [ex,ez]=local(x,z,a,0,side*d*.46);
      box(ex,roofY-.08,ez,w+.30,.20,.14,0x71523a,a);
    }
    box(x,roofY+rise*2+.02,z,w+.70,.12,.20,0x53615e,a);
    const [backX,backZ]=local(x,z,a,0,-d*.43);
    const by=ground(backX,backZ);
    for (let n=0;n<5;n++) {
      box(backX,by+.36+n*.24,backZ,w*.91,.15,.085,0x947047,a);
    }
    const [bx,bz]=local(x,z,a,0,-d*.28);
    bench(bx,bz,a);
  }
  (config.shelters || []).forEach(shelter);

  function playGroup(p, index) {
    const {x,z}=p, a=p.angle || 0;
    const at=(u,v)=>local(x,z,a,u,v);
    const put=(u,v,h,w,t,d,c,tilt=0,small=false)=>{
      const [px,pz]=at(u,v); box(px,ground(x,z)+h,pz,w,t,d,c,a,tilt,small);
    };
    const y=ground(x,z);
    const paints=[0x477986,0x548069,0x9b563d,0x5b7195];
    const steel=paints[index%paints.length], accent=[0xc08b43,0x9e573d,0x5a8272][index%3];
    // Timber sandbox or a small roundabout with handrails.
    const su=-2.05, sv=1.15;
    if(index%4!==1) {
      put(su,sv,.12,2.0,.22,2.0,0xc3aa76);
      for (const side of [-1,1]) {
        put(su+side,sv,.19,.16,.32,2.16,0x92663d);
        put(su,sv+side,.19,2.0,.32,.16,0x92663d);
      }
      const [sx,sz]=at(su,sv); solid(sx,sz,2.15,2.15,a,.32);
    } else {
      const [rx,rz]=at(su,sv);
      cyl(rx,ground(rx,rz)+.19,rz,.95,.20,steel);
      cyl(rx,ground(rx,rz)+.54,rz,.10,.65,0x555b58);
      for(let k=0;k<4;k++) {
        const b=k*Math.PI/2, tx=rx+Math.cos(b)*.66, tz=rz+Math.sin(b)*.66;
        tube([rx,ground(rx,rz)+.78,rz],[tx,ground(rx,rz)+.78,tz],.035,accent);
        tube([tx,ground(rx,rz)+.27,tz],[tx,ground(rx,rz)+.78,tz],.035,accent);
      }
      solid(rx,rz,1.9,1.9,a,.8);
    }
    // Slide: raised platform, steps, handrails and inclined chute.
    const slide=at(-.15,-1.15), sy=ground(...slide);
    for (const u of [-.48,.48]) for (const v of [-.45,.45]) {
      put(-.15+u,-1.15+v,.53,.085,1.06,.085,steel);
    }
    put(-.15,-1.15,1.03,1.15,.12,1.15,accent);
    for (let j=0;j<4;j++) put(-.15,-2.0-j*.30,.82-j*.22,.90,.09,.28,0x7d8170);
    for (const u of [-.68,.38]) {
      const [x1,z1]=at(u,-1.55),[x2,z2]=at(u,-3.04);
      tube([x1,y+1.00,z1],[x2,y+.10,z2],.042,steel);
      tube([x1,y+1.68,z1],[x2,y+.71,z2],.035,steel);
      tube([x1,y+1.05,z1],[x1,y+1.68,z1],.035,steel);
      tube([x2,y+.10,z2],[x2,y+.71,z2],.035,steel);
    }
    if(index%3===0) {
      for(const u of [-.62,.32]) for(const v of [-1.62,-.68]) {
        const [px,pz]=at(u,v);
        tube([px,y+1.08,pz],[px,y+2.18,pz],.038,steel);
      }
      for(const side of [-1,1]) {
        const [px,pz]=at(-.15,-1.15+side*.30);
        box(px,y+2.30,pz,1.45,.09,.76,accent,a,side*.30);
      }
    }
    const [cx,cz]=at(-.15,.16);
    box(cx,sy+.60,cz,.85,.085,2.15,0xc08b43,a,.48);
    for (const u of [-.59,.29]) {
      const [x1,z1]=at(u,-.78),[x2,z2]=at(u,1.12);
      tube([x1,sy+1.18,z1],[x2,sy+.17,z2],.045,accent);
    }
    // Two-sided swing frame, suspended seats and chains.
    const cx0=2.0, cv=.1;
    for (const u of [cx0-.93,cx0+.93]) {
      const [tx,tz]=at(u,cv);
      for (const v of [cv-.80,cv+.80]) {
        const [px,pz]=at(u,v);
        tube([px,ground(px,pz),pz],[tx,y+1.95,tz],.048,steel);
      }
    }
    const [sx1,sz1]=at(cx0-1.10,cv),[sx2,sz2]=at(cx0+1.10,cv);
    tube([sx1,y+1.96,sz1],[sx2,y+1.96,sz2],.055,steel);
    for (const u of [cx0-.35,cx0+.35]) {
      const [px,pz]=at(u,cv);
      tube([px,y+1.92,pz],[px,y+.55,pz],.014,0x444b49);
    }
    put(cx0,cv,.54,.91,.09,.36,0x745a42);
    // Physical obstacles remain small enough for players to walk between them.
    solid(slide[0],slide[1],1.2,1.2,a,1.1);
    solid(at(cx0,cv)[0],at(cx0,cv)[1],2.2,1.65,a,2);
  }
  (config.playAreas || []).forEach(playGroup);

  function surface(points, bucket, offset, walk=false) {
    if (!Array.isArray(points) || points.length<3) return;
    const contour=points.map(([x,z])=>new THREE.Vector2(x,z));
    const triangles=THREE.ShapeUtils.triangulateShape(contour,[]);
    const dist=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
    function tri(a,b,c,depth=0) {
      const ds=[dist(a,b),dist(b,c),dist(c,a)];
      const longest=Math.max(...ds);
      if (longest>9 && depth<13) {
        const n=ds.indexOf(longest), v=[a,b,c], p=v[n], q=v[(n+1)%3], r=v[(n+2)%3];
        const mid=[(p[0]+q[0])/2,(p[1]+q[1])/2];
        tri(p,mid,r,depth+1); tri(mid,q,r,depth+1); return;
      }
      const x=(a[0]+b[0]+c[0])/3, z=(a[1]+b[1]+c[1])/3;
      if (terrain.roadIndex?.hit(x,z)) return;
      const cross=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
      if (cross>0) [b,c]=[c,b];
      for (const [px,pz] of [a,b,c]) {
        bucket.positions.push(px,ground(px,pz)+offset,pz);
        bucket.uv.push(px/5,pz/5);
      }
    }
    for (const [a,b,c] of triangles) {
      tri(points[a],points[b],points[c]);
      if(walk) terrain.walkIndex?.add([points[a],points[b],points[c],points[c]],.055);
    }
  }
  const surfaces=Object.fromEntries(['grass','sport','play','path','marking']
    .map(kind=>[kind,{positions:[],uv:[]}]));
  (config.surfaces || []).forEach((s,i)=>{
    if(!surfaces[s.kind]) return;
    const offset=s.kind==='marking'?.08:s.kind==='path'?.055+i*.0002:.055;
    surface(s.p,surfaces[s.kind],offset,s.kind==='path');
  });
  for (const p of config.playAreas || []) {
    const points=[];
    for (let i=0;i<16;i++) {
      const a=i*Math.PI/8;
      points.push(local(p.x,p.z,p.angle || 0,Math.cos(a)*3.55,Math.sin(a)*2.85));
    }
    surface(points,surfaces.play,.065);
  }
  const surfaceColors={grass:0x71894c,sport:0x854d43,play:0xa28b68,
    path:0xb5b3ad,marking:0xc9c6b6};
  let pathTexture;
  for (const [kind,b] of Object.entries(surfaces)) {
    if (!b.positions.length) continue;
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(b.positions,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(b.uv,2));
    g.computeVertexNormals();
    let m=new THREE.MeshStandardMaterial({color:surfaceColors[kind],roughness:1,side:THREE.DoubleSide});
    if(kind==='path') {
      pathTexture=new THREE.TextureLoader().load('assets/textures/photo_asphalt.jpg');
      pathTexture.wrapS=pathTexture.wrapT=THREE.RepeatWrapping;
      pathTexture.colorSpace=THREE.SRGBColorSpace;
      pathTexture.anisotropy=4;
      m.map=pathTexture;
    }
    if(kind!=='marking') m=applySurface(m,kind==='grass'?'grass':'asphalt');
    const mesh=new THREE.Mesh(g,m); mesh.name='courtyard-'+kind; mesh.receiveShadow=true;
    group.add(mesh);
  }
  // Outdoor exercise area seen beside the central crossing.
  for (const s of (config.surfaces || []).filter(s=>s.kind==='sport')) {
    const p=s.p, x=p.reduce((n,q)=>n+q[0],0)/p.length, z=p.reduce((n,q)=>n+q[1],0)/p.length;
    const a=Math.atan2(p[1][1]-p[0][1],p[1][0]-p[0][0]);
    const y=ground(x,z);
    for (const u of [-5,0,5]) {
      const [ax,az]=local(x,z,a,u-1.35,0),[bx,bz]=local(x,z,a,u+1.35,0);
      const ay=ground(ax,az),by=ground(bx,bz),h=u===0?2.3:1.75;
      cyl(ax,ay+h/2,az,.075,h,0x5a6762); cyl(bx,by+h/2,bz,.075,h,0x5a6762);
      beam([ax,ay+h,az],[bx,by+h,bz],.08,.08,0xb6b8ad);
      solid(ax,az,.18,.18,0,h); solid(bx,bz,.18,.18,0,h);
    }
    for (const u of [-7,7]) for (const v of [-3.6,3.6]) {
      const [px,pz]=local(x,z,a,u,v); bench(px,pz,a);
    }
    const [px,pz]=local(x,z,a,8,2); bin(px,pz);
  }

  function instances(items, geometry, material, name, shadow) {
    if (!items.length) return;
    const mesh=new THREE.InstancedMesh(geometry,material,items.length);
    const color=new THREE.Color();
    items.forEach(([matrix,c],i)=>{mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color.setHex(c));});
    mesh.name=name; mesh.castShadow=shadow; mesh.receiveShadow=true;
    mesh.computeBoundingSphere(); group.add(mesh);
  }
  const material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.82});
  instances(boxes,new THREE.BoxGeometry(1,1,1),material,'courtyard-structures',true);
  instances(fine,new THREE.BoxGeometry(1,1,1),material,'courtyard-rails',false);
  instances(cylinders,new THREE.CylinderGeometry(1,1,1,8),material,'courtyard-posts',true);
  return group;
}
