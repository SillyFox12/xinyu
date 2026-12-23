import {createContext,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import type {Character} from '../data/characters';
import {harvestChunk,isDuplicateChunk,prepareChunkSelection,segmentKnownChunks,
 type ChunkDefinition,type ChunkSource,type LearnedEntry} from '../lib/gameEngine';
import {practiceDefinition} from '../lib/practice';
import {Modal,spritePath} from './Panels';

type Point={left:number;top:number};
type Selected=Point & {hanzi:string;sentence:string;pinyin:string;english:string};
type Tip=Point & {entry:LearnedEntry};
type ReaderProps={
 c:Character;stage:number;words:LearnedEntry[];highlight:boolean;
 addChunk:(entry:LearnedEntry)=>void;practiceMode:boolean;children:ReactNode;
};
const Reading=createContext<{words:LearnedEntry[];highlight:boolean}>({words:[],highlight:true});

export function ChunkText({hanzi,pinyin,english}:{hanzi:string;pinyin:string;english:string}){
 const {words,highlight}=useContext(Reading);
 const segments=useMemo(()=>highlight?segmentKnownChunks(hanzi,words):[],[hanzi,words,highlight]);
 return <div lang="zh" className="chunkLine" data-pinyin={pinyin} data-english={english}>
  {highlight?segments.map(({text,entry,status},i)=>entry?
   <mark key={i} data-status={status} data-entry={entry.id} tabIndex={0}
    aria-label={text+' · '+entry.pinyin+' · '+entry.english+' · '+entry.mandarin_usage_count+'/3'}>{text}</mark>:text
  ):hanzi}
 </div>;
}

function position(rect:DOMRect,width:number,height:number):Point {
 const half=Math.min(width/2,window.innerWidth/2-8);
 return {
  left:Math.max(half+8,Math.min(window.innerWidth-half-8,rect.left+rect.width/2)),
  top:rect.top>=height+12?rect.top-height-8:rect.bottom+8
 };
}

export function ChunkReader({c,stage,words,highlight,addChunk,practiceMode,children}:ReaderProps){
 const root=useRef<HTMLDivElement>(null);
 const [selected,select]=useState<Selected>();
 const [tip,showTip]=useState<Tip>();
 const [toast,notify]=useState('');
 const [pending,wait]=useState(false);
 const [manual,edit]=useState<{hanzi:string;source:ChunkSource}>();
 const context=useMemo(()=>({words,highlight}),[words,highlight]);

 useEffect(()=>{
  if(!toast)return;
  const timer=setTimeout(()=>notify(''),3200);
  return ()=>clearTimeout(timer);
 },[toast]);

 useEffect(()=>{
  function dismiss(){select(undefined);showTip(undefined)}
  function inspect(){
   const selection=window.getSelection();
   if(!selection?.rangeCount||selection.isCollapsed){select(undefined);return}
   const range=selection.getRangeAt(0);
   const first=range.startContainer;
   const line=(first instanceof Element?first:first.parentElement)?.closest<HTMLElement>('.chunkLine');
   const hanzi=prepareChunkSelection(selection.toString());
   if(!line||!root.current?.contains(line)||!line.contains(range.endContainer)||!hanzi){
    dismiss();return;
   }
   showTip(undefined);
   if(isDuplicateChunk(hanzi,words)){
    select(undefined);
    notify('「'+hanzi+'」 is already in your notebook.');
    return;
   }
   const rect=range.getClientRects()[0]??range.getBoundingClientRect();
   select({...position(rect,150,38),hanzi,sentence:line.textContent||'',pinyin:line.dataset.pinyin!,english:line.dataset.english!});
  }
  function escape(e:KeyboardEvent){if(e.key==='Escape'){dismiss();window.getSelection()?.removeAllRanges()}}
  function outside(e:PointerEvent){
   if(!(e.target instanceof Element)||!e.target.closest('.chunkLine,.saveChunk'))dismiss();
  }
  document.addEventListener('selectionchange',inspect);
  document.addEventListener('mouseup',inspect);
  document.addEventListener('pointerdown',outside);
  document.addEventListener('keydown',escape);
  window.addEventListener('resize',dismiss);
  window.addEventListener('scroll',dismiss,true);
  return ()=>{
   document.removeEventListener('selectionchange',inspect);
   document.removeEventListener('mouseup',inspect);
   document.removeEventListener('pointerdown',outside);
   document.removeEventListener('keydown',escape);
   window.removeEventListener('resize',dismiss);
   window.removeEventListener('scroll',dismiss,true);
  };
 },[words]);

 function describe(target:EventTarget){
  if(!(target instanceof HTMLElement)||!target.matches('mark[data-entry]'))return;
  const entry=words.find(w=>w.id===target.dataset.entry);
  if(entry)showTip({...position(target.getBoundingClientRect(),236,87),entry});
 }
 function commit(definition:ChunkDefinition,source:ChunkSource){
  if(isDuplicateChunk(definition.hanzi,words)){
   notify('「'+definition.hanzi+'」 is already in your notebook.');
   return;
  }
  addChunk(harvestChunk(definition,source,new Date().toISOString()));
  notify('Saved chunk「'+definition.hanzi+'」to Notebook!');
 }
 async function save(){
  if(!selected||pending)return;
  const {hanzi,sentence,pinyin,english}=selected;
  const source={source_sentence_hanzi:sentence,source_sentence_pinyin:pinyin,
   character_name:c.name,image_url:spritePath(c,(stage-1)*25)};
  select(undefined);showTip(undefined);
  window.getSelection()?.removeAllRanges();
  if(practiceMode){
   const definition=practiceDefinition(hanzi,sentence,pinyin,english);
   if(definition)commit(definition,source);
   else edit({hanzi,source});
   return;
  }
  wait(true);
  try {
   const response=await fetch('/api/define-chunk',{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':crypto.randomUUID()},
    body:JSON.stringify({chunk_hanzi:hanzi,full_sentence_hanzi:sentence})});
   if(!response.ok)throw Error();
   const definition:ChunkDefinition=await response.json();
   if(definition.hanzi!==hanzi)throw Error();
   commit(definition,source);
  } catch {notify('Could not save this chunk. Select it again to retry.')}
  finally {wait(false)}
 }

 return <Reading.Provider value={context}>
  <div ref={root} className="chunkReader" onPointerOver={e=>{if(e.pointerType==='mouse')describe(e.target)}}
   onFocus={e=>describe(e.target)} onBlur={()=>showTip(undefined)}
   onClick={e=>describe(e.target)}
   onPointerOut={e=>{if(e.pointerType==='mouse'&&e.target instanceof HTMLElement&&e.target.matches('mark'))showTip(undefined)}}>
   {children}
  </div>
  {selected&&!pending&&<button className="saveChunk" style={{left:selected.left,top:selected.top}}
   onMouseDown={e=>e.preventDefault()} onClick={save}>+ Save Chunk</button>}
  {highlight&&tip&&!selected&&<div className="chunkTip" role="tooltip" style={{left:tip.left,top:tip.top}}>
   <b>{tip.entry.pinyin}</b>
   <div>{tip.entry.english}</div>
   <small>{tip.entry.mandarin_usage_count>=3?'Mastered':'Learning'} · {tip.entry.mandarin_usage_count}/3 uses</small>
  </div>}
  {(toast||pending)&&<div className="chunkToast" role="status">{pending?'Looking up your chunk…':toast}</div>}
  {manual&&<Modal kind="popup" title="Save a practice chunk" close={()=>edit(undefined)}>
   <div className="eyebrow">Practice mode</div>
   <h2 lang="zh">{manual.hanzi}</h2>
   <p>This phrase isn’t in the practice dictionary. Add your own reading and meaning.</p>
   <form className="chunkForm" onSubmit={e=>{
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const field=(name:string)=>String(data.get(name)).trim();
    if(!field('pinyin')||!field('meaning'))return;
    commit({hanzi:manual.hanzi,pinyin:field('pinyin'),english_meaning:field('meaning'),
     usage_note:field('note')||'Saved during practice.'},manual.source);
    edit(undefined);
   }}>
    <label>Pinyin<input name="pinyin" required maxLength={200}/></label>
    <label>English meaning<input name="meaning" required maxLength={300}/></label>
    <label>Usage note (optional)<input name="note" maxLength={500}/></label>
    <button className="primary">Save to notebook</button>
   </form>
  </Modal>}
 </Reading.Provider>
}
