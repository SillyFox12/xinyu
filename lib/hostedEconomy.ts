import type {Economy,Identity,Pool,Policy} from './hostedRuntime';

type Attempt={chargeId?:string;cost?:number};
export type Receipt={attempts:Attempt[];reply?:unknown};
type Hold={
  owner:string;pool:Pool;route:string;amount:number;message:boolean;
  fingerprint:string;attempts?:Attempt[];reply?:unknown;
};
type Ledger={
  holds:Map<string,Hold>;messages:Map<string,number>;spent:Record<Pool,number>;
  charges:Set<string>;halted:Set<string>;
};
type Records=Map<string,unknown>;
const amount=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0;

function ledger(records:Records):Ledger{
  if(!records.has('ledger')) records.set('ledger',{
    holds:new Map(),messages:new Map(),spent:{trial:0,subscriber:0},charges:new Set(),halted:new Set()
  });
  return records.get('ledger') as Ledger;
}

export function stopped(records:Records,route:string){
  const {halted}=ledger(records);
  return halted.has(route)||halted.has('*');
}

function allowance(records:Records,e:Economy,who:Identity){
  if(!who.guestId) return e.accounts[who.account];
  if(who.account!=='guest:'+who.guestId) return;
  const key='cohort:'+who.guestId;
  if(!records.has(key)&&e.trialDraw) records.set(key,e.trialDraw()<0.5?3:5);
  const cohort=records.get(key);
  const messages=cohort??e.guestExchanges;
  if(amount(messages)) return {pool:'trial' as const,messages,cohort};
}

export function balance(records:Records,e:Economy,who:Identity){
  const grant=allowance(records,e,who);
  const used=ledger(records).messages.get(who.account)??0;
  return {cohort:grant&&'cohort' in grant?grant.cohort:undefined,remaining:Math.max(0,(grant?.messages??0)-used)};
}

export function remaining(records:Records,e:Economy,who:Identity){
  return balance(records,e,who).remaining;
}

export function recover(records:Records,id:string,fingerprint:string){
  const hold=ledger(records).holds.get(id);
  if(!hold?.reply||hold.fingerprint!==fingerprint) return new Response(null,{status:409});
  const result=Response.json(hold.reply);
  delete hold.reply;
  return result;
}

export function holdFunds(records:Records,e:Economy,id:string,who:Identity,p:Policy,message:boolean,fingerprint:string){
  const {holds,messages,spent}=ledger(records);
  if(!e.enabled||stopped(records,p.route)) return 503;
  const owner=who.account;
  const account=allowance(records,e,who);
  if(!account||!amount(account.messages)) return 403;
  const {pool}=account;
  const used=messages.get(owner)??0;
  if(message&&used>=account.messages) return 429;
  if((pool!=='trial'&&pool!=='subscriber')||!amount(e.limits[pool])||!amount(e.limits.global)) return 503;
  if(spent[pool]+p.exchangeCost>e.limits[pool]||
     spent.trial+spent.subscriber+p.exchangeCost>e.limits.global) return 429;
  spent[pool]+=p.exchangeCost;
  if(message) messages.set(owner,used+1);
  holds.set(id,{owner,pool,message,fingerprint,amount:p.exchangeCost,route:p.route});
  return 0;
}

// Replacing the current hold with its invoiced total makes repeated settlement a no-op.
function settle(book:Ledger,hold:Hold){
  if(!hold.attempts) return;
  let total=0;
  for(const attempt of hold.attempts){
    if(!attempt.chargeId||!amount(attempt.cost)) return;
    total+=attempt.cost;
  }
  if(total>hold.amount) book.halted.add(hold.route);
  book.spent[hold.pool]+=total-hold.amount;
  hold.amount=total;
}

export function finish(records:Records,id:string,receipt:Receipt){
  const book=ledger(records);
  const hold=book.holds.get(id)!;
  hold.attempts=receipt.attempts;
  for(const {chargeId} of receipt.attempts){
    if(!chargeId) continue;
    if(book.charges.has(chargeId)) book.halted.add(hold.route);
    book.charges.add(chargeId);
  }
  settle(book,hold);
  if(hold.message&&!receipt.reply) book.messages.set(hold.owner,book.messages.get(hold.owner)!-1);
  hold.reply=receipt.reply;
}

export function reconcile(records:Records,opening:number,statement:Awaited<ReturnType<Economy['statement']>>){
  const book=ledger(records);
  const discrepancies:string[]=[];
  function flag(route:string,problem:string){
    book.halted.add(route);
    discrepancies.push(problem);
  }
  const invoices=new Map<string,typeof statement.charges[number]>();
  let total=0;
  for(const invoice of statement.charges){
    const {chargeId,route,cost}=invoice;
    if(!amount(cost)||invoices.has(chargeId)||!book.charges.has(chargeId)) flag(route,'Unexpected charge');
    invoices.set(chargeId,invoice);
    total+=cost;
  }
  if(!amount(opening)||!amount(statement.balance)||opening-total!==statement.balance) flag('*','Balance mismatch');
  for(const hold of book.holds.values()){
    for(const {chargeId,cost} of hold.attempts??[]){
      const invoice=chargeId&&invoices.get(chargeId);
      if(!invoice||invoice.route!==hold.route||(cost!==undefined&&cost!==invoice.cost))
        flag(hold.route,'Unmatched invoice');
    }
  }
  if(!discrepancies.length){
    for(const hold of book.holds.values()){
      for(const attempt of hold.attempts??[]) attempt.cost??=invoices.get(attempt.chargeId!)!.cost;
      settle(book,hold);
    }
  }
  return {discrepancies};
}
