import {test} from 'vitest';
import assert from 'node:assert/strict';
import {characters, milestones, questIds} from '../data/characters';
import {advance, emptyProgress, stageFor, validate} from '../lib/gameEngine';
import {parseReply} from '../lib/chat';
import save from './fixtures/xinyu.game.v1.json' with {type: 'json'};

const classicQuests = [
  'identity_anchoring', 'preferences_feelings', 'time_planning', 'environment_now', 'discourse_glue'
] as const;
const gallery = [25, 50, 75, 100];

test('[BASE-01] Classic partners enforce their original English limits', () => {
  const expected = {lin: ['Lin Xiaoyu', 3], su: ['Su Fei', 2], ye: ['Ye Lan', 1]} as const;
  assert.deepEqual(characters.map(c => c.id).sort(), Object.keys(expected).sort());
  for (const c of characters) {
    const [name, limit] = expected[c.id];
    assert.equal(c.name, name);
    assert.equal(c.max_english_words, limit, c.id);
    assert.equal(validate('tea '.repeat(limit), c, []).valid, true, c.id);
    assert.equal(validate('tea '.repeat(limit + 1), c, []).valid, false, c.id);
  }
});

test('[BASE-01] every Classic quest is mandatory even at 100 points, with stages at 30 and 65', () => {
  assert.deepEqual([...questIds].sort(), [...classicQuests].sort());
  for (const missing of classicQuests) {
    const remaining = classicQuests.filter(q => q !== missing);
    assert.equal(stageFor(100, [...remaining, remaining[0]]), 1, 'Missing ' + missing);
  }
  for (const [score, stage] of [[29, 1], [30, 2], [64, 2], [65, 3]]) {
    assert.equal(stageFor(score, classicQuests), stage, 'Score ' + score);
  }
});

test('[BASE-01] Classic gallery awards each milestone at its exact boundary and retains it', () => {
  assert.deepEqual(milestones, gallery);
  let progress = emptyProgress();
  for (let score = 1; score <= 100; score++) {
    progress = advance(progress, '好', 1, []);
    assert.equal(progress.affection, score);
    assert.deepEqual(progress.gallery, gallery.filter(m => m <= score), 'Score ' + score);
  }
  assert.deepEqual(advance(progress, '好', -5, []).gallery, gallery);
});

// This frozen JSON is the value of xinyu.game.v1, independent of the current save writer.
// Keep these expected values for the later migration checks. No new save format is used here.
test('[BASE-02] legacy fixture retains the selected partner, preferences and separate stories', () => {
  const {stories, learnedWords, ...preferences} = save;
  assert.deepEqual(preferences, {id: 'su', bgmVolume: 0.62, bgmMuted: true, pinyin: false, highlightChunks: false});
  assert.deepEqual(Object.keys(stories).sort(), ['lin', 'su', 'ye']);
  const summary = ({turns, ...state}: typeof stories.lin | typeof stories.su | typeof stories.ye) =>
    ({...state, messages: turns.map(t => t.text)});
  assert.deepEqual(summary(stories.lin), {
    affection: 28, stage: 1, quests: ['identity_anchoring', 'preferences_feelings'],
    gallery: [25], seen: [], messages: ['我叫小安。', '我喜欢喝coffee。', '我喜欢很喝咖啡。']
  });
  assert.deepEqual(summary(stories.su), {
    affection: 9, stage: 1, quests: ['time_planning'], gallery: [], seen: [], messages: ['周末有空吗？']
  });
  assert.deepEqual(summary(stories.ye), {affection: 0, stage: 1, quests: [], gallery: [], seen: [], messages: []});
});

test('[BASE-02] legacy conversations contain valid replies and one already rewarded correction', () => {
  for (const story of Object.values(save.stories)) {
    let points = 0;
    for (const turn of story.turns) {
      const expected = turn.text.includes('coffee') ? ['coffee'] : [];
      assert.deepEqual(parseReply(JSON.stringify(turn.reply), expected, turn.text), turn.reply);
      points += turn.gain + Number('practiced' in turn && turn.practiced === true);
    }
    assert.equal(points, story.affection);
  }
  const corrected = save.stories.lin.turns[2];
  assert.equal(corrected.practiced, true);
  assert.equal(corrected.reply.grammar_correction.error_type, 'word_order');
  assert.equal(corrected.reply.grammar_correction.corrected_hanzi, '我很喜欢喝咖啡。');
  assert.equal(save.stories.su.turns[0].reply.character_reply_hanzi, '周六下午可以。');
});

test('[BASE-02] legacy notebook preserves the exported word lock and unexported harvested phrase', () => {
  const [word, phrase] = save.learnedWords;
  assert.equal(save.learnedWords.length, 2);
  assert.deepEqual(word, {
    ...save.stories.lin.turns[1].reply.newly_learned_words[0],
    id: 'coffee', english: 'coffee', hanzi: '咖啡', entry_type: 'chinglish_lock',
    learned_at: '2026-12-14T10:00:00.000Z', character_name: 'Lin Xiaoyu',
    mandarin_usage_count: 1, exported_to_anki: true
  });
  assert.deepEqual(phrase, {
    id: 'chunk:说实话', entry_type: 'harvested_chunk', hanzi: '说实话', pinyin: 'shuō shíhuà',
    english: 'to be honest', context_note: 'Introduce a candid opinion.',
    source_sentence_hanzi: '说实话，我也喜欢。', source_sentence_pinyin: 'Shuō shíhuà, wǒ yě xǐhuan.',
    image_url: '/sprites/lin/25.svg', character_name: 'Lin Xiaoyu',
    learned_at: '2026-12-14T10:01:00.000Z', mandarin_usage_count: 0, exported_to_anki: false
  });
});
