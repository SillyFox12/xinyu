import {getRuntime,type HostedRuntime,type Identity,type Feature,type Policy} from './hostedRuntime';
import {gameRegistry} from './packRegistry';
import {createHash} from 'node:crypto';
import {parseReply} from './chat';
import {eligibleQuests,tokens,type Word} from './gameEngine';
import {balance,finish,holdFunds,reconcile,recover,remaining,stopped,type Receipt} from './hostedEconomy';

const reject=(status:number)=>Response.json({error:status===429?'Message allowance or rate limit reached. Use Practice or try again later.':
  status===502?'Invalid reply or provider unavailable. Try again or use Practice.':
  'AI service unavailable. Try again or use Practice.'},{status});
const units=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;
const text=(s:unknown):s is string=>typeof s==='string'&&!!s.trim();
function only(value:unknown,fields:string):value is Record<string,unknown>{
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).every(k=>fields.split(' ').includes(k));
}
async function valid(feature:Feature,body:unknown,history:number){
  if(feature==='deck') return Array.isArray(body)&&body.length>0&&body.every(w=>
    only(w,'id english hanzi pinyin context_note source_sentence_hanzi source_sentence_pinyin character_name learned_at mandarin_usage_count exported_to_anki packId characterId entry_type image_url')&&
    text(w.hanzi)&&text(w.english)&&Object.values(w).every(v=>typeof v==='string'?v.length<=500:typeof v!=='object'));
  if(feature==='definition') return only(body,'chunk_hanzi full_sentence_hanzi')&&text(body.chunk_hanzi)&&
    body.chunk_hanzi.length<=15&&text(body.full_sentence_hanzi)&&body.full_sentence_hanzi.length<=500&&body.full_sentence_hanzi.includes(body.chunk_hanzi);
  if(!only(body,feature==='speech'?'packId id text':'packId id text history quests locked affection unlocks')||
     !text(body.text)||body.text.length>500||!text(body.packId)||!text(body.id)) return false;
  const c=(await gameRegistry()).resolve(body.packId,body.id);
  if(!c||feature==='speech') return !!c;
  return Array.isArray(body.history)&&body.history.length<=history&&
    body.history.every(h=>only(h,'role content')&&(h.role==='user'||h.role==='assistant')&&text(h.content)&&h.content.length<=500)&&
    Number.isFinite(body.affection)&&Array.isArray(body.quests)&&body.quests.every(q=>c.requiredQuests.includes(q))&&
    (body.unlocks===undefined||Array.isArray(body.unlocks)&&body.unlocks.every(id=>c.unlocks.some(u=>u.id===id)));
}

function providerData(feature:Feature,body:unknown){
  if(feature==='deck') return (body as Word[]).map(({english,hanzi,pinyin,context_note,source_sentence_hanzi,source_sentence_pinyin})=>
    ({english,hanzi,pinyin,context_note,source_sentence_hanzi,source_sentence_pinyin}));
  const {text,history,id,packId,affection,quests,unlocks}=body as Record<string,unknown>;
  if(feature==='speech') return {text};
  return feature==='chat'?{text,history,id,packId,affection,quests,unlocks}:body;
}

