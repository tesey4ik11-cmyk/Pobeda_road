import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { applySurface } from '../graphics/materials.js?v=2026-12-29-31';

function muralElevation() {
  const canvas=document.createElement('canvas');
  canvas.width=512;canvas.height=1024;
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const polygon=(points,color)=>{
    c.fillStyle=color;c.beginPath();points.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
    c.closePath();c.fill();
  };
  c.fillStyle='#d18c46';c.fillRect(0,0,w,h);
  for(let y=-170;y<h+340;y+=340) {
    polygon([[0,y-170],[256,y],[512,y-170],[512,y+30],[256,y+200],[0,y+30]],'#bd4e3b');
    polygon([[0,y+28],[256,y+199],[512,y+28],[512,y+64],[256,y+237],[0,y+64]],'#477c96');
    polygon([[256,y-135],[445,y],[256,y+135],[67,y]],'#d8793b');
    polygon([[256,y-85],[375,y],[256,y+85],[137,y]],'#e3aa50');
    polygon([[256,y-43],[318,y],[256,y+43],[194,y]],'#bd4d3e');
  }
  // Fine ceramic joints and slight variation across individual tiles.
  let seed=127;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let y=0;y<h;y+=12)for(let x=0;x<w;x+=12) {
    c.fillStyle=rand()<.5?'#ffffff0d':'#3e2e2412';c.fillRect(x+1,y+1,11,11);
    c.fillStyle='#5041362c';c.fillRect(x,y,12,.8);c.fillRect(x,y,.8,12);
  }
  c.fillStyle='#745e48';c.fillRect(0,0,9,h);c.fillRect(w-9,0,9,h);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  return {material:applySurface(new T.MeshStandardMaterial({map,roughness:.82}),'masonry'),period:1};
}

