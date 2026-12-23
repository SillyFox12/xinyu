import {test} from 'vitest';
import assert from 'node:assert/strict';
import {storage} from './alpha4Harness';
import {events,gameKey,guestAPI,packsKey,saved,type Event} from './onlineAlpha2Harness';

const now = Date.parse('2026-12-23T12:00:00Z');

test('[GST-04] concurrent opens share the guest grant, independent profiles do not',async () => {
  const session = await guestAPI('guestSession');
  const shared = storage({});
  const [a,b] = await Promise.all([session(shared.disk,now),session(shared.disk,now)]);
  assert.ok(a.guestId.trim() && a.sessionId.trim());
  assert.notEqual(a.guestId,a.sessionId);
  assert.equal(a.guestId,b.guestId);
  const other = await session(storage({}).disk,now);
  assert.notEqual(a.guestId,other.guestId);
  assert.notEqual(a.sessionId,other.sessionId);
  assert.equal((await session(storage(shared.snapshot()).disk,now+1)).guestId,a.guestId);
});

test('[GST-04] expiry rotates the session at the boundary while preserving the guest and allowance lookup',async () => {
  const session = await guestAPI('guestSession');
  const local = saved();
  const guest = await session(local.disk,now);
  assert.ok(Number.isSafeInteger(guest.expiresAt) && guest.expiresAt>now);
  const usage = new Map([[guest.guestId,2]]);
  const prior = await session(storage(local.snapshot()).disk,guest.expiresAt-1);
  assert.equal(prior.sessionId,guest.sessionId);
  const renewed = await session(local.disk,guest.expiresAt);
  assert.notEqual(renewed.sessionId,guest.sessionId);
  assert.ok(renewed.expiresAt>guest.expiresAt);
  assert.equal(usage.get(renewed.guestId),2);
  assert.equal(local.disk.getItem(gameKey),saved().disk.getItem(gameKey));
});

test('[GST-04] clearing all browser data yields a new pseudonym even if the same progress is restored',async () => {
  const session = await guestAPI('guestSession');
  const local = saved();
  const progress = local.snapshot();
  const first = await session(local.disk,now);
  local.disk.clear();
  const next = await session(local.disk,now+1);
  assert.notEqual(next.guestId,first.guestId);
  assert.notEqual(next.sessionId,first.sessionId);
  for (const key of [gameKey,packsKey]) local.disk.setItem(key,progress[key]);
  assert.equal((await session(local.disk,now+2)).guestId,next.guestId);
});

test('[GST-04] simulated account handoff is idempotent and cannot relink a guest to a different account',async () => {
  const session = await guestAPI('guestSession');
  const handoff = await guestAPI('handoff');
  const local = saved();
  const before = local.snapshot();
  const {guestId} = await session(local.disk,now);
  assert.equal(handoff(local.disk,'unknown','account-a'),false);
  assert.equal(handoff(local.disk,guestId,'account-a'),true);
  const reopened = storage(local.snapshot());
  assert.equal(handoff(reopened.disk,guestId,'account-a'),true);
  assert.equal(handoff(reopened.disk,guestId,'account-b'),false);
  for (const key of [gameKey,packsKey]) assert.equal(reopened.disk.getItem(key),before[key]);
});

const sessionA = '7ef866eb-3268-49f5-81ee-5c406bb4098d';
const sessionB = '4987ff81-7e4c-475e-a161-df31d9a5a459';
function event(name: Event['name'], index: number, sessionId=sessionA): Event {
  return {name,id:'f6a8adce-cf73-4932-a79b-'+String(index).padStart(12,'0'),
    sessionId,at:now+index*1000+(sessionId===sessionB ? 86400000 : 0)};
}
const journey = [
  event('visit',1),event('start',2),event('exchange',3),event('learning',4),
  event('exchange',5),event('upgrade_intent',6),event('visit',7,sessionB),
  event('return',8,sessionB),event('start',9,sessionB),event('exchange',10,sessionB)
];
const zero = Object.fromEntries(events.map(name=>[name,0]));

test('[GST-05] count synthetic visits, starts, accepted exchanges, learning, returns and upgrade intent once',async () => {
  const measure = await guestAPI('measure');
  const result = measure(true,[...journey,{...journey[2]},{...journey[7]}]);
  assert.deepEqual(result.counts,{visit:2,start:2,exchange:3,learning:1,return:1,upgrade_intent:1});
  assert.deepEqual(result.events.map(e=>e.id).sort(),journey.map(e=>e.id).sort());
});

test('[GST-05] reject unknown names, unsuccessful actions and malformed events without losing valid ones',async () => {
  const measure = await guestAPI('measure');
  const invalid = [null,{},false,'visit',
    ...['draft','send_attempt','failed_exchange','retry','upgrade','__proto__','constructor'].map(
      (name,i)=>({...event('visit',20+i),name})),
    {...event('exchange',30),at:NaN},{...event('learning',31),sessionId:''},{...event('visit',32),id:null}
  ];
  const result = measure(true,[...invalid,journey[2]]);
  assert.deepEqual(result.events,[journey[2]]);
  assert.deepEqual(result.counts,{...zero,exchange:1});
});

test('[GST-05] analytics only retain allowed fields, even with private values nested in otherwise valid events',async () => {
  const measure = await guestAPI('measure');
  const dirty = journey.map(row=>({...row,message:'PRIVATE_CHAT',draft:'PRIVATE_DRAFT',
    notebook:{definition:'PRIVATE_DEFINITION'},context:[{text:'PRIVATE_HISTORY'}],
    email:'PRIVATE_EMAIL',token:'PRIVATE_TOKEN',payment:'PRIVATE_PAYMENT'}));
  const result = measure(true,dirty);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE_/);
  for (const row of result.events) assert.deepEqual(row,journey.find(e=>e.id===row.id));
  // Dropping an entire unexpected record is also safe. Never count a dropped event.
  for (const name of events) assert.equal(result.counts[name],result.events.filter(e=>e.name===name).length);
});

test('[GST-05] no opt-in means no analytics, even after a prior consented session',async () => {
  const measure = await guestAPI('measure');
  assert.deepEqual(measure(false,journey),{events:[],counts:zero});
  assert.equal(measure(true,journey).counts.exchange,3);
  assert.deepEqual(measure(false,journey),{events:[],counts:zero});
});
