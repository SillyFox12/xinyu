import {test} from 'vitest';
import assert from 'node:assert/strict';
import {classicId} from '../lib/packFormat';
import {
  campus, classic, learnedWords, open, preferences, selectedId, storage, stories, type Definition
} from './alpha4Harness';

test('[SAV-01] migrate all recorded values once and reopen from serialized storage without replaying rewards', async () => {
  const first = storage();
  const before = first.snapshot();
  const migrated = await open(first.disk, [classic()]);
  const story = migrated.packs[classicId];
  assert.equal(story.id, selectedId);
  assert.deepEqual(story.stories, stories);
  assert.deepEqual(migrated.preferences, preferences);
  assert.deepEqual(migrated.learnedWords, learnedWords.map(entry => ({
    ...entry, packId: classicId, characterId: 'lin'
  })));
  assert.notDeepEqual(first.snapshot(), before, 'A legacy read alone is not a persisted migration');
  const restart = storage(first.snapshot());
  assert.deepEqual(await open(restart.disk, [classic()]), migrated);
  assert.deepEqual(await open(restart.disk, [classic()]), migrated);
});

test('[SAV-02] identical names and local IDs in two packs never share a story, even after reordering', async () => {
  const a = classic(), b = campus();
  b.version = '2.3.4';
  const first = storage();
  await open(first.disk, [a, b]);
  const restarted = await open(storage(first.snapshot()).disk, [b, a]);
  assert.equal(restarted.packs[a.id].version, a.version);
  assert.equal(restarted.packs[b.id].version, b.version);
  assert.deepEqual(restarted.packs[a.id].stories.lin, stories.lin);
  assert.deepEqual(restarted.packs[b.id].stories.lin.turns, []);
  assert.equal(restarted.packs[b.id].stories.lin.affection, 0);
});

test('[SAV-02] changing a character ID starts fresh even with an identical name and preserves the old identity', async () => {
  const first = storage();
  const next = classic();
  await open(first.disk, [classic()]);
  next.characters.find(c => c.id === 'lin')!.id = 'new-lin';
  const second = storage(first.snapshot());
  const changed = await open(second.disk, [next]);
  assert.equal(changed.packs[classicId].stories.lin, undefined);
  assert.deepEqual(changed.packs[classicId].stories['new-lin'].turns, []);
  assert.deepEqual(changed.packs[classicId].stories.su, stories.su);
  const restored = await open(storage(second.snapshot()).disk, [classic()]);
  assert.deepEqual(restored.packs[classicId].stories.lin, stories.lin);
});

test('[SAV-02] changing only the pack ID never transfers stories by character name, folder or local ID', async () => {
  const first = storage();
  await open(first.disk, [classic()]);
  const renamed = {...classic(), id: 'school.copy'};
  const second = storage(first.snapshot());
  const result = await open(second.disk, [renamed]);
  assert.equal(result.packs[classicId], undefined);
  assert.deepEqual(result.packs[renamed.id].stories.lin.turns, []);
  assert.equal(result.packs[renamed.id].stories.lin.affection, 0);
  const restored = await open(storage(second.snapshot()).disk, [classic()]);
  assert.deepEqual(restored.packs[classicId].stories, stories);
});

test('[SAV-03] compatible renames and a major version bump preserve earned progress and existing false values', async () => {
  const first = storage();
  const pack = classic();
  pack.variables.visited = {type: 'boolean', default: false};
  await open(first.disk, [pack]);
  pack.version = '9.0.0';
  pack.name = 'Classic revisited';
  pack.folder = 'renamed-directory';
  pack.characters.find(c => c.id === 'lin')!.name = 'Teacher Lin';
  pack.variables.visited.default = true;
  pack.variables.newTopic = {type: 'boolean', default: true};
  pack.quests.push('optional-tea');
  const disk = storage(first.snapshot());
  const result = await open(disk.disk, [pack]);
  const updated = result.packs[classicId];
  assert.equal(updated.version, '9.0.0');
  assert.deepEqual(updated.stories, stories, 'New optional quest must not be marked complete');
  assert.deepEqual(updated.variables, {visited: false, newTopic: true});
  assert.equal(result.learnedWords[0].character_name, 'Lin Xiaoyu');
  assert.deepEqual((await open(storage(disk.snapshot()).disk, [pack])).packs[classicId], updated);
});

