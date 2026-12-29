import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-29-29';
import { mergeGeometries } from './street-arc.js?v=2026-12-29-29';

// 50-летия Победы — Советская. Яндекс Панорамы 2025, видимые с проезжей части стороны.
// Индексы рёбер отсчитываются от первой вершины city.json. Проверяем и саму вершину,
// чтобы при пересборке карты оформление не переехало на соседний дом.
const sites = new Map();
function house(id,x,z,wall,plinth,entryEdges,extra={}){
  sites.set(id,{x,z,frame:5000+id,material:'panel',loggia:true,shop:false,
    wall,trim:'#deddd6',plinth,entryEdges,...extra});
}
house(62,-1105.2,433.1,'#c6af96','#ac5e40',{1:5},{endWall:'#cc935e',accent:'#bf7550'});
house(41,-1041.2,506.7,'#bdb9ac','#706e65',{0:4},{endWall:'#a4c6cf',material:'brick'});
house(63,-1008.2,597.5,'#b3aba1','#a09b95',{2:4},{accent:'#857567',patches:[[1,0,1],[2,0,1]],frieze:'#856c60'});
house(42,-1099.5,603.3,'#c0b9a7','#b76c64',{3:2},{frieze:'#a44932',endWall:'#b45f45',trim:'#ce7650'});
house(247,-1099.5,603.3,'#beb6a9','#bc796e',{10:2},{frieze:'#ab5037',endWall:'#bc6547'});
house(426,-1010,645.7,'#e1d3c7','#bd8175',{1:2},{accent:'#da9e8d',endWall:'#bc684a',lowerWall:'#e6c782'});
house(45,-980.3,698.2,'#efe8e0','#935642',{1:2},{accent:'#df996b',endWall:'#da8b72',ribbonWindows:true});
house(491,-941.4,703.2,'#ede6d9','#aa4b31',{0:2},{accent:'#eeb42a',lowerWall:'#dc522b',endWall:'#d84a2a'});
house(15,-894.6,709.6,'#a8aabd','#b1a3a2',{3:4},{frieze:'#a26a73',endWall:'#b6b5b4'});
house(189,-1000,759.5,'#afa89a','#c98662',{3:2},{accent:'#c9c6c1',doorColor:'#7cbcb3'});
house(190,-1011.2,804.5,'#aba499','#70b8b2',{11:4},{doorColor:'#61bcb1',lowerWall:'#adb4b5'});
house(43,-1119,810.3,'#aaa596','#a25545',{0:3},{doorColor:'#b98262',secondWall:'#c0bdb4'});
house(100,-1112,830.2,'#a6a191','#a54e3f',{0:3},{endWall:'#be8268',rails:true});
house(101,-1147.3,930.1,'#b1aa9c','#9e6654',{5:1,7:1},{endWall:'#c3c4c0'});
house(129,-1277.9,761.6,'#ab9d87','#967261',{1:3},{endWall:'#c87c60',doorColor:'#db803b'});
house(186,-1298.8,677.7,'#b4aea2','#6ca9aa',{1:4},{secondWall:'#cfccc3'});
house(132,-1269.8,795.5,'#b4aea3','#938475',{3:1,5:1},{endWall:'#d4d4cd'});
// Commercial volumes: storeys, overall height, cladding, accent, exposed sides,
// primary entrance and sign per side. No speculative tenant names on rear walls.
function shop(id,x,z,f,h,wall,accent,front,entry,labels={},style='retail'){
  sites.set(id,{x,z,f,h,wall,accent,front,entry,labels,style,commercial:true,
    flat:style!=='gable',roof:style==='gable'?'#676e77':'#67696a',shop:true});
}
shop(3128,-1014.7,475.5,2,6.6,'#e0dbd2','#d65731',[3,4],4,{},'tiles');
shop(723,-1017.9,490.9,2,6.5,'#a95535','#853d29',[1,2],2,{2:'ЗАРИНА'},'brick');
shop(2209,-939.1,504,2,8.5,'#dc302c','#ae2123',[4,5,6,7],6,{},'red');
shop(3221,-1010,551.5,1,4.35,'#e3dfd9','#473e3b',[3],3,{3:'ЖАР ПИЦЦА     •     ЗДРАВСИТИ'},'strip');
shop(729,-992.4,617.1,1,4.1,'#f3f1ea','#d72828',[3,4,5],3,{3:'МАГНИТ'},'strip');
shop(36,-1110.7,626.4,2,7.9,'#e2dfd3','#e65221',[4,5,6,8,11],5,{},'tiles');
shop(3220,-1179.2,678.2,2,8.8,'#979799','#555254',[1,2,3,4,5,6,7,8],3,
  {1:'АПТЕКА',3:'Высшая лига',6:'ДЕТСКИЙ МИР'},'mall');
