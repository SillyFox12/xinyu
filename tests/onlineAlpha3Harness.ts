import {afterEach,beforeEach,expect,vi} from 'vitest';
import {classic,classicId} from './alpha3Harness';
import {reply,word} from './fixture';

// Only I/O is mocked. All decisions belong to the server behind the real POSTs.
// Proposed seam: lib/hostedRuntime.getRuntime() supplies these dependencies.
const routes = {
  chat:()=>import('../app/api/chat/route'),
  definition:()=>import('../app/api/define-chunk/route'),
  speech:()=>import('../app/api/tts/route'),
  deck:()=>import('../app/api/anki/route')
};
export type Feature = keyof typeof routes;
export const features = Object.keys(routes) as Feature[];
const paths = {chat:'chat',definition:'define-chunk',speech:'tts',deck:'anki'};
const lin = classic[0];
export const bodies = {
  chat:{packId:classicId,id:lin.id,text:lin.input,history:[],quests:[],locked:[],affection:0},
  definition:{chunk_hanzi:'我叫',full_sentence_hanzi:lin.greeting},
  speech:{packId:classicId,id:lin.id,text:lin.greeting},
  deck:[word]
};
export const principal = {session:'s1',account:'a1',network:'net1'};

// Wait for the mock to be entered without polling or advancing virtual time.
// A premature response is a test failure, not a reason to wait for a timeout.
export function dispatchBarrier() {
  let entered!: () => void;
  const started = new Promise<void>(resolve=>{entered=resolve;});
  return {entered, async wait(request:Promise<Response>) {
    const result = await Promise.race([started,request]);
    if (result) throw Error('HTTP '+result.status+' before expected hosted dispatch');
  }};
}
export const keys = {development:'synthetic-private-development',test:'synthetic-private-test',
  production:'synthetic-private-production'};
export const legacy = 'synthetic-private-legacy';
const transport = vi.hoisted(()=>vi.fn(()=>{throw Error('Unmocked provider transport');}));
vi.mock('node:child_process',async original=>({
  ...await original<typeof import('node:child_process')>(),execFile:transport
}));
beforeEach(()=>{
  vi.resetModules();
  vi.stubGlobal('fetch',transport);
  vi.stubEnv('EDGE_TTS_PYTHON','xinyu-test-no-speech');
  vi.stubEnv('XINYU_HOSTED_AI','1');
  vi.stubEnv('XINYU_HOSTED_PRACTICE','0');
  vi.stubEnv('OPENROUTER_API_KEY',legacy);
  vi.stubEnv('OPENROUTER_MODEL','synthetic-unapproved');
  for (const [env,key] of Object.entries(keys)) vi.stubEnv('XINYU_'+env.toUpperCase()+'_KEY',key);
});
afterEach(()=>{
  const unmocked = transport.mock.calls.length;
  vi.doUnmock('../lib/hostedRuntime');
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  expect(unmocked,'Bypassed hosted controls via a legacy transport').toBe(0);
});

// Synthetic operator settings, not live prices. Integer microdollars per
// input/output unit. The estimator includes prompt, history and feature payload.
function policy(feature:Feature,index:number) {
  const input = 100+index*10, output = 20+index;
  const cost = input*2+output*5;
  return {
    model:'mock-'+feature,route:'approved-'+feature,revision:'v1',
    inputRate:2,outputRate:5,allowedFallbacks:[] as string[],
    input,output,history:feature==='chat'?2:0,timeoutMs:500+index*100,
    retries:feature==='chat'?1:0,attemptCost:cost,exchangeCost:cost*(feature==='chat'?2:1),
    exchangeMs:feature==='chat'?1000:500+index*100,
    quota:10
  };
}
type Policy = ReturnType<typeof policy>;
type Quote = Partial<Pick<Policy,'model'|'route'|'revision'|'inputRate'|'outputRate'>> & {available:boolean};
type Dispatch = {feature:Feature; payload:unknown;model:string;route:string;key:string;maxOutput:number;
  signal:AbortSignal;allowFallbacks:boolean};
