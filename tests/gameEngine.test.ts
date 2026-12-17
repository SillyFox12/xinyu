import {test} from 'vitest';
import assert from 'node:assert/strict';
import {tokens,validate,updateWords,mastered,stageFor,advance,emptyProgress} from '../lib/gameEngine';
import {characters,questIds} from '../data/characters';
import {word,capture} from './fixture';
import {practice} from '../lib/practice';
import {parseReply} from '../lib/chat';

test('scripted practice obeys the chat contract and requires all domains',()=>{
 const c=characters[0];
 let p=emptyProgress();
 for(const text of ['我叫小林。','我喜欢喝coffee。','周末有空吗？','这里真漂亮！','真的吗？']){
  const raw=practice(text,c,p);
  const turn=parseReply(JSON.stringify(raw),tokens(text));
  if(text.includes('coffee'))assert.equal(turn.newly_learned_words[0].source_sentence_hanzi,'我喜欢喝咖啡。');
  assert.equal(p.stage,1);
  p=advance(p,text,turn.affection_delta,turn.completed_micro_quests);
 }
 assert.equal(p.stage,2);
 assert.throws(()=>practice('unknownword',c,p));
 assert.ok(practice('亲我',c,emptyProgress()).affection_delta<0);
});

test('count ASCII runs, including repeats, in mixed script',()=>{
 assert.deepEqual(tokens("我喝2cups，Tea! tea...你好23"),['cups','tea','tea']);
 assert.equal(tokens("几点？12:00").length,0);
});
test('each character has a hard limit',()=>{
 for(const c of characters) {
  assert.ok(validate('hi '.repeat(c.max_english_words),c,[]).valid);
  assert.ok(!validate('hi '.repeat(c.max_english_words+1),c,[]).valid);
  assert.ok(!validate('  ',c,[]).valid);
 }
});
test('permanent lock applies to whole words across all characters',()=>{
 for(const c of characters){
  const check=validate('要CoFfEe!',c,[word]);
  assert.equal(check.valid,false);
  assert.equal(check.locked[0].hanzi,'咖啡');
  assert.ok(validate('coffees',c,[word]).valid);
 }
});
test('capture starts at zero and three later messages earn mastery, once per turn',()=>{
 let words=updateWords([], '咖啡 coffee',[capture],characters[0].name,'today');
 assert.equal(words[0].mandarin_usage_count,0);
 for(let n=1;n<=3;n++){
  words=updateWords(words,'咖啡咖啡',[],characters[1].name,'tomorrow');
  assert.equal(words[0].mandarin_usage_count,n);
  assert.equal(mastered(words[0]),n===3);
 }
});
test('both conditions gate Stage 2, even above 65',()=>{
 assert.equal(stageFor(29,questIds),1);
 assert.equal(stageFor(90,[...questIds.slice(1),questIds[1]]),1);
 assert.equal(stageFor(30,questIds),2);
 assert.equal(stageFor(64,questIds),2);
 assert.equal(stageFor(65,questIds),3);
});
test('phrase bonus once, bounded progress, permanent gallery unlocks',()=>{
 const progress=advance({...emptyProgress(),affection:14},'我喜欢，我喜欢！',8,[]);
 assert.equal(progress.affection,25);
 assert.deepEqual(advance(progress,'你好',-5,[]).gallery,[25]);
 assert.equal(advance({...progress,affection:99},'你好',10,[]).affection,100);
 assert.equal(advance(emptyProgress(),'你好',-5,[]).affection,0);
});