test('[SAV-03] archive and restore a removed partner, an optional completion and a saved variable independently', async () => {
  const pack = classic();
  // Make this completed quest optional from the outset, so its removal leaves no dangling gate.
  pack.stages[1].requiredQuests = pack.stages[1].requiredQuests.filter(q => q !== 'identity_anchoring');
  pack.variables.met = {type: 'boolean', default: true};
  const first = storage();
  await open(first.disk, [pack]);
  const reduced = structuredClone(pack);
  reduced.version = '1.1.0';
  reduced.characters = reduced.characters.filter(c => c.id !== 'su');
  reduced.quests = reduced.quests.filter(q => q !== 'identity_anchoring');
  delete reduced.variables.met;
  const second = storage(first.snapshot());
  const view = (await open(second.disk, [reduced])).packs[classicId];
  assert.equal(view.stories.su, undefined);
  assert.notEqual(view.id, 'su');
  assert.deepEqual(view.stories.lin.quests, ['preferences_feelings']);
  assert.deepEqual(view.stories.lin.gallery, [25]);
  assert.equal(view.variables.met, undefined);
  pack.version = '1.2.0';
  pack.variables.met.default = false;
  const restored = (await open(storage(second.snapshot()).disk, [pack])).packs[classicId];
  assert.deepEqual(restored.stories, stories);
  assert.equal(restored.variables.met, true);
});

const incompatible: [string, (p: Definition) => void, RegExp][] = [
  ['higher maximum', p => {p.score.maximum = 500;}, /score|maximum|range/i],
  ['higher minimum', p => {p.score.minimum = 5;}, /score|minimum|range/i],
  ['stage count', p => {p.stages.pop();}, /stage/i],
  ['stage threshold', p => {p.stages[1].threshold = 35;}, /stage|threshold/i],
  ['required gate', p => {p.stages[1].requiredQuests.pop();}, /quest|gate|require/i],
  ['variable type', p => {p.variables.met = {type: 'integer', default: 0};}, /met|variable|type/i],
  ['dangling quest', p => {p.quests.shift();}, /quest|reference|identity_anchoring/i],
  ['unsupported schema', p => {p.schemaVersion = 99;}, /schema/i],
  ['unmet engine requirement', p => {p.minimumEngineVersion = '99.0.0';}, /engine|upgrade|99\.0\.0/i],
  ['missing compatibility information', p => {Reflect.deleteProperty(p, 'score');}, /score|compatib|incomplete|missing/i]
];

for (const [reason, change, explanation] of incompatible) {
  test('[SAV-03] block only the affected save for ' + reason + ' and recover it on compatible reinstall', async () => {
    const pack = classic(), other = campus();
    pack.variables.met = {type: 'boolean', default: true};
    const first = storage();
    const before = await open(first.disk, [pack, other]);
    const expected = structuredClone(before);
    const update = structuredClone(pack);
    update.version = '2.0.0';
    change(update);
    const second = storage(first.snapshot());
    const result = await open(second.disk, [update, other]);
    assert.equal(result.packs[pack.id], undefined, 'Incompatible story must not be playable');
    assert.match(result.blocked[pack.id], explanation);
    assert.deepEqual(result.packs[other.id], expected.packs[other.id]);
    assert.deepEqual(result.learnedWords, expected.learnedWords);
    assert.deepEqual(result.preferences, expected.preferences);
    const restored = await open(storage(second.snapshot()).disk, [pack, other]);
    assert.deepEqual(restored.packs[pack.id], expected.packs[pack.id]);
    assert.equal(restored.blocked[pack.id], undefined);
  });
}

for (const action of ['disable', 'remove', 'reset']) {
  test('[LRN-03] ' + action + ' preserves the player notebook, preferences and the other pack', async () => {
    const a = classic(), b = campus();
    const first = storage();
    const before = structuredClone(await open(first.disk, [a, b]));
    const second = storage(first.snapshot());
    const installed = action === 'remove' ? [b] : [{...a, enabled: action !== 'disable'}, b];
    const result = await open(second.disk, installed, action === 'reset' ? a.id : undefined);
    if (action === 'reset') assert.deepEqual(result.packs[a.id].stories.lin.turns, []);
    else assert.equal(result.packs[a.id], undefined);
    const restored = await open(storage(second.snapshot()).disk, [a, b]);
    for (const view of [result, restored]) {
      assert.deepEqual(view.learnedWords, before.learnedWords);
      assert.deepEqual(view.preferences, before.preferences);
      assert.deepEqual(view.packs[b.id], before.packs[b.id]);
    }
    if (action === 'reset') {
      assert.equal(restored.packs[a.id].stories.lin.affection, 0);
      assert.deepEqual(restored.packs[a.id].stories.lin.turns, []);
    } else assert.deepEqual(restored.packs[a.id], before.packs[a.id]);

    // Reverse the target as well. Clearing every story would be invisible
    // if the only unaffected pack in the test had never been played.
    const other = storage(first.snapshot());
    const remaining = action === 'remove' ? [a] : [a, {...b, enabled: action !== 'disable'}];
    await open(other.disk, remaining, action === 'reset' ? b.id : undefined);
    const check = await open(storage(other.snapshot()).disk, [a, b]);
    assert.deepEqual(check.packs[a.id].stories, stories);
    assert.deepEqual(check.learnedWords, before.learnedWords);
    assert.deepEqual(check.preferences, preferences);
  });
}
