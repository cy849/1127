import { mkdir, readFile, copyFile, writeFile } from 'node:fs/promises';

const src=name=>new URL(`../${name}`,import.meta.url);
const out=name=>src(`dist/${name}`);
const read=name=>readFile(src(name),'utf8');
const [html,css,...modules]=await Promise.all(['index.html','styles.css','world.js','renderer.js','game.js'].map(read));
await mkdir(out('site'),{recursive:true});
const js=modules.map(m=>m.replace(/^import .*?;\r?\n/gm,'').replace(/^export /gm,'')).join('\n');
const offline=html.replace('  <link rel="stylesheet" href="./styles.css">',()=>`  <style>\n${css}\n  </style>`)
  .replace('  <script src="./game.js" type="module"></script>',()=>`  <script type="module">\n${js}\n  </script>`);
if(offline===html||offline.includes('src="./game.js"')||offline.includes('href="./styles.css"'))throw new Error('Offline build template mismatch');
await writeFile(out('FRONTIER.html'),offline);
await Promise.all(['index.html','styles.css','world.js','renderer.js','game.js'].map(name=>copyFile(src(name),out(`site/${name}`))));
await writeFile(out('site/.nojekyll'),'');
console.log('Built dist/FRONTIER.html and dist/site');
