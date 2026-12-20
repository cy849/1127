'use strict';

const $ = id => document.getElementById(id);
const view = $('view'), ctx = view.getContext('2d', { alpha: false });
const radar = $('radar'), mapCtx = radar.getContext('2d');
const hud = $('hud'), overlay = $('overlay'), touch = $('touch');
const keys = new Set(), pointers = new Map();
const N = 32, TAU = Math.PI * 2, FOV = Math.PI / 3, MAG = 18, TIME = 210, QUOTA = 5;
const center = { x: 16, y: 16 }, evac = { x: 17.5, y: 16.5 };
const droneSpawns = [[8.5,5.5],[21.5,6.5],[24.5,12.5],[12.5,14.5],[20.5,17.5],[9.5,22.5],[24.5,23.5],[14.5,25.5],[27.5,17.5]];
const supplySpawns = [[7.5,5.5],[16.5,8.5],[25.5,9.5],[11.5,15.5],[20.5,16.5],[8.5,21.5],[22.5,23.5],[16.5,24.5],[26.5,17.5]];
const compassLabels = ['北','东北','东','东南','南','西南','西','西北'];
const coarse = matchMedia('(any-pointer: coarse)');
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
let seed = 98423;
function random() { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }
const grid = Array.from({ length: N }, (_, y) => Array.from({ length: N }, (_, x) => x === 0 || y === 0 || x === N - 1 || y === N - 1 ? 3 : 0));
function structure(x, y, w, h, door) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
    if (i === x || j === y || i === x + w - 1 || j === y + h - 1) grid[j][i] = 1;
  }
  grid[door[1]][door[0]] = 0;
}
structure(11, 5, 5, 4, [13,8]); structure(22, 8, 5, 4, [22,10]);
structure(5, 14, 5, 5, [9,16]); structure(19, 20, 6, 3, [21,20]); structure(12, 24, 4, 5, [15,26]);
const protectedPoints = [[4.5,5.5], [evac.x,evac.y], ...droneSpawns, ...supplySpawns];
for (let i = 0; i < 145; i++) {
  const x = 2 + Math.floor(random() * 28), y = 2 + Math.floor(random() * 28);
  if (!grid[y][x] && protectedPoints.every(p => Math.hypot(x + .5 - p[0], y + .5 - p[1]) > 1.65) && (x + 2 * y) % 4 !== 0 && ![grid[y-1][x],grid[y+1][x],grid[y][x-1],grid[y][x+1]].includes(1)) grid[y][x] = i % 4 ? 2 : 3;
}
function cell(x, y) { return grid[Math.floor(y)]?.[Math.floor(x)] ?? 3; }
function blocked(x, y, r = .22) { return !!(cell(x-r,y-r) || cell(x-r,y+r) || cell(x+r,y-r) || cell(x+r,y+r)); }
function move(body, dx, dy, radius) {
  if (!blocked(body.x + dx, body.y, radius)) body.x += dx;
  if (!blocked(body.x, body.y + dy, radius)) body.y += dy;
}
function cast(x, y, dx, dy) {
  let ix = Math.floor(x), iy = Math.floor(y), side = 0, dist = 0;
  const sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
  const ax = Math.abs(1 / dx), ay = Math.abs(1 / dy);
  let tx = (sx < 0 ? x - ix : ix + 1 - x) * ax, ty = (sy < 0 ? y - iy : iy + 1 - y) * ay;
  if (!dx) tx = Infinity;
  if (!dy) ty = Infinity;
  while (true) {
    if (tx < ty) { ix += sx; dist = tx; tx += ax; side = 0; }
    else { iy += sy; dist = ty; ty += ay; side = 1; }
    const kind = grid[iy]?.[ix] ?? 3;
    if (kind) {
      const p = side ? x + dx * dist : y + dy * dist;
      return { dist, side, kind, u: p - Math.floor(p), ix, iy };
    }
  }
}
function lineClear(a, b) {
  const d = distance(a, b);
  return d < .04 || cast(a.x,a.y,(b.x-a.x)/d,(b.y-a.y)/d).dist > d - .09;
}

