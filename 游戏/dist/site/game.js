import { Match, WORLD, clamp, distance } from './world.js';
import { Renderer } from './renderer.js';

const by=id=>document.getElementById(id);
const ui=Object.fromEntries('viewport menu start hud health shield ammo reserve alive zone-time zone-phase compass bearing feed prompt objective damage hitmarker minimap pause overlay overlay-title overlay-text resume restart quit touch stick stick-thumb look fire reload interact sprint'.split(' ').map(id=>[id,by(id)]));
const {viewport,menu,hud,overlay,touch}=ui,ctx=ui.minimap.getContext('2d');
const coarse=matchMedia('(pointer: coarse)');let touchMode=coarse.matches;
const keys=new Set(),joy={id:null,x:0,z:0},look={id:null,x:0,y:0},hold={fire:null,sprint:null};
let match=new Match(),renderer,audio,mode='menu',cursorDrag=false,mouseFire=false,ownsLock=false;
let recoil=0,flash=0,hit=0,toast=0,last=performance.now(),hudTimer=0;
const labels={ammo:'能量弹匣',med:'急救包',shield:'护盾电池'};
const phaseText={waiting:'安全区稳定',closing:'电磁圈收缩中',final:'最终安全区'};

function text(id,value){const s=String(value),node=ui[id];if(node.textContent!==s)node.textContent=s;}
function setMode(next){
  mode=next;document.body.dataset.state=next;
  menu.hidden=next!=='menu';hud.hidden=next==='menu';overlay.hidden=next!=='paused'&&next!=='ended';
  touch.hidden=!touchMode||next!=='playing';ui.pause.hidden=next!=='playing';ui.resume.hidden=next!=='paused';
}
function stopInput(){
  keys.clear();mouseFire=false;cursorDrag=false;joy.id=look.id=hold.fire=hold.sprint=null;joy.x=joy.z=0;
  ui['stick-thumb'].style.transform='';ui.sprint.classList.remove('is-active');ui.fire.classList.remove('is-active');
}
function pointer(){
  if(touchMode||!viewport.requestPointerLock||document.pointerLockElement===viewport)return;
  try{const result=viewport.requestPointerLock();if(result?.catch)result.catch(()=>{});}catch{}
}
function release(){if(document.pointerLockElement===viewport)document.exitPointerLock?.();}
function notify(message,seconds=3.1){text('feed',message);toast=seconds;ui.feed.classList.add('is-active');}
function wakeAudio(){
  try{const Audio=window.AudioContext||window.webkitAudioContext;if(Audio){audio??=new Audio();if(audio.state==='suspended')audio.resume().catch(()=>{});}}catch{}
}
function tone(start,end,seconds,volume,type='sine'){
  if(audio?.state!=='running')return;
  const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;
  o.type=type;o.frequency.setValueAtTime(start,t);o.frequency.exponentialRampToValueAtTime(end,t+seconds);
  g.gain.setValueAtTime(volume,t);g.gain.exponentialRampToValueAtTime(.0001,t+seconds);
  o.connect(g).connect(audio.destination);o.start(t);o.stop(t+seconds);
}
function start(){
  if(!renderer||renderer.lost)return;
  stopInput();wakeAudio();match=new Match();recoil=hit=flash=0;ui.damage.style.opacity='0';ui.hitmarker.classList.remove('is-active');setMode('playing');hudUpdate();
  notify('任务开始 · 消灭巡逻无人机，留在安全区内',4.3);pointer();
}
function pause(){
  if(mode!=='playing')return;setMode('paused');stopInput();release();
  text('overlay-title','行动暂停');text('overlay-text','返回战场后，安全区计时将继续。');ui.resume.focus();
}
function resume(){if(mode!=='paused')return;wakeAudio();setMode('playing');pointer();}
function quit(){stopInput();setMode('menu');release();ui.start.focus();}
function finish(){
  setMode('ended');stopInput();release();
  const win=match.result==='won';text('overlay-title',win?'任务完成':'信号中断');
  const t=Math.floor(match.elapsed),time=`${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`;
  text('overlay-text',`${win?'所有无人机均已离线。':'你未能活到最后。'}击落 ${match.kills} 架无人机 · 生存 ${time}`);
  tone(win?295:140,win?590:62,.5,.055);ui.restart.focus();
}

