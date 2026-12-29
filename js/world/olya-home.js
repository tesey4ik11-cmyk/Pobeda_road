import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mergeGeometries } from './street-arc.js?v=2026-12-29-31';

// Coordinates follow the supplied drawing. Its doors and furniture set the scale.
const unit=53, ceiling=139, PI=Math.PI;
const wood='walnut',paper='wallpaper',tile='tile',parquet='parquet',rug='rug',linen='linen';
const cream=0xf5ebd6,brass=0xc8994c,mahogany=0x5c3021,black=0x261d1b;
function texture(name){
  const c=document.createElement('canvas'),size=name===rug?1024:512;
  c.width=c.height=size;
  const g=c.getContext('2d');
  let seed=298;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function rect(x,y,w,h,col){g.fillStyle=col;g.fillRect(x,y,w,h);}
  function petal(x,y,w,h,a,col){
    g.beginPath();g.ellipse(x,y,w,h,a,0,PI*2);g.fillStyle=col;g.fill();
  }
  function flower(x,y,r,c1,c2){
    for(let i=0;i<8;i++){
      const a=i*PI/4;
      petal(x+Math.cos(a)*r*.58,y+Math.sin(a)*r*.58,r*.43,r*.2,a,c1);
    }
    petal(x,y,r*.25,r*.25,0,c2);
  }
  if(name==='contact'){
    const a=g.createRadialGradient(256,256,50,256,256,256);
    a.addColorStop(0,'rgba(39,20,10,.65)');a.addColorStop(.64,'rgba(39,20,10,.39)');a.addColorStop(1,'rgba(39,20,10,0)');
    rect(0,0,512,512,a);
  }else if(name==='lace'){
    for(let i=0;i<512;i+=8)rect(i,0,3,512,'#fff9e249');
    for(let y=0;y<512;y+=64)for(let x=0;x<512;x+=64)flower(x+32,y+32,22,'#fff6dfb0','#fffde3');
    for(let i=0;i<512;i+=32)rect(i,0,11,512,'#ffffee1a');
  }else if(name===rug){
    rect(0,0,size,size,'#792021');
    const ivory='#e8bf79',red='#a53626',navy='#272134',mint='#809584';
    const diamond=(x,y,r,col)=>{
      g.save();g.translate(x,y);g.rotate(PI/4);rect(-r,-r,r*2,r*2,col);g.restore();
    };
    for(const [b,h,col] of [[6,6,ivory],[18,30,navy],[55,5,ivory],[65,56,navy],[125,6,ivory],[138,7,navy]]){
      for(let j=0;j<4;j++){
        rect(b,b,1024-b*2,h,col);
        if(h>15)for(let k=b+20;k<1024-b;k+=h)flower(k,b+h/2,h*.46,ivory,red);
        g.translate(1024,0);g.rotate(PI/2);
      }
    }
    for(let y=174;y<900;y+=56)for(let x=174;x<900;x+=56)
      flower(x,y,17,rand()<.5?'#c16940':mint,navy);
    for(const [x,y,r] of [[512,512,225],[242,242,58],[782,242,58],[242,782,58],[782,782,58]]){
      for(const [scale,col] of [[1,ivory],[.94,navy],[.77,mint],[.72,navy],[.57,ivory],[.51,red],[.35,navy]])diamond(x,y,r*scale,col);
      flower(x,y,r*.44,ivory,red);
      for(let j=0;j<4;j++)flower(x+r*.93*Math.sin(j*PI/2),y+r*.93*Math.cos(j*PI/2),r*.16,ivory,red);
    }
    for(let i=0;i<1024;i+=2)rect(0,i,1024,1,'#29141133');
  }else if(name===wood || name===parquet){
    rect(0,0,512,512,'#492416');
    const floor=name===parquet;
    for(let y=0;y<512;y+=64)for(let x=0;x<512;x+=floor?256:512){
      const w=floor?256:512;
      rect(x,y,w-(floor?2:0),floor?62:64,'hsl('+(floor?30:21)+' 46% '+((floor?49:29)+rand()*8)+'%)');
      for(let k=0;k<70;k++){
        g.beginPath();const v=y+rand()*64;
        g.moveTo(x,v);g.bezierCurveTo(x+70,v-6,x+w*.58,v+rand()*12-2,x+w,v);
        g.strokeStyle=rand()<.5?'#39180836':'#ffdba22a';g.lineWidth=rand()*2;g.stroke();
      }
    }
  }else if(name===tile){
    rect(0,0,512,512,'#aca89a');
    for(let i=0;i<512;i+=64)for(let j=0;j<512;j+=64){
      rect(i+1,j+1,62,62,rand()<.6?'#c9ddcd':'#dce4d5');
      rect(i+1,j+1,62,2,'#f8fce9');
      if(j===128)flower(i+32,j+32,20,'#598f88','#cfaf64');
    }
  }else{
    rect(0,0,512,512,name===paper?'#ead6af':'#e2d5b9');
    for(let x=0;x<512;x+=64){
      rect(x,0,2,512,'#b67c4f44');rect(x+5,0,1,512,'#af76483a');
      for(let y=0;y<512;y+=128){
        const v=y+32+(x%128?52:0);
        petal(x+23,v+13,11,4,.78,'#919460');petal(x+43,v+10,9,3,-.6,'#a8a16b');
        flower(x+32,v,name===paper?10:17,name===paper?'#c68c6b':'#9a4040','#955441');
      }
    }
  }
  if(name!=='contact'&&name!=='lace')for(let i=0;i<38000;i++)rect(rand()*size,rand()*size,1.3,1.3,rand()<.5?'#ffffff19':'#230e021a');
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=4;
  return map;
}

