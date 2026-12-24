'use client';
import {useContext,useEffect,useRef,useState} from 'react';
import {BookOpen,Images,NotebookPen,ChevronDown,Languages,Highlighter,Lightbulb,Send,MessageCircleHeart,Sparkles,LoaderCircle,Layers,Settings} from 'lucide-react';
import {definition,preferences,writeVerified} from '../lib/saveGame';
import {guestSession,packKey} from '../lib/guest';
import {GuestSettings} from './GuestSettings';
import {OfflinePreview,TtsActivity,useGameStore} from '../hooks/useGameStore';
import {BgmPlayer} from '../components/BgmPlayer';
import {markExported} from '../lib/ankiExport';
import {available,isEnglishLock,tokens,validate,type Capture} from '../lib/gameEngine';
import {practice,suggestions} from '../lib/practice';
import type {ChatTurnResponse} from '../lib/chat';
import {assetPath,Avatar,Briefing,Gallery,Modal,Notebook,Partners} from './Panels';
import {Scene} from './Scene';
import {Conversation} from './Conversation';

import {characters,quests,questIds,type Character} from '../data/characters';
import {classicId} from '../lib/packFormat';
import type {loadRegistry} from '../lib/packRegistry';

type Panel='Notebook'|'Gallery'|'Phrasebook'|'Characters'|null;

type Catalog=Awaited<ReturnType<typeof loadRegistry>>['catalog'];
type Choices={selected:string;disabled:string[]};
type GameProps={practiceMode:boolean;hosted?:boolean}&Partial<Catalog>;
export default function Game(props:GameProps){
 const [revision,restart]=useState(0);
 const [settings,show]=useState(false);
 return <>
  <Player key={revision} {...props} openSettings={()=>show(true)}/>
  {settings&&<Modal title="Guest settings" kind="popup" close={()=>show(false)}>
   <GuestSettings packs={props.packs?.map(p=>definition(p.characters))??[definition(characters)]}
    reload={()=>{show(false);restart(r=>r+1)}}/>
  </Modal>}
 </>;
}
function Player({practiceMode,hosted=false,packs,errors=[],openSettings}:GameProps & {openSettings:()=>void}){
 const [choices,setChoices]=useState<Choices>();
 const [preview,previewAt]=useState(0);
 const [managing,manage]=useState(false);
 const [warning,warn]=useState(false);
 useEffect(()=>{
  if(hosted)try{guestSession(localStorage,Date.now())}catch{ /* Guest play also works in memory. */ }
 },[hosted]);
 useEffect(()=>{
  try{
   const saved=JSON.parse(localStorage.getItem(packKey)??'null');
   if(typeof saved?.selected==='string'&&Array.isArray(saved.disabled)){
    setChoices(saved);
    return;
   }
  }catch{ /* The session reports unavailable storage. */ }
  setChoices({selected:classicId,disabled:[]});
 },[]);
 if(!packs)return <Session roster={characters} practiceMode={practiceMode} openSettings={openSettings}/>;
 if(!choices)return <div className="loading">心语</div>;
 const active=packs.filter(p=>!choices.disabled.includes(p.manifest.id));
 const current=active.find(p=>p.manifest.id===choices.selected)??active.find(p=>p.manifest.id===classicId)??active[0];
 function choose(selected:string,disabled:string[]){
  const next={selected,disabled};
  setChoices(next);
  try{writeVerified(localStorage,packKey,JSON.stringify(next))}catch{warn(true)}
 }
 const openPacks=()=>manage(true);
 return <OfflinePreview.Provider value={hosted}>
  {warning&&<div role="alert">Pack preferences are available in memory only.</div>}
  {current?<Session key={current.manifest.id} roster={current.characters} practiceMode={practiceMode} openPacks={openPacks} openSettings={openSettings}
   creator={preview?{id:preview,errors,reset:()=>previewAt(preview+1),exit:()=>previewAt(0)}:undefined}/>:
   <div className="empty"><p>No playable packs. Enable a pack or add a folder to mods and restart Xinyu.</p>
    <button className="primary" onClick={openPacks}>Manage packs</button><button onClick={openSettings}>Guest settings</button></div>}
  {managing&&<Modal title="Content packs" kind="popup" close={()=>manage(false)}>
   <div className="eyebrow">Xinyu</div><h2>Content packs</h2>
   {!hosted&&current&&<button className="primary" onClick={()=>{manage(false);previewAt(1)}}>Creator Mode</button>}
   {!hosted&&<p>Add a folder to mods and restart Xinyu to discover new packs.</p>}
   {packs.map(({manifest:{id,name}})=>{
    const off=choices.disabled.includes(id);
    const playing=current?.manifest.id===id;
    return <div role="group" aria-label={name} className="partner pack" key={id}>
     <div><b>{name}</b> <small>{off?'Disabled by you':playing?'Active · Playing':'Active'}</small></div>{' '}
     {!off&&<button onClick={()=>{choose(id,choices.disabled);manage(false)}}>Play</button>}
     <button onClick={()=>{
      choose(playing?classicId:current?.manifest.id??classicId,off?choices.disabled.filter(x=>x!==id):[...choices.disabled,id]);
      if(playing||!current)manage(false);
     }}>{off?'Enable':'Disable'}</button>
    </div>;
   })}
   {[...new Set(errors.map(e=>e.folder))].map(folder=><div role="group" aria-label={folder} className="partner pack" key={folder}>
    <div><b>{folder}</b> <small>Invalid</small>
     {errors.filter(e=>e.folder===folder).map(({file,message},i)=><small key={i}> {file} · {message}</small>)}
    </div>
   </div>)}
  </Modal>}
 </OfflinePreview.Provider>;
}
type Creator={id:number;errors:Catalog['errors'];reset:()=>void;exit:()=>void};
type Store=ReturnType<typeof useGameStore>;
type SessionProps={practiceMode:boolean;roster:Character[];openPacks?:()=>void;openSettings?:()=>void;creator?:Creator};

