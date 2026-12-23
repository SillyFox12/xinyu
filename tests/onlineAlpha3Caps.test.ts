import {expect,test,vi} from 'vitest';
import {bodies,dispatchBarrier,features,setup,success} from './onlineAlpha3Harness';

for (const feature of features) {
  test('[ECO-09] '+feature+' admits the exact input bound and blocks one extra unit',async()=>{
    const app = await setup();
    const cap = app.policies[feature];
    await app.allow(feature);
    expect(app.estimate).toHaveBeenCalled();
    expect(app.dispatch.mock.calls[0][0].maxOutput).toBe(cap.output);
    app.estimate.mockReturnValue(cap.input+1);
    await app.deny(feature,{},[400,413]);
    app.estimate.mockReturnValue(NaN);
    await app.deny(feature);
  });

  test('[ECO-09] '+feature+' rejects provider output above the requested maximum',async()=>{
    const app = await setup();
    const maximum = app.policies[feature].output;
    app.dispatch.mockResolvedValueOnce({...success(feature),outputUnits:maximum})
      .mockResolvedValueOnce({...success(feature),outputUnits:maximum+1});
    await app.allow(feature);
    expect((await app.post(feature)).status).toBe(502);
    expect(app.dispatch).toHaveBeenCalledTimes(2);
  });

  test('[ECO-09] '+feature+' rejects a one-microdollar overrun before dispatch',async()=>{
    const app = await setup();
    const cap = app.policies[feature];
    await app.allow(feature);
    cap.attemptCost--;
    await app.deny(feature);
    cap.attemptCost++;
    cap.exchangeCost--;
    await app.deny(feature);
  });

  test('[ECO-09] '+feature+' aborts hung work at the per-request deadline',async()=>{
    const app = await setup();
    await app.allow(feature);
    const limit = app.policies[feature].timeoutMs;
    vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
    const barrier = dispatchBarrier();
    app.dispatch.mockImplementationOnce(({signal})=>new Promise(resolve=>{
      signal.addEventListener('abort',()=>resolve({status:'error'}),{once:true});
      barrier.entered();
    }));
    const pending = app.post(feature);
    await barrier.wait(pending);
    const {signal} = app.dispatch.mock.calls[1][0];
    app.clock.now += limit-1;
    await vi.advanceTimersByTimeAsync(limit-1);
    expect(signal.aborted).toBe(false);
    app.clock.now++;
    await vi.advanceTimersByTimeAsync(1);
    expect(signal.aborted).toBe(true);
    expect((await pending).status).toBe(504);
    expect(app.dispatch).toHaveBeenCalledTimes(2);
  });

  test('[ECO-09] '+feature+' exhausts only the approved retry count',async()=>{
    const app = await setup();
    app.dispatch.mockResolvedValue({status:'retry'});
    const response = await app.post(feature);
    expect(app.dispatch).toHaveBeenCalledTimes(feature==='chat'?2:1);
    expect(response.ok).toBe(false);
  });
}

test('[ECO-09] enforce history count separately from metered prompt size',async()=>{
  const app = await setup();
  const history = [{role:'user',content:'你好'},{role:'assistant',content:'你好！'}];
  await app.allow('chat',{body:{...bodies.chat,history}});
  await app.deny('chat',{body:{...bodies.chat,history:[...history,history[0]]}},[400,413]);
});

test('[ECO-09] a client cannot lower server estimates or raise request, retry and spend limits',async()=>{
  const app = await setup();
  await app.allow();
  app.estimate.mockReturnValue(app.policies.chat.input+1);
  await app.deny('chat',{body:{...bodies.chat,inputUnits:1,maxOutput:50000,
    timeoutMs:90000,retries:10,exchangeCost:999999}},[400,403,413]);
});

test('[ECO-09] include the whole retry plan in the exchange ceiling even when the first call fits',async()=>{
  const app = await setup();
  const cap = app.policies.chat;
  cap.exchangeCost = cap.attemptCost;
  await app.deny('chat');
  cap.retries = 0;
  await app.allow();
  cap.retries = 2;
  cap.exchangeCost = cap.attemptCost*3;
  cap.exchangeMs = cap.timeoutMs*3;
  app.dispatch.mockResolvedValueOnce({status:'retry'}).mockResolvedValueOnce({status:'retry'});
  expect((await app.post()).status).toBe(200);
  expect(app.dispatch).toHaveBeenCalledTimes(4);
});

test('[ECO-09] no new attempt after the total exchange deadline, including queue delays',async()=>{
  const app = await setup();
  app.dispatch.mockImplementationOnce(async()=>{
    app.clock.now += app.policies.chat.exchangeMs;
    return {status:'retry'};
  });
  expect((await app.post()).status).toBe(504);
  expect(app.dispatch).toHaveBeenCalledTimes(1);
});

test('[ECO-09] retry cannot exceed the remaining deadline or change output limits',async()=>{
  const app = await setup();
  await app.allow();
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  const barrier = dispatchBarrier();
  app.dispatch.mockImplementationOnce(async()=>{
    app.clock.now += app.policies.chat.exchangeMs-20;
    return {status:'retry'};
  }).mockImplementationOnce(({signal})=>new Promise(resolve=>{
    signal.addEventListener('abort',()=>resolve({status:'error'}),{once:true});
    barrier.entered();
  }));
  const pending = app.post();
  await barrier.wait(pending);
  const last = app.dispatch.mock.calls[2][0];
  expect(last.maxOutput).toBe(app.policies.chat.output);
  app.clock.now += 20;
  await vi.advanceTimersByTimeAsync(20);
  expect(last.signal.aborted).toBe(true);
  expect((await pending).status).toBe(504);
});

test('[ECO-09] missing or invalid numeric limits never enable unlimited work',async()=>{
  const app = await setup();
  await app.allow();
  const cap = app.policies.chat;
  for (const field of ['input','output','history','timeoutMs','retries','attemptCost','exchangeCost','exchangeMs'] as const) {
    const original = cap[field];
    for (const value of [undefined,Infinity,NaN,-1,1.5]) {
      Object.assign(cap,{[field]:value});
      await app.deny('chat',{},[503]);
    }
    cap[field] = original;
  }
  await app.allow();
});
