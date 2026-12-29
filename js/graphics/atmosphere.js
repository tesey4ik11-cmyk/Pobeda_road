import * as T from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import {worldClock} from '../systems/environment.js?v=2026-12-29-31';
import {Puddles} from '../world/puddles.js?v=2026-12-29-31';

const clamp=x=>Math.max(0,Math.min(1,x));
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t);};
const sunlight={winter:[9,16,.47],spring:[6,19,.70],summer:[4.5,21,.82],autumn:[7,18,.59]};
export function solarState(hour,season){
  const [rise,set,height]=sunlight[season]||sunlight.summer,day=hour>=rise&&hour<=set;
  const span=24-set+rise;
  const elevation=day?Math.sin(Math.PI*(hour-rise)/(set-rise))*height:
    -Math.sin(Math.PI*((hour>=set?hour-set:hour+24-set)/span))*height;
  const az=(hour-12)*Math.PI/12;
  const direction=new T.Vector3(.62*Math.cos(az)+.75*Math.sin(az),elevation,-.51).normalize();
  return {direction,daylight:smooth(-.15,.20,elevation),elevation};
}

// Add seasonal colour and snow to existing surface shaders without replacing their detail maps.
function seasonSurface(material,kind,uniforms){
  if(!material?.isMeshStandardMaterial||material.userData.seasonSurface)return;
  material.userData.seasonSurface=kind;
  const before=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    before.call(this,shader,renderer);
    shader.uniforms.citySnow=uniforms.snow;shader.uniforms.cityTint=uniforms.tint;
    shader.uniforms.cityWet=uniforms.wet;shader.uniforms.cityWetMask=uniforms.wetMask;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vSeasonWorld;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec4 seasonPosition=vec4(transformed,1.0);
        #ifdef USE_INSTANCING
          seasonPosition=instanceMatrix*seasonPosition;
        #endif
        vSeasonWorld=(modelMatrix*seasonPosition).xyz;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec3 vSeasonWorld; uniform float citySnow; uniform vec3 cityTint;
      uniform float cityWet; uniform sampler2D cityWetMask;`)
      .replace('#include <lights_fragment_begin>',`
        diffuseColor.rgb *= ${kind==='ground'?'cityTint':'vec3(1.0)'};
        if(citySnow>0.001){
        vec3 seasonUp=normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz);
        float facing=smoothstep(${kind==='roof'?'0.10,0.68':'0.35,0.86'},dot(normal,seasonUp));
        float drift=0.5+0.25*sin(vSeasonWorld.x*0.43+sin(vSeasonWorld.z*0.24))
          +0.25*sin(vSeasonWorld.z*0.72+vSeasonWorld.x*0.18);
        float cover=citySnow*facing*${kind==='road'?'mix(0.72,0.96,drift)':kind==='paving'?'mix(0.36,0.72,drift)':kind==='leaves'?'mix(0.24,0.72,drift)':'mix(0.88,0.99,drift)'};
        vec3 snowColor=mix(vec3(0.61,0.70,0.78),vec3(0.87,0.91,0.94),drift);
        diffuseColor.rgb=mix(diffuseColor.rgb,snowColor,cover);
        }
        ${['road','paving'].includes(kind)?`
        if(cityWet>0.01){
          vec2 uvWet=vSeasonWorld.xz/vec2(42.0,28.0);
          float field=texture2D(cityWetMask,uvWet).r*.76+
            texture2D(cityWetMask,mat2(.8,-.6,.6,.8)*uvWet*.67+vec2(.31,.17)).r*.24;
          float pool=smoothstep(.57,.68,field)*cityWet;
          float shine=pow(1.0-clamp(dot(normal,normalize(vViewPosition)),0.0,1.0),3.0);
          diffuseColor.rgb*=1.0-cityWet*.16;
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.20,.27,.32),pool*(.16+.48*shine));
          roughnessFactor=mix(roughnessFactor,.13,pool*.96);
          vec3 up=normalize((viewMatrix*vec4(0.0,1.0,0.0,0.0)).xyz);
          normal=normalize(mix(normal,up,pool*.7));
        }`:''}
        #include <lights_fragment_begin>`);
  };
  material.customProgramCacheKey=()=>key+'-season-'+kind;material.needsUpdate=true;
}