function Session({creator,...props}:SessionProps){
 const player=useGameStore(props.roster);
 if(creator)return <Preview key={creator.id} creator={creator} roster={props.roster} player={player}/>;
 return <Chat {...props} store={player}/>;
}

function Preview({roster,creator,player}:{roster:Character[];creator:Creator;player:Store}){
 const store=useGameStore(roster,preferences(player.game));
 return <OfflinePreview.Provider value={true}>
  <Chat roster={roster} practiceMode creator={creator} store={store}/>
 </OfflinePreview.Provider>;
}

function CreatorTools({creator,store}:{creator:Creator;store:Store}){
 const {game,set,story,c}=store;
 const objectives=c.classic?questIds.map((id,i)=>({id,name:quests[i]})):c.quests;
 function update(change:Partial<typeof story>){
  set({...game,stories:{...game.stories,[c.id]:{...story,...change}}});
 }
 return <section className="creator card" aria-label="Creator tools">
  <div><b>Creator Mode · Offline</b>
   {c.stages.length>0&&<label>Stage <select value={story.stage} onChange={e=>update({stage:Number(e.target.value)})}>
    {c.stages.map((s,i)=><option key={s.id} value={i+1}>{s.name}</option>)}
   </select></label>}
   <button onClick={creator.reset}>Reset preview</button><button onClick={creator.exit}>Exit Creator Mode</button>
  </div>
  {objectives.length>0&&<div role="group" aria-label="Quests"><b>Quests</b>
   {objectives.map(({id,name})=><label key={id}><input type="checkbox" checked={story.quests.includes(id)}
    onChange={e=>update({quests:e.target.checked?[...story.quests,id]:story.quests.filter(q=>q!==id)})}/> {name}</label>)}
  </div>}
  <div role="group" aria-label="Facts"><b>Facts</b>
   {c.facts.map(f=><span key={f.id}>{f.id} = {String(f.scope==='scenario'?game.variables[f.id]:story.facts[f.id])}</span>)}
   {!c.facts.length&&'None'}
  </div>
  <div role="group" aria-label="Unlocks"><b>Unlocks</b>
   {c.unlocks.map(u=><span key={u.id}>{u.id} = {game.unlocks.includes(u.id)?'Unlocked':'Locked'}</span>)}
   {!c.unlocks.length&&'None'}
  </div>
  <div role="group" aria-label="Diagnostics"><b>Diagnostics</b>
   {creator.errors.length?creator.errors.map((e,i)=><span key={i}>{e.folder} / {e.file} · {e.message}</span>):'No pack errors'}
  </div>
 </section>;
}