export function makeFlat(){
  const scene=new T.Scene(),obstacles=[],groups=new Map();
  scene.name='Квартира бабушки Оли';
  function put(g,c,x,y,z,a=0){
    const key=typeof c==='number'?'paint':c;
    if(!groups.has(key))groups.set(key,[]);
    if(key==='paint'){
      const shade=new T.Color(c),v=g.attributes.position,arr=new Float32Array(v.count*3);
      for(let i=0;i<v.count;i++)shade.toArray(arr,i*3);
      g.setAttribute('color',new T.BufferAttribute(arr,3));
    }
    groups.get(key).push(g.rotateY(a).translate(x,y,z).scale(1/unit,1/unit,1/unit));
  }
  function box(c,x,y,z,w,h,d,a=0){
    const g=new T.BoxGeometry(w,h,d);
    if(typeof c==='string' && ![rug,'glass','sheer','light'].includes(c)){
      const {uv,normal}=g.attributes,scale=c===parquet?83:c===wood?68:c===tile?78:94;
      for(let j=0;j<uv.count;j++){
        const sx=Math.abs(normal.getX(j))>.5?d:w,sy=Math.abs(normal.getY(j))>.5?d:h;
        uv.setXY(j,uv.getX(j)*sx/scale,uv.getY(j)*sy/scale);
      }
    }
    put(g,c,x,y,z,a);
  }
  const cylinder=(c,x,y,z,r,h,t=r)=>put(new T.CylinderGeometry(t,r,h,18),c,x,y,z);
  const ball=(c,x,y,z,w,h,d,a=0)=>put(new T.SphereGeometry(1,14,9).scale(w,h,d),c,x,y,z,a);
  const solid=(x,z,w,d,a=0)=>obstacles.push({x,z,w,d,a});
  function wall(x1,z1,x2,z2,c=paper){
    const x=(x1+x2)/2,z=(z1+z2)/2,w=Math.abs(x1-x2)+4,d=Math.abs(z1-z2)+4;
    box(c,x,ceiling/2,z,w,ceiling,d);solid(x,z,w,d);
    box(mahogany,x,3,z,w+1.3,6,d+1.3);
    box(cream,x,ceiling-3,z,w+1.7,5,d+1.7);
  }
  function doorway(x,z,width,side=false){
    const a=side?PI/2:0;
    for(const s of [-1,1])box(wood,x+(side?0:s*width/2),55,z+(side?s*width/2:0),3,110,7,a);
    box(paper,x,124,z,width,30,4,a);box(wood,x,110,z,width+4,4,7,a);
    box(mahogany,x,.6,z,width,.9,6,a);
  }
  // Floors and ceiling follow the L-shaped outline and the balcony.
  for(const [x,z,w,d] of [[232,330.5,184,127],[606.5,412.5,565,291],[336.5,236,393,62]]){
    box(z===236?0x95745b:parquet,x,-2,z,w,4,d);
    box(0xf6efda,x,141,z,w,4,d);
  }
  box(tile,845,0,488,88,1,140);box(tile,782,0,343,137,.7,150);
  wall(140,267,140,394);wall(140,394,324,394);
  wall(324,267,324,318);wall(324,370,324,558);doorway(324,344,52,true);
  wall(324,558,714,558);wall(768,558,889,558);
  wall(533,267,533,466);wall(533,518,533,558);doorway(533,492,52,true);
  wall(533,462,623,462);wall(673,462,751,462);doorway(648,462,50);
  wall(714,267,714,462);doorway(776,462,50);
  wall(889,267,889,558,tile);wall(801,418,889,418,tile);wall(801,473,889,473,tile);
  for(const [u,v] of [[418,425],[466,487],[532,558]])wall(801,u,801,v,tile);
  doorway(801,445.5,41,true);doorway(801,509.5,45,true);
  // The door opens onto a small striped doormat.
  box(0x503329,741,.41,539,44,.7,24);
  for(let k=0;k<8;k++)box(0xb59262,741,.84,529+k*2.7,43,.16,1.3);
  // Entrance door with upholstery, brass peephole and latch.
  solid(741,558,54,4);doorway(741,558,54);
  box(0x632f23,741,54,558,51,108,4);
  for(let j=0;j<7;j++)for(let k=0;k<3;k++)ball(brass,725+k*16,8+j*15,555.7,.66,.66,.5);
  ball(brass,741,81,555,1.8,1.8,1);box(brass,761,51,554,2.4,8,2);
  box(brass,758,53,552,8,1.2,1.5);
  // The only exterior windows face Motorostroiteley.
  for(const [l,r] of [[140,181],[279,395],[512,559],[663,748],[837,889]])wall(l,267,r,267);
  for(const [l,r] of [[181,279],[395,512],[559,663],[748,837]]){
    const m=(l+r)/2,w=r-l,door=l===395;
    const start=door?l+48:l;
    box(paper,m,129,267,w,20,5);box(cream,m,119,267,w,3,7);
    box(paper,(start+r)/2,21,267,r-start,42,5);
    solid((start+r)/2,267,r-start,5);
    box(cream,(start+r)/2,42,267,r-start+3,3,15);
    box('glass',(start+r)/2,81,267,r-start,76,.32);
    for(const u of [start,(start+r)/2,r])box(cream,u,81,267,2.3,78,6);
    box(cream,(start+r)/2,99,267,r-start,2,5);
    if(door){
      box(cream,l,59,267,3,118,6);
      // Open sash rests against the wall, clear of the narrow loggia.
      box(cream,l-22,58,262,44,114,3);solid(l-22,262,44,3);
      box(0x8caaaf,l-22,79,260,37,61,.7);
      box(brass,l-39,52,259,1.3,6,2);
    }
    for(let x=start+5;x<r-3;x+=4)box(0xe4ddca,x,22,273,3.35,26,6);
    box(cream,(start+r)/2,12,273,r-start,2.3,3);
    box(mahogany,m,124,276,w+14,1.7,1.7);
    for(const s of [-1,1])for(let j=0;j<6;j++){
      const u=m+s*(w/2+4-j*3.1);
      box(j%2?0xa67051:0xc99770,u,72,277+(j%2)*2,3.6,102,2.5);
    }
    box('sheer',(start+r)/2,82,275,r-start,77,.18);
  }
  // Glazed loggia. Solid lower panels and continuous fall protection.
  for(const [x,z,w,side] of [[336.5,205,393,false],[140,236,62,true],[533,236,62,true]]){
    const a=side?PI/2:0;
    solid(x,z,side?4:w,side?w:4);
    box(0xb9a894,x,23,z,w,46,3,a);box(wood,x,46,z,w,2,8,a);
    box('glass',x,92,z,w,92,.42,a);
    for(const h of [48,115,137])box(cream,x,h,z,w,2.3,3,a);
    const n=side?2:10;
    for(let i=0;i<=n;i++){
      const u=w*(i/n-.5);
      box(cream,x+(side?0:u),92,z+(side?u:0),2.1,92,3.6,a);
    }
  }
  function contactShadow(x,z,w,d,h=.16){
    put(new T.PlaneGeometry(w,d).rotateX(-PI/2),'contact',x,h,z);
  }
  function feet(x,z,w,d,h,c=mahogany){
    for(const s of [-1,1])for(const q of [-1,1])box(c,x+s*w/2,h/2,z+q*d/2,2.4,h,2.4);
  }
  function seat(x,z,w,d,side){
    solid(x,z,w,d);feet(x,z,w-9,d-9,7);contactShadow(x,z,w*1.48,d*1.6);
    if(side){
      ball(0xb17a52,x-4,23,z,16.3,4.7,14);
      ball(0x9e6645,x+6,35,z,6,12,14);
    }
    box(wood,x,9,z,w,7,d);
    const shade=side?0x835743:0xa16a49;
    box(shade,x,17,z,w-3,13,d-3);
    box(shade,x+(side? w/2-6:0),30,z+(side?0:d/2-6),side?12:w,33,side?d:12);
    for(const s of [-1,1]){
      box(0x77412e,x+(side?0:s*(w/2-4)),22,z+(side?s*(d/2-4):0),side?w:8,18,side?7:d);
      box(wood,x+(side?0:s*(w/2-4)),32,z+(side?s*(d/2-4):0),side?w:8,2,side?7:d);
    }
    if(!side)for(let i=-1;i<=1;i++){
      box(0xb3815c,x+40*i,24,z-6,39,4,33);
      box(linen,x+40*i,36,z+15,39,19,6);
    }
  }
  seat(454,531,135,49,false);seat(505,300,40,41,true);seat(505,393,40,41,true);
  box(rug,431,80,555,156,88,1.3);
  box(rug,427,.55,419,109,.9,137);
  for(let k=0;k<70;k++)box(0xe2c795,355+k*2.2,34.4,555,.58,4.2,.6);
  contactShadow(504,346,62,69);contactShadow(373,303,85,58);
  contactShadow(350,469,69,232);contactShadow(583,335,107,148);
  contactShadow(171,348,64,96);contactShadow(242,297,100,68);contactShadow(745,399,86,118,.57);
  contactShadow(736,302,63,78,.6);contactShadow(870,341,73,170,.62);
  // Wall clock above the armchairs.
  for(const [x,r,col] of [[529,13,mahogany],[528,11.5,brass],[527,10.6,cream]])
    put(new T.CylinderGeometry(r,r,1.5,36).rotateZ(PI/2),col,x,90,351);
  for(let j=0;j<12;j++)ball(mahogany,526,90+9*Math.cos(j*PI/6),351+9*Math.sin(j*PI/6),.5,.57,.57);
  for(const [l,a] of [[8,.73],[5,-1.7]])put(new T.BoxGeometry(.8,l,1).rotateX(a),black,525.5,90+l/2*Math.cos(a),351+l/2*Math.sin(a));
  solid(504,346,40,42);feet(504,346,32,34,25);
  box(wood,504,25,346,41,3,42);box(wood,504,9,346,37,2,37);
  box(0xf5e2bb,502,27,343,15,1,19,.17);box(0xab4535,502,27.6,339,13,.4,4,.17);
  cylinder(cream,513,29,355,2.5,5);cylinder(0x442d1c,513,31.6,355,2,.25);
  // Polished wall unit, glass shelves, crockery, books and brass handles.
  solid(345,469,38,177);box(wood,345,56,469,38,112,177);
  for(let j=0;j<4;j++){
    const z=404+j*43;
    for(const h of [18,100]){
      box(wood,365,h,z,2,h===18?31:21,41);
      ball(brass,367,h,z+15,.9,1,1);
    }
    box(black,365,61,z,1,51,40);
    for(let k=0;k<3;k++){
      const h=35+k*17;
      box(wood,366,h,z,4,1,41);
      for(let t=0;t<6;t++){
        const u=z-16+t*6;
        if(j===0||k===0){
          const color=[0x963c2b,0x535933,0xceb178,0x37465d][(j+t+k)%4];
          box(color,366.7,h+7,u,2.8,12+t%3,5.1);box(brass,368.2,h+10,u,.4,.7,5);
        }else{
          cylinder(0xc0cfcb,367,h+3,u,.48,5);
          cylinder(0xc0cfcb,367,h+7.6,u,.8,5.6,2.7);cylinder(brass,367,h+10.5,u,2.7,.42);
        }
      }
    }
    box('glass',369,62,z,.35,51,40);
    box(mahogany,369,62,z,.6,51,1.5);
  }
  // Corner CRT set. The diagonal base faces the sofa.
  const tvYaw=.87;
  function tv(c,u,y,v,w,h,d){
    box(c,373+u*Math.cos(tvYaw)+v*Math.sin(tvYaw),y,303-u*Math.sin(tvYaw)+v*Math.cos(tvYaw),w,h,d,tvYaw);
  }
  solid(373,303,57,20,tvYaw);
  tv(wood,0,15,0,57,30,20);tv(black,0,19,10.5,44,12,1);
  tv(0x33302c,0,46,0,40,31,24);tv(0x151619,-2,46,12,32,26,2);
  tv(0x455353,-2,46,13.2,29,22,1);
  for(let i=0;i<9;i++)tv(black,17,43+i*1.35,12.4,4,.6,.7);
  tv(0xe24921,17,35,12.5,1.2,.8,.8);
  // Bedrooms.
  function bed(x,z,w,d,across,color){
    solid(x,z,w,d);feet(x,z,w-6,d-6,12);
    box(wood,x,12,z,w,9,d);box(cream,x,19,z,w,9,d);
    box(color,x,22,z,w+1,7,d-1);
    box(wood,x-(across?w/2:0),23,z-(across?0:d/2),across?3:w,36,across?d:3);
    box(linen,x+(across?8:0),26,z+(across?0:8),w-(across?19:1),2,d-(across?1:19));
    const n=w>60&&!across?2:1;
    for(let i=0;i<n;i++)ball(cream,x+(across?-w/2+13:(i-.5*(n-1))*34),28,z+(across?0:-d/2+13),across?11:16,5.5,across?16:11);
  }
  bed(171,348,43,78,false,0x688887);bed(242,297,77,43,true,0x847595);
  bed(583,335,78,116,false,0xad6a68);
  box(rug,535.5,81,358,.7,82,121);
  function wardrobe(x,z,n,side){
    const a=side?PI/2:0;
    solid(x,z,side?34:n*34,side?n*34:34);
    box(wood,x,59,z,side?34:n*34,118,side?n*34:34);
    for(let k=0;k<n;k++){
      const s=(k-(n-1)/2)*34;
      const panel=(c,u,y,r,w,h)=>box(c,x+(side?-r:s+u),y,z+(side?s+u:-r),w,h,1.5,a);
      panel(wood,0,50,18,33,94);panel(wood,0,108,18,33,17);
      if(!side&&k===1){
        panel(0x9faaaa,0,55,19,28,78);
        panel(0xc6ceca,-10,55,20,1.3,72);
      }
      panel(brass,13,51,20,1.2,9);
    }
  }
  wardrobe(695,380,4,true);wardrobe(607,541,4,false);
  box(rug,628,.52,492,134,.8,39);
  // Enamel refrigerator, dinette and a fitted kitchen along the right wall.
  solid(736,302,36,44);box(0xe3dec7,736,48,302,36,96,44);
  for(const h of [37,85])box(cream,736,h,324,35,h===37?71:22,2);
  box(0x999b90,748,64,326,1.6,15,2);
  for(let j=0;j<4;j++)box([0xb43e2d,0x336a8d,0x758647,brass][j],724+j*5,85-j%2*4,326,3.5,4,.8);
  solid(745,399,39,71);feet(745,399,32,64,39);box(linen,745,40,399,42,2.3,73);
  for(const [x,z] of [[743,352],[743,447],[770,378],[770,407]]){
    feet(x,z,14,15,23);box(wood,x,24,z,18,2,18);
    box(0x923c30,x,26,z,17,2,17);
    const side=x===770,dir=z===352?-1:1;
    const backX=x+(side?8:0),backZ=z+(side?0:dir*8);
    for(const k of [-1,1])box(wood,backX+(side?0:7*k),35,backZ+(side?7*k:0),1.7,23,1.7);
    box(wood,backX,43,backZ,side?2:17,8,side?17:2);
    solid(x,z,17,17);
  }
  cylinder(cream,745,42,400,9,1,11);
  for(let j=0;j<6;j++)ball(j%2?0xc34820:0x9dba46,745+Math.cos(j)*6,45,400+Math.sin(j)*6,3.4,3.7,3.4);
  solid(870,343,35,148);
  box(tile,886,65,344,1,52,146);
  for(let i=0;i<4;i++){
    const z=287+i*37;
    box(cream,870,23,z,35,46,36.8);box(0x8da69a,852,25,z,1,37,35);
    box(0x4c4840,851,39,z,1,1.1,12);
    box(0xd1c1a8,869,46,z,37,2.4,37);
    box(cream,875,103,z,24,39,36.8);box(0xb9ceb3,862,103,z,2,37,35);
    box(mahogany,860,89,z,1,1,11);
  }
  box(0xf0f0e2,869,48,361,34,2,35);
  for(const x of [861,877])for(const z of [354,368])cylinder(black,x,49,z,5.4,1);
  cylinder(0xac4740,877,54,368,6,9,5);ball(black,877,59,368,2,1.6,2);
  box(0x939d98,869,47.5,293,25,1.8,27);box(0x525d5f,869,48.5,293,20,1,22);
  function tap(x,y,z){
    cylinder(0x9da2a0,x,y+5,z,1,11);box(0xb9c1bd,x-4,y+10,z,9,1.7,1.7);
  }
  tap(883,48,293);
  // Separate bathroom and WC.
  solid(854,446,42,24);box(cream,877,31,446,11,31,24);
  cylinder(cream,853,11,446,8,21,13);ball(cream,851,21,446,16,2.7,12);ball(0x697f82,851,23,446,11,1,8);
  solid(872,515,27,79);box(cream,872,16,515,28,32,79);
  ball(0x98babc,872,32,515,12,1.4,36);tap(883,32,487);
  solid(829,487,40,19);box(0x8da2a1,829,22,487,40,44,19);
  ball(cream,829,45,487,21,4,11);ball(0x9eb4b6,829,48,487,16,2,8);
  box(0xb4c9cf,829,80,476,34,39,1);
  for(const [x,z] of [[430,414],[237,344],[621,378],[791,354],[681,495],[845,518],[843,445]]){
    cylinder(brass,x,130,z,.62,16);
    cylinder('light',x,120,z,11,10,5);
    cylinder(brass,x,114.9,z,11,.9);
    ball('light',x,115,z,4,4,4);
  }
  for(const [x,z] of [[186,218],[222,218],[362,218],[503,218],[795,274]]){
    const h=z===274?44:0;
    cylinder(0x974930,x,h+5,z,5,10,7);
    for(let k=0;k<8;k++){
      const a=k*2.4,u=x+Math.sin(a)*5,v=z+Math.cos(a)*5;
      ball(0x476637,u,h+12+k%4,v,6,2.5,3,a);
      if(k%2===0)ball(0xc13742,u,h+18+k*.6,v,3,3,3);
    }
  }
  for(const [c,parts] of groups){
    let mat;
    if(c==='paint')mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.71});
    else if(c==='light')mat=new T.MeshBasicMaterial({color:0xffe6ac});
    else if(c==='glass')mat=new T.MeshBasicMaterial({color:0xc7e8f4,transparent:true,opacity:.09,depthWrite:false});
    else if(c==='contact'||c==='sheer')mat=new T.MeshBasicMaterial({map:texture(c==='contact'?c:'lace'),transparent:true,depthWrite:false});
    else mat=new T.MeshStandardMaterial({map:texture(c),roughness:c===wood?.47:.91});
    const mesh=new T.Mesh(mergeGeometries(parts),mat);
    mesh.name='Дом • '+c;scene.add(mesh);
  }
  scene.add(new T.HemisphereLight(0xfff6e8,0xffcf9a,1.13));
  const sun=new T.DirectionalLight(0xfff4dd,1.46);sun.position.set(-4,7,-8);scene.add(sun);
  for(const [x,z,power] of [[428,414,6],[683,498,3],[785,354,4],[236,343,3],[630,365,4],[845,494,1.1]]){
    const lamp=new T.PointLight(0xffd49b,power,4.25,2);lamp.position.set(x/unit,2.07,z/unit);scene.add(lamp);
  }
  return {scene,obstacles};
}