function aim(dx,dy,rate){
  const p=match.player;p.yaw=(p.yaw+dx*rate)%(Math.PI*2);p.pitch=clamp(p.pitch-dy*rate,-1.33,1.33);
}
function onKey(e,down){
  if(mode!=='playing'&&!(down&&!e.repeat&&mode==='paused'&&e.code==='Escape'))return;
  if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight','KeyR','KeyE','Space','Escape','KeyP'].includes(e.code))e.preventDefault();
  if(!down){keys.delete(e.code);return;}
  keys.add(e.code);if(e.repeat)return;
  if(e.code==='KeyR')match.startReload();if(e.code==='KeyE')match.pickup();
  if(e.code==='Escape'||e.code==='KeyP'){if(mode==='paused')resume();else pause();}
}
window.addEventListener('keydown',e=>onKey(e,true));window.addEventListener('keyup',e=>onKey(e,false));
window.addEventListener('blur',()=>{if(mode==='playing')pause();else stopInput();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
document.addEventListener('pointerlockchange',()=>{
  const locked=document.pointerLockElement===viewport;if(ownsLock&&!locked&&mode==='playing')pause();ownsLock=locked;
});
document.addEventListener('mousemove',e=>{if(mode==='playing'&&(document.pointerLockElement===viewport||cursorDrag))aim(e.movementX,e.movementY,.0025);});
viewport.addEventListener('pointerdown',e=>{
  if(mode!=='playing'||e.pointerType==='touch'||e.button!==0)return;
  mouseFire=true;cursorDrag=true;match.shoot();viewport.setPointerCapture?.(e.pointerId);pointer();
});
window.addEventListener('pointerup',e=>{if(e.pointerType!=='touch'&&e.button===0)mouseFire=cursorDrag=false;});
window.addEventListener('pointercancel',e=>{if(e.pointerType!=='touch')mouseFire=cursorDrag=false;});
coarse.addEventListener('change',e=>{touchMode=e.matches;setMode(mode);});
document.addEventListener('pointerdown',e=>{if(e.pointerType==='touch'&&!touchMode){touchMode=true;if(mode==='playing')setMode(mode);}},true);

function stick(e){
  const b=ui.stick.getBoundingClientRect(),r=Math.max(1,Math.min(b.width,b.height)*.36);
  const x=(e.clientX-b.left-b.width/2)/r,z=(b.top+b.height/2-e.clientY)/r,length=Math.max(1,Math.hypot(x,z));
  joy.x=x/length;joy.z=z/length;ui['stick-thumb'].style.transform=`translate(${joy.x*r}px,${-joy.z*r}px)`;
}
function drag(node,state,startDrag,moveDrag,endDrag){
  node.addEventListener('pointerdown',e=>{
    if(mode!=='playing'||state.id!==null)return;e.preventDefault();state.id=e.pointerId;node.setPointerCapture?.(e.pointerId);startDrag(e);
  });
  node.addEventListener('pointermove',e=>{if(state.id===e.pointerId)moveDrag(e);});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])node.addEventListener(name,e=>{
    if(state.id!==e.pointerId)return;state.id=null;endDrag();
  });
}
drag(ui.stick,joy,stick,stick,()=>{joy.x=joy.z=0;ui['stick-thumb'].style.transform='';});
drag(ui.look,look,e=>{look.x=e.clientX;look.y=e.clientY;},e=>{
  aim(e.clientX-look.x,e.clientY-look.y,.0046);look.x=e.clientX;look.y=e.clientY;
},()=>{});
for(const id of ['fire','sprint']){
  const node=ui[id];
  node.addEventListener('pointerdown',e=>{
    if(mode!=='playing'||hold[id]!==null)return;e.preventDefault();hold[id]=e.pointerId;node.setPointerCapture?.(e.pointerId);node.classList.add('is-active');if(id==='fire')match.shoot();
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture'])node.addEventListener(name,e=>{
    if(hold[id]===e.pointerId){hold[id]=null;node.classList.remove('is-active');}
  });
}
ui.reload.addEventListener('click',()=>match.startReload());ui.interact.addEventListener('click',()=>match.pickup());
for(const [id,fn] of Object.entries({start,pause,resume,restart:start,quit}))ui[id].addEventListener('click',fn);

