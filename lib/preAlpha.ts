// Offline evaluation only. Monetary amounts are integer US microdollars.
type Revision = Record<'model' | 'route' | 'prompt' | 'context' | 'pricing' | 'dataset' | 'rubric', string>;
type Review<C extends string> = {
  frozen: Revision; candidate: Revision; costApproved: boolean;
  referenceReview: string; resultReview: string; requiredValid: number;
  cases: {id: string; category: C}[];
  rubric: Record<C, readonly [number, number]>;
  grades: {id: string; attempts: {valid: boolean; correct: boolean}[]; critical?: string}[];
};

export function score<C extends string>(run: Review<C>) {
  const categories = Object.keys(run.rubric) as C[];
  const correct = Object.fromEntries(categories.map(c => [c, 0])) as Record<C, number>;
  const grades = new Map(run.grades.map(g => [g.id, g]));
  let firstValid = 0, finalValid = 0;
  for (const {id, category} of run.cases) {
    const attempts = grades.get(id)?.attempts;
    if (attempts?.[0]?.valid) firstValid++;
    const final = attempts?.at(-1);
    if (final?.valid) {
      finalValid++;
      if (final.correct) correct[category]++;
    }
  }
  const passed = run.costApproved && run.referenceReview === 'human' && run.resultReview === 'human'
    && (Object.keys(run.frozen) as (keyof Revision)[]).every(k => run.frozen[k] === run.candidate[k])
    && grades.size === run.grades.length && !run.grades.some(g => g.critical)
    && new Set(run.cases.map(c => c.id)).size === run.cases.length
    && finalValid >= run.requiredValid && categories.every(c => {
      const [total, floor] = run.rubric[c];
      return correct[c] >= floor && run.cases.filter(row => row.category === c).length === total;
    });
  return {passed, firstValid, finalValid, correct};
}

type Attempt = {
  id: string; exchange: string; kind: 'chat' | 'lookup'; outcome: 'success' | 'failure' | 'repeat';
  model: string; route: string; revision: string; inputTokens: number; outputTokens: number;
  latencyMs: number; charge: number;
};

export function usageReport(attempts: Attempt[], purchase: {credits: number; fee: number}) {
  const unique = new Map<string, Attempt>();
  const completed = new Set<string>();
  let provider = 0;
  for (const {id, exchange, kind, outcome, model, route, revision, inputTokens, outputTokens, latencyMs, charge} of attempts) {
    if (unique.has(id)) continue;
    // Only retain pricing evidence, even if the caller supplied chat content.
    unique.set(id, {id, exchange, kind, outcome, model, route, revision, inputTokens, outputTokens, latencyMs, charge});
    provider += charge;
    if (kind === 'chat' && outcome === 'success') completed.add(exchange);
  }
  const fees = Math.ceil(provider * purchase.fee / purchase.credits);
  const successes = completed.size;
  const average = successes ? (provider + fees) / successes : null;
  return {requests: unique.size, successes, provider, fees, average,
    withinTarget: average !== null && average <= 1_500, records: [...unique.values()]};
}

type Offer = {
  revenue: number; processing: number; billing: number; otherVariable: number;
  allowance: number; trial: number; perExchange: number; monthlyFixed: number;
};

export function forecast(plan: Offer) {
  const ai = plan.allowance * plan.perExchange;
  const contribution = plan.revenue - plan.processing - plan.billing - plan.otherVariable - ai;
  const margin = contribution / plan.revenue;
  const scenarios = [1, 3, 5].map(percent => {
    const trialCost = Math.ceil(plan.trial * plan.perExchange * 100 / percent);
    const firstMonth = contribution - trialCost;
    const breakEven = firstMonth > 0 ? Math.ceil(plan.monthlyFixed / firstMonth) : null;
    return {conversion: percent / 100, trialCost, firstMonth, breakEven};
  });
  const viable = margin >= 0.6 && scenarios.some(s => s.conversion === 0.03 && s.firstMonth > 0);
  return {contribution, margin, scenarios, viable, stressedContribution: contribution - ai};
}

type Budget = {
  enabled: boolean; currentPricing: boolean; pilot: boolean; now: string;
  approval: {owner: string; purpose: string; rollback: string; maximum: number; expires: string};
  dailyLimit: number; monthlyLimit: number; today: number; month: number;
  pending: {id: string; at: string; amount: number}[];
  personalLimit: number; personalSpent: number; approvedRevenue: number;
  settled: number; fees: number; taxes: number; refunds: number; reserves: number;
  fixed: number; paidObligations: number;
};
type Proposal = {
  action: 'purchase' | 'trial' | 'subscriber' | 'retry' | 'lookup' | 'speech' | 'deck';
  amount: number; fee?: number; tax?: number; automatic?: 'recharge' | 'upgrade';
};

function money(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function authorize(b: Partial<Budget>, proposal: Proposal): boolean {
  const {approval, now, pending, dailyLimit, monthlyLimit, today, month, paidObligations} = b;
  const {action, amount, fee = 0, tax = 0} = proposal;
  if (!b.enabled || !b.currentPricing || proposal.automatic || !now || !approval ||
      !approval.owner?.trim() || !approval.purpose?.trim() || !approval.rollback?.trim() ||
      !(Date.parse(approval.expires) > Date.parse(now)) || !money(approval.maximum) ||
      !money(amount) || !money(fee) || !money(tax) || !money(paidObligations) ||
      !money(dailyLimit) || !money(monthlyLimit) || !money(today) || !money(month) ||
      !pending || !pending.every(p => money(p.amount))) return false;

  const cost = amount + fee + tax;
  // Pending calls stay reserved even when the day or month rolls over.
  const reserved = pending.reduce((sum, p) => sum + p.amount, action === 'subscriber' ? 0 : paidObligations);
  if (!cost || cost > approval.maximum || cost + reserved > Math.min(dailyLimit - today, monthlyLimit - month)) return false;

  // Spending existing credits does not trigger another cash purchase.
  if (action !== 'purchase') return true;
  const {personalLimit, personalSpent, settled, fees, taxes, refunds, reserves, approvedRevenue, fixed} = b;
  if (typeof b.pilot !== 'boolean' || !money(personalLimit) || !money(personalSpent) ||
      !money(settled) || !money(fees) || !money(taxes) || !money(refunds) ||
      !money(reserves) || !money(approvedRevenue) || !money(fixed)) return false;

  const personal = Math.min(personalLimit, b.pilot ? 10_000_000 : 75_000_000) - personalSpent;
  const net = settled - fees - taxes - refunds - reserves;
  return cost + fixed + paidObligations <= personal + Math.min(approvedRevenue, Math.max(0, net));
}
