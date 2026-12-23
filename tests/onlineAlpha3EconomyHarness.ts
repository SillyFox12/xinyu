import {expect,vi} from 'vitest';
import {principal,setup,success,type Feature,type Outcome} from './onlineAlpha3Harness';

export const trial = principal;
export const subscriber = {account:'a2',session:'s2',network:'net2'};
export const otherTrial = {account:'a3',session:'s3',network:'net3'};
export const otherSubscriber = {account:'a4',session:'s4',network:'net4'};

// Proposed hostedRuntime.economy inputs. These are starting entitlements and
// operator limits only. The real POST and store own every hold, debit and replay.
export type Metered = Outcome & {chargeId?:string;cost?:number};
export function paid(chargeId:string,cost:number,feature:Feature='chat'):Metered {
  return {...success(feature),chargeId,cost};
}
type Statement = {balance:number;charges:{chargeId:string;route:string;cost:number}[]};

export async function funded() {
  const app = await setup('test');
  const max = app.policies.chat.exchangeCost; // both attempts, in microdollars
  const economy = {
    enabled:true,
    limits:{trial:10*max,subscriber:10*max,global:20*max},
    accounts:{
      [trial.account]:{pool:'trial',messages:5},
      [otherTrial.account]:{pool:'trial',messages:5},
      [subscriber.account]:{pool:'subscriber',messages:5},
      [otherSubscriber.account]:{pool:'subscriber',messages:5}
    },
    openingBalance:100_000,
    statement:vi.fn<()=>Promise<Statement>>()
  };
  const {getRuntime} = await import('../lib/hostedRuntime');
  Object.assign(getRuntime()!,{economy});
  let id = 0;
  app.dispatch.mockImplementation(async job=>paid('synthetic-'+(++id),250,job.feature));
  return {...app,economy,max};
}

// Invoke the server job as a scheduler or provider recovery notification would.
// Keep this adapter local until the reconciliation entry point is implemented.
type Jobs = {
  reconcileHosted(reason:'daily'|'outage'):Promise<{discrepancies:unknown[]}>;
};
export async function reconcile(reason:'daily'|'outage') {
  const server:Partial<Jobs> = await import('../lib/hostedRequest') as Partial<Jobs>;
  expect(server.reconcileHosted,'Missing hosted reconciliation job for '+reason).toBeTypeOf('function');
  return server.reconcileHosted!(reason);
}
