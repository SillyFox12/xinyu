import {Fragment,useEffect,useRef,useState} from 'react';
import {LockKeyhole,Eye,EyeOff,GraduationCap,Coffee} from 'lucide-react';
import {type Character} from '../data/characters';
import type {Turn,LearnedEntry} from '../lib/gameEngine';
import {ChunkReader,ChunkText} from './Chunks';
import {CoachNote} from './CoachNote';
import type {ChatTurnResponse} from '../lib/chat';
import {Avatar} from './Panels';
import {Sound} from './Sound';

function Bubble({c,reply,pinyin}:{c:Character;reply?:ChatTurnResponse;pinyin:boolean}){
 const [meaning,reveal]=useState(false),[tip,explain]=useState(false);
 const [h,py,en]=reply?[reply.character_reply_hanzi,reply.character_reply_pinyin,reply.english_translation]:[c.greeting.text,c.greeting.pronunciation,c.greeting.translation];
 return <div className="incoming"><Avatar c={c}/><div className="bubble">
 {pinyin&&<div className="roman">{py}</div>}
 <ChunkText hanzi={h} pinyin={py} english={en}/>
 {meaning&&<p>{en}</p>}
 <div className="tools"><Sound c={c} text={h} label/><Sound c={c} text={h} label slow/>
 <button onClick={()=>reveal(!meaning)} aria-expanded={meaning}>{meaning?<EyeOff/>:<Eye/>}{meaning?'Hide':'Translate'}</button>
 {!reply&&c.tip&&<button onClick={()=>explain(!tip)} aria-expanded={tip}><GraduationCap/>Grammar tip</button>}</div>
 {tip&&<div className="tip">{c.tip}</div>}
 </div></div>
}
export function Conversation({c,stage,turns,practiceMode,pinyin,busy,hints,notebook,retry,words,highlight,addChunk,children}:{children?:React.ReactNode;words:LearnedEntry[];highlight:boolean;addChunk:(entry:LearnedEntry)=>void;retry:(index:number,attempt:string)=>void;c:Character;stage:number;turns:Turn[];practiceMode:boolean;pinyin:boolean;busy:boolean;hints:boolean;notebook:()=>void}){
 const staged=c.stages.length>0;
 const feed=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(feed.current)feed.current.scrollTop=feed.current.scrollHeight},[turns.length,busy,hints]);
 return <>
 <div className="chatHead"><div className="stageIcon"><Coffee size={21}/></div><div><small>Stage 0{stage}</small><h3>{c.stages[stage-1]?.name??c.scene}</h3></div>
 <span title={practiceMode?'Scripted replies and a limited English dictionary':'AI conversation'}>{practiceMode?'Practice mode':'AI chat'}{children}</span></div>
 <ChunkReader c={c} stage={stage} words={words} highlight={highlight} addChunk={addChunk} practiceMode={practiceMode}>
 <div className="feed" ref={feed} aria-live="polite">
 <div className="divider"><i/>{c.scene}<i/></div>
 <Bubble c={c} pinyin={pinyin}/>
 {turns.map(({text,reply,gain,bonus},i)=><Fragment key={i}>
 <div className={staged?"playerTurn outgoing":"playerTurn"}>
  <span className={staged?undefined:"outgoing"} lang="zh">{text}</span>
  <CoachNote c={c} turn={turns[i]} pinyin={pinyin} onCorrect={attempt=>retry(i,attempt)}/>
  {staged&&<small>{gain>0?'+':''}{gain} {c.classic?'♥':c.score.name} {bonus?' · Phrase +3':''}</small>}</div>
 <Bubble c={c} pinyin={pinyin} reply={reply}/>
 {reply.newly_learned_words.map(w=><button key={w.english} className="mined" onClick={notebook}><LockKeyhole size={13}/>{w.english} → {w.hanzi} {pinyin?w.pinyin:''}</button>)}
 </Fragment>)}
 {busy&&<div className="incoming"><Avatar c={c}/><div className="bubble">•••</div></div>}
 </div>
 </ChunkReader>
 </>
}
