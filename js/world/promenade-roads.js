// Bounds sampled along the street include bends between the endpoints.
export function streetSectionBounds(chain, from, to, margin = 0) {
  const bounds={minX:Infinity,minZ:Infinity,maxX:-Infinity,maxZ:-Infinity};
  const count=Math.max(1,Math.ceil((to-from)/12));
  for(let i=0;i<=count;i++){
    const [x,z]=chain.at(from+(to-from)*i/count);
    bounds.minX=Math.min(bounds.minX,x-margin);bounds.maxX=Math.max(bounds.maxX,x+margin);
    bounds.minZ=Math.min(bounds.minZ,z-margin);bounds.maxZ=Math.max(bounds.maxZ,z+margin);
  }
  return bounds;
}

export function withinStreetBounds(x,z,b) {
  return x>=b.minX&&x<=b.maxX&&z>=b.minZ&&z<=b.maxZ;
}

function segmentOverlapsBounds(a,b,box) {
  return Math.max(a[0],b[0])>=box.minX&&Math.min(a[0],b[0])<=box.maxX&&
    Math.max(a[1],b[1])>=box.minZ&&Math.min(a[1],b[1])<=box.maxZ;
}

// Clip mapped surfaces that lie under the modeled pedestrian boulevard.
// Other named streets and their carriageways are preserved.
export function roadsWithPromenade(roads, chain, sections) {
  const walks=(sections||[]).filter(s=>s.kind==='promenade'||s.kind==='plaza');
  if(!chain||!walks.length)return roads;
  const bounds=walks.map(w=>streetSectionBounds(chain,Number(w.from),Number(w.to),80));
  const result=[];
  for(const road of roads||[]){
    if(!Array.isArray(road.p)||road.p.length<2){result.push(road);continue;}
    const motor=/моторостроител/i.test(road.l||'');
    const foot=['footway','path','pedestrian'].includes(road.k);
    const access=!road.l && (road.k==='service'||foot);
    if(!motor&&!access){result.push(road);continue;}
    // Avoid projecting every segment of the city onto the street.
    const near=road.p.some((p,i)=>bounds.some(b=>withinStreetBounds(...p,b)||
      (i>0&&segmentOverlapsBounds(road.p[i-1],p,b))));
    if(!motor&&!near){result.push(road);continue;}
    let part=[],parts=[],removed=false;
    const finish=()=>{if(part.length>=2)parts.push(part);part=[];};
    for(let i=1;i<road.p.length;i++){
      const a=road.p[i-1],b=road.p[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(len<.01)continue;
      const n=Math.max(1,Math.ceil(len/.75));
      const point=t=>[a[0]+(b[0]-a[0])*t/n,a[1]+(b[1]-a[1])*t/n];
      for(let j=0;j<n;j++){
        const p=chain.project(...point(j+.5));
        const section=walks.find(s=>p.s>=Number(s.from)&&p.s<=Number(s.to));
        const width=Number(section?.halfWidth)||7;
        // Parallel footways in the landscaped strip are replaced by the boulevard surface.
        const dir=chain.dir(p.s),dx=(b[0]-a[0])/len,dz=(b[1]-a[1])/len;
        const parallel=Math.abs(dx*dir[0]+dz*dir[1]);
        const radius=motor?3:foot?width+(Number(section?.lawn)||0):
          width+(Number(road.w)||4)/2*parallel+.15;
        if(section&&p.distance<radius){removed=true;finish();continue;}
        if(!part.length)part.push(point(j));
        part.push(point(j+1));
      }
    }
    finish();
    if(!removed)result.push(road);
    else for(const p of parts)result.push({...road,p});
  }
  return result;
}
