import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, sep } from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8'};
export function serve(port=8080,fixture){
  const server=createServer(async (req,res)=>{
    try{
      const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
      if(fixture&&path.startsWith('/smoke/')){
        const page=await fixture(path);res.writeHead(200,{'Content-Type':types.html,'Cache-Control':'no-store'});res.end(page);return;
      }
      const name=path.endsWith('/')?`${path.slice(1)}index.html`:path.slice(1),file=resolve(root,name),extension=name.split('.').at(-1);
      if(!file.startsWith(resolve(root)+sep)||name.split(/[\\/]/).some(part=>part.startsWith('.'))||!types[extension])throw new Error();
      const data=await readFile(file);res.writeHead(200,{'Content-Type':types[extension],'Cache-Control':'no-store'});res.end(data);
    }catch{res.writeHead(404);res.end('Not found');}
  });
  return server.listen(port,'127.0.0.1');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const server=serve(Number(process.argv[2]??8080));server.on('listening',()=>console.log(`http://127.0.0.1:${server.address().port}`));
}
