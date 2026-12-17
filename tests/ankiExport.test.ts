import {test} from 'vitest';
import assert from 'node:assert/strict';
import {selectWords,markExported,formatCard,tsv} from '../lib/ankiExport';
import {word} from './fixture';
test('new vs full filter, mark only the downloaded selection without mutation',()=>{
 const list=[word,{...word,id:'tea',exported_to_anki:true}];
 assert.deepEqual(selectWords(list,true),[word]);
 assert.deepEqual(selectWords(list,false),list);
 assert.ok(markExported(list,[word]).every(w=>w.exported_to_anki));
 assert.equal(word.exported_to_anki,false);
 assert.deepEqual(markExported(list,[]),list);
});
test('card layout, source, media, escaping and two-field fallback',()=>{
 const {front,back}=formatCard({...word,context_note:'喝 <drinks>'});
 for(const part of ['咖啡',word.source_sentence_hanzi,'[sound:xinyu-coffee.mp3]'])assert.ok(front.includes(part));
 for(const part of [word.pinyin,word.english,'&lt;drinks&gt;',word.source_sentence_pinyin])assert.ok(back.includes(part));
 assert.ok(!tsv([word]).includes('[sound:'));
 assert.equal(tsv([word]).trim().split('\n').at(-1)?.split('\t').length,2);
});
