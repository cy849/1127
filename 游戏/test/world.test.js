import test from 'node:test';
import assert from 'node:assert/strict';
import { Match, direction, distance, heading, rayBox, raySphere, zoneAt } from '../world.js';

test('cover blocks the ray, except when it is too low',()=>{
  const b={x:0,y:1,z:-4,w:2,h:2,d:2};
  assert.equal(rayBox([0,1,0],direction(0),b),3);
  assert.equal(rayBox([0,3,0],direction(0),b),Infinity);
  assert.equal(raySphere([0,1,0],direction(0),0,1,-6,1),5);
});
test('map assets and initial entities do not overlap blocking geometry',()=>{
  const m=new Match();
  assert.ok(!m.blocked(m.player.x,m.player.z,.43));
  for(const e of m.enemies)assert.ok(!m.blocked(e.x,e.z,.55),`drone ${e.id}`);
  for(const p of m.pickups)assert.ok(!m.blocked(p.x,p.z,.43),`pickup ${p.x},${p.z}`);
});
test('analog and keyboard movement share local axes and collision',()=>{
  const m=new Match();m.enemies=[];m.solids=[{x:0,y:1,z:15,w:5,h:2,d:.7}];
  for(let i=0;i<30;i++){m.result=null;m.step(1/60,{z:1});}
  assert.ok(m.player.z>15.7&&m.player.z<16);
  m.result=null;m.player.yaw=Math.PI/2;m.step(.05,{z:1,sprint:true});assert.ok(m.player.x>.39);
});
test('line of sight, shot cooldown, damage and victory',()=>{
  const m=new Match(),p=m.player;
  m.solids=[{x:0,y:1,z:13,w:2,h:2,d:2}];m.enemies=m.enemies.slice(0,1);
  const e=m.enemies[0];Object.assign(e,{x:0,z:9,y:1.64});
  p.yaw=heading(p,e);m.shoot();assert.equal(e.hp,60);assert.equal(p.ammo,17);
  m.solids=[];m.cooldown=0;m.shoot();m.shoot();assert.equal(e.hp,30);assert.equal(p.ammo,16);
  m.cooldown=0;m.step(.016,{fire:true});assert.equal(m.kills,1);assert.equal(m.result,'won');
});
test('supply, reload limits and storm damage',()=>{
  const m=new Match(),p=m.player;
  m.pickups=[{x:p.x,z:p.z,kind:'ammo',active:true}];m.enemies[0].cooldown=99;
  p.ammo=3;p.reserve=5;assert.equal(m.startReload(),true);
  for(let i=0;i<24;i++)m.step(.05);
  assert.equal(p.ammo,8);assert.equal(p.reserve,0);assert.equal(m.startReload(),false);
  assert.equal(m.pickup(),true);assert.equal(m.pickup(),false);assert.equal(p.reserve,36);
  p.x=65;m.step(.05);assert.ok(p.health<100);assert.equal(p.shield,45);
  m.damage(50);assert.equal(p.shield,0);assert.ok(p.health<95);
  m.damage(200);m.step(.05);assert.equal(m.result,'lost');
});
test('each shrinking circle stays inside the preceding safe area',()=>{
  let p=zoneAt(0);assert.equal(p.r,60);
  for(let t=.25;t<=180;t+=.25){const z=zoneAt(t);assert.ok(distance(p,z)+z.r<=p.r+1e-8);p=z;}
  assert.equal(p.phase,'final');assert.equal(p.r,5);
});
test('a responsive player can complete the default mission',()=>{
  const m=new Match(),p=m.player;
  // Deterministic virtual player validates the full match, including cover and restocking.
  for(let i=0;i<60*120&&!m.result;i++){
    let target;
    for(const e of m.enemies.filter(e=>e.hp>0).sort((a,b)=>distance(p,a)-distance(p,b))){
      const o=[p.x,p.y,p.z],v=[e.x-p.x,e.y-p.y,e.z-p.z],d=Math.hypot(...v);
      if(d<.01||m.line(o,v.map(n=>n/d),d)>=d){target=e;break;}
    }
    const seek={x:m.zone.x,z:m.zone.z};
    if(target){p.yaw=heading(p,target);p.pitch=Math.atan2(target.y-p.y,distance(p,target));}
    else {p.yaw=heading(p,seek)+Math.sin(i*.015)*1.1;p.pitch=0;}
    if(p.ammo===0)m.startReload();if(p.health<65||p.reserve<24||p.shield<35)m.pickup();
    const route=heading(p,seek)-p.yaw,far=distance(p,m.zone)>m.zone.r-6;
    m.step(1/60,{z:far?Math.cos(route):(!target&&distance(p,seek)>4)||target&&distance(p,target)>21?1:0,x:far?Math.sin(route):Math.sin(i*.013)*.35,fire:!!target});
  }
  assert.equal(m.result,'won',JSON.stringify({time:m.elapsed,health:p.health,kills:m.kills,position:[p.x,p.z],survivors:m.enemies.filter(e=>e.hp>0).map(e=>e.id)}));
});
