import {test} from 'vitest';
import assert from 'node:assert/strict';
import {handleChat, parseReply} from '../lib/chat';
import {validateCorrectionDrill, completeCorrectionDrill, emptyProgress} from '../lib/gameEngine';
import {questIds} from '../data/characters';
import {correction, reply} from './fixture';

const {grammar_correction: natural, ...plain} = reply;
const corrected = {...plain, newly_learned_words: [], grammar_correction: correction};
const original = correction.user_original;

test('/api/chat parses a correction and requests only genuine Mandarin fixes', async () => {
  const req = new Request('http://localhost/api/chat', {method:'POST',body:JSON.stringify({
    id:'lin', text:original, history:[], quests:[], affection:0, locked:[]
  })});
  let prompt = '';
  const res = await handleChat(req, 'test-key', async (_, init) => {
    prompt = JSON.parse(String(init?.body)).messages[0].content;
    return Response.json({choices:[{message:{content:JSON.stringify(corrected)}}]});
  });
  assert.equal(res.status,200);
  assert.deepEqual((await res.json()).grammar_correction,correction);
  assert.match(prompt,/grammar_correction/);
  assert.match(prompt,/Chinglish/i);
  assert.doesNotMatch(prompt,/grammar_feedback/);
});

test('omitted, legacy and false corrections normalize to a safe natural response', () => {
  for (const patch of [{}, {grammar_feedback:'Nice!'}, {grammar_correction:{has_error:false}},
    {grammar_correction:{...correction,has_error:false}}]) {
    const result = parseReply(JSON.stringify({...plain,...patch}),['coffee'],natural.user_original);
    assert.deepEqual(result.grammar_correction,natural);
    assert.ok(!('grammar_feedback' in result));
  }
});

test('reject malformed tips and explanations over two sentences', () => {
  for (const patch of [{error_type:'none'}, {error_type:'spelling'}, {has_error:'yes'},
    {corrected_hanzi:''}, {corrected_pinyin:1}, {user_original:'另一句话'},
    {short_explanation:'One. Two. Three.'}, {extra:true}]) {
    assert.throws(()=>parseReply(JSON.stringify({...corrected,grammar_correction:{...correction,...patch}}),[],original));
  }
});

test('retry compares the whole sentence ignoring only punctuation and whitespace', () => {
  const target = correction.corrected_hanzi;
  assert.equal(validateCorrectionDrill(target,target),true);
  assert.equal(validateCorrectionDrill(' 我 很，喜欢\n喝、咖啡？！',target+'。'),true);
  assert.equal(validateCorrectionDrill(original,target),false);
  assert.equal(validateCorrectionDrill('我很喜欢喝茶。',target),false);
  assert.equal(validateCorrectionDrill('。',' '),false);
});

test('a correct retry advances milestones once and does not reapply phrase bonuses', () => {
  const turn = {text:original,reply:parseReply(JSON.stringify(corrected),[],original),gain:9,bonus:3};
  const before = {...emptyProgress(),affection:24,quests:[...questIds],turns:[turn,turn]};
  assert.equal(completeCorrectionDrill(before,0,original),before);
  const after = completeCorrectionDrill(before,0,correction.corrected_hanzi+'。');
  assert.equal(before.affection,24);
  assert.equal(after.affection,25);
  assert.deepEqual(after.gallery,[25]);
  assert.equal(after.turns[0].practiced,true);
  assert.equal(completeCorrectionDrill(after,0,correction.corrected_hanzi),after);
  assert.equal(completeCorrectionDrill(after,1,correction.corrected_hanzi).affection,26);
  assert.equal(completeCorrectionDrill({...before,affection:29},0,correction.corrected_hanzi).stage,2);
  assert.equal(completeCorrectionDrill({...before,affection:100},0,correction.corrected_hanzi).affection,100);
});
