import {test} from 'vitest';
import assert from 'node:assert/strict';
import {emptyProgress, advance, tokens, type Progress} from '../lib/gameEngine';
import {parseReply} from '../lib/chat';
import {aiTurn, classic, classicId, classicRegistry, editDocument, practiceTurn, resolve} from './alpha3Harness';

const allQuests: Progress['quests'] = [
  'identity_anchoring', 'preferences_feelings', 'time_planning', 'environment_now', 'discourse_glue'
];

// These fields describe the resolved Classic content. The pack may store
// shared rules once and expose them to each character through the registry.
type ClassicContent = {
  tip: string;
  gallery: Record<number, string>;
  stages: {name: string; threshold: number; guidance: string}[];
};

test('[CLS-01] the public registry loads all three Classic greetings, tips and learning limits', async () => {
  const registry = await classicRegistry();
  assert.deepEqual(registry.packIds, [classicId]);
  assert.deepEqual(registry.diagnostics.filter(d => d.severity === 'error'), []);
  for (const expected of classic) {
    const c = resolve(registry, classicId, expected.id);
    assert.equal(c.name, expected.name);
    assert.equal(c.greeting.text, expected.greeting);
    assert.ok(c.greeting.pronunciation.trim() && c.greeting.translation.trim());
    assert.equal(c.maxEnglishWords, expected.limit);
    assert.ok((c as typeof c & ClassicContent).tip.includes(expected.tip), expected.id);
  }
});

test('[CLS-01] Classic owns each portrait and the four gallery rewards through the asset registry', async () => {
  const registry = await classicRegistry();
  for (const {id} of classic) {
    const character = resolve(registry, classicId, id);
    const {portrait, gallery} = character as typeof character & ClassicContent;
    assert.notEqual(portrait, 'default', id);
    assert.deepEqual(Object.keys(gallery).map(Number).sort((a, b) => a - b), [25, 50, 75, 100]);
    const paths = [portrait, ...Object.values(gallery)];
    assert.equal(new Set(paths).size, 5, id + ' needs distinct unlockable art');
    for (const path of paths) {
      const asset = await registry.readAsset(classicId, path);
      assert.ok(asset && asset.bytes.length > 0, id + ' missing ' + path);
      assert.match(asset.contentType, /^image\//);
    }
  }
});

test('[CLS-01] scripted exchanges retain partner-specific dialogue, quest credit and phrase rewards', async () => {
  const registry = await classicRegistry();
  for (const {id, input, answer} of classic) {
    const c = resolve(registry, classicId, id);
    const start = emptyProgress();
    const output = practiceTurn(input, c, start);
    const turn = parseReply(JSON.stringify(output), tokens(input), input);
    assert.equal(turn.character_reply_hanzi, answer, id);
    assert.deepEqual(turn.completed_micro_quests, ['preferences_feelings']);
    const next = advance(start, input, turn.affection_delta, turn.completed_micro_quests);
    assert.equal(next.affection, 9, id + ' earns 6 plus one 3-point phrase bonus');
    if (id === 'lin') assert.equal(turn.newly_learned_words[0].hanzi, '咖啡');
  }
});

test('[CLS-01] each registered partner completes an AI turn with their own identity and greeting', async () => {
  const registry = await classicRegistry();
  for (const {id, name, greeting} of classic) {
    const {response, calls, turn, history, text} = await aiTurn(registry, classicId, id, greeting);
    assert.equal(response.status, 200, id);
    assert.deepEqual(await response.json(), turn);
    assert.equal(calls.length, 1);
    const messages = calls[0];
    assert.deepEqual(messages.slice(-2), [...history, {role: 'user', content: text}]);
    const context = messages.slice(0, -2).map(m => m.content).join('\n');
    assert.ok(context.includes(name), id);
    for (const other of classic.filter(c => c.id !== id)) assert.ok(!context.includes(other.name));
  }
});

test('[CLS-01] stage changes select Classic guidance for AI and the corresponding practice dialogue', async () => {
  const registry = await classicRegistry();
  const lin = resolve(registry, classicId, 'lin');
  const {stages} = lin as typeof lin & ClassicContent;
  assert.deepEqual(stages.map(s => [s.name, s.threshold]), [
    ['First encounters', 0], ['Building chemistry', 30], ['After hours', 65]
  ]);
  assert.equal(new Set(stages.map(s => s.guidance)).size, 3);
  for (const [score, stage, line] of [
    [29, 1, '嗯，你能再说一点吗？'],
    [30, 2, '你这么说，我都有点儿脸红了。'],
    [65, 3, '再陪我一会儿，好吗？']
  ] as const) {
    const progress = advance({...emptyProgress(), quests: [...allQuests], affection: score - 1}, '好', 1, []);
    assert.equal(progress.stage, stage);
    assert.equal(practiceTurn('嗯', lin, progress).character_reply_hanzi, line);
    const {response, calls} = await aiTurn(registry, classicId, 'lin', lin.greeting.text, progress);
    assert.equal(response.status, 200);
    const guidance = stages[stage - 1].guidance;
    assert.ok(guidance.trim() && calls[0].some(m => m.content.includes(guidance)), 'Stage ' + stage);
  }
});

test('[CLS-01] changing a copied character changes practice and AI without touching application code', async () => {
  const replacement = '今天想试试乌龙茶吗？';
  const persona = 'Collects vintage tea tins in Hangzhou.';
  const registry = await classicRegistry(directory => {
    editDocument(directory, 'characters/lin/character.json', raw => {
      const c = JSON.parse(raw);
      c.personality = persona;
      return JSON.stringify(c).replaceAll(classic[0].answer, replacement);
    });
  });
  const c = resolve(registry, classicId, 'lin');
  assert.equal(c.personality, persona);
  assert.equal(practiceTurn(classic[0].input, c, emptyProgress()).character_reply_hanzi, replacement);
  const {response, calls} = await aiTurn(registry, classicId, 'lin', c.greeting.text);
  assert.equal(response.status, 200);
  assert.ok(calls[0].some(m => m.content.includes(persona)), 'Expected edited personality in the model context');
});