export type Outcome = {status:'ok'|'retry'|'error'; data?:unknown;outputUnits?:number};
export const success = (feature:Feature):Outcome=>({status:'ok',outputUnits:10,data:{
  chat:reply,definition:{hanzi:'我叫',pinyin:'wǒ jiào',english_meaning:'my name is',usage_note:'Introduction'},
  speech:new Uint8Array([1,2]),deck:new Uint8Array([3,4])
}[feature]});

export async function setup(env='test') {
  vi.stubEnv('XINYU_ENV',env);
  const policies = Object.fromEntries(features.map((f,i)=>[f,policy(f,i)])) as Record<Feature,Policy>;
  const quotes = Object.fromEntries(features.map(f=>{
    const {model,route,revision,inputRate,outputRate}=policies[f];
    return [f,{model,route,revision,inputRate,outputRate,available:true}];
  })) as Record<Feature,Quote>;
  const clock = {now:Date.UTC(2026,11,23,12)};
  const limits = {session:20,account:25,network:30,windowMs:60000,concurrent:3};
  // In-memory transactional backing only. No rate, quota or replay logic here.
  let state = new Map<string,unknown>();
  const store = {
    down:false,
    atomic<T>(update:(records:Map<string,unknown>)=>T):T {
      if (store.down) throw Error('Synthetic quota outage');
      const draft = structuredClone(state);
      const result = update(draft);
      state = draft;
      return result;
    }
  };
  const dispatch = vi.fn(async (job:Dispatch):Promise<Outcome>=>success(job.feature));
  const estimate = vi.fn((feature:Feature,_payload:unknown)=>policies[feature].input);
  const identities = new WeakMap<Request,typeof principal>();
  const log = vi.fn((..._args:unknown[])=>{});
  // Earlier suites model an already consented session. No client header or
  // request body can manufacture this trusted decision.
  const consent = vi.fn((_who:typeof principal):boolean|undefined=>true);
  const runtime = {policies,limits,store,dispatch,estimate,log,consent,
    trace:vi.fn(),analytics:vi.fn(),crash:vi.fn(),
    now:()=>clock.now,quote:(feature:Feature)=>({...quotes[feature]}),
    identify:(request:Request)=>identities.get(request)};
  vi.doMock('../lib/hostedRuntime',()=>({getRuntime:()=>runtime}));
  let sequence=0;
  async function post(feature:Feature='chat', options:{
    body?:unknown;who?:typeof principal|null;action?:string;headers?:Record<string,string>
  }={}) {
    const request = new Request('http://localhost/api/'+paths[feature],{
      method:'POST',headers:{'content-type':'application/json',
        'idempotency-key':options.action??'operation-'+(++sequence),...options.headers},
      body:JSON.stringify(options.body??bodies[feature])
    });
    if (options.who!==null) identities.set(request,options.who??principal);
    const {POST} = await routes[feature]();
    return POST(request);
  }
  async function allow(feature:Feature='chat',options?:Parameters<typeof post>[1]) {
    const before = dispatch.mock.calls.length;
    const response = await post(feature,options);
    expect(response.status,'Valid '+feature+' must reach the mock provider').toBe(200);
    expect(dispatch).toHaveBeenCalledTimes(before+1);
    expect(dispatch.mock.calls[before][0].feature).toBe(feature);
    return response;
  }
  async function deny(feature:Feature,options?:Parameters<typeof post>[1],statuses=[400,403,413,429,503]) {
    const before = dispatch.mock.calls.length;
    const response = await post(feature,options);
    expect(dispatch).toHaveBeenCalledTimes(before);
    expect(statuses).toContain(response.status);
    return response;
  }
  return {...runtime,quotes,clock,post,allow,deny};
}
