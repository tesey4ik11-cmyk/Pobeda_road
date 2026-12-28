// Geometry derived from the two separately mapped carriageways.
export const isVictoryAvenue = road => /50[ -]*лет(?:ия|ие)?\s+победы/i.test(String(road?.l || ''));
const cross = (a,b) => a[0]*b[1]-a[1]*b[0];
const sub = (a,b) => [a[0]-b[0],a[1]-b[1]];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1];
const unit = v => { const n=Math.hypot(...v)||1; return [v[0]/n,v[1]/n]; };
export const roadWidth = r => Math.max(2,Number(r?.w)||6.5);
export function victorySignalColor(time,offset,axis) {
  const t=(time+offset)%46;
  return t<18?(axis===0?2:0):t<21?(axis===0?1:0):
    t<23?0:t<41?(axis===1?2:0):t<44?(axis===1?1:0):0;
}

function segments(road) {
  const out=[];
  for(let i=1;i<(road.p?.length||0);i++) {
    const a=road.p[i-1],b=road.p[i],v=sub(b,a),length=Math.hypot(...v);
    if(length>.1)out.push({a,b,v,length,dir:unit(v),road});
  }
  return out;
}

function project(p,s) {
  const t=Math.max(0,Math.min(1,dot(sub(p,s.a),s.v)/(s.length*s.length)));
  return [s.a[0]+t*s.v[0],s.a[1]+t*s.v[1]];
}

export function makeVictoryLayout(roads) {
  const avenues=(roads||[]).filter(isVictoryAvenue);
  const lanes=avenues.flatMap(segments);
  const nearestOpposite=(p,dir,road)=>{
    let best=null,dist=Infinity;
    for(const s of lanes) {
      if(s.road===road || dot(s.dir,dir)>-.8)continue;
      const q=project(p,s),v=sub(q,p),d=Math.hypot(...v);
      if(d<roadWidth(road)/2+roadWidth(s.road)/2+.35 || d>25)continue;
      // Avoid connecting a point to the far end of another segment.
      if(Math.abs(dot(v,dir))>2.8 || d>=dist)continue;
      best={point:q,road:s.road,distance:d};dist=d;
    }
    return best;
  };
  const medianAt=(p,dir,road)=>{
    const other=nearestOpposite(p,dir,road);
    if(!other)return null;
    const v=sub(other.point,p),side= Math.sign(cross(dir,v));
    if(!side)return null;
    const normal=[-dir[1]*side,dir[0]*side];
    const offset=(other.distance+roadWidth(road)/2-roadWidth(other.road)/2)/2;
    return {point:[p[0]+normal[0]*offset,p[1]+normal[1]*offset],side,normal,other};
  };
  const allCross=(roads||[]).filter(r=>!isVictoryAvenue(r)&&
    ['primary','secondary','tertiary','unclassified','residential'].includes(r.k)&&roadWidth(r)>=5);
  const junctions=[];
  for(const a of lanes)for(const road of allCross)for(const b of segments(road)) {
    const den=cross(a.v,b.v);
    if(Math.abs(cross(a.dir,b.dir))<.55 || Math.abs(den)<.001)continue;
    const delta=sub(b.a,a.a),t=cross(delta,b.v)/den,u=cross(delta,a.v)/den;
    if(t< -2/a.length || t>1+2/a.length || u< -3/b.length || u>1+3/b.length)continue;
    const hit=[a.a[0]+a.v[0]*t,a.a[1]+a.v[1]*t];
    const median=medianAt(hit,a.dir,a.road);
    const center=median?.point||hit;
    let j=junctions.find(j=>Math.hypot(j.x-center[0],j.z-center[1])<20);
    if(!j) {
      j={x:center[0],z:center[1],name:road.l||'',crossRoad:road,crossDir:b.dir,
        avenueDir:a.dir,avenueRoad:a.road,lanes:[],crossings:[]};
      junctions.push(j);
    }
    if(!j.lanes.includes(a.road))j.lanes.push(a.road);
    j.crossings.push(hit);
  }
  const cells=new Map(),cell=8;
  for(const road of avenues)for(const sample of sampleLane(road,2)) {
    const m=medianAt(sample.point,sample.dir,road);
    if(!m)continue;
    const r=Math.max(2.2,(m.other.distance-roadWidth(road)/2-roadWidth(m.other.road)/2)/2);
    const item={x:m.point[0],z:m.point[1],r};
    for(let x=Math.floor((item.x-r-3)/cell);x<=Math.floor((item.x+r+3)/cell);x++)
      for(let z=Math.floor((item.z-r-3)/cell);z<=Math.floor((item.z+r+3)/cell);z++) {
        const key=x+','+z;if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(item);
      }
  }
  const isMedian=(x,z,padding=0)=>(cells.get(Math.floor(x/cell)+','+Math.floor(z/cell))||[])
    .some(p=>Math.hypot(x-p.x,z-p.z)<p.r+padding+1);
  return {avenues,lanes,nearestOpposite,medianAt,junctions,isMedian,
    nearJunction:(x,z,r=12)=>junctions.some(j=>Math.hypot(j.x-x,j.z-z)<r)};
}

export function sampleLane(road,step=2) {
  const samples=[];let distance=0;
  for(const s of segments(road)) {
    const n=Math.ceil(s.length/step);
    for(let i=0;i<n;i++) {
      const t=(i+.5)/n;
      samples.push({point:[s.a[0]+s.v[0]*t,s.a[1]+s.v[1]*t],dir:s.dir,
        start:[s.a[0]+s.v[0]*i/n,s.a[1]+s.v[1]*i/n],
        end:[s.a[0]+s.v[0]*(i+1)/n,s.a[1]+s.v[1]*(i+1)/n],
        distance:distance+s.length*t});
    }
    distance+=s.length;
  }
  return samples;
}