function drawMap(){
  const canvas=ui.minimap,b=canvas.getBoundingClientRect(),s=Math.max(1,Math.round(Math.min(b.width,b.height)*(devicePixelRatio>1?2:1)));
  if(canvas.width!==s||canvas.height!==s)canvas.width=canvas.height=s;
  const scale=s/WORLD,m=n=>s/2+n*scale,c=ctx,z=match.zone,p=match.player;
  c.fillStyle='#1d2624';c.fillRect(0,0,s,s);
  c.strokeStyle='#ffffff14';c.lineWidth=Math.max(1,s/130);c.beginPath();
  for(let i=1;i<6;i++){const k=i*s/6;c.moveTo(k,0);c.lineTo(k,s);c.moveTo(0,k);c.lineTo(s,k);}c.stroke();
  c.fillStyle='#4a5148';c.fillRect(m(-1.7),0,3.4*scale,s);
  c.fillStyle='#b2ab885c';for(const b of match.solids)if(b.w*b.d>2)c.fillRect(m(b.x-b.w/2),m(b.z-b.d/2),b.w*scale,b.d*scale);
  c.fillStyle='#0b1a1b87';c.beginPath();c.rect(0,0,s,s);c.arc(m(z.x),m(z.z),z.r*scale,0,Math.PI*2);c.fill('evenodd');
  c.strokeStyle='#74d2c4';c.beginPath();c.arc(m(z.x),m(z.z),z.r*scale,0,Math.PI*2);c.stroke();
  if(z.next&&z.phase==='waiting'){
    c.strokeStyle='#a2dfd190';c.setLineDash([s*.022,s*.021]);c.beginPath();c.arc(m(z.next.x),m(z.next.z),z.next.r*scale,0,Math.PI*2);c.stroke();c.setLineDash([]);
  }
  for(const q of match.pickups){if(!q.active)continue;c.fillStyle=q.kind==='ammo'?'#f2b86b':q.kind==='shield'?'#77bec9':'#94d9a3';c.fillRect(m(q.x),m(q.z),s*.014,s*.014);}
  c.save();c.translate(m(p.x),m(p.z));c.rotate(p.yaw);c.beginPath();c.moveTo(0,-s*.047);c.lineTo(s*.03,s*.028);c.lineTo(0,s*.017);c.lineTo(-s*.03,s*.028);c.closePath();c.fillStyle='#ffe0a5';c.fill();c.restore();
}
const compass=['北 N','东北 NE','东 E','东南 SE','南 S','西南 SW','西 W','西北 NW'];
function hudUpdate(){
  const p=match.player,z=match.zone;const deg=((Math.round(p.yaw*180/Math.PI)%360)+360)%360;
  for(const [id,value] of Object.entries({health:Math.ceil(p.health),shield:Math.ceil(p.shield),ammo:String(p.ammo).padStart(2,'0'),reserve:p.reserve,alive:match.enemies.filter(e=>e.hp>0).length,compass:compass[Math.round(deg/45)%8],bearing:`${String(deg).padStart(3,'0')}°`,'zone-time':z.phase==='final'?'—':`00:${String(Math.ceil(z.time)).padStart(2,'0')}`,'zone-phase':phaseText[z.phase]}))text(id,value);
  hud.style.setProperty('--health',`${p.health}%`);hud.style.setProperty('--shield',`${p.shield/75*100}%`);
  const supply=match.nearest(),outside=distance(p,z)>z.r;
  const hint=match.reload>0?'正在更换能量匣…':outside?'警告：已离开安全区':supply?`${touchMode?'拾取键':'[E]'} ${labels[supply.kind]}`:p.ammo===0?(touchMode?'触碰换弹键':'[R] 更换能量匣'):'';
  text('prompt',hint);ui.prompt.hidden=!hint;text('objective',outside?'返回安全区':'清除无人机 · 在缩圈中生存');drawMap();
}
function presentEvents(){
  for(const e of match.events){
    if(e.type==='shot'){recoil=1;tone(155,48,.13,.085,'triangle');}
    if(e.type==='hit'){hit=.15;tone(530,290,.06,.04);}
    if(e.type==='damage'){flash=Math.max(flash,e.storm?.29:.54);if(!e.storm)tone(85,43,.13,.045,'triangle');}
    if(e.type==='kill')notify(`击落巡逻无人机 #${String(e.id).padStart(2,'0')} · 已击落 ${match.kills} 架`);
    if(e.type==='supply'){notify(`已拾取 ${labels[e.kind]}`);tone(374,694,.13,.035);}
    if(e.type==='reload')tone(125,260,.12,.035,'triangle');
    if(e.type==='loaded')tone(225,440,.10,.035,'triangle');
  }
  match.events.length=0;
}