// Periodic, mipmapped noise keeps puddle edges continuous across road meshes.
function wetTexture(){
  const size=256,data=new Uint8Array(size*size*4);let seed=2417;
  const layers=[4,9,23,55].map(n=>({n,values:Float32Array.from({length:n*n},()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;
  })}));
  const sample=(l,x,y)=>{
    const u=x*l.n,v=y*l.n,ix=Math.floor(u),iy=Math.floor(v),fx=u-ix,fy=v-iy;
    const a=fx*fx*(3-2*fx),b=fy*fy*(3-2*fy),at=(i,j)=>l.values[(j%l.n)*l.n+(i%l.n)];
    return (at(ix,iy)*(1-a)+at(ix+1,iy)*a)*(1-b)+(at(ix,iy+1)*(1-a)+at(ix+1,iy+1)*a)*b;
  };
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const n=layers.reduce((v,l,i)=>v+sample(l,x/size,y/size)*[.52,.27,.15,.06][i],0),p=(y*size+x)*4;
    data[p]=data[p+1]=data[p+2]=Math.round(n*255);data[p+3]=255;
  }
  const map=new T.DataTexture(data,size,size,T.RGBAFormat);map.wrapS=map.wrapT=T.RepeatWrapping;
  map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipMapLinearFilter;map.generateMipmaps=true;map.needsUpdate=true;return map;
}

