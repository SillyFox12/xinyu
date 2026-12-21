import {execFile} from 'node:child_process';
import {characters} from '../data/characters';
import {classicId} from './packFormat';
import type {loadRegistry} from './packRegistry';

const speechScript = `
import asyncio, sys, edge_tts
async def run():
    async for part in edge_tts.Communicate(sys.argv[1], sys.argv[2]).stream():
        if part['type'] == 'audio':
            sys.stdout.buffer.write(part['data'])
asyncio.run(run())
`;

export function synthesize(text:string,voice:string):Promise<Uint8Array>{
 return new Promise((resolve,reject)=>{
  const {OPENROUTER_API_KEY,...env}=process.env;
  execFile(process.env.EDGE_TTS_PYTHON||'python',['-X','utf8','-c',speechScript,text,voice],
   {env,encoding:'buffer',timeout:25000,maxBuffer:4*1024*1024,windowsHide:true},
   (err,stdout)=>err||!stdout.length?reject(err||Error('No audio')):resolve(stdout));
 });
}
export async function handleSpeech(req:Request,speak=synthesize,registry?:Awaited<ReturnType<typeof loadRegistry>>){
 const b=await req.json().catch(()=>null);
 const packId=b?.packId??classicId;
 const c=registry?registry.resolve(packId,b?.id):characters.find(x=>x.packId===packId&&x.id===b?.id);
 if(!c||typeof b.text!=='string'||!b.text.trim()||b.text.length>500)return new Response(null,{status:400});
 try{
  const mp3=await speak(b.text,c.voice);
  if(!mp3.length)throw Error();
  return new Response(new Uint8Array(mp3),{headers:{'Content-Type':'audio/mpeg','Cache-Control':'private, max-age=86400'}});
 }catch{return Response.json({error:'Edge TTS unavailable.'},{status:502})}
}

