import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import {mergeGeometries} from './street-arc.js?v=2026-12-29-29';

// Plan coordinates are measured from the top left of the apartment outline.
// The bed, doors and kitchen units give a scale of approximately 165 units/m.
export const PLAN_UNIT=165;
export const ENTRY={x:650,z:854};

function finishMap(kind){
  const c=document.createElement('canvas');c.width=c.height=512;
  const g=c.getContext('2d');let seed=71;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const rect=(x,y,w,h,color)=>{g.fillStyle=color;g.fillRect(x,y,w,h);};
  if(kind==='oak'){
    rect(0,0,512,512,'#967352');
    for(let row=0;row<8;row++){
      const shift=row%2?128:0;
      for(let x=-shift;x<512;x+=256){
        const y=row*64;
        rect(x+1,y+1,254,62,'hsl(32 37% '+(59+random()*9)+'%)');
        for(let k=0;k<65;k++){
          const v=y+2+random()*60;
          g.beginPath();g.moveTo(x+2,v);
          g.bezierCurveTo(x+75,v-3,x+160,v+4,x+254,v);
          g.strokeStyle=random()<.5?'#5c351c24':'#fff4d629';
          g.lineWidth=.5+random();g.stroke();
        }
      }
    }
  }else if(kind==='stone'){
    rect(0,0,512,512,'#d0cbc1');
    for(let y=0;y<512;y+=128)for(let x=0;x<512;x+=128){
      rect(x+1,y+1,126,126,'hsl(36 8% '+(80+random()*4)+'%)');
      for(let k=0;k<9;k++){
        g.beginPath();g.moveTo(x,y+random()*128);
        g.lineTo(x+60,y+random()*128);g.lineTo(x+127,y+random()*128);
        g.strokeStyle='#87857b18';g.lineWidth=.7;g.stroke();
      }
    }
  }else if(kind==='fabric'){
    rect(0,0,512,512,'#d6d1c5');
    for(let i=0;i<512;i+=3){rect(i,0,1,512,'#655a491e');rect(0,i,512,1,'#ffffff3b');}
  }else rect(0,0,512,512,'#ece8df');
  for(let i=0;i<22000;i++)rect(random()*512,random()*512,1,1,random()<.5?'#382b1810':'#ffffff21');
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;return map;
}

