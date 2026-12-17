import {test} from 'vitest';
import assert from 'node:assert/strict';
import {handleChat,parseReply} from '../lib/chat';
import {handleSpeech} from '../lib/speech';
import {reply} from './fixture';
const post=(value:unknown)=>new Request('http://localhost/api',{method:'POST',body:JSON.stringify(value)});
const body={id:'lin',text:'我喜欢喝coffee。',history:[],affection:0,quests:[],locked:[]};
test('second turn accepts omitted empty lists and keeps the previous dialogue',async()=>{
 const history=[{role:'user',content:body.text},{role:'assistant',content:'我也喜欢喝咖啡。'}];
 const text='你好';
 const {newly_learned_words,completed_micro_quests,...rest}=reply;
 const res=await handleChat(post({...body,text,history,locked:['coffee']}),'test',async(_,opts)=>{
  const messages=JSON.parse(String(opts?.body)).messages;
  assert.deepEqual(messages.slice(1,-1),history);
  return Response.json({choices:[{message:{content:JSON.stringify(rest)}}]});
 });
 assert.equal(res.status,200);
 assert.deepEqual(await res.json(),{...rest,grammar_correction:{...rest.grammar_correction,user_original:text},newly_learned_words:[],completed_micro_quests:[]});
});
test('Stage 1 chat retries a repeated deflection and returns the fresh reply when the player changes topics',async()=>{
 const previous='别这么着急嘛，我们还不太熟呢！';
 const history=[
  {role:'user',content:'你愿意做我的女朋友吗？'},
  {role:'assistant',content:previous}
 ];
 const repeated={
  ...reply,character_reply_hanzi:previous,
  character_reply_pinyin:'Bié zhème zháojí ma, wǒmen hái bú tài shú ne!',
  english_translation:"Don't be in such a hurry, we're not very familiar yet!",
  affection_delta:0,emotion_state:'annoyed',completed_micro_quests:[]
 };
 let calls=0;
 const res=await handleChat(post({...body,history}),'test',async()=>{
  const turn=++calls===1?repeated:reply;
  return Response.json({choices:[{message:{content:JSON.stringify(turn)}}]});
 });
 assert.equal(res.status,200);
 const turn=await res.json();
 assert.notEqual(turn.character_reply_hanzi,previous,'The player received the same Mandarin line twice');
 assert.deepEqual(turn,reply);
 assert.equal(calls,2);
});
test('chat reports distinct provider, timeout and invalid response failures',async()=>{
 for(const [status,pattern] of [[401,/key/i],[402,/credit/i],[429,/rate limit/i],[503,/unavailable/i],[200,/format/i]] as const){
  const res=await handleChat(post(body),'test',async()=>Response.json({error:'private details'},{status}));
  const {error}=await res.json();
  assert.match(error,pattern);
  assert.doesNotMatch(error,/private details/);
 }
 const res=await handleChat(post(body),'test',async()=>{throw new DOMException('','TimeoutError')});
 assert.match((await res.json()).error,/timed out/i);
});
test('OpenRouter request uses JSON mode and parses fenced and plain JSON', async()=>{
 const json=JSON.stringify(reply);
 assert.deepEqual(parseReply(json,['coffee']),reply);
 const response=await handleChat(post(body),'test-key',async(url,opts)=>{
  assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(JSON.parse(String(opts?.body)).response_format.type,'json_object');
  return Response.json({choices:[{message:{content:'```json\n'+json+'\n```'}}]});
 });
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),reply);
});
test('reject malformed or unrelated output, extra keys, missing translations and invalid enums',()=>{
 for(const patch of [{affection_delta:11},{affection_delta:1.5},{emotion_state:'bad'},{completed_micro_quests:['unknown']},{reply_hints:[]},{newly_learned_words:[]},{extra:true},{grammar_feedback:42}])
  assert.throws(()=>parseReply(JSON.stringify({...reply,...patch}),['coffee']));
 assert.throws(()=>parseReply('no JSON',[]));
 assert.throws(()=>parseReply(JSON.stringify(reply),['tea']));
});
test('invalid requests and upstream failures do not create turns',async()=>{
 const fail=async()=>new Response('failed',{status:500});
 for(const change of [{locked:['coffee']},{text:'one two three four'},{id:'fake'}])
  assert.equal((await handleChat(post({...body,...change}),'key',fail)).status,400);
 assert.equal((await handleChat(post(body),'key',fail)).status,502);
});

