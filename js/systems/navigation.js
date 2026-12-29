// Pedestrian routes follow the mapped roads and paths. Coordinates are in metres.
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t});
const clamp=t=>Math.max(0,Math.min(1,t));
function project(p,a,b){
  const x=b.x-a.x,z=b.z-a.z;
  const t=clamp(((p.x-a.x)*x+(p.z-a.z)*z)/(x*x+z*z||1));
  const point=mix(a,b,t);return {t,point,distance:distance(p,point)};
}
const cross=(x,z,u,v)=>x*v-z*u;
const point=([x,z])=>({x,z});
const factor=kind=>['footway','path','pedestrian'].includes(kind)?1:
  ['primary','secondary','tertiary'].includes(kind)?1.12:1.04;

class Heap {
  constructor(){this.items=[];}
  push(id,score){
    const a=this.items,v={id,score};let i=a.length;a.push(v);
    while(i){const p=(i-1)>>1;if(a[p].score<=score)break;a[i]=a[p];i=p;}
    a[i]=v;
  }
  pop(){
    const a=this.items,first=a[0],last=a.pop();
    if(a.length){let i=0;
      while(i*2+1<a.length){
        let j=i*2+1;if(j+1<a.length&&a[j+1].score<a[j].score)j++;
        if(a[j].score>=last.score)break;a[i]=a[j];i=j;
      }
      a[i]=last;
    }
    return first;
  }
  get size(){return this.items.length;}
}

