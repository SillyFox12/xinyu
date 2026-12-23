import {expect,test,vi} from 'vitest';
import {reply} from './fixture';
import {bodies,dispatchBarrier,success} from './onlineAlpha3Harness';
import {funded,otherTrial,paid,reconcile,subscriber,trial,type Metered} from './onlineAlpha3EconomyHarness';

for (const scope of ['trial','global'] as const) {
  test('[ECO-13] '+scope+' settles the provider invoice instead of the estimate or full hold',async()=>{
    const app = await funded();
    // The output count implies 250 at list rates. The invoice reports 137.
    app.economy.limits[scope] = app.max+136;
    app.dispatch.mockResolvedValueOnce(paid('discounted',137));
    await app.allow();
    await app.deny('chat',{},[429,503]);
    app.economy.limits[scope]++;
    await app.allow(); // exactly one full exchange still fits
    await app.deny('chat',{},[429,503]);
  });
}

test('[ECO-12/13] a billable retry uses the same message and settles both distinct attempt costs',async()=>{
  const app = await funded();
  app.economy.accounts[trial.account].messages = 2;
  app.economy.limits.global = app.max+23+137-1;
  const retry:Metered = {...paid('partial',23),status:'retry'};
  app.dispatch.mockResolvedValueOnce(retry).mockResolvedValueOnce(paid('final',137));
  expect((await app.post()).status).toBe(200);
  expect(app.dispatch).toHaveBeenCalledTimes(2);
  await app.deny('chat',{},[429,503]);
  app.economy.limits.global++;
  await app.allow();
  app.economy.limits.global += app.max;
  await app.deny('chat',{},[403,429]);
});

for (const reason of ['daily','outage'] as const) {
  test('[ECO-13] '+reason+' reconciliation releases only the excess of an unresolved charge once',async()=>{
    const app = await funded();
    const {economy,max} = app;
    economy.limits.global = max+137;
    economy.accounts[trial.account].messages = 1;
    const uncertain:Metered = {status:'error',chargeId:'delayed'};
    app.dispatch.mockResolvedValueOnce(uncertain);
    expect((await app.post()).ok).toBe(false);
    expect(app.dispatch).toHaveBeenCalledTimes(1);
    if (reason==='daily') app.clock.now += 86_400_000;
    // The unresolved maximum must survive even a day boundary.
    await app.deny('chat',{},[429,503]);
    economy.statement.mockResolvedValue({
      charges:[{chargeId:'delayed',route:app.policies.chat.route,cost:137}],
      balance:economy.openingBalance-137
    });
    expect((await reconcile(reason)).discrepancies).toEqual([]);
    expect(economy.statement).toHaveBeenCalledTimes(1);
    expect((await reconcile(reason)).discrepancies).toEqual([]);
    // Exactly 137 should remain spent. Releasing the whole hold or refunding
    // its excess twice would allow this one-microdollar shortfall.
    economy.limits.global--;
    await app.deny('chat',{},[429,503]);
    economy.limits.global++;
    await app.allow();
  });

  test('[ECO-13] '+reason+' reconciliation matches settled charge IDs, totals and purchased balance during shutdown',async()=>{
    const app = await funded();
    const {economy,max} = app;
    economy.limits.global = max+200;
    app.dispatch.mockResolvedValueOnce(paid('one',125)).mockResolvedValueOnce(paid('two',75));
    await app.allow();
    await app.allow('chat',{who:subscriber});
    economy.enabled = false;
    if (reason==='daily') app.clock.now += 86_400_000;
    const route = app.policies.chat.route;
    economy.statement.mockResolvedValue({
      charges:[{chargeId:'two',route,cost:75},{chargeId:'one',route,cost:125}],
      balance:economy.openingBalance-200
    });
    expect((await reconcile(reason)).discrepancies).toEqual([]);
    expect(economy.statement).toHaveBeenCalledTimes(1);
    await app.deny('chat',{},[403,503]);
    economy.enabled = true;
    await app.allow(); // neither settled charge can be debited again
  });
}

for (const [reason,problem,chargeId,cost,debit] of [
  ['daily','replaced charge ID with unchanged total','unknown',137,137],
  ['outage','unexplained invoice increase','known',138,138],
  ['daily','unexplained purchased balance loss','known',137,138]
] as const) {
  test('[ECO-13] '+reason+' reconciliation flags '+problem+' and halts both pools on the affected route',async()=>{
    const app = await funded();
    app.dispatch.mockResolvedValueOnce(paid('known',137));
    await app.allow();
    if (reason==='daily') app.clock.now += 86_400_000;
    app.economy.statement.mockResolvedValue({
      charges:[{chargeId,route:app.policies.chat.route,cost}],
      balance:app.economy.openingBalance-debit
    });
    const report = await reconcile(reason);
    expect(app.economy.statement).toHaveBeenCalledTimes(1);
    expect(report.discrepancies.length).toBeGreaterThan(0);
    await app.deny('chat',{},[503]);
    await app.deny('chat',{who:subscriber},[503]);
  });
}