const player = {};
let drones = [], supplies = [], state = 'intro', elapsed = 0, kills = 0, extraction = 0;
let radius = 23, toast = 0, damageFlash = 0, hitFlash = 0, muzzle = 0, bob = 0, pace = 0, last = 0;
let firing = false, joystick = {x: 0,y: 0}, touchSprint = false, suppressUnlock = 0;
let audio, W = 640, H = 360, depth = new Float32Array(W);
let locked = false, drag = null, dirty = true;
function reset() {
  Object.assign(player, {x: 4.5,y: 5.5,a: .06,pitch: 0,hp: 100,ammo: MAG,reserve: 108,meds: 2,reload: 0,shot: 0});
  drones = droneSpawns.map(([x,y],i) => ({x,y,hp: 3,cool: .7 + i * .12,flash: 0,index: i,seen: false}));
  supplies = supplySpawns.map(([x,y],i) => ({x,y,used: false,med: i % 2 === 0}));
  elapsed = kills = extraction = damageFlash = hitFlash = muzzle = bob = pace = toast = 0;
  radius = 23;
}
function resetInput() {
  keys.clear(); pointers.clear(); firing = touchSprint = false;
  drag = null;
  joystick = {x: 0,y: 0}; $('stick').style.transform = '';
}
function setState(next, reason = '') {
  state = next; dirty = true;
  resetInput();
  overlay.hidden = next === 'playing';
  hud.hidden = next === 'intro';
  touch.hidden = next !== 'playing';
  if (next !== 'playing' && document.pointerLockElement === view) document.exitPointerLock();
  if (next === 'pause') {
    $('kicker').textContent = 'FIELD LINK / STANDBY'; $('title').textContent = '行动暂停';
    $('briefing').textContent = '任务计时已停止。恢复后，从当前位置继续撤离行动。'; $('start').textContent = '继续行动';
  } else if (next === 'won' || next === 'lost') {
    $('kicker').textContent = next === 'won' ? 'SIGNAL RECOVERED / 任务完成' : 'SIGNAL LOST / 联络中断';
    $('title').textContent = next === 'won' ? '成功撤离' : '撤离失败';
    $('briefing').textContent = `${reason}　击落 ${kills} 台巡逻机 · 行动 ${Math.floor(elapsed)} 秒`;
    $('start').textContent = '再来一局';
  }
  renderHud();
  if (next !== 'playing') $('start').focus({ preventScroll: true });
}
function note(text) { $('message').textContent = text; toast = 3.2; }
function tone(freq, end, ms, vol, kind = 'triangle') {
  if (!audio || audio.state !== 'running') return;
  const t = audio.currentTime, osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = kind; osc.frequency.setValueAtTime(freq,t); osc.frequency.exponentialRampToValueAtTime(end,t+ms);
  gain.gain.setValueAtTime(vol,t); gain.gain.exponentialRampToValueAtTime(.001,t+ms);
  osc.connect(gain); gain.connect(audio.destination); osc.start(t); osc.stop(t+ms);
}
function attemptLock() {
  if (coarse.matches || !view.requestPointerLock || document.pointerLockElement === view) return;
  try { view.requestPointerLock()?.catch?.(() => {}); } catch { /* Arrow keys and drag still work. */ }
}
function begin() {
  if (state === 'playing') return;
  const resume = state === 'pause';
  if (!resume) reset();
  try { const Audio = window.AudioContext || window.webkitAudioContext; if (Audio) { audio ??= new Audio(); audio.resume().catch(() => {}); } } catch { /* Play silently. */ }
  setState('playing');
  if (!resume) note('寻找巡逻机。小地图上的橙点是附近目标。');
  view.focus({ preventScroll: true });
  attemptLock();
}
function reload() {
  if (state !== 'playing' || player.reload || player.ammo === MAG || !player.reserve) return;
  player.reload = 1.12; tone(300,160,.12,.045);
}
function heal() {
  if (state !== 'playing' || !player.meds || player.hp > 94) return;
  player.hp = Math.min(100, player.hp + 37); player.meds--; note('已使用医疗包'); tone(380,780,.23,.055);
}
function shoot() {
  if (player.shot || player.reload) return;
  if (!player.ammo) { reload(); player.shot = .18; if (!player.reserve) note('弹药耗尽，寻找补给箱'); return; }
  player.ammo--; player.shot = .16; muzzle = .085; tone(102,34,.13,.115,'sawtooth');
  const dx = Math.cos(player.a), dy = Math.sin(player.a);
  const max = cast(player.x,player.y,dx,dy).dist;
  let best = null, near = Math.min(max, 18);
  for (const bot of drones) {
    if (!bot.hp) continue;
    const x = bot.x - player.x, y = bot.y - player.y, d = x * dx + y * dy;
    const z = .5 + d * player.pitch;
    if (d > 0 && d < near && Math.abs(y * dx - x * dy) < .35 && z > .18 && z < .83 && lineClear(player,bot)) { best = bot; near = d; }
  }
  if (best) {
    best.hp--; best.seen = true; best.flash = .16; hitFlash = .14;
    if (!best.hp) { kills++; tone(780,1150,.15,.06); note(kills === QUOTA ? '撤离信标已激活！前往绿色标记。' : `巡逻机已击落 · ${kills}/${QUOTA}`); }
  }
}
function zoneAt(t) {
  if (t <= 25) return 23;
  if (t <= 90) return 23 - (t - 25) / 65 * 10;
  if (t <= 150) return 13 - (t - 90) / 60 * 6;
  return 7 - Math.min(50, t - 150) / 50 * 3.4;
}
function update(dt) {
  elapsed += dt;
  if (elapsed >= TIME) { setState('lost','撤离窗口已关闭。'); return; }
  radius = zoneAt(elapsed);
  if (toast > 0) toast -= dt;
  muzzle = Math.max(0,muzzle-dt); hitFlash = Math.max(0,hitFlash-dt); damageFlash = Math.max(0,damageFlash-dt * 2);
  player.shot = Math.max(0,player.shot-dt);
  if (player.reload > 0) {
    player.reload -= dt;
    if (player.reload <= 0) { const add = Math.min(MAG-player.ammo,player.reserve); player.ammo += add; player.reserve -= add; player.reload = 0; tone(160,280,.09,.04); }
  }
  player.a += ((+keys.has('ArrowRight')) - (+keys.has('ArrowLeft'))) * 2.15 * dt;
  player.pitch = clamp(player.pitch + ((+keys.has('ArrowUp')) - (+keys.has('ArrowDown'))) * .68 * dt,-.55,.55);
  let f = (+keys.has('KeyW')) - (+keys.has('KeyS')) - joystick.y;
  let s = (+keys.has('KeyD')) - (+keys.has('KeyA')) + joystick.x;
  const m = Math.hypot(f,s); if (m > 1) { f /= m; s /= m; }
  const sprint = keys.has('ShiftLeft') || keys.has('ShiftRight') || touchSprint;
  const speed = sprint ? 4.9 : 3.25;
  const oldX = player.x, oldY = player.y;
  move(player, (f * Math.cos(player.a) - s * Math.sin(player.a)) * speed * dt, (f * Math.sin(player.a) + s * Math.cos(player.a)) * speed * dt, .22);
  const moving = Math.hypot(player.x-oldX,player.y-oldY) > .0001;
  pace += ((moving ? 1 : 0) - pace) * Math.min(1,dt*11); bob += dt * (sprint ? 14 : 9);
  if (firing || keys.has('Space')) shoot();
  for (const box of supplies) if (!box.used && distance(player,box) < .61) {
    box.used = true; player.reserve += 24; if (box.med) player.meds++;
    note(box.med ? '拾取：弹药 +24 / 医疗包 +1' : '拾取：弹药 +24'); tone(420,820,.17,.05);
  }
  for (const bot of drones) {
    if (!bot.hp) continue;
    bot.flash = Math.max(0,bot.flash-dt);
    const d = distance(player,bot);
    if (d > 11 || !lineClear(bot, player)) { bot.cool = Math.max(.25,bot.cool-dt); continue; }
    bot.seen = true;
    if (d > 3.1) { const speed = (d > 6 ? .98 : .53) * dt; move(bot,(player.x-bot.x)*speed/d,(player.y-bot.y)*speed/d,.29); }
    else if (d > .9) {
      const v = Math.sin(elapsed*1.65+bot.index) * .5 * dt;
      move(bot, -(player.y-bot.y)*v/d, (player.x-bot.x)*v/d, .29);
    }
    if (d < 7 && (bot.cool -= dt) <= 0) {
      bot.cool = 1.55 + (bot.index % 3) * .2; bot.flash = .14;
      player.hp -= d < 3.2 ? 8 : 4; damageFlash = .94; tone(177,77,.18,.045,'square');
    }
  }
  if (distance(player,center) > radius) { player.hp -= (elapsed < 100 ? 3.1 : 7.3) * dt; damageFlash = Math.max(damageFlash,.38); }
  if (player.hp <= 0) { player.hp = 0; setState('lost','你未能抵达撤离信标。'); return; }
  if (kills >= QUOTA && distance(player,evac) < 1.05) {
    extraction += dt;
    if (extraction >= 2.5) { setState('won','信标握手完成，行动小队已撤出。'); tone(480,1050,.42,.09); }
  } else extraction = 0;
}

