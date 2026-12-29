import {MapView} from './map-view.js?v=2026-12-29-31';

const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const shortName=s=>String(s||'').replace(/^улица /i,'ул. ').replace(/^проспект /i,'пр. ');
const normalized=s=>String(s).toLowerCase().replaceAll('ё','е').trim();
function inPolygon(p,poly){
  let inside=false;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [x,z]=poly[i],[u,v]=poly[j];
    if((z>p.z)!==(v>p.z)&&p.x<(u-x)*(p.z-z)/(v-z)+x)inside=!inside;
  }
  return inside;
}
function polygonPath(polys){
  const path=new Path2D();
  for(const item of polys||[]){
    const p=item.p||item.polygon||item;
    if(!Array.isArray(p)||p.length<3)continue;
    path.moveTo(...p[0]);for(const q of p.slice(1))path.lineTo(...q);path.closePath();
  }
  return path;
}
function baseLayers(world){
  const roads=[new Path2D(),new Path2D(),new Path2D()],labels=[];
  for(const road of world.city.roads||[]){
    if(!road.p?.length)continue;
    const layer=['footway','path','pedestrian'].includes(road.k)?0:
      ['primary','secondary','tertiary'].includes(road.k)?2:1;
    const path=roads[layer];path.moveTo(...road.p[0]);
    for(let i=1;i<road.p.length;i++){
      const a=road.p[i-1],b=road.p[i];path.lineTo(...b);
      const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
      if(road.l&&length>12)labels.push({x:(a[0]+b[0])/2,z:(a[1]+b[1])/2,length,name:shortName(road.l),layer});
    }
  }
  return {roads,labels,green:polygonPath(world.greenPolygons),water:polygonPath(world.waterPolygons),
    buildings:polygonPath(world.city.buildings)};
}

