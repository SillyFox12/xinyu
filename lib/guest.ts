import {classicId} from './packFormat';
import {experimentReport,learningSummary,safeEvent,type Options,type TrialEvent} from './trialAnalytics';
import {checkStories,gameKey,mismatch,writeVerified,type Save} from './saveGame';

export const packKey='xinyu.packs.v1';
export const backupKey='xinyu.backup.v1';
const guestKey='xinyu.guest.v1';
const uuid=/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export function guestSession(disk:Storage,now:number) {
  const prior=JSON.parse(disk.getItem(guestKey)??'null');
  if(prior?.expiresAt>now) return prior;
  const guest={guestId:prior?.guestId??crypto.randomUUID(),sessionId:crypto.randomUUID(),expiresAt:now+30*60*1000};
  writeVerified(disk,guestKey,JSON.stringify(guest));
  return guest;
}

// Local simulation only. Neither identity nor consent travels with a save.
export function handoff(disk:Storage,guestId:string,accountId:string) {
  if(!guestId||!accountId||JSON.parse(disk.getItem(guestKey)??'null')?.guestId!==guestId) return false;
  const key=guestKey+':'+guestId;
  if(disk.getItem(key)===null) writeVerified(disk,key,accountId);
  return disk.getItem(key)===accountId;
}

export function measure(consent:boolean,input:unknown[],options:Options={}) {
  const counts={visit:0,start:0,exchange:0,learning:0,return:0,upgrade_intent:0};
  type Event={name:keyof typeof counts;id:string;sessionId:string;at:number};
  const events:(Event|TrialEvent)[]=[];
  const trials:TrialEvent[]=[];
  if(consent&&options.local){
    const summary=learningSummary(options.local);
    return {events:summary?[summary]:[],counts};
  }
  const seen=new Set<string>();
  if(consent) for(const value of input) {
    if(!value||typeof value!=='object') continue;
    const {name,id,sessionId,at}=value as Event;
    if(typeof name!=='string'||!Number.isSafeInteger(at)||
       typeof id!=='string'||!uuid.test(id)||typeof sessionId!=='string'||!uuid.test(sessionId)||seen.has(id)) continue;
    if('cohort' in value||'participantId' in value||'pack' in value){
      if(!safeEvent(value,uuid)) continue;
      trials.push(value);
      events.push(value);
    }else if(Object.hasOwn(counts,name)) events.push({name,id,sessionId,at});
    else continue;
    seen.add(id);
    if(Object.hasOwn(counts,name)) counts[name]++;
  }
  if(consent&&options.asOf!==undefined) return {events,counts,report:experimentReport(trials,options.asOf,options.coverage)};
  return {events,counts};
}

