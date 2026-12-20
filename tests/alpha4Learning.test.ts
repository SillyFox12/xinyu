import {test} from 'vitest';
import assert from 'node:assert/strict';
import {characters} from '../data/characters';
import {minimalPack, validatePack} from '../lib/packFormat';
import {formatCard, tsv} from '../lib/ankiExport';
import {parseReply} from '../lib/chat';
import {
  completeCorrectionDrill, emptyProgress, harvestChunk, isDuplicateChunk,
  mastered, segmentKnownChunks, updateWords, validate
} from '../lib/gameEngine';
import {capture, correction, reply} from './fixture';

test('[LRN-01] the same notebook enforces locks and highlights mastery across two Mandarin rosters', () => {
  const {pack} = validatePack(minimalPack);
  assert.ok(pack);
  const mei = pack.characters[0], lin = characters.find(c => c.id === 'lin')!;
  assert.notEqual(mei.packId, lin.packId);
  let words = updateWords([], '我喜欢喝coffee。', [capture], lin.name, '2026-12-14');
  assert.equal(validate('COFFEE', mei, words).valid, false);
  assert.equal(validate('coffees', mei, words).valid, true);
  for (const [i, c] of [mei, lin, mei].entries()) {
    const text = '咖啡，咖啡！';
    assert.equal(validate(text, c, words).valid, true);
    words = updateWords(words, text, [], c.name, '2026-12-20');
    assert.equal(words.length, 1);
    assert.equal(words[0].mandarin_usage_count, i + 1);
    assert.equal(words[0].character_name, lin.name);
    assert.equal(words[0].learned_at, '2026-12-14');
    assert.equal(mastered(words[0]), i === 2);
    const highlights = segmentKnownChunks(text, words).filter(s => s.entry);
    assert.deepEqual(highlights.map(s => s.status), Array(2).fill(i === 2 ? 'mastered' : 'learning'));
  }
});

const removed = {
  ...harvestChunk({hanzi: '喝茶', pinyin: 'hē chá', english_meaning: 'drink tea', usage_note: 'Use with friends.'},
    {character_name: 'Mei', source_sentence_hanzi: '你想喝茶吗？', source_sentence_pinyin: 'Nǐ xiǎng hē chá ma?',
     image_url: '/api/pack-asset?pack=school.tea-shop&file=sprites%2Fmei.png'}, '2026-12-20'),
  packId: 'school.tea-shop', characterId: 'mei'
};

test('[LRN-01] removing source media leaves a readable, deduplicated TSV entry and its attribution', () => {
  const words = [structuredClone(removed)];
  assert.ok(isDuplicateChunk('喝茶', words));
  assert.equal(validate('tea', characters[0], words).valid, true);
  const row = tsv(words).split('\n')[2];
  for (const part of ['喝茶', 'drink tea', 'hē chá', '你想喝茶吗？']) assert.ok(row.includes(part));
  assert.doesNotMatch(row, /<img|pack-asset|\[sound:/);
  assert.deepEqual(words, [removed]);
});

test('[LRN-01] an absent pack image cannot prevent Anki card generation or inject an image link', () => {
  const word = structuredClone(removed);
  const card = formatCard(word);
  assert.ok(card.front.includes(word.hanzi));
  assert.ok(card.back.includes(word.english));
  assert.ok(!card.image);
  assert.doesNotMatch(card.front + card.back, /<img|pack-asset/);
  assert.deepEqual(word, removed);
  assert.throws(() => formatCard({...word, image_url: 'https://example.invalid/remote.png'}));
});

test('[LRN-02] pack metadata cannot assign mastery, locks, notebook entries or player preferences', () => {
  const baseline = validatePack(minimalPack);
  assert.ok(baseline.pack);
  for (const file of Object.keys(minimalPack) as (keyof typeof minimalPack)[]) {
    const doc = JSON.parse(minimalPack[file]);
    const writes = {
      learnedWords: [], locked: ['tea'], practiced: true, mandarin_usage_count: 500,
      preferences: {pinyin: false}, effects: [{type: 'grantMastery', word: '茶'}]
    };
    const result = validatePack({...minimalPack, [file]: JSON.stringify({...doc, ...writes})});
    assert.deepEqual(result.pack, baseline.pack);
    for (const field of Object.keys(writes)) {
      assert.ok(result.diagnostics.some(d => d.file === file && d.field === field), field);
    }
  }
});

test('[LRN-02] AI output cannot forge player-owned fields or lock a word the player never typed', () => {
  const text = reply.grammar_correction.user_original;
  assert.deepEqual(parseReply(JSON.stringify(reply), ['coffee'], text), reply);
  for (const patch of [
    {learnedWords: []}, {locked: ['tea']}, {mastery: 500}, {practiced: true}, {settings: {pinyin: false}},
    {newly_learned_words: [{...capture, english: 'tea'}]},
    {newly_learned_words: [{...capture, mandarin_usage_count: 500}]},
    {newly_learned_words: [{...capture, entry_type: 'harvested_chunk'}]}
  ]) {
    assert.throws(() => parseReply(JSON.stringify({...reply, ...patch}), ['coffee'], text), /invalid reply/i);
  }
});

test('[LRN-02] only a genuine correction earns practice credit, once, without rewriting notebook entries', () => {
  const text = correction.user_original;
  const parsed = parseReply(JSON.stringify({...reply, newly_learned_words: [], grammar_correction: correction}), [], text);
  const before = {...emptyProgress(), turns: [{text, reply: parsed, gain: 0, bonus: 0}], learnedWords: [removed]};
  const snapshot = structuredClone(before);
  assert.deepEqual(completeCorrectionDrill(before, 0, text), snapshot);
  const completed = completeCorrectionDrill(before, 0, correction.corrected_hanzi);
  assert.equal(completed.affection, 1);
  assert.equal(completed.turns[0].practiced, true);
  assert.deepEqual(completed, {...snapshot, affection: 1, turns: [{...snapshot.turns[0], practiced: true}]});
  assert.deepEqual(completeCorrectionDrill(completed, 0, correction.corrected_hanzi), completed);
  assert.deepEqual(before, snapshot);
});
