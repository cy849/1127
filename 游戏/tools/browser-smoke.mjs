import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { access, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { serve } from './serve.mjs';

const browser=process.env.BROWSER_BIN??(process.platform==='win32'?'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe':'/usr/bin/chromium');
await access(browser);
const template=await readFile(new URL('../dist/site/index.html',import.meta.url),'utf8');
const offline=await readFile(new URL('../dist/FRONTIER.html',import.meta.url),'utf8');
const runner=`
  const el=id=>document.getElementById(id);
  const list=[];
  function check(condition, label){if(!condition)throw Error(label);list.push(label);}
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const until=async fn=>{for(let i=0;i<180;i++){if(fn())return;await wait(23);}throw Error('timeout ('+document.body.dataset.state+' / '+value('zone-time')+' / '+value('prompt')+' / '+value('ammo')+' / '+value('reserve')+')');};
  const key=(code,down=true)=>window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code,bubbles:true,cancelable:true}));
  const fire=(target,type,coords)=>el(target).dispatchEvent(new PointerEvent(type,{pointerId:22,pointerType:'touch',bubbles:true,...coords}));
  const value=id=>el(id).textContent;
  const visible=id=>!el(id).hidden&&getComputedStyle(el(id)).display!=='none';
  const playing=()=>document.body.dataset.state==='playing';
  const paused=()=>document.body.dataset.state==='paused';
  const message=[];window.addEventListener('error',e=>message.push(e.message));
  try {
    check(visible('menu')&&!visible('hud'),'initial menu');
    check(!el('start').disabled,'WebGL initialized');
    const c=el('viewport'), gl=c.getContext('webgl');
    await until(()=>c.width>300);
    check(gl&&gl.getError()===gl.NO_ERROR,'3D frame without GL errors');
    c.requestPointerLock=undefined;
    for(const id of ['stick','look','fire','sprint'])el(id).setPointerCapture=()=>{};
    el('start').click();check(playing()&&visible('hud')&&value('alive')==='12','start a match');
    if (TOUCH) fire('viewport','pointerdown',{});
    check(visible('touch')===TOUCH,'desktop and touch layers');
    if(TOUCH){
      const look=el('look').getBoundingClientRect();
      const b=el('stick').getBoundingClientRect();
      check(document.elementFromPoint(look.right-25,look.top+48)?.id==='look','touch look receives input');
      fire('look','pointerdown',{clientX:200,clientY:300});fire('look','pointermove',{clientX:256,clientY:300});fire('look','pointerup',{});
      await until(()=>value('bearing')!=='000°');check(true,'touch look rotates view');
      fire('look','pointerdown',{clientX:256,clientY:300});fire('look','pointermove',{clientX:200,clientY:300});fire('look','pointerup',{});
      fire('stick','pointerdown',{clientX:b.x+b.width*.91,clientY:b.y+b.height*.05});
      await until(()=>visible('prompt')&&value('prompt').includes('能量弹匣'));
      fire('stick','pointerup',{});el('interact').click();await until(()=>value('reserve')==='126');check(true,'touch joystick and pickup');
      fire('fire','pointerdown',{});fire('fire','pointerup',{});await until(()=>value('ammo')==='17');check(true,'touch quick tap fires');
      el('reload').click();
    }else{
      key('ArrowRight');await until(()=>value('bearing')!=='000°');key('ArrowRight',false);check(true,'keyboard look');
      el('pause').click();el('restart').click();key('KeyW');
      await until(()=>visible('prompt')&&value('prompt').includes('能量弹匣'));key('KeyW',false);key('KeyE');key('KeyE',false);
      await until(()=>value('reserve')==='126');check(true,'keyboard move and pickup');
      key('Space');await until(()=>value('ammo')!=='18');key('Space',false);check(true,'keyboard fire');key('KeyR');key('KeyR',false);
    }
    await until(()=>value('ammo')==='18');check(true,'reload completes');
    el('pause').click();check(paused()&&visible('overlay'),'pause dialog');
    const clock=value('zone-time');await wait(1150);check(value('zone-time')===clock,'pause freezes match clock');
    el('resume').click();check(playing(),'resume');el('pause').click();el('restart').click();
    check(playing()&&value('reserve')==='90','restart resets loadout');el('pause').click();el('quit').click();
    check(visible('menu')&&!visible('overlay'),'return to menu');check(!message.length,'no uncaught browser errors');
    document.body.dataset.test='PASS';
  } catch(e){document.body.dataset.test='FAIL';list.push(e.message,...message);}
  document.getElementById('result').textContent=list.join(' | ');
`;
const content=(html,touch)=>html.replace('</head>','<script>window.requestAnimationFrame=fn=>setTimeout(()=>fn(performance.now()),16);</script></head>')
  .replace('</body>',`<pre id="result"></pre><script type="module">${runner.replaceAll('TOUCH',String(touch))}</script></body>`);
const server=serve(0,path=>content(template.replaceAll('"./','"../dist/site/'),path.includes('touch')));
await once(server,'listening');
const profile=await mkdtemp(join(tmpdir(),'frontier-headless-'));
try{
  const localFile=join(profile,'offline.html');await writeFile(localFile,content(offline,false));
  for(const variant of ['desktop','touch-portrait','touch-landscape','offline']){
    const dimensions=variant==='touch-portrait'?'412,870':variant==='touch-landscape'?'870,412':'1280,800';
    const url=variant==='offline'?pathToFileURL(localFile).href:`http://127.0.0.1:${server.address().port}/smoke/${variant}`;
    const args=['--headless=new','--disable-gpu-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check',`--user-data-dir=${join(profile,variant)}`,`--window-size=${dimensions}`,'--virtual-time-budget=17000','--dump-dom',url];
    const proc=spawn(browser,args,{stdio:['ignore','pipe','pipe'],windowsHide:true});
    const timer=setTimeout(()=>proc.kill(),45000);
    let stdout='',stderr='';proc.stdout.on('data',d=>stdout+=d);proc.stderr.on('data',d=>stderr+=d);
    let exit;try{[exit]=await once(proc,'close');}finally{clearTimeout(timer);}
    const report=stdout.match(/<pre id="result">([^<]*)<\/pre>/)?.[1]||stderr.slice(-600);
    assert.ok(exit===0&&stdout.includes('data-test="PASS"'),`${variant} (exit ${exit}): ${report}`);
    console.log(`${variant}: ${report}`);
  }
} finally{server.close();await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:250});}
