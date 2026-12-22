import {test} from 'vitest';
import assert from 'node:assert/strict';
import {batch, budget, evaluation, offer, purchase, usage, type Budget} from './preAlphaHarness';

test('[ECO-02/03] allocate the actual minimum purchase fee across every billable attempt', async () => {
  const report = await evaluation('usageReport');
  const attempts = usage();
  const result = report(attempts, batch);
  assert.equal(result.requests, 5);
  assert.equal(result.successes, 2, 'A definition, retry and failure are expenses, not additional exchanges');
  assert.equal(result.provider, 2000);
  assert.equal(result.fees, 320, '$0.80 on $5 of credits is 16%');
  assert.equal(result.average, 1160);
  assert.equal(result.withinTarget, true);
  assert.equal(report(attempts, {credits: 20_000_000, fee: 1_100_000}).average, 1055);
});

test('[ECO-02] preserve pricing evidence, exclude conversation content and avoid duplicate charges', async () => {
  const report = await evaluation('usageReport');
  const attempts = usage().map(a => ({...a, text: 'PRIVATE_SENTENCE', history: ['PRIVATE_CONTEXT']}));
  const result = report([...attempts, {...attempts[0]}], batch);
  assert.equal(result.provider, 2000);
  assert.equal(result.requests, 5);
  for (const attempt of usage()) {
    const record = result.records.find(r => r.id === attempt.id);
    assert.ok(record);
    for (const [key, value] of Object.entries(attempt)) assert.equal(Reflect.get(record, key), value, key);
  }
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_SENTENCE|PRIVATE_CONTEXT/);
});

test('[ECO-03] no denominator, a fee-induced overrun and an exact boundary are distinct', async () => {
  const report = await evaluation('usageReport');
  for (const attempts of [[], usage().slice(1,3), usage().slice(-1)]) {
    const result = report(attempts, batch);
    assert.equal(result.average, null);
    assert.equal(result.withinTarget, false);
  }
  const one = [{...usage()[0], charge: 1500}];
  assert.equal(report(one, {...batch, fee: 0}).withinTarget, true);
  assert.equal(report(one, batch).withinTarget, false);
  assert.equal(report([{...one[0], charge: 1501}], {...batch, fee: 0}).withinTarget, false);
});

test('[ECO-04/05] full allowance, conversion sensitivity, double AI cost and cash break-even', async () => {
  const forecast = await evaluation('forecast');
  const result = forecast(offer);
  assert.equal(result.contribution, 2_640_000);
  assert.ok(Math.abs(result.margin - 2.64 / 3.99) < 1e-9);
  assert.equal(result.stressedContribution, 1_740_000);
  assert.equal(result.viable, true);
  // Each trial costs $0.03. All newly acquired subscribers pay once.
  for (const [conversion, trialCost, firstMonth, breakEven] of [
    [0.01, 3_000_000, -360_000, null],
    [0.03, 1_000_000, 1_640_000, 29],
    [0.05, 600_000, 2_040_000, 24]
  ] as const) {
    const row = result.scenarios.find(s => s.conversion === conversion);
    assert.ok(row);
    assert.equal(row.trialCost, trialCost);
    assert.equal(row.firstMonth, firstMonth);
    assert.equal(row.breakEven, breakEven);
  }
  assert.equal(forecast({...offer, monthlyFixed: 0}).contribution, result.contribution);
  assert.equal(forecast({...offer, allowance: 300}).contribution, 3_090_000);
});

test('[ECO-04/05] require both the 60% margin floor and positive acquisition economics at 3%', async () => {
  const forecast = await evaluation('forecast');
  const edge = {...offer, otherVariable: 246_000};
  assert.equal(forecast(edge).viable, true);
  assert.equal(forecast({...edge, otherVariable: 246_001}).viable, false);
  assert.equal(forecast({...offer, trial: 53}).viable, false, 'Trial acquisition alone exceeds contribution');
  assert.equal(forecast({...offer, perExchange: 3000}).viable, false);
});

test('[COST-01/03/04/06/10] default $0 authorization, no automatic charge or incomplete approval', async () => {
  const authorize = await evaluation('authorize');
  const proposal = purchase();
  for (const automatic of ['upgrade','recharge'] as const)
    assert.equal(authorize(budget, {...proposal, automatic}), false, automatic);
  for (const state of [{}, {...budget, approval: undefined}, {...budget, personalLimit: 0},
    {...budget, approval: {...budget.approval, expires: budget.now}},
    {...budget, approval: {...budget.approval, maximum: batch.credits}},
    ...['owner','purpose','rollback'].map(k => ({...budget, approval: {...budget.approval, [k]: ''}}))]) {
    assert.equal(authorize(state, proposal), false, JSON.stringify(state));
  }
});

