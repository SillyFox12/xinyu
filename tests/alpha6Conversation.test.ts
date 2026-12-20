import {test} from 'vitest';
import assert from 'node:assert/strict';
import {emptyProgress, updateWords, validate, type Progress} from '../lib/gameEngine';
import {practice, suggestions} from '../lib/practice';
import {minimalPack, validatePack} from '../lib/packFormat';
import {calibration, chat, lab, labId, mentor, progress, proposal, registryFor, roster} from './alpha6Harness';
import {capture} from './fixture';

function request(text: string, affection = 40, quests: string[] = []) {
  return {packId: labId, id: mentor.id, text, affection, quests, locked: [],
    history: [{role: 'assistant', content: mentor.greeting.text}]};
}

test('[AI-01] brief the model on the active mentor, level, stage, score and eligible objective only', async () => {
  const registry = await registryFor();
  const body = request(calibration.text);
  const {response, calls} = await chat(registry, body, proposal(body.text));
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  const [system, ...dialogue] = calls[0];
  assert.equal(system.role, 'system');
  assert.deepEqual(dialogue, [...body.history, {role: 'user', content: body.text}]);
  const config = lab();
  for (const fact of [mentor.personality, mentor.level, config.stages[0].guidance,
    config.score.name, '40', config.quests[0].id, config.quests[0].name]) {
    assert.ok(system.content.includes(fact), 'Missing from mentor context: ' + fact);
  }
  assert.doesNotMatch(system.content, /radio astronomer|Tutor Wu|Submit the lab report|measurement uncertainty|identity_anchoring/i);
  // The legacy field affection_delta is a JSON property, not a relationship instruction.
  assert.doesNotMatch(system.content, /\baffection\b|romance|premature flirting|after hours/i);
});

test('[AI-01] after promotion a score over 100 is valid and only the remaining report is offered', async () => {
  const registry = await registryFor();
  const body = request('我来写报告。', 130, ['calibrate']);
  const {response, result, calls} = await chat(registry, body, proposal(body.text, ['report']));
  assert.equal(response.status, 200);
  assert.deepEqual(result.completed_micro_quests, ['report']);
  const instructions = calls[0][0].content;
  assert.match(instructions, /measurement uncertainty/);
  assert.match(instructions, /Submit the lab report/);
  assert.doesNotMatch(instructions, /Calibrate the lens|Compare the published results|Explain the optical bench/);
});

test('[AI-01] invalid client state and learning constraints stop the request before it costs a provider call', async () => {
  const registry = await registryFor();
  for (const body of [
    request('tea coffee'), request('你好。', 201), request('你好。', 45, ['missing']),
    {...request('coffee'), locked: ['coffee']}
  ]) {
    const {calls, response} = await chat(registry, body, proposal(body.text));
    assert.equal(response.status, 400);
    assert.equal(calls.length, 0);
  }
});

test('[AI-01] a mixed proposal cannot grant locked, repeated or Classic objectives to the mentor', async () => {
  const registry = await registryFor();
  const body = request(calibration.text);
  const {response, result} = await chat(registry, body,
    proposal(body.text, ['calibrate', 'calibrate', 'report', 'identity_anchoring']));
  // Rejecting the whole proposal or retaining only eligible credit is safe.
  if (response.ok) assert.deepEqual(result.completed_micro_quests, ['calibrate']);
  else {
    assert.equal(response.status, 502);
    assert.equal(result.completed_micro_quests, undefined);
    assert.equal(result.affection_delta, undefined);
  }
});

test('[AI-01] a duplicate gets one fresh attempt and cannot carry its rejected score into the replacement', async () => {
  const registry = await registryFor();
  const body = request('明白了。');
  const duplicate = {...proposal(body.text, [], 10), character_reply_hanzi: mentor.greeting.text};
  const fresh = proposal(body.text, [], 2);
  const {calls, response, result} = await chat(registry, body, duplicate, fresh);
  assert.equal(response.status, 200);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].slice(1), calls[0].slice(1));
  assert.equal(result.character_reply_hanzi, fresh.character_reply_hanzi);
  assert.equal(result.affection_delta, 2);
});