export class RoadGraph {
  constructor(roads=[],piers=[],{vehicle=false}={}){
    this.nodes=[];this.parts=[];this.links=[];
    const segments=[];
    for(const road of roads){
      if(!Array.isArray(road.p))continue;
      for(let j=1;j<road.p.length;j++){
        const a=point(road.p[j-1]),b=point(road.p[j]);
        if(![a.x,a.z,b.x,b.z].every(Number.isFinite)||distance(a,b)<.05)continue;
        segments.push({a,b,name:road.l||'',kind:road.k,oneway:vehicle&&!!road.oneway,split:[{t:0,p:a},{t:1,p:b}]});
      }
    }
    const split=(s,t,p)=>s.split.push({t:clamp(t),p});
    const joins=[],cells=new Map(),cell=64;
    this.pierAccess=[];
    // Intersect segments within spatial cells, including short gaps at path ends.
    for(let i=0;i<segments.length;i++){
      const s=segments[i],seen=new Set(),a=s.a,b=s.b;
      const x0=Math.floor((Math.min(a.x,b.x)-1)/cell),x1=Math.floor((Math.max(a.x,b.x)+1)/cell);
      const z0=Math.floor((Math.min(a.z,b.z)-1)/cell),z1=Math.floor((Math.max(a.z,b.z)+1)/cell);
      for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
        const key=x+','+z;
        for(const j of cells.get(key)||[]){
          if(seen.has(j))continue;seen.add(j);
          const q=segments[j],c=q.a,d=q.b;
          const rx=b.x-a.x,rz=b.z-a.z,sx=d.x-c.x,sz=d.z-c.z,den=cross(rx,rz,sx,sz);
          if(Math.abs(den)>1e-8){
            const t=cross(c.x-a.x,c.z-a.z,sx,sz)/den,u=cross(c.x-a.x,c.z-a.z,rx,rz)/den;
            if(t>=0&&t<=1&&u>=0&&u<=1){
              const p=mix(a,b,t);split(s,t,p);split(q,u,p);continue;
            }
          }
          for(const [p,other] of [[a,q],[b,q],[c,s],[d,s]]){
            const hit=project(p,other.a,other.b);
            if(hit.distance>.02&&hit.distance<.85){
              split(other,hit.t,hit.point);joins.push([p,hit.point]);
            }
          }
        }
        if(!cells.has(key))cells.set(key,[]);
        cells.get(key).push(i);
      }
    }
    // Attach the two ferry landings to the nearest mapped shore paths.
    const landings=[];
    for(const pier of piers){
      let best=null,seg=null;
      for(const s of segments){
        const hit=project(pier,s.a,s.b);
        if(!best||hit.distance<best.distance){best=hit;seg=s;}
      }
      if(best&&best.distance<80){
        split(seg,best.t,best.point);
        joins.push([{x:pier.x,z:pier.z},best.point,'pier']);
        landings.push({x:pier.x,z:pier.z});
      }
    }
    const ids=new Map();
    const node=p=>{
      const key=Math.round(p.x*10)+','+Math.round(p.z*10);
      if(!ids.has(key)){
        ids.set(key,this.nodes.length);this.nodes.push({x:p.x,z:p.z});this.links.push([]);
      }
      return ids.get(key);
    };
    const edges=new Set();
    const link=(a,b,type,name='',weight=1,oneway=false)=>{
      if(a===b)return;
      const key=(oneway?a+'>'+b:Math.min(a,b)+','+Math.max(a,b))+','+type;
      if(edges.has(key))return;edges.add(key);
      const length=distance(this.nodes[a],this.nodes[b]);
      const edge={a,b,type,name,length,weight};
      this.links[a].push(edge);if(!oneway)this.links[b].push(edge);
    };
    for(const s of segments){
      s.split.sort((a,b)=>a.t-b.t);
      for(let j=1;j<s.split.length;j++){
        const a=node(s.split[j-1].p),b=node(s.split[j].p);
        if(a===b)continue;
        const weight=factor(s.kind);
        link(a,b,'walk',s.name,weight,s.oneway);
        this.parts.push({a,b,name:s.name,weight,oneway:s.oneway});
      }
    }
    for(const [a,b,type] of joins){
      const u=node(a),v=node(b);
      link(u,v,type||'walk',type==='pier'?'Пристань':'');
      if(type==='pier'&&u!==v){
        this.pierAccess.push({a,b});
        this.parts.push({a:u,b:v,name:'Пристань',weight:1,type:'pier'});
      }
    }
    if(landings.length===2)link(node(landings[0]),node(landings[1]),'ferry','Паром через Волгу',1.15);
  }
  nearest(p,limit=12){
    const best=[];
    for(const part of this.parts){
      const hit=project(p,this.nodes[part.a],this.nodes[part.b]);
      if(best.length===limit&&hit.distance>=best[best.length-1].distance)continue;
      best.push({...hit,part});best.sort((a,b)=>a.distance-b.distance);
      if(best.length>limit)best.pop();
    }
    return best;
  }
  between(start,end){
    if(start.part===end.part&&(!start.part.oneway||start.t<=end.t))return [{
      a:start.point,b:end.point,type:start.part.type||'walk',name:start.part.name
    }];
    const n=this.nodes.length,score=new Float64Array(n);score.fill(Infinity);
    const previous=new Array(n),heap=new Heap();
    const heuristic=id=>distance(this.nodes[id],end.point);
    const startIds=start.part.oneway&&start.t>.00001?[start.part.b]:[start.part.a,start.part.b];
    const endIds=end.part.oneway&&end.t<.99999?[end.part.a]:[end.part.a,end.part.b];
    for(const id of startIds){
      score[id]=distance(start.point,this.nodes[id])*start.part.weight;
      heap.push(id,score[id]+heuristic(id));
    }
    let winner=-1,cost=Infinity;
    while(heap.size){
      const item=heap.pop(),id=item.id;
      if(item.score>score[id]+heuristic(id)+1e-7)continue;
      if(item.score>=cost)break;
      if(endIds.includes(id)){
        const total=score[id]+distance(this.nodes[id],end.point)*end.part.weight;
        if(total<cost){cost=total;winner=id;}
      }
      for(const edge of this.links[id]){
        const next=edge.a===id?edge.b:edge.a,g=score[id]+edge.length*edge.weight;
        if(g>=score[next])continue;
        score[next]=g;previous[next]={from:id,edge};heap.push(next,g+heuristic(next));
      }
    }
    if(winner<0)return null;
    const reversed=[];
    let id=winner;
    while(previous[id]){
      const {from,edge}=previous[id];
      reversed.push({a:this.nodes[from],b:this.nodes[id],type:edge.type,name:edge.name});
      id=from;
    }
    return [{a:start.point,b:this.nodes[id],type:start.part.type||'walk',name:start.part.name},
      ...reversed.reverse(),{a:this.nodes[winner],b:end.point,type:end.part.type||'walk',name:end.part.name}];
  }
  route(start,requested,walkable=()=>true,{vehicle=false}={}){
    const clear=(a,b,max=65)=>{
      const d=distance(a,b);if(d>max)return false;
      const count=Math.max(1,Math.ceil(d/1.5));
      for(let i=0;i<=count;i++){
        const p=mix(a,b,i/count);
        if(!walkable(p.x,p.z)&&!this.pierAccess.some(q=>project(p,q.a,q.b).distance<2.1))return false;
      }
      return true;
    };
    if(!vehicle&&clear(start,requested,35)){
      const length=distance(start,requested);
      return {legs:length>.05?[{a:{...start},b:{...requested},type:'walk',name:'Подход к цели'}]:[],
        end:{...requested},requested:{...requested},snapped:false,length};
    }
    const starts=this.nearest(start).filter(s=>clear(start,s.point));
    const ends=this.nearest(requested);
    if(!starts.length||!ends.length)return null;
    for(const s of starts.slice(0,4))for(const e of ends.slice(0,6)){
      if(e.distance>ends[0].distance+12)continue;
      const path=this.between(s,e);if(!path)continue;
      const direct=clear(e.point,requested,vehicle?1:35);
      const legs=[{a:start,b:s.point,type:'walk',name:'Подход'},...path];
      if(direct)legs.push({a:e.point,b:requested,type:'walk',name:'Подход к цели'});
      const valid=legs.filter(l=>distance(l.a,l.b)>.05);
      return {legs:valid,end:direct?{...requested}:e.point,requested:{...requested},snapped:!direct,
        length:valid.reduce((sum,l)=>sum+distance(l.a,l.b),0)};
    }
    return null;
  }
}