function Chat({practiceMode:local,roster,openPacks,openSettings,creator,store}:SessionProps & {store:Store}){
 const hosted=useContext(OfflinePreview)&&!creator;
 const [provider,setProvider]=useState(''),[remaining,setRemaining]=useState(0);
 const [guest,setGuest]=useState(false);
 const [consent,ask]=useState(false),[ai,setAI]=useState(false);
 const practiceMode=hosted?!ai:local;
 useEffect(()=>{
  if(!hosted)return;
  const controller=new AbortController();
  fetch('/api/ai/status',{signal:controller.signal,cache:'no-store'}).then(r=>r.json()).then(s=>{
   if(s.available&&typeof s.provider==='string'&&Number.isSafeInteger(s.remaining)){
    setProvider(s.provider);setRemaining(s.remaining);setGuest(s.guest===true);
   }
  }).catch(()=>{ /* Practice remains available offline. */ });
  return ()=>controller.abort();
 },[hosted]);
 const {game,set,ready,story:p,c,warning,blocked,isTtsSpeaking,setTtsSpeaking,messages,accept,retry,dismiss,addChunk}=store;
 const [panel,open]=useState<Panel>(null),[text,write]=useState(''),[busy,wait]=useState(false);
 const [hints,showHints]=useState(false),[error,report]=useState('');
 const box=useRef<HTMLTextAreaElement>(null),overlay=useRef<HTMLDivElement>(null);
 const [playlist]=useState(()=>c.music.map(file=>assetPath(c,file)));
 const last=p.turns.at(-1)?.reply;
 const check=validate(text,c,game.learnedWords);
 const staged=c.stages.length>0;
 const first=!creator&&staged&&!warning&&!p.seen.includes(p.stage);
 const place=first?'Phrasebook':panel;
 const mood=last?.emotion_state||'neutral';
 const advice=practiceMode?suggestions(p,c):last?.reply_hints||suggestions(p,c);
 useEffect(()=>{if(!busy&&ready&&!place&&matchMedia('(min-width:801px)').matches)box.current?.focus()},[busy,ready,place]);
 function close(){if(first)dismiss();open(null)}
 async function startAI(){
  ask(false);wait(true);report('');
  try{
   const res=await fetch('/api/ai/start',{method:'POST'});
   const data=await res.json();
   if(!res.ok||!Number.isSafeInteger(data.remaining)||data.remaining<1)throw Error();
   setRemaining(data.remaining);setAI(true);
  }catch{report('AI service unavailable. Continue in Practice or try again.')}
  finally{wait(false)}
 }
 function lockMessage(word:typeof check.locked[number]){
  return 'Locked! You already learned this word. Use: '+word.hanzi+' ('+word.pinyin+')';
 }
 async function submit(){
  if(!check.valid||busy)return;
  const value=text.trim();
  wait(true);report('');showHints(false);
  try{
   let reply:ChatTurnResponse;
   if(practiceMode)reply=practice(value,c,p,game.unlocks);
   else{
    const history=[{role:'assistant',content:c.greeting.text},...p.turns.slice(-7).flatMap(t=>[{role:'user',content:t.text},{role:'assistant',content:t.reply.character_reply_hanzi}])];
    const res=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json',...(hosted?{'Idempotency-Key':crypto.randomUUID()}:{})},
     body:JSON.stringify({packId:c.packId,id:c.id,text:value,history:hosted?history.slice(-2):history,quests:p.quests,unlocks:game.unlocks,affection:p.affection,locked:hosted?undefined:game.learnedWords.filter(isEnglishLock).map(w=>w.english)})});
    const credits=res.headers.get('x-remaining-messages');
    if(hosted&&credits&&/^\d+$/.test(credits))setRemaining(Number(credits));
    if(guest&&credits==='0')setAI(false);
    const data=await res.json().catch(()=>null);
    if(hosted){
     if(res.status===429)throw Error('Message allowance or rate limit reached.');
     if(!res.ok&&res.status!==502)throw Error('AI service unavailable.');
     if(!res.ok||!data?.character_reply_hanzi||!Array.isArray(data.newly_learned_words)||
        tokens(value).some(word=>!data.newly_learned_words.some((w:Capture)=>w?.english===word)))throw Error('Invalid AI reply.');
    }else if(!res.ok)throw Error(data?.error||'Try sending again.');
    reply=data;
   }
   accept(value,reply);write('');
  }catch(err){
   if(hosted&&ai)setAI(false);
   report(hosted&&err instanceof TypeError?'AI service unavailable.':err instanceof Error?err.message:'Try sending again.');
  }finally{wait(false)}
 }
 if(!ready)return <div className="loading">心语</div>;
 if(blocked)return <div role="alert">{blocked} Your save is intact. Reinstall a compatible pack to resume.
  {openPacks&&<button onClick={openPacks}>Manage packs</button>}
  {openSettings&&<button onClick={openSettings}>Guest settings</button>}</div>;
 return <TtsActivity.Provider value={setTtsSpeaking}>
 {c.background&&<div aria-hidden style={{position:'fixed',inset:0,zIndex:-1,background:'center / cover no-repeat url("'+assetPath(c,c.background)+'")'}}/>}
 <header><nav>
 <div className="brand"><span><MessageCircleHeart size={25}/></span>Xinyu <em>心语</em></div>
 <button className="switch" aria-label="Switch character" disabled={busy} onClick={()=>open('Characters')}><Avatar c={c}/><span>{c.name}</span><ChevronDown size={16}/></button>
 <BgmPlayer playlist={playlist} volume={game.bgmVolume} muted={game.bgmMuted} speaking={isTtsSpeaking}
  onVolume={bgmVolume=>set(g=>({...g,bgmVolume}))}
  onMute={bgmMuted=>set(g=>({...g,bgmMuted}))}/>
 <div className="navtools">
 {openSettings&&<button aria-label="Guest settings" title="Guest settings" disabled={busy} onClick={openSettings}><Settings/></button>}
 {openPacks&&<button aria-label="Manage packs" title="Manage packs" disabled={busy} onClick={openPacks}><Layers/></button>}
 <button className="pinyin" aria-label="Pinyin" role="switch" aria-checked={game.pinyin} onClick={()=>set(g=>({...g,pinyin:!g.pinyin}))}><Languages/><span>Pinyin</span><i/></button>
 <button className="chunkSwitch" role="switch" aria-label="Highlight Known Chunks" aria-checked={game.highlightChunks}
  title="Highlight Known Chunks" onClick={()=>set(g=>({...g,highlightChunks:!g.highlightChunks}))}>
  <Highlighter/><span>Highlight Known Chunks</span>
 </button>
 {staged&&<><button aria-label="Stage Phrasebook" onClick={()=>open('Phrasebook')}><BookOpen/><span>Phrasebook</span></button>
 {(c.classic||Object.keys(c.gallery).length>0)&&<button aria-label="Gallery" onClick={()=>open('Gallery')}><Images/><span>Gallery</span></button>}</>}
 <button aria-label={'Notebook '+game.learnedWords.length} className="notebook" onClick={()=>open('Notebook')}><NotebookPen/><span>Notebook</span><b>{game.learnedWords.length}</b></button>
 </div></nav></header>
 {warning&&<div role="alert">{warning}</div>}
 {creator&&<CreatorTools creator={creator} store={store}/>}
 <main className="grid">
 <Scene c={c} p={p} unlocks={game.unlocks} mood={mood} open={open}/>
 <section className="card chat">
 <Conversation words={game.learnedWords} highlight={game.highlightChunks} addChunk={addChunk} retry={retry} key={c.id} c={c} stage={p.stage} turns={p.turns} practiceMode={practiceMode} pinyin={game.pinyin} busy={busy} hints={hints} notebook={()=>open('Notebook')}>
  {provider&&<> · {remaining} {guest?'AI exchange':'message'}{remaining!==1&&'s'}
   {(!guest||remaining>0)&&<button className="mined" disabled={busy} onClick={()=>ai?setAI(false):ask(true)}>{ai?'Use Practice':guest?'Try AI free':'Try AI'}</button>}
  </>}
 </Conversation>
 {consent&&<Modal title="AI chat" kind="popup" close={()=>ask(false)}>
  <h2>{guest?'Start your free trial?':'Start AI chat?'}</h2>
  <p>{provider} receives your current message, up to 2 recent lines of dialogue, character and language context, and quest progress. Saving a chunk sends the selection and its sentence. Your notebook stays local.</p>
  <p>You have {remaining} messages left. Each accepted reply uses one message.</p>
  <div className="flex"><button onClick={()=>ask(false)}>Stay in Practice</button>
   <button className="primary" onClick={startAI}>Start AI</button></div>
 </Modal>}
 <div className="composer">
 <div className="hintHead"><button aria-expanded={hints} disabled={busy} onClick={()=>showHints(!hints)}><Lightbulb size={16}/>Need a hint?<ChevronDown size={14}/></button>
 {c.classic&&<button onClick={()=>open('Phrasebook')}><Sparkles size={14}/>Phrase bonus +3</button>}</div>
 {hints&&<div className="hints">{advice.map((a,i)=><button key={i} onClick={()=>{write(a.hanzi);showHints(false);report('');box.current?.focus()}}><small>{a.tone}</small><b lang="zh">{a.hanzi}</b>{game.pinyin&&<span>{a.pinyin}</span>}{a.english}</button>)}</div>}
 {check.locked.map(w=><div role="alert" key={w.id} title={lockMessage(w)}><b>{w.english}</b> · {lockMessage(w)}</div>)}
 {messages.map((message,i)=><div role="status" key={i}>{message}</div>)}
 {error&&<div role="alert">{error}{provider&&!ai&&<button onClick={()=>report('')}>Continue in Practice</button>}</div>}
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
 place==='Characters'?<Partners characters={roster.filter(x=>available(x,game.unlocks,'character',x.id))} stories={game.stories} id={c.id} change={id=>{set(g=>({...g,id}));write('');report('');showHints(false);close()}}/>:<Gallery c={c} p={p}/>}
 </Modal>}
 </TtsActivity.Provider>
}
