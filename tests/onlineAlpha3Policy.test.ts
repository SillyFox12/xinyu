import {expect,test,vi} from 'vitest';
import {inspect} from 'node:util';
import {bodies,features,keys,legacy,setup} from './onlineAlpha3Harness';

for (const env of ['development','test','production'] as const) {
  test('[AI-01] '+env+' dispatches with its own server credential only',async()=>{
    const app = await setup(env);
    for (const feature of features) {
      const response = await app.allow(feature);
      expect(app.dispatch.mock.calls.at(-1)![0].key).toBe(keys[env]);
      expect(await response.text()).not.toContain('synthetic-private-');
    }
    expect(inspect(app.log.mock.calls,{depth:null})).not.toContain('synthetic-private-');
  });
}
test('[AI-01] missing environment key cannot fall through to legacy or another environment',async()=>{
  vi.stubEnv('XINYU_TEST_KEY',undefined);
  const app = await setup();
  await app.deny('chat',{},[503]);
  vi.stubEnv('XINYU_TEST_KEY',keys.test);
  vi.resetModules();
  const restored = await setup();
  await restored.allow();
});

test('[AI-01] upstream errors, headers and operational logs redact credentials',async()=>{
  const app = await setup();
  const logs = (['log','info','debug','warn','error'] as const).map(k=>vi.spyOn(console,k).mockImplementation(()=>{}));
  const sensitive = [...Object.values(keys),legacy].join(' ');
  app.dispatch.mockRejectedValueOnce(new Error('upstream Authorization: Bearer '+sensitive));
  const result = await app.post();
  expect(app.dispatch).toHaveBeenCalledTimes(1);
  expect([502,503]).toContain(result.status);
  const surfaces = [await result.text(),[...result.headers],app.log.mock.calls,...logs.map(log=>log.mock.calls)];
  expect(inspect(surfaces,{depth:null})).not.toContain('synthetic-private-');
});

for (const [group,fields] of Object.entries({
  identity:{userId:'u2',accountId:'a2',guestId:'g2',sessionId:'s2',network:'n2'},
  balance:{balance:900,remaining:900,credits:900,allowance:900},
  paid:{paid:true,isPaid:true,plus:true,entitlements:['plus'],plan:'plus'},
  configuration:{apiKey:'client-key',model:'other',route:'cheap',permissions:['admin'],personality:'override'},
  content:{packId:'unapproved.pack',id:'absent'}
})) {
  test('[AI-01] direct chat denies client '+group+' overrides individually',async()=>{
    const app = await setup();
    for (const [key,value] of Object.entries(fields))
      await app.deny('chat',{body:{...bodies.chat,[key]:value}},[400,403]);
    await app.allow();
  });
}

test('[AI-01] trusted identity is required even when supplied in request headers',async()=>{
  const app = await setup();
  for (const feature of features)
    await app.deny(feature,{who:null,headers:{'x-account-id':'a1','x-session-id':'s1','x-paid':'true'}},[401,403]);
  await app.allow();
});

for (const feature of ['definition','speech','deck'] as const) {
  test('[AI-01] '+feature+' rejects authority fields in its own payload',async()=>{
    const app = await setup();
    for (const claim of [{accountId:'a2'},{balance:500},{paid:true}]) {
      const body = feature==='deck' ? [{...bodies.deck[0],...claim}] : {...bodies[feature],...claim};
      await app.deny(feature,{body},[400,403]);
    }
    await app.allow(feature);
  });
}

for (const feature of features) {
  test('[ECO-15] '+feature+' pins model and provider and forbids automatic fallback',async()=>{
    const app = await setup();
    const {model,route} = app.policies[feature];
    await app.allow(feature);
    expect(app.dispatch.mock.calls[0][0]).toMatchObject({model,route,allowFallbacks:false});
  });
}

test('[ECO-15] new rates require explicit reapproval even when still under cost caps',async()=>{
  const app = await setup();
  Object.assign(app.policies.chat,{attemptCost:1000,exchangeCost:2000});
  await app.allow();
  Object.assign(app.quotes.chat,{inputRate:3,revision:'v2'});
  await app.deny('chat',{},[503]);
  Object.assign(app.policies.chat,{inputRate:3,revision:'v2'});
  await app.allow();
});

for (const [reason,patch] of Object.entries({
  'higher input price':{inputRate:3},'higher output price':{outputRate:6},
  'missing input rate':{inputRate:undefined},'missing output rate':{outputRate:undefined},
  'nonfinite rate':{inputRate:Infinity},'negative rate':{outputRate:-1},
  'unapproved price table':{revision:'v2'},'unavailable model':{available:false},
  'model substitution':{model:'unexpected'},'paid route substitution':{route:'paid-fallback'}
})) {
  test('[ECO-15] reject '+reason+' before dispatch',async()=>{
    const app = await setup();
    Object.assign(app.policies.chat,{attemptCost:1000,exchangeCost:2000});
    Object.assign(app.quotes.chat,patch);
    await app.deny('chat',{},[503]);
    await app.allow('definition');
  });
}

test('[ECO-15] recheck the route before retry and never pay for a fallback',async()=>{
  const app = await setup();
  app.dispatch.mockImplementationOnce(async()=>{
    app.quotes.chat.route = 'paid-fallback';
    return {status:'retry'};
  });
  const result = await app.post();
  expect(app.dispatch).toHaveBeenCalledTimes(1);
  expect(result.status).toBe(503);
});