function sprite(w,h,draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return c;
}
const botImage = sprite(96,72,g => {
  g.fillStyle = '#171d20'; g.fillRect(4,23,88,7); g.fillRect(13,17,14,19); g.fillRect(69,17,14,19);
  g.fillStyle = '#66716c'; g.fillRect(2,20,30,4); g.fillRect(64,20,30,4);
  g.fillStyle = '#343e3b'; g.beginPath(); g.moveTo(20,29); g.lineTo(33,22); g.lineTo(63,22); g.lineTo(76,29); g.lineTo(72,49); g.lineTo(48,57); g.lineTo(24,49); g.closePath(); g.fill();
  g.strokeStyle = '#929d8c'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#111a17'; g.fillRect(29,34,38,12); g.fillStyle = '#ffae58'; g.fillRect(33,37,30,5); g.fillStyle = '#fff3ba'; g.fillRect(45,34,6,11);
  g.fillStyle = '#7a8474'; g.fillRect(33,51,7,10); g.fillRect(56,51,7,10);
});
const boxImage = sprite(84,62,g => {
  g.fillStyle = '#222d26'; g.fillRect(4,20,76,41); g.fillStyle = '#647949'; g.fillRect(7,22,70,34);
  g.fillStyle = '#adc284'; g.fillRect(6,16,72,8); g.fillStyle = '#303d2d'; g.fillRect(15,23,6,33); g.fillRect(63,23,6,33);
  g.fillStyle = '#d7e3b7'; g.fillRect(36,33,12,4); g.fillRect(40,29,4,12);
});
const beaconImage = sprite(74,114,g => {
  const glow = g.createLinearGradient(0,0,0,105); glow.addColorStop(0,'#86ffc100'); glow.addColorStop(1,'#86ffc16b');
  g.fillStyle = glow; g.fillRect(23,0,28,105); g.strokeStyle = '#adffcf'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(37,34); g.lineTo(49,46); g.lineTo(37,58); g.lineTo(25,46); g.closePath(); g.stroke();
  g.fillStyle = '#213c33'; g.fillRect(12,101,50,12); g.fillStyle = '#9bffc5'; g.fillRect(16,100,42,4);
});
const wallColors = [[0,0,0],[138,124,97],[74,94,58],[112,116,104]];
function draw() {
  const focal = W / (2 * Math.tan(FOV / 2));
  const horizon = H / 2 + player.pitch * focal + Math.sin(bob*2) * pace * H * .007;
  const sky = ctx.createLinearGradient(0,0,0,Math.max(1,horizon));
  sky.addColorStop(0,'#405654'); sky.addColorStop(.71,'#a5a988'); sky.addColorStop(1,'#d0bb92');
  ctx.fillStyle = sky; ctx.fillRect(0,0,W,H);
  if (horizon > 0) {
    const sun = ((.78 - player.a + Math.PI) % TAU + TAU) % TAU - Math.PI;
    if (Math.abs(sun) < 1) {
      const x = W/2 + Math.tan(sun)*focal, y = horizon-H*.26, r = H*.058;
      const light = ctx.createRadialGradient(x,y,0,x,y,r*3.1); light.addColorStop(0,'#ffe8ae'); light.addColorStop(.34,'#ebcc8ba8'); light.addColorStop(1,'#ebcc8b00');
      ctx.fillStyle = light; ctx.fillRect(x-4*r,y-4*r,8*r,8*r);
    }
    for (let layer = 0; layer < 2; layer++) {
      ctx.fillStyle = layer ? '#6d7765' : '#87917b'; ctx.beginPath(); ctx.moveTo(0,horizon);
      for (let x = 0; x <= W+8; x += 8) { const a = player.a + (x-W/2)/focal; ctx.lineTo(x,horizon-H*(.044 + .026*Math.sin(a*(11+layer*6)+layer) + .022*Math.cos(a*23+layer))); }
      ctx.lineTo(W,horizon); ctx.fill();
    }
  }
  if (horizon < H) {
    const ground = ctx.createLinearGradient(0,horizon,0,H); ground.addColorStop(0,'#b3a582'); ground.addColorStop(.19,'#777956'); ground.addColorStop(.62,'#444d35'); ground.addColorStop(1,'#353f2c');
    ctx.fillStyle = ground; ctx.fillRect(0,Math.max(0,horizon),W,H-Math.max(0,horizon));
  }
  const dx = Math.cos(player.a), dy = Math.sin(player.a);
  for (let row = Math.max(0,Math.ceil(horizon + 2)); row < H; row += 2) {
    const d = focal*.5/(row-horizon); if (d > 29) continue;
    const size = d > 9 ? 7 : d > 4 ? 5 : 3;
    for (let x = 0; x < W; x += size) {
      const k = (x-W/2)/focal, wx = player.x+d*(dx-dy*k), wy = player.y+d*(dy+dx*k);
      const ix = Math.floor(wx*7), iy = Math.floor(wy*7), hash = ((Math.imul(ix,374761393) ^ Math.imul(iy,668265263)) >>> 23) & 31;
      if (hash < 7) { ctx.fillStyle = hash < 2 ? '#c8b78324' : '#151f1919'; ctx.fillRect(x,row,size,2); }
      if (Math.abs(Math.hypot(wx-center.x,wy-center.y)-radius)<.12) { ctx.fillStyle = '#92c5e87d'; ctx.fillRect(x,row,size,2); }
    }
  }
  for (let x = 0; x < W; x += 2) {
    const k = (x + 1 - W / 2) / focal;
    const wall = cast(player.x,player.y,dx-dy*k,dy+dx*k), d = Math.max(.035,wall.dist);
    depth[x] = d; depth[x+1] = d;
    const height = wall.kind === 1 ? 1.2 : wall.kind === 2 ? .93 : 1.02;
    const top = horizon - (height-.5)*focal/d, h = height*focal/d;
    const base = wallColors[wall.kind], fog = clamp((d-2)/23,0,1)*.84;
    const slats = wall.kind === 1 ? Math.floor(wall.u*15)%3 : Math.floor(wall.u*12)%3;
    const shade = (wall.side ? .74 : .94) + slats*.028 + ((wall.ix*17+wall.iy*11)%7)*.018;
    ctx.fillStyle = `rgb(${Math.round(base[0]*shade*(1-fog)+165*fog)},${Math.round(base[1]*shade*(1-fog)+162*fog)},${Math.round(base[2]*shade*(1-fog)+133*fog)})`;
    ctx.fillRect(x,Math.floor(top),2,Math.ceil(h)+1);
    if (h > 14) {
      ctx.fillStyle = wall.kind === 1 ? '#302e2638' : '#26302132';
      ctx.fillRect(x,top+h*.88,2,Math.max(1,h*.12));
      if (wall.kind === 1) ctx.fillRect(x,top+h*.17,2,Math.max(1,h*.035));
      else if (slats === 0) ctx.fillRect(x,top+h*.21,2,h*.33);
      ctx.fillStyle = '#fff2bb23'; ctx.fillRect(x,top,2,Math.max(1,h*.015));
    }
  }
  const objects = [];
  for (const bot of drones) if (bot.hp) objects.push({ ...bot, image: botImage, width: .98, height: .73, z: .14+Math.sin(elapsed*5+bot.index)*.035 });
  for (const box of supplies) if (!box.used) objects.push({ ...box,image: boxImage,width: .52,height: .38,z: 0 });
  if (kills >= QUOTA) objects.push({ ...evac,image: beaconImage,width: .93,height: 1.46,z: 0 });
  for (const obj of objects) {
    const x = obj.x-player.x, y = obj.y-player.y; obj.d = x*dx+y*dy; obj.side = y*dx-x*dy;
  }
  objects.sort((a,b)=>b.d-a.d);
  for (const obj of objects) {
    if (obj.d < .15 || obj.d > 29) continue;
    const size = focal/obj.d, w = size*obj.width, h = size*obj.height;
    const left = W/2+obj.side*size-w/2, top = horizon+(.5-obj.z-obj.height)*size;
    for (let x = Math.max(0,Math.ceil(left)); x < Math.min(W,left+w); x++) {
      if (depth[x] < obj.d) continue;
      const sample = Math.floor((x-left)/w*obj.image.width);
      ctx.drawImage(obj.image,sample,0,1,obj.image.height,x,top,1,h);
      if (obj.flash && Math.abs(x-left-w/2) < w*.12) { ctx.fillStyle = '#ffce7790'; ctx.fillRect(x,top+h*.51,1,h*.082); }
    }
  }
  if (state !== 'intro') drawHands();
  const vignette = ctx.createRadialGradient(W/2,H*.49,H*.23,W/2,H*.49,Math.hypot(W,H)*.55);
  vignette.addColorStop(0,'#18201900'); vignette.addColorStop(1,'#11181791'); ctx.fillStyle = vignette; ctx.fillRect(0,0,W,H);
}
function drawHands() {
  const scale = clamp(H/380,.65,1.35), recoil = muzzle * 70;
  ctx.save(); ctx.translate(W*.57+Math.sin(bob)*pace*5,H+Math.abs(Math.cos(bob))*pace*5 + recoil + (player.reload ? 32 : 0)); ctx.scale(scale,scale);
  function polygon(fill, points) { ctx.fillStyle = fill; ctx.beginPath(); points.forEach(([x,y],i)=>i ? ctx.lineTo(x,y) : ctx.moveTo(x,y)); ctx.closePath(); ctx.fill(); }
  polygon('#2a3529',[[18,3],[34,-41],[78,-50],[115,1]]);
  polygon('#67705a',[[5,-21],[19,-59],[44,-67],[65,-41],[47,-14]]);
  polygon('#283233',[[-42,-92],[-30,-105],[-12,-106],[53,-56],[71,0],[15,0],[-33,-55]]);
  polygon('#67706a',[[-42,-92],[-30,-104],[-12,-104],[53,-54],[38,-42],[-21,-75]]);
  polygon('#3f4b47',[[-33,-82],[-21,-77],[38,-42],[51,-9],[33,-15],[-29,-57]]);
  polygon('#1d2727',[[-39,-99],[-38,-112],[-27,-112],[-26,-104],[-14,-103],[-13,-96]]);
  polygon('#182222',[[6,-83],[11,-93],[22,-86],[22,-75]]);
  ctx.fillStyle = '#c9bd84'; ctx.fillRect(-34,-110,3,3);
  polygon('#414d3e',[[-11,1],[-28,-11],[-23,-24],[-8,-33],[17,-27],[27,1]]);
  if (muzzle > 0) { polygon('#efba64db',[[-30,-101],[-55,-109],[-47,-115],[-67,-131],[-47,-126],[-49,-143],[-37,-124],[-21,-125],[-24,-112]]); polygon('#fff4be',[[-34,-106],[-48,-118],[-37,-115],[-37,-128],[-27,-115]]); }
  ctx.restore();
}