test('[COST-07] the pilot ceiling includes fees, taxes and prior cash purchases exactly once', async () => {
  const authorize = await evaluation('authorize');
  assert.equal(authorize(budget, purchase()), true);
  const prior = {...budget, personalSpent: 5_800_000};
  assert.equal(authorize(prior, purchase()), false);
  assert.equal(authorize({...budget, personalSpent: 4_200_000}, purchase()), true);
  assert.equal(authorize({...budget, personalSpent: 4_200_000}, {...purchase(), tax: 1}), false);
  for (const invalid of [-1, 0.5, NaN, Infinity]) {
    assert.equal(authorize(budget, {...purchase(), fee: invalid}), false);
    assert.equal(authorize(budget, {...purchase(), tax: invalid}), false);
  }
  const raised = {...prior, personalLimit: 20_000_000, approval: {...budget.approval, maximum: 20_000_000},
    dailyLimit: 20_000_000, monthlyLimit: 20_000_000};
  assert.equal(authorize(raised, purchase()), false, 'A generic budget increase cannot lift the pilot cap');
  // Consuming already purchased credits uses the inference budget, not more personal cash.
  assert.equal(authorize({...prior, personalLimit: prior.personalSpent}, {action: 'trial', amount: 1500}), true);
});

test('[COST-10/11] only approved, settled net revenue may supplement personal funding', async () => {
  const authorize = await evaluation('authorize');
  // $75 personal investment already used. $25 settled less $15 deductions leaves $10.
  const state = {...budget, pilot: false, personalLimit: 75_000_000, personalSpent: 75_000_000,
    settled: 25_000_000, fees: 2_000_000, taxes: 3_000_000, refunds: 4_000_000, reserves: 6_000_000,
    approvedRevenue: 10_000_000, fixed: 2_000_000, paidObligations: 2_200_000,
    dailyLimit: 100_000_000, monthlyLimit: 100_000_000};
  assert.equal(authorize(state, purchase()), true);
  assert.equal(authorize({...state, approvedRevenue: 0}, purchase()), false);
  assert.equal(authorize({...state, settled: state.settled - 1}, purchase()), false);
  assert.equal(authorize({...state, approvedRevenue: state.approvedRevenue - 1}, purchase()), false);
  assert.equal(authorize({...state, monthlyLimit: 75_000_000, month: 75_000_000}, purchase()), false);
});

test('[COST-11/ECO-06] reserve paid obligations before new trials and include unsettled calls at UTC rollover', async () => {
  const authorize = await evaluation('authorize');
  const state = {...budget, now: '2026-12-01T00:00:00Z', monthlyLimit: 6000, dailyLimit: 6000,
    paidObligations: 3000, pending: [{id: 'last', at: '2026-11-30T23:59:59Z', amount: 1500}]};
  assert.equal(authorize(state, {action: 'trial', amount: 1500}), true);
  assert.equal(authorize(state, {action: 'trial', amount: 1501}), false);
  assert.equal(authorize(state, {action: 'subscriber', amount: 3000}), true);
  assert.equal(authorize(state, {action: 'subscriber', amount: 4501}), false);
});

test('[ECO-06/07/08] a shutdown, missing or stale limits and exhausted budgets block every funded service', async () => {
  const authorize = await evaluation('authorize');
  const states: Budget[] = [{...budget, enabled: false}, {...budget, currentPricing: false},
    {...budget, dailyLimit: undefined}, {...budget, monthlyLimit: undefined},
    {...budget, dailyLimit: NaN}, {...budget, monthlyLimit: Infinity},
    {...budget, today: budget.dailyLimit}, {...budget, month: budget.monthlyLimit}];
  for (const action of ['trial','subscriber','retry','lookup','speech','deck'] as const) {
    assert.equal(authorize(budget, {action, amount: 1500}), true, action);
    for (const state of states) assert.equal(authorize(state, {action, amount: 1500}), false, action);
    for (const amount of [-1, NaN, Infinity]) assert.equal(authorize(budget, {action, amount}), false);
  }
});
