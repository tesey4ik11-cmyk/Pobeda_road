/** Низкополигональные персонажи: игрок и NPC. */

import * as THREE from '../../assets/vendor/three.module.min.js?v=2026-12-08-3';
import { mergeGeometries } from './street-arc.js?v=2026-12-29-31';

function material(color, roughness = 0.82) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02 });
}

/**
 * Создаёт гуманоида.
 * @param {object} options {gender, coat, pants, hair, skin, boots, hat, scale}
 */
export function createHumanoid(options = {}) {
  const gender = options.gender === 'f' ? 'f' : 'm';
  const scale = options.scale || 1;
  const coat = material(options.coat ?? (gender === 'f' ? 0x6b2f3a : 0x3b4a5a));
  const pants = material(options.pants ?? 0x2a2d33);
  const hair = material(options.hair ?? (gender === 'f' ? 0x4a3524 : 0x2b2119), 0.9);
  const skin = material(options.skin ?? (gender === 'f' ? 0xe6c2a2 : 0xd9b28e), 0.7);
  const boots = material(options.boots ?? 0x1b2126, 0.75);
  const glove = material(0x39312b), wool=material(0x685849), trimWool=material(0x51483e);
  const seasonalParts=[];
  const changeable=part=>{part.userData.seasonPart=true;return part;};

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Local forward is -Z. Profiles are ordered from hem to shoulder.
  function profile(parent,mat,rings,depth,x,y,z) {
    const geo=new THREE.LatheGeometry(rings.map(([r,h])=>new THREE.Vector2(r,h)),16);
    geo.scale(1,1,depth);
    return attach(parent,geo,mat,x,y,z);
  }
  function attach(parent,geo,mat,x,y,z) {
    const part=new THREE.Mesh(geo,mat);
    part.position.set(x,y,z);
    part.castShadow=true;
    parent.add(part);
    return part;
  }
  function oval(parent,mat,x,y,z,rx,ry,rz) {
    const geo=new THREE.SphereGeometry(1,14,10);
    geo.scale(rx,ry,rz);
    return attach(parent,geo,mat,x,y,z);
  }
  function joint(parent,x,y,z) {
    const pivot=new THREE.Group();
    pivot.position.set(x,y,z);
    parent.add(pivot);
    return pivot;
  }
  const female=gender==='f';
  const torso=profile(body,coat,[[0,-.34],[.215,-.34],[.22,-.29],[female?.164:.197,-.14],
    [.21,.075],[female?.216:.244,.18],[.218,.239],[.108,.28],[0,.28]],.68,0,1.255,0);
  const seam=material(coat.color.clone().multiplyScalar(.55));
  profile(body,seam,[[.212,0],[.219,.025],[.214,.047]],.69,0,.922,0);
  profile(body,seam,[[.13,0],[.12,.08],[.077,.09]],.94,0,1.505,0);
  // Sewn front closure, hem, boot soles and cuffs share joint materials.
  for(let i=0;i<5;i++) oval(body,seam,0,1.14+i*.075,-(.117+i*.009),.012,.012,.011);
  if(options.id==='r'){
    oval(body,pants,0,1.245,.164,.184,.236,.102);
    oval(body,seam,0,1.185,.238,.15,.117,.05);
    for(const side of [-1,1]) oval(body,pants,side*.142,1.35,-.102,.028,.158,.031);
  }
  if(female){
    profile(body,coat,[[.25,0],[.228,.12],[.177,.28]],.77,0,.842,0);
    profile(body,seam,[[.193,0],[.184,.038]],.74,0,1.071,0);
  }
  const limbs=[];
  for(const side of [-1,1]) {
    const hip=joint(body,side*.106,.93,0);
    profile(hip,pants,[[.061,-.447],[.086,-.413],[.083,-.32],[.108,-.13],[.109,.025],[0,.06]],1.15,0,0,0);
    const knee=joint(hip,0,-.413,0);
    const shin=changeable(profile(knee,pants,[[.072,-.42],[.082,-.39],[.071,-.31],[.091,-.14],[.082,.015],[0,.04]],1.12,0,0,0));
    oval(knee,boots,0,-.497,-.049,.091,.022,.159);
    oval(knee,boots,0,-.438,-.049,.09,.078,.156);
    oval(knee,boots,0,-.39,.003,.085,.084,.093);
    const shoulder=joint(body,side*(female?.215:.243),1.449,0);
    shoulder.rotation.z=side*.095;
    const sleeve=changeable(profile(shoulder,coat,[[.067,-.324],[.08,-.28],[.087,-.14],[.089,0],[.068,.055],[0,.076]],1.08,0,0,0));
    const elbow=joint(shoulder,0,-.296,0);
    const forearm=changeable(profile(elbow,coat,[[.054,-.288],[.061,-.27],[.078,-.1],[.078,.009],[0,.043]],1,0,0,0));
    const cuff=changeable(profile(elbow,seam,[[.058,0],[.061,.044]],1,0,-.281,0));
    const hand=changeable(oval(elbow,skin,0,-.339,0,.044,.089,.056));
    const thumb=changeable(oval(elbow,skin,-side*.035,-.327,-.035,.023,.047,.021));
    const bare=profile(shoulder,skin,[[.049,-.331],[.059,-.25],[.072,-.15],[.066,-.11]],1.08,0,0,0);
    seasonalParts.push({shin,sleeve,forearm,cuff,hand,thumb,bare});
    limbs.push({hip,knee,shoulder,elbow,side});
  }
  const [legLeftPivot,legRightPivot]=limbs.map(l=>l.hip);
  const [armLeftPivot,armRightPivot]=limbs.map(l=>l.shoulder);
  oval(body,skin,0,1.576,0,.072,.118,.074);
  const head=joint(body,0,1.726,-.012);
  profile(head,skin,[[0,-.145],[.059,-.135],[.09,-.092],[.107,-.034],[.111,.055],[.095,.1],[.05,.132],[0,.143]],1.14,0,0,0);
  const eyes=material(0x302721),lips=material(0x905848);
  for(const side of [-1,1]) {
    oval(head,skin,side*.108,-.021,.001,.019,.036,.021);
    oval(head,eyes,side*.043,-.012,-.115,.012,.007,.006);
    oval(head,hair,side*.045,.008,-.115,.026,.004,.005);
  }
  oval(head,skin,0,-.043,-.121,.017,.031,.019);
  oval(head,lips,0,-.083,-.108,.026,.005,.005);
  oval(head,hair,0,.091,.012,.119,.078,.133);
  oval(head,hair,0,.039,.065,.114,.116,.082);
  if(female) {
    oval(head,hair,0,-.095,.115,.131,.207,.081);
    for(const side of [-1,1]) oval(head,hair,side*.1,-.058,.026,.038,.169,.079);
    oval(head,hair,0,-.182,.159,.098,.178,.063);
    oval(head,seam,0,-.123,.191,.081,.022,.049);
    oval(head,hair,-.042,.086,-.073,.089,.047,.061).rotation.z=.37;
  }
  const summerCap=joint(head,0,0,0),beret=joint(head,0,0,0),scarf=joint(body,0,0,0);
  if(options.hat==='cap') {
    oval(summerCap,seam,0,.124,0,.128,.071,.149);
    oval(summerCap,seam,0,.09,-.119,.116,.013,.103);
  } else if(options.hat==='beret') {
    oval(beret,material(0x5b2430),.017,.12,0,.14,.065,.145).rotation.z=.15;
  } else if(options.hat==='scarf') {
    profile(scarf,material(0x8f3a3a),[[.139,0],[.134,.05],[.117,.09]],.98,0,1.522,0);
  }

  // Merge rigid pieces on each joint while keeping animated pivots intact.
  function mergeJointParts(parent) {
    for (const child of [...parent.children]) if (child.isGroup) mergeJointParts(child);
    const byMaterial = new Map();
    for (const child of parent.children) {
      if (!child.isMesh || child === torso || child.userData.seasonPart) continue;
      if (!byMaterial.has(child.material)) byMaterial.set(child.material, []);
      byMaterial.get(child.material).push(child);
    }
    for (const [mat, parts] of byMaterial) {
      if (parts.length < 2) continue;
      const geometries = parts.map(part => {
        part.updateMatrix();
        return part.geometry.clone().applyMatrix4(part.matrix);
      });
      const combined = mergeGeometries(geometries);
      for (const geometry of geometries) geometry.dispose();
      if (!combined) continue;
      const mesh = new THREE.Mesh(combined, mat); mesh.castShadow = true;
      for (const part of parts) { parent.remove(part); part.geometry.dispose(); }
      parent.add(mesh);
    }
  }
  mergeJointParts(body);

  // Seasonal layers follow the body and the animated head.
  const winter=joint(body,0,0,0),coldScarf=joint(body,0,0,0),knit=joint(head,0,0,0);
  winter.name='winter-clothing';coldScarf.name='season-scarf';knit.name='winter-hat';
  const puffer=((options.coat??0x3b4a5a)>>>8)%2===0;
  const rings=puffer?[[0,-.43],[.244,-.43],[.25,-.37],[.243,-.30],[.258,-.22],[.25,-.14],
    [.266,-.05],[.255,.03],[.269,.12],[.251,.20],[.12,.28],[0,.28]]:
    [[0,-.48],[.247,-.48],[.245,-.34],[.231,-.13],[.252,.09],[.252,.18],[.12,.28],[0,.28]];
  profile(winter,coat,rings,.74,0,1.255,0);
  if(puffer)for(const y of [.96,1.06,1.16,1.26,1.36])
    profile(winter,seam,[[.247,0],[.252,.012],[.247,.018]],.745,0,y,0);
  oval(winter,coat,0,1.47,.155,.171,.143,.095);
  profile(coldScarf,wool,[[.138,0],[.145,.04],[.134,.10],[.116,.13]],1,0,1.505,0);
  const tail=oval(coldScarf,wool,.071,1.365,-.16,.057,.19,.037);tail.rotation.z=.14;
  profile(knit,wool,[[.117,0],[.132,.025],[.132,.079],[.115,.137],[.069,.168],[0,.176]],1.13,0,.065,.006);
  profile(knit,trimWool,[[.129,0],[.136,.012],[.136,.044],[.129,.052]],1.13,0,.063,.006);
  mergeJointParts(winter);mergeJointParts(coldScarf);mergeJointParts(knit);
  const baseCoat=coat.color.clone(),baseSeam=seam.color.clone(),light=new THREE.Color(0xe1d7c6);
  let season=null;
  function setSeason(next){
    if(next===season)return;season=next;
    const cold=next==='winter',summer=next==='summer',mild=next==='autumn'||next==='spring';
    winter.visible=cold;coldScarf.visible=cold||next==='autumn';knit.visible=cold;
    summerCap.visible=options.hat==='cap'&&!cold;beret.visible=options.hat==='beret'&&mild;
    scarf.visible=options.hat==='scarf'&&mild;
    coat.color.copy(baseCoat).lerp(light,summer?.16:next==='spring'?.08:0);
    seam.color.copy(baseSeam).lerp(light,summer?.07:0);
    const shorts=summer&&(((options.coat??0x3b4a5a)>>>8)%3===0);
    for(const p of seasonalParts){
      p.sleeve.scale.set(cold?1.13:1,summer?.61:1,cold?1.13:1);
      p.forearm.scale.set(cold?1.12:1,1,cold?1.12:1);p.forearm.material=summer?skin:coat;
      p.cuff.visible=!summer;p.bare.visible=summer;
      p.hand.material=p.thumb.material=cold?glove:skin;p.shin.material=shorts?skin:pants;
    }
  }
  setSeason('summer');

  root.scale.setScalar(scale);
  let walkPhase = 0;

  return {
    group: root,
    body,
    head,
    setSeason,
    get season(){return season;},
    parts: { legLeftPivot, legRightPivot, armLeftPivot, armRightPivot, torso },
    /**
     * @param {number} dt секунды
     * @param {number} speedRatio 0..1 (0 — стоит)
     */
    update(dt, speedRatio = 0, cadence = 1) {
      const target = Math.min(1, speedRatio);
      walkPhase += dt * cadence * (5.4 + target * 4.6);
      const swing = Math.sin(walkPhase) * target * .66;
      for(const {hip,knee,shoulder,elbow,side} of limbs) {
        hip.rotation.x = side*swing + .11*target;
        knee.rotation.x = -.04 - target*(.14 + Math.max(0,side*Math.cos(walkPhase))*.68);
        shoulder.rotation.x = -side*swing*.72 - .085;
        elbow.rotation.x = .18 + target*.54;
      }
      torso.rotation.y = swing*.14;
      body.position.y = Math.abs(Math.cos(walkPhase))*target*.036;
      head.rotation.z = Math.sin(walkPhase * 0.5) * 0.02;
    },
    setPose(kind) {
      if (kind === 'talk') {
        armLeftPivot.rotation.x = 0.35;
        armRightPivot.rotation.x = -0.2;
      }
    },
  };
}

/** Подпись с именем над головой NPC. */
export function createNameLabel(text, color = '#f0e6cf') {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = '600 40px "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10,12,8,.55)';
  const width = Math.min(canvas.width - 8, ctx.measureText(text).width + 44);
  const x = (canvas.width - width) / 2;
  ctx.beginPath();
  ctx.roundRect(x, 18, width, 58, 16);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillText(text, canvas.width / 2, 48);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const spriteMaterial = new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false });
  const sprite = new THREE.Sprite(spriteMaterial);
  sprite.scale.set(2.4, 0.6, 1);
  return sprite;
}
