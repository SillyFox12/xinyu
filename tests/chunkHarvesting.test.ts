import {test} from 'vitest';
import assert from 'node:assert/strict';
import {characters} from '../data/characters';
import {prepareChunkSelection, isDuplicateChunk, segmentKnownChunks, harvestChunk,
  updateWords, validate, type LearnedEntry} from '../lib/gameEngine';
import {formatCard, selectWords, markExported, tsv} from '../lib/ankiExport';
import {word} from './fixture';

const sentence = '说实话，我觉得你很有意思。';
const definition = {hanzi:'说实话', pinyin:'shuō shíhuà', english_meaning:'honestly',
  usage_note:'Introduce a candid opinion.'};
const source = {source_sentence_hanzi:sentence,source_sentence_pinyin:'Shuō shíhuà, wǒ juéde nǐ hěn yǒu yìsi.',
  character_name:'Lin Xiaoyu',image_url:'/sprites/lin/25.svg'};
const chunk = () => harvestChunk(definition,source,'2026-12-13');
const entry = (hanzi:string,n:number):LearnedEntry => ({...word, hanzi, mandarin_usage_count:n});

test('trim only boundary punctuation, preserve the phrase and require 1–15 Chinese-containing characters',()=>{
  assert.equal(prepareChunkSelection(' 。，说实话！？、 '),'说实话');
  assert.equal(prepareChunkSelection('真的，吗？'),'真的，吗');
  for (const s of ['', '！？、 ', 'abc 123', '好'.repeat(16)]) assert.equal(prepareChunkSelection(s),null);
  assert.equal(prepareChunkSelection('好'.repeat(15)),'好'.repeat(15));
});

test('deduplicate across legacy words and chunks, but allow a distinct substring',()=>{
  const items=[word,chunk()];
  assert.ok(isDuplicateChunk('咖啡',items));
  assert.ok(isDuplicateChunk('说实话',items));
  assert.ok(!isDuplicateChunk('实话',items));
});

test('longest match wins, even when a shorter prefix or suffix is mastered',()=>{
  const prefix=entry('有',3), suffix=entry('意思',4), long=entry('有意思',2);
  assert.deepEqual(segmentKnownChunks(sentence,[prefix,suffix,long]),[
    {text:'说实话，我觉得你很',status:'unknown'},
    {text:'有意思',entry:long,status:'learning'},
    {text:'。',status:'unknown'}
  ]);
  const learned=entry('意思',3);
  assert.deepEqual(segmentKnownChunks('意思意思！',[learned]),[
    {text:'意思',entry:learned,status:'mastered'},
    {text:'意思',entry:learned,status:'mastered'},
    {text:'！',status:'unknown'}
  ]);
  assert.deepEqual(segmentKnownChunks('',[learned]),[]);
  assert.deepEqual(segmentKnownChunks(sentence,[]),[{text:sentence,status:'unknown'}]);
});

test('a harvested meaning never locks English or prevents a later Chinglish capture',()=>{
  const c=chunk();
  assert.equal(c.entry_type,'harvested_chunk');
  assert.equal(c.image_url,source.image_url);
  assert.equal(c.english,'honestly');
  assert.equal(c.context_note,definition.usage_note);
  assert.equal(c.source_sentence_hanzi,sentence);
  assert.equal(c.mandarin_usage_count,0);
  assert.ok(validate('Honestly',characters[0],[c]).valid);
  assert.ok(!validate('COFFEE',characters[1],[word]).valid);
  const both=updateWords([c],'honestly',[{...word,english:'honestly'}],'Su Fei','now');
  assert.equal(both.length,2);
  assert.equal(both[1].entry_type,'chinglish_lock');
  assert.ok(!validate('Honestly',characters[0],both).valid);
  let notebook=[c];
  for(let i=1;i<=3;i++) {
    notebook=updateWords(notebook,'说实话，说实话。',[],'Ye Lan','now');
    assert.equal(notebook[0].mandarin_usage_count,i);
    assert.equal(segmentKnownChunks(sentence,notebook)[0].status,i===3?'mastered':'learning');
  }
});

test('audio and a portable scene image are mapped to the chunk card, without broken TSV media',()=>{
  const c=chunk();
  const card=formatCard(c);
  assert.match(card.file,/^xinyu-chunk-[a-z0-9-]+\.mp3$/);
  assert.ok(card.front.includes('[sound:'+card.file+']'));
  assert.ok(card.front.includes(sentence));
  assert.equal(card.image?.url,source.image_url);
  assert.ok(card.back.includes('<img src="'+card.image?.file+'"'));
  for(const field of [c.english,c.pinyin,c.context_note,c.source_sentence_pinyin])assert.ok(card.back.includes(field));
  assert.doesNotMatch(tsv([c]),/<img|\[sound:/);
  assert.deepEqual(selectWords(markExported([word,c],[c]),true),[word]);
  assert.throws(()=>formatCard({...c,image_url:'/sprites/lin/../../secret'}));
});
