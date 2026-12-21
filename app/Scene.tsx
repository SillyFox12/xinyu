import {useEffect,useRef} from 'react';
import {Heart,MapPin,LockKeyhole,Flag,ChevronDown,ChevronRight,Check} from 'lucide-react';
import {milestones,questIds,quests,stages,type Character} from '../data/characters';
import {eligibleQuests,type Progress} from '../lib/gameEngine';
import type {ChatTurnResponse} from '../lib/chat';
import {sprite} from './Panels';
export function Scene({c,p,unlocks,mood,open}:{c:Character;unlocks:string[];p:Progress;mood:ChatTurnResponse['emotion_state'];open:(s:'Gallery'|'Phrasebook')=>void}){
 const tasks=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  const narrow=matchMedia('(max-width:800px)');
  const resize=()=>{if(tasks.current)tasks.current.open=!narrow.matches};
  resize();
  narrow.addEventListener('change',resize);
  return ()=>narrow.removeEventListener('change',resize);
 },[]);
 const {name,minimum,maximum}=c.score;
 const objectives=eligibleQuests(c,p.affection,p.quests,unlocks);
 const goal=p.stage===1?'Complete all five and reach 30 affection.':p.stage===2?'Reach 65 affection for After hours.':'Reach 100 affection to complete your gallery.';
 return <aside>
 <section className="card profile">
 <div className={'portrait '+mood} style={{backgroundImage:'url("'+sprite(c,c.classic?(p.stage-1)*25:0)+'")'}}>
 <div className="place"><MapPin size={14}/>{c.scene}</div>
 <div className="mood">{mood==='neutral'?c.hsk:mood}</div>
 <div className="coverText"><h2>{c.name} <small>{c.hanzi}</small></h2>{c.role}</div>
 </div>
 {!c.classic&&c.stages.length>0&&<div className="affection">
  <div className="flex items-center justify-between"><b>{name}</b><span><strong>{p.affection}</strong> / {maximum}</span></div>
  <progress aria-label={name} aria-valuemin={minimum} aria-valuemax={maximum} aria-valuenow={p.affection}
   max={maximum-minimum} value={p.affection-minimum} style={{width:'100%',accentColor:'var(--red)'}}/>
 </div>}
 {c.classic&&<div className="affection">
 <div className="flex items-center justify-between"><b><Heart fill="currentColor" size={17}/>Affection</b><span><strong>{p.affection}</strong> / 100</span></div>
 <button className="segments" aria-label="View affection milestones" onClick={()=>open('Gallery')}>
 {milestones.map(m=><span key={m}><i style={{width:Math.max(0,Math.min(100,4*(p.affection-m+25)))+'%'}}/><small className={p.gallery.includes(m)?'won':''}>{p.gallery.includes(m)?<Check/>:<LockKeyhole/>}{m}</small></span>)}
 </button></div>}
 </section>
 {!c.classic&&c.quests.length>0&&<details className="card tasks" ref={tasks}>
  <summary><Flag size={17}/><b>Objectives</b><span>{p.quests.length} / {c.quests.length}</span><ChevronDown size={15}/></summary>
  <div className="taskBody">
   {objectives.map(q=><button key={q.id} onClick={()=>open('Phrasebook')}>{q.name}<ChevronRight size={14}/></button>)}
   {!objectives.length&&<small>{p.quests.length===c.quests.length?'All objectives complete':'Keep practicing to unlock more objectives.'}</small>}
  </div>
 </details>}
 {c.classic&&<details className="card tasks" ref={tasks}>
 <summary><Flag size={17}/><b>Stage {p.stage} · {p.stage===1?'Micro-quests':stages[p.stage-1]}</b>
 <span>{p.stage===1?p.quests.length+' / 5':p.affection+'%'}</span><ChevronDown size={15}/></summary>
 <div className="taskBody">
 {p.stage===1&&quests.map((q,i)=><button key={q} className={p.quests.includes(questIds[i])?'done':''} onClick={()=>open('Phrasebook')}>
 <i>{p.quests.includes(questIds[i])&&<Check size={13}/>}</i>{q}<ChevronRight size={14}/></button>)}
 <small>{goal}</small></div>
 </details>}
 </aside>
}
