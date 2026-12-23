import {inspect} from 'node:util';
import {expect,test,vi} from 'vitest';
import {measure} from '../lib/guest';
import {reply,word} from './fixture';
import {bodies,features,keys,principal} from './onlineAlpha3Harness';
import {funded,paid} from './onlineAlpha3EconomyHarness';

for (const feature of features) {
  test('[PRV-02] '+feature+' cannot use absent, forged or revoked AI consent',async()=>{
    const app = await funded();
    const headers = {'x-ai-consent':'true','x-mode':'ai'};
    app.consent.mockReturnValue(undefined);
    await app.deny(feature,{headers},[403]);
    app.consent.mockImplementation(who=>who.session===principal.session);
    await app.deny(feature,{who:{...principal,session:'different'},headers},[403]);
    await app.allow(feature);
    app.consent.mockReturnValue(false);
    await app.deny(feature,{headers},[403]);
  });
}

const privateData = {
  chat:'聊天731568',history:'HISTORYCANARY137',draft:'DRAFTCANARY543',
  notebook:'NOTEBOOKCANARY851',definition:'DEFINITIONCANARY922',token:'TOKENCANARY847',
  email:'EMAILCANARY814@example.invalid',payment:'PAYMENTCANARY423',reply:'REPLYCANARY615'
};
const headers = {authorization:'Bearer '+privateData.token,cookie:'session='+privateData.token};
const history = [{role:'user',content:privateData.history},{role:'assistant',content:'你好！'}];

test('[PRV-02] unrelated content cannot reach the provider disguised as progression IDs',async()=>{
  const app = await funded();
  await app.allow('chat',{body:{...bodies.chat,quests:['identity_anchoring']}});
  for (const extra of [{quests:[privateData.email]},{unlocks:[privateData.payment]}]) {
    const count = app.dispatch.mock.calls.length;
    const result = await app.post('chat',{body:{...bodies.chat,...extra}});
    if (result.ok) {
      expect(app.dispatch).toHaveBeenCalledTimes(count+1);
      const payload = JSON.stringify(app.dispatch.mock.calls[count][0].payload);
      expect(payload).not.toContain(privateData.email);
      expect(payload).not.toContain(privateData.payment);
    } else {
      expect([400,403]).toContain(result.status);
      expect(app.dispatch).toHaveBeenCalledTimes(count);
    }
  }
});

test('[PRV-02] provider receives the current message and bounded context without the notebook or session',async()=>{
  const app = await funded();
  const body = {...bodies.chat,history,locked:[privateData.notebook]};
  await app.allow('chat',{body,headers});
  const [job] = app.dispatch.mock.calls[0];
  expect(job.payload).toMatchObject({text:body.text,history});
  expect(Object.keys(job.payload as object).filter(k=>
    !['text','history','id','packId','affection','quests','unlocks'].includes(k))).toEqual([]);
  for (const secret of [privateData.notebook,privateData.token,keys.test])
    expect(JSON.stringify(job.payload)).not.toContain(secret);
  await app.deny('chat',{body:{...body,history:[...history,history[0]]}},[400,413]);
});

test('[PRV-02] scope speech to its text and deck generation to the selected card fields',async()=>{
  const app = await funded();
  await app.allow('speech',{headers});
  await app.allow('deck',{body:[{...word,id:privateData.notebook}],headers});
  const [speech,deck] = app.dispatch.mock.calls.map(([job])=>job.payload);
  expect.soft(speech).toEqual({text:bodies.speech.text});
  expect(deck).toMatchObject([{english:word.english,hanzi:word.hanzi,pinyin:word.pinyin}]);
  expect(JSON.stringify(deck)).not.toMatch(/NOTEBOOKCANARY|learned_at|mandarin_usage_count|exported_to_anki/);
});

for (const [name,feature,body] of [
  ['message','chat',{...bodies.chat,text:'好'.repeat(501)}],
  ['history item','chat',{...bodies.chat,history:[{role:'assistant',content:'好'.repeat(501)}]}],
  ['definition context','definition',{...bodies.definition,full_sentence_hanzi:bodies.definition.chunk_hanzi+'好'.repeat(500)}],
  ['selected chunk','definition',{chunk_hanzi:'好'.repeat(16),full_sentence_hanzi:'好'.repeat(16)}]
] as const) {
  test('[PRV-02] block oversized '+name+' even when the token estimate fits',async()=>{
    const app = await funded();
    await app.allow(feature);
    app.estimate.mockReturnValue(1);
    await app.deny(feature,{body},[400,413]);
  });
}

// Capture actual sinks at the boundary, including nested Error causes and
// non-enumerable fields. An implementation that emits nothing is also safe.
for (const failure of [false,true]) {
  test('[PRV-03] '+(failure?'failed':'successful')+' calls isolate notebook data and keep private content out of telemetry',async()=>{
    const app = await funded();
    const consoles = (['log','info','warn','error','debug','trace'] as const)
      .map(level=>vi.spyOn(console,level).mockImplementation(()=>{}));
    const secretValues = [...Object.values(privateData),...Object.values(keys)];
    const text = bodies.chat.text+privateData.chat;
    const body = {...bodies.chat,text,locked:[privateData.notebook],history};
    const answer = {...reply,english_translation:privateData.reply,
      grammar_correction:{...reply.grammar_correction,user_original:text}};
    const definition = {...bodies.definition,full_sentence_hanzi:bodies.definition.full_sentence_hanzi+privateData.definition};
    const deck = [{...word,context_note:privateData.notebook}];
    const unsafe = new Error('synthetic upstream '+privateData.token,{cause:privateData});
    if (failure) app.dispatch.mockRejectedValue(unsafe);
    else app.dispatch.mockResolvedValueOnce({...paid('safe',50),data:answer});
    const results = [];
    for (const [feature,input] of [['chat',body],['definition',definition],['deck',deck]] as const) {
      const res = await app.post(feature,{body:input,headers});
      expect(res.ok).toBe(!failure);
      results.push(res);
    }
    expect(app.dispatch).toHaveBeenCalledTimes(3);
    const rejected = await app.post('chat',{body:{...body,...privateData},headers});
    expect(rejected.status).toBe(400);
    expect(app.dispatch).toHaveBeenCalledTimes(3);
    const event = {name:'exchange',id:crypto.randomUUID(),sessionId:crypto.randomUUID(),at:app.now()};
    const analytics = measure(true,[{...event,...privateData,metadata:{body,deck,definition,unsafe}}]);
    expect(analytics.events).toEqual([event]);
    const surfaces = {analytics,events:app.analytics.mock.calls,logs:app.log.mock.calls,
      traces:app.trace.mock.calls,crashes:app.crash.mock.calls,console:consoles.map(c=>c.mock.calls)};
    for (const [name,value] of Object.entries(surfaces)) {
      const dump = inspect(value,{depth:null,showHidden:true,maxArrayLength:null,maxStringLength:null});
      for (const secret of [...secretValues,text]) expect.soft(dump,name).not.toContain(secret);
    }
    if (failure) {
      for (const res of results) {
        const message = await res.text();
        for (const secret of secretValues) expect.soft(message).not.toContain(secret);
      }
    } else {
      expect(await results[0].json()).toEqual(answer);
      expect(app.dispatch.mock.calls[1][0].payload).toEqual(definition);
    }
    // The explicitly selected card is private to deck generation, even when
    // the chat dispatch throws. It must never accompany another operation.
    for (const [job] of app.dispatch.mock.calls)
      if (job.feature!=='deck') expect(JSON.stringify(job.payload)).not.toContain(privateData.notebook);
  });
}