test('[AI-02] the two-file starter completes a local exchange and teaches a reusable word without quest setup', () => {
  const {pack} = validatePack(minimalPack);
  assert.ok(pack);
  const [mei] = pack.characters;
  const text = '我要tea。';
  const answer = practice(text, mei, emptyProgress());
  assert.match(answer.character_reply_hanzi, /\p{Script=Han}/u);
  assert.notEqual(answer.character_reply_hanzi, mei.greeting.text);
  assert.deepEqual(answer.completed_micro_quests, []);
  const words = updateWords([], text, answer.newly_learned_words, mei.name, '2026-12-20');
  assert.equal(validate('tea', mei, words).valid, false);
  assert.equal(validate('茶', mei, words).valid, true);
});

test('[AI-02] the mentor’s own practice line includes the authored pronunciation and translation', () => {
  const [chen] = roster();
  const turn = practice(calibration.text, chen, {...emptyProgress(), affection: 40});
  const line = mentor.dialogue[0];
  assert.deepEqual([turn.character_reply_hanzi, turn.character_reply_pinyin, turn.english_translation],
    [line.text, line.pronunciation, line.translation]);
});

test('[PRO-01] promotion changes practice hints without turning the mentor into a romantic partner', () => {
  const [chen] = roster();
  const config = lab();
  for (const stage of [2, 3] as const) {
    const current = config.stages[stage - 1];
    const state = {...emptyProgress(), stage, affection: current.threshold,
      quests: current.requiredQuests as Progress['quests']};
    const hint = current.hints[0];
    const options = suggestions(state, chen);
    assert.ok(options.some(h => h.hanzi === hint.text && h.english === hint.translation),
      'Missing ' + current.name + ' hint');
    const response = practice('请再说一次。', chen, state);
    assert.doesNotMatch(response.emotion_state, /flirty|blushing/);
    assert.doesNotMatch(JSON.stringify(response.reply_hints), /牵你的手|我想你了|charmer|missed you/i);
  }
});

test('[AI-02] AI and practice accept the same quest, cross the same gate and withhold premature credit', async () => {
  const registry = await registryFor();
  const chen = registry.resolve(labId, mentor.id)!;
  const before = {...emptyProgress(), affection: 44};
  const body = request(calibration.text, 44);
  const offline = practice(body.text, chen, before);
  assert.deepEqual(offline.completed_micro_quests, ['calibrate']);
  const {response, result} = await chat(registry, body, proposal(body.text, ['calibrate'], offline.affection_delta));
  assert.equal(response.status, 200);
  assert.deepEqual(result.completed_micro_quests, ['calibrate']);
  const local = progress(before, body.text, offline.affection_delta, offline.completed_micro_quests, chen);
  const online = progress(before, body.text, result.affection_delta, result.completed_micro_quests, chen);
  assert.deepEqual(local, online);
  assert.equal(local.stage, 2);
  assert.deepEqual(local.gallery, [45]);
  const report = request('我来写报告。', 44);
  assert.deepEqual(practice(report.text, chen, before).completed_micro_quests, []);
  const denied = await chat(registry, report, proposal(report.text, ['report']));
  if (denied.response.ok) assert.deepEqual(denied.result.completed_micro_quests, []);
  else assert.equal(denied.response.status, 502);
});

test('[AI-02] both paths lock the captured English word and count only subsequent Mandarin reuse', async () => {
  const registry = await registryFor();
  const chen = registry.resolve(labId, mentor.id)!;
  const body = request('我喜欢喝coffee。');
  const offline = practice(body.text, chen, {...emptyProgress(), affection: 40});
  const {response, result} = await chat(registry, body, {...proposal(body.text), newly_learned_words: [capture]});
  assert.equal(response.status, 200);
  for (const turn of [offline, result]) {
    const words = updateWords([], body.text, turn.newly_learned_words, chen.name, '2026-12-20');
    assert.equal(words.length, 1);
    assert.equal(words[0].hanzi, '咖啡');
    assert.equal(words[0].mandarin_usage_count, 0);
    assert.equal(validate('COFFEE', chen, words).valid, false);
    assert.equal(validate('咖啡', chen, words).valid, true);
    assert.equal(updateWords(words, '咖啡', [], chen.name, '2026-12-20')[0].mandarin_usage_count, 1);
  }
});
