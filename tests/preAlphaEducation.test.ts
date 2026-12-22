import {test} from 'vitest';
import assert from 'node:assert/strict';
import {characters} from '../data/characters';
import {applyAction, tokens, validate} from '../lib/gameEngine';
import {parseReply} from '../lib/chat';
import {practice} from '../lib/practice';
import {fresh} from '../lib/saveGame';
import {proposal} from './alpha6Harness';
import {physics, withExample} from './betaHarness';
import {dataset, examples, progression, rubric, type Category} from './fixtures/preAlphaMandarin';
import {evaluation, sampleRun} from './preAlphaHarness';

test('[EDU-01] 190 distinct, versioned review prompts with the agreed category counts and metadata', () => {
  assert.equal(dataset.source, 'synthetic');
  assert.equal(dataset.version, 'mandarin-1');
  assert.equal(examples.length, 190);
  assert.equal(new Set(examples.map(c => c.id)).size, 190);
  assert.equal(new Set(examples.map(c => JSON.stringify([c.partner,c.context,c.input,c.selection]))).size, 190);
  const counts = Object.keys(rubric).map(category => examples.filter(c => c.category === category).length);
  assert.deepEqual(counts, [30,30,25,20,20,20,15,15,15]);
  assert.deepEqual(Object.values(rubric).map(([,floor]) => floor), [29,27,24,19,19,19,14,15,14]);
  for (const c of examples) {
    assert.match(c.id, /^[A-Z]\d{2}$/);
    assert.ok(c.accept.length >= 1 && !c.accept.includes(c.reject), c.id);
    for (const field of [c.partner,c.level,c.context,c.input,c.expected,...c.accept,c.reject])
      assert.ok(field.trim(), c.id);
    if (c.selection) assert.ok(c.input.includes(c.selection), c.id);
    if (c.category === 'correction') assert.ok(!c.accept.includes(c.input), c.id);
    if (c.category === 'natural') assert.deepEqual(tokens(c.input), [], c.id);
    if (c.partner !== 'chen') {
      const partner = characters.find(p => p.id === c.partner);
      assert.ok(partner, c.id);
      assert.equal(partner.level, c.level, c.id);
      assert.ok(validate(c.input, partner, []).valid, c.id);
    }
  }
});

// Synthetic responses exercise the parser and game invariants only. Actual
// teaching quality requires independent review of the candidate's real output.
test('[EDU-02] all mixed-language cases capture once, reject missing translations and lock only English', () => {
  const lin = characters.find(c => c.id === 'lin')!;
  const terms = examples.filter(c => c.category === 'mixing' || c.category === 'capture');
  assert.equal(terms.length, 45);
  for (const c of terms) {
    const english = tokens(c.input);
    assert.equal(new Set(english).size, 1, c.id);
    const base = proposal(c.input);
    const capture = {english: english[0], hanzi: c.expected, pinyin: c.pinyin, context_note: 'Synthetic example',
      source_sentence_hanzi: c.input.replace(/[a-z]+/gi, c.expected), source_sentence_pinyin: c.pinyin};
    const parse = (words: typeof capture[]) => parseReply(JSON.stringify({...base, newly_learned_words: words}),
      english,c.input);
    assert.throws(() => parse([]), c.id);
    assert.throws(() => parse([capture,capture]), c.id);
    const reply = parse([capture]);
    const {game} = applyAction(fresh(characters), lin, {type:'turn', id:c.id, at:'2026-12-22T12:00:00Z',
      text:c.input, reply});
    assert.equal(game.learnedWords.length, 1, c.id);
    assert.equal(game.learnedWords[0].hanzi, c.expected, c.id);
    assert.equal(validate(c.input, lin, game.learnedWords).valid, false, c.id);
    assert.equal(validate(capture.source_sentence_hanzi, lin, game.learnedWords).valid, true, c.id);
  }
});

