import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

// Equal positions get the same displacement across UV seams.
export function canopy(radius, detail) {
  const geo = new THREE.IcosahedronGeometry(radius, detail+1);
  const pos = geo.attributes.position;
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i), y=pos.getY(i), z=pos.getZ(i);
    const scale=1+.09*Math.sin(x*11+y*17)*Math.cos(z*14-x*7)+.07*Math.sin(y*31-z*12);
    pos.setXYZ(i,x*scale,y*scale,z*scale);
  }
  return geo;
}

export function leafTexture() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=256;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#758279';
  ctx.fillRect(0,0,256,256);
  const random=THREE.MathUtils.seededRandom;
  random(193);
  for(let i=0;i<5100;i++) {
    const value=95+Math.floor(random()*160);
    ctx.fillStyle='rgb('+value+','+value+','+value+')';
    ctx.beginPath();
    ctx.ellipse(random()*256,random()*256,2+random()*5,1+random()*2,random()*Math.PI,0,Math.PI*2);
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}
