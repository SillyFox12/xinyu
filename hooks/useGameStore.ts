'use client';
import {createContext,useEffect,useState} from 'react';
import {calculateEffectiveVolume} from '../lib/audioQueue';
import {characters,type Id} from '../data/characters';
import {advance,bonus,isDuplicateChunk,completeCorrectionDrill,emptyProgress,updateWords,type Progress,type Word,type Turn} from '../lib/gameEngine';
import type {ChatTurnResponse} from '../lib/chat';


type Story=Progress & {turns:Turn[];seen:number[]};
// Only the two preferences are persisted. A speech event never survives a reload.
export const TtsActivity = createContext<(speaking:boolean)=>void>(()=>{});
type Game={bgmVolume:number;bgmMuted:boolean;id:Id;pinyin:boolean;highlightChunks:boolean;learnedWords:Word[];stories:Record<Id,Story>};
const initial=():Story=>({...emptyProgress(),turns:[],seen:[]});
const fresh=():Game=>({id:'lin',bgmVolume:0.35,bgmMuted:false,pinyin:true,highlightChunks:true,learnedWords:[],stories:{lin:initial(),su:initial(),ye:initial()}});
const key='xinyu.game.v1';
export function useGameStore(){
 const [game,set]=useState(fresh);
 const [isTtsSpeaking,setTtsSpeaking]=useState(false);
 const [ready,setReady]=useState(false);
 const [warning,warn]=useState('');
 useEffect(()=>{
  try{
   const raw=localStorage.getItem(key);
   if(raw){
    const s:Game=JSON.parse(raw);
    if(!characters.some(c=>c.id===s.id)||!Array.isArray(s.learnedWords)||!characters.every(c=>Array.isArray(s.stories[c.id].turns)))throw Error();
    set({...s,highlightChunks:s.highlightChunks??true,
     bgmVolume:Number.isFinite(s.bgmVolume)?calculateEffectiveVolume(s.bgmVolume,false,false):0.35,
     bgmMuted:s.bgmMuted===true});
   }
  }catch{warn('Saved data unavailable. Playing in memory only.')}
  setReady(true);
 },[]);
 useEffect(()=>{
  if(ready&&!warning)try{localStorage.setItem(key,JSON.stringify(game))}catch{warn('Storage full or disabled. New turns are only in memory.')}
 },[game,ready,warning]);
 const c=characters.find(x=>x.id===game.id)!;
 const story=game.stories[c.id];
 function accept(text:string,reply:ChatTurnResponse){
  const at=new Date().toISOString();
  set(g=>{
   const old=g.stories[c.id];
   const next=advance(old,text,reply.affection_delta,reply.completed_micro_quests);
   const turn={text,reply,gain:next.affection-old.affection,bonus:bonus(text,old.stage)};
   return {...g,learnedWords:updateWords(g.learnedWords,text,reply.newly_learned_words,c.name,at),
    stories:{...g.stories,[c.id]:{...old,...next,turns:[...old.turns,turn]}}};
  });
 }
 function retry(index:number,attempt:string){
  set(g=>{
   const current = g.stories[c.id];
   const next = completeCorrectionDrill(current,index,attempt);
   if(next === current) return g;
   return {...g,stories:{...g.stories,[c.id]:{...current,...next}}};
  });
 }
 function addChunk(entry:Word){
  set(g=>isDuplicateChunk(entry.hanzi,g.learnedWords)?g:{...g,learnedWords:[...g.learnedWords,entry]});
 }
 function dismiss(){
  set(g=>({...g,stories:{...g.stories,[c.id]:{...story,seen:[...new Set([...story.seen,story.stage])]}}}));
 }
 return {game,set,ready,warning,isTtsSpeaking,setTtsSpeaking,story,c,accept,retry,dismiss,addChunk};
}
