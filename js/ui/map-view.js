export class MapView {
  constructor(bounds){
    this.bounds=bounds;this.width=1;this.height=1;this.zoom=1;
    this.center={x:(bounds.minX+bounds.maxX)/2,z:(bounds.minZ+bounds.maxZ)/2};
  }
  get fitScale(){
    const b=this.bounds;
    return Math.max(.00001,Math.min(Math.max(1,this.width-48)/(b.maxX-b.minX),
      Math.max(1,this.height-48)/(b.maxZ-b.minZ)));
  }
  get scale(){return this.fitScale*this.zoom;}
  screen(p){return {x:(p.x-this.center.x)*this.scale+this.width/2,z:(p.z-this.center.z)*this.scale+this.height/2};}
  world(x,y){return {x:(x-this.width/2)/this.scale+this.center.x,z:(y-this.height/2)/this.scale+this.center.z};}
  resize(w,h){this.width=Math.max(1,w);this.height=Math.max(1,h);this.clamp();}
  clamp(){
    const b=this.bounds,cx=(b.minX+b.maxX)/2,cz=(b.minZ+b.maxZ)/2;
    const dx=Math.max(0,((b.maxX-b.minX)-this.width/this.scale)/2)+24/this.scale;
    const dz=Math.max(0,((b.maxZ-b.minZ)-this.height/this.scale)/2)+24/this.scale;
    this.center.x=Math.max(cx-dx,Math.min(cx+dx,this.center.x));
    this.center.z=Math.max(cz-dz,Math.min(cz+dz,this.center.z));
  }
  fit(){
    const b=this.bounds;
    this.zoom=1;this.center={x:(b.minX+b.maxX)/2,z:(b.minZ+b.maxZ)/2};this.clamp();
  }
  pan(dx,dy){this.center.x-=dx/this.scale;this.center.z-=dy/this.scale;this.clamp();}
  zoomAt(factor,x=this.width/2,y=this.height/2){
    const before=this.world(x,y);
    this.zoom=Math.max(1,Math.min(32,this.zoom*factor));
    const after=this.world(x,y);
    this.center.x+=before.x-after.x;this.center.z+=before.z-after.z;this.clamp();
  }
  focus(p,zoom=12){this.zoom=Math.max(1,Math.min(32,zoom));this.center={x:p.x,z:p.z};this.clamp();}
  fitPoints(points){
    if(!points.length)return;
    let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
    for(const p of points){minX=Math.min(minX,p.x);maxX=Math.max(maxX,p.x);minZ=Math.min(minZ,p.z);maxZ=Math.max(maxZ,p.z);}
    const scale=Math.min(Math.max(1,this.width*.72)/Math.max(1,maxX-minX),
      Math.max(1,this.height*.78)/Math.max(1,maxZ-minZ));
    this.focus({x:(minX+maxX)/2,z:(minZ+maxZ)/2},scale/this.fitScale);
  }
}
