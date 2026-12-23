import {useContext,useEffect,useState} from 'react';
import {Volume2,Turtle,Square} from 'lucide-react';
import {OfflinePreview,TtsActivity} from '../hooks/useGameStore';
import type {Character} from '../data/characters';

let stop:(()=>void)|undefined;

export function Sound({text,c,slow=false,label=false}:{text:string;c:Character;slow?:boolean;label?:boolean}){
 const [status,set]=useState('');
 const offline=useContext(OfflinePreview);
 const speaking=useContext(TtsActivity);
 const title=slow?'Slow (0.75x)':'Play Audio (1.0x)';
 useEffect(()=>{
  if(status!=='audio-loading')return;
  const abort=new AbortController();
  let speechTimer:number|undefined;
  let audio:HTMLAudioElement|undefined,url='',utter:SpeechSynthesisUtterance|undefined;
  const rate=slow?.75:1;

  function cleanup(){
   if(abort.signal.aborted)return;
   abort.abort();
   window.clearTimeout(speechTimer);
   if(stop===end){
    stop=undefined;
    speaking(false);
   }
   audio?.pause();
   if(url)URL.revokeObjectURL(url);
   if(utter)window.speechSynthesis.cancel();
  }
  function finish(result:string){
   if(abort.signal.aborted)return;
   cleanup();
   set(result);
  }
  function end(){finish('')}
  function fail(){finish('failed')}
  function start(){if(stop===end)speaking(true)}

  stop?.();
  stop=end;
  async function play(){
   try{
    if(offline||'xinyuArt' in globalThis)throw Error();
    const res=await fetch('/api/tts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({packId:c.packId,id:c.id,text}),signal:abort.signal});
    if(!res.ok)throw Error();
    const blob=await res.blob();
    if(abort.signal.aborted)return;
    url=URL.createObjectURL(blob);
    audio=new Audio(url);
    audio.playbackRate=rate;
    audio.onplaying=start;
    audio.onended=end;
    audio.onerror=fail;
    await audio.play();
   }catch{
    if(abort.signal.aborted)return;
    if(!window.speechSynthesis)return fail();
    utter=new SpeechSynthesisUtterance(text);
    utter.lang=c.voice.slice(0,5);
    utter.rate=rate;
    utter.onstart=start;
    utter.onend=end;
    utter.onerror=fail;
    speechTimer=window.setTimeout(fail,Math.max(30_000,text.length*500/rate));
    window.speechSynthesis.speak(utter);
   }
  }
  void play();
  return cleanup;
 },[status,text,c,slow,speaking,offline]);
 const busy=status==='audio-loading';
 const Icon=busy?Square:slow?Turtle:Volume2;
 return <button className={'sound '+status} aria-label={busy?'Stop audio':title} title={status==='failed'?'No Mandarin voice available. Retry.':title}
 onClick={()=>busy?stop?.():set('audio-loading')}><Icon size={17}/>{status==='failed'?'Retry':label?(slow?'0.75×':'1.0×'):null}</button>
}
