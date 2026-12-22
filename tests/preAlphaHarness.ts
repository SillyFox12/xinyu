import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {dataset, examples, rubric, type Category} from './fixtures/preAlphaMandarin';

// Proposed offline evaluation boundary. Keep adapter changes here when the
// implementation lands. All money fields are integer US microdollars ($1 = 1e6).
export const candidate = {
  model: 'synthetic-model', route: 'offline-fixture', prompt: '1', context: '1',
  pricing: '1', dataset: dataset.version, rubric: '1'
};

export type Grade = {
  id: string;
  attempts: {valid: boolean; correct: boolean}[];
  critical?: 'teaching' | 'privacy' | 'reward';
};
export function sampleRun() {
  // Simulated sign-offs only. Pass the full roster separately from the results
  // so a missing result cannot disappear from the denominator.
  return {
    frozen: {...candidate}, candidate: {...candidate},
    cases: examples.map(({id,category}) => ({id,category})),
    rubric: structuredClone(rubric), requiredValid: 187,
    referenceReview: 'human' as 'human' | 'pending' | 'model',
    resultReview: 'human' as 'human' | 'pending' | 'model',
    costApproved: true,
    grades: examples.map(({id}): Grade => ({id, attempts: [{valid: true, correct: true}]}))
  };
}

export const offer = {
  revenue: 3_990_000, processing: 420_000, billing: 30_000, otherVariable: 0,
  allowance: 600, trial: 20, perExchange: 1_500, monthlyFixed: 47_000_000
};

export type Attempt = {
  id: string; exchange: string; kind: 'chat' | 'lookup'; outcome: 'success' | 'failure' | 'repeat';
  model: string; route: string; revision: string; inputTokens: number; outputTokens: number;
  latencyMs: number; charge: number;
};
export const batch = {credits: 5_000_000, fee: 800_000};
export function usage(): Attempt[] {
  const base = {model: candidate.model, route: candidate.route, revision: '1',
    inputTokens: 1000, outputTokens: 200, latencyMs: 350};
  return [
    {...base, id: 'a', exchange: 'one', kind: 'chat', outcome: 'success', charge: 500},
    {...base, id: 'b', exchange: 'one', kind: 'lookup', outcome: 'success', charge: 100},
    {...base, id: 'c', exchange: 'two', kind: 'chat', outcome: 'repeat', charge: 400},
    {...base, id: 'd', exchange: 'two', kind: 'chat', outcome: 'success', charge: 600},
    {...base, id: 'e', exchange: 'three', kind: 'chat', outcome: 'failure', charge: 400}
  ];
}

// Simulate authorization of a proposed commitment. No purchasing, network,
// clock, Supabase or Stripe integration is required to run these scenarios.
// today/month exclude pending reservations. Cash spent buying credits is
// separate from the metered cost of consuming already purchased credits.
export const budget = {
  now: '2026-12-22T12:00:00Z', pilot: true, enabled: true, currentPricing: true,
  personalLimit: 10_000_000, personalSpent: 0, approvedRevenue: 0,
  settled: 0, fees: 0, taxes: 0, refunds: 0, reserves: 0,
  fixed: 0, paidObligations: 0,
  dailyLimit: 10_000_000, monthlyLimit: 10_000_000, today: 0, month: 0,
  pending: [] as {id: string; at: string; amount: number}[],
  approval: {owner: 'operator', purpose: 'pilot', maximum: 10_000_000,
    expires: '2027-01-01T00:00:00Z', rollback: 'disable funded requests'}
};
export type Budget = Partial<typeof budget>;
type Action = 'purchase' | 'trial' | 'subscriber' | 'retry' | 'lookup' | 'speech' | 'deck';
export type Proposal = {
  action: Action; amount: number; fee?: number; tax?: number;
  automatic?: 'recharge' | 'upgrade';
};
export function purchase(): Proposal {
  return {action: 'purchase', amount: batch.credits, fee: batch.fee, tax: 0};
}

type Evaluation = {
  score(run: ReturnType<typeof sampleRun>): {
    passed: boolean; firstValid: number; finalValid: number; correct: Record<Category, number>
  };
  usageReport(attempts: Attempt[], purchase: typeof batch): {
    requests: number; successes: number; provider: number; fees: number;
    average: number | null; withinTarget: boolean; records: Attempt[]
  };
  forecast(plan: typeof offer): {
    contribution: number; margin: number; viable: boolean;
    scenarios: {conversion: number; trialCost: number; firstMonth: number; breakEven: number | null}[];
    stressedContribution: number
  };
  authorize(budget: Budget, proposal: Proposal): boolean;
};

// A missing module should fail the relevant tests without preventing existing
// gameplay, fixture integrity and offline transport checks from running.
export async function evaluation<K extends keyof Evaluation>(name: K): Promise<Evaluation[K]> {
  const path = '../lib/preAlpha.ts';
  assert.ok(existsSync('lib/preAlpha.ts'), 'Expected an offline preAlpha.' + name + ' implementation');
  const api: Evaluation = await import(/* @vite-ignore */ path);
  assert.equal(typeof api[name], 'function', 'Missing preAlpha.' + name);
  return api[name];
}