shop(697,-1020,674.7,1,3.8,'#d3d0c8','#cd422b',[2],2,{2:'АПТЕКА ВИТА'},'strip');
shop(421,-976.8,727.7,2,8.1,'#d6c6ab','#e5a528',[0,1,2,3,5],1,
  {1:'АПРЕЛЬ',2:'МАГНИТ КОСМЕТИК'},'plaza');
shop(424,-1041.5,737.9,3,10.1,'#e0e5e9','#087a9a',[0,1,2,5,6,7,10,11],2,
  {11:'АПТЕКА ПЛЮС',2:'УНИВЕРМАГ'},'blue');
shop(1256,-1121.7,746.8,2,7.2,'#c4bcb0','#5582a0',[2,3,5],2,{},'silver');
shop(3088,-1122.7,760.2,2,7.9,'#e39421','#ca721d',[1,3,4],4,{},'amber');
shop(1255,-1187.3,727.6,2,7.35,'#ead6a9','#8c3530',[1,3,4,6],4,{4:'1000 МЕЛОЧЕЙ'},'cream');
shop(1258,-1249.4,713.1,1,5.6,'#e2e4dd','#23943c',[0,2,4,5,7],2,{2:'Пятёрочка'},'market');
shop(425,-1054.7,817,3,11.3,'#85878b','#fa5017',[0,1,2,3,6],1,{1:'АПЕЛЬСИН'},'orange');
shop(48,-1034.3,853.6,2,5.9,'#d4c9ba','#345191',[2,3,4],3,{3:'ПИОНЕР'},'gable');
shop(428,-1066.6,889.2,2,5.65,'#d9d7d0','#bb3636',[0,1,7],0,{0:'АПТЕКА   МАКСАВИТ'},'gable');
shop(691,-1054.3,975.4,3,9.9,'#d8bf94','#69504a',[5,6,7],6,{6:'САМСЕТ      ИГРУШКИ'},'office');
shop(70,-1167.2,922.9,3,9.1,'#ece8e2','#be504b',[5,6,7,9],6,{6:'ПЯТЁРОЧКА'},'clinic');
shop(72,-1113,983.9,2,7.8,'#d1c2ac','#677c70',[0,5,7,18,19,20,21,22],18,{},'bank');

export function southProfile(i,b){
  const p=sites.get(i);
  return p && p.x===b.p[0]?.[0] && p.z===b.p[0]?.[1] ? p : null;
}

