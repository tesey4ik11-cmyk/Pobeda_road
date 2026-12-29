import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';

const widths={primary:14,secondary:12,tertiary:9.5,residential:6.5,service:4,unclassified:6.5,living_street:5.5,footway:2.5,path:2};

function waterTexture(){
  const c=document.createElement('canvas');c.width=256;c.height=128;
  const ctx=c.getContext('2d'),im=ctx.createImageData(c.width,c.height);
  for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
    const u=(x-127.5)/120,v=(y-63.5)/57;
    const edge=1-u*u-v*v+.13*Math.sin(u*11+v*5)+.08*Math.sin(u*23-v*13)+.04*Math.sin(v*31+u*7);
    const a=Math.max(0,Math.min(1,edge*8)),ripple=Math.sin(y*1.7+Math.sin(x*.085)*1.3)*2.5;
    const sky=13*(1-y/128),i=(y*c.width+x)*4;
    im.data[i]=107+sky+ripple;im.data[i+1]=130+sky+ripple;im.data[i+2]=146+sky+ripple;im.data[i+3]=255*a;
  }
  ctx.putImageData(im,0,0);const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;return map;
}

// Small, slope-aligned water decals are streamed near the player.
export class Puddles {
  constructor(world){
    this.world=world;this.cells=new Map();this.key='';let seed=18379;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(const road of world.city.roads||[]){
      const points=road.p;if(!Array.isArray(points)||points.length<2)continue;
      const foot=['footway','path','pedestrian'].includes(road.k),w=Number(road.carriageway)||Number(road.w)||widths[road.k]||6.5;
      let next=rand()*(foot?55:32);
      for(let i=1;i<points.length;i++){
        const [ax,az]=points[i-1],[bx,bz]=points[i],dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
        if(len<.01)continue;
        while(next<len){
          const t=next/len,side=(rand()<.5?-1:1)*w*(.21+rand()*.12),x=ax+dx*t-dz/len*side,z=az+dz*t+dx/len*side;
          if(world.isOnRoad(x,z)&&!world.isWaterAt(x,z)&&!world.isPointBlocked(x,z,.3)){
            const p={x,z,yaw:Math.atan2(-dz,dx)+(rand()<.5?Math.PI:0),length:(1.3+rand()*2.5)*(foot?.65:1),
              width:Math.min(w*.33,.56+rand()*1.04)*(foot?.75:1),spring:rand()<.62};
            const key=Math.floor(x/80)+','+Math.floor(z/80);if(!this.cells.has(key))this.cells.set(key,[]);this.cells.get(key).push(p);
          }
          next+=foot?35+rand()*42:19+rand()*28;
        }
        next-=len;
      }
    }
    const geo=new T.PlaneGeometry(1,1).rotateX(-Math.PI/2);
    this.mesh=new T.InstancedMesh(geo,new T.MeshStandardMaterial({map:waterTexture(),transparent:true,opacity:.68,
      roughness:.13,metalness:.18,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3}),160);
    this.mesh.name='seasonal-puddles';this.mesh.count=0;this.mesh.frustumCulled=false;world.scene.add(this.mesh);
  }
  update(season,player){
    if(!player||!['spring','autumn'].includes(season)){this.mesh.visible=false;this.key='';return;}
    this.mesh.visible=true;const cx=Math.floor(player.x/80),cz=Math.floor(player.z/80),key=cx+','+cz+':'+season;
    if(key===this.key)return;this.key=key;this.mesh.material.opacity=season==='autumn'?.72:.48;
    const list=[];
    for(let x=cx-2;x<=cx+2;x++)for(let z=cz-2;z<=cz+2;z++)for(const p of this.cells.get(x+','+z)||[]){
      if(season==='spring'&&!p.spring)continue;
      const d=(p.x-player.x)**2+(p.z-player.z)**2;if(d<145**2)list.push({p,d});
    }
    list.sort((a,b)=>a.d-b.d);const count=Math.min(160,list.length),m=new T.Matrix4(),q=new T.Quaternion(),tilt=new T.Quaternion(),yaw=new T.Quaternion();
    const up=new T.Vector3(0,1,0),n=new T.Vector3(),pos=new T.Vector3(),scale=new T.Vector3(),h=(x,z)=>this.world.sampleHeight(x,z);
    for(let i=0;i<count;i++){
      const {x,z,yaw:angle,length,width}=list[i].p,y=h(x,z);
      n.set(h(x-.4,z)-h(x+.4,z),.8,h(x,z-.4)-h(x,z+.4)).normalize();
      tilt.setFromUnitVectors(up,n);yaw.setFromAxisAngle(up,angle);q.copy(tilt).multiply(yaw);
      m.compose(pos.set(x,y+.025,z),q,scale.set(length,1,width));this.mesh.setMatrixAt(i,m);
    }
    this.mesh.count=count;this.mesh.instanceMatrix.needsUpdate=true;
  }
}