function renderMap() {
  const w = radar.width, h = radar.height, s = Math.min(w,h)/N, ox = (w-N*s)/2, oy = (h-N*s)/2;
  const x = n => ox + n*s, y = n => oy + n*s;
  mapCtx.clearRect(0,0,w,h); mapCtx.fillStyle = '#182621'; mapCtx.fillRect(0,0,w,h);
  for (let j=0;j<N;j++) for(let i=0;i<N;i++) if (grid[j][i]) {
    mapCtx.fillStyle = grid[j][i] === 1 ? '#aaa184' : grid[j][i] === 2 ? '#46573e' : '#657069';
    mapCtx.fillRect(x(i),y(j),s*.9,s*.9);
  }
  mapCtx.strokeStyle = '#97d3f0'; mapCtx.lineWidth = Math.max(1,w/92); mapCtx.beginPath(); mapCtx.arc(x(center.x),y(center.y),radius*s,0,TAU); mapCtx.stroke();
  const dot = (o,r,c) => { mapCtx.fillStyle=c; mapCtx.beginPath(); mapCtx.arc(x(o.x),y(o.y),r,0,TAU); mapCtx.fill(); };
  for (const box of supplies) if (!box.used && distance(box,player)<10) dot(box,s*.37,'#d4c593');
  for (const bot of drones) if (bot.hp && (bot.seen || distance(bot,player) < 10)) dot(bot,s*.51,'#f3a05f');
  if (kills >= QUOTA) { dot(evac,s*1.02,'#6bf6ae64'); dot(evac,s*.62,'#a6ffd1'); }
  mapCtx.save(); mapCtx.translate(x(player.x),y(player.y)); mapCtx.rotate(player.a);
  mapCtx.fillStyle = '#faffdf'; mapCtx.beginPath(); mapCtx.moveTo(s*1.24,0); mapCtx.lineTo(-s*.71,s*.65); mapCtx.lineTo(-s*.43,0); mapCtx.lineTo(-s*.71,-s*.65); mapCtx.closePath(); mapCtx.fill(); mapCtx.restore();
}
function setLabel(id, value) { const el = $(id), text = String(value); if (el.textContent !== text) el.textContent = text; }
function renderHud() {
  const remain = Math.max(0, Math.ceil(TIME-elapsed)), outside = distance(player,center)>radius;
  setLabel('hp',Math.ceil(player.hp)); setLabel('ammo',player.reload > 0 ? '··' : String(player.ammo).padStart(2,'0'));
  setLabel('reserve',player.reserve); setLabel('meds',player.meds);
  setLabel('timer',`${Math.floor(remain/60)}:${String(remain%60).padStart(2,'0')}`);
  setLabel('phase',outside ? '⚠ 安全区外' : elapsed < 25 ? '安全区稳定' : elapsed < 200 ? '安全区收缩' : '最终安全区');
  setLabel('objective',extraction ? `撤离中 · ${Math.ceil(2.5-extraction)} 秒` : kills >= QUOTA ? `前往撤离点 · ${Math.ceil(distance(player,evac))} 米` : `击落巡逻机 · ${kills} / ${QUOTA}`);
  const degrees = ((Math.round(player.a*180/Math.PI+90)%360)+360)%360;
  setLabel('compass',`${compassLabels[Math.round(degrees/45)%8]} · ${String(degrees).padStart(3,'0')}°`);
  $('message').hidden = toast <= 0;
  $('hit').classList.toggle('active',hitFlash>0); $('damage').classList.toggle('active',damageFlash>.14);
  $('status').hidden = coarse.matches || document.pointerLockElement === view;
  setLabel('status','鼠标未锁定 · 按住右键拖动视角，或用方向键');
}
function resize() {
  const box = view.getBoundingClientRect();
  const ratio = Math.max(.1,box.width/Math.max(1,box.height));
  W = Math.max(200,Math.min(720,Math.round(box.width*.65))); H = Math.max(150,Math.min(900,Math.round(W/ratio)));
  view.width = W; view.height = H; depth = new Float32Array(W);
  radar.width = radar.height = 156;
  dirty = true;
}
function frame(t) {
  const dt = last ? Math.min(.045,(t-last)/1000) : 0; last = t;
  if (state === 'playing') update(dt);
  if (state === 'playing' || dirty) {
    draw();
    if (state !== 'intro') { renderMap(); renderHud(); }
    dirty = false;
  }
  requestAnimationFrame(frame);
}
function look(dx,dy) { player.a += dx; player.pitch = clamp(player.pitch-dy,-.55,.55); }
function safeCapture(el,e) { try { el.setPointerCapture(e.pointerId); } catch { /* Synthetic or inactive pointer. */ } }
function touchControl(id, mode) {
  const el = $(id);
  el.addEventListener('pointerdown', e => {
    if (state !== 'playing' || [...pointers.values()].some(p => p.mode === mode)) return;
    e.preventDefault(); safeCapture(el,e);
    pointers.set(e.pointerId,{mode,x:e.clientX,y:e.clientY});
    if(mode === 'move') moveStick(e);
    if(mode === 'fire') { firing = true; shoot(); }
    if(mode === 'sprint') touchSprint = true;
  });
  el.addEventListener('pointermove', e=>{
    const p = pointers.get(e.pointerId); if (p?.mode !== mode || state !== 'playing') return;
    if (mode === 'move') moveStick(e);
    if (mode === 'look') { look((e.clientX-p.x)*.006,(e.clientY-p.y)*.0029); p.x=e.clientX; p.y=e.clientY; }
  });
  for (const event of ['pointerup','pointercancel','lostpointercapture']) el.addEventListener(event,e=>{
    const p = pointers.get(e.pointerId); if (p?.mode !== mode) return;
    pointers.delete(e.pointerId);
    if (mode === 'move') { joystick = {x:0,y:0}; $('stick').style.transform = ''; }
    if (mode === 'fire') firing = false;
    if (mode === 'sprint') touchSprint = false;
  });
}
function moveStick(e) {
  const b = $('movePad').getBoundingClientRect(), r = Math.max(1, b.width*.35);
  const x = (e.clientX-b.left-b.width/2)/r, y = (e.clientY-b.top-b.height/2)/r;
  const scale = Math.max(1,Math.hypot(x,y)); joystick = {x:x/scale,y:y/scale};
  $('stick').style.transform = `translate(${joystick.x*r}px,${joystick.y*r}px)`;
}
$('start').addEventListener('click',begin);
$('pause').addEventListener('click',()=> { if (state === 'playing') setState('pause'); });
$('reload').addEventListener('click',reload); $('med').addEventListener('click',heal);
touchControl('movePad','move'); touchControl('lookPad','look'); touchControl('fire','fire'); touchControl('sprint','sprint');
window.addEventListener('keydown', e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (state === 'pause' && e.code === 'KeyP' && !e.repeat) { begin(); return; }
  if (state !== 'playing') return;
  if (['Tab'].includes(e.code)) return;
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (!e.repeat) {
    if (e.code === 'Space') shoot();
    if (e.code === 'KeyR') reload();
    if (e.code === 'KeyF') heal();
    if (e.code === 'Escape' || e.code === 'KeyP') { suppressUnlock = performance.now() + 300; setState('pause'); }
  }
});
window.addEventListener('keyup', e=>keys.delete(e.code));
window.addEventListener('blur',()=> { if (state === 'playing') setState('pause'); });
document.addEventListener('visibilitychange',()=> { if (document.hidden && state === 'playing') setState('pause'); });
document.addEventListener('pointerlockchange',()=>{
  const now = document.pointerLockElement === view;
  if (locked && !now && state === 'playing' && performance.now() > suppressUnlock) setState('pause');
  locked = now;
});
view.addEventListener('contextmenu',e=>e.preventDefault());
view.addEventListener('pointerdown', e=>{
  if (state !== 'playing' || e.pointerType === 'touch') return;
  if (e.button === 0) { firing = true; shoot(); }
  if (e.button === 0 || e.button === 2) { drag = {x:e.clientX,y:e.clientY}; safeCapture(view,e); }
});
document.addEventListener('pointermove', e=>{
  if (state !== 'playing') return;
  if (document.pointerLockElement === view) look(e.movementX*.003,e.movementY*.0019);
  else if (drag && e.pointerType !== 'touch') { look((e.clientX-drag.x)*.004,(e.clientY-drag.y)*.0024); drag = {x:e.clientX,y:e.clientY}; }
});
for (const event of ['pointerup','pointercancel']) document.addEventListener(event,e=> { if (e.pointerType !== 'touch') { firing = false; drag = null; } });
window.addEventListener('resize',resize);
reset(); resize(); renderHud(); requestAnimationFrame(frame);