type ProgressFile={version:1;save:Save;selection:{selected:string;disabled:string[]}};
type Packs=Parameters<typeof mismatch>[0][];
function check(valid:boolean) {
  if(!valid) throw Error('Invalid or unsupported progress file.');
}
function fields(value:object,...keys:string[]) {
  check(!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&
    keys.every(k=>Object.hasOwn(value,k)));
}
function strings(values:string[]) {
  return Array.isArray(values)&&values.every(v=>typeof v==='string');
}
function readFile(file:string) {
  const data:ProgressFile=JSON.parse(file);
  fields(data,'version','save','selection');
  const {selection,save}=data;
  fields(selection,'selected','disabled');
  check(data.version===1&&typeof selection.selected==='string'&&strings(selection.disabled));
  fields(save,'preferences','learnedWords','packs');
  const {preferences:p,learnedWords,packs}=save;
  fields(p,'bgmVolume','bgmMuted','pinyin','highlightChunks');
  check(Number.isFinite(p.bgmVolume)&&p.bgmVolume>=0&&p.bgmVolume<=1&&
    [p.bgmMuted,p.pinyin,p.highlightChunks].every(v=>typeof v==='boolean'));
  check(Array.isArray(learnedWords)&&learnedWords.every(w=>strings([w.id,w.hanzi,w.english,w.pinyin,
    w.context_note,w.character_name,w.source_sentence_hanzi,w.source_sentence_pinyin])&&
    (!w.image_url||w.image_url.startsWith('/sprites/')||w.image_url.startsWith('/api/pack-asset?'))&&
    Number.isSafeInteger(w.mandarin_usage_count)&&w.mandarin_usage_count>=0));
  check(typeof packs==='object'&&!Array.isArray(packs)&&Object.keys(packs).length>0);
  for(const pack of Object.values(packs)) {
    fields(pack,'id','version','stories','variables','types','score','stages','unlocks');
    check(strings([pack.id,pack.version])&&strings(pack.unlocks)&&Array.isArray(pack.stages)&&
      Number.isFinite(pack.score.minimum)&&Number.isFinite(pack.score.maximum));
    checkStories(pack);
    for(const story of Object.values(pack.stories)) {
      check(strings(story.quests)&&story.turns.every(({reply})=>strings([reply.character_reply_hanzi,
        reply.character_reply_pinyin,reply.english_translation])&&
        reply.newly_learned_words.every(w=>strings([w.english,w.hanzi,w.pinyin]))));
    }
    for(const [id,value] of Object.entries(pack.variables))
      check((typeof value==='boolean'||Number.isFinite(value))&&typeof value===pack.types[id]);
  }
  return data;
}

export function exportProgress(disk:Storage) {
  const save=JSON.parse(disk.getItem(gameKey)??'null');
  const selection=JSON.parse(disk.getItem(packKey)??'null')??{selected:classicId,disabled:[]};
  const file=JSON.stringify({version:1,save,selection});
  readFile(file);
  return file;
}

function inspect(disk:Storage,file:string,packs:Packs) {
  const data=readFile(file);
  const current:Save|null=JSON.parse(disk.getItem(gameKey)??'null');
  const conflicts:string[]=[],unavailable:string[]=[];
  for(const [id,saved] of Object.entries(data.save.packs)) {
    const installed=packs.find(p=>p.id===id);
    if(!installed||installed.enabled===false||data.selection.disabled.includes(id)||mismatch(installed,saved))
      unavailable.push(id);
    if(current?.packs[id]&&JSON.stringify(current.packs[id])!==JSON.stringify(saved)) conflicts.push(id);
  }
  return {data,conflicts,unavailable};
}

export function previewImport(disk:Storage,file:string,packs:Packs) {
  const {conflicts,unavailable}=inspect(disk,file,packs);
  return {conflicts,unavailable};
}

// localStorage has no multi-key transaction. Undo successful writes in reverse order.
function replace(disk:Storage,changes:[string,string|null][]) {
  const undo:[string,string|null][]=[];
  function write(key:string,value:string|null) {
    if(value===null) disk.removeItem(key);
    else writeVerified(disk,key,value);
  }
  try {
    for(const [key,value] of changes) {
      const old=disk.getItem(key);
      if(old===value) continue;
      write(key,value);
      undo.unshift([key,old]);
    }
  } catch(error) {
    for(const [key,value] of undo) write(key,value);
    throw error;
  }
}

export function importProgress(disk:Storage,file:string,packs:Packs,confirmed:boolean) {
  if(!confirmed) throw Error('Import requires confirmation.');
  const {data}=inspect(disk,file,packs);
  const backup=JSON.stringify([disk.getItem(gameKey),disk.getItem(packKey)]);
  replace(disk,[[backupKey,backup],[packKey,JSON.stringify(data.selection)],[gameKey,JSON.stringify(data.save)]]);
}

export function restoreProgress(disk:Storage) {
  const [save,selection]=JSON.parse(disk.getItem(backupKey)??'null');
  replace(disk,[[packKey,selection],[gameKey,save],[backupKey,null]]);
}
