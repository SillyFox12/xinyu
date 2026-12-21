import {test} from 'vitest';
import assert from 'node:assert/strict';
import {validatePack} from '../lib/packFormat';
import {chat, labId, mentor, proposal, registryFor} from './alpha6Harness';
import {access, congrats, files, invitation, notes, scenario, session, turn, type Scenario} from './alpha7Harness';
import {capture, correction} from './fixture';

test('[STA-01] declared defaults reach both fresh and saved stories with separate private scopes', () => {
  const config = scenario();
  config.facts[1].default = true;
  const {start, resume} = session(config);
  for (const game of [start(), resume({}).game]) {
    assert.deepEqual(Reflect.get(game, 'variables'), {'lab-access': false});
    const chen = Reflect.get(game.stories.chen, 'facts');
    const wu = Reflect.get(game.stories.wu, 'facts');
    assert.deepEqual(chen, {'private-notes': true});
    assert.deepEqual(wu, {'private-notes': true});
    assert.notEqual(chen, wu);
  }
});

test('[STA-01] changing the active partner and reopening the save preserves the scope of each fact', () => {
  const {apply, save, start} = session();
  const entered = apply(start(), turn('enter', 0, ['entry']));
  const switched = {...entered.game, id: 'wu'};
  const {game} = session().resume(save(switched));
  assert.equal(game.id, 'wu');
  assert.deepEqual(game.variables, {'lab-access': true});
  assert.deepEqual(game.stories.chen.facts, {'private-notes': true});
  assert.deepEqual(game.stories.wu.facts, {'private-notes': false});
});

test('[STA-01] declared facts and both kinds of rule are recognized in a valid public manifest', () => {
  const {pack, diagnostics} = validatePack(files(scenario()));
  assert.deepEqual(diagnostics.map(d => d.field), []);
  assert.ok(pack);
});

test('[STA-01] a model cannot supply its own fact writes or bypass the unlock rules', async () => {
  const registry = await registryFor(files(scenario()));
  const body = {packId: labId, id: mentor.id, text: '你好。', affection: 35, quests: [], history: [], locked: []};
  for (const forged of [{facts: {'lab-access': true}}, {variables: {unknown: true}}, {unlocks: ['offer']}]) {
    const {calls, response, result} = await chat(registry, body, {...proposal(body.text), ...forged});
    assert.equal(calls.length, 1);
    assert.equal(response.status, 502);
    assert.equal(result.affection_delta, undefined);
    assert.equal(result.completed_micro_quests, undefined);
  }
});

const invalid: [string, string, (config: Scenario) => void][] = [
  ['STA-01', 'a non-Boolean default', c => Object.assign(c.facts[0], {default: 1})],
  ['STA-01', 'a non-Boolean write', c => {
    c.reactions[0].set = [{...access}];
    Object.assign(c.reactions[0].set[0], {value: 'true'});
  }],
  ['STA-01', 'an undeclared write', c => {c.reactions[0].set = [{id: 'missing', value: true}];}],
  ['STA-01', 'an undeclared requirement', c => {c.unlocks[0].when.facts = [{id: 'missing', value: false}];}],
  ['EVT-18', 'a reaction to an unlock', c => Object.assign(c.reactions[0], {on: 'unlockEarned'})],
  ['EVT-18', 'a direct dependency on another unlock', c => {
    c.unlocks.push({id: 'partner', when: {minimumScore: 50}, target: {kind: 'character', id: 'wu'}, message: 'Meet Wu.'});
    Object.assign(c.unlocks[0].when, {requiredUnlocks: ['partner']});
  }],
  ['EVT-18', 'a duplicate reaction ID', c => {c.reactions[1].id = c.reactions[0].id;}],
  ['EVT-19', 'a duplicate permanent unlock ID', c => {
    c.unlocks.push({...c.unlocks[0], target: {kind: 'character', id: 'wu'}});
  }]
];
for (const [id, reason, edit] of invalid) {
  test('[' + id + '] reject ' + reason + ' before activation', () => {
    const config = scenario();
    edit(config);
    const result = validatePack(files(config));
    assert.ok(result.diagnostics.some(d => d.file === 'manifest.json' && d.severity === 'error' &&
      /facts|reactions|unlocks/.test(d.field ?? '')), 'Missing manifest error for ' + reason);
    assert.equal(result.pack, null);
  });
}

test('[EVT-01] a failed experiment reaction never catches up when a later action raises the score', () => {
  const config = scenario(45);
  config.reactions[1].when = {minimumScore: 50};
  const {start, apply} = session(config);
  const entered = apply(start(), turn('enter', 0, ['entry']));
  const experiment = apply(entered.game, turn('finish', 0, ['experiment']));
  assert.deepEqual(experiment.messages, []);
  const next = apply(experiment.game, turn('practice', 5));
  assert.deepEqual(next.messages, [invitation]);
  const repeat = apply(next.game, turn('again', 0, ['experiment']));
  assert.deepEqual(repeat.messages, [], 'Re-proposing a completed quest is not a new completion');
});

