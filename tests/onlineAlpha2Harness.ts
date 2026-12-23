import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {definition} from '../lib/saveGame';
import {loadRegistry} from '../lib/packRegistry';
import {storage} from './alpha4Harness';
import {classicId} from './alpha3Harness';
import snapshot from './fixtures/guest-v0.2.0.json' with {type:'json'};

// Frozen output of the v0.2.0 save engine. Lin corrected a sentence and
// mastered coffee, Su chatted, Chen opened the lab, Wu acquired tea.
export const physicsId = 'example.physics-department';
export const gameKey = 'xinyu.game.v2';
export const packsKey = 'xinyu.packs.v1';
export const selected = {selected:physicsId,disabled:[] as string[]};
export const fixture = () => structuredClone(snapshot);
export const saved = () => storage({[gameKey]:JSON.stringify(snapshot),[packsKey]:JSON.stringify(selected)});
export async function installed() {
  const registry = await loadRegistry({officialRoot:'content',communityRoot:'examples',hosted:true});
  return [classicId,physicsId].map(id => definition(registry.roster(id)));
}

// Proposed adapter for Alpha.2. Keep wire-format and method choices here.
// Preview is read-only. Import rejects invalid or unconfirmed changes by
// throwing. All sessions, handoffs and measurements below are simulations.
type Definitions = Awaited<ReturnType<typeof installed>>;
export function portable() {
  return {version:1,save:fixture(),selection:structuredClone(selected)};
}
export type Guest = {guestId:string; sessionId:string; expiresAt:number};
export const events = ['visit','start','exchange','learning','return','upgrade_intent'] as const;
export type EventName = typeof events[number];
export type Event = {name:EventName; id:string; sessionId:string; at:number};
type GuestAPI = {
  exportProgress(disk:Storage): string;
  previewImport(disk:Storage, file:string, packs:Definitions): {conflicts:string[]; unavailable:string[]};
  importProgress(disk:Storage, file:string, packs:Definitions, confirmed:boolean): void;
  restoreProgress(disk:Storage): void;
  guestSession(disk:Storage, now:number): Guest | Promise<Guest>;
  // Represents a verified account callback. No real authentication or billing.
  handoff(disk:Storage, guestId:string, accountId:string): boolean;
  // Only the returned events may leave the analytics boundary.
  measure(consent:boolean, input:unknown[]): {events:Event[]; counts:Record<EventName,number>};
};
export async function guestAPI<K extends keyof GuestAPI>(name:K): Promise<GuestAPI[K]> {
  const entry = '../lib/guest.ts';
  assert.ok(existsSync('lib/guest.ts'),'Missing Alpha.2 implementation: guest.'+name);
  const api: GuestAPI = await import(/* @vite-ignore */ entry);
  assert.equal(typeof api[name],'function','Missing guest.'+name);
  return api[name];
}
