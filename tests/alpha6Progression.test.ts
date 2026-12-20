import {test} from 'vitest';
import assert from 'node:assert/strict';
import {validatePack} from '../lib/packFormat';
import {emptyProgress, type Progress, type Turn} from '../lib/gameEngine';
import {definition, fresh, openSave, saveSession} from '../lib/saveGame';
import {storage} from './alpha4Harness';
import {documents, drill, lab, labId, progress, roster} from './alpha6Harness';
import {correction, reply} from './fixture';

test('[PRO-01] a two-stage pack can set its second threshold above Classic’s maximum without any quests', () => {
  const manifest = lab();
  manifest.quests = [];
  manifest.stages.pop();
  manifest.stages[1].threshold = 120;
  manifest.stages[1].requiredQuests = [];
  const {pack, diagnostics} = validatePack(documents(manifest));
  assert.deepEqual(diagnostics, []);
  assert.ok(pack);
  const [chen] = pack.characters;
  const before = {...emptyProgress(), affection: 119};
  const promoted = progress(before, '好。', 1, [], chen);
  assert.equal(promoted.stage, 2);
  assert.equal(promoted.affection, 120);
  assert.deepEqual(promoted.quests, []);
});

test('[PRO-01] both partners start at the configured value with independent progress', () => {
  const characters = roster();
  const {stories} = fresh(characters);
  assert.equal(stories.chen.affection, 40);
  assert.equal(stories.wu.affection, 40);
  assert.notEqual(stories.chen, stories.wu);
  assert.deepEqual(stories.chen.gallery, []);
  assert.deepEqual(stories.wu.quests, []);
});

test('[PRO-01] score changes respect both configured limits and ignore Classic phrase bonuses', () => {
  const config = lab();
  config.score.minimum = 10;
  config.stages[0].threshold = 10;
  config.quests[0].minimumScore = 10;
  const [chen] = roster(config);
  for (const [start, delta, expected] of [[11, -5, 10], [196, 10, 200], [40, 2, 42]]) {
    const after = progress({...emptyProgress(), affection: start}, '我喜欢喝茶。', delta, [], chen);
    assert.equal(after.affection, expected, 'starting at ' + start);
  }
});

type Manifest = ReturnType<typeof lab>;
const invalid: [string, RegExp, (pack: Manifest) => void][] = [
  ['an inverted range', /score/, p => {p.score.minimum = 201;}],
  ['an initial value outside the range', /score/, p => {p.score.initial = 201;}],
  ['an unreachable milestone', /milestone/i, p => {p.score.milestones[3] = 201;}],
  ['a descending stage threshold', /stages/, p => {p.stages[2].threshold = 44;}],
  // Keep the threshold inside Classic's range so a hard-coded 100 cap cannot pass.
  ['an unreachable stage', /stages/, p => {
    p.score.maximum = 90;
    p.score.milestones = [45, 60, 90];
    p.stages[2].threshold = 91;
  }],
  ['an unreachable quest', /quests/, p => {p.quests[1].minimumScore = 201;}],
  ['an unknown stage requirement', /stages/, p => {p.stages[1].requiredQuests = ['missing'];}],
  ['an unknown prerequisite', /quests/, p => {p.quests[0].requiredQuests = ['missing'];}],
  ['a self dependency', /quests/, p => {p.quests[0].requiredQuests = ['calibrate'];}],
  ['an indirect cycle', /quests/, p => {p.quests[0].requiredQuests = ['report'];}],
  ['a duplicate quest ID', /quests/, p => {p.quests.push({...p.quests[0]});}]
];

for (const [reason, field, edit] of invalid) {
  test('[PRO-02] reject ' + reason + ' with a relevant manifest diagnostic', () => {
    const config = lab();
    edit(config);
    const {pack, diagnostics} = validatePack(documents(config));
    const errors = diagnostics.filter(d => d.severity === 'error' && d.file === 'manifest.json');
    assert.ok(errors.some(d => field.test(d.field ?? '')), 'Expected ' + field + ' error, got ' + JSON.stringify(errors));
    assert.equal(pack, null);
  });
}

