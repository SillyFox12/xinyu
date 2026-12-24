import {classicId} from './packFormat';

export type Options={
  local?:{cohort:3|5;pack:string;observations:unknown[]};
  asOf?:number;
  coverage?:{eligible:number;consenting:number;identifierResets:number};
};
const day=86_400_000;
const utc=(at:number)=>Math.floor(at/day);
const packs=[classicId,'example.physics-department'];
const count=(v:unknown)=>Number.isSafeInteger(v)&&Number(v)>=0;

type Observation={kind:string;at:number;term?:{hanzi:string;english:string};displayed?:boolean;
  accepted?:boolean;text?:string;source?:string;correct?:boolean};

export function learningSummary({cohort,pack,observations}:NonNullable<Options['local']>){
  if(!packs.includes(pack)||![3,5].includes(cohort)) return;
  const pairs=new Map<string,number>();
  const immediate=new Set<string>(),delayed=new Set<string>(),week=new Set<string>();
  const opportunities=new Set<string>(),uncertain=new Set<string>(),recognized=new Set<string>();
  let previous=0,session=0,tested=false;
  const ordered=observations.filter((v):v is Observation=>!!v&&typeof v==='object'&&'at' in v&&count(v.at))
    .sort((a,b)=>a.at-b.at);
  for(const o of ordered){
    const word=o.term?.hanzi;
    if(o.kind==='capture'&&o.displayed===true&&typeof word==='string'&&word.trim()&&
       typeof o.term?.english==='string'&&o.term.english.trim()){
      if(!pairs.has(word)) pairs.set(word,o.at);
    }else if(o.kind==='recognition'&&o.source==='task'&&word&&pairs.has(word)&&typeof o.correct==='boolean'){
      tested=true;
      if(o.correct) recognized.add(word);
    }else if(o.kind==='turn'&&o.accepted===true&&typeof o.text==='string'){
      for(const [term,captured] of pairs){
        if(o.at<=captured) continue;
        const matched=o.text.includes(term);
        if(o.source==='uncertain'&&matched) uncertain.add(term);
        if(o.source!=='typed') continue;
        opportunities.add(term);
        if(!matched) continue;
        if(utc(o.at)>utc(captured)) delayed.add(term);
        if(o.at-captured>=7*day) week.add(term);
        if(o.at-previous<30*60_000&&session<=captured) immediate.add(term);
      }
    }else continue;
    if(o.at-previous>=30*60_000) session=o.at;
    previous=o.at;
  }
  return {name:'learning',cohort,pack,exposures:pairs.size,recognition:tested?recognized.size:null,
    eligiblePairs:pairs.size,opportunities:opportunities.size,immediate:immediate.size,delayed:delayed.size,
    week:week.size,uncertain:uncertain.size,missingFollowUp:pairs.size-opportunities.size};
}

export type TrialEvent={
  name:string;at:number;id:string;sessionId:string;participantId:string;cohort:3|5;pack:string;
  audience?:string;turnId?:string;mode?:string;checkout?:string;displayed?:boolean;retrievable?:boolean;
  settled?:boolean;refunded?:boolean;trialMicros?:number;supplementaryMicros?:number;
  eligiblePairs?:number;immediate?:number;delayed?:number;uncertain?:number;
};
const extra:Record<string,string[]>={
  visit:[],start:['mode'],submit:['turnId','mode'],exchange:['turnId','mode','displayed','retrievable'],
  timeout:['turnId'],provider_error:['turnId'],quota_denied:['turnId'],register_intent:[],continue_intent:[],
  subscription:['settled','refunded'],spend:['trialMicros','supplementaryMicros'],
  learning:['eligiblePairs','immediate','delayed','uncertain']
};
const common=['id','sessionId','participantId','name','at','pack','cohort','audience'];
export function safeEvent(value:object,uuid:RegExp):value is TrialEvent{
  const e=value as TrialEvent;
  if(!Object.hasOwn(extra,e.name)||!packs.includes(e.pack)||![3,5].includes(e.cohort)||
     typeof e.participantId!=='string'||!uuid.test(e.participantId)||!count(e.at)||
     (e.audience!==undefined&&e.audience!=='extended_invite')) return false;
  const fields=extra[e.name];
  if(e.name==='start'&&e.checkout!==undefined&&!['live','simulated','interrupted'].includes(e.checkout)) return false;
  return Object.keys(e).every(k=>common.includes(k)||fields.includes(k)||(k==='checkout'&&e.name==='start'))&&
    fields.every(k=>{
      const v=e[k as keyof TrialEvent];
      if(k==='turnId') return typeof v==='string'&&uuid.test(v);
      if(k==='mode') return v==='ai'||v==='practice';
      if(['displayed','retrievable','settled','refunded'].includes(k)) return typeof v==='boolean';
      return count(v);
    });
}

