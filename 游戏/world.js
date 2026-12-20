export const WORLD = 132;
export const clamp = (n,a,b) => Math.max(a,Math.min(n,b));
export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export const heading = (a,b) => Math.atan2(b.x-a.x,a.z-b.z);
export function random(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
export function direction(yaw,pitch=0){return [Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];}

export function rayBox(o,v,b,max=Infinity){
  let lo=0,hi=max;
  const limits=[[b.x-b.w/2,b.x+b.w/2],[b.y-b.h/2,b.y+b.h/2],[b.z-b.d/2,b.z+b.d/2]];
  for(let i=0;i<3;i++){
    const [a,c]=limits[i];
    if(Math.abs(v[i])<1e-8){if(o[i]<a||o[i]>c)return Infinity;continue;}
    const t=(a-o[i])/v[i],u=(c-o[i])/v[i];
    lo=Math.max(lo,Math.min(t,u));hi=Math.min(hi,Math.max(t,u));if(lo>hi)return Infinity;
  }
  return lo;
}
export function raySphere(o,v,x,y,z,r){
  const a=x-o[0],b=y-o[1],c=z-o[2],t=a*v[0]+b*v[1]+c*v[2];
  const h=r*r-(a*a+b*b+c*c-t*t);if(h<0||t+Math.sqrt(h)<0)return Infinity;
  return Math.max(0,t-Math.sqrt(h));
}

export function makeMap(){
  const rng=random(617),solids=[],models=[],pickups=[];
  const box=(x,z,w,d,h,color,solid=false,y=h/2)=>{const b={x,z,y,w,d,h,color};models.push(b);if(solid)solids.push(b);return b;};
  const rubble=['#686456','#66665d','#797263','#514f48'];
  const supply=(x,z,kind)=>pickups.push({x,z,kind,active:true});
  const container=(x,z,along,color)=>{
    const w=along?3.2:8.6,d=along?8.6:3.2;
    box(x,z,w,d,2.55,color,true);box(x,z,w+.09,d+.09,.13,'#292d29',false,2.51);
    for(let k=-4;k<=4;k++){
      if(along)for(const side of [-1,1])box(x+side*w/2,z+k*.85,.11,.13,2.2,color,false,1.23);
      else for(const side of [-1,1])box(x+k*.85,z+side*d/2,.13,.12,2.2,color,false,1.23);
    }
    for(const k of [-1,1])box(x+k*(w/2-.18),z,w/26,d+.13,2.48,'#444440',false,1.25);
  };
  container(-7,5,true,'#4c5650');container(9,-5,false,'#725040');container(-16,-12,false,'#5c6660');
  container(12,14,true,'#685638');container(-17,15,false,'#68504a');container(7,-22,true,'#5e674e');
  container(24,6,true,'#605342');container(-26,-2,true,'#545d57');container(21,-19,false,'#574e46');
  for(const [x,z] of [[-27,32],[31,-34],[40,22],[-37,-28],[4,-39]]){
    const c='#69695f';
    box(x,z-3,10,.55,3.7,c,true);box(x-5,z,.55,6,3.7,c,true);box(x+5,z,.55,6,3.7,c,true);
    box(x-3.8,z+3,2.4,.55,3.7,c,true);box(x+3.8,z+3,2.4,.55,3.7,c,true);
    box(x,z,10.7,6.7,.28,'#454c45',false,3.85);box(x,z,10,6,.13,'#59594b',false,.08);
    supply(x,z,'shield');
  }
  for(const [x,z,k] of [[2,14,'ammo'],[-3,8,'med'],[1,-9,'shield'],[12,1,'ammo'],[-11,-8,'med'],[-14,11,'ammo'],[19,-15,'ammo'],[-22,-14,'ammo'],[19,22,'med'],[-28,14,'shield'],[29,-3,'med'],[-13,-28,'shield'],[0,-28,'ammo'],[-5,30,'shield'],[32,15,'ammo'],[-32,-20,'med'],[13,-33,'med'],[27,29,'shield']])supply(x,z,k);
  for(let i=0;i<89;i++){
    const x=(rng()-.5)*126,z=(rng()-.5)*126;
    if(Math.hypot(x,z-16)<10||Math.abs(x)<2.8||distance({x,z},{x:0,z:0})<7||solids.some(b=>Math.abs(x-b.x)<b.w/2+2&&Math.abs(z-b.z)<b.d/2+2)||pickups.some(p=>distance(p,{x,z})<2))continue;
    if(i%3===0&&Math.hypot(x,z)>24){
      box(x,z,.6,.6,3.7,'#4f493a',true);box(x,z,2.8,2.9,1.7,'#4e5640',false,3);
      box(x,z,2.15,2.2,1.65,'#5d6247',false,4.02);box(x,z,1.15,1.2,1.2,'#64694e',false,5.02);
    }else{
      const w=.8+rng()*2.3,d=.8+rng()*1.8,h=.44+rng()*1.25;
      box(x,z,w,d,h,rubble[i%4],true);box(x,z,w*.81,d*.89,.11,'#81806a',false,h-.03);
    }
  }
  for(let i=0;i<20;i++){
    const a=i*Math.PI/10,d=73+rng()*22;
    box(Math.sin(a)*d,-Math.cos(a)*d,6+rng()*16,7+rng()*15,2+rng()*14,'#565d55');
  }
  return {solids,models,pickups};
}

const STAGES=[{wait:29,time:20,r:41,x:-4,z:3},{wait:20,time:18,r:26,x:1,z:0},{wait:16,time:17,r:15,x:0,z:-3},{wait:13,time:19,r:5,x:2,z:-2}];
export function zoneAt(t){
  let x=0,z=0,r=60;
  for(let stage=0;stage<STAGES.length;stage++){
    const s=STAGES[stage];
    if(t<s.wait)return {x,z,r,stage,phase:'waiting',time:s.wait-t,next:s};t-=s.wait;
    if(t<s.time){const k=t/s.time;return {x:x+(s.x-x)*k,z:z+(s.z-z)*k,r:r+(s.r-r)*k,stage,phase:'closing',time:s.time-t,next:s};}t-=s.time;
    ({x,z,r}=s);
  }
  return {x,z,r,stage:STAGES.length,phase:'final',time:0,next:null};
}

export class Match {
  constructor(seed=41){
    Object.assign(this,makeMap());this.rng=random(seed);this.elapsed=0;this.zone=zoneAt(0);this.events=[];this.effects=[];
    this.player={x:0,z:17,y:1.64,yaw:0,pitch:0,health:100,shield:45,ammo:18,reserve:90};
    this.cooldown=0;this.reload=0;this.kills=0;this.result=null;this.walk=0;this.stride=0;
    const locations=[[2,-6],[-12,-4],[13,-11],[17,9],[-20,10],[-24,-15],[5,-28],[32,-23],[-34,24],[25,27],[-13,32],[36,1]];
    this.enemies=locations.map(([x,z],i)=>({id:i+1,x,z,y:1.35,r:.78,hp:60,cooldown:2+this.rng()*3,awake:false,angle:this.rng()*6.28,hit:0,turn:this.rng()-.5}));
  }
  blocked(x,z,r){
    if(Math.max(Math.abs(x),Math.abs(z))>WORLD/2-r)return true;
    return this.solids.some(b=>Math.hypot(x-clamp(x,b.x-b.w/2,b.x+b.w/2),z-clamp(z,b.z-b.d/2,b.z+b.d/2))<r);
  }
  move(entity,dx,dz,r){
    if(!this.blocked(entity.x+dx,entity.z,r))entity.x+=dx;
    if(!this.blocked(entity.x,entity.z+dz,r))entity.z+=dz;
  }
  line(o,v,max){return this.solids.reduce((best,b)=>Math.min(best,rayBox(o,v,b,best)),max);}
  nearest(){return this.pickups.filter(s=>s.active&&distance(this.player,s)<2.25).sort((a,b)=>distance(this.player,a)-distance(this.player,b))[0];}
  pickup(){
    const s=this.nearest();if(!s||this.result)return false;
    const p=this.player;
    if((s.kind==='ammo'&&p.reserve>=180)||(s.kind==='med'&&p.health>=100)||(s.kind==='shield'&&p.shield>=75))return false;
    if(s.kind==='ammo')p.reserve=Math.min(180,p.reserve+36);
    if(s.kind==='med')p.health=Math.min(100,p.health+45);
    if(s.kind==='shield')p.shield=Math.min(75,p.shield+45);
    s.active=false;this.events.push({type:'supply',kind:s.kind});return true;
  }
  startReload(){
    const p=this.player;if(this.reload||p.ammo===18||p.reserve===0||this.result)return false;
    this.reload=1.12;this.events.push({type:'reload'});return true;
  }
  shoot(){
    const p=this.player;
    if(this.cooldown>0||this.reload>0||this.result)return;
    if(!p.ammo){this.startReload();return;}
    p.ammo--;this.cooldown=.139;
    const o=[p.x,p.y,p.z],v=direction(p.yaw,p.pitch);let t=this.line(o,v,74),target;
    for(const e of this.enemies){if(e.hp<=0)continue;const hit=raySphere(o,v,e.x,e.y,e.z,e.r);if(hit<t){t=hit;target=e;}}
    this.effects.push({from:[p.x+Math.cos(p.yaw)*.22,p.y-.23,p.z+Math.sin(p.yaw)*.22],to:o.map((a,i)=>a+v[i]*t),life:.075,color:'#ffe39c'});
    this.events.push({type:'shot'});
    if(target){target.hp-=30;target.hit=.12;target.awake=true;this.events.push({type:'hit'});if(target.hp<=0){this.kills++;this.events.push({type:'kill',id:target.id});}}
  }
  damage(amount,storm=false){
    const p=this.player,absorbed=storm?0:Math.min(p.shield,amount);
    p.shield-=absorbed;p.health=Math.max(0,p.health-(amount-absorbed));this.events.push({type:'damage',storm});
  }
  step(dt,input={}){
    if(this.result)return;
    const p=this.player;
    this.elapsed+=dt;this.zone=zoneAt(this.elapsed);this.cooldown=Math.max(0,this.cooldown-dt);
    if(this.reload>0){this.reload=Math.max(0,this.reload-dt);if(!this.reload){const rounds=Math.min(18-p.ammo,p.reserve);p.ammo+=rounds;p.reserve-=rounds;this.events.push({type:'loaded'});}}
    let x=input.x||0,z=input.z||0;const mag=Math.hypot(x,z);
    if(mag>1){x/=mag;z/=mag;}
    const pace=input.sprint?8:5.1,c=Math.cos(p.yaw),s=Math.sin(p.yaw),ox=p.x,oz=p.z;
    this.move(p,(x*c+z*s)*pace*dt,(x*s-z*c)*pace*dt,.43);
    const moved=Math.hypot(p.x-ox,p.z-oz);this.walk+=moved*2.2;this.stride+=(Math.min(1,moved/(dt*4||1))-this.stride)*Math.min(1,dt*11);
    if(input.fire)this.shoot();
    const zone=this.zone;
    if(distance(p,zone)>zone.r)this.damage((5+zone.stage*2)*dt,true);
    for(const e of this.enemies){
      if(e.hp<=0)continue;
      e.hit=Math.max(0,e.hit-dt);e.y=1.39+Math.sin(this.elapsed*3+e.id)*.15;
      const d=distance(e,p),outside=distance(e,zone)>zone.r-.8;
      e.awake=e.awake||d<20||this.elapsed>36;e.cooldown-=dt;
      const yaw=heading(e,outside?zone:p);
      if(outside||(e.awake&&d>7)){
        const slow=outside?3.5:2.35;
        let a=yaw;
        for(const offset of [0,(e.turn>0?1:-1)*1.03,(e.turn>0?-1:1)*1.03,1.7,-1.7]){
          a=yaw+offset;if(!this.blocked(e.x+Math.sin(a)*1.05,e.z-Math.cos(a)*1.05,.55))break;
        }
        this.move(e,Math.sin(a)*slow*dt,-Math.cos(a)*slow*dt,.55);
        e.angle=a;
      }else if(e.awake){e.angle=heading(e,p);const a=e.angle+(e.turn>0?1:-1)*Math.PI/2;this.move(e,Math.sin(a)*dt*1.15,-Math.cos(a)*dt*1.15,.55);}
      if(distance(e,zone)>zone.r+1)e.hp-=dt*(3+zone.stage*2);
      if(e.hp>0&&e.awake&&d<24&&e.cooldown<=0){
        const o=[e.x,e.y,e.z],v=[p.x-e.x,p.y-e.y,p.z-e.z],len=Math.hypot(...v);if(len<.05)continue;
        if(this.line(o,v.map(k=>k/len),len)>=len){
          e.cooldown=1.9+this.rng()*1.6;
          if(this.rng()<.49){this.damage(5+Math.floor(this.rng()*4));this.effects.push({from:o,to:[p.x,p.y-.15,p.z],life:.13,color:'#ff8356'});}
          else this.effects.push({from:o,to:[p.x+(this.rng()-.5)*3,p.y+(this.rng()-.5)*2,p.z+(this.rng()-.5)*3],life:.13,color:'#ff8356'});
        }else e.cooldown=.24;
      }
    }
    this.effects=this.effects.filter(e=>(e.life-=dt)>0);
    if(p.health<=0)this.result='lost';else if(!this.enemies.some(e=>e.hp>0))this.result='won';
  }
}
