import {test} from 'vitest';
import assert from 'node:assert/strict';
import {minimalPack} from '../lib/packFormat';
import {parseReply} from '../lib/chat';
import {emptyProgress, updateWords} from '../lib/gameEngine';
import {aiTurn, classic, classicId, practiceTurn, resolve, starterId, starterRegistry} from './alpha3Harness';

test('[CLS-02] an empty official root and only the two starter files give Mei her own greeting and fallback art', async () => {
  const registry = await starterRegistry();
  assert.deepEqual(registry.diagnostics, []);
  const mei = resolve(registry, starterId, 'mei');
  const source = JSON.parse(minimalPack['characters/mei/character.json']);
  assert.equal(mei.name, source.name);
  assert.deepEqual(mei.greeting, source.greeting);
  assert.equal(mei.portrait, 'default');
  assert.deepEqual(mei.requiredQuests, []);
  for (const {id} of classic) assert.equal(registry.resolve(classicId, id), undefined);
});

test('[CLS-02] a starter practice exchange teaches tea without granting any Classic quests', async () => {
  const registry = await starterRegistry();
  const mei = resolve(registry, starterId, 'mei');
  const text = '我喜欢喝tea。';
  const result = practiceTurn(text, mei, emptyProgress());
  const turn = parseReply(JSON.stringify(result), ['tea'], text);
  assert.notEqual(turn.character_reply_hanzi, mei.greeting.text);
  assert.equal(turn.grammar_correction.user_original, text);
  const notebook = updateWords([], text, turn.newly_learned_words, mei.name, '2026-12-19');
  assert.equal(notebook.length, 1);
  assert.equal(notebook[0].hanzi, '茶');
  assert.equal(notebook[0].character_name, mei.name);
  assert.deepEqual(turn.completed_micro_quests, [], 'The starter has no Classic quest definitions');
});

test('[CLS-02] a neutral starter does not inherit the Classic romance deflection', async () => {
  const registry = await starterRegistry();
  const mei = resolve(registry, starterId, 'mei');
  const text = '我爱你。';
  const turn = parseReply(JSON.stringify(practiceTurn(text, mei, emptyProgress())), [], text);
  assert.notEqual(turn.character_reply_hanzi, '别这么着急嘛，我们还不太熟呢！');
  assert.deepEqual(turn.completed_micro_quests, []);
});

test('[CLS-02] a starter AI exchange uses Mei and omits Classic identities, romance rules and quest IDs', async () => {
  const registry = await starterRegistry();
  const mei = resolve(registry, starterId, 'mei');
  const {response, calls, history, text, turn} = await aiTurn(registry, starterId, mei.id, mei.greeting.text);
  assert.equal(response.status, 200, 'The chat handler must resolve Mei through the supplied registry');
  assert.equal(calls.length, 1);
  assert.deepEqual(await response.json(), turn);
  const [messages] = calls;
  assert.deepEqual(messages.slice(-2), [...history, {role: 'user', content: text}]);
  const context = messages.slice(0, -2).map(m => m.content).join('\n');
  assert.ok(context.includes(mei.name));
  for (const {name} of classic) assert.ok(!context.includes(name));
  assert.doesNotMatch(context, /premature flirting|late-night romance|别这么着急嘛|identity_anchoring|preferences_feelings/i);
});

test('[CLS-02] an absent partner cannot fall back to a built-in character or contact the provider', async () => {
  const registry = await starterRegistry();
  for (const packId of [starterId, classicId]) {
    const {response, calls} = await aiTurn(registry, packId, 'lin', '你好！');
    assert.deepEqual(calls, [], packId + '/lin is unavailable');
    assert.ok([400, 404].includes(response.status));
  }
});