// A first-person walk uses the same units as the plan, with short, sliding steps.
export function freeAt(obstacles,x,z,r=9){
  return !obstacles.some(b=>{
    const dx=x-b.x,dz=z-b.z,c=Math.cos(b.a),s=Math.sin(b.a);
    const u=Math.max(0,Math.abs(c*dx-s*dz)-b.w/2);
    const v=Math.max(0,Math.abs(s*dx+c*dz)-b.d/2);
    return u*u+v*v<r*r;
  });
}

export function portal(title='У бабушки Оли',details='Подъезд 1   •   Этаж 8   •   Квартира 29'){
  const group=new T.Group();
  const c=document.createElement('canvas');c.width=64;c.height=128;
  const g=c.getContext('2d'),fade=g.createLinearGradient(0,0,0,128);
  fade.addColorStop(0,'rgba(255,199,67,0)');fade.addColorStop(1,'rgba(255,188,47,.65)');
  g.fillStyle=fade;g.fillRect(0,0,64,128);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const glow=new T.Mesh(new T.CylinderGeometry(.83,.83,1.56,36,1,true),
    new T.MeshBasicMaterial({map,transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}));
  glow.position.y=.79;
  const ring=new T.Mesh(new T.RingGeometry(.72,.84,48),new T.MeshBasicMaterial({color:0xffdc68,side:T.DoubleSide}));
  ring.rotation.x=-PI/2;group.add(glow,ring);
  const label=document.createElement('canvas');label.width=768;label.height=164;
  const ctx=label.getContext('2d');
  ctx.fillStyle='rgba(40,28,21,.92)';ctx.beginPath();ctx.roundRect(6,6,756,152,28);ctx.fill();
  ctx.strokeStyle='#e7c47b';ctx.lineWidth=4;ctx.stroke();
  ctx.textAlign='center';ctx.fillStyle='#ffdf97';ctx.font='bold 49px Georgia';ctx.fillText(title,384,70,710);
  ctx.fillStyle='#fff5dc';ctx.font='34px Arial';ctx.fillText(details,384,124,710);
  const text=new T.CanvasTexture(label);text.colorSpace=T.SRGBColorSpace;
  const badge=new T.Sprite(new T.SpriteMaterial({map:text,transparent:true,depthWrite:false}));
  badge.scale.set(3.45,.74,1);badge.position.y=3.10;group.add(badge);
  group.name='Вход в квартиру';return group;
}

