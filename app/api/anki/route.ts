import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {characters} from '../../../data/characters';
import {formatCard,sceneMedia} from '../../../lib/ankiExport';
import {validCapture} from '../../../lib/chat';
import {synthesize} from '../../../lib/speech';
import {isEnglishLock,prepareChunkSelection,type Word} from '../../../lib/gameEngine';

function validEntry(w:Word){
 if(!w || !characters.some(c=>c.name===w.character_name)) return false;
 if(isEnglishLock(w)) return validCapture(w);
 if(w.entry_type!=='harvested_chunk'||!validCapture(w,true)||prepareChunkSelection(w.hanzi)!==w.hanzi) return false;
 try { sceneMedia(w); return true } catch { return false }
}

export async function POST(request:Request){
 const words:Word[]=await request.json().catch(()=>null);
 if(!Array.isArray(words)||!words.length||!words.every(validEntry))return new Response(null,{status:400});
 try{
  const {default:AnkiExport}=require('anki-apkg-export') as {
   default:new (title:string)=>{addMedia:(name:string,audio:Buffer)=>void;addCard:(front:string,back:string)=>void;save:()=>Promise<Buffer>}
  };
  const deck=new AnkiExport('Xinyu Mandarin');
  const images=new Set<string>();
  for(let i=0;i<words.length;i+=3){
    const batch=await Promise.all(words.slice(i,i+3).map(async w=>{
     const voice=characters.find(c=>c.name===w.character_name)!.voice;
     return {...formatCard(w),audio:await synthesize(isEnglishLock(w)?w.source_sentence_hanzi:w.hanzi,voice)};
    }));
    for(const card of batch){
     deck.addMedia(card.file,Buffer.from(card.audio));
     if(card.image&&!images.has(card.image.file)){
      const bytes=await readFile(join(process.cwd(),'public',card.image.url));
      deck.addMedia(card.image.file,bytes);
      images.add(card.image.file);
     }
     deck.addCard(card.front,card.back);
    }
   }
   return new Response(new Uint8Array(await deck.save()),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="Xinyu.apkg"'}});
 }catch{return Response.json({error:'Audio deck unavailable. You can still download TSV.'},{status:502})}
}
