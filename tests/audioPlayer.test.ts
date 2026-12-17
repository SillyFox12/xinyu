import {test} from 'vitest';
import assert from 'node:assert/strict';
import {createShuffledQueue,calculateEffectiveVolume} from '../lib/audioQueue';

const tracks=Array.from({length:7},(_,i)=>'/sfx/track-'+i+'.mp3');

test('each shuffled cycle plays seven distinct tracks without modifying the input',()=>{
 const source=[...tracks];
 const queue=createShuffledQueue(source);
 assert.notEqual(queue,source);
 assert.deepEqual(source,tracks);
 assert.equal(queue.length,7);
 assert.equal(new Set(queue).size,7);
 assert.deepEqual([...queue].sort(),tracks);
});

test('cycle boundaries never repeat the previous song when there is a choice',()=>{
 let previous=tracks[0];
 for(let cycle=0;cycle<100;cycle++){
  const queue=createShuffledQueue(tracks,previous);
  assert.notEqual(queue[0],previous);
  assert.deepEqual([...queue].sort(),tracks);
  previous=queue[6];
 }
 assert.deepEqual(createShuffledQueue([]),[]);
 assert.deepEqual(createShuffledQueue(['solo'],'solo'),['solo']);
 assert.deepEqual(createShuffledQueue(['a','b'],'a'),['b','a']);
});

test('mute takes priority over normal playback and ducking',()=>{
 for(const speaking of [true,false]){
  assert.equal(calculateEffectiveVolume(0.75,true,speaking),0);
 }
});

test('music volume clamps to the 0–1 range before ducking',()=>{
 assert.equal(calculateEffectiveVolume(0.35,false,false),0.35);
 assert.equal(calculateEffectiveVolume(-0.1,false,false),0);
 assert.equal(calculateEffectiveVolume(1.5,false,false),1);
 assert.equal(calculateEffectiveVolume(1.5,false,true),0.25);
});

test('Mandarin playback ducks music to one quarter and restores the original level',()=>{
 for(const base of [0,0.35,0.8,1]){
  assert.equal(calculateEffectiveVolume(base,false,true),base*0.25);
  assert.equal(calculateEffectiveVolume(base,false,false),base);
 }
});