// Check all budgets before consuming any of them in the same transaction.
function reserve(rt:HostedRuntime,who:Identity,action:string,feature:Feature,p:Policy,body:unknown){
  const {limits,store,economy}=rt;
  const fingerprint=economy?createHash('sha256').update(JSON.stringify([feature,body])).digest('hex'):'';
  const owner=who.account;
  const replay=JSON.stringify(['action',owner,action]);
  const active='active:'+owner;
  const status=store.atomic(records=>{
    if(records.has(replay)) return economy?recover(records,replay,fingerprint):409;
    const running=Number(records.get(active)??0);
    if(running>=limits.concurrent) return 429;
    const now=rt.now();
    const budgets:[string,number][]=[
      ['session:'+who.session,limits.session],['account:'+owner,limits.account],
      ['network:'+who.network,limits.network],[feature+':'+owner,p.quota]
    ];
    const updates=new Map<string,{count:number;until:number}>();
    for(const [key,max] of budgets){
      const old=records.get(key) as {count:number;until:number}|undefined;
      const window=old&&old.until>now?old:{count:0,until:now+limits.windowMs};
      if(window.count>=max) return 429;
      updates.set(key,{...window,count:window.count+1});
    }
    if(economy){
      const denied=holdFunds(records,economy,replay,who,p,feature==='chat',fingerprint);
      if(denied) return denied;
    }
    updates.forEach((value,key)=>records.set(key,value));
    records.set(active,running+1);
    records.set(replay,true);
    return 0;
  });
  if(status instanceof Response) return status;
  if(status) return reject(status);
  return (receipt:Receipt)=>store.atomic(records=>{
    if(economy) finish(records,replay,receipt);
    records.set(active,Number(records.get(active))-1);
  });
}

function approved(rt:HostedRuntime,feature:Feature,p:Policy){
  const q=rt.quote(feature);
  return q.available===true&&q.model===p.model&&q.route===p.route&&q.revision===p.revision&&
    q.inputRate===p.inputRate&&q.outputRate===p.outputRate;
}

async function run(rt:HostedRuntime,feature:Feature,p:Policy,key:string,payload:unknown,deadline:number,receipt:Receipt,who:Identity){
  for(let attempt=0;attempt<=p.retries;attempt++){
    if(rt.consent(who)!==true) return reject(403);
    if(rt.economy&&(!rt.economy.enabled||rt.store.atomic(records=>stopped(records,p.route)))) return reject(503);
    if(!approved(rt,feature,p)) return reject(503);
    const end=Math.min(deadline,rt.now()+p.timeoutMs);
    const ms=end-rt.now();
    if(ms<=0) return reject(504);
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    const expiry=new Promise<never>((_,fail)=>{
      timer=setTimeout(()=>{controller.abort();fail()},ms);
    });
    try{
      // A dispatched attempt is unpriced until both the invoice and usage arrive.
      const bill:Receipt['attempts'][number]={};
      receipt.attempts.push(bill);
      const result=await Promise.race([expiry,rt.dispatch({feature,payload,key,model:p.model,route:p.route,
        maxOutput:p.output,signal:controller.signal,allowFallbacks:false})]);
      if(text(result.chargeId)) bill.chargeId=result.chargeId;
      if(controller.signal.aborted||rt.now()>=deadline) return reject(504);
      if(rt.economy){
        if(!bill.chargeId||!units(result.cost)||!units(result.outputUnits)) return reject(502);
        bill.cost=result.cost;
        if(result.cost>p.attemptCost||result.outputUnits>p.output) return reject(502);
      }
      if(result.status==='retry') continue;
      if(rt.now()>=end) return reject(504);
      if(result.status!=='ok'||!units(result.outputUnits)||result.outputUnits>p.output) return reject(502);
      if(feature==='chat'){
        const {text,packId,id,history,affection,quests,unlocks}=payload as {text:string;packId:string;id:string;
          history:{role:string;content:string}[];affection:number;quests:string[];unlocks?:string[]};
        const c=(await gameRegistry()).resolve(packId,id)!;
        const allowed=c.classic?c.requiredQuests:eligibleQuests(c,affection,quests,unlocks).map(q=>q.id);
        const reply=parseReply(JSON.stringify(result.data),tokens(text),text,allowed);
        const note=(result.data as typeof reply).grammar_correction;
        if(!note||note.user_original!==text||(!note.has_error&&(note.error_type!=='none'||note.corrected_hanzi||
          note.corrected_pinyin||note.short_explanation))||/^[^：:\n]{1,40}[：:]/.test(reply.character_reply_hanzi)) return reject(502);
        if(history.some(h=>h.role==='assistant'&&h.content.trim()===reply.character_reply_hanzi.trim())) continue;
        receipt.reply=reply;
        return Response.json(receipt.reply);
      }
      return result.data instanceof Uint8Array?new Response(new Uint8Array(result.data),
        {headers:{'Content-Type':feature==='speech'?'audio/mpeg':'application/octet-stream'}}):Response.json(result.data);
    }catch{return reject(controller.signal.aborted?504:502)}
    finally{clearTimeout(timer!)}
  }
  return reject(502);
}

