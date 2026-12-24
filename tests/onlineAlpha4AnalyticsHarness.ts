import {measure} from '../lib/guest';
import {classicId} from './alpha3Harness';

// Proposed extension of the existing analytics boundary. Only events can be
// transmitted. Local observations stay on-device. The report consumes safe
// events with a fixed cutoff, without live analytics, payments or providers.
type Options = {
  local?: {cohort:3|5;pack:string;observations:unknown[]};
  asOf?:number;
  coverage?:{eligible:number;consenting:number;identifierResets:number};
};
export const analytics = measure as (
  consent:boolean,input:unknown[],options?:Options
) => {events:unknown[];report?:Record<string,unknown>};

export const day = 86_400_000;
export const landing = Date.UTC(2026,11,31,23,55);
export const midnight = Date.UTC(2027,0,1);
export const uuid = (n:number)=>'fb254d11-d155-40ca-97a1-'+String(n).padStart(12,'0');
export const physics = 'example.physics-department';
export function player(n:number,cohort:3|5,pack=classicId) {
  return {participantId:uuid(n),sessionId:uuid(100+n),cohort,pack};
}
export const three = player(1,3), five = player(2,5);

let sequence = 1000;
export function event(who:ReturnType<typeof player>,name:string,at:number,fields:Record<string,unknown>={}) {
  return {...who,name,at,id:uuid(++sequence),...fields};
}
export const visit = (who:typeof three,at=landing)=>event(who,'visit',at);
export const start = (who:typeof three,at=landing+1000)=>event(who,'start',at,{mode:'ai'});
export const exchange = (who:typeof three,at:number,mode='ai')=>
  event(who,'exchange',at,{mode,turnId:uuid(++sequence),displayed:true,retrievable:true});
export function report(events:unknown[],asOf=landing+40*day,coverage?:Options['coverage']) {
  return analytics(true,events,{asOf,coverage}).report;
}