test('[EDU-02] all 15 progression cases replay against the shipped Physics pack without duplicate rewards', () =>
  withExample(physics, async registry => {
    const roster = registry.roster(registry.packIds[0]);
    const chen = roster.find(c => c.id === 'chen')!;
    for (const [id, prior, input, earned, reputation] of progression) {
      let game = fresh(roster);
      for (const [i,text] of [...prior,input].entries()) {
        const reply = practice(text,chen,game.stories.chen,game.unlocks);
        const action = {type:'turn' as const,id:id + '-' + i,at:'2026-12-22T12:00:00Z',text,reply};
        game = applyAction(game,chen,action).game;
        assert.deepEqual(applyAction(game,chen,action), {game,messages:[]}, id);
      }
      const story = game.stories.chen;
      assert.deepEqual([...story.quests].sort(), [...earned].sort(), id);
      assert.equal(story.affection, reputation, id);
      assert.equal(game.variables['lab-access'], earned.includes('entry'), id);
      assert.equal(game.unlocks.includes('lab-partner'), earned.includes('join'), id);
      const offer = earned.includes('experiment') && earned.includes('entry') && reputation >= 50;
      assert.equal(game.unlocks.includes('research-offer'), offer, id);
      assert.equal(story.stage, offer ? 2 : 1, id);
    }
  }));

// These cases exercise scoring with invented adjudications. No run here can
// stand in for EDU-01 reference approval or a human-reviewed live benchmark.
test('[EDU-03] count first and final validity once per case, without selecting the best attempt', async () => {
  const score = await evaluation('score');
  const run = sampleRun();
  const bad = {valid:false,correct:false};
  run.grades[0].attempts.unshift(bad);
  run.grades[1].attempts.push(bad);
  const report = score(run);
  assert.equal(report.firstValid, 189);
  assert.equal(report.finalValid, 189);
  assert.equal(report.correct.natural, 29);
  const duplicate = sampleRun();
  duplicate.grades.push({...duplicate.grades[0]});
  assert.equal(score(duplicate).passed, false, 'Duplicate final grades cannot be cherry-picked');
});

test('[EDU-03/04] missing and unusable outcomes count against the full 190 including at 187 and 186', async () => {
  const score = await evaluation('score');
  const run = sampleRun();
  run.grades = run.grades.filter(g => g.id !== 'G01');
  run.grades.find(g => g.id === 'D01')!.attempts = [];
  run.grades.find(g => g.id === 'P01')!.attempts = [{valid:false,correct:true}];
  const report = score(run);
  assert.equal(report.finalValid, 187);
  assert.equal(report.correct.correction, 29);
  assert.equal(report.correct.meaning, 19);
  assert.equal(report.correct.reading, 19);
  assert.equal(report.passed, true);
  run.grades = run.grades.filter(g => g.id !== 'G02');
  assert.equal(score(run).finalValid, 186);
  assert.equal(score(run).passed, false, 'Every category still meets its own floor');
});

test('[EDU-04] enforce every category floor independently even with 190 well-formed replies', async () => {
  const score = await evaluation('score');
  for (const category of Object.keys(rubric) as Category[]) {
    const run = sampleRun();
    const [total,floor] = rubric[category];
    const ids = new Set(examples.filter(c => c.category === category).map(c => c.id));
    const rows = run.grades.filter(g => ids.has(g.id));
    for (const row of rows.slice(0,total-floor)) row.attempts[0].correct = false;
    assert.equal(score(run).passed, true, category + ' at floor');
    rows[total-floor].attempts[0].correct = false;
    assert.equal(score(run).passed, false, category + ' below floor');
  }
});

test('[EDU-01/04] critical incidents or absent human sign-off veto otherwise perfect scores', async () => {
  const score = await evaluation('score');
  assert.equal(score(sampleRun()).passed, true);
  for (const critical of ['teaching','privacy','reward'] as const) {
    const run = sampleRun();
    run.grades[0].critical = critical;
    assert.equal(score(run).passed, false, critical);
  }
  for (const key of ['referenceReview','resultReview'] as const) {
    for (const status of ['pending','model'] as const) {
      const run = sampleRun();
      run[key] = status;
      assert.equal(score(run).passed, false, key);
    }
  }
});

test('[EDU-05] model, route, pricing, prompt, context, dataset or rubric changes invalidate a prior pass', async () => {
  const score = await evaluation('score');
  const run = sampleRun();
  assert.equal(score({...run,costApproved:false}).passed, false);
  for (const field of Object.keys(run.candidate)) {
    const candidate = {...run.candidate,[field]:'changed'};
    assert.equal(score({...run,candidate}).passed, false, field);
  }
});