function hostedKey(){
  const env=process.env.XINYU_ENV;
  if(env&&['development','test','production'].includes(env)) return process.env['XINYU_'+env.toUpperCase()+'_KEY'];
}

export async function aiSession(request:Request){
  const unavailable=()=>Response.json({available:false},{status:request.method==='GET'?200:503});
  try{
    const rt=getRuntime();
    const who=rt?.identify(request);
    const economy=rt?.economy;
    if(process.env.XINYU_HOSTED_AI!=='1'||process.env.XINYU_HOSTED_PRACTICE==='1'||!text(hostedKey())||
       !rt?.start||!rt.provider||!who||!economy?.enabled) return unavailable();
    const offer=rt.store.atomic(records=>stopped(records,rt.policies.chat.route)?{remaining:0}:balance(records,economy,who));
    if(request.method==='POST'){
      if(request.headers.get('origin')!==new URL(request.url).origin) return reject(403);
      if(!offer.remaining) return reject(429);
      await rt.start(who);
      if(!rt.consent(who)) return reject(403);
    }
    return Response.json({available:true,guest:!!who.guestId,provider:rt.provider,...offer},{headers:{'Cache-Control':'no-store'}});
  }catch{return unavailable()}
}

export async function hostedRequest(feature:Feature,request:Request){
  try{
    const key=hostedKey();
    const rt=getRuntime();
    if(!rt||!text(key)) return reject(503);
    const start=rt.now();
    const who=rt.identify(request);
    if(!who||![who.account,who.session,who.network].every(text)||rt.consent(who)!==true) return reject(403);
    const p={...rt.policies[feature]};
    const {session,account,network,windowMs,concurrent}=rt.limits;
    if(![p.model,p.route,p.revision].every(text)||
       ![p.input,p.output,p.history,p.retries,p.inputRate,p.outputRate,p.attemptCost,p.exchangeCost,
         p.timeoutMs,p.exchangeMs,p.quota,session,account,network,windowMs,concurrent].every(units)||
       !p.timeoutMs||!p.exchangeMs||!p.output||!windowMs||!approved(rt,feature,p)) return reject(503);
    const action=request.headers.get('idempotency-key');
    const body:unknown=await request.json().catch(()=>null);
    if(!text(action)||!await valid(feature,body,p.history)) return reject(400);
    const payload=providerData(feature,body);
    const input=rt.estimate(feature,payload);
    if(!units(input)||input>p.input) return reject(413);
    const cost=input*p.inputRate+p.output*p.outputRate;
    if(cost>p.attemptCost||cost*(p.retries+1)>p.exchangeCost) return reject(503);
    const release=reserve(rt,who,action,feature,p,payload);
    let response:Response;
    if(release instanceof Response) response=release;
    else{
      const receipt:Receipt={attempts:[]};
      try{response=await run(rt,feature,p,key,payload,start+p.exchangeMs,receipt,who)}
      finally{release(receipt)}
    }
    const {economy}=rt;
    if(economy) response.headers.set('x-remaining-messages',String(rt.store.atomic(r=>remaining(r,economy,who))));
    return response;
  }catch{return reject(503)}
}

export async function reconcileHosted(_reason:'daily'|'outage'){
  const rt=getRuntime();
  if(!rt?.economy) throw Error('Hosted economy unavailable');
  const {economy}=rt;
  const statement=await economy.statement();
  return rt.store.atomic(records=>reconcile(records,economy.openingBalance,statement));
}