function frame(now){
  requestAnimationFrame(frame);
  const dt=clamp((now-last)/1000,0,.05);last=now;
  if(mode==='playing'){
    const down=k=>keys.has(k)?1:0;
    aim((down('ArrowRight')-down('ArrowLeft'))*dt,(down('ArrowDown')-down('ArrowUp'))*dt,1.7);
    match.step(dt,{x:down('KeyD')-down('KeyA')+joy.x,z:down('KeyW')-down('KeyS')+joy.z,sprint:down('ShiftLeft')||down('ShiftRight')||hold.sprint!==null,fire:mouseFire||hold.fire!==null||keys.has('Space')});
    presentEvents();recoil=Math.max(0,recoil-dt*6.8);flash=Math.max(0,flash-dt*2.25);hit=Math.max(0,hit-dt);toast=Math.max(0,toast-dt);
    ui.damage.style.opacity=String(flash);ui.hitmarker.classList.toggle('is-active',hit>0);ui.feed.classList.toggle('is-active',toast>0);
    hudTimer-=dt;if(hudTimer<=0||match.result){hudTimer=.085;hudUpdate();}
    if(match.result)finish();
  }
  const camera=mode==='menu'?{x:-.9+Math.sin(now*.00028)*1.4,y:3.4,z:19.8,yaw:.075+Math.sin(now*.00018)*.14,pitch:-.038}:match.player;
  renderer.render(match,camera,mode,recoil);
}
setMode('menu');
try {
  renderer=new Renderer(viewport,match.models);
  requestAnimationFrame(frame);
  viewport.addEventListener('webglcontextlost',()=>{
    if(mode==='playing')pause();ui.start.disabled=true;
    if(mode==='menu')ui.start.textContent='图形已中断 · 请刷新重试';else{text('overlay-text','图形连接已中断，请刷新页面后重试。');ui.resume.disabled=ui.restart.disabled=true;}
  });
}catch(error){
  ui.start.disabled=true;ui.start.textContent='此设备无法启动 3D 游戏';
  const tip=document.createElement('p');tip.textContent='需要支持 WebGL 的现代浏览器。请尝试启用硬件加速，或用其他浏览器打开。';ui.start.after(tip);console.error(error);
}