test('POST /api/define-chunk validates the selection and returns a contextual definition',async()=>{
 const {POST}=await import('../app/api/define-chunk/route');
 const definition={hanzi:'说实话',pinyin:'shuō shíhuà',english_meaning:'to be honest',usage_note:'Introduce a candid opinion.'};
 const input={chunk_hanzi:definition.hanzi,full_sentence_hanzi:'说实话，我觉得你很有意思。'};
 const saved=globalThis.fetch, key=process.env.OPENROUTER_API_KEY;
 let calls=0;
 try {
  process.env.OPENROUTER_API_KEY='mock';
  globalThis.fetch=async(url,options)=>{
   calls++;
   assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
   const body=JSON.parse(String(options?.body));
   assert.equal(body.response_format.type,'json_object');
   assert.ok(body.messages.at(-1).content.includes(input.full_sentence_hanzi));
   const value=calls===1?definition:{...definition,hanzi:'不同'};
   return Response.json({choices:[{message:{content:'```json\n'+JSON.stringify(value)+'\n```'}}]});
  };
  for(const chunk_hanzi of ['abc','没说过','好'.repeat(16)]) {
   assert.equal((await POST(post({...input,chunk_hanzi}))).status,400);
  }
  assert.equal(calls,0);
  const response=await POST(post(input));
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),definition);
  assert.equal((await POST(post(input))).status,502);
 } finally {
  globalThis.fetch=saved;
  if(key===undefined)delete process.env.OPENROUTER_API_KEY;
  else process.env.OPENROUTER_API_KEY=key;
 }
});
test('GET /api/sfx-tracks creates missing folders, handles empty folders and filters real files',async()=>{
 const {GET}=await import('../app/api/sfx-tracks/route');
 const {mkdtempSync,mkdirSync,writeFileSync,existsSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os');
 const {join}=await import('node:path');
 const root=mkdtempSync(join(tmpdir(),'xinyu-audio-'));
 const folder=join(root,'public','sfx');
 const original=process.cwd;
 try {
  // Redirect only this request, leaving the player's files untouched.
  const request=async()=>{
   process.cwd=()=>root;
   try {
    const res=await GET();
    assert.equal(res.status,200);
    return await res.json();
   } finally {process.cwd=original}
  };
  assert.deepEqual(await request(),{tracks:[]});
  assert.ok(existsSync(folder));
  assert.deepEqual(await request(),{tracks:[]});
  for(const file of ['a.mp3','B.WAV','c.ogg','雨 #1.mp3','track.mp3.txt','cover.png','README','skip.mp4','bad.oga']){
   writeFileSync(join(folder,file),'');
  }
  mkdirSync(join(folder,'folder.mp3'));
  const expected=['/sfx/a.mp3','/sfx/B.WAV','/sfx/c.ogg','/sfx/'+encodeURIComponent('雨 #1.mp3')];
  assert.deepEqual((await request()).tracks.sort(),expected.sort());
  writeFileSync(join(folder,'more.ogg'),'');
  assert.deepEqual((await request()).tracks.sort(),[...expected,'/sfx/more.ogg'].sort());
 } finally {
  process.cwd=original;
  rmSync(root,{recursive:true,force:true});
 }
});

test('speech returns nonempty audio/mpeg for configured voice, rejects empty output',async()=>{
 const req=()=>post({id:'lin',text:'你好'});
 const res=await handleSpeech(req(),async(text,voice)=>{
  assert.equal(text,'你好');assert.equal(voice,'zh-CN-XiaoxiaoNeural');
  return new Uint8Array([73,68,51,1]);
 });
 assert.equal(res.headers.get('content-type'),'audio/mpeg');
 assert.ok((await res.arrayBuffer()).byteLength>0);
 assert.equal((await handleSpeech(req(),async()=>new Uint8Array())).status,502);
});
