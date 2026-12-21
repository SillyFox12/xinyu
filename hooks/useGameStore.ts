'use client';
import {createContext,useEffect,useRef,useState} from 'react';
import type {Character} from '../data/characters';
import {definition,fresh,openSave,saveSession,type preferences} from '../lib/saveGame';
import {applyAction,isDuplicateChunk,type Word} from '../lib/gameEngine';
import type {ChatTurnResponse} from '../lib/chat';


export const OfflinePreview = createContext(false);
export const TtsActivity = createContext<(speaking:boolean)=>void>(()=>{});
export function useGameStore(characters:Character[],preview?:ReturnType<typeof preferences>){
 const [pack]=useState(()=>definition(characters));
 const [game,set]=useState(()=>({...fresh(characters),...preview}));
 const latest=useRef(game);
 useEffect(()=>{latest.current=game},[game]);
 const [messages,notify]=useState<string[]>([]);
 useEffect(()=>{notify([])},[game.id]);
 const [blocked,block]=useState('');
 const [isTtsSpeaking,setTtsSpeaking]=useState(false);
 const [ready,setReady]=useState(!!preview);
 const [warning,warn]=useState('');
 useEffect(()=>{
  if(preview)return;
  try{
   const view=openSave(localStorage,[pack]);
   const selected=view.packs[pack.id];
   if(!selected)block(view.blocked[pack.id]);
   else set({...view.preferences,learnedWords:view.learnedWords,...selected});
  }catch{warn('Saved data unavailable. Playing in memory only.')}
  setReady(true);
 },[pack,preview]);
 useEffect(()=>{
  if(!preview&&ready&&!warning&&!blocked)try{saveSession(localStorage,pack,game)}catch{warn('Storage full or disabled. New turns are only in memory.')}
 },[game,ready,warning,blocked,pack,preview]);
 const c=characters.find(x=>x.id===game.id)!;
 const story=game.stories[c.id];
 function commit(action:Parameters<typeof applyAction>[2]){
  const before=latest.current;
  const result=applyAction(before,c,action);
  notify(result.messages);
  if(result.game===before)return false;
  set(result.game);
  return true;
 }
 function accept(text:string,reply:ChatTurnResponse){
  if(!commit({type:'turn',id:crypto.randomUUID(),text,reply,at:new Date().toISOString()}))
   throw Error('The turn could not be applied. Check the pack rules and try again.');
 }
 function retry(index:number,attempt:string){
  commit({type:'drill',id:crypto.randomUUID(),index,attempt});
 }
 function addChunk(entry:Word){
  set(g=>isDuplicateChunk(entry.hanzi,g.learnedWords)?g:{...g,learnedWords:[...g.learnedWords,{...entry,packId:c.packId,characterId:c.id}]});
 }
 function dismiss(){
  set(g=>({...g,stories:{...g.stories,[c.id]:{...story,seen:[...new Set([...story.seen,story.stage])]}}}));
 }
 return {game,set,ready,warning,blocked,isTtsSpeaking,setTtsSpeaking,story,c,messages,accept,retry,dismiss,addChunk};
}
