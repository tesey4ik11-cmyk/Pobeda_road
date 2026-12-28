import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mergeGeometries } from './street-arc.js?v=2026-12-25-23';

// All dimensions are in metres. The nose points along -Z.
export function createVehicleParts(model,index) {
  const {length,width,belt,top,base,wind}=model;
  const L=length/2,W=width/2,[a,b,c,d]=wind;
  const van=index===2,suv=index===1,modern=index===3||index===6,wagon=index===5;
  const radius=van?.39:suv?.366:.318, sill=van?.47:suv?.40:.33;
  const paint=[],trim=[],glass=[],tail=[],wheel=[];
  const chrome=0xbcc3c7, rubber=0x171a1d, dark=0x292c30, lens=0xe5e8df;
  function add(list,geo,x=0,y=0,z=0,color=0xffffff) {
    geo.translate(x,y,z);
    if(list===trim||list===wheel) {
      const col=new T.Color(color),v=new Float32Array(geo.attributes.position.count*3);
      for(let i=0;i<v.length;i+=3){v[i]=col.r;v[i+1]=col.g;v[i+2]=col.b;}
      geo.setAttribute('color',new T.BufferAttribute(v,3));
    }
    list.push(geo);
  }
  const box=(list,w,h,l,x,y,z,color)=>add(list,new T.BoxGeometry(w,h,l),x,y,z,color);
  const V=p=>new T.Vector3(...p);
  function rod(list,p,q,w,h,color) {
    const from=V(p),to=V(q),dir=to.clone().sub(from),len=dir.length();
    if(len<.001)return;
    const geo=new T.BoxGeometry(w,len,h);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize()));
    const m=from.add(to).multiplyScalar(.5);
    add(list,geo,m.x,m.y,m.z,color);
  }
  function surface(rows,cols,point) {
    const p=[],uv=[],ix=[];
    for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++) {
      p.push(...point(i/rows,j/cols));uv.push(j/cols,i/rows);
      if(i<rows&&j<cols) {
        const k=i*(cols+1)+j;
        ix.push(k,k+cols+1,k+1,k+1,k+cols+1,k+cols+2);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(p,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    g.setIndex(ix);g.computeVertexNormals();return g;
  }
  const mix=(x,y,t)=>x+(y-x)*t;
  const clamp=x=>Math.max(0,Math.min(1,x));
  function halfWidth(z) {
    const end=clamp((Math.abs(z)-(L-.34))/.34);
    return W*(1-(modern?.11:.055)*end*end);
  }
  function upper(z) {
    const front=clamp((-L+.43-z)/.43),rear=clamp((z-L+.30)/.30);
    return belt-(modern?.17:.075)*front*front-.055*rear*rear;
  }
  function lower(z) {
    let y=sill;
    for(const axle of [-base/2,base/2]) {
      const d=z-axle,r=radius+.055;
      if(Math.abs(d)<r)y=Math.max(y,radius+Math.sqrt(r*r-d*d));
    }
    return y;
  }
  // Rounded shoulders and a continuous cut-out above each tyre.
  const body=surface(100,14,(t,u)=>{
    const z=mix(-L,L,t),w=halfWidth(z),lo=lower(z),hi=upper(z);
    const pts=[[-w*.94,lo],[-w,Math.min(hi-.045,lo+.09)],[-w,hi-.075],
      [-w*.91,hi-.018],[-w*.64,hi+.007],[-w*.55,hi+.014],[-w*.47,hi+.016],[0,hi+.024],
      [w*.47,hi+.016],[w*.55,hi+.014],[w*.64,hi+.007],[w*.91,hi-.018],[w,hi-.075],
      [w,Math.min(hi-.045,lo+.09)],[w*.94,lo]];
    const n=Math.min(13,Math.floor(u*14)),f=u*14-n;
    return [mix(pts[n][0],pts[n+1][0],f),mix(pts[n][1],pts[n+1][1],f),z];
  });
  add(paint,body);
  box(trim,width*.75,.105,length-.35,0,sill+.025,0,rubber);
  for(const end of [-1,1]) {
    const cap=surface(1,12,(t,u)=>{
      const x=u*2-1,w=halfWidth(end*L)*.965;
      return [x*w,mix(sill,upper(end*L)+.018*(1-x*x),t),end*(L+.016-.09*x**4)];
    });
    if(end>0) {
      const ix=cap.index;
      for(let i=0;i<ix.count;i+=3){const a=ix.getX(i);ix.setX(i,ix.getX(i+1));ix.setX(i+1,a);}
      cap.computeVertexNormals();
    }
    add(paint,cap);
  }
  // Cabin pillars, separate glazed panels and slightly crowned steel roof.
  const bottomX=W*.91,roofX=W*(van?.86:suv?.79:.73);
  const roofY=top-.035,lowY=belt+.025;
  add(paint,surface(8,8,(t,u)=>{
    const x=(u*2-1)*roofX,z=mix(b,c,t);
    return [x,roofY+.035*(1-(u*2-1)**2)*Math.sin(Math.PI*(.1+.8*t)),z];
  }));
  for(const [low,high] of [[a,b],[d,c]]) {
    add(glass,surface(3,8,(t,u)=>{
      const x=(u*2-1)*mix(bottomX,roofX,t);
      const z=mix(low,high,t)+(low===a?-1:1)*.065*Math.sin(Math.PI*u)*Math.sin(Math.PI*t);
      return [x,mix(lowY,roofY-.018,t),z];
    }));
    rod(trim,[-bottomX,lowY,low],[bottomX,lowY,low],.025,.035,rubber);
    rod(trim,[-roofX,roofY,high],[roofX,roofY,high],.022,.025,rubber);
  }
  const divs=van?[0,.32,.66,1]:wagon||suv||index===6?[0,.48,.77,1]:[0,.49,1];
  for(const s of [-1,1]) {
    const at=(t,upperEdge=false)=>[s*(upperEdge?roofX:bottomX),upperEdge?roofY-.015:lowY,
      upperEdge?mix(b,c,t):mix(a,d,t)];
    for(let k=1;k<divs.length;k++) {
      const l=divs[k-1]+.014,r=divs[k]-.014;
      const p0=at(l),p1=at(r),p2=at(l,true),p3=at(r,true);
      add(glass,surface(3,4,(v,u)=>[
        mix(mix(p0[0],p1[0],u),mix(p2[0],p3[0],u),v),
        mix(p0[1],p2[1],v),mix(mix(p0[2],p1[2],u),mix(p2[2],p3[2],u),v)]));
    }
    for(const t of divs) {
      rod(trim,at(t),at(t,true),.047,.048,rubber);
      rod(paint,at(t),at(t,true),.041,t===0||t===1?.069:.054);
    }
    rod(paint,at(0,true),at(1,true),.045,.045);
    rod(trim,at(0),at(1),.027,.03,chrome);
    // Belt moulding and panel gaps stay above the wheel openings.
    const x=s*(W+.008);
    box(trim,.022,.028,length-.30,x,belt-.105,0,modern?dark:chrome);
    box(trim,.022,.052,Math.max(.5,base-2*(radius+.08)),x,sill+.065,0,rubber);
    for(const z of van?[-.72,.66]:[-.03,.96]) {
      const low=Math.max(sill+.09,lower(z)+.014),h=belt-.12-low;
      if(h>0)box(trim,.013,h,.013,x,low+h/2,z,0x444549);
    }
    for(const z of van?[-.91,.54]:[-.19,.79]) {
      box(trim,.043,.045,.19,x+s*.012,belt-.18,z,rubber);
      box(trim,.052,.025,.15,x+s*.023,belt-.165,z,chrome);
    }
    rod(trim,[s*bottomX,lowY+.035,a+.10],[s*(W+.13),lowY+.08,a+.16],.037,.04,rubber);
    add(paint,new T.SphereGeometry(1,14,9).scale(.105,.068,.13),s*(W+.14),lowY+.10,a+.19);
    add(trim,new T.SphereGeometry(1,14,8).scale(.084,.048,.018),s*(W+.14),lowY+.10,a+.29,chrome);
    box(trim,.018,.055,.10,s*(W+.012),belt-.19,-base*.39,0xf2a331);
    for(const z of [-base/2,base/2]) {
      for(let k=0;k<14;k++) {
        const r=radius+.058,t0=k*Math.PI/14,t1=(k+1)*Math.PI/14;
        const p=t=>[s*(W+.006),radius+Math.sin(t)*r,z+Math.cos(t)*r];
        rod(trim,p(t0),p(t1),.014,.016,suv||van||modern?dark:chrome);
      }
    }
    if(wagon) {
      for(const z of [b+.15,c-.13])box(trim,.045,.10,.045,s*roofX*.83,top,z,rubber);
      box(trim,.04,.045,c-b,s*roofX*.83,top+.035,(b+c)/2,chrome);
    }
  }
  // Headlamps, radiator, bumpers and rear clusters.
  const front=-L-.052,back=L+.05,lightY=van?.94:belt-.21;
  for(const s of [-1,1]) {
    if(index===0||index===4||van||suv) {
      const offsets=index===0?[-.102,.102]:[0],r=index===0?.084:van?.137:.115;
      for(const off of offsets) {
        const x=s*(W-(index===0?.24:.20))+off;
        add(trim,new T.CylinderGeometry(r+.025,r+.025,.07,20).rotateX(Math.PI/2),x,lightY,front,chrome);
        add(trim,new T.SphereGeometry(r,16,8).scale(1,1,.20),x,lightY,front-.04,lens);
      }
    } else if(index===3) {
      function lampPanel(inset,color) {
        const panel=surface(2,8,(t,u)=>{
          const x=s*mix(W*.39+inset,W*.96-inset,u);
          const bottom=lightY+mix(-.075,-.035,u)+inset;
          const top=lightY+mix(.052,.13,u)-inset;
          return [x,mix(bottom,top,t),-L-.045+.09*(Math.abs(x)/W)**4-inset*.7];
        });
        if(s<0) {
          const ix=panel.index;
          for(let i=0;i<ix.count;i+=3){const q=ix.getX(i);ix.setX(i,ix.getX(i+1));ix.setX(i+1,q);}
          panel.computeVertexNormals();
        }
        add(trim,panel,0,0,0,color);
      }
      lampPanel(0,rubber);lampPanel(.021,lens);
    } else {
      box(trim,.48,.18,.075,s*(W-.27),lightY,front,rubber);
      box(trim,.42,.13,.082,s*(W-.28),lightY,front-.012,lens);
      for(let i=0;i<5;i++)box(trim,.012,.104,.012,s*(W-.28)+(i-2)*.068,lightY,front-.058,0xb7c0bd);
    }
    box(trim,.105,.065,.09,s*(W-.12),sill+.18,front,0xe89c31);
    const th=van||wagon?.34:.145,tw=van||wagon?.14:.34;
    box(trim,tw+.035,th+.03,.075,s*(W-tw/2-.07),belt-.18,back,rubber);
    box(tail,tw,th,.077,s*(W-tw/2-.07),belt-.18,back+.015);
    box(trim,tw*.70,.036,.08,s*(W-tw/2-.07),belt-.18-th*.30,back+.02,0xf1a12d);
  }
  const grillW=index===0?W*.93:index===3?W*.69:W*1.1;
  box(trim,grillW,.19,.075,0,lightY,front,rubber);
  for(let i=-1;i<=1;i++)box(trim,grillW-.035,.013,.082,0,lightY+i*.053,front-.015,chrome);
  box(trim,.06,.045,.09,0,lightY,front-.02,chrome);
  for(const end of [-1,1]) {
    const bumper=new T.BoxGeometry(width*.99,.105,.14,12,1,1),p=bumper.attributes.position;
    for(let i=0;i<p.count;i++)p.setZ(i,p.getZ(i)-end*.095*(Math.abs(p.getX(i))/W)**4);
    bumper.computeVertexNormals();
    add(trim,bumper,0,sill+.09,end*(L+.015),modern||suv?rubber:chrome);
    box(trim,.53,.145,.045,0,sill+.235,end*(L+.102),rubber);
    box(trim,.48,.112,.049,0,sill+.235,end*(L+.108),0xe5e4d8);
  }
  if(index===3)for(const s of [-1,1]) {
    rod(trim,[s*.22,lightY-.08,front-.05],[s*(W-.11),sill+.20,front-.04],.028,.03,chrome);
    box(trim,.18,.085,.075,s*(W-.24),sill+.16,front-.03,lens);
  }
  if(van)for(let x=-.65;x<=.66;x+=.22)
    box(paint,.032,.034,length-.44,x,top+.015,0);
  for(const s of [-1,1]) {
    const p=[s*.22,lowY+.012,a-.022],q=[s*.53,lowY+.13,mix(a,b,.19)-.027];
    rod(trim,p,q,.015,.017,rubber);
  }
  add(trim,new T.CylinderGeometry(.032,.032,.19,10).rotateX(Math.PI/2),-.43,sill-.035,L-.035,0x53585a);
  // Tyre shoulders, tread, inset rims, spokes and wheel nuts on both sides.
  add(wheel,new T.CylinderGeometry(radius-.024,radius-.024,.20,28).rotateZ(Math.PI/2),0,0,0,rubber);
  for(const s of [-1,1]) {
    add(wheel,new T.TorusGeometry(radius-.053,.053,7,28).rotateY(Math.PI/2),s*.073,0,0,rubber);
    for(const [r,w,col] of [[radius*.64,.025,chrome],[radius*.53,.029,dark],[radius*.23,.041,chrome]])
      add(wheel,new T.CylinderGeometry(r,r,w,22).rotateZ(Math.PI/2),s*.101,0,0,col);
    const steel=index===0||index===2||index===4||index===5;
    for(let i=0;i<(steel?10:6);i++) {
      const ang=i*Math.PI*2/(steel?10:6);
      if(steel) {
        add(wheel,new T.CylinderGeometry(.027,.027,.014,7).rotateZ(Math.PI/2),
          s*.119,Math.cos(ang)*radius*.46,Math.sin(ang)*radius*.46,dark);
      } else {
        const spoke=new T.BoxGeometry(.025,.028,radius*.48).rotateX(ang);
        add(wheel,spoke,s*.12,Math.sin(-ang)*radius*.29,Math.cos(ang)*radius*.29,chrome);
        add(wheel,new T.CylinderGeometry(.018,.018,.025,6).rotateZ(Math.PI/2),
          s*.127,Math.sin(ang)*radius*.29,Math.cos(ang)*radius*.29,0x90979a);
      }
    }
    if(steel)add(wheel,new T.SphereGeometry(radius*.32,14,7).scale(.30,1,1),s*.13,0,0,chrome);
  }
  for(let i=0;i<28;i++) {
    const ang=i*Math.PI*2/28;
    add(wheel,new T.BoxGeometry(.145,.012,.035).rotateX(ang),0,
      Math.cos(ang)*(radius-.011),Math.sin(ang)*(radius-.011),0x212429);
  }
  const parts={paint:mergeGeometries(paint),trim:mergeGeometries(trim),glass:mergeGeometries(glass),
    tail:mergeGeometries(tail),wheel:mergeGeometries(wheel),radius,axles:[]};
  const plates=[];
  for(const end of [-1,1]) {
    const p=new T.PlaneGeometry(.445,.095);
    if(end<0)p.rotateY(Math.PI);
    p.translate(0,sill+.235,end*(L+.137));
    const uv=p.attributes.uv;
    for(let i=0;i<uv.count;i++) {
      const u=uv.getX(i),v=uv.getY(i);
      uv.setXY(i,.012+u*.976,1-(index*64+3+(1-v)*58)/512);
    }
    plates.push(p);
  }
  parts.plate=mergeGeometries(plates);
  const fixed=[parts.trim];
  for(const side of [-1,1])for(const z of [-base/2,base/2]) {
    const pos=[(W-.053)*side,radius,z];
    parts.axles.push(pos);
    fixed.push(parts.wheel.clone().translate(...pos));
  }
  parts.parked=mergeGeometries(fixed);
  return parts;
}

// A smaller silhouette for parked cars beyond the distance at which trim is visible.
export function createDistantVehicleParts(model,index) {
  const {length,width,belt,top,base,wind}=model,L=length/2,W=width/2;
  const radius=index===2?.39:index===1?.366:.318,sill=index===2?.47:.33;
  const paint=[],trim=[],glass=[],tail=[],wheels=[];
  function add(list,g,x=0,y=0,z=0,color=0xffffff) {
    g.translate(x,y,z);
    if(list===trim||list===wheels) {
      const c=new T.Color(color),a=new Float32Array(g.attributes.position.count*3);
      for(let i=0;i<a.length;i+=3){a[i]=c.r;a[i+1]=c.g;a[i+2]=c.b;}
      g.setAttribute('color',new T.BufferAttribute(a,3));
    }
    list.push(g);
  }
  const box=(list,x,y,z,w,h,d,col)=>add(list,new T.BoxGeometry(w,h,d),x,y,z,col);
  const points=[[-L,sill]];
  for(const z of [-base/2,base/2]) {
    const r=radius+.04;
    points.push([z-r,sill]);
    for(let i=0;i<=6;i++) {
      const a=Math.PI-i*Math.PI/6;
      points.push([z+Math.cos(a)*r,radius+Math.sin(a)*r]);
    }
    points.push([z+r,sill]);
  }
  points.push([L,sill],[L,belt-.05],[L-.2,belt],[-L+.25,belt],[-L,belt-.12]);
  const shape=new T.Shape(points.map(([z,y])=>new T.Vector2(-z,y)));
  const body=new T.ExtrudeGeometry(shape,{depth:width,bevelEnabled:false});
  body.translate(0,0,-W).rotateY(Math.PI/2);add(paint,body);
  const [a,b,c,d]=wind,lo=W*.90,hi=W*(index===2?.86:.73),y=belt+.025,Y=top-.035;
  function quad(list,pts) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pts.flat(),3));
    g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
    g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();add(list,g);
  }
  quad(paint,[[-hi,Y,b],[-hi,Y,c],[hi,Y,c],[hi,Y,b]]);
  quad(glass,[[-lo,y,a],[lo,y,a],[hi,Y,b],[-hi,Y,b]]);
  quad(glass,[[lo,y,d],[-lo,y,d],[-hi,Y,c],[hi,Y,c]]);
  for(const s of [-1,1]) {
    const side=[[s*lo,y,a],[s*lo,y,d],[s*hi,Y,c],[s*hi,Y,b]];
    if(s>0)side.reverse();
    quad(glass,side);
    box(trim,s*lo,(y+Y)/2,(b+c)/2,.045,Y-y,.075,0x35383a);
    box(trim,s*(W+.008),belt-.10,0,.022,.03,length-.2,0xaab0ae);
    box(trim,s*(W-.22),belt-.21,-L-.035,.36,.15,.07,0xd7d8c8);
    box(tail,s*(W-.19),belt-.18,L+.035,.29,.15,.07);
  }
  for(const s of [-1,1])box(trim,0,sill+.09,s*L,width,.11,.14,0x777e7e);
  box(trim,0,belt-.20,-L-.04,W*1.1,.18,.07,0x292c2e);
  add(wheels,new T.CylinderGeometry(radius,radius,.21,12).rotateZ(Math.PI/2),0,0,0,0x171a1d);
  for(const s of [-1,1]) {
    add(wheels,new T.CylinderGeometry(radius*.57,radius*.57,.012,10).rotateZ(Math.PI/2),
      s*.111,0,0,0xa8afb0);
  }
  const wheel=mergeGeometries(wheels),tr=mergeGeometries(trim),fixed=[tr];
  for(const side of [-1,1])for(const z of [-base/2,base/2])
    fixed.push(wheel.clone().translate(side*(W-.053),radius,z));
  return {paint:mergeGeometries(paint),glass:mergeGeometries(glass),tail:mergeGeometries(tail),
    parked:mergeGeometries(fixed)};
}