export class OlyaHome {
  constructor(game,{skipPlacement=false}={}){
    this.game=game;this.inside=false;
    if(skipPlacement)return;
    const pad=game.world.buildingPads.find(({building:b})=>b?.hn==='46'&&/моторостроител/i.test(b.st));
    if(!pad)return;
    const [a,b,c,d]=pad.building.p;
    // Edge 3 has two repeats of six bays. The front door occupies the third bay.
    const dx=a[0]-d[0],dz=a[1]-d[1],l=Math.hypot(dx,dz),t=2.5/12;
    this.nx=dz/l;this.nz=-dx/l;
    this.streetAngle=Math.atan2(-this.nx,-this.nz);
    this.point=distance=>({x:d[0]+dx*t-distance*this.nx,z:d[1]+dz*t-distance*this.nz});
    this.start={...this.point(6.7),yaw:this.streetAngle,name:'Моторостроителей, 46 · подъезд 1'};
    this.front={x:c[0]+(b[0]-c[0])*t,z:c[1]+(b[1]-c[1])*t,y:pad.padY+7*3+1.58};
    const {x,z}=this.point(2.07);
    this.marker=portal();
    this.marker.position.set(x,game.world.sampleHeight(x,z)+.08,z);
    game.scene.add(this.marker);
    this.cam=new T.PerspectiveCamera(76,1,.038,780);
    this.outside=new T.PerspectiveCamera(76,1,.038,780);
  }
  approach(active){
    if(!this.marker)return;
    const {player}=this.game,m=this.marker.position;
    const dist=Math.hypot(player.position.x-m.x,player.position.z-m.z);
    this.marker.visible=dist<38;
    this.marker.children[0].material.opacity=.8+.2*Math.sin(performance.now()*.004);
    if(active && dist<.96 && Math.abs(player.position.y-m.y)<.8)this.enter();
  }
  enter(){
    if(!this.marker || this.inside)return;
    const g=this.game;
    this.flat??=makeFlat();
    this.inside=true;this.x=740;this.z=512;this.yaw=1.48;this.pitch=-.12;
    this.marker.visible=false;g.input.resetTouch();g.input.keys.clear();
    g.input.mouseDelta.x=g.input.mouseDelta.y=0;
    g.hud.setPrompt(null);g.driving.updateHint(false);
    document.body.classList.add('at-olya');
    g.hud.toast('Квартира бабушки Оли · 8 этаж. Балкон через гостиную.');
    // Store a safe landing outside the glow for Continue and for closing the tab indoors.
    const landing=this.point(4.2);
    g.player.spawn(landing.x,landing.z,this.streetAngle+PI);
    g.player.humanoid.group.visible=false;
    g.world.traffic?.focusStreet?.('улица Моторостроителей',this.front);
    const walkers=g.world.ambientWalkers||[];
    // Reuse ordinary walkers on the two sidewalk lines under the balcony.
    for(const [j,t] of [.56,.68,.78,.85].entries()){
      const npc=walkers[j];if(!npc||npc.talking)continue;
      const x=-719.6+t*114.2,z=111.6-t*159.1;
      if(!g.world.isWalkable(x,z))continue;
      const sign=j%2?1:-1;
      npc.position.set(x,g.world.sampleHeight(x,z),z);
      npc.anchor={x,z};npc.target={x:x+sign*7,z:z-sign*9.75};
      npc.state='walk';npc.timer=11;npc.stream.fade=1;
    }
    g.save();
  }
  leave(){
    if(!this.inside)return;
    const g=this.game;
    this.inside=false;g.input.resetTouch();g.input.keys.clear();
    document.body.classList.remove('at-olya');
    g.world.traffic?.focusStreet?.(null);
    g.player.humanoid.group.visible=g.player.cameraMode!=='first';
    this.marker.visible=true;g.hud.setPrompt(null);
    g.hud.toast('Моторостроителей, 46 · во дворе');
  }
  atExit(){return Math.abs(this.x-741)<26 && this.z>521;}
  update(dt){
    const g=this.game,i=g.input;
    this.yaw-=i.mouseDelta.x*.0024;
    this.pitch=T.MathUtils.clamp(this.pitch-i.mouseDelta.y*.0024,-1.45,1.3);
    i.mouseDelta.x=i.mouseDelta.y=0;
    const f=i.axis('forward')-i.axis('back'),r=i.axis('right')-i.axis('left');
    const speed=i.isDown('run')?2.55:1.55;
    const steps=Math.max(1,Math.ceil(dt*speed*unit/3));
    const dist=dt*unit*speed/steps/Math.max(1,Math.hypot(f,r));
    const dx=dist*(-Math.sin(this.yaw)*f+Math.cos(this.yaw)*r);
    const dz=dist*(-Math.cos(this.yaw)*f-Math.sin(this.yaw)*r);
    for(let n=0;n<steps;n++){
      if(freeAt(this.flat.obstacles,this.x+dx,this.z))this.x+=dx;
      if(freeAt(this.flat.obstacles,this.x,this.z+dz))this.z+=dz;
    }
    if(this.z>542 && this.atExit()){this.leave();return;}
    g.hud.setPrompt(this.atExit()?{label:'Выйти во двор'}:null);
  }
  render(){
    const {player,pipeline,scene}=this.game;
    for(const c of [this.cam,this.outside]){
      if(c.aspect!==player.camera.aspect){c.aspect=player.camera.aspect;c.updateProjectionMatrix();}
    }
    this.cam.position.set(this.x/unit,1.58,this.z/unit);
    this.cam.rotation.set(this.pitch,this.yaw,0,'YXZ');
    // Keep the outside eye beyond the projecting balconies. The two cameras
    // share a lens and orientation, with independent depth buffers.
    const u=(this.x-430)/unit,v=1.55+Math.max(0,(267-this.z)/unit);
    this.outside.position.set(this.front.x-this.nz*u+this.nx*v,this.front.y,this.front.z+this.nx*u+this.nz*v);
    this.outside.rotation.set(this.pitch,this.streetAngle+this.yaw,0,'YXZ');
    if((Math.cos(this.yaw)<-.88 && this.z>275) || this.x>804 && this.z>420)pipeline.render(this.flat.scene,this.cam);
    else pipeline.render(scene,this.outside,this.flat.scene,this.cam);
  }
}
