import assert from 'node:assert/strict';
import {characters} from '../data/characters';
import {classicId, questIds} from '../lib/packFormat';
import legacy from './fixtures/xinyu.game.v1.json' with {type: 'json'};

export const oldKey = 'xinyu.game.v1';
export const original = JSON.stringify(legacy);
export const {stories, learnedWords, id: selectedId, ...preferences} = legacy;

// Synthetic compatibility metadata only. These cases do not require the
// later quest, world-state or mod-installation features to run.
export type Definition = {
  id: string;
  version: string;
  name: string;
  folder: string;
  schemaVersion: number;
  minimumEngineVersion: string;
  language: string;
  characters: {id: string; name: string}[];
  score: {minimum: number; maximum: number};
  stages: {id: string; threshold: number; requiredQuests: string[]}[];
  quests: string[];
  variables: Record<string, {type: string; default: boolean | number}>;
  enabled?: boolean;
};

export function classic(): Definition {
  return {
    id: classicId, version: '1.0.0', name: 'Xinyu Classic', folder: 'xinyu-classic',
    schemaVersion: 1, minimumEngineVersion: '0.2.0', language: 'zh-CN',
    characters: characters.map(({id, name}) => ({id, name})),
    score: {minimum: 0, maximum: 100},
    stages: [
      {id: 'first', threshold: 0, requiredQuests: []},
      {id: 'second', threshold: 30, requiredQuests: [...questIds]},
      {id: 'third', threshold: 65, requiredQuests: []}
    ],
    quests: [...questIds],
    variables: {}
  };
}

// Deliberately reuse a local ID and display name to catch accidental merges.
export function campus(): Definition {
  return {...classic(), id: 'school.campus', name: 'Campus', folder: 'campus',
    characters: [{id: 'lin', name: 'Lin Xiaoyu'}], stages: [], quests: []};
}

// Reconstruct a new Storage object on restart so an in-memory cache cannot
// masquerade as a successful migration. Keep the physical save layout private.
export function storage(seed: Record<string, string> = {[oldKey]: original}) {
  const values = new Map(Object.entries(seed));
  const disk: Storage = {
    get length() {return values.size;},
    key: index => [...values.keys()][index] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem(key, value) {values.set(key, String(value));},
    removeItem(key) {values.delete(key);},
    clear() {values.clear();}
  };
  return {disk, snapshot: () => Object.fromEntries(values)};
}

// Proposed Alpha.4 adapter. The returned view contains active stories only.
// Archived and blocked data stay on disk. A reset names exactly one pack.
type PackView = {
  version: string;
  id: string;
  stories: Record<string, typeof stories.lin>;
  variables: Record<string, boolean | number>;
};
type View = {
  packs: Record<string, PackView>;
  blocked: Record<string, string>;
  preferences: typeof preferences;
  learnedWords: (typeof learnedWords[number] & {packId: string; characterId: string})[];
};
export async function open(disk: Storage, packs: Definition[], resetPackId?: string): Promise<View> {
  const entry = '../lib/saveGame.ts';
  const api: {openSave(storage: Storage, packs: Definition[], resetPackId?: string): View | Promise<View>} =
    await import(/* @vite-ignore */ entry);
  assert.equal(typeof api.openSave, 'function', 'Expected openSave(storage, packs, resetPackId?)');
  return api.openSave(disk, structuredClone(packs), resetPackId);
}