test('[EVT-01] only successful new drills react, including a second occurrence with identical text', () => {
  const config = scenario();
  config.reactions.push({id: 'review', on: 'drillCompleted', message: 'Correction accepted.'});
  const {start, apply} = session(config);
  let game = start();
  for (const index of [0, 1]) {
    const mistake = turn('turn-' + index, 0, [], correction.user_original);
    mistake.reply.grammar_correction = correction;
    const before = apply(game, mistake);
    assert.deepEqual(before.messages, []);
    const drill = {type: 'drill' as const, id: 'drill-' + index, index, attempt: correction.corrected_hanzi};
    const wrong = apply(before.game, {...drill, id: 'wrong-' + index, attempt: '不对。'});
    assert.deepEqual(wrong.messages, []);
    assert.equal(wrong.game.stories.chen.affection, 35 + index);
    const earned = apply(wrong.game, drill);
    assert.deepEqual(earned.messages, ['Correction accepted.']);
    assert.equal(earned.game.stories.chen.affection, 36 + index);
    const saved = structuredClone(earned.game);
    const retry = apply(earned.game, {...drill});
    assert.deepEqual(retry.messages, []);
    assert.deepEqual(retry.game, saved);
    game = retry.game;
  }
});

test('[EVT-18] every reaction sees direct results and no sibling writes, independent of declaration order', () => {
  const config = scenario(40);
  const trigger = {on: 'questCompleted' as const, questId: 'experiment'};
  config.reactions = [
    {...trigger, id: 'z-open', when: {minimumScore: 50}, set: [access], message: 'Door opened.'},
    {...trigger, id: 'b-secret', when: {facts: [access]}, set: [notes], message: 'Must not run.'},
    {...trigger, id: 'a-finish', when: {requiredQuests: ['experiment'], facts: [{...access, value: false}]}, message: congrats}
  ];
  const action = turn('experiment', 10, ['experiment']);
  const {start, apply} = session(config);
  const initial = start();
  const run = () => apply(structuredClone(initial), structuredClone(action));
  const result = run();
  assert.deepEqual(result.messages, [congrats, 'Door opened.', invitation]);
  assert.equal(result.game.variables[access.id], true);
  assert.equal(result.game.stories.chen.facts[notes.id], false);
  assert.deepEqual(result.game.unlocks, ['offer']);
  assert.deepEqual(run(), result);
  const reversed = session({...config, reactions: [...config.reactions].reverse()});
  assert.deepEqual(reversed.apply(reversed.start(), action), result);
});

test('[EVT-18] conflicting writes discard score, quest, fact, reward, dialogue and vocabulary together', () => {
  const config = scenario(40);
  config.reactions[0].questId = 'experiment';
  config.reactions.push({id: 'deny', on: 'questCompleted', questId: 'experiment',
    when: {minimumScore: 50}, set: [{...access, value: false}]});
  const {start, apply} = session(config);
  const initial = start();
  const snapshot = structuredClone(initial);
  const action = turn('test', 10, ['experiment'], capture.source_sentence_hanzi.replace('咖啡', 'coffee'));
  action.reply.newly_learned_words = [capture];
  const rejected = apply(initial, action);
  assert.deepEqual(initial, snapshot);
  assert.deepEqual(rejected.game, snapshot);
  assert.deepEqual(rejected.messages, []);

  // The rejected occurrence must not consume its ID. Only one write matches at 49.
  const corrected = structuredClone(action);
  corrected.reply.affection_delta = 9;
  const accepted = apply(initial, corrected);
  assert.equal(accepted.game.stories.chen.affection, 49);
  assert.deepEqual(accepted.game.stories.chen.quests, ['experiment']);
  assert.equal(accepted.game.variables[access.id], true);
  assert.deepEqual(accepted.messages, [congrats]);
  assert.deepEqual(accepted.game.learnedWords.map(w => w.hanzi), ['咖啡']);
});

test('[EVT-18] an invalid direct outcome cannot trigger a reaction or unlock', () => {
  const config = scenario(50);
  config.reactions[0].questId = 'experiment';
  const {start, apply} = session(config);
  const game = start();
  const before = structuredClone(game);
  const action = turn('invalid', 0, ['experiment']);
  action.reply.affection_delta = 999;
  const rejected = apply(game, action);
  assert.deepEqual(game, before);
  assert.deepEqual(rejected.game, before);
  assert.deepEqual(rejected.messages, []);
});
