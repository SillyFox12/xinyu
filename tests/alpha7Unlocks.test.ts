import {test} from 'vitest';
import assert from 'node:assert/strict';
import {access, congrats, invitation, scenario, session, turn} from './alpha7Harness';
import {correction} from './fixture';

const prerequisites = {
  access: turn('enter', 0, ['entry'], '我要进门。'),
  experiment: turn('finish', 0, ['experiment'], '完成实验。'),
  score: turn('practice', 10)
};
const orders = [
  ['access', 'experiment', 'score'], ['experiment', 'access', 'score'],
  ['score', 'access', 'experiment'], ['access', 'score', 'experiment'],
  ['experiment', 'score', 'access'], ['score', 'experiment', 'access']
] as const;

for (const order of orders) {
  test('[EVT-17] research offer requires all three independent inputs in order ' + order.join(' → '), () => {
    const {start, apply} = session(scenario(40));
    let game = start();
    for (const [index, key] of order.entries()) {
      const result = apply(game, structuredClone(prerequisites[key]));
      const expected = key === 'experiment' ? [congrats] : [];
      if (index === 2) expected.push(invitation);
      assert.deepEqual(result.messages, expected, key);
      assert.deepEqual(result.game.unlocks, index === 2 ? ['offer'] : [], key);
      game = result.game;
    }
    assert.equal(game.stories.chen.affection, 50);
    assert.ok(game.stories.chen.quests.includes('experiment'));
  });
}

test('[EVT-19] 35 → 45 → 50 earns the offer once, even across 49 → 50, restart and retry', () => {
  const config = scenario();
  const {apply, start, save} = session(config);
  const entered = apply(start(), prerequisites.access);
  assert.equal(entered.game.stories.chen.affection, 35);
  assert.equal(entered.game.variables[access.id], true);
  assert.deepEqual(entered.game.unlocks, []);
  assert.deepEqual(entered.messages, []);
  const done = apply(entered.game, turn('finish', 10, ['experiment']));
  assert.equal(done.game.stories.chen.affection, 45);
  assert.deepEqual(done.messages, [congrats]);
  assert.deepEqual(done.game.unlocks, []);
  const practice = turn('practice', 5);
  const earned = apply(done.game, practice);
  assert.equal(earned.game.stories.chen.affection, 50);
  assert.deepEqual(earned.messages, [invitation]);
  assert.deepEqual(earned.game.unlocks, ['offer']);
  const lost = apply(earned.game, turn('loss', -1));
  assert.equal(lost.game.stories.chen.affection, 49);
  assert.deepEqual(lost.game.unlocks, ['offer']);
  assert.deepEqual(lost.messages, []);
  const regained = apply(lost.game, turn('regain', 1));
  assert.equal(regained.game.stories.chen.affection, 50);
  assert.deepEqual(regained.messages, []);
  assert.deepEqual(regained.game.unlocks, ['offer']);

  const restarted = session(scenario());
  const {game} = restarted.resume(save(regained.game));
  assert.deepEqual(game.unlocks, ['offer']);
  const before = structuredClone(game);
  const retry = restarted.apply(game, structuredClone(practice));
  assert.deepEqual(retry.game, before, 'An older occurrence must not add score or another turn');
  assert.deepEqual(retry.messages, []);
});

test('[EVT-17] one experiment raises reputation, completes the quest and grants access in time for this turn', () => {
  const config = scenario(40);
  config.reactions[0].questId = 'experiment';
  const {apply, start} = session(config);
  const result = apply(start(), turn('all', 10, ['experiment']));
  assert.equal(result.game.stories.chen.affection, 50);
  assert.deepEqual(result.game.stories.chen.quests, ['experiment']);
  assert.equal(result.game.variables[access.id], true);
  assert.deepEqual(result.game.unlocks, ['offer']);
  assert.deepEqual(result.messages, [congrats, invitation]);
});

