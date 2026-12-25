/** Two-dimensional oriented boxes and impulse response. Units are metres and seconds. */
export const heading = yaw => ({x:-Math.sin(yaw),z:-Math.cos(yaw)});
export const right = yaw => ({x:Math.cos(yaw),z:-Math.sin(yaw)});
const dot=(a,b)=>a.x*b.x+a.z*b.z;
export const angleDelta=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
export function makeBody(x,z,yaw,model,kind='parked',y=0) {
  const mass=model.mass||1200;
  return {x,z,yaw,y,model,kind,vx:0,vz:0,omega:0,
    halfLength:model.length/2,halfWidth:model.width/2,
    invMass:1/mass,invInertia:12/(mass*(model.length**2+model.width**2))};
}
function extent(b,axis) {
  return Math.abs(dot(heading(b.yaw),axis))*b.halfLength+
    Math.abs(dot(right(b.yaw),axis))*b.halfWidth;
}
export function contact(a,b,margin=0) {
  if(!a||!b || Math.abs((a.y||0)-(b.y||0))>2.6) return null;
  const delta={x:b.x-a.x,z:b.z-a.z};
  if(delta.x*delta.x+delta.z*delta.z > (a.halfLength+b.halfLength+2+margin)**2) return null;
  let depth=Infinity,normal;
  for(const axis of [heading(a.yaw),right(a.yaw),heading(b.yaw),right(b.yaw)]) {
    const signed=dot(delta,axis), overlap=extent(a,axis)+extent(b,axis)+margin-Math.abs(signed);
    if(overlap<=0) return null;
    if(overlap<depth) {
      depth=overlap;
      const sign=signed<0?-1:1;
      normal={x:axis.x*sign,z:axis.z*sign};
    }
  }
  return {depth,normal};
}
export function resolveContact(a,b) {
  const hit=contact(a,b);
  if(!hit) return false;
  const {depth,normal:n}=hit, total=a.invMass+b.invMass;
  if(!total) return false;
  const correction=Math.max(0,depth-.008)*.83/total;
  a.x-=n.x*correction*a.invMass; a.z-=n.z*correction*a.invMass;
  b.x+=n.x*correction*b.invMass; b.z+=n.z*correction*b.invMass;
  // Contact point is the midpoint of the overlapping faces, projected onto the tangent.
  const t={x:-n.z,z:n.x};
  const at=a.x*t.x+a.z*t.z,bt=b.x*t.x+b.z*t.z;
  const tang=(Math.max(at-extent(a,t),bt-extent(b,t))+Math.min(at+extent(a,t),bt+extent(b,t)))/2;
  const norm=((a.x*n.x+a.z*n.z+extent(a,n))+(b.x*n.x+b.z*n.z-extent(b,n)))/2;
  const point={x:n.x*norm+t.x*tang,z:n.z*norm+t.z*tang};
  const ra={x:point.x-a.x,z:point.z-a.z},rb={x:point.x-b.x,z:point.z-b.z};
  const spin=(r,d)=>r.z*d.x-r.x*d.z;
  const rel=(d)=>(b.vx+b.omega*rb.z-a.vx-a.omega*ra.z)*d.x+(b.vz-b.omega*rb.x-a.vz+a.omega*ra.x)*d.z;
  const effective=(d)=>total+spin(ra,d)**2*a.invInertia+spin(rb,d)**2*b.invInertia;
  const apply=(d,j)=>{
    a.vx-=j*d.x*a.invMass; a.vz-=j*d.z*a.invMass;
    b.vx+=j*d.x*b.invMass; b.vz+=j*d.z*b.invMass;
    a.omega-=j*spin(ra,d)*a.invInertia; b.omega+=j*spin(rb,d)*b.invInertia;
  };
  const relative=rel(n);
  if(relative<0) {
    const impulse=-(1+.10)*relative/effective(n);
    apply(n,impulse);
    apply(t,Math.max(-impulse*.48,Math.min(impulse*.48,-rel(t)/effective(t))));
  }
  return true;
}
/** Speed limit imposed by vehicles in the forward swept corridor. */
export function followingSpeed(body,others,desired) {
  const f=heading(body.yaw),r=right(body.yaw);
  const cross=(a,b)=>a.x*b.z-a.z*b.x;
  const safeSpeed=(available,lead=0)=>{
    const braking=5.2,headway=.85;
    return Math.max(0,Math.sqrt((braking*headway)**2+lead*lead+2*braking*Math.max(0,available))-braking*headway);
  };
  let limit=desired;
  for(const other of others) {
    if(!other||other===body||Math.abs((body.y||0)-(other.y||0))>2.6) continue;
    const d={x:other.x-body.x,z:other.z-body.z};
    const ahead=dot(d,f), lateral=Math.abs(dot(d,r));
    if(ahead<=0 || ahead>55) continue;
    if(lateral<=body.halfWidth+extent(other,r)+.40) {
      const gap=ahead-body.halfLength-extent(other,f);
      const lead=Math.max(0,other.vx*f.x+other.vz*f.z);
      limit=Math.min(limit,safeSpeed(gap-2.1,lead));
      continue;
    }
    // Yield to crossing traffic when both vehicles will reach the intersection together.
    const of=heading(other.yaw),den=cross(f,of),ov=other.vx*of.x+other.vz*of.z;
    if(Math.abs(den)<.55||ov<1) continue;
    const along=cross(d,of)/den,across=cross(d,f)/den;
    if(along<=0||along>45||across<=0||across>45) continue;
    const selfV=Math.max(3,body.vx*f.x+body.vz*f.z,desired*.65);
    const selfTime=along/selfV,otherTime=across/ov;
    if(Math.abs(selfTime-otherTime)<1.15 && (otherTime<selfTime-.2 || dot(d,r)>0)) {
      limit=Math.min(limit,safeSpeed(along-body.halfLength-other.halfWidth-1.5));
    }
  }
  return limit;
}
export function advanceVelocity(body,dt) {
  body.x+=body.vx*dt; body.z+=body.vz*dt;
  body.yaw+=body.omega*dt;
  body.omega*=Math.exp(-3.8*dt);
}
