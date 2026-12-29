// The front is read from the left corner while facing the entrances.
export function moto81Layout(p){
  if(!Array.isArray(p)||p.length<9)return null;
  const [a,b]=p,dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
  if(length<40)return null;
  const ux=dx/length,uz=dz/length,nx=-uz,nz=ux;
  const front=s=>({x:a[0]+ux*s,z:a[1]+uz*s});
  const entries=[1,3,5].map(n=>front(length*n/8));
  entries.push(front(length-2.4));
  // The loggia is on the other long elevation, facing the courtyard.
  const backA=p[p.length-1],backB=p[p.length-2],bx=backB[0]-backA[0],bz=backB[1]-backA[1];
  const offset=(backA[0]-a[0])*ux+(backA[1]-a[1])*uz;
  const span=bx*ux+bz*uz;
  if(Math.abs(span)<1)return null;
  const balconyS=length*5/8-650/165+264/165;
  const t=(balconyS-offset)/span;
  const balcony={x:backA[0]+bx*t,z:backA[1]+bz*t};
  return {entries,balcony,ux,uz,nx,nz,angle:Math.atan2(nx,nz)};
}

export function findMoto81(pads){
  return pads?.find(({building:b})=>b?.hn==='81'&&/моторостроител/i.test(b.st||''))||null;
}