test('[EVT-17] crossing the final threshold through a correction drill also evaluates unlocks', () => {
  const config = scenario(49);
  config.reactions[0].questId = 'experiment';
  const {apply, start} = session(config);
  const action = turn('mistake', 0, ['experiment'], correction.user_original);
  action.reply.grammar_correction = correction;
  const before = apply(start(), action);
  assert.deepEqual(before.game.unlocks, []);
  const result = apply(before.game, {id: 'correct', type: 'drill', index: 0, attempt: correction.corrected_hanzi});
  assert.equal(result.game.stories.chen.affection, 50);
  assert.deepEqual(result.game.unlocks, ['offer']);
  assert.deepEqual(result.messages, [invitation]);
});

test('[EVT-19] withdrawing the shared fact does not revoke the offer or re-award it on return', () => {
  const config = scenario(50);
  config.reactions[0].questId = 'experiment';
  config.reactions.push(
    {id: 'close', on: 'questCompleted', questId: 'inspect', set: [{...access, value: false}]},
    {id: 'reopen', on: 'questCompleted', questId: 'entry', set: [access]}
  );
  const {apply, start, save, resume} = session(config);
  const earned = apply(start(), turn('experiment', 0, ['experiment']));
  assert.deepEqual(earned.messages, [congrats, invitation]);
  const closed = apply(earned.game, turn('close', 0, ['inspect']));
  const restored = resume(save(closed.game)).game;
  assert.equal(restored.variables[access.id], false);
  assert.deepEqual(restored.unlocks, ['offer']);
  const reopened = apply(restored, turn('return', 0, ['entry']));
  assert.equal(reopened.game.variables[access.id], true);
  assert.deepEqual(reopened.game.unlocks, ['offer']);
  assert.deepEqual(reopened.messages, []);
});

test('[EVT-18] simultaneous quest, character and illustration rewards survive losing the condition', () => {
  const config = scenario(40);
  config.reactions[0].questId = 'experiment';
  const {when} = config.unlocks[0];
  config.unlocks.push(
    {id: 'partner', when, target: {kind: 'character', id: 'wu'}, message: 'Meet Wu.'},
    {id: 'photo', when, target: {kind: 'illustration', id: '75'}, message: 'Lab portrait.'}
  );
  const {start, apply, save, resume} = session(config);
  const earned = apply(start(), turn('finish', 10, ['experiment']));
  assert.deepEqual([...earned.game.unlocks].sort(), ['offer', 'partner', 'photo']);
  assert.deepEqual([...earned.messages].sort(), [invitation, congrats, 'Meet Wu.', 'Lab portrait.'].sort());
  assert.ok(earned.game.stories.chen.gallery.includes(75), 'The illustration is available at 50');
  const demoted = apply(earned.game, turn('loss', -1));
  const restored = resume(save(demoted.game)).game;
  assert.deepEqual([...restored.unlocks].sort(), ['offer', 'partner', 'photo']);
  assert.ok(restored.stories.chen.gallery.includes(75));
  assert.deepEqual(demoted.messages, []);
});

test('[EVT-19] a compatible update silently reconciles missing IDs, without rerunning historical reactions', () => {
  const previous = scenario(50);
  previous.unlocks = [];
  previous.reactions = [];
  previous.facts[0].default = true;
  const original = session(previous);
  const game = original.start();
  game.stories.chen.quests = ['experiment'];
  const bytes = original.save(game);

  const updated = scenario(50);
  updated.version = '1.0.1';
  updated.facts[0].default = true;
  updated.reactions[1].set = [{id: 'private-notes', value: true}];
  const {resume, apply} = session(updated);
  const first = resume(bytes);
  assert.deepEqual(first.game.unlocks, ['offer']);
  assert.equal(first.game.stories.chen.facts['private-notes'], false);
  assert.equal(first.game.stories.chen.affection, 50);
  assert.deepEqual(first.game.stories.chen.turns, []);
  const second = resume(first.snapshot());
  assert.deepEqual(second.game.unlocks, ['offer']);
  assert.deepEqual(second.snapshot(), first.snapshot());
  assert.deepEqual(apply(second.game, turn('next')).messages, []);
});