test('[ECO-13/14] malformed reply costs the operator its invoice but the player no message',async()=>{
  const app = await funded();
  app.economy.accounts[trial.account].messages = 1;
  app.economy.limits.global = app.max+136;
  app.dispatch.mockResolvedValueOnce({...paid('invalid',137),data:{character_reply_hanzi:''}});
  expect((await app.post()).ok).toBe(false);
  expect(app.dispatch).toHaveBeenCalledTimes(1);
  await app.deny('chat',{who:subscriber},[429,503]);
  app.economy.limits.global++;
  await app.allow();
});

const uncertain:Record<string,Metered> = {
  'missing cost':{...success('chat'),chargeId:'unpriced'},
  'missing usage':{...paid('incomplete',10),outputUnits:undefined},
  'unpriced retry signal':{status:'retry',chargeId:'ambiguous'}
};
for (const problem of ['timeout',...Object.keys(uncertain)]) {
  test('[ECO-14] '+problem+' retains the maximum, releases the message and never blindly retries',async()=>{
    const app = await funded();
    const {economy,max} = app;
    economy.accounts[trial.account].messages = 1;
    economy.limits.global = economy.limits.trial = 2*max-1;
    const action = 'uncertain';
    if (problem==='timeout') {
      vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
      const gate = dispatchBarrier();
      app.dispatch.mockImplementationOnce(({signal})=>new Promise(resolve=>{
        signal.addEventListener('abort',()=>resolve({status:'error'}),{once:true});
        gate.entered();
      }));
      const pending = app.post('chat',{action});
      await gate.wait(pending);
      app.clock.now += app.policies.chat.timeoutMs;
      await vi.advanceTimersByTimeAsync(app.policies.chat.timeoutMs);
      expect((await pending).status).toBe(504);
      vi.useRealTimers();
    } else {
      app.dispatch.mockResolvedValueOnce(uncertain[problem]);
      expect((await app.post('chat',{action})).ok).toBe(false);
    }
    expect(app.dispatch).toHaveBeenCalledTimes(1);
    await app.deny('chat',{who:subscriber},[429,503]); // global hold
    economy.limits.global++;
    await app.deny('chat',{who:otherTrial},[429,503]); // trial hold
    economy.limits.trial++;
    // With enough headroom again, only the original action must stay blocked.
    await app.deny('chat',{action},[409,502,503,504]);
    await app.allow('chat',{action:'fresh'}); // one message is still available
  });
}

test('[ECO-14] a committed reply lost in transit can be recovered once by its owner without paying twice',async()=>{
  const app = await funded();
  const action = 'lost-in-transit';
  app.economy.accounts[trial.account].messages = 2;
  app.economy.limits.global = app.max+137;
  const data = {...reply,english_translation:'Which coffee would you like today?'};
  app.dispatch.mockResolvedValueOnce({...paid('persisted',137),data});
  const lost = await app.allow('chat',{action});
  await lost.body!.cancel(); // server succeeded, client never read the response
  vi.resetModules(); // new handler instance, same transactional backing
  await app.deny('chat',{action,body:{...bodies.chat,text:'changed'}},[409]);
  const who = {...trial,session:'reconnected'};
  const recoveries = await Promise.all([app.post('chat',{who,action}),app.post('chat',{who,action})]);
  expect(recoveries.map(r=>r.status).sort()).toEqual([200,409]);
  expect(await recoveries.find(r=>r.ok)!.json()).toEqual(data);
  await app.deny('chat',{who,action},[409]);
  expect(app.dispatch).toHaveBeenCalledTimes(1);
  await app.allow('chat',{who,action:'next'});
  app.economy.limits.global += app.max;
  await app.deny('chat',{who},[403,429]);
});

test('[ECO-14] a different account using the same action ID cannot retrieve or consume the lost reply',async()=>{
  const app = await funded();
  const action = 'shared-id';
  const privateReply = {...reply,english_translation:'Which tea did you order?'};
  app.dispatch.mockResolvedValueOnce({...paid('private',137),data:privateReply});
  const lost = await app.allow('chat',{action});
  await lost.body!.cancel();
  const independent = await app.allow('chat',{who:otherTrial,action});
  expect(await independent.json()).toEqual(reply);
  const recovered = await app.post('chat',{who:trial,action});
  expect(recovered.status).toBe(200);
  expect(await recovered.json()).toEqual(privateReply);
  expect(app.dispatch).toHaveBeenCalledTimes(2);
});
