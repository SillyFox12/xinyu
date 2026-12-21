import assert from 'node:assert/strict';
import * as engine from '../lib/gameEngine';
import {validatePack} from '../lib/packFormat';
import {definition, fresh, openSave, saveSession, type Game} from '../lib/saveGame';
import {storage} from './alpha4Harness';
import {documents, lab, labId, proposal} from './alpha6Harness';
import {parseReply, type ChatTurnResponse} from '../lib/chat';
import type {Character} from '../data/characters';

// Proposed schema-1 additions. Quest IDs, scores and gallery keys keep their
// existing meanings. A fact's declaration determines its scope on every read.
type Fact = {id: string; value: boolean};
type Requirements = {minimumScore?: number; requiredQuests?: string[]; facts?: Fact[]};
type Reaction = {
  id: string; on: 'questCompleted' | 'drillCompleted'; questId?: string;
  when?: Requirements; set?: Fact[]; message?: string;
};
type Unlock = {
  id: string; when: Requirements; message: string;
  target: {kind: 'character' | 'quest' | 'illustration'; id: string};
};
export type Scenario = ReturnType<typeof lab> & {
  facts: {id: string; scope: 'scenario' | 'character'; default: boolean}[];
  reactions: Reaction[];
  unlocks: Unlock[];
};

export const congrats = 'Experiment complete!';
export const invitation = 'Research offer available!';
export const access = {id: 'lab-access', value: true};
export const notes = {id: 'private-notes', value: true};

export function scenario(initial = 35): Scenario {
  const base = lab();
  return {
    ...base, score: {...base.score, initial, milestones: []}, stages: [base.stages[0]],
    quests: [
      {id: 'entry', name: 'Enter the lab', keywords: '进门'},
      {id: 'experiment', name: 'Run the experiment', keywords: '实验'},
      {id: 'inspect', name: 'Check the records', keywords: '记录'},
      {id: 'research', name: 'Accept the research offer', keywords: '接受'}
    ].map(q => ({...q, minimumScore: 0, requiredQuests: []})),
    facts: [
      {id: access.id, scope: 'scenario', default: false},
      {id: notes.id, scope: 'character', default: false}
    ],
    reactions: [
      {id: 'enter', on: 'questCompleted', questId: 'entry', set: [access, notes]},
      {id: 'congratulate', on: 'questCompleted', questId: 'experiment', message: congrats}
    ],
    unlocks: [{
      id: 'offer', target: {kind: 'quest', id: 'research'}, message: invitation,
      when: {minimumScore: 50, requiredQuests: ['experiment'], facts: [access]}
    }]
  };
}

export function files(config: Scenario) {
  const files = documents(config);
  if (config.unlocks.some(u => u.target.kind === 'illustration')) {
    const path = 'characters/chen/character.json';
    const gallery = Object.fromEntries([25, 50, 75, 100].map(n => [n, 'sprites/' + n + '.png']));
    files[path] = JSON.stringify({...JSON.parse(files[path]), gallery});
  }
  return files;
}

export function characters(config: Scenario) {
  const {pack, diagnostics} = validatePack(files(config));
  assert.ok(pack, JSON.stringify(diagnostics.filter(d => d.severity === 'error')));
  return pack.characters;
}

// Single adapter for the proposed action boundary. All progression, reaction
// evaluation, save reconciliation and retry tracking belong to production.
type State = Game & {
  variables: Record<string, boolean>;
  stories: Record<string, Game['stories'][string] & {facts: Record<string, boolean>}>;
  unlocks: string[];
};
type Action =
  | {id: string; type: 'turn'; text: string; reply: ChatTurnResponse; at: string}
  | {id: string; type: 'drill'; index: number; attempt: string};
type Result = {game: State; messages: string[]};
type ApplyAction = (game: Game, character: Character, action: Action) => Result;

export function turn(id: string, delta = 0, completed: string[] = [], text = '我准备好了。'): Extract<Action, {type: 'turn'}> {
  const reply = parseReply(JSON.stringify(proposal(text, [], delta)), [], text);
  reply.completed_micro_quests = completed;
  return {id, type: 'turn', text, at: '2026-12-20T12:00:00Z', reply};
}

export function session(config = scenario()) {
  const roster = characters(config);
  const pack = definition(roster);
  function apply(game: Game, action: Action): Result {
    const run = Reflect.get(engine, 'applyAction') as ApplyAction;
    assert.equal(typeof run, 'function', 'Expected gameEngine.applyAction(game, character, action)');
    const character = roster.find(c => c.id === game.id);
    assert.ok(character);
    return run(game, character, action);
  }
  function resume(seed: Record<string, string>) {
    const {disk, snapshot} = storage(seed);
    const view = openSave(disk, [pack]);
    assert.deepEqual(view.blocked, {});
    const game = {...view.preferences, ...view.packs[labId], learnedWords: view.learnedWords} as unknown as State;
    return {game, snapshot};
  }
  function save(game: Game) {
    const {disk, snapshot} = storage({});
    openSave(disk, [pack]);
    saveSession(disk, pack, game);
    return snapshot();
  }
  return {start: () => fresh(roster), apply, resume, save};
}
