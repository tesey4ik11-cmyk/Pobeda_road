import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mergeGeometries } from './street-arc.js?v=2026-12-29-31';

// Proportions from ref-041, ref-049 and the public-domain Berillium photograph.
export function resurrectionCathedral() {
  const group=new T.Group(), batches=new Map();
  group.name='Воскресенский собор';
  const mat=(color,roughness=.85,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const wall=mat(0xe4bc79), trim=mat(0xfff8ea), shadow=mat(0x826440);
  const roof=mat(0x315d50,.56,.14), glass=mat(0x172326,.42), wood=mat(0x4c3021);
  const gold=mat(0xf6cb61,.27,.39), copper=mat(0x193e39,.43,.27);
  gold.emissive.set(0x74531c);
  function put(g,m,x,y,z,angle=0) {
    g.rotateY(angle).translate(x,y,z);
    if (!batches.has(m)) batches.set(m,[]);
    batches.get(m).push(g);
  }
  const box=(w,h,d,...args)=>put(new T.BoxGeometry(w,h,d),...args);
  const cylinder=(r,h,m,x,y,z,n=32)=>put(new T.CylinderGeometry(r,r,h,n),m,x,y,z);
  function cross(x,y,z,s) {
    box(.075*s,2.25*s,.075*s,gold,x,y+s,z);
    for(const [w,h,a] of [[1.21,1.58,0],[.66,1.98,0],[.82,.77,-.32]])
      put(new T.BoxGeometry(w*s,.069*s,.07*s).rotateZ(a),gold,x,y+h*s,z);
    put(new T.SphereGeometry(s*.145,12,8),gold,x,y,z);
  }
  // Diamond seams on the metal sheets of the onion domes.
  const tile=document.createElement('canvas');
  tile.width=tile.height=128;
  const c=tile.getContext('2d');
  c.fillStyle='#387468'; c.fillRect(0,0,128,128);
  for(const [color,y] of [['#6b9b84',3],['#132e30',0]]) {
    c.strokeStyle=color;c.lineWidth=3;c.beginPath();
    for(const [x,v] of [[0,64],[64,0],[128,64],[64,128],[0,64]]) c.lineTo(x,v+y);
    c.stroke();
  }
  const map=new T.CanvasTexture(tile);
  map.wrapS=map.wrapT=T.RepeatWrapping;map.repeat.set(18,7);map.colorSpace=T.SRGBColorSpace;
  const scales=mat(0xffffff,.49,.21);scales.map=map;
  function dome(x,y,z,r) {
    const points=[[.69,0],[.82,.12],[.97,.41],[1,.68],[.96,.97],[.8,1.24],[.57,1.43],[.29,1.6],[.12,1.77],[.035,2.12]];
    const path=new T.CatmullRomCurve3(points.map(([a,b])=>new T.Vector3(a*r,b*r,0)));
    put(new T.LatheGeometry(path.getPoints(38).map(p=>new T.Vector2(p.x,p.y)),48),scales,x,y,z);
    cross(x,y+r*2.12,z,r*.55);
  }
  function drum(x,z,r,h) {
    const base=17.7;
    cylinder(r*.72,h,wall,x,base+h/2,z);
    for(const k of [0,.08,.84,.93,1]) cylinder(r*(k===1?.79:.76),.14,trim,x,base+k*h,z);
    for(let i=0;i<16;i++) {
      const a=i*Math.PI/8, dx=Math.sin(a),dz=Math.cos(a);
      if(i%2===0) {
        box(.39,h*.64,.09,trim,x+dx*r*.72,base+h*.465,z+dz*r*.72,a);
        box(.25,h*.56,.1,glass,x+dx*r*.74,base+h*.465,z+dz*r*.74,a);
      } else cylinder(.076,h*.78,trim,x+dx*r*.72,base+h*.46,z+dz*r*.72,8);
      put(new T.TorusGeometry(r*.14,.045,5,12,Math.PI),trim,x+dx*r*.72,base+h*.76,z+dz*r*.72,a);
    }
    dome(x,base+h,z,r);
  }
  box(23,8.4,22,wall,0,4.2,0);
  box(16,9,16,wall,0,13,0);
  for(const [w,h,d,y,m] of [[23.4,.4,22.4,.38,trim],[23.25,.25,22.25,4.46,trim],[23.6,.38,22.6,8.33,trim],[16.4,.26,16.4,9.96,trim],[16.5,.4,16.5,14.61,trim],[16.8,.29,16.8,17.55,copper]])
    box(w,h,d,m,0,y,0);
  put(new T.CylinderGeometry(11.25,16.8,1.15,4).rotateY(Math.PI/4).scale(1,1,.96),roof,0,9.06,0);
  const icon=new T.TextureLoader().load('assets/photos/poi/voskresensky.jpg');
  icon.colorSpace=T.SRGBColorSpace;
  const fresco=mat(0xffffff);fresco.map=icon;
  for(let i=0;i<4;i++) {
    const a=i*Math.PI/2, dx=Math.sin(a),dz=Math.cos(a);
    const loc=(u,y,v)=>[dx*v+dz*u,y,dz*v-dx*u,a];
    const edge=i%2?11.5:11;
    function windowBay(u,y,v,r,h) {
      box(r*2,h,.11,glass,...loc(u,y+h/2,v));
      put(new T.CircleGeometry(r,20,0,Math.PI),glass,...loc(u,y+h,v+.065));
      for(const s of [-1,1]) box(.17,h,.26,trim,...loc(u+s*(r+.09),y+h/2,v+.08));
      for(const b of [.08,.24])put(new T.TorusGeometry(r+b,.095,6,24,Math.PI),trim,...loc(u,y+h,v+.11));
      for(const s of [-.5,0,.5]) box(.046,h+r*.8,.057,shadow,...loc(u+s*r,y+(h+r*.8)/2,v+.15));
      for(const t of [.4,.8,1])box(2*r,.05,.06,shadow,...loc(u,y+t*h,v+.15));
      box(2*r+.55,.16,.34,trim,...loc(u,y,v+.09));
    }
    for(let j=-2;j<=2;j++) windowBay(j*4.3,.44,edge,1.69,1.94);
    for(let j=-4;j<=4;j++) windowBay(j*2.39,5.14,edge,.76,1.78);
    for(let j=-9;j<=9;j++) box(.36,.34,.14,trim,...loc(j*1.14,4.81,edge));
    for(let j=-1;j<=1;j++) {
      const u=j*5.28;
      windowBay(u,10.43,8,.53,2.81);
      box(.61,2.94,.11,roof,...loc(u-.99,11.94,8.06));
      const g=new T.CircleGeometry(2.42,32,0,Math.PI);
      const uv=g.attributes.uv;
      for(let k=0;k<uv.count;k++) uv.setXY(k,(515+(j===-1?1:j)*85+uv.getX(k)*78)/1200,1-(492-(uv.getY(k)-.5)*68)/900);
      put(g,fresco,...loc(u,14.9,8.04));
      put(new T.TorusGeometry(2.49,.12,7,32,Math.PI),wood,...loc(u,14.9,8.12));
    }
    for(const u of [-7.88,-2.64,2.64,7.88]) for(const o of [-.14,.14]) {
      box(.215,4.61,.3,trim,...loc(u+o,12.25,8.02));
      for(const y of [10.26,14.16])box(.3,.22,.39,trim,...loc(u+o,y,8.08));
    }
  }
  drum(0,0,3.18,5.75);
  for(const x of [-4.6,4.6])for(const z of [-4.6,4.6]) drum(x,z,2.31,4.23);
  // Three rounded apses and their standing-seam roofs.
  for(const z of [-5,0,5]) {
    const h=z===0?10:7.8;
    cylinder(2.95,h,wall,10.95,h/2,z);
    cylinder(3.04,.28,trim,10.95,h-.12,z);
    put(new T.ConeGeometry(3.25,1.34,32),roof,10.95,h+.67,z);
    for(const a of [.9,1.57,2.24]) {
      const x=10.95+2.96*Math.sin(a),v=z+2.96*Math.cos(a);
      box(.96,2.67,.17,trim,x,h*.62,v,a);
      box(.57,2.25,.23,glass,x,h*.62,v,a);
    }
  }
  // Front portal facing Sobornaya Street.
  box(5.2,8.25,3,wall,0,4.15,-12.5);
  for(const x of [-2.26,2.26])box(.84,8.3,3.4,trim,x,4.15,-12.57);
  box(3.66,4.15,.22,wood,0,2.12,-14.05);
  for(const x of [-1.25,0,1.25])for(const y of [1.12,3.03])box(1.09,1.65,.18,shadow,x,y,-14.14);
  for(const x of [-.89,.89])put(new T.TorusGeometry(.91,.16,8,28,Math.PI),trim,x,5.21,-14.08);
  for(const sign of [-1,1])put(new T.BoxGeometry(3.59,.23,4).rotateZ(-sign*.51),roof,sign*1.51,9,-12.58);
  const peak=new T.Shape();
  peak.moveTo(-2.7,0);peak.lineTo(0,1.66);peak.lineTo(2.7,0);
  put(new T.ExtrudeGeometry(peak,{depth:3,bevelEnabled:false}),wall,0,8.22,-14);
  // Detached octagonal belfry.
  const bx=-15.43,bz=6;
  cylinder(2.47,12,wall,bx,6,bz,8);
  for(const y of [1,9.6,11.8,15.7])cylinder(2.62,.35,trim,bx,y,bz,8);
  for(let j=0;j<8;j++){
    const a=j*Math.PI/4;
    cylinder(.24,4,trim,bx+2.24*Math.sin(a),13.8,bz+2.24*Math.cos(a),8);
    cylinder(.11,11.5,trim,bx+2.44*Math.sin(a),6,bz+2.44*Math.cos(a),8);
  }
  put(new T.CylinderGeometry(.63,1.12,1.78,24),wood,bx,14.75,bz);
  put(new T.ConeGeometry(2.88,7.3,8),copper,bx,19.5,bz);
  dome(bx,22.65,bz,.63);
  // Public-domain photograph: yellow enclosure, recessed arches, capped piers,
  // broad carriage gate on the street axis. The aperture is open geometry.
  const enclosure=[];
  function obstacle(x,z,w,d) {enclosure.push({x,z,w,d});}
  obstacle(0,0,23,22);
  obstacle(0,-12.5,5.4,3);
  obstacle(12,0,3.8,15.8);
  obstacle(bx,bz,4.8,4.8);
  const pier=(x,z)=>{
    box(.73,3.32,.73,trim,x,1.14,z);
    box(.88,.18,.88,trim,x,2.77,z);
    put(new T.CylinderGeometry(.31,.71,.3,4).rotateY(Math.PI/4),roof,x,3,z);
    box(.46,.29,.46,trim,x,3.22,z);
    box(.59,.09,.59,roof,x,3.4,z);
  };
  function span(x,z,length,angle,count) {
    const s=Math.sin(angle), c=Math.cos(angle);
    const at=(u,y,v)=>[x+c*u+s*v,y,z-s*u+c*v,angle];
    obstacle(x,z,Math.abs(c)*length+.55,Math.abs(s)*length+.55);
    box(length,4.3,.46,wall,...at(0,.15,0));
    box(length,.35,.58,trim,...at(0,.31,0));
    box(length,.19,.63,trim,...at(0,2.23,0));
    for(const side of [-1,1]) {
      put(new T.BoxGeometry(length,.11,.46).rotateX(.45*side),roof,...at(0,2.43,.2*side));
    }
    const step=length/count;
    for(let i=0;i<count;i++){
      const u=(i+.5)*step-length/2;
      for(const side of [-1,1]) {
        put(new T.TorusGeometry(step*.427,.087,6,24,Math.PI).scale(1,1.32/(step*.427),1),trim,...at(u,.57,.239*side));
        box(.17,1.9,.13,trim,...at(u-step/2,1.35,.245*side));
      }
      if(i%3===0) {
        const [px,,pz]=at(u-step/2,0,0);
        pier(px,pz);
      }
    }
  }
  span(-12.4,-21,17.2,Math.PI,5);
  span(12.4,-21,17.2,Math.PI,5);
  span(0,18,42,0,12);
  for(const s of [-1,1]) {
    span(21*s,-1.5,39,s*Math.PI/2,11);
    pier(s*21,-21);pier(s*21,18);
    obstacle(3.21*s,-21,1.74,2.35);
    box(1.74,7.2,2.35,trim,3.21*s,1.57,-21);
    box(1.48,4.75,2.47,wall,3.21*s,2.66,-21);
    box(1.98,.31,2.72,trim,3.21*s,5.2,-21);
    box(2.07,.15,2.84,roof,3.21*s,5.44,-21);
    for(let i=0;i<7;i++)box(.83,.095,2.56,trim,2.69*s,.48+i*.46,-21);
  }
  const arch=new T.Shape();
  arch.moveTo(-2.39,3.23);arch.absarc(0,3.23,2.39,Math.PI,0,true);
  arch.lineTo(2.39,6.65);arch.lineTo(-2.39,6.65);arch.closePath();
  put(new T.ExtrudeGeometry(arch,{depth:2.35,bevelEnabled:false}),wall,0,0,-22.18);
  for(let i=0;i<23;i++){
    const a=(i+.5)*Math.PI/23;
    put(new T.BoxGeometry(.61,.305,2.56).rotateZ(a),trim,2.69*Math.cos(a),3.23+2.69*Math.sin(a),-21);
  }
  box(5.15,.22,2.64,trim,0,6.69,-21);
  box(5.34,.16,2.83,roof,0,6.88,-21);
  box(1.1,1.14,1.13,wall,0,7.49,-21);
  put(new T.ConeGeometry(1.08,.88,4).rotateY(Math.PI/4),roof,0,8.48,-21);
  dome(0,8.84,-21,.39);
  const paving=new T.TextureLoader().load('assets/textures/sidewalk.jpg');
  paving.colorSpace=T.SRGBColorSpace;paving.wrapS=paving.wrapT=T.RepeatWrapping;paving.repeat.set(2,7);
  const stone=mat(0xe4ddca);stone.map=paving;
  box(4.63,.18,12.4,stone,0,.052,-20.4);
  box(5.2,.23,1.21,trim,0,.14,-14.72);
  for(let i=0;i<4;i++) {
    const x=(i-1.5)*.8;
    box(.72,2.95,.13,wood,x,1.69,-14.26);
    for(const y of [.95,2.39])box(.56,1.19,.1,shadow,x,y,-14.34);
  }
  box(4.45,.21,.6,trim,0,4.36,-14.12);
  group.add(cathedralTrees());
  const facadeTexture=new T.TextureLoader().load('assets/textures/photo_plaster.jpg');
  facadeTexture.wrapS=facadeTexture.wrapT=T.RepeatWrapping;
  facadeTexture.repeat.set(3,2);
  wall.bumpMap=trim.bumpMap=facadeTexture;
  wall.bumpScale=.065;trim.bumpScale=.03;
  const plate=document.createElement('canvas');
  plate.width=512;plate.height=136;
  const pen=plate.getContext('2d');
  pen.fillStyle='#153654';pen.fillRect(0,0,512,136);
  pen.strokeStyle='#eee8d7';pen.lineWidth=5;pen.strokeRect(6,6,500,124);
  pen.fillStyle='#fff';pen.font='bold 46px Arial';pen.fillText('СОБОРНАЯ',22,76);
  pen.font='26px Arial';pen.fillText('УЛИЦА',102,110);
  pen.font='bold 66px Arial';pen.fillText('13А',357,92);
  const plateMap=new T.CanvasTexture(plate);plateMap.colorSpace=T.SRGBColorSpace;
  const plateMat=mat(0xffffff);plateMat.map=plateMap;
  put(new T.PlaneGeometry(2.46,.65),plateMat,6.1,1.52,-21.42,Math.PI);
  group.userData.enclosure=enclosure;
  for(const [material,geos] of batches) {
    const mesh=new T.Mesh(mergeGeometries(geos),material);
    if(material===roof||material===copper)mesh.userData.seasonRole='roof';
    mesh.castShadow=mesh.receiveShadow=true;
    group.add(mesh);
  }
  return group;
}

// Mature trees flanking the cathedral. Branches carry clusters of cutout leaves.
function cathedralTrees() {
  const trees=new T.Group();
  const branches=[],sprays=[];
  let seed=384;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  for(let i=0;i<720;i++) {
    const a=rand()*Math.PI*2,r=112*Math.sqrt(rand());
    const x=128+r*Math.cos(a),y=128+r*Math.sin(a);
    ctx.fillStyle=['#344b20','#658232','#526b27','#779239','#91a34c'][i%5];
    ctx.beginPath();ctx.ellipse(x,y,4+rand()*9,3+rand()*3,rand()*3.14,0,Math.PI*2);ctx.fill();
  }
  const leaves=new T.CanvasTexture(canvas);leaves.colorSpace=T.SRGBColorSpace;
  function branch(a,b,r) {
    const delta=b.clone().sub(a);
    const geo=new T.CylinderGeometry(r*.55,r,delta.length(),7);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize()));
    geo.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);
    branches.push(geo);
  }
  for(const [x,z,height] of [[17,-17,13],[18,-9,10],[-18,-14,8],[-17,14,10],[14,14,9]]) {
    branch(new T.Vector3(x,0,z),new T.Vector3(x,height*.87,z),height*.029);
    for(let i=0;i<23;i++){
      const angle=i*2.4+rand()*.32,t=i/23,reach=(.16+rand()*.18)*height*Math.sqrt(1-t);
      const base=new T.Vector3(x,height*(.23+t*.56),z);
      const end=new T.Vector3(x+Math.sin(angle)*reach,height*(.5+t*.48),z+Math.cos(angle)*reach);
      branch(base,end,.119*(1-.66*t));
      for(let j=0;j<7;j++){
        const tip=end.clone().add(new T.Vector3(rand()*2.5-1.25,rand()*2.1-.55,rand()*2.5-1.25));
        branch(end,tip,.037);
        for(let l=0;l<3;l++){
          const size=height*(.135+rand()*.116);
          const geo=new T.PlaneGeometry(size,size);
          geo.rotateX(rand()*2.4-1.2).rotateY(l*1.05+angle).rotateZ(rand()*.7);
          geo.translate(tip.x,tip.y,tip.z);sprays.push(geo);
        }
      }
    }
  }
  trees.add(new T.Mesh(mergeGeometries(branches),new T.MeshStandardMaterial({color:0x574636})));
  const crown=new T.Mesh(mergeGeometries(sprays),new T.MeshLambertMaterial({map:leaves,alphaTest:.47,side:T.DoubleSide}));
  crown.userData.seasonRole='deciduous';trees.add(crown);
  return trees;
}
