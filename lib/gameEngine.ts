import type {ChatTurnResponse} from './chat';
import {characters,primers,type Character} from '../data/characters';
export type Capture={english:string;hanzi:string;pinyin:string;context_note:string;source_sentence_hanzi:string;source_sentence_pinyin:string};
export type LearnedEntry=Capture & {packId?:string;characterId?:string;entry_type?:'chinglish_lock'|'harvested_chunk';image_url?:string;id:string;character_name:string;learned_at:string;mandarin_usage_count:number;exported_to_anki:boolean};
export type Word=LearnedEntry;
export type ChunkDefinition={hanzi:string;pinyin:string;english_meaning:string;usage_note:string};
export type ChunkSource=Pick<LearnedEntry,'character_name'|'source_sentence_hanzi'|'source_sentence_pinyin'> & {image_url:string};
export type Segment={text:string;entry?:LearnedEntry;status:'unknown'|'learning'|'mastered'};
export function prepareChunkSelection(rawSelection:string):string|null {
 const text=rawSelection.replace(/^[。！？，、\s]+|[。！？，、\s]+$/gu,'');
 return /[\u4e00-\u9fa5]/u.test(text) && [...text].length<=15 ? text : null;
}

export function isDuplicateChunk(hanzi:string,existingNotebook:LearnedEntry[]):boolean {
 return existingNotebook.some(entry=>entry.hanzi===hanzi);
}

export function segmentKnownChunks(sentenceHanzi:string,notebook:LearnedEntry[]):Segment[] {
 const segments:Segment[]=[];
 const byStart=new Map<string,LearnedEntry[]>();
 for(const entry of notebook) {
  if(!entry.hanzi) continue;
  const key=entry.hanzi[0];
  if(!byStart.has(key)) byStart.set(key,[]);
  byStart.get(key)!.push(entry);
 }
 let start=0, i=0;
 while(i<sentenceHanzi.length) {
  let match:LearnedEntry|undefined;
  for(const candidate of byStart.get(sentenceHanzi[i])??[]) {
   if((!match || candidate.hanzi.length>match.hanzi.length) && sentenceHanzi.startsWith(candidate.hanzi,i)) match=candidate;
  }
  if(!match) { i++; continue; }
  if(start<i) segments.push({text:sentenceHanzi.slice(start,i),status:'unknown'});
  segments.push({text:match.hanzi,entry:match,status:mastered(match)?'mastered':'learning'});
  i+=match.hanzi.length;
  start=i;
 }
 if(start<i) segments.push({text:sentenceHanzi.slice(start),status:'unknown'});
 return segments;
}

export function harvestChunk(definition:ChunkDefinition,source:ChunkSource,at:string):LearnedEntry {
 const {hanzi,pinyin,english_meaning,usage_note}=definition;
 return {...source,id:'chunk:'+hanzi,entry_type:'harvested_chunk',hanzi,pinyin,
   english:english_meaning,context_note:usage_note,learned_at:at,mandarin_usage_count:0,exported_to_anki:false};
}

export const isEnglishLock=(entry:LearnedEntry)=>(entry.entry_type??'chinglish_lock')==='chinglish_lock';

export type Turn = {
 text:string;
 reply:ChatTurnResponse;
 gain:number;
 bonus:number;
 practiced?:boolean;
};

export function validateCorrectionDrill(userAttempt:string, targetHanzi:string):boolean {
 const clean = (s:string) => s.replace(/[。！？，、\s]/g,'');
 const target = clean(targetHanzi);
 return target.length > 0 && clean(userAttempt) === target;
}

type ConversationState = Progress & {turns:Turn[]};
export function completeCorrectionDrill(story:ConversationState, index:number, attempt:string,c?:Character):ConversationState {
 const turn = story.turns[index];
 const note = turn?.reply.grammar_correction;
 if (!note?.has_error || turn.practiced || !validateCorrectionDrill(attempt,note.corrected_hanzi)) {
  return story;
 }
 // A retry earns one point, independent of phrases or quest credit in the original turn.
 const turns = story.turns.map((t,i) => i === index ? {...t,practiced:true} : t);
 return {...story,...progressWithPoints(story,1,[],c),turns};
}
export type Progress={affection:number;stage:number;quests:string[];gallery:number[]};
export const emptyProgress=():Progress=>({affection:0,stage:1,quests:[],gallery:[]});
export const tokens=(s:string)=>(s.match(/[a-zA-Z]+/g)??[]).map(w=>w.toLowerCase());
export function validate(text:string,c:Character,words:Word[]){
 const english=tokens(text);
 const locked=words.filter(w=>isEnglishLock(w)&&english.includes(w.english));
 return {count:english.length,locked,valid:!!text.trim()&&text.length<=500&&english.length<=c.max_english_words&&!locked.length};
}
export const mastered=(w:Word)=>w.mandarin_usage_count>=3;
export function updateWords(words:Word[],text:string,captures:Capture[],name:string,at:string):Word[]{
 const updated=words.map(w=>text.includes(w.hanzi)?{...w,mandarin_usage_count:w.mandarin_usage_count+1}:w);
 for(const item of captures){
  const english=item.english.toLowerCase();
  if(!updated.some(w=>isEnglishLock(w)&&w.english===english)) updated.push({...item,entry_type:'chinglish_lock',english,id:english,character_name:name,learned_at:at,mandarin_usage_count:0,exported_to_anki:false});
 }
 return updated;
}
type StageRules={stages:{threshold:number;requiredQuests:string[]}[]};
export function stageFor(score:number,done:readonly string[],c:StageRules=characters[0]){
 let stage=1;
 for(const [index,s] of c.stages.entries()){
  if(score<s.threshold || !s.requiredQuests.every(q=>done.includes(q)))break;
  stage=index+1;
 }
 return stage;
}

export function eligibleQuests(c:Character,score:number,done:string[]){
 return c.quests.filter(q=>!done.includes(q.id)&&score>=q.minimumScore&&q.requiredQuests.every(id=>done.includes(id)));
}
export const bonus=(text:string,stage:number,c:Character=characters[0])=>c.classic&&primers[stage-1].some(p=>new RegExp(p[3]).test(text.replace(/\s/g,'')))?3:0;
export function advance(before:Progress,text:string,delta:number,completed:string[],c?:Character):Progress{
 return progressWithPoints(before,delta+bonus(text,before.stage,c),completed,c);
}
function progressWithPoints(before:Progress,points:number,completed:string[],c:Character=characters[0]):Progress{
 const {minimum,maximum,milestones}=c.score;
 const affection=Math.min(maximum,Math.max(minimum,before.affection+points));
 const allowed=c.classic?c.requiredQuests:eligibleQuests(c,before.affection,before.quests).map(q=>q.id);
 const quests=[...new Set([...before.quests,...completed.filter(q=>allowed.includes(q))])];
 return {affection,quests,stage:stageFor(affection,quests,c),gallery:milestones.filter(m=>before.gallery.includes(m)||affection>=m)};
}
