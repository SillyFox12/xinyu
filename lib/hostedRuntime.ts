export type Feature='chat'|'speech'|'definition'|'deck';
export type Identity={session:string;account:string;network:string;guestId?:string};
export type Pool='trial'|'subscriber';
export type Economy={
  guestExchanges?:number;
  trialDraw?:()=>number;
  enabled:boolean;
  limits:Record<Pool|'global',number>;
  accounts:Record<string,{pool:Pool;messages:number}>;
  openingBalance:number;
  statement():Promise<{balance:number;charges:{chargeId:string;route:string;cost:number}[]}>;
};
type Price={model:string;route:string;revision:string;inputRate:number;outputRate:number};
export type Policy=Price & {
  input:number;output:number;history:number;timeoutMs:number;retries:number;
  attemptCost:number;exchangeCost:number;exchangeMs:number;quota:number;
};
export type HostedRuntime={
  economy?:Economy;
  policies:Record<Feature,Policy>;
  limits:Record<'session'|'account'|'network'|'windowMs'|'concurrent',number>;
  store:{atomic<T>(update:(records:Map<string,unknown>)=>T):T};
  now():number;
  identify(request:Request):Identity|undefined;
  consent(who:Identity):boolean|undefined;
  start?(who:Identity):void;
  provider?:string;
  quote(feature:Feature):Partial<Price>&{available:boolean};
  estimate(feature:Feature,payload:unknown):number;
  dispatch(job:{feature:Feature;payload:unknown;model:string;route:string;key:string;
    maxOutput:number;signal:AbortSignal;allowFallbacks:false}):
    Promise<{status:'ok'|'retry'|'error';data?:unknown;outputUnits?:number;chargeId?:string;cost?:number}>;
};

// Hosted work stays disabled until a trusted identity, quota store and provider are configured.
export function getRuntime():HostedRuntime|undefined {
  return undefined;
}
