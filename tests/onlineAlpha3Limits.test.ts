import {expect,test} from 'vitest';
import {bodies,dispatchBarrier,features,principal,setup,success,type Outcome} from './onlineAlpha3Harness';

const other = {session:'s2',account:'a2',network:'net2'};

for (const dimension of ['session','account','network'] as const) {
  test('[AI-02] '+dimension+' rate ceiling survives changed identifiers until the exact window reset',async()=>{
    const app = await setup();
    app.limits[dimension] = 2;
    // Match only the dimension under test. Sessions belong to the same account
    // in the session case. Changing a network never resets an account limit.
    const who = dimension==='session' ? {...principal,network:other.network}
      : {...other,[dimension]:principal[dimension]};
    await app.allow();
    await app.allow('chat',{who});
    await app.deny('chat',{who,headers:{'x-forwarded-for':'192.0.2.7'}},[429]);
    const independent = {session:'s3',account:'a3',network:'net3'};
    await app.allow('chat',{who:independent});
    app.clock.now += app.limits.windowMs-1;
    await app.deny('chat',{who},[429]);
    app.clock.now++;
    await app.allow('chat',{who});
  });
}

test('[AI-02] shared network keeps separate session budgets and still enforces its aggregate cap',async()=>{
  const app = await setup();
  Object.assign(app.limits,{session:1,network:2});
  await app.allow();
  await app.deny('chat',{},[429]);
  await app.allow('chat',{who:{...other,network:principal.network}});
  await app.deny('chat',{who:{session:'s3',account:'a3',network:principal.network}},[429]);
});

test('[AI-02] chat, definitions, speech and decks cannot borrow one another’s quotas',async()=>{
  const app = await setup();
  for (const feature of features) app.policies[feature].quota = 1;
  for (const feature of features) {
    await app.allow(feature);
    await app.deny(feature,{},[429]);
  }
  expect(app.dispatch.mock.calls.map(([job])=>job.feature)).toEqual(features);
});

for (const feature of features) {
  test('[AI-02] '+feature+' fails closed on quota store outage, even with a warm session',async()=>{
    const app = await setup();
    app.store.down = true;
    await app.deny(feature,{},[503]);
    app.store.down = false;
    await app.allow(feature);
    app.store.down = true;
    await app.deny(feature,{},[503]);
  });
}

test('[AI-02] concurrent requests cannot both take the last session slot',async()=>{
  const app = await setup();
  app.limits.session = 1;
  const responses = await Promise.all([app.post(),app.post()]);
  expect(responses.map(r=>r.status).sort()).toEqual([200,429]);
  expect(app.dispatch).toHaveBeenCalledTimes(1);
});

test('[AI-02] a failed provider attempt releases the concurrency slot',async()=>{
  const app = await setup();
  app.limits.concurrent = 1;
  app.dispatch.mockResolvedValueOnce({status:'error'});
  expect((await app.post()).ok).toBe(false);
  expect(app.dispatch).toHaveBeenCalledTimes(1);
  await app.allow();
});

for (const replay of [false,true]) {
  test('[AI-02] block '+(replay?'in-flight replay':'overlapping work')+' and release a completed slot',async()=>{
    const app = await setup();
    app.limits.concurrent = replay?3:1;
    let release!: (outcome:Outcome)=>void;
    const pending = new Promise<Outcome>(resolve=>{release=resolve;});
    const barrier = dispatchBarrier();
    app.dispatch.mockImplementationOnce(()=>{
      barrier.entered();
      return pending;
    });
    const first = app.post('chat',{action:'original'});
    try {
      await barrier.wait(first);
      const second = app.post('chat',{action:replay?'original':'different'});
      expect([409,429]).toContain((await second).status);
      expect(app.dispatch).toHaveBeenCalledTimes(1);
    } finally {
      release(success('chat'));
      await first;
    }
    expect((await first).status).toBe(200);
    await app.allow('chat',{action:'next'});
  });
}

test('[AI-02] completed action IDs are owner-scoped and cannot replay with changed content',async()=>{
  const app = await setup();
  const action = 'same-operation';
  const result = await app.allow('chat',{action});
  const repeated = await app.post('chat',{action});
  // Cached delivery or explicit replay rejection are both safe for Chunk 1.
  if (repeated.ok) expect(await repeated.json()).toEqual(await result.json());
  else expect(repeated.status).toBe(409);
  expect(app.dispatch).toHaveBeenCalledTimes(1);
  await app.deny('chat',{action,body:{...bodies.chat,text:'你好！'}},[409]);
  await app.allow('chat',{action,who:other});
});
