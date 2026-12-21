'use client';

import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Music2,Pause,Play,SkipForward,Volume2,VolumeX} from 'lucide-react';
import {calculateEffectiveVolume,createShuffledQueue} from '../lib/audioQueue';

type Props={
 playlist:string[]; volume:number; muted:boolean; speaking:boolean;
 onVolume:(value:number)=>void; onMute:(value:boolean)=>void;
};

// Carry a gesture across pack switches, but never start on a fresh page.
let interacted=false;
const embedded=(globalThis as {xinyuMusic?:Record<string,string>}).xinyuMusic;

async function discover(signal:AbortSignal):Promise<string[]> {
 if(embedded) return Object.keys(embedded);
 const response=await fetch('/api/sfx-tracks',{cache:'no-store',signal});
 if(!response.ok)return [];
 const result=await response.json();
 const urls=Array.isArray(result)?result:result?.tracks;
 return Array.isArray(urls)?urls.filter(url=>typeof url==='string' && url.startsWith('/sfx/')):[];
}

function trackTitle(track:string){
 const path=track.startsWith('/api/')?new URL(track,location.href).searchParams.get('file')??track:decodeURIComponent(track);
 const base=path.slice(path.lastIndexOf('/')+1).replace(/\.(mp3|wav|ogg)$/i,'');
 const catalog=base.match(/^([^-]+)-(.+)-\d{5,}$/);
 if(!catalog)return base.replace(/[-_]+/g,' ');
 const title=catalog[2].replace(/[-_]+/g,' ').replace(/\b[a-z]/g,letter=>letter.toUpperCase());
 return title+' · '+catalog[1].replace(/_/g,' ');
}

export function BgmPlayer({playlist,volume,muted,speaking,onVolume,onMute}:Props){
 const [queue,setQueue]=useState<string[]>([]);
 const [playing,setPlaying]=useState(false);
 const [expanded,expand]=useState(false);
 const player=useRef<HTMLDivElement>(null);
 const current=useRef<HTMLAudioElement>(null);
 const library=useRef<string[]>([]);
 const intent=useRef<'idle'|'play'|'pause'>('idle');
 const target=calculateEffectiveVolume(volume,muted,speaking);
 const track=queue[0];

 useEffect(()=>{
  const controller=new AbortController();
  const source=playlist.length?Promise.resolve(playlist):discover(controller.signal);
  source.then(tracks=>{
   if(controller.signal.aborted)return;
   library.current=tracks;
   setQueue(createShuffledQueue(tracks));
  }).catch(()=>{}); // Music is optional when offline.
  return ()=>controller.abort();
 },[playlist]);

 const play=useCallback(()=>{
  intent.current='play';
  const audio=current.current;
  if(!audio)return; // The user can interact before discovery finishes.
  setPlaying(true);
  audio.play().catch(error=>{
   if(current.current!==audio || intent.current!=='play' || error.name==='AbortError')return;
   intent.current=error.name==='NotAllowedError'?'idle':'pause';
   setPlaying(false);
  });
 },[]);

 useEffect(()=>{
  const firstGesture=(event:Event)=>{
   interacted=true;
   if(event.target instanceof Node && player.current?.contains(event.target))return;
   if(!muted && intent.current==='idle')play();
  };
  if(!muted && intent.current==='idle' && interacted)play();
  window.addEventListener('click',firstGesture,true);
  window.addEventListener('keydown',firstGesture,true);
  return ()=>{
   window.removeEventListener('click',firstGesture,true);
   window.removeEventListener('keydown',firstGesture,true);
  };
 },[muted,play]);

 useEffect(()=>{
  if(!expanded)return;
  const outside=(e:PointerEvent)=>{if(!player.current?.contains(e.target as Node))expand(false)};
  const escape=(e:KeyboardEvent)=>{if(e.key==='Escape')expand(false)};
  document.addEventListener('pointerdown',outside);
  document.addEventListener('keydown',escape);
  return ()=>{
   document.removeEventListener('pointerdown',outside);
   document.removeEventListener('keydown',escape);
  };
 },[expanded]);

 // Start a newly active track at the right level, then ramp subsequent changes.
 useLayoutEffect(()=>{
  const audio=current.current;
  if(!audio)return;
  if(audio.paused || muted){audio.volume=target;return}
  const initial=audio.volume;
  const start=performance.now();
  const duration=speaking?100:280;
  let frame:number;
  const ramp=(now:number)=>{
   const progress=Math.min(1,Math.max(0,(now-start)/duration));
   audio.volume=progress===1?target:initial+(target-initial)*progress;
   if(progress<1)frame=requestAnimationFrame(ramp);
  }
  frame=requestAnimationFrame(ramp);
  return ()=>cancelAnimationFrame(frame);
 },[track,target,muted,speaking]);

 useEffect(()=>{
  const audio=current.current;
  if(audio && intent.current==='play')play();
  return ()=>audio?.pause();
 },[track,play]);

 function unavailable(url:string){
  library.current=library.current.filter(track=>track!==url);
  setQueue(q=>q.filter(track=>track!==url));
 }
 function next(){
  if(!muted && intent.current==='idle')intent.current='play';
  if(library.current.length===1){
   if(current.current)current.current.currentTime=0;
   if(intent.current==='play')play();
   return;
  }
  const remaining=queue.slice(1);
  // Schedule the next cycle early so the first track is already preloading.
  if(remaining.length===1)remaining.push(...createShuffledQueue(library.current,remaining[0]));
  setQueue(remaining);
 }
 function togglePlay(){
  if(playing){
   intent.current='pause';
   current.current?.pause();
   setPlaying(false);
  }else{
   if(muted)onMute(false);
   play();
  }
 }
 function toggleMute(){
  onMute(!muted);
  if(muted && intent.current==='idle')play();
 }

 if(!track)return null;
 const title=trackTitle(track);
 const percent=Math.round(volume*100);
 return <div className="bgm" ref={player} role="group" aria-label="Background music" title={title}>
  {queue.slice(0,2).map((url,index)=><audio key={url} hidden preload="auto" src={embedded?.[url]??url}
   onError={()=>unavailable(url)} muted={muted} ref={index===0?current:null} onEnded={index===0?next:undefined}/>)}
  <button className="musicMenu" aria-label="Music controls" aria-expanded={expanded} onClick={()=>expand(!expanded)}>
   <Music2 size={17}/>
  </button>
  <div className={'musicControls'+(expanded?' open':'')}>
   <div className="trackName">{title}</div>
   <button onClick={togglePlay} aria-label={playing?'Pause music':'Play music'}>
    {playing?<Pause size={15} fill="currentColor"/>:<Play size={15} fill="currentColor"/>}
   </button>
   <button aria-label="Next track" onClick={next}><SkipForward size={16}/></button>
   <button aria-label={muted?'Unmute music':'Mute music'} onClick={toggleMute}>
    {muted||!percent?<VolumeX size={17}/>:<Volume2 size={17}/>}
   </button>
   <input type="range" min="0" max="100" value={percent} aria-label="Music volume"
    aria-valuetext={percent+'%'} title={percent+'% · '+title}
    onChange={e=>onVolume(Number(e.target.value)/100)}/>
  </div>
 </div>
}
