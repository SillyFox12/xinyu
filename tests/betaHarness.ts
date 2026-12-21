import assert from 'node:assert/strict';
import {cpSync, existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join, relative} from 'node:path';
import {applyAction} from '../lib/gameEngine';
import {loadRegistry} from '../lib/packRegistry';
import {practice} from '../lib/practice';
import {fresh, type Game} from '../lib/saveGame';
import type {Character} from '../data/characters';
import {withFolders} from './alpha2Harness';
import {lab} from './alpha6Harness';
import {scenario} from './alpha7Harness';

// Proposed publication paths. All edits and installations use disposable copies.
export const quickstart = 'docs/modding.md';
export const starter = 'examples/starter';
export const physics = 'examples/physics-department';
export type Registry = Awaited<ReturnType<typeof loadRegistry>>;

export const edits = {
  name: 'Teacher Fang',
  personality: 'A patient shopkeeper who loves explaining the origins of tea.',
  greeting: {text: '欢迎光临小茶馆！', pronunciation: 'Huānyíng guānglín xiǎo cháguǎn!', translation: 'Welcome to the little teahouse!'}
};

export function starterFiles() {
  assert.ok(existsSync(starter), 'Missing two-file starter at ' + starter);
  const files = readdirSync(starter, {recursive: true, withFileTypes: true})
    .filter(entry => !entry.isDirectory())
    .map(entry => relative(starter, join(entry.parentPath, entry.name)).replaceAll('\\', '/'));
  assert.equal(files.length, 2, 'The starter must contain only a manifest and a character');
  assert.ok(files.includes('manifest.json'), 'Missing starter manifest');
  const path = files.find(file => file !== 'manifest.json')!;
  assert.match(path, /^characters\/[^/]+\/character\.json$/);
  return {manifest: join(starter, 'manifest.json'), character: join(starter, path), path};
}

export function withExample(source: string, check: (registry: Registry) => Promise<void>, edit = false) {
  return withFolders(async roots => {
    assert.ok(existsSync(join(source, 'manifest.json')), 'Missing published pack at ' + source);
    const copy = join(roots.community, 'My first pack');
    cpSync(source, copy, {recursive: true});
    if (edit) {
      const path = join(copy, starterFiles().path);
      const character = JSON.parse(readFileSync(path, 'utf8'));
      writeFileSync(path, JSON.stringify({...character, ...edits}));
    }
    const registry = await loadRegistry({officialRoot: roots.official, communityRoot: roots.community});
    assert.deepEqual(registry.diagnostics, [], source + ' should ship without errors or warnings');
    assert.equal(registry.packIds.length, 1, source + ' must be installable by itself');
    await check(registry);
  });
}

// Two six-point practice turns reach 50. Selecting the second stage and
// earning the research offer can be exercised independently.
export function previewPack() {
  const config = scenario(38);
  config.stages.push({...lab().stages[1], threshold: 65, requiredQuests: []});
  return config;
}

// Use the actual offline path as the reference for the preview.
export function offlineTurn(c: Character, text: string, game: Game = fresh([c])) {
  const story = game.stories[c.id];
  const reply = practice(text, c, story);
  return applyAction(game, c, {type: 'turn', id: 'test-' + story.turns.length,
    at: '2026-12-21T12:00:00Z', text, reply});
}