export class FullMap {
  constructor({world,navigator,getPlayer,getMode,onClose,onChange}){
    Object.assign(this,{world,navigator,getPlayer,getMode,onClose,onChange});
    this.root=document.getElementById('modal-map');this.canvas=document.getElementById('map-canvas');
    this.ctx=this.canvas.getContext('2d');this.view=new MapView(world.bounds);
    this.opened=false;this.pointers=new Map();this.gesture=false;this.layers=null;this.frame=0;
    this.status=document.getElementById('map-status');
    this.destinationLabel=document.getElementById('map-destination');
    document.getElementById('map-close').addEventListener('click',()=>onClose());
    document.getElementById('map-done').addEventListener('click',()=>onClose());
    document.getElementById('map-plus').addEventListener('click',()=>this.zoom(1.7));
    document.getElementById('map-minus').addEventListener('click',()=>this.zoom(1/1.7));
    document.getElementById('map-fit').addEventListener('click',()=>{this.view.fit();this.request();});
    document.getElementById('map-route-fit').addEventListener('click',()=>{
      const r=this.navigator.route;if(!r)return;
      this.view.fitPoints(r.legs.flatMap(l=>[l.a,l.b]));this.request();
    });
    document.getElementById('map-player').addEventListener('click',()=>{
      this.view.focus(this.getPlayer().position,12);this.request();
    });
    document.getElementById('map-clear').addEventListener('click',()=>{
      navigator.clear();this.onChange();this.updateStatus();this.request();
    });
    const toggle=document.getElementById('map-places-toggle');
    toggle.addEventListener('click',()=>{
      const open=this.root.classList.toggle('show-places');toggle.setAttribute('aria-expanded',String(open));
    });
    document.getElementById('map-search').addEventListener('input',()=>this.renderPlaces());
    this.bindCanvas();
    this.resizeObserver=new ResizeObserver(()=>{if(this.opened)this.resize();});
    this.resizeObserver.observe(this.canvas);
    window.addEventListener('keydown',e=>{
      if(!this.opened)return;
      const typing=e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement;
      if(e.code==='Escape'||(e.code==='KeyL'&&!typing)){
        e.preventDefault();e.stopPropagation();onClose();return;
      }
      if(e.target!==this.canvas)return;
      const moves={ArrowLeft:[70,0],ArrowRight:[-70,0],ArrowUp:[0,70],ArrowDown:[0,-70]};
      if(moves[e.key]){e.preventDefault();this.view.pan(...moves[e.key]);this.request();}
      else if(e.key==='+'||e.key==='='){e.preventDefault();this.zoom(1.7);}
      else if(e.key==='-'){e.preventDefault();this.zoom(1/1.7);}
      else if(e.key==='Enter'||e.key===' '){e.preventDefault();this.select(this.view.center);}
    },true);
  }
  open(){
    this.opened=true;
    if(!this.layers){this.layers=baseLayers(this.world);this.buildPlaces();this.renderPlaces();}
    this.resize();this.updateStatus();this.request();
    this.canvas.focus({preventScroll:true});
  }
  close(){
    this.opened=false;this.pointers.clear();this.gesture=false;this.root.classList.remove('show-places');
    document.getElementById('map-places-toggle').setAttribute('aria-expanded','false');
  }
  buildPlaces(){
    const places=[],seen=new Set(),add=(name,point,kind)=>{
      const key=normalized(name);if(!key||seen.has(key))return;
      seen.add(key);places.push({name,point,kind,key});
    };
    const priority=['voskresensky','park-pobedy','yubileynaya','krestovozdvizhensky'];
    const monuments=[...(this.world.monuments||[])].sort((a,b)=>{
      const rank=m=>priority.includes(m.id)?priority.indexOf(m.id):priority.length;
      return rank(a)-rank(b);
    });
    for(const m of monuments)add(m.def.name,{x:m.position.x,z:m.position.z},'Место');
    this.featureCount=places.length;
    for(const b of this.world.city.buildings||[]){
      if(!b.hn||!b.st||!b.p?.length)continue;
      const p=b.p.reduce((s,[x,z])=>({x:s.x+x/b.p.length,z:s.z+z/b.p.length}),{x:0,z:0});
      add(b.st+', '+b.hn,p,'Адрес');
    }
    for(const r of this.world.city.roads||[]){
      if(!r.l||!r.p?.length)continue;
      const [x,z]=r.p[Math.floor(r.p.length/2)];add(r.l,{x,z},'Улица');
    }
    this.places=places;
  }
  renderPlaces(){
    const list=document.getElementById('map-place-list'),q=normalized(document.getElementById('map-search').value);
    if(!this.places)return;
    list.replaceChildren();
    const results=q?this.places.filter(p=>p.key.includes(q)).slice(0,12):this.places.slice(0,Math.min(6,this.featureCount));
    if(!results.length){const p=document.createElement('p');p.textContent='Ничего не найдено';list.append(p);return;}
    for(const result of results){
      const button=document.createElement('button');button.type='button';
      const title=document.createElement('span'),kind=document.createElement('small');
      title.textContent=result.name;kind.textContent=result.kind;button.append(title,kind);
      button.addEventListener('click',()=>{
        this.choose(result.name,result.point);this.view.focus(result.point,12);
        this.root.classList.remove('show-places');
        document.getElementById('map-places-toggle').setAttribute('aria-expanded','false');this.request();
      });
      list.append(button);
    }
  }
  resize(){
    const r=this.canvas.getBoundingClientRect();
    if(r.width<2||r.height<2)return;
    this.dpr=Math.min(2,window.devicePixelRatio||1);
    this.canvas.width=Math.round(r.width*this.dpr);this.canvas.height=Math.round(r.height*this.dpr);
    this.view.resize(r.width,r.height);this.request();
  }
  zoom(f,x=this.view.width/2,y=this.view.height/2){this.view.zoomAt(f,x,y);this.request();}
  bindCanvas(){
    const c=this.canvas,local=e=>{const r=c.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
    c.addEventListener('wheel',e=>{
      e.preventDefault();const p=local(e);this.zoom(Math.exp(-Math.max(-120,Math.min(120,e.deltaY))*.003),p.x,p.y);
    },{passive:false});
    c.addEventListener('pointerdown',e=>{
      if(e.button!==0&&e.pointerType==='mouse')return;
      const p=local(e);this.pointers.set(e.pointerId,{...p,start:p});
      if(this.pointers.size>1)this.gesture=true;
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove',e=>{
      const old=this.pointers.get(e.pointerId);if(!old)return;
      const p=local(e),before=[...this.pointers.values()].map(q=>({x:q.x,y:q.y}));
      const next={...p,start:old.start};this.pointers.set(e.pointerId,next);
      if(this.pointers.size>=2){
        this.gesture=true;
        const after=[...this.pointers.values()],mid=a=>({x:(a[0].x+a[1].x)/2,y:(a[0].y+a[1].y)/2});
        const a=mid(before),b=mid(after),d=q=>Math.hypot(q[0].x-q[1].x,q[0].y-q[1].y);
        this.view.pan(b.x-a.x,b.y-a.y);
        if(d(before)>5)this.view.zoomAt(d(after)/d(before),b.x,b.y);
        this.request();
      }else if(this.gesture||Math.hypot(p.x-old.start.x,p.y-old.start.y)>5){
        this.gesture=true;this.view.pan(p.x-old.x,p.y-old.y);this.request();
      }
    });
    const end=(e,cancel)=>{
      const p=this.pointers.get(e.pointerId);if(!p)return;
      if(!cancel&&!this.gesture&&this.pointers.size===1){
        const q=local(e),hit=this.hits?.find(h=>q.x>=h.x&&q.x<=h.x+h.w&&q.y>=h.y&&q.y<=h.y+h.h);
        if(hit)this.choose(hit.name,hit.point);
        else this.select(this.view.world(q.x,q.y));
      }
      this.pointers.delete(e.pointerId);if(!this.pointers.size)this.gesture=false;
    };
    c.addEventListener('pointerup',e=>end(e,false));
    c.addEventListener('pointercancel',e=>end(e,true));
    c.addEventListener('lostpointercapture',e=>end(e,true));
  }
  nameAt(p){
    let best=null,d=Math.min(60,12/this.view.scale);
    for(const m of this.world.monuments||[]){
      const l=dist(p,m.position);if(l<d){best=m;d=l;}
    }
    if(best)return {name:best.def.name,point:{x:best.position.x,z:best.position.z}};
    for(const b of this.world.city.buildings||[]){
      if(b.hn&&b.p?.length&&inPolygon(p,b.p))return {name:[b.st,b.hn].filter(Boolean).join(', '),point:p};
    }
    let name='',near=35;
    for(const r of this.world.city.roads||[]){
      if(!r.l)continue;
      for(let i=1;i<r.p.length;i++){
        const [x,z]=r.p[i-1],[u,v]=r.p[i],dx=u-x,dz=v-z;
        const t=Math.max(0,Math.min(1,((p.x-x)*dx+(p.z-z)*dz)/(dx*dx+dz*dz||1)));
        const l=Math.hypot(p.x-x-t*dx,p.z-z-t*dz);
        if(l<near){near=l;name=r.l;}
      }
    }
    return {name:name||'Точка на карте',point:p};
  }
  select(p){
    const {name,point}=this.nameAt(p);
    this.choose(name,point);
  }
  choose(name,point){
    this.navigator.setDestination({...point,name},this.getPlayer().position,this.getMode());
    this.onChange();this.updateStatus();this.request();
  }
  updateStatus(){
    const n=this.navigator,r=n.route;
    this.destinationLabel.textContent=n.destination?.name||'Выберите место на карте';
    const length=m=>m>=1000?(m/1000).toFixed(1)+' км':Math.max(1,Math.round(m))+' м';
    this.status.textContent=!n.destination?'Нажмите на карту, чтобы проложить маршрут':
      !r?(n.mode==='drive'?'Автомобильный маршрут не найден':'Маршрут по карте не найден'):
      (n.mode==='drive'?'На автомобиле':'Пешком')+' · '+length(r.length)+(r.snapped?' · до ближайшего подхода':'')+
      (r.legs.some(l=>l.type==='ferry')?' · с переправой на пароме':'');
    document.getElementById('map-clear').disabled=!n.destination;
    document.getElementById('map-route-fit').disabled=!r?.legs.length;
  }
  request(){
    if(!this.opened||this.frame)return;
    this.frame=requestAnimationFrame(()=>{this.frame=0;if(this.opened)this.draw();});
  }
  draw(){
    const ctx=this.ctx,v=this.view,s=v.scale,b=this.world.bounds,d=this.dpr||1;
    ctx.setTransform(d,0,0,d,0,0);ctx.fillStyle='#18221f';ctx.fillRect(0,0,v.width,v.height);
    const ox=v.width/2-v.center.x*s,oy=v.height/2-v.center.z*s;
    ctx.setTransform(d*s,0,0,d*s,d*ox,d*oy);
    ctx.fillStyle='#344038';ctx.fillRect(b.minX,b.minZ,b.maxX-b.minX,b.maxZ-b.minZ);
    ctx.fillStyle='#3c593d';ctx.fill(this.layers.green);
    ctx.fillStyle='#235b76';ctx.fill(this.layers.water);
    ctx.fillStyle='#586059';ctx.fill(this.layers.buildings);
    ctx.lineJoin=ctx.lineCap='round';
    for(const [i,col,metres,min] of [[0,'#81917d',1.8,.65],[1,'#a2a79c',4,1.05],[2,'#d1c39f',6.5,1.8]]){
      ctx.strokeStyle=col;ctx.lineWidth=Math.max(metres,min/s);ctx.stroke(this.layers.roads[i]);
    }
    ctx.setTransform(d,0,0,d,0,0);
    const screen=p=>v.screen(p),occupied=[];
    this.hits=[];
    const reserve=(x,y,w,h)=>{
      const r={x:x-w/2,y:y-h/2,w,h};
      if(r.x<3||r.y<3||r.x+w>v.width-3||r.y+h>v.height-3)return false;
      if(occupied.some(o=>r.x<o.x+o.w&&r.x+w>o.x&&r.y<o.y+o.h&&r.y+h>o.y))return false;
      occupied.push(r);return true;
    };
    const route=this.navigator.route;
    if(route){
      for(const type of ['walk','ferry','pier']){
        ctx.beginPath();
        for(const l of route.legs)if(l.type===type){
          const a=screen(l.a),z=screen(l.b);ctx.moveTo(a.x,a.z);ctx.lineTo(z.x,z.z);
        }
        ctx.setLineDash(type==='ferry'?[9,7]:[]);
        ctx.strokeStyle='#102824';ctx.lineWidth=7;ctx.stroke();
        ctx.strokeStyle=type==='ferry'?'#78c7ff':'#55f2c5';ctx.lineWidth=3.5;ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    const markers=[];
    for(const m of this.world.monuments||[]){
      const p=screen(m.position);
      if(p.x<0||p.z<0||p.x>v.width||p.z>v.height)continue;
      ctx.beginPath();ctx.arc(p.x,p.z,4.5,0,Math.PI*2);ctx.fillStyle='#f3c878';ctx.fill();
      ctx.strokeStyle='#25291f';ctx.lineWidth=2;ctx.stroke();
      const location={x:m.position.x,z:m.position.z};
      markers.push({p,name:m.def.name,location});
      this.hits.push({x:p.x-9,y:p.z-9,w:18,h:18,name:m.def.name,point:location});
    }
    ctx.font='600 12px "Segoe UI", sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
    const label=(p,name,color)=>{
      const w=ctx.measureText(name).width+10;
      if(!reserve(p.x,p.z,w,18))return;
      ctx.strokeStyle='#202a25';ctx.lineWidth=4;ctx.strokeText(name,p.x,p.z);
      ctx.fillStyle=color;ctx.fillText(name,p.x,p.z);
    };
    for(const {p,name,location} of markers){
      if(v.zoom<2.5)continue;
      const text=name;
      const at={x:p.x,z:p.z-13},before=occupied.length;
      label(at,text,'#ffe0a2');
      if(occupied.length>before){
        const w=ctx.measureText(text).width+10;
        this.hits.push({x:at.x-w/2,y:at.z-9,w,h:18,name,point:location});
      }
    }
    const candidates=this.layers.labels.filter(l=>l.length*s>48&&(l.layer===2||v.zoom>4))
      .sort((a,b)=>b.layer-a.layer||b.length-a.length),used=new Set();
    for(const l of candidates){
      if(used.has(l.name))continue;
      const p=screen(l);if(p.x<0||p.z<0||p.x>v.width||p.z>v.height)continue;
      const before=occupied.length;label(p,l.name,'#e1e2d3');if(occupied.length>before)used.add(l.name);
    }
    if(this.navigator.destination){
      const p=screen(route?.end||this.navigator.destination);
      if(route?.snapped&&dist(route.end,route.requested)>3){
        const q=screen(route.requested);
        ctx.beginPath();ctx.arc(q.x,q.z,6,0,Math.PI*2);ctx.strokeStyle='#ffae71';ctx.lineWidth=2;ctx.stroke();
      }
      ctx.beginPath();ctx.arc(p.x,p.z,9,0,Math.PI*2);ctx.fillStyle='#ed7460';ctx.fill();
      ctx.lineWidth=3;ctx.strokeStyle='#fff0d3';ctx.stroke();
      ctx.beginPath();ctx.arc(p.x,p.z,3,0,Math.PI*2);ctx.fillStyle='#fff0d3';ctx.fill();
    }
    const player=this.getPlayer(),p=screen(player.position);
    ctx.save();ctx.translate(p.x,p.z);ctx.rotate(-player.camYaw);
    ctx.beginPath();ctx.arc(0,0,13,0,Math.PI*2);ctx.fillStyle='#17313d';ctx.fill();
    ctx.beginPath();ctx.moveTo(0,-11);ctx.lineTo(8,8);ctx.lineTo(0,4);ctx.lineTo(-8,8);ctx.closePath();
    ctx.fillStyle='#58d8ff';ctx.fill();ctx.strokeStyle='#f1ffff';ctx.lineWidth=1.5;ctx.stroke();ctx.restore();
    const ideal=90/s,power=10**Math.floor(Math.log10(ideal)),metres=[1,2,5,10].map(n=>n*power).filter(n=>n<=ideal).pop()||power;
    ctx.fillStyle='#19241ecc';ctx.fillRect(10,v.height-39,metres*s+20,29);
    ctx.strokeStyle='#e3eadc';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(20,v.height-17);ctx.lineTo(20+metres*s,v.height-17);ctx.stroke();
    ctx.textAlign='center';ctx.font='11px "Segoe UI", sans-serif';ctx.fillStyle='#fff';
    ctx.fillText(metres>=1000?metres/1000+' км':metres+' м',20+metres*s/2,v.height-28);
    ctx.fillText('С',20,18);
  }
}
