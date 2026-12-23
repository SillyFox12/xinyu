import {characters as classic, type Character} from '../data/characters';
import {emptyProgress, reconcile, available, stageFor, type Progress, type Turn, type Word} from './gameEngine';
import {classicId, engineVersion} from './packFormat';

const key = 'xinyu.game.v2';
export {key as gameKey};
const legacyKey = 'xinyu.game.v1';
const defaults = {bgmVolume: 0.35, bgmMuted: false, pinyin: true, highlightChunks: true};
export type Story = Progress & {facts: Record<string, boolean>; turns: Turn[]; seen: number[]};
type Selection = {id: string; stories: Record<string, Story>};
type State = Selection & {variables: Record<string, boolean | number>; unlocks: string[]};
export type Game = State & typeof defaults & {learnedWords: Word[]};
type Definition = {
  id: string; version: string; enabled?: boolean; schemaVersion: number; minimumEngineVersion: string;
  characters: {id: string; name: string}[];
  roster?: Character[];
  score: {minimum: number; maximum: number; initial?: number};
  stages: {id: string; threshold: number; requiredQuests: string[]}[];
  quests: string[];
  variables: Record<string, {type: string; default: boolean | number}>;
};
type Pack = State & {version: string};
type SavedPack = Pack & Pick<Definition, 'score' | 'stages'> & {types: Record<string, string>};
export type Save = {preferences: typeof defaults; learnedWords: Word[]; packs: Record<string, SavedPack>};

export function definition(characters: Character[]): Definition {
  const c = characters[0];
  return {
    id: c.packId, version: c.packVersion, schemaVersion: 1, minimumEngineVersion: engineVersion,
    characters, roster: characters, score: c.score, quests: c.requiredQuests,
    variables: Object.fromEntries(c.facts.filter(f => f.scope === 'scenario').map(f =>
      [f.id, {type: 'boolean', default: f.default} ])),
    stages: c.stages.map(({id,threshold,requiredQuests}) => ({id,threshold,requiredQuests}))
  };
}

function initial(p: Pick<Definition,'score'|'stages'>): Story {
  const affection = p.score.initial ?? p.score.minimum;
  const stage = stageFor(affection, [], p);
  return {...emptyProgress(), affection, stage, turns: [], seen: [], facts: {}};
}
function initialize(state: State, roster?: Character[]) {
  if (!roster) return state;
  const local = roster[0].facts.filter(f => f.scope === 'character');
  for (const c of roster) {
    const story = state.stories[c.id];
    story.facts = {...Object.fromEntries(local.map(f => [f.id, f.default])), ...story.facts};
    const rewards = reconcile(c, story, state.variables, state.unlocks);
    state.unlocks = rewards.unlocks;
    story.gallery = rewards.gallery;
  }
  const playable = roster.filter(c => available(c, state.unlocks, 'character', c.id));
  if (!playable.some(c => c.id === state.id)) state.id = playable[0]?.id ?? roster[0].id;
  return state;
}

export function fresh(characters: Character[]): Game {
  const pack = definition(characters);
  const variables = Object.fromEntries(Object.entries(pack.variables).map(([id, v]) => [id, v.default]));
  return {...defaults, learnedWords: [], ...initialize({id: characters[0].id, variables, unlocks: [],
    stories: Object.fromEntries(characters.map(c => [c.id, initial(c)]))}, characters)};
}

export function checkStories(pack: Selection) {
  if (!Object.hasOwn(pack.stories, pack.id)) throw Error('Missing selected story');
  for (const s of Object.values(pack.stories)) {
    if (!Array.isArray(s.turns) || !Array.isArray(s.seen) || !Array.isArray(s.gallery) ||
        !Array.isArray(s.quests) || !Number.isFinite(s.affection) || !Number.isInteger(s.stage) || s.stage < 1 ||
        s.turns.some(t => typeof t.text !== 'string' || !Array.isArray(t.reply.newly_learned_words))) {
      throw Error('Invalid saved story');
    }
  }
}

export function preferences(game: Game) {
  const {bgmVolume, bgmMuted, pinyin, highlightChunks} = {...defaults, ...game};
  return {bgmVolume, bgmMuted, pinyin, highlightChunks};
}

export function mismatch(p: Definition, old?: SavedPack) {
  if (p.schemaVersion !== 1) return 'Unsupported save schema.';
  const required = p.minimumEngineVersion?.split('.').map(Number);
  const current = engineVersion.split('.').map(Number);
  if (!required || required.length !== 3 || required.some(n => !Number.isInteger(n))) return 'Missing engine version.';
  const i = current.findIndex((n, i) => n !== required[i]);
  if (i >= 0 && required[i] > current[i]) return 'Upgrade the game engine to ' + p.minimumEngineVersion;
  if (!Number.isFinite(p.score?.minimum) || !Number.isFinite(p.score?.maximum) ||
      !p.stages || !p.variables || !p.quests || !p.characters?.length) return 'Missing compatibility information.';
  for (const stage of p.stages) {
    const missing = stage.requiredQuests.find(q => !p.quests.includes(q));
    if (missing) return 'Missing required quest ' + missing;
  }
  if (!old) return;
  if (old.score?.minimum !== p.score.minimum || old.score?.maximum !== p.score.maximum) return 'Incompatible score range.';
  if (old.stages?.length !== p.stages.length) return 'Incompatible stage count.';
  for (const [i, stage] of p.stages.entries()) {
    const before = old.stages[i];
    if (stage.id !== before.id || stage.threshold !== before.threshold) return 'Incompatible stage progression.';
    if (stage.requiredQuests.length !== before.requiredQuests.length ||
        stage.requiredQuests.some(q => !before.requiredQuests.includes(q))) return 'Incompatible quest gates.';
  }
  for (const [id, variable] of Object.entries(p.variables)) {
    if (Object.hasOwn(old.types, id) && variable.type !== old.types[id]) return 'Incompatible variable type for ' + id;
  }
}

