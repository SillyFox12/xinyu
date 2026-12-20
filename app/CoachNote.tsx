import {useEffect, useId, useRef, useState} from 'react';
import {ChevronDown} from 'lucide-react';
import type {Character} from '../data/characters';
import {validateCorrectionDrill, type Turn} from '../lib/gameEngine';
import {Sound} from './Sound';

type Props = {
 c:Character;
 turn:Turn;
 pinyin:boolean;
 onCorrect:(attempt:string)=>void;
};

export function CoachNote({c,turn,pinyin,onCorrect}:Props) {
 const note = turn.reply.grammar_correction;
 const [open,setOpen] = useState(false);
 const [showReading,toggleReading] = useState<boolean>();
 const [practicing,start] = useState(false);
 const [attempt,write] = useState('');
 const [wrong,flag] = useState(false);
 const id = useId();
 const card = useRef<HTMLElement>(null);
 const result = useRef<HTMLDivElement>(null);
 const visible = showReading ?? pinyin;

 useEffect(() => {
  const panel = card.current;
  if (!open || !panel) return;
  const reveal = () => {
   const target = result.current ?? panel.querySelector('form') ?? panel;
   target.scrollIntoView({block:target === panel ? 'start' : 'nearest'});
  };
  reveal();
  const observer = new ResizeObserver(reveal);
  observer.observe(panel);
  return () => observer.disconnect();
 },[open,practicing,wrong,turn.practiced]);

 if (!note?.has_error) return <small className="coachBadge natural">✓ Natural Mandarin</small>;
 const type = note.error_type.replaceAll('_',' ');
 return <>
  <button className="coachBadge coachTip" aria-expanded={open} aria-controls={id}
   title={'✎ 1 Tip ('+note.error_type+')'} onClick={()=>setOpen(!open)}>
   ✎ 1 Grammar Tip ({type}) <ChevronDown size={13}/>
  </button>
  {turn.practiced && <div ref={result} className="drillResult" role="status">
   <b>✓ Practiced</b> <strong>+1 Bonus {c.score.name}</strong>
  </div>}
  {open && <section ref={card} className="coachCard" id={id} aria-label="Coach’s note">
   <div className="coachDiff">
    <div><small>You wrote:</small><del lang="zh">{turn.text}</del></div>
    <div>
     <small>More natural:</small>
     <b lang="zh">{note.corrected_hanzi}</b>
     {visible && <div className="reading">{note.corrected_pinyin}</div>}
     <div className="coachActions">
      <button onClick={()=>toggleReading(!visible)}>{visible?'Hide':'Show'} Pinyin</button>
      <Sound c={c} text={note.corrected_hanzi}/>
     </div>
    </div>
   </div>
   <p>{note.short_explanation}</p>
   {!turn.practiced && (practicing ?
    <form onSubmit={e=>{
     e.preventDefault();
     if (!validateCorrectionDrill(attempt,note.corrected_hanzi)) return flag(true);
     onCorrect(attempt);
    }}>
     <input autoFocus lang="zh" aria-label="Corrected sentence" maxLength={500}
      placeholder="Type the corrected sentence" value={attempt}
      aria-invalid={wrong} onChange={e=>{write(e.target.value);flag(false)}}
      onKeyDown={e=>{if(e.key==='Enter' && (e.nativeEvent.isComposing||e.keyCode===229))e.preventDefault()}}/>
     <button disabled={!attempt.trim()}>Check sentence</button>
     {wrong && <div role="alert">Try again. Check the characters and their order.</div>}
    </form> :
    <button className="startDrill" onClick={()=>start(true)}>Practice Corrected Sentence</button>
   )}
  </section>}
 </>
}