function ratio(numerator:number,denominator:number){
  return {numerator,denominator,rate:denominator?numerator/denominator:null};
}
function group(rows:TrialEvent[]){
  const groups=new Map<string,TrialEvent[]>();
  for(const e of rows){
    if(!groups.has(e.participantId)) groups.set(e.participantId,[]);
    groups.get(e.participantId)!.push(e);
  }
  return [...groups.values()];
}

export function experimentReport(events:TrialEvent[],asOf:number,coverage:Options['coverage']){
  const cutoff=utc(asOf);
  const people=group(events.filter(e=>e.at<=asOf).sort((a,b)=>a.at-b.at)).flatMap(rows=>{
    const visit=rows.find(e=>e.name==='visit');
    if(!visit) return [];
    const first=utc(visit.at);
    const history=rows.filter(e=>e.at>=visit.at&&e.cohort===visit.cohort&&e.audience===visit.audience);
    const start=history.find(e=>e.name==='start'&&e.mode==='ai');
    const exchanges=history.filter(e=>e.name==='exchange'&&e.displayed&&e.retrievable);
    const ai=exchanges.filter(e=>e.mode==='ai');
    const completed=new Set(ai.filter(e=>utc(e.at)===first).map(e=>e.turnId)).size;
    return [{visit,first,history,start,exchanges,ai,completed}];
  });
  const regular=people.filter(p=>!p.visit.audience);
  const mature=regular.filter(p=>p.start&&p.first<cutoff);
  const latencies:number[]=[];
  let failures=0,abandoned=0,successes=0,attempts=0,quotaDenials=0;
  for(const {visit,start,ai,history} of regular){
    const submitted=new Set(history.filter(e=>e.name==='submit'&&e.mode==='ai').map(e=>e.turnId));
    if(ai.length) latencies.push(ai[0].at-visit.at);
    else if(start){
      if(submitted.size) failures++;
      else abandoned++;
    }
    for(const id of submitted){
      if(history.some(e=>e.turnId===id&&e.name==='quota_denied')) quotaDenials++;
      else{
        attempts++;
        if(ai.some(e=>e.turnId===id)) successes++;
      }
    }
  }
  latencies.sort((a,b)=>a-b);
  const percentile=(q:number)=>latencies[Math.ceil(q*latencies.length)-1]??null;
  function summarize(players:typeof regular){
    const starters=players.filter(p=>p.start&&p.first<cutoff);
    const completionByTurn=Object.fromEntries([1,2,3,4,5].map(turn=>{
      const eligible=starters.filter(p=>p.visit.cohort>=turn);
      return [turn,ratio(eligible.filter(p=>p.completed>=turn).length,eligible.length)];
    }));
    function retention(offset:number){
      const eligible=players.filter(p=>p.first+offset<cutoff&&p.exchanges.some(e=>utc(e.at)===p.first));
      return ratio(eligible.filter(p=>p.exchanges.some(e=>utc(e.at)===p.first+offset)).length,eligible.length);
    }
    const nextDay=retention(1);
    const rows=players.flatMap(p=>p.history);
    const cost=rows.reduce((sum,e)=>sum+(e.trialMicros??0)+(e.supplementaryMicros??0),0);
    const reused=(e:TrialEvent)=>!!(e.immediate||e.delayed);
    const intent=(name:string)=>starters.filter(p=>p.history.some(e=>e.name===name)).length;
    return {starters:starters.length,registerIntent:intent('register_intent'),continueIntent:intent('continue_intent'),
      completionByTurn,fiveComplete:completionByTurn[5],nextDay,daySeven:retention(7),
      returnCost:{numerator:cost,denominator:nextDay.numerator,micros:nextDay.numerator?cost/nextDay.numerator:null},
      captures:players.filter(p=>p.history.some(e=>e.eligiblePairs)).length,
      independentReuse:players.filter(p=>p.history.some(reused)).length,
      packs:Object.fromEntries(packs.map(pack=>{
        const learners=group(rows.filter(e=>e.pack===pack&&e.name==='learning'));
        return [pack,{reuse:ratio(learners.filter(l=>l.some(reused)).length,learners.length)}];
      }))};
  }
  const live=mature.filter(p=>p.start?.checkout==='live'&&p.start.at+30*day<=asOf);
  const paid=live.filter(p=>p.history.some(e=>e.settled&&!e.refunded&&e.at>=p.start!.at&&e.at<=p.start!.at+30*day));
  const senders=regular.filter(p=>p.history.some(e=>e.name==='submit'&&e.sessionId===p.visit.sessionId));
  return {...summarize(regular),coverage,from:regular[0]?.visit.at??null,asOf,sampleSize:regular.length,
    firstMessage:ratio(senders.length,regular.length),conversion:ratio(paid.length,live.length),
    latency:{medianMs:percentile(.5),p95Ms:percentile(.95),sampleSize:latencies.length,failures,abandoned},
    reliability:{...ratio(successes,attempts),quotaDenials},
    arms:{3:summarize(regular.filter(p=>p.visit.cohort===3)),5:summarize(regular.filter(p=>p.visit.cohort===5))},
    extended:summarize(people.filter(p=>p.visit.audience==='extended_invite'))};
}