export function commercialSide(p,i,e,outward,y,relief,signs){
  const L=e.length, H=p.h, mid=L/2, style=p.style, front=p.front.includes(i);
  const dx=(e.b[0]-e.a[0])/L,dz=(e.b[1]-e.a[1])/L;
  const nx=-dz*outward,nz=dx*outward;
  function panel(u,v,w,h,d,t,color){
    const matrix=new T.Matrix4().makeRotationY(-Math.atan2(dz,dx));
    matrix.scale(new T.Vector3(w,h,t)).setPosition(e.a[0]+u*dx+d*nx,y+v,e.a[1]+u*dz+d*nz);
    relief.push({matrix,color});
  }
  const sill='#646567',white='#e1e2db',blue='#215aa4',glass='#385563';
  const strip=style==='strip',mall=style==='mall',azure=style==='blue';
  panel(mid,H/2,L+.05,H,.01,.14,p.wall);
  panel(mid,.2,L+.09,.44,.06,.2,azure?blue:style==='clinic'?p.accent:sill);
  panel(mid,H-.07,L+.12,.18,.06,.23,style==='tiles'?p.accent:'#595d60');
  if(L<1.6)return;
  // Joints in sheet cladding and parapet flashing.
  const joints=Math.round(L/1.8);
  const shade=new T.Color(p.wall).multiplyScalar(.76);
  for(let k=1;k<joints;k++)panel(k*L/joints,H/2,.017,H-.3,.088,.024,shade);
  for(let v=.9;v<H;v+=.9)panel(mid,v,L,.017,.089,.02,shade);
  if(style==='tiles'){
    panel(mid,.57,L,1.14,.11,.08,p.accent);
    for(let k=0;k<joints;k++)for(let r=1;r<8;r++){
      const n=(k*41+r*17+i*3)%13;
      if(n<4)panel((k+.5)*L/joints,r*.86+.41,L/joints-.02,.84,.114,.048,n<2?p.accent:'#efa322');
    }
  }
  if(style==='market'){
    for(const [v,c] of [[.62,blue],[1.68,'#edc52b'],[4.19,p.accent],[5.16,blue]])
      panel(mid,v,L,1,.13,.1,c);
  }
  if(azure){
    panel(mid,.62,L,1.22,.13,.1,blue);
    panel(mid,H-.85,L,1.4,.13,.13,p.accent);
    panel(mid,H*.46,L,.84,.12,.1,blue);
    for(const s of [-1,1])panel(mid+s*L*.44,H/2,L*.12,H-.2,.14,.12,p.accent);
  }
  if(style==='plaza')panel(mid,4.26,L,.62,.13,.1,p.accent);
  if(strip)panel(mid,H-.82,L,1.5,.18,.3,p.accent);
  if(style==='office')panel(mid,1.82,L,3.62,.12,.13,p.accent);
  if(style==='orange'&&front)panel(mid,1.8,L,3.6,.105,.1,'#343c42');
  if(style==='clinic')panel(mid,H/3,L,.16,.12,.17,'#3777a0');
  if(!front && (mall || strip || style==='market' || L<5))return;
  function pane(u,v,w,h,bars,frame=white){
    panel(u,v,w+.15,h+.16,.215,.13,frame);
    panel(u,v,w,h,.29,.05,'#22343f');
    const step=w/bars;
    for(let k=0;k<bars;k++){
      const c=(k+Math.floor(u)+i)%4;
      panel(u-w/2+(k+.5)*step,v,step-.04,h-.04,.326,.032,
        (mall?['#357481','#4d8892','#38626b','#407780']:['#536976',glass,'#455d68','#304755'])[c]);
      if(k)panel(u-w/2+k*step,v,.048,h,.352,.05,frame);
    }
    const rows=Math.max(1,Math.floor(h/1.43));
    for(let j=1;j<=rows;j++)panel(u,v+h*(j/(rows+1)-.5),w,.052,.359,.04,frame);
    panel(u,v-h/2-.08,w+.24,.08,.28,.36,sill);
  }
  const entry=p.entry===i, label=p.labels[i];
  const count=Math.max(1,Math.round(L/(front?4.3:5.2))),step=L/count;
  for(let j=0;j<count;j++){
    const u=(j+.5)*step;
    if(entry && Math.abs(mid-u)<1.52)continue;
    if(mall || style==='plaza'){
      pane(u,H*.44,step*(mall?.93:.54),H*.69,3,mall?'#848d8c':white);
    }else if(strip||style==='market'){
      pane(u,1.62,step*.91,2.38,3,strip?'#555453':white);
    }else if(style==='orange'){
      pane(u,1.8,step*.96,3.22,3,'#30373c');
      if(!front||i===3||i===6) pane(u,7,step*.48,5,2,'#444a4d');
    }else{
      for(let f=0;f<p.f;f++){
        const level=H/p.f,wide=front&&(azure||style==='office'||style==='cream');
        const w=Math.min(step*(wide?.83:.55),wide?4.4:2.48);
        pane(u,(f+.5)*level,w,level*(wide?.58:.49),wide?3:2,style==='office'?'#493d37':white);
      }
    }
  }
  if(entry){
    const w=Math.min(3.2,L*.68);
    if(style==='plaza'||style==='amber'||azure||style==='orange'||mall){
      const offset=style==='plaza'?-.28*L:0;
      panel(mid+offset,H*.53,Math.min(L*.31,4.1),H*1.05,.24,.52,p.accent);
      pane(mid,H*.6,Math.min(L*.36,4.2),H*.64,3);
    }
    panel(mid,1.5,w+.32,3,.44,.24,'#252e32');
    for(const s of [-1,1]){
      panel(mid+s*w*.25,1.43,w*.49,2.75,.58,.06,white);
      panel(mid+s*w*.25,1.49,w*.49-.16,2.45,.64,.06,glass);
      panel(mid+s*.13,1.28,.045,.58,.71,.05,'#e5e1d5');
    }
    panel(mid,3.04,w+1,.18,1.08,2.04,style==='gable'?'#416599':'#7b8282');
    for(let k=0;k<3;k++)panel(mid,.055+k*.085,w+1.05,.12+k*.17,.73,1.52-k*.35,'#aca8a0');
  }
  if(style==='plaza'&&entry){
    const u=L*.22;
    [...'ПЛАЗА'].forEach((letter,j)=>{
      const x=e.a[0]+dx*u+nx*.65,z=e.a[1]+dz*u+nz*.65;
      signs.push({label:letter,bg:'#d28719',width:.94,x,z,y:y+7.82-j*.92,angle:Math.atan2(nx,nz)});
    });
  }
  if(style==='orange' && i<=2)panel(mid,7.2,L+.16,7.14,.58,.86,p.accent);
  if(label){
    const orange=style==='orange';
    const width=Math.min(L*.91,Math.max(4.5,label.length*.49));
    const level=orange?7.4:mall?H-1.13:strip?H-.84:style==='market'?4.18:style==='plaza'&&!entry?H-.89:3.71;
    const bg=mall&&entry?'#483834':style==='plaza'?(entry?'#214999':'#b62151'):style==='clinic'?'#29813e':p.accent;
    const d=orange?1.06:.83;
    panel(mid,level,width+.12,1.08,d-.08,.15,bg);
    signs.push({label,bg,width,x:e.a[0]+mid*dx+d*nx,z:e.a[1]+mid*dz+d*nz,y:y+level,angle:Math.atan2(nx,nz)});
  }
}

