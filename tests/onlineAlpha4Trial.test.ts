import {expect,test,vi} from 'vitest';
import {funded,trial} from './onlineAlpha3EconomyHarness';
import {remaining} from '../lib/hostedEconomy';
import {storage} from './alpha4Harness';

// Proposed trusted inputs. The guest has a stable ledger owner, but no
// registered account row. The server owns the counter and all debits.
async function setupTrial(guestExchanges:number,accountMessages=20) {
  const app = await funded();
  const guest = {account:'guest:g1',guestId:'g1',session:'guest-session',network:'net1'};
  Object.assign(app.economy,{guestExchanges});
  app.economy.accounts[trial.account].messages = accountMessages;
  const runtime = (await import('../lib/hostedRuntime')).getRuntime()!;
  const started = vi.fn(()=>app.consent.mockReturnValue(true));
  app.consent.mockReturnValue(false);
  Object.assign(runtime,{provider:'MockRouter',start:started});
  const identify = runtime.identify;
  const identities = new WeakMap<Request,typeof trial>();
  runtime.identify = request=>identities.get(request)??identify(request);
  async function session(who:typeof trial,begin=false) {
    const origin = 'http://localhost';
    const req = new Request(origin+'/api/ai/'+(begin?'start':'status'),{
      method:begin?'POST':'GET',headers:{origin}
    });
    identities.set(req,who);
    return begin ? await (await import('../app/api/ai/start/route')).POST(req)
      : await (await import('../app/api/ai/status/route')).GET(req);
  }
  return {...app,guest,session,started};
}

// Proposed experiment input: inject only entropy, never the assigned cohort.
// In experiment mode the fixed guest allowance must not determine the arm.
test('[TRY-01/TRY-03] draw once per new guest, never per session, network or account',async()=>{
  const app = await setupTrial(4);
  const trialDraw = vi.fn().mockReturnValueOnce(0).mockReturnValueOnce(0.999).mockReturnValue(0.5);
  const runtime = (await import('../lib/hostedRuntime')).getRuntime()!;
  const economy = Object.assign(runtime.economy!,{trialDraw});
  const ledger = new Map<string,unknown>();
  const second = {...app.guest,guestId:'g2',account:'guest:g2',session:'s2'};
  expect(remaining(ledger,economy,trial)).toBe(20);
  expect(trialDraw).not.toHaveBeenCalled();
  const firstArm = remaining(ledger,economy,app.guest);
  expect.soft(trialDraw).toHaveBeenCalledTimes(1);
  const secondArm = remaining(ledger,economy,second);
  expect.soft([firstArm,secondArm].sort()).toEqual([3,5]);
  for (const [who,arm] of [[app.guest,firstArm],[second,secondArm]] as const) {
    const renewed = {...who,session:'renewed',network:'new-network'};
    expect(remaining(structuredClone(ledger),economy,renewed)).toBe(arm);
  }
  expect(trialDraw).toHaveBeenCalledTimes(2);
});

for (const arm of [3,5]) {
  test('[TRY-01/TRY-03] '+arm+' exchanges assigned before exposure, retained through reload and cold restart',async()=>{
    const app = await setupTrial(arm);
    const {disk} = storage({});
    const identity = async()=>{
      const {guestId,sessionId} = (await import('../lib/guest')).guestSession(disk,app.now());
      return {guestId,session:sessionId,network:'net1',account:'guest:'+guestId};
    };
    const who = await identity();
    const trialDraw = vi.fn().mockReturnValueOnce(arm===3?0:0.999).mockReturnValue(arm===3?0.999:0);
    Object.assign(app.economy,{trialDraw});
    const status = async(user:typeof trial)=> (await app.session(user)).json();
    const initial = await Promise.all([status(who),status(who)]);
    for (const offer of initial)
      expect.soft(offer).toMatchObject({available:true,guest:true,cohort:arm,remaining:arm});
    expect.soft(trialDraw).toHaveBeenCalledTimes(1);
    expect(app.started).not.toHaveBeenCalled();
    expect(app.dispatch).not.toHaveBeenCalled();
    expect((await app.session(who,true)).status).toBe(200);
    const send = async(user:typeof who,left:number)=>{
      const result = await app.allow('chat',{who:user});
      expect.soft(result.headers.get('x-remaining-messages')).toBe(String(left));
    };
    await send(who,arm-1);
    const reloaded = await identity();
    expect(reloaded).toEqual(who);
    expect.soft(await status(reloaded)).toMatchObject({cohort:arm,remaining:arm-1});
    await send(reloaded,arm-2);

    // Keep durable records only. A fresh configuration, session and server
    // module must not turn a spent five-exchange arm into a fresh three.
    const snapshot = app.store.atomic(records=>structuredClone(records));
    vi.resetModules();
    app.clock.now += 31*60_000;
    const runtime = (await import('../lib/hostedRuntime')).getRuntime()!;
    runtime.economy = {...runtime.economy!,guestExchanges:8-arm};
    runtime.store = {atomic:update=>update(snapshot)};
    const resumed = await identity();
    expect(resumed.guestId).toBe(who.guestId);
    expect(resumed.session).not.toBe(who.session);
    expect.soft(await status(resumed)).toMatchObject({cohort:arm,remaining:arm-2});
    expect(app.dispatch).toHaveBeenCalledTimes(2);
    expect.soft(trialDraw).toHaveBeenCalledTimes(1);
    expect(await status(trial)).toMatchObject({remaining:20});
  });
}

for (const [guestLimit,accountLimit] of [[2,20],[4,20],[2,12]]) {
  test('[TRY-01] offer '+guestLimit+' guest exchanges independently of '+accountLimit+' account messages',async()=>{
    const app = await setupTrial(guestLimit,accountLimit);
    expect(await (await app.session(trial)).json()).toMatchObject({remaining:accountLimit});
    expect(await (await app.session(app.guest)).json()).toMatchObject({
      available:true,guest:true,remaining:guestLimit
    });
    expect(app.started).not.toHaveBeenCalled();
    expect(app.dispatch).not.toHaveBeenCalled();
    await app.deny('chat',{who:app.guest},[403]);
  });
}

test('[TRY-01] only accepted exchanges decrement the guest counter and zero cannot restart or overdraw',async()=>{
  const app = await setupTrial(2);
  const who = app.guest;
  expect((await app.session(who,true)).status).toBe(200);
  app.dispatch.mockRejectedValueOnce(Error('synthetic outage'));
  expect((await app.post('chat',{who})).status).toBe(502);
  expect(await (await app.session(who)).json()).toMatchObject({remaining:2});
  for (const left of [1,0]) {
    const result = await app.allow('chat',{who});
    expect(result.headers.get('x-remaining-messages')).toBe(String(left));
    expect(await (await app.session(who)).json()).toMatchObject({remaining:left});
  }
  expect((await app.session(who,true)).status).toBe(429);
  await app.deny('chat',{who},[429]);
  expect(app.dispatch).toHaveBeenCalledTimes(3);
  expect(await (await app.session(trial)).json()).toMatchObject({remaining:20});
});