// One elevation per address, repeated in whole bays. Frame numbers refer to panoramas_ref.
export function elevation(profile, floors, blank=false, bayCount=null) {
  if(profile.mural)return muralElevation();
  const {wall,material,frame,plinth,trim,shopName,loggia}=profile;
  const wood=material==='wood', brick=material==='brick';
  const bays=blank?1:Math.max(1,Math.min(wood?4:6,bayCount|| (wood?4:6)));
  const canvas=document.createElement('canvas');
  canvas.width=bays*112;
  canvas.height=floors*112;
  const c=canvas.getContext('2d'), w=canvas.width,h=canvas.height;
  let seed=frame;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function rect(x,y,a,b,color) {
    c.fillStyle=color;
    c.fillRect(x,y,a,b);
  }
  rect(0,0,w,h,blank&&profile.endWall||wall);
  if(profile.secondWall) rect(w/2,0,w/2,h,profile.secondWall);
  if(profile.lowerWall) rect(0,h-112,w,112,profile.lowerWall);
  if(profile.accent && !blank) {
    for(let i=0;i<bays;i+=3) rect(i*112,0,112,h,profile.accent);
    rect(0,0,w,8,'#685349');
    rect(0,h-23,w,4,'#e7d5b9');
  }
  if(!blank) for(const [row,col,span] of profile.patches||[]) {
    rect(col*112,row*112,Math.min(span,bays-col)*112,112,'#cbd2d7');
    rect(col*112,row*112+109,span*112,3,'#63574b55');
  }
  const step=wood?6:brick?3:112;
  for(let y=0;y<h;y+=step) {
    rect(0,y,w,wood?1:.65,'#30251955');
    rect(0,y+1,w,.7,'#ffffff40');
    const span=wood?w:brick?10:112;
    for(let x=brick&&y%6?-5:0;x<w;x+=span) {
      rect(x,y,span,step,rand()<.5?'#341d120b':'#ffffef0d');
      if(!wood) rect(x,y,.8,step,brick?'#ffffdd50':'#453f3650');
    }
  }
  for(let i=0;i<w;i++) {
    rect(rand()*w,rand()*h,rand()*2,rand()*49,'#312a1e0a');
  }
  rect(0,h-19,w,19,plinth||'#69655e');
  rect(0,h-20,w,2,'#26232166');
  if(!blank) for(let row=0;row<floors;row++) for(let col=0;col<bays;col++) {
    const bottom=row===floors-1, shop=bottom&&profile.shop;
    const balcony=loggia&&!bottom&&col%3===1;
    const wide=shop||balcony||profile.ribbonWindows;
    const width=wide?100:wood?40:54;
    const height=wide?66:wood?59:54;
    const x=col*112+(112-width)/2,y=row*112+(shop?28:balcony?10:21);
    const frameColor=profile.ribbonWindows?(rand()<.48?'#654638':'#e3e1d7'):profile.classic?(trim||"#f4eee0"):wood?(trim||'#ece7d9'):rand()<.17?'#b8b2a1':'#ebeae3';
    if(bottom&&!shop&&col===2&&!profile.school&&!profile.noDoor) {
      rect(x+3,y+1,width-6,75,profile.doorColor||trim||'#444b47');
      rect(x+8,y+7,width-16,38,'#263b44');
      rect(x-8,y-5,width+16,8,trim||'#525952');
      rect(x-5,y+3,width+10,7,'#00000045');
      rect(x-2,y+72,width+4,4,'#aea89c');
      continue;
    }
    rect(x-5,y-4,width+10,height+11,'#21181255');
    rect(x-3,y-3,width+6,height+6,frameColor);
    const g=c.createLinearGradient(x,y,x+6,y+height);
    g.addColorStop(0,rand()<.5?'#607786':'#8597a5');
    g.addColorStop(.58,'#425363');
    g.addColorStop(1,'#263132');
    rect(x,y,width,height,g);
    if(rand()<.68) {
      const curtain=rand()<.5?'#e7dec061':'#ece9e780';
      rect(x,y,width*rand()*.45,height,curtain);
      rect(x+width*.73,y,width*.27,height,curtain);
    }
    for(let k=1;k<(wide?5:wood?2:3);k++) rect(x+width*k/(wide?5:wood?2:3)-1,y,2,height,frameColor);
    rect(x,y+height*.28,width,2,frameColor);
    rect(x,y,width,5,'#12171c55');
    rect(x-5,y+height+2,width+10,3,'#d7d4ca');
    if(profile.classic) {
      rect(col*112,y-20,6,112,frameColor);
      rect(0,row*112+2,w,5,frameColor);
      rect(x-8,y-7,width+16,4,frameColor);
      c.strokeStyle=frameColor;c.lineWidth=3;
      c.beginPath();c.ellipse(x+width/2,y-7,width*.56,9,0,Math.PI,2*Math.PI);c.stroke();
    }
    if(wood) rect(x-8,y-7,width+16,5,frameColor);
    if(balcony) {
      const rails=profile.rails;
      if(rails) {
        const v=y+height;
        rect(x-4,v,width+8,29,rails[Math.floor(rand()*rails.length)]);
        for(let i=0;i<width;i+=4) rect(x+i,v,1,28,'#39373329');
        rect(x-4,v,width+8,2,'#edeae1');
        rect(x-4,v+2,width+8,3,'#26190744');
        if(rand()<.13) {
          rect(x,y,width,height,'#363532');
          rect(x,y,width,9,'#292929');
          rect(x+8,y+9,4,height-9,'#807668');
        }
      } else rect(x-4,y+height,width+8,29,rand()<.4?'#d2d3cb':trim||'#939b9e');
      rect(x-5,y+height+29,width+10,4,'#4b484466');
    }
    if(shop) {
      rect(x-6,y-19,112,17,trim||'#436d56');
      if(col===2) {
        rect(x+20,y+1,60,82,'#e0e0df');
        for(const offset of [24,51]) rect(x+offset,y+5,24,72,'#314450');
        rect(x+41,y+43,18,3,'#e5e3dd');
      }
    }
  }
  if(shopName&&!blank) {
    c.fillStyle='white';
    c.font='bold 14px Arial';
    c.textAlign='center';
    c.fillText(shopName,w/2,h-89);
  }
  if(profile.fascia && !blank) {
    rect(0,h-124,w,13,profile.fascia);
    rect(0,h-111,w,3,'#49362b88');
  }
  if(profile.frieze) {
    rect(0,2,w,14,profile.frieze);
    for(let i=0;i<w;i+=16) {
      rect(i,4,8,4,'#f3d9b688');rect(i+8,9,8,4,'#f3d9b688');
    }
    rect(0,16,w,2,'#ede3ce');
  }
  if(profile.mosaic) {
    // Orange ceramic diamonds on the projecting stair towers, panorama 686.
    rect(16,0,80,h-112,'#c7ae94');
    for(let y=0;y<h-112;y+=4) for(let x=16;x<96;x+=4) {
      const d=Math.abs((x-16)%40-20)+Math.abs(y%40-20);
      rect(x,y,3.8,3.8,d===20||d<=4?'#eee0cc':rand()<.4?'#ac5934':'#c8794c');
    }
  }
  const shade=c.createLinearGradient(0,0,0,22);
  shade.addColorStop(0,'#1c1b19aa');
  shade.addColorStop(1,'#1c1b1900');
  rect(0,0,w,22,shade);
  const map=new T.CanvasTexture(canvas);
  map.wrapS=T.RepeatWrapping;
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=4;
  return {material:applySurface(new T.MeshStandardMaterial({map,roughness:.86}),'masonry'),period:bays*3};
}