export function southSigns(signs){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=128*Math.max(1,signs.length);
  const c=canvas.getContext('2d'),parts=[];
  signs.forEach(({label,bg,width,x,y,z,angle},i)=>{
    c.fillStyle=bg;c.fillRect(0,i*128,1024,128);
    c.fillStyle=label.length===1?'#193e77':'#fffcf2';c.textAlign='center';c.textBaseline='middle';
    c.font=label==='Высшая лига'?'italic bold 99px Georgia':'bold 84px Arial';
    if(label.length===1){
      c.save();c.scale(8,1);c.fillText(label,64,64+i*128,112);c.restore();
    }else c.fillText(label,512,64+i*128,964);
    const g=new T.PlaneGeometry(width,1).rotateY(angle).translate(x,y,z);
    const uv=g.attributes.uv;
    for(let j=0;j<uv.count;j++)uv.setY(j,1-(i+1-uv.getY(j))/signs.length);
    parts.push(g);
  });
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
  const mesh=new T.Mesh(mergeGeometries(parts),new T.MeshStandardMaterial({map}));
  mesh.name='Моторостроителей — вывески у храма';
  return mesh;
}

// Forecourts follow the existing mesh. Do not put a flat plane through the terrain.
export function southGround(terrain){
  const group=new T.Group();
  group.name='Моторостроителей — дворы и подъезды';
  const xyz=[],colors=[],indices=[],props=[],trees=[];
  function area(a,b,c,d,color,offset=.081){
    const tint=new T.Color(color);
    const dist=(u,v)=>Math.hypot(u[0]-v[0],u[1]-v[1]);
    const cols=Math.ceil(Math.max(dist(a,b),dist(c,d))/2);
    const rows=Math.ceil(Math.max(dist(a,d),dist(b,c))/2);
    const mix=(u,v,s)=>u.map((q,j)=>q+(v[j]-q)*s);
    terrain.walkIndex.add([a,b,c,d],offset);
    for(let j=0;j<=rows;j++){
      const left=mix(a,d,j/rows),right=mix(b,c,j/rows);
      for(let k=0;k<=cols;k++){
        const [x,z]=mix(left,right,k/cols),n=xyz.length/3;
        const shade=1+.026*Math.sin(x*23+z*13);
        xyz.push(x,terrain.meshHeightAt(x,z)+offset,z);
        colors.push(tint.r*shade,tint.g*shade,tint.b*shade);
        if(k&&j)indices.push(n-cols-2,n-1,n,n,n-cols-1,n-cols-2);
      }
    }
  }
  function line(a,b,w,color,offset){
    const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
    const side=([x,z],s)=>[x-s*Math.sin(angle)*w/2,z+s*Math.cos(angle)*w/2];
    area(side(a,-1),side(b,-1),side(b,1),side(a,1),color,offset);
  }
  const asphalt=0x817d76,walk=0xbcb2a2;
  for(const [a,b,c,d] of [
    [[-1104,687],[-1093,645],[-1064,656],[-1069,692]],
    [[-1107,750],[-1084,751],[-1092,792],[-1108,778]],
    [[-1042,733],[-1020,707],[-987,735],[-997,748]],
    [[-1051,716],[-1046,686],[-1021,696],[-1034,728]],
    [[-1085,652],[-1063,643],[-1057,657],[-1079,663]],
    [[-1121,796],[-1098,787],[-1087,797],[-1108,804]],
    [[-1020,549],[-1000,517],[-992,523],[-1010,553]],
    [[-1104,681],[-1074,675],[-1070,691],[-1104,695]],
    [[-1044,730],[-1028,704],[-1016,680],[-1038,666]],
    [[-1057,737],[-1037,739],[-1050,791],[-1066,787]],
    [[-1070,801],[-1049,809],[-1060,847],[-1079,843]],
    [[-1094,886],[-1066,888],[-1068,907],[-1099,905]],
    [[-1193,739],[-1163,743],[-1167,758],[-1196,752]],
    [[-1244,716],[-1212,726],[-1218,743],[-1248,724]],
    [[-1035,605],[-1009,617],[-1020,646],[-1042,639]],
    [[-1012,512],[-977,489],[-973,513],[-995,531]],
    [[-1108,922],[-1086,904],[-1064,927],[-1094,962]]
  ])area(a,b,c,d,asphalt);
  for(const [a,b,w] of [
    [[-1177,686],[-1054,696],5.4],[[-1090,684],[-1082,636],6],
    [[-1085,652],[-1049,659],6],[[-1051,661],[-1017,677],6],
    [[-1122,783],[-1073,791],5],[[-1069,799],[-1045,810],6],
    [[-1085,853],[-1057,859],5],[[-1077,781],[-1069,742],2],
    [[-1054,717],[-1011,693],4],[[-1041,604],[-1010,616],5],
    [[-969,780],[-946,790],9], [[-981,759],[-1002,794],2],
    [[-1028,541],[-1007,550],3],[[-1111,940],[-1083,951],5],
    [[-1060,630],[-1086,620],2],[[-1042,578],[-1068,563],2],
    [[-1121,825],[-1141,804],2],[[-1098,825],[-1112,887],2],
    [[-1052,568],[-1090,634],2],[[-1091,697],[-1101,743],1.9],
    [[-1087,737],[-1068,732],2.2],[[-1159,722],[-1182,721],1.7]
  ])line(a,b,w,w<=3?walk:asphalt,w<=3?.123:.096);
  for(const [x,z,n,angle] of [[-1072,662,7,.13],[-1060,750,7,.2],[-1073,812,6,.2],[-1186,750,6,-1.47],[-1037,611,5,.17]]){
    const u=Math.cos(angle),v=Math.sin(angle);
    for(let i=0;i<=n;i++){
      const a=x-i*2.7*v,b=z+i*2.7*u;
      line([a,b],[a+u*4.85,b+v*4.85],.09,0xd4cfc0,.112);
    }
  }
  function prop(g,x,z,h,color,a=0){
    g.rotateY(a).translate(x,terrain.meshHeightAt(x,z)+h,z);
    const c=new T.Color(color),arr=new Float32Array(g.attributes.position.count*3);
    for(let j=0;j<arr.length;j+=3)c.toArray(arr,j);
    g.setAttribute('color',new T.BufferAttribute(arr,3));
    props.push(g);
  }
  // Three conifers by the mall and the low metal rails along the gardens.
  for(let i=0;i<3;i++){
    const z=677+i*3;
    for(let k=0;k<4;k++)prop(new T.CylinderGeometry(.13,.96-k*.18,2,10),-1094-.35*i,z,1.15+k,0x405932);
  }
  for(const [x,z,u,v,color] of [[-1118,812,-1160,781,0x347361],[-997,756,-983,764,0xc05239],[-983,764,-1000,792,0xc05239],[-1124,951,-1143,976,0xb7bdba],[-1057,875,-1063,873,0x4c4946]]){
    const len=Math.hypot(u-x,v-z),n=Math.ceil(len/2),angle=-Math.atan2(v-z,u-x);
    for(let j=0;j<=n;j++){
      const a=x+(u-x)*j/n,b=z+(v-z)*j/n;
      prop(new T.BoxGeometry(.045,.65,.045),a,b,.33,color);
      if(j<n)for(const h of [.22,.64])prop(new T.BoxGeometry(len/n,.035,.04),a+(u-x)/n/2,b+(v-z)/n/2,h,color,angle);
    }
  }
  for(const [x,z,n,dx,dz] of [[-1039,536,5,-3.3,6.1],[-1048,583,6,-1.2,7],[-1024,577,4,-1.4,7],[-1033,647,4,-.92,5],[-1064,628,4,-1,5],[-1093,844,5,-1.3,7],[-1107,915,4,-3.4,5],[-1150,793,3,7,5],[-1086,741,2,4,0],[-1001,766,3,-4,7]]){
    for(let j=0;j<n;j++)trees.push({x:x+j*dx,z:z+j*dz,scale:1.04+.48*Math.cos(j*2.23)});
  }
  // Low shrubs around the edge of the parking bays.
  for(const [x,z,n,dx,dz] of [[-1063,672,8,-.4,2.1],[-1078,688,5,2,.19],[-1052,566,7,-1,2.4]]){
    for(let k=0;k<n;k++)prop(new T.IcosahedronGeometry(.66,1).scale(1.2,.77,1.1),x+dx*k,z+dz*k,.54,k%2?0x677341:0x56743f);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setIndex(indices);g.computeVertexNormals();
  const floor=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:1}));
  floor.receiveShadow=true;group.add(floor);
  const items=new T.Mesh(mergeGeometries(props),new T.MeshStandardMaterial({vertexColors:true}));
  items.castShadow=items.receiveShadow=true;group.add(items);
  return {group,trees};
}
