import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { serve } from '../tools/serve.mjs';

test('local preview serves ES modules with a browser-compatible MIME type',async t=>{
  const server=serve(0);
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  const page=await fetch(`${base}/`);
  assert.equal(page.status,200);assert.match(await page.text(),/src="\.\/game\.js" type="module"/);
  for(const name of ['game.js','world.js','renderer.js','styles.css']){
    const file=await fetch(`${base}/${name}`);
    assert.equal(file.status,200);assert.match(file.headers.get('content-type'),name.endsWith('.css')?/^text\/css/:/^text\/javascript/);
    await file.text();
  }
  const directory=await fetch(`${base}/not-a-release/`);assert.equal(directory.status,404);await directory.text();
});