export class Navigator {
  constructor(world){this.world=world;this.graphs={};this.mode='walk';this.destination=null;this.route=null;this.last=null;this.elapsed=0;}
  setDestination(point,player,mode='walk'){
    this.destination={x:point.x,z:point.z,name:point.name||''};this.mode=mode;
    this.ensureGraph();
    this.refresh(player);
  }
  ensureGraph(){
    if(!this.graphs[this.mode]){
      const vehicle=this.mode==='drive';
      const roads=vehicle?this.world.city.roads.filter(r=>!['footway','path','pedestrian'].includes(r.k)):this.world.city.roads;
      this.graphs[this.mode]=new RoadGraph(roads,vehicle?[]:this.world.ferryPiers||[],{vehicle});
    }
  }
  clear(){this.destination=this.route=this.last=null;this.elapsed=0;}
  refresh(player){
    if(!this.destination)return;
    this.last={x:player.x,z:player.z};
    this.route=this.graphs[this.mode].route(player,this.destination,(x,z)=>this.world.isWalkable(x,z),{vehicle:this.mode==='drive'});
    this.elapsed=0;
  }
  update(dt,player,mode='walk'){
    if(!this.destination)return false;
    if(mode!==this.mode){
      this.mode=mode;this.ensureGraph();this.refresh(player);return true;
    }
    this.elapsed+=dt;
    if(this.elapsed<1)return false;
    this.elapsed=0;
    if(this.last&&distance(this.last,player)<5)return false;
    this.refresh(player);return true;
  }
  guidance(player){
    if(!this.destination)return null;
    if(!this.route)return {text:'Маршрут по карте не найден',remaining:null};
    const {legs,end}=this.route;
    if(distance(player,end)<5)return {text:'Вы у цели',remaining:0};
    let point=end,look=12,first=null;
    for(const leg of legs){
      const len=distance(leg.a,leg.b);
      if(len<.1)continue;
      first??=leg;
      if(len>=look){point=mix(leg.a,leg.b,look/len);break;}
      look-=len;
    }
    return {text:first?.type==='ferry'?'Переправа на пароме':first?.name||'Идите к цели',
      remaining:this.route.length,point};
  }
}

export const routeDistance=distance;
