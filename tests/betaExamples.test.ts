import {test} from 'vitest';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {validatePack} from '../lib/packFormat';
import {edits, offlineTurn, physics, quickstart, starter, starterFiles, withExample} from './betaHarness';

function guide() {
  assert.ok(existsSync(quickstart), 'Missing creator quickstart at ' + quickstart);
  return readFileSync(quickstart, 'utf8');
}

function localLinks(file: string, markdown: string) {
  return [...markdown.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)]
    .map(match => match[1].split('#')[0])
    .filter(path => path && !/^(?:[a-z]+:|\/\/)/i.test(path))
    .map(path => resolve(dirname(file), decodeURIComponent(path)));
}

test('[DOC-01] a contributor can follow one quickstart to both published examples', () => {
  const links = localLinks(quickstart, guide());
  for (const target of [starter, physics]) {
    assert.ok(links.includes(resolve(target)), 'Link the quickstart to ' + target);
  }
  for (const link of links) assert.ok(existsSync(link), 'Broken quickstart link to ' + link);
});

test('[DOC-01] the quickstart gives a path to defaults, limits, error remedies and media credits', () => {
  const text = guide();
  const references = localLinks(quickstart, text).filter(link => link.endsWith('.md'));
  const help = [text, ...references.map(file => readFileSync(file, 'utf8'))].join('\n');
  for (const topic of [/defaults?/i, /limits?|maximum|size cap/i, /troubleshoot|diagnostic|fixing|errors?/i,
    /credits?|attribution|licenses?|licences?/i]) assert.match(help, topic);
});

test('[DOC-01] the two starter documents pass the public validator with no optional files', () => {
  const {manifest, character, path} = starterFiles();
  const {pack, diagnostics} = validatePack({
    'manifest.json': readFileSync(manifest, 'utf8'), [path]: readFileSync(character, 'utf8')
  });
  assert.deepEqual(diagnostics, []);
  assert.ok(pack);
  assert.equal(pack.characters.length, 1);
  assert.equal(pack.manifest.language, 'zh-CN');
  assert.deepEqual(pack.characters[0].requiredQuests, []);
});

test('[DOC-01] the published Physics Department uses the public format for its worked example', () =>
  withExample(physics, async registry => {
    const [entry] = registry.catalog.packs;
    assert.match(entry.manifest.name, /physics department/i);
    const professor = entry.characters.find(c => /chen/i.test(c.name));
    assert.ok(professor, 'Expected Professor Chen');
    assert.equal(professor.stages.length, 2);
    assert.equal(professor.quests.length, 3);
    assert.match(professor.score.name, /reputation/i);
    assert.deepEqual([professor.score.minimum, professor.score.maximum], [0, 200]);
    const student = professor.unlocks.find(u => u.target.kind === 'character');
    assert.ok(student && student.target.id !== professor.id, 'Missing unlockable second character');
    assert.ok(registry.resolve(entry.manifest.id, student.target.id));
    const shared = professor.facts.filter(f => f.scope === 'scenario').map(f => f.id);
    const offer = professor.unlocks.find(u => u.when?.minimumScore === 50 &&
      u.when.requiredQuests?.length && u.when.facts?.some(f => f.value && shared.includes(f.id)));
    assert.ok(offer, 'Expected a research offer gated by score, quest and a shared fact');
    assert.equal(offlineTurn(professor, '老师好！').game.stories[professor.id].turns.length, 1);
  }));

// This checks the reproducible steps. The 15-minute uncoached trial still
// requires a first-time creator and a separate record of elapsed time and blockers.
test('[UX-01] the beginner guide covers the three edits, installation, restart and first exchange', () => {
  const text = guide();
  for (const step of [/character\.json/i, /\bname\b/i, /personality/i, /greeting/i, /\bmods\b/i,
    /restart|relaunch|start again/i, /chat|message|exchange|conversation/i]) assert.match(text, step);
});

test('[UX-01] editing only name, personality and greeting produces an installable, playable character', async () => {
  const {character} = starterFiles();
  const original = readFileSync(character, 'utf8');
  await withExample(starter, async registry => {
    const [partner] = registry.roster(registry.packIds[0]);
    assert.equal(partner.id, JSON.parse(original).id);
    assert.equal(partner.name, edits.name);
    assert.equal(partner.personality, edits.personality);
    assert.deepEqual(partner.greeting, edits.greeting);
    const result = offlineTurn(partner, '我想喝茶。');
    const {turns} = result.game.stories[partner.id];
    assert.equal(turns.length, 1);
    assert.equal(turns[0].text, '我想喝茶。');
    assert.match(turns[0].reply.character_reply_hanzi, /\p{Script=Han}/u);
    assert.notEqual(turns[0].reply.character_reply_hanzi, edits.greeting.text);
  }, true);
  assert.equal(readFileSync(character, 'utf8'), original);
});
