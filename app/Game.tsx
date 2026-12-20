'use client';
import {useEffect,useRef,useState} from 'react';
import {BookOpen,Images,NotebookPen,ChevronDown,Languages,Highlighter,Lightbulb,Send,MessageCircleHeart,Sparkles,LoaderCircle} from 'lucide-react';
import {TtsActivity,useGameStore} from '../hooks/useGameStore';
import {BgmPlayer} from '../components/BgmPlayer';
import {markExported} from '../lib/ankiExport';
import {isEnglishLock,validate} from '../lib/gameEngine';
import {practice,suggestions} from '../lib/practice';
import type {ChatTurnResponse} from '../lib/chat';
import {Avatar,Briefing,Gallery,Modal,Notebook,Partners} from './Panels';
import {Scene} from './Scene';
import {Conversation} from './Conversation';

import {characters,type Character} from '../data/characters';

type Panel='Notebook'|'Gallery'|'Phrasebook'|'Characters'|null;

type Pack = {manifest:{id:string};characters:Character[]};
export default function Game({practiceMode,packs}:{practiceMode:boolean;packs?:Pack[]}){
 const roster=packs?packs[0]?.characters:characters;
 if(!roster?.length)return <p>No playable characters available.</p>;
 return <Session key={roster[0].packId} roster={roster} practiceMode={practiceMode}/>;
}
function Session({practiceMode,roster}:{practiceMode:boolean;roster:Character[]}){
 const {game,set,ready,story:p,c,warning,blocked,isTtsSpeaking,setTtsSpeaking,accept,retry,dismiss,addChunk}=useGameStore(roster);
 const [panel,open]=useState<Panel>(null),[text,write]=useState(''),[busy,wait]=useState(false);
 const [hints,showHints]=useState(false),[error,report]=useState('');
 const box=useRef<HTMLTextAreaElement>(null),overlay=useRef<HTMLDivElement>(null);
 const last=p.turns.at(-1)?.reply;
 const check=validate(text,c,game.learnedWords);
 const staged=c.stages.length>0;
 const first=staged&&!warning&&!p.seen.includes(p.stage);
 const place=first?'Phrasebook':panel;
 const mood=last?.emotion_state||'neutral';
 const advice=practiceMode?suggestions(p,c):last?.reply_hints||suggestions(p,c);
 useEffect(()=>{if(!busy&&ready&&!place&&matchMedia('(min-width:801px)').matches)box.current?.focus()},[busy,ready,place]);
 function close(){if(first)dismiss();open(null)}
 function lockMessage(word:typeof check.locked[number]){
  return 'Locked! You already learned this word. Use: '+word.hanzi+' ('+word.pinyin+')';
 }
 async function submit(){
  if(!check.valid||busy)return;
  const value=text.trim();
  wait(true);report('');showHints(false);
  try{
   let reply:ChatTurnResponse;
   if(practiceMode)reply=practice(value,c,p);
   else{
    const history=[{role:'assistant',content:c.greeting.text},...p.turns.slice(-7).flatMap(t=>[{role:'user',content:t.text},{role:'assistant',content:t.reply.character_reply_hanzi}])];
    const res=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},
     body:JSON.stringify({packId:c.packId,id:c.id,text:value,history,quests:p.quests,affection:p.affection,locked:game.learnedWords.filter(isEnglishLock).map(w=>w.english)})});
    const data=await res.json();
    if(!res.ok)throw Error(data.error||'Try sending again.');
    reply=data;
   }
   accept(value,reply);write('');
  }catch(err){report(err instanceof Error?err.message:'Try sending again.')}finally{wait(false)}
 }
 if(!ready)return <div className="loading">心语</div>;
 if(blocked)return <div role="alert">{blocked} Your save is intact. Reinstall a compatible pack to resume.</div>;
 return <TtsActivity.Provider value={setTtsSpeaking}>
 <header><nav>
 <div className="brand"><span><MessageCircleHeart size={25}/></span>Xinyu <em>心语</em></div>
 <button className="switch" aria-label="Switch character" disabled={busy} onClick={()=>open('Characters')}><Avatar c={c}/><span>{c.name}</span><ChevronDown size={16}/></button>
 <BgmPlayer volume={game.bgmVolume} muted={game.bgmMuted} speaking={isTtsSpeaking}
  onVolume={bgmVolume=>set(g=>({...g,bgmVolume}))}
  onMute={bgmMuted=>set(g=>({...g,bgmMuted}))}/>
 <div className="navtools">
 <button className="pinyin" aria-label="Pinyin" role="switch" aria-checked={game.pinyin} onClick={()=>set(g=>({...g,pinyin:!g.pinyin}))}><Languages/><span>Pinyin</span><i/></button>
 <button className="chunkSwitch" role="switch" aria-label="Highlight Known Chunks" aria-checked={game.highlightChunks}
  title="Highlight Known Chunks" onClick={()=>set(g=>({...g,highlightChunks:!g.highlightChunks}))}>
  <Highlighter/><span>Highlight Known Chunks</span>
 </button>
 {staged&&<><button aria-label="Stage Phrasebook" onClick={()=>open('Phrasebook')}><BookOpen/><span>Phrasebook</span></button>
 <button aria-label="Gallery" onClick={()=>open('Gallery')}><Images/><span>Gallery</span></button></>}
 <button aria-label={'Notebook '+game.learnedWords.length} className="notebook" onClick={()=>open('Notebook')}><NotebookPen/><span>Notebook</span><b>{game.learnedWords.length}</b></button>
 </div></nav></header>
 {warning&&<div role="alert">{warning}</div>}
 <main className="grid">
 <Scene c={c} p={p} mood={mood} open={open}/>
 <section className="card chat">
 <Conversation words={game.learnedWords} highlight={game.highlightChunks} addChunk={addChunk} retry={retry} key={c.id} c={c} stage={p.stage} turns={p.turns} practiceMode={practiceMode} pinyin={game.pinyin} busy={busy} hints={hints} notebook={()=>open('Notebook')}/>
 <div className="composer">
 <div className="hintHead"><button aria-expanded={hints} disabled={busy} onClick={()=>showHints(!hints)}><Lightbulb size={16}/>Need a hint?<ChevronDown size={14}/></button>
 {staged&&<button onClick={()=>open('Phrasebook')}><Sparkles size={14}/>Phrase bonus +3</button>}</div>
 {hints&&<div className="hints">{advice.map((a,i)=><button key={i} onClick={()=>{write(a.hanzi);showHints(false);report('');box.current?.focus()}}><small>{a.tone}</small><b lang="zh">{a.hanzi}</b>{game.pinyin&&<span>{a.pinyin}</span>}{a.english}</button>)}</div>}
 {check.locked.map(w=><div role="alert" key={w.id} title={lockMessage(w)}><b>{w.english}</b> · {lockMessage(w)}</div>)}
 {error&&<div role="alert">{error}</div>}
 <div className={'editor '+(check.locked.length||check.count>c.max_english_words?'invalid':'')}>
 <div className="field">
 <div ref={overlay} className="marks" aria-hidden>{text.split(/([A-Za-z]+)/).map((part,i)=>{
  const w=check.locked.find(w=>w.english===part.toLowerCase());
  return w?<mark key={i} title={lockMessage(w)}>{part}</mark>:part;
 })}{'\n'}</div>
 <textarea ref={box} value={text} rows={2} maxLength={500} disabled={busy} aria-label="Message" placeholder="Type in Mandarin…  说点什么吧" title={check.locked.map(lockMessage).join('\n')} onScroll={e=>{if(overlay.current)overlay.current.scrollTop=e.currentTarget.scrollTop}}
 onChange={e=>{write(e.target.value);report('')}} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();void submit()}}}/>
 </div>
 <button className="send" aria-label="Send" disabled={!check.valid||busy} onClick={submit}>{busy?<LoaderCircle className="animate-spin"/>:<Send size={21}/>}</button>
 </div>
 <div className="count"><span className={check.count>c.max_english_words?'over':''}>English Words Used: <b>{check.count} / {c.max_english_words}</b></span><small>Enter to send</small></div>
 </div>
 </section>
 </main>
 {place==='Phrasebook'?<Briefing c={c} p={p} first={first} close={close}/>:place&&<Modal title={place} kind={place==='Notebook'?'drawer':'popup'} close={close}>
 {place==='Notebook'?<Notebook characters={roster} words={game.learnedWords} mark={selected=>set(g=>({...g,learnedWords:markExported(g.learnedWords,selected)}))}/>:
 place==='Characters'?<Partners characters={roster} stories={game.stories} id={c.id} change={id=>{set(g=>({...g,id}));write('');report('');showHints(false);close()}}/>:<Gallery c={c} p={p}/>}
 </Modal>}
 </TtsActivity.Provider>
}
