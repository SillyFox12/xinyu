import {OfflinePreview} from '../hooks/useGameStore';
import {useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowRight,Check,ChevronRight,Download,Heart,LockKeyhole,Search,Sparkles,X,MapPin} from 'lucide-react';
import {milestones,primers,type Character,type Id} from '../data/characters';
import {mastered,isEnglishLock,type Progress,type Word} from '../lib/gameEngine';
import {selectWords,tsv} from '../lib/ankiExport';
import {classicId} from '../lib/packFormat';
import {Sound} from './Sound';

export const assetPath=(c:Character,file:string)=>'/api/pack-asset?'+new URLSearchParams({pack:c.packId,file});
export const spritePath=(c:Character,m=0)=>c.portrait==='default'?'':c.packId===classicId
 ? '/sprites/'+c.id+'/'+m+'.svg' : assetPath(c,c.portrait);
const fallback='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 100 100%22%3E%3Crect width=%22100%22 height=%22100%22 fill=%22%23646186%22/%3E%3Ccircle cx=%2250%22 cy=%2237%22 r=%2220%22 fill=%22white%22/%3E%3Ccircle cx=%2250%22 cy=%22105%22 r=%2243%22 fill=%22white%22/%3E%3C/svg%3E';
export function sprite(c:Character,m=0){
 const file=c.gallery[m]??c.portrait;
 if(file==='default')return fallback;
 return 'xinyuArt' in globalThis ? artwork(spritePath(c,m))
  : assetPath(c,file);
}
function artwork(path:string){
 return (globalThis as {xinyuArt?:Record<string,string>}).xinyuArt?.[path]||path;
}
export function Avatar({c}:{c:Character}){return <img className="avatar" src={sprite(c)} onError={e=>{if(e.currentTarget.src!==fallback)e.currentTarget.src=fallback}} alt=""/>}
export function Modal({title,children,close,kind}:{title:string;children:ReactNode;close:()=>void;kind:string}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const el=ref.current!;el.showModal();
  return ()=>el.close();
 },[]);
 return <dialog className={kind} ref={ref} aria-label={title} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}>
  <section><button className="close" aria-label="Close" onClick={close}><X size={19}/></button>{children}</section>
 </dialog>
}
export function Briefing({c,p,close,first}:{c:Character;p:Progress;close:()=>void;first:boolean}){
 const stage=c.stages[p.stage-1];
 const phrases=c.classic?primers[p.stage-1]:stage.hints.map(h=>[h.text,h.pronunciation,h.translation]);
 return <Modal title="Stage Briefing" kind="brief" close={close}>
  <div className="cover" style={{backgroundImage:'url("'+sprite(c,c.classic?(p.stage-1)*25:0)+'")'}}>
   <div className="place"><MapPin size={14}/>{c.scene}</div>
   <div className="coverText"><span>{c.hsk}　·　{c.level}</span><h2>{c.name} <small>{c.hanzi}</small></h2>{c.role}</div>
  </div>
  <div className="primer">
   <div className="eyebrow">Stage briefing　/　0{p.stage}</div>
   <h1>{c.stages[p.stage-1]?.name}</h1>
   <p>{c.classic?<>Try one of these phrases for <strong><Heart size={14} fill="currentColor"/> +3 affection</strong> per turn.</>:stage.guidance}</p>
   <div className="phrases">{phrases.map(([h,py,en],i)=><div className="phrase" key={h}>
    <div className="num">{String(i+1).padStart(2,'0')}</div><div><b lang="zh">{h}</b><small>{py}</small></div><span>{en}</span><Sound c={c} text={h}/>
   </div>)}</div>
   <button className="primary" onClick={close}>{first?'Start chatting':'Back to chat'}<ArrowRight size={18}/></button>
  </div>
 </Modal>
}
export function Partners({characters,change,stories,id}:{characters:Character[];change:(id:Id)=>void;stories:Record<Id,Progress>;id:Id}){
 return <><div className="eyebrow">Characters</div><h2>Choose a partner</h2>
 {characters.map(c=><button className={'partner '+(c.id===id?'active':'')} key={c.id} onClick={()=>change(c.id)}>
  <Avatar c={c}/><div><b>{c.name} · {c.hanzi}</b><small>{c.hsk} · {c.max_english_words} EN · Stage {stories[c.id].stage} · {c.classic?'♥':c.score.name} {stories[c.id].affection}{c.classic?'%':''}</small>
  <span>{c.topics.replaceAll(', ',' · ')}</span></div>{c.id===id?<Check/>:<ChevronRight/>}
 </button>)}</>
}
export function Gallery({c,p}:{c:Character;p:Progress}){
 const [show,set]=useState(0);
 return <><div className="eyebrow">{c.name}　/　{p.gallery.length} of 4</div><h2>Gallery</h2>
 {show?<button className="largeArt" onClick={()=>set(0)}><img src={sprite(c,show)} alt={c.name+' outfit'}/>Back to gallery</button>:
 <div className="gallery">{milestones.map((m,i)=><button key={m} disabled={!p.gallery.includes(m)} onClick={()=>set(m)}>
 {p.gallery.includes(m)?<img src={sprite(c,m)} alt=""/>:<span><LockKeyhole size={26}/>{m} affection</span>}
 {['Rose garden','Blue hour','Wisteria','Starry night'][i]}</button>)}</div>}</>
}
export function download(blob:Blob,name:string){
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),30000);
}
export function Notebook({characters,words,mark}:{characters:Character[];words:Word[];mark:(selected:Word[])=>void}){
 const [query,search]=useState(''),[onlyNew,toggle]=useState(true),[busy,wait]=useState(false),[message,note]=useState('');
 const selected=selectWords(words,onlyNew);
 const clean=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
 const visible=words.filter(w=>clean([w.english,w.hanzi,w.pinyin,w.source_sentence_hanzi,w.character_name].join(' ')).includes(clean(query.trim()))).reverse();
 const speaker=(w:Word)=>characters.find(c=>w.characterId
  ? c.packId===w.packId&&c.id===w.characterId : c.name===w.character_name)??characters[0];
 const standalone=useContext(OfflinePreview)||'xinyuArt' in globalThis;
 async function save(textOnly:boolean){
  wait(true);note('');
  try{
   if(textOnly)download(new Blob([tsv(selected)],{type:'text/tab-separated-values;charset=utf-8'}),'Xinyu.tsv');
   else{
    const res=await fetch('/api/anki',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(selected)});
    if(!res.ok)throw Error();
    const blob=await res.blob();
    if(!blob.size)throw Error();
    download(blob,'Xinyu.apkg');
   }
   mark(selected);note('Download started for '+selected.length+' cards.');
  }catch{note('Audio deck unavailable. Try the text-only TSV export.')}finally{wait(false)}
 }
 return <><div className="eyebrow">Sentence mining　/　{words.length} {words.length===1?'word':'words'}</div><h2>Vocabulary notebook</h2>
 <label className="search"><Search size={17}/><input aria-label="Search notebook" placeholder="Search English, Hanzi or Pinyin" value={query} onChange={e=>search(e.target.value)}/></label>
 <div className="entries">{!visible.length&&<div className="empty"><Sparkles/><h3>{words.length?'No matching words':'Your first word awaits'}</h3>
 {!words.length&&<p>Select 1–15 characters in a reply and choose <b>+ Save Chunk</b>. You can also type “我喜欢喝 coffee。” to learn 咖啡. Use either kind of entry in three messages to master it.</p>}</div>}
 {visible.map(w=><article key={w.id}>
 {isEnglishLock(w)?
  <div className="word"><b>{w.english}</b><LockKeyhole size={14} aria-label="Locked"/><ArrowRight size={15}/><b lang="zh">{w.hanzi}</b>{w.pinyin}<Sound c={speaker(w)} text={w.hanzi}/></div>:
  <div className="savedChunk">
   {w.image_url&&<img alt={w.character_name+' scene'} src={artwork(w.image_url)} onError={e=>{e.currentTarget.hidden=true}}/>}
   <div><div className="chunkTitle"><b lang="zh">{w.hanzi}</b><span>Chunk</span></div>
    <small>{w.pinyin}</small>{w.english}
   </div>
   <Sound c={speaker(w)} text={w.hanzi}/>
  </div>}
 <div lang="zh">{w.source_sentence_hanzi}</div><small>{w.source_sentence_pinyin}</small><p>{w.context_note}</p>
 <small>{w.character_name} · {new Date(w.learned_at).toLocaleDateString()} {w.exported_to_anki?' · Exported':''}</small>
 <strong>{mastered(w)?'✓ Mastered':w.mandarin_usage_count+'/3 uses'}</strong>
 </article>)}</div>
 <footer><select aria-label="Export selection" value={onlyNew?'new':'all'} onChange={e=>toggle(e.target.value==='new')}>
 <option value="new">Export unexported words only</option><option value="all">Export full deck</option></select>
 <button className="primary" disabled={!selected.length||busy} onClick={()=>save(standalone)}><Download size={17}/>{busy?'Preparing…':'Export to Anki ('+(standalone?'.tsv':'.apkg')+') · '+selected.length}</button>
 {!standalone&&<button disabled={!selected.length||busy} onClick={()=>save(true)}>Text only (.tsv)</button>}
 <small role="status">{message}</small></footer></>
}
