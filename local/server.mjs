import {createServer} from 'node:http';
import {registerHooks,createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';

if(!process.env.OPENROUTER_API_KEY) throw Error('Set OPENROUTER_API_KEY in .env.local and restart Xinyu.');
// Load the same TypeScript handlers as Next.js with Node's native TS support.
registerHooks({resolve(name,context,next){
 if(context.parentURL?.endsWith('.ts') && name.startsWith('.') && !extname(name)) name+='.ts';
 return next(name,context);
}});
globalThis.require=createRequire(import.meta.url); // optional Anki dependency
const routes=new Map();
for(const endpoint of ['chat','define-chunk','tts','anki']){
 const {POST}=await import('../app/api/'+endpoint+'/route.ts');
 routes.set('/api/'+endpoint,POST);
}
const {GET:playlist}=await import('../app/api/sfx-tracks/route.ts');
const {GET:asset}=await import('../app/api/pack-asset/route.ts');
const {gameRegistry}=await import('../lib/packRegistry.ts');
const {catalog}=await gameRegistry();
const host='127.0.0.1:3177';
export const origin='http://'+host;
const audioTypes={'.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg'};

export const server=createServer(async (req,res)=>{
 const stop=status=>{res.writeHead(status);res.end()};
 const file=async(path,mime)=>{
  const bytes=await readFile(path);
  res.writeHead(200,{'Content-Type':mime,'Content-Length':bytes.length});
  res.end(bytes);
 };
 const send=async response=>{
  const body=Buffer.from(await response.arrayBuffer());
  res.writeHead(response.status,Object.fromEntries(response.headers));
  res.end(body);
 };
 try{
  if(req.headers.host!==host) return stop(403);
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  const path=req.url.split('?')[0];
  if(req.method==='POST'){
   if(req.headers.origin!==origin || req.headers['content-type']?.split(';')[0]!=='application/json') return stop(403);
   const route=routes.get(path);
   if(!route) return stop(404);
   const chunks=[];
   let size=0;
   for await(const chunk of req){
    size+=chunk.length;
    if(size>2*1024*1024) return stop(413);
    chunks.push(chunk);
   }
   const request=new Request(origin+path,{method:'POST',body:Buffer.concat(chunks),headers:{'Content-Type':'application/json'}});
   return await send(await route(request));
  }
  if(req.method!=='GET') return stop(405);
  if(path==='/') return await file('local/index.html','text/html; charset=utf-8');
  if(path==='/favicon.ico') return stop(204);
  if(path==='/api/packs') return await send(Response.json(catalog,{headers:{'Cache-Control':'no-store'}}));
  if(path==='/api/pack-asset') return await send(await asset(new Request(origin+req.url)));
  if(path==='/api/sfx-tracks') return await send(playlist());
  if(/^\/sprites\/(lin|su|ye)\/(0|25|50|75|100)\.svg$/.test(path)) return await file('public'+path,'image/svg+xml');
  if(path.startsWith('/sfx/') && (await playlist().json()).tracks.includes(path)){
   return await file('public'+decodeURIComponent(path),audioTypes[extname(path).toLowerCase()]);
  }
  stop(404);
 }catch{stop(500)}
});
server.listen(3177,'127.0.0.1');
await once(server,'listening');
console.log('Xinyu AI chat is ready at '+origin+'. Keep this window open while playing. Press Ctrl+C to stop.');
if(process.argv.includes('--open') && process.platform==='win32'){
 const {OPENROUTER_API_KEY,...env}=process.env;
 const opener=spawn('rundll32.exe',['url.dll,FileProtocolHandler',origin],{env,windowsHide:true,stdio:'ignore',detached:true});
 opener.on('error',()=>console.log('Open '+origin+' in your browser.'));
 opener.unref();
}
