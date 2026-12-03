import http from 'node:http';
import {readFile,stat,readdir} from 'node:fs/promises';
import {dirname,resolve,sep,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const publicRoot=resolve(root,'../../public');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.mjs':'application/javascript; charset=utf-8','.json':'application/json','.gif':'image/gif','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.mp4':'video/mp4','.webm':'video/webm'};
async function media() {
 const found={};
 for(const game of ['kowan-drift','null-hand']){
  const folder=resolve(root,'incoming',game);
  let files;try{files=await readdir(folder);}catch{continue;}
  const candidates=files.filter(f=>f.endsWith('.gif')).sort((a,b)=>Number(/portrait|card/.test(b))-Number(/portrait|card/.test(a)));
  if(candidates[0])found[game]='incoming/'+game+'/'+candidates[0];
 }
 return found;
}
const server=http.createServer(async(req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(pathname==='/api/media'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(await media()));return;}
  const original=pathname.startsWith('/original/');
  const base=original?publicRoot:root;
  const relative=original?pathname.slice('/original/'.length):pathname.slice(1)||'index.html';
  const file=resolve(base,relative);
  if(!file.startsWith(base+sep)){res.writeHead(403);res.end();return;}
  const info=await stat(file);
  if(!info.isFile()){res.writeHead(404);res.end();return;}
  const data=await readFile(file);
  res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store','Content-Length':data.length,'X-Content-Type-Options':'nosniff'});res.end(data);
 }catch{res.writeHead(404);res.end('Not found');}
});
server.listen(59994,'127.0.0.1',()=>console.log('Dashboard mockups: http://127.0.0.1:59994/'));
