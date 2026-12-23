import {expect,test} from 'vitest';
import {classic} from './alpha3Harness';
import {capture,correction,reply} from './fixture';
import {bodies} from './onlineAlpha3Harness';
import {funded,paid,trial} from './onlineAlpha3EconomyHarness';

const [lin,su] = classic;
const chat = {...bodies.chat,history:[{role:'assistant',content:lin.greeting}]};
const repeated = {...reply,character_reply_hanzi:lin.greeting,affection_delta:10};
const lab = {...chat,packId:'example.physics-department',id:'chen',affection:38,
  history:[],text:'我可以进门吗？'};
const premature = {...reply,character_reply_hanzi:'请进！',newly_learned_words:[],
  grammar_correction:{...reply.grammar_correction,user_original:lab.text},
  // Entry is eligible. Joining requires the research offer, still locked at 38.
  completed_micro_quests:['entry','join']};

for (const [reason,body,data] of [
  ['repeated dialogue',chat,repeated],
  ['malformed JSON',chat,'{"character_reply_hanzi":'],
  ['unsupported vocabulary',chat,{...reply,newly_learned_words:[capture,{...capture,english:'tea'}]}],
  ['correction for a different draft',chat,{...reply,grammar_correction:correction}],
  ['contradictory correction',chat,{...reply,grammar_correction:{...correction,has_error:false,user_original:chat.text}}],
  ['another character speaking as Lin',chat,{...reply,character_reply_hanzi:su.name+'：'+su.greeting}],
  ['premature quest alongside an eligible quest',lab,premature]
] as const) {
  test('[AI-03] reject '+reason+' without caching a reward or consuming the final message',async()=>{
    const app = await funded();
    app.economy.accounts[trial.account].messages = 1;
    const action = 'invalid';
    // Every permitted attempt returns the same defect but has a unique invoice.
    let sequence = 0;
    app.dispatch.mockImplementation(async()=>({...paid('bad-'+(++sequence),80),data}));
    const response = await app.post('chat',{action,body});
    expect(response.status).toBe(502);
    expect(sequence).toBeGreaterThan(0);
    expect(sequence).toBeLessThanOrEqual(1+app.policies.chat.retries);
    const error = await response.json().catch(()=>null);
    expect.soft(error,'Explain the rejected turn to the player').toMatchObject({error:expect.stringMatching(/\S/)});
    expect.soft(JSON.stringify(error)).not.toMatch(/affection_delta|completed_micro_quests|newly_learned_words|grammar_correction/);
    await app.deny('chat',{action,body},[409,502]);
    app.dispatch.mockResolvedValue(paid('accepted',80));
    const accepted = await app.allow('chat',{body:chat,action:'fixed'});
    expect(await accepted.json()).toEqual(reply);
    await app.deny('chat',{action:'extra'},[429]);
  });
}

test('[AI-03/04] one fresh replacement consumes one message and returns only the accepted rewards',async()=>{
  const app = await funded();
  app.economy.accounts[trial.account].messages = 1;
  const fresh = {...reply,affection_delta:2};
  app.dispatch.mockResolvedValueOnce({...paid('echo',60),data:repeated})
    .mockResolvedValueOnce({...paid('replacement',90),data:fresh});
  const request = {body:chat,action:'replacement'};
  const result = await app.post('chat',request);
  expect(result.status).toBe(200);
  expect(await result.json()).toEqual(fresh);
  expect(app.dispatch).toHaveBeenCalledTimes(2);
  expect(result.headers.get('x-remaining-messages')).toBe('0');
  const replay = await app.post('chat',request);
  expect(await replay.json()).toEqual(fresh);
  expect(replay.headers.get('x-remaining-messages')).toBe('0');
  await app.deny('chat',{action:'different'},[429]);
  expect(app.dispatch).toHaveBeenCalledTimes(2);
});

for (const failure of ['depleted','shutdown','provider'] as const) {
  test('[AI-04] '+failure+' returns an actionable reason and an accurate remaining allowance',async()=>{
    const app = await funded();
    const remaining = failure==='depleted'?0:3;
    app.economy.accounts[trial.account].messages = remaining;
    if (failure==='shutdown') app.economy.enabled = false;
    if (failure==='provider') app.dispatch.mockRejectedValueOnce(Error('synthetic transport failure'));
    const result = await app.post();
    expect(result.status).toBe({depleted:429,shutdown:503,provider:502}[failure]);
    expect(app.dispatch).toHaveBeenCalledTimes(failure==='provider'?1:0);
    expect(result.headers.get('x-remaining-messages')).toBe(String(remaining));
    const {error} = await result.json();
    expect(error).toMatch(failure==='depleted'?/credit|allowance|messages/i:/unavailable|service|connect|provider/i);
    expect(error).toMatch(/practice|try again|retry/i);
  });
}
