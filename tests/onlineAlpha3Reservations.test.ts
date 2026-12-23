import {expect,test} from 'vitest';
import {bodies,dispatchBarrier,features,type Outcome} from './onlineAlpha3Harness';
import {funded,otherSubscriber,otherTrial,paid,subscriber,trial} from './onlineAlpha3EconomyHarness';

for (const [pool,first,peer,independent] of [
  ['trial',trial,otherTrial,subscriber],
  ['subscriber',subscriber,otherSubscriber,trial]
] as const) {
  test('[ECO-11] exhausting the '+pool+' pool blocks its peers and leaves the other pool usable',async()=>{
    const app = await funded();
    app.economy.limits[pool] = app.max;
    await app.allow('chat',{who:first});
    await app.deny('chat',{who:peer},[429,503]);
    await app.allow('chat',{who:independent});
  });

  test('[ECO-11] the global ceiling can stop '+pool+' even with ample pool funds',async()=>{
    const app = await funded();
    app.economy.limits.global = app.max+249;
    await app.allow('chat',{who:independent}); // costs 250
    await app.deny('chat',{who:first},[429,503]);
    // A cheaper service still fits, and also counts toward the same ceiling.
    await app.allow('definition',{who:first});
    await app.deny('deck',{who:independent},[429,503]);
  });

  test('[ECO-11] global shutdown overrides funded '+pool+' access on every route',async()=>{
    const app = await funded();
    await app.allow('chat',{who:first});
    app.economy.enabled = false;
    for (const feature of features) await app.deny(feature,{who:first},[403,503]);
  });
}

test('[ECO-11] shutdown between approved attempts also stops a reserved retry',async()=>{
  const app = await funded();
  app.dispatch.mockImplementationOnce(async()=>{
    app.economy.enabled = false;
    return {...paid('first',25),status:'retry'};
  });
  expect([403,503]).toContain((await app.post()).status);
  expect(app.dispatch).toHaveBeenCalledTimes(1);
});

for (const bottleneck of ['message','trial','global'] as const) {
  test('[ECO-12] only one parallel request fits the remaining '+bottleneck+' allowance',async()=>{
    const app = await funded();
    const {accounts,limits} = app.economy;
    if (bottleneck==='message') accounts[trial.account].messages = 1;
    // One microdollar short of two full retry plans. A single-attempt hold,
    // or waiting for the first invoice before checking, would admit both.
    else limits[bottleneck] = 2*app.max-1;
    const peer = bottleneck==='message' ? {...trial,session:'another-session'}
      : bottleneck==='trial' ? otherTrial : subscriber;
    const gate = dispatchBarrier();
    let release!: (value:Outcome)=>void;
    const pending = new Promise<Outcome>(resolve=>{release=resolve;});
    app.dispatch.mockImplementationOnce(()=>{
      gate.entered();
      return pending;
    });
    const requests = [app.post('chat',{who:trial}),app.post('chat',{who:peer})];
    try {
      const firstResponse = Promise.race(requests);
      await gate.wait(firstResponse);
      expect(bottleneck==='message' ? [403,429] : [429,503]).toContain((await firstResponse).status);
      expect(app.dispatch).toHaveBeenCalledTimes(1);
    } finally {
      release(paid('winner',250));
      await Promise.all(requests);
    }
    expect((await Promise.all(requests)).filter(r=>r.status===200)).toHaveLength(1);
    if (bottleneck==='message') await app.deny('chat',{},[429,403]);
    else await app.allow('chat',{who:peer});
  });
}

test('[ECO-12] a rejected cost reservation leaves the last message and other budgets intact',async()=>{
  const app = await funded();
  app.economy.accounts[trial.account].messages = 1;
  app.economy.limits.trial = app.max;
  app.economy.limits.global = app.max-1;
  await app.deny('chat',{},[429,503]);
  app.economy.limits.global++;
  await app.allow();
  await app.deny('chat',{},[429,403,503]);
});

test('[ECO-12] a player with no messages cannot tie up the last global reservation',async()=>{
  const app = await funded();
  app.economy.accounts[trial.account].messages = 0;
  app.economy.limits.global = app.max;
  await app.deny('chat',{},[403,429]);
  await app.allow('chat',{who:subscriber});
});

test('[ECO-12] retries of one action share a single reservation, outcome and message charge',async()=>{
  const app = await funded();
  app.economy.accounts[trial.account].messages = 2;
  app.economy.limits.global = app.max+250;
  const action = 'same-exchange';
  const gate = dispatchBarrier();
  let release!: (value:Outcome)=>void;
  const pending = new Promise<Outcome>(resolve=>{release=resolve;});
  app.dispatch.mockImplementationOnce(()=>{
    gate.entered();
    return pending;
  });
  const original = app.post('chat',{action});
  try {
    await gate.wait(original);
    await app.deny('chat',{action},[409,429]);
  } finally {
    release(paid('original',250));
    await original;
  }
  const response = await original;
  expect(response.status).toBe(200);
  await app.deny('chat',{action,body:{...bodies.chat,text:'different'}},[409]);
  const retry = await app.post('chat',{action});
  expect(retry.status).toBe(200);
  expect(await retry.json()).toEqual(await response.json());
  expect(app.dispatch).toHaveBeenCalledTimes(1);
  await app.allow('chat',{action:'second-exchange'});
  app.economy.limits.global += app.max;
  await app.deny('chat',{},[403,429]);
});
