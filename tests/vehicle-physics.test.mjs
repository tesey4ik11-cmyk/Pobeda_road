import assert from 'node:assert/strict';
import { makeBody, contact, resolveContact, followingSpeed, heading, advanceVelocity } from '../js/world/vehicle-physics.js';

const model={length:4.2,width:1.8,mass:1200};
const car=(x,z,yaw=0,y=0)=>makeBody(x,z,yaw,model,'test',y);
const near=(a,b,t=.01)=>assert.ok(Math.abs(a-b)<t, a+' != '+b);

assert.deepEqual(heading(0),{x:-0,z:-1});
assert.equal(contact(car(0,0),car(0,-5)),null);
assert.ok(contact(car(0,0),car(0,-4)));
assert.equal(contact(car(0,0),car(0,-4,0,4)),null);
assert.ok(contact(car(0,0,Math.PI/4),car(1.7,-1.7,-Math.PI/4)));

{
  const a=car(0,0),b=car(0,-4.05);a.vz=-15;
  const momentum=a.vz/a.invMass+b.vz/b.invMass;
  for(let i=0;i<8;i++) resolveContact(a,b);
  near(a.vz/a.invMass+b.vz/b.invMass,momentum,1e-6);
  assert.ok(a.vz>b.vz,'impact should transfer momentum');
  assert.ok(!contact(a,b)||contact(a,b).depth<.01);
  near(a.omega,0);near(b.omega,0);
}
{
  const a=car(0,0),b=car(1.1,-4.1);a.vz=-12;
  resolveContact(a,b);
  assert.ok(Math.abs(a.omega)+Math.abs(b.omega)>.1,'off-centre impact should rotate cars');
}
{
  const a=car(0,0),lead=car(0,-9),otherLane=car(3.5,-8);
  assert.ok(followingSpeed(a,[lead],12)<5);
  near(followingSpeed(a,[otherLane],12),12);
  lead.z=-6.3;near(followingSpeed(a,[lead],12),0);
  lead.vz=-8;lead.z=-18;assert.ok(followingSpeed(a,[lead],12)>8);
  lead.y=5;near(followingSpeed(a,[lead],12),12);
  const crossing=car(12,-12,Math.PI/2);crossing.vx=-6.5;
  assert.ok(followingSpeed(a,[crossing],10)<10,'yield to crossing traffic');
}
{
  const a=car(0,0),b=car(0,-4);a.vz=-10;
  b.invMass=b.invInertia=0;
  resolveContact(a,b);near(b.z,-4);near(b.vz,0);assert.ok(a.vz>0);
  advanceVelocity(a,.1);assert.ok(Number.isFinite(a.x+a.z+a.yaw));
}
console.log('Vehicle physics tests passed');