export function makeMoto81Flat(){
  const scene=new T.Scene(),obstacles=[],groups=new Map();
  scene.name='Моторостроителей, 81 · квартира';
  const wall=0xe6e1d6,white=0xf4eee2,oak='oak',stone='stone',fabric='fabric';
  const dark=0x424641,metal=0xa9aaa4,brass=0xb08a54,teal=0x557772;
  const ceiling=438,unit=PLAN_UNIT;
  function put(g,c,x,y,z,a=0){
    const key=typeof c==='number'?'paint':c;
    if(!groups.has(key))groups.set(key,[]);
    if(key==='paint'){
      const col=new T.Color(c),n=g.attributes.position.count,arr=new Float32Array(n*3);
      for(let j=0;j<n;j++)col.toArray(arr,j*3);
      g.setAttribute('color',new T.BufferAttribute(arr,3));
    }
    groups.get(key).push(g.rotateY(a).translate(x,y,z).scale(1/unit,1/unit,1/unit));
  }
  function box(c,x,y,z,w,h,d,a=0){
    const g=new T.BoxGeometry(w,h,d);
    if(typeof c==='string' && !['glass','light'].includes(c)){
      const {uv,normal}=g.attributes;
      for(let j=0;j<uv.count;j++){
        const u=Math.abs(normal.getX(j))>.5?d:w,v=Math.abs(normal.getY(j))>.5?d:h;
        uv.setXY(j,uv.getX(j)*u/165,uv.getY(j)*v/165);
      }
    }
    put(g,c,x,y,z,a);
  }
  function soft(c,x,y,z,w,h,d,r=8,a=0){
    const g=new T.BoxGeometry(w,h,d,4,4,4),p=g.attributes.position,n=g.attributes.normal;
    r=Math.min(r,w/2,h/2,d/2);
    const v=new T.Vector3(),core=new T.Vector3(),delta=new T.Vector3();
    for(let j=0;j<p.count;j++){
      v.fromBufferAttribute(p,j);
      core.set(T.MathUtils.clamp(v.x,-w/2+r,w/2-r),T.MathUtils.clamp(v.y,-h/2+r,h/2-r),T.MathUtils.clamp(v.z,-d/2+r,d/2-r));
      delta.copy(v).sub(core).normalize();v.copy(core).addScaledVector(delta,r);
      p.setXYZ(j,v.x,v.y,v.z);n.setXYZ(j,delta.x,delta.y,delta.z);
    }
    put(g,c,x,y,z,a);
  }
  const cyl=(c,x,y,z,r,h,top=r)=>put(new T.CylinderGeometry(top,r,h,24),c,x,y,z);
  const ball=(c,x,y,z,w,h,d)=>put(new T.SphereGeometry(1,16,10).scale(w,h,d),c,x,y,z);
  const solid=(x,z,w,d,a=0)=>obstacles.push({x,z,w,d,a});
  function wallLine(x1,z1,x2,z2,c=wall){
    const x=(x1+x2)/2,z=(z1+z2)/2,w=Math.abs(x2-x1)+4,d=Math.abs(z2-z1)+4;
    box(c,x,ceiling/2,z,w,ceiling,d);solid(x,z,w,d);
    box(0xc8c2b5,x,5,z,w+1,10,d+1);
  }
  function frame(x,z,w,side=false){
    for(const s of [-1,1])box(oak,x+(side?0:s*w/2),172,z+(side?s*w/2:0),side?7:4,344,side?4:7);
    box(oak,x,345,z,side?7:w+4,5,side?w+4:7);
  }
  // The living room, bedroom, kitchen and bathroom follow the drawing.
  box(oak,827.5,-3,427,1655,6,854);
  box(stone,1458,0.2,672,394,.6,363);
  box(0xece7df,827.5,ceiling+3,427,1655,6,854);
  box(stone,264,-2,-105,528,5,210);
  box(0xece7df,264,ceiling+3,-105,528,6,210);
  wallLine(0,0,0,854);wallLine(1655,0,1655,854);
  wallLine(0,854,575,854);wallLine(725,854,1655,854);
  frame(650,854,150);solid(650,854,150,5);
  box(dark,650,171,854,146,340,5);
  box(0x69716b,650,171,850,132,325,4);
  box(brass,702,165,846,5,37,8);ball(metal,650,250,846,3,3,2);
  wallLine(528,0,528,615);
  wallLine(528,615,870,615);wallLine(1018,615,1055,615);frame(944,615,148);
  box(oak,872,171,552,4,340,122);solid(872,552,4,122);
  wallLine(1055,0,1055,491);
  wallLine(1055,491,1082,491);wallLine(1232,491,1655,491);
  frame(1157,491,150);
  wallLine(1261,491,1261,620,stone);wallLine(1261,758,1261,854,stone);
  frame(1261,689,138,true);
  box(oak,1320,171,621,117,340,4);solid(1320,621,117,4);
  // Glazed doors and windows all face the courtyard.
  function glazing(x,w,z=0){
    solid(x,z,w,5);
    box(wall,x,43,z,w,86,5);solid(x,z,w,5);
    box(wall,x,416,z,w,44,5);box('glass',x,240,z,w-4,308,.5);
    for(const u of [x-w/2,x,x+w/2])box(white,u,240,z,4,313,7);
    for(const y of [86,391])box(white,x,y,z,w+5,5,9);
    box(white,x,86,z+6,w+8,4,20);
  }
  for(const [x,w] of [[167,310],[790,450],[1275,397],[1585,125]])glazing(x,w);
  for(const [l,r] of [[0,12],[322,350],[502,560],[1020,1074],[1476,1520],[1650,1655]])
    wallLine(l,0,r,0);
  frame(426,0,151);
  box(oak,502,172,78,4,344,155);solid(502,78,4,155);
  box('glass',499,235,78,.5,222,140);box(brass,498,160,20,5,30,4);
  for(const [x,z,w,d,a] of [[264,-210,528,5,0],[0,-105,5,210,0],[528,-105,5,210,0]]){
    solid(x,z,w,d);
    box(0xa6a7a0,x,38,z,w,76,d);
    box('glass',x,255,z,w,350,d);
    if(z===-210){
      for(let i=0;i<=6;i++)box(white,i*88,255,z,4,353,7);
      for(const y of [78,358,430])box(white,x,y,z,w,4,8);
    }else{
      for(const u of [-100,0,100])box(white,x,255,z+u,7,353,4);
      for(const y of [78,358,430])box(white,x,y,z,8,4,d);
    }
  }
  for(const [x,z] of [[37,-171],[79,-172]]){
    cyl(0x86705a,x,22,z,13,39,16);
    for(let j=0;j<6;j++){
      const a=j*2.4;
      ball(0x557845,x+Math.cos(a)*11,53+j*2,z+Math.sin(a)*11,8,14,7);
    }
  }
  // Living room sofa, low table, television cabinet and desk.
  solid(76,273,143,478);
  soft(dark,70,23,273,136,35,476,10);
  soft(teal,19,66,273,38,92,478,12);
  for(const z of [115,273,431]){
    soft(0x6a8680,87,46,z,104,30,151,10);
    soft(teal,37,86,z,34,64,151,12);
  }
  for(const z of [42,504])soft(teal,78,56,z,142,60,31,10);
  for(const z of [91,457])soft(0xb9a98e,63,76,z,48,53,43,13,.12);
  // Framed prints above the sofa.
  for(const z of [163,278,393]){
    box(dark,4.5,238,z,5,121,94);
    box(white,7.3,238,z,1.5,112,85);
    box(0xcbb89b,8.4,238,z,1,87,64);
    box(0x9a745d,9.1,221,z,1,30,61);
    put(new T.CylinderGeometry(13,13,1.2,32).rotateZ(Math.PI/2),0x637b71,9.4,247,z+9);
  }
  box(fabric,300,.8,324,235,1.3,423);
  solid(300,328,96,157);
  for(const z of [264,392])box(dark,300,17,z,68,31,9);
  soft(oak,300,36,328,98,8,160,5);
  cyl(0xd0c4aa,309,42,317,12,4);cyl(white,310,49,316,5,10);
  box(0x786c58,288,42,355,26,4,35,.15);
  cyl(0xd0b899,322,46,285,5,15,7);
  solid(478,279,86,294);
  box(dark,478,8,279,75,15,279);
  soft(oak,478,33,279,84,38,294,4);
  for(let i=0;i<3;i++)box(0xc3a17b,434,34,181+i*98,3,30,94);
  box(dark,510,166,270,5,133,220);
  box(0x243b43,506,167,270,3,121,207);
  solid(76,691,148,308);
  box(oak,71,74,691,142,8,307);
  for(const z of [554,827])box(dark,66,35,z,115,70,6);
  box(dark,34,83,685,30,9,47);box(metal,29,101,685,4,33,4);
  box(dark,29,131,685,5,61,97);box(0x3e5962,33,131,685,3,54,89);
  box(dark,79,80,687,19,3,77);
  solid(223,691,62,68);cyl(metal,223,13,691,27,5);cyl(dark,223,31,691,4,32);
  soft(teal,223,51,691,61,15,62,7);soft(teal,249,83,691,13,57,60,6);
  // Bedroom, bedside table, upholstered bed and wardrobe.
  solid(738,272,340,252);
  // Oak slats behind the bed.
  for(let z=150;z<401;z+=7)box(oak,530.5,139,z,3,277,5);
  soft(dark,738,18,272,339,32,252,9);
  soft(teal,570,61,272,13,118,258,6);
  soft(white,743,40,272,325,25,244,10);
  soft(0x9baca4,774,57,272,261,10,244,5);
  for(const z of [211,333])soft(white,617,65,z,69,21,103,10);
  solid(594,51,125,101);soft(oak,594,44,51,124,80,99,5);
  cyl(brass,594,90,51,12,4);cyl(metal,594,105,51,2,27);cyl(white,594,119,51,15,17,9);
  solid(691,553,326,121);box(oak,691,106,553,326,212,121);
  for(let i=0;i<4;i++){
    box(0xd6c6af,570+i*81,110,616,78,210,3);
    box(brass,597+i*81,110,619,2,32,4);
  }
  box(dark,1049,168,279,5,115,200);box(0x30474d,1045,168,279,2,108,193);
  // Kitchen corner, table, cabinetry, sink and appliances.
  solid(1101,143,89,280);solid(1254,41,306,81);
  soft(teal,1101,41,143,86,70,279,8);
  soft(teal,1254,41,41,305,70,81,8);
  box(dark,1101,12,143,80,22,274);box(dark,1254,12,41,299,22,74);
  for(let i=0;i<3;i++)soft(0x728881,1105,79,54+i*88,79,15,85,6);
  for(let i=0;i<3;i++)soft(0x728881,1170+i*88,79,43,85,15,76,6);
  solid(1297,183,117,165);
  box(dark,1297,38,183,16,72,16);box(dark,1297,38,183,80,5,112);
  soft(oak,1297,80,183,121,8,168,5);
  cyl(white,1297,87,183,14,3);ball(0x9eae61,1297,93,183,10,7,10);
  for(const [x,z] of [[1200,152],[1200,224],[1392,152],[1392,224]]){
    solid(x,z,54,54);
    for(const u of [-19,19])for(const v of [-19,19])box(dark,x+u,21,z+v,3,42,3);
    soft(teal,x,46,z,55,10,55,5);
    const sign=x<1297?-1:1;
    soft(teal,x+sign*25,71,z,8,47,55,4);
  }
  solid(1584,60,139,120);
  soft(0xc9cbc5,1584,103,60,137,206,118,5);
  box(dark,1514,139,60,3,2,115);box(metal,1511,121,101,5,53,4);
  solid(1584,306,141,372);solid(1410,427,209,127);
  box(dark,1584,12,306,133,24,370);box(dark,1410,12,427,207,24,125);
  box(0xa0a69e,1584,47,306,139,67,371);
  box(0xa0a69e,1410,47,427,210,67,126);
  box(0xe1d7c4,1584,85,306,144,7,374);box(0xe1d7c4,1410,85,427,213,7,128);
  for(let i=0;i<5;i++){
    box(white,1512,46,159+i*73,3,65,70);
    box(metal,1509,68,159+i*73,4,3,38);
    box(wall,1631,166,159+i*73,46,112,71);
  }
  box(dark,1581,89,213,104,3,82);
  for(const x of [1553,1609])for(const z of [190,236])cyl(metal,x,92,z,12,2);
  box(dark,1584,45,213,7,51,66);
  box(metal,1583,88,356,83,3,74);box(dark,1583,90,356,68,2,60);
  cyl(metal,1630,104,357,3,32);box(metal,1618,120,357,26,4,4);
  box(metal,1438,89,428,83,3,75);box(dark,1438,91,428,70,2,61);
  // Bathroom fittings and glass screen.
  solid(1505,788,288,126);
  soft(white,1505,30,788,287,59,126,13);
  soft(0xa4b6b5,1505,58,788,246,5,90,12);
  box('glass',1505,157,723,287,185,2);
  solid(1366,542,108,88);
  box(oak,1366,36,542,106,70,86);
  soft(white,1366,76,542,111,12,90,6);
  soft(white,1366,86,542,72,17,59,8);
  cyl(metal,1366,103,509,3,26);
  box(metal,1366,229,500,110,145,4);
  box(0xb9cbc9,1366,229,503,103,138,3);
  solid(1556,558,75,109);
  soft(white,1556,22,558,57,40,87,12);
  soft(white,1556,45,558,68,15,93,7);
  box(white,1556,48,513,71,64,25);
  box(metal,1648,185,650,5,115,39);
  // Hall pull-up bar and a coat shelf.
  box(metal,1170,278,843,121,4,5);
  for(const x of [1115,1225])box(metal,x,278,848,5,6,12);
  box(oak,1111,166,844,77,5,16);
  for(let i=0;i<4;i++)box(brass,1084+i*18,150,835,3,15,6);
  for(const [x,z] of [[264,300],[790,300],[1300,270],[960,723],[1450,660]]){
    cyl(brass,x,422,z,2,32);cyl('light',x,403,z,19,5);
    const lamp=new T.PointLight(0xffe6bc,2.2,4,2);lamp.position.set(x/unit,2.38,z/unit);scene.add(lamp);
  }
  for(const [key,parts] of groups){
    let mat;
    if(key==='paint')mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.72});
    else if(key==='glass')mat=new T.MeshBasicMaterial({color:0xb6d5db,transparent:true,opacity:.09,depthWrite:false,side:T.DoubleSide});
    else if(key==='light')mat=new T.MeshBasicMaterial({color:0xffe4ad});
    else mat=new T.MeshStandardMaterial({map:finishMap(key),roughness:.86});
    scene.add(new T.Mesh(mergeGeometries(parts),mat));
  }
  scene.add(new T.HemisphereLight(0xfff9ef,0xe4d7c2,1.36));
  const sun=new T.DirectionalLight(0xfff3dd,1.3);sun.position.set(-5,8,-9);scene.add(sun);
  return {scene,obstacles};
}