export function writeVerified(storage: Storage, name: string, value: string) {
  storage.setItem(name, value);
  if (storage.getItem(name) !== value) throw Error('Storage discarded the write');
}

// Keep the full history on disk. Project only the installed characters, quests and variables into play.
export function openSave(storage: Storage, definitions: Definition[], resetPackId?: string) {
  const raw = storage.getItem(key);
  const save: Save = raw === null ? {preferences: defaults, learnedWords: [], packs: {}} : JSON.parse(raw);
  if (!save.preferences || !Array.isArray(save.learnedWords) || !save.packs) throw Error('Invalid save');
  const packs: Record<string, Pack> = {};
  const blocked: Record<string, string> = {};
  const installed = definitions.filter(p => p.enabled !== false);

  function migrate(p: Definition, data: string) {
    const game: Game = JSON.parse(data);
    checkStories(game);
    if (raw === null && !Object.keys(save.packs).length) save.preferences = preferences(game);
    for (const w of game.learnedWords) {
      const source = p.id === classicId ? classic : p.characters;
      const characterId = source.find(c => c.name === w.character_name)?.id;
      if (!save.learnedWords.some(entry => entry.id === w.id))
        save.learnedWords.push({...w, packId: p.id, characterId});
    }
    save.packs[p.id] = {id: game.id, stories: game.stories, version: p.version,
      score: p.score, stages: p.stages, variables: {}, types: {}, unlocks: []};
  }

  // Never modify the original keys. One atomic write commits the entire migration.
  if (raw === null) {
    const legacy = storage.getItem(legacyKey);
    if (legacy !== null) migrate(installed.find(p => p.id === classicId) ?? definition(classic), legacy);
  }
  for (const p of installed) {
    if (p.id !== classicId && !Object.hasOwn(save.packs, p.id)) {
      const legacy = storage.getItem(legacyKey + ':' + p.id);
      if (legacy !== null) migrate(p, legacy);
    }
    const old = Object.hasOwn(save.packs, p.id) && resetPackId !== p.id ? save.packs[p.id] : undefined;
    const problem = mismatch(p, old);
    if (problem) {
      blocked[p.id] = problem;
      continue;
    }
    if (old) checkStories(old);
    const stories = {...old?.stories};
    const variables = {...old?.variables};
    const types = {...old?.types};
    const active = Object.fromEntries(p.characters.map(({id}) => {
      if (!Object.hasOwn(stories, id)) stories[id] = initial(p);
      const story = stories[id];
      return [id, {...story, quests: story.quests.filter(q => p.quests.includes(q))}];
    }));
    const values = Object.fromEntries(Object.entries(p.variables).map(([id, variable]) => {
      types[id] = variable.type;
      if (!Object.hasOwn(variables, id)) variables[id] = variable.default;
      return [id, variables[id]];
    }));
    const id = old?.id ?? p.characters[0].id;
    const state = initialize({id: Object.hasOwn(active, id) ? id : p.characters[0].id,
      stories: active, variables: values, unlocks: old?.unlocks ?? []}, p.roster);
    for (const [key, story] of Object.entries(state.stories)) {
      stories[key] = {...story, quests: stories[key].quests};
    }
    save.packs[p.id] = {id, version: p.version, stories, variables, types, score: p.score, stages: p.stages, unlocks: state.unlocks};
    packs[p.id] = {...state, version: p.version};
  }
  const serialized = JSON.stringify(save);
  if (serialized !== raw) writeVerified(storage, key, serialized);
  return {packs, blocked, preferences: save.preferences, learnedWords: save.learnedWords};
}

export function saveSession(storage: Storage, p: Definition, game: Game) {
  const raw = storage.getItem(key);
  if (!raw) throw Error('Missing save');
  const save: Save = JSON.parse(raw);
  const pack = save.packs[p.id];
  if (!pack || mismatch(p, pack)) throw Error('Incompatible save');
  pack.id = game.id;
  pack.variables = {...pack.variables, ...game.variables};
  pack.unlocks = game.unlocks;
  for (const [id, story] of Object.entries(game.stories)) {
    const quests = [...new Set([...pack.stories[id].quests, ...story.quests])];
    pack.stories[id] = {...story, quests};
  }
  save.preferences = preferences(game);
  save.learnedWords = game.learnedWords;
  const serialized = JSON.stringify(save);
  if (serialized !== raw) writeVerified(storage, key, serialized);
}