function litWindows(material,night){
  if(!material)return;
  const before=material.onBeforeCompile,key=material.customProgramCacheKey();
  material.onBeforeCompile=function(shader,renderer){
    before.call(this,shader,renderer);shader.uniforms.cityNight=night;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying float vWindowLight; varying vec2 vWindowUv;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vec3 wp=instanceMatrix[3].xyz;
        vWindowLight=fract(sin(dot(floor(wp*1.7),vec3(12.9898,78.233,37.719)))*43758.5453);
        vWindowUv=uv;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform float cityNight; varying float vWindowLight; varying vec2 vWindowUv;')
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        float occupied=step(0.62,vWindowLight)*cityNight;
        float curtain=0.78+0.12*sin(vWindowUv.x*38.0)+0.10*vWindowUv.y;
        totalEmissiveRadiance+=vec3(1.0,0.62,0.28)*occupied*curtain*0.85;`);
  };
  material.customProgramCacheKey=()=>key+'-lit-windows';material.needsUpdate=true;
}

function snowTexture(){
  const c=document.createElement('canvas');c.width=c.height=256;
  const ctx=c.getContext('2d'),im=ctx.createImageData(256,256);let seed=9321;
  for(let y=0;y<256;y++)for(let x=0;x<256;x++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const n=(seed/4294967296-.5)*12+Math.sin(x*.11+Math.sin(y*.08)*2)*3+Math.sin(y*.13)*2;
    const i=(y*256+x)*4;im.data[i]=222+n;im.data[i+1]=231+n;im.data[i+2]=237+n;im.data[i+3]=255;
  }
  ctx.putImageData(im,0,0);const map=new T.CanvasTexture(c);
  map.colorSpace=T.SRGBColorSpace;map.wrapS=map.wrapT=T.RepeatWrapping;return map;
}

function leafPalette(source,season){
  if(!source?.image)return source;
  const image=source.image,c=document.createElement('canvas');c.width=image.width;c.height=image.height;
  const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
  const data=ctx.getImageData(0,0,c.width,c.height),p=data.data;
  for(let i=0;i<p.length;i+=4){
    const l=p[i]*.25+p[i+1]*.6+p[i+2]*.15;
    if(season==='autumn'){p[i]=Math.min(255,l*1.42+23);p[i+1]=l*.89+12;p[i+2]=l*.35+9;}
    else {p[i]=l*.9+26;p[i+1]=l*.85+23;p[i+2]=l*.73+21;}
  }
  ctx.putImageData(data,0,0);const map=new T.CanvasTexture(c);map.colorSpace=source.colorSpace;
  map.wrapS=source.wrapS;map.wrapT=source.wrapT;map.anisotropy=source.anisotropy;return map;
}

function treeVariants(geometry){
  const color=geometry.getAttribute('color'),index=geometry.index;if(!color||!index)return null;
  const winter=geometry.clone(),autumn=geometry.clone(),kept=[],col=new T.Color();
  const green=i=>color.getY(i)>color.getX(i)*1.12&&color.getY(i)>color.getZ(i)*1.12;
  for(let i=0;i<index.count;i+=3){const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    if(!green(a))kept.push(a,b,c);}
  winter.setIndex(kept);const ac=autumn.getAttribute('color');
  for(let i=0;i<color.count;i++)if(green(i)){
    col.fromBufferAttribute(color,i);const {l}=col.getHSL({});col.setHSL(.075,.57,Math.min(.7,l*1.18));ac.setXYZ(i,col.r,col.g,col.b);
  }
  ac.needsUpdate=true;return {summer:geometry,winter,autumn};
}

export class Atmosphere {
  constructor(world){
    this.world=world;this.uniforms={snow:{value:0},wet:{value:0},wetMask:{value:wetTexture()},
      tint:{value:new T.Vector3(1,1,1)},night:{value:0}};
    litWindows(world.facadeDetails?.glass?.material,this.uniforms.night);
    this.leaves=[];this.grounds=new Map();this.foliageMaps=new Map();this.leafMapCache=new Map();this.deciduous=[];this.motoTrees=[];
    this.lamps=new Set();this.lampPositions=[];this.season=null;this.lastUpdate=-Infinity;
    const visit=(o,parents=[])=>{
      const names=[...parents,o.name||''],name=o.name||'',m=o.material;
      if(o.isMesh&&m&&!Array.isArray(m)){
        if(name==='terrain'||name.startsWith('terrain-')||name==='greenery'||m.userData.seasonRole==='ground'){
          seasonSurface(m,'ground',this.uniforms);
          if(!this.grounds.has(m))this.grounds.set(m,{uv:!!o.geometry?.attributes?.uv});
        }
        else if(name.startsWith('roads-')&&!name.includes('curbs'))seasonSurface(m,name.startsWith('roads-foot')?'paving':'road',this.uniforms);
        else if(name.startsWith('sidewalks')||m.userData.seasonRole==='paving'||o.userData.seasonRole==='paving')seasonSurface(m,'paving',this.uniforms);
        else if(o.userData.seasonRole==='roof'||name==='moto-concrete'||names.some(n=>n==='roofs'||n.startsWith('roofs-')))seasonSurface(m,'roof',this.uniforms);
        const leaf=(names.includes('trees')&&o.isInstancedMesh&&o.instanceColor)||name.startsWith('courtyard-tree-leaves');
        if(leaf&&o.instanceColor){
          this.leaves.push({mesh:o,colors:o.instanceColor.array.slice(),matrices:o.instanceMatrix.array.slice()});
          seasonSurface(m,'leaves',this.uniforms);
        }
        if(leaf||m.userData.seasonRole==='deciduous'||o.userData.seasonRole==='deciduous'){
          if(m.map&&!this.foliageMaps.has(m))this.foliageMaps.set(m,{original:m.map});
          if(name.startsWith('courtyard-tree-leaves')||o.userData.seasonRole==='deciduous')this.deciduous.push(o);
        }
        if(name.startsWith('moto-trees')&&o.isInstancedMesh&&o.geometry.getAttribute('color'))this.motoTrees.push(o);
        if(m.userData.streetLamp){
          this.lamps.add(m);o.updateWorldMatrix(true,false);
          if(o.isInstancedMesh){const a=new T.Matrix4(),p=new T.Vector3();
            for(let i=0;i<o.count;i++){o.getMatrixAt(i,a);p.setFromMatrixPosition(a).applyMatrix4(o.matrixWorld);this.lampPositions.push(p.clone());}}
        }
      }
      for(const child of o.children)visit(child,names);
    };
    visit(world.scene);
    this.localLights=Array.from({length:2},()=>{const l=new T.PointLight(0xffcf8a,0,15,2);world.scene.add(l);return l;});
    const count=globalThis.matchMedia?.('(pointer: coarse)').matches?320:650,positions=new Float32Array(count*3);
    let seed=8123;const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    for(let i=0;i<count;i++){positions[i*3]=(rand()-.5)*60;positions[i*3+1]=rand()*28;positions[i*3+2]=(rand()-.5)*60;}
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.BufferAttribute(positions,3));
    this.snow=new T.Points(geometry,new T.PointsMaterial({color:0xe9f3ff,size:.065,transparent:true,opacity:.72,depthWrite:false}));
    this.snow.frustumCulled=false;this.snow.visible=false;world.scene.add(this.snow);
    this.puddles=new Puddles(world);
  }
  setSeason(season){
    if(this.season===season)return;this.season=season;
    this.world.season=season;
    this.world.playerHumanoid?.setSeason(season);
    for(const npc of this.world.npcs||[])npc.humanoid?.setSeason(season);
    this.uniforms.snow.value=season==='winter'?1:0;
    this.uniforms.wet.value={winter:0,spring:.68,summer:0,autumn:1}[season]||0;
    const maps=this.leafMapCache;
    for(const [m,f] of this.foliageMaps){
      if(season==='autumn'||season==='winter'){
        const key=f.original.uuid+season;if(!maps.has(key))maps.set(key,leafPalette(f.original,season));
        m.map=maps.get(key);
      }else m.map=f.original;
    }
    for(const mesh of this.deciduous)mesh.visible=season!=='winter';
    this.treeVariants??=new Map();
    for(const mesh of this.motoTrees){
      const current=mesh.userData.originalTreeGeometry||mesh.geometry;
      if(!this.treeVariants.has(current))this.treeVariants.set(current,treeVariants(current));
      const v=this.treeVariants.get(current);if(!v)continue;
      mesh.userData.originalTreeGeometry=current;mesh.geometry=v[season]||v.summer;
    }
    const t={spring:[1.07,1.12,.86],summer:[1,1,1],autumn:[1.13,.91,.68],winter:[.92,.94,.9]}[season];
    this.uniforms.tint.value.set(...t);this.snow.visible=season==='winter';
    if(season==='winter'&&!this.snowMap)this.snowMap=snowTexture();
    for(const [m,g] of this.grounds){
      if(season==='winter'){
        g.original={map:m.map,color:m.color.clone(),vertexColors:m.vertexColors};
        m.userData.winterGround=true;
        m.map=g.uv?this.snowMap:null;m.color.setHex(g.uv?0xffffff:0xdce5eb);m.vertexColors=false;
      }else if(g.original){
        m.map=m.userData.grassMap||g.original.map;m.color.copy(g.original.color);m.vertexColors=g.original.vertexColors;
        m.userData.winterGround=false;g.original=null;
      }else continue;
      m.needsUpdate=true;
    }
    const col=new T.Color(),matrix=new T.Matrix4(),scale=new T.Vector3();
    for(const entry of this.leaves){
      const {mesh,colors,matrices}=entry;mesh.instanceColor.array.set(colors);mesh.instanceMatrix.array.set(matrices);
      for(let i=0;i<mesh.count;i++){
        col.fromArray(colors,i*3);let {h,s,l}=col.getHSL({});
        if(season==='autumn')col.setRGB(.84+(i%7)*.025,.84+(i%7)*.025,.84+(i%7)*.025);
        else if(season==='spring')col.setHSL(h+.008,Math.min(1,s*1.1),Math.min(1,l*1.12));
        else if(season==='winter')col.setRGB(.87,.86,.84);
        mesh.setColorAt(i,col);
        if(season==='winter'){
          matrix.fromArray(matrices,i*16);scale.set(.54,.73,.54);matrix.scale(scale);mesh.setMatrixAt(i,matrix);
        }
      }
      mesh.instanceColor.needsUpdate=true;mesh.instanceMatrix.needsUpdate=true;
    }
  }
  update(env,playTime,player,dt=0){
    const clock=worldClock(env,playTime);this.clock=clock;this.setSeason(clock.season);
    this.puddles.update(clock.season,player);
    if(this.snow.visible&&player){
      this.snow.position.set(player.x,player.y-1,player.z);
      const a=this.snow.geometry.attributes.position;
      for(let i=0;i<a.count;i++){let x=a.getX(i)+dt*.7,y=a.getY(i)-dt*(1.1+(i%5)*.12);
        if(y<0)y+=28;if(x>30)x-=60;a.setXYZ(i,x,y,a.getZ(i));}a.needsUpdate=true;
    }
    if(playTime-this.lastUpdate<.4)return;this.lastUpdate=playTime;
    const {direction,daylight}=solarState(clock.hour,clock.season),w=this.world;
    const u=w.sky.material.uniforms;u.sunDirection.value.copy(direction);u.nightFactor.value=1-daylight;
    u.topColor.value.setHex(0x101c38).lerp(new T.Color(0x4c86bd),daylight);
    u.horizonColor.value.setHex(0x263552).lerp(new T.Color(clock.season==='winter'?0xd6e0e6:0xd5e1e4),daylight);
    w.scene.fog.color.setHex(0x26354c).lerp(new T.Color(clock.season==='winter'?0xcbd6dc:0xd6dbd2),daylight);
    this.uniforms.night.value=1-daylight;
    w.hemi.intensity=.55+.5*daylight;w.hemi.color.setHex(0x9bb5e3).lerp(new T.Color(0xc5ddff),daylight);
    w.sun.intensity=.68+1.97*daylight;w.sun.color.setHex(0x92adf2).lerp(new T.Color(0xffe4c4),daylight);
    w.lightDirection.copy(direction).multiplyScalar(daylight<.24?-1:1);
    for(const m of this.lamps)m.emissiveIntensity=.08+(1-daylight)*2.1;
    if(player&&this.localLights.length){
      const nearest=this.lampPositions.map(p=>({p,d:(p.x-player.x)**2+(p.z-player.z)**2})).sort((a,b)=>a.d-b.d);
      this.localLights.forEach((l,i)=>{const p=nearest[i]?.p;if(p)l.position.copy(p);l.intensity=p?28*(1-daylight):0;});
    }
    return clock;
  }
}
