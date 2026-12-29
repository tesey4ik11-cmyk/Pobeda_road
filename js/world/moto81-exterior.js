import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import {mergeGeometries} from './street-arc.js?v=2026-12-29-28';
import {moto81Layout} from './moto81-layout.js?v=2026-12-29-28';

export function buildMoto81Exterior(pad,terrain=null){
  const group=new T.Group(),layout=moto81Layout(pad?.building?.p);
  if(!layout)return group;
  group.name='Моторостроителей, 81 · подъезды и лоджия';
  const solid=[],glass=[],base=pad.padY;
  function box(bucket,origin,angle,x,y,z,w,h,d,color){
    const g=new T.BoxGeometry(w,h,d);
    if(color!==undefined){
      const c=new T.Color(color),n=g.attributes.position.count,colors=new Float32Array(n*3);
      for(let j=0;j<n;j++)c.toArray(colors,j*3);
      g.setAttribute('color',new T.BufferAttribute(colors,3));
    }
    g.translate(x,y,z).rotateY(angle).translate(origin.x,base,origin.z);bucket.push(g);
  }
  function sign(origin,angle,num){
    if(typeof document==='undefined')return;
    const c=document.createElement('canvas');c.width=128;c.height=64;
    const g=c.getContext('2d');g.fillStyle='#244b69';g.fillRect(0,0,128,64);
    g.strokeStyle='#e8eee8';g.lineWidth=3;g.strokeRect(4,4,120,56);
    g.fillStyle='#fff';g.font='bold 40px Arial';g.textAlign='center';g.fillText(String(num),64,46);
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
    const mesh=new T.Mesh(new T.PlaneGeometry(.46,.23),new T.MeshStandardMaterial({map}));
    mesh.rotation.y=angle;
    mesh.position.set(origin.x+Math.sin(angle)*.34,base+2.35,origin.z+Math.cos(angle)*.34);
    group.add(mesh);
  }
  const a=layout.angle,concrete=0x9d998e,trim=0xbeb9ad,door=0x414d50,metal=0x6c7475;
  layout.entries.forEach((p,i)=>{
    const b=(x,y,z,w,h,d,c)=>box(solid,p,a,x,y,z,w,h,d,c);
    b(0,1.27,.14,1.65,2.54,.29,trim);
    b(0,1.24,.31,1.32,2.29,.12,door);
    b(.40,1.25,.39,.045,.36,.065,0xc1b499);
    b(-.24,1.78,.38,.53,.49,.035,0x61787d);
    b(0,2.69,.75,2.7,.17,1.65,trim);
    b(0,.12,.65,2.2,.24,1.4,concrete);
    b(0,.075,1.52,2.05,.15,.4,concrete);
    for(const s of [-1,1]){
      b(s*1.14,1.45,1.17,.055,2.35,.055,metal);
      b(s*1.14,.73,.77,.045,.045,1.06,metal);
    }
    for(let j=0;j<5;j++){
      const out=1.98+j*.66;
      const x=p.x+layout.nx*out,z=p.z+layout.nz*out;
      const y=terrain?.sampleHeight?.(x,z)??base;
      b(0,y-base+.035,out,1.72,.10,.64,j%2?0xa9a59a:0xb1ada2);
    }
    sign(p,a,i+1);
  });
  const p=layout.balcony,back=a+Math.PI,floor=9;
  const b=(x,y,z,w,h,d,c)=>box(solid,p,back,x,floor+y,z,w,h,d,c);
  const gl=(x,y,z,w,h,d)=>box(glass,p,back,x,floor+y,z,w,h,d);
  b(0,.045,.59,3.35,.16,1.32,trim);
  b(0,2.89,.59,3.35,.13,1.32,trim);
  b(0,.5,1.20,3.25,.81,.10,0x989d99);
  gl(0,1.88,1.21,3.17,1.9,.035);
  for(const s of [-1,1]){
    b(s*1.6,.5,.61,.09,.81,1.2,0x989d99);
    gl(s*1.6,1.88,.61,.035,1.9,1.2);
    b(s*1.6,1.89,.03,.07,1.96,.07,trim);
  }
  for(let i=0;i<=4;i++)b(-1.6+i*.8,1.89,1.23,.055,1.97,.065,trim);
  for(const y of [.94,2.34,2.83])b(0,y,1.23,3.24,.055,.065,trim);
  for(const [parts,mat] of [
    [solid,new T.MeshStandardMaterial({vertexColors:true,roughness:.8})],
    [glass,new T.MeshStandardMaterial({color:0x9fc1c8,transparent:true,opacity:.27,roughness:.21,depthWrite:false})]
  ])if(parts.length)group.add(new T.Mesh(mergeGeometries(parts),mat));
  return group;
}
