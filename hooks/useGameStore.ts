'use client';
import {createContext,useEffect,useState} from 'react';
import type {Character} from '../data/characters';
import {definition,fresh,openSave,saveSession} from '../lib/saveGame';
import {advance,bonus,isDuplicateChunk,completeCorrectionDrill,updateWords,type Word} from '../lib/gameEngine';
import type {ChatTurnResponse} from '../lib/chat';


export const TtsActivity = createContext<(speaking:boolean)=>void>(()=>{});
export function useGameStore(characters:Character[]){
 const [pack]=useState(()=>definition(characters));
 const [game,set]=useState(()=>fresh(characters));
 const [blocked,block]=useState('');
 const [isTtsSpeaking,setTtsSpeaking]=useState(false);
 const [ready,setReady]=useState(false);
 const [warning,warn]=useState('');
 useEffect(()=>{
  try{
   const view=openSave(localStorage,[pack]);
   const selected=view.packs[pack.id];
   if(!selected)block(view.blocked[pack.id]);
   else set({...view.preferences,learnedWords:view.learnedWords,id:selected.id,stories:selected.stories});
  }catch{warn('Saved data unavailable. Playing in memory only.')}
  setReady(true);
 },[pack]);
 useEffect(()=>{
  if(ready&&!warning&&!blocked)try{saveSession(localStorage,pack,game)}catch{warn('Storage full or disabled. New turns are only in memory.')}
 },[game,ready,warning,blocked,pack]);
 const c=characters.find(x=>x.id===game.id)!;
 const story=game.stories[c.id];
 function accept(text:string,reply:ChatTurnResponse){
  const at=new Date().toISOString();
  set(g=>{
   const old=g.stories[c.id];
   const next=c.stages.length?advance(old,text,reply.affection_delta,reply.completed_micro_quests):
    {...old,affection:Math.min(100,Math.max(0,old.affection+reply.affection_delta))};
   const turn={text,reply,gain:next.affection-old.affection,bonus:c.stages.length?bonus(text,old.stage):0};
   const captures=reply.newly_learned_words.map(w=>({...w,packId:c.packId,characterId:c.id}));
   return {...g,learnedWords:updateWords(g.learnedWords,text,captures,c.name,at),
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
  set(g=>isDuplicateChunk(entry.hanzi,g.learnedWords)?g:{...g,learnedWords:[...g.learnedWords,{...entry,packId:c.packId,characterId:c.id}]});
 }
 function dismiss(){
  set(g=>({...g,stories:{...g.stories,[c.id]:{...story,seen:[...new Set([...story.seen,story.stage])]}}}));
 }
 return {game,set,ready,warning,blocked,isTtsSpeaking,setTtsSpeaking,story,c,accept,retry,dismiss,addChunk};
}