test('[PRO-02] neither a high score nor a prerequisite alone makes the report eligible', () => {
  const [chen] = roster();
  const high = {...emptyProgress(), affection: 70};
  const locked = progress(high, '报告', 0, ['report'], chen);
  assert.deepEqual(locked.quests, []);
  assert.equal(locked.stage, 1);
  const low = progress({...emptyProgress(), affection: 44}, '校准', 0, ['calibrate'], chen);
  assert.deepEqual(low.quests, ['calibrate']);
  assert.deepEqual(progress(low, '报告', 0, ['report'], chen).quests, ['calibrate']);
  const ready = progress(low, '好。', 1, [], chen);
  assert.equal(ready.stage, 2);
  assert.deepEqual(progress(ready, '报告', 0, ['report'], chen).quests, ['calibrate', 'report']);
});

test('[PRO-02] re-evaluate after each change, credit a quest once and keep earned milestones after demotion', () => {
  const [chen] = roster();
  let state: Progress = {...emptyProgress(), affection: 44};
  const steps: [number, string[], number, number, string[], number[]][] = [
    [1, [], 45, 1, [], [45]],
    [0, ['calibrate', 'calibrate'], 45, 2, ['calibrate'], [45]],
    [10, ['calibrate'], 55, 2, ['calibrate'], [45]],
    [5, [], 60, 2, ['calibrate'], [45, 60]],
    [0, ['report'], 60, 3, ['calibrate', 'report'], [45, 60]],
    [-1, [], 59, 2, ['calibrate', 'report'], [45, 60]],
    [1, ['report'], 60, 3, ['calibrate', 'report'], [45, 60]]
  ];
  for (const [delta, proposed, score, stage, quests, gallery] of steps) {
    state = progress(state, '好。', delta, proposed, chen);
    assert.deepEqual([state.affection, state.stage, state.quests, state.gallery], [score, stage, quests, gallery]);
  }
});

test('[PRO-02] one change can pass multiple thresholds in either direction', () => {
  const config = lab();
  config.stages[2].threshold = 49;
  for (const stage of config.stages) stage.requiredQuests = [];
  const [chen] = roster(config);
  const top = progress({...emptyProgress(), affection: 44}, '好。', 5, [], chen);
  assert.equal(top.stage, 3);
  assert.equal(progress(top, '好。', -5, [], chen).stage, 1);
});

test('[PRO-01] a successful correction can cross a custom stage and milestone only once', () => {
  const [chen] = roster();
  const turn: Turn = {text: correction.user_original, gain: 0, bonus: 0,
    reply: {...reply, grammar_correction: correction, completed_micro_quests: [], emotion_state: 'happy',
      newly_learned_words: [], reply_hints: []}};
  const state = progress({...emptyProgress(), affection: 44}, '校准', 0, ['calibrate'], chen);
  const before = {...state, turns: [turn]};
  assert.deepEqual(drill(before, 0, '不对。', chen), before);
  const earned = drill(before, 0, correction.corrected_hanzi, chen);
  assert.equal(earned.affection, 45);
  assert.equal(earned.stage, 2);
  assert.deepEqual(earned.gallery, [45]);
  assert.equal(earned.turns[0].practiced, true);
  assert.deepEqual(drill(earned, 0, correction.corrected_hanzi, chen), earned);
});

test('[PRO-01] the save retains a demoted mentor’s quest credit and permanent rewards independently of Wu', () => {
  const characters = roster();
  const config = definition(characters);
  const first = storage({});
  const game = fresh(characters);
  const chen = characters.find(c => c.id === 'chen')!;
  openSave(first.disk, [config]);
  const earned = progress({...emptyProgress(), affection: 44}, '校准', 1, ['calibrate'], chen);
  Object.assign(game.stories.chen, progress(earned, '好。', -1, [], chen));
  saveSession(first.disk, config, game);
  const saved = openSave(storage(first.snapshot()).disk, [config]).packs[labId].stories;
  assert.equal(saved.chen.affection, 44);
  assert.equal(saved.chen.stage, 1);
  assert.deepEqual(saved.chen.quests, ['calibrate']);
  assert.deepEqual(saved.chen.gallery, [45]);
  assert.equal(saved.wu.affection, 40);
  assert.deepEqual(saved.wu.gallery, []);
  assert.deepEqual(saved.wu.quests, []);
});
