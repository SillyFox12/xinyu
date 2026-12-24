import {expect,test} from 'vitest';
import {characters} from '../data/characters';
import {applyAction,mastered,validate} from '../lib/gameEngine';
import {fresh} from '../lib/saveGame';
import {practice} from '../lib/practice';
import {capture} from './fixture';
import {analytics,day,exchange,landing,midnight,three,visit} from './onlineAlpha4AnalyticsHarness';

const mixed = '我喜欢喝 coffee。', mandarin = '我喜欢喝咖啡。';
const shown = {kind:'capture',at:landing,text:mixed,term:capture,displayed:true};
const reuse = (at:number,source='typed',text=mandarin)=>({kind:'turn',at,source,text,accepted:true});
const local = (observations:unknown[],consent=true)=>analytics(consent,[],{
  local:{cohort:3,pack:three.pack,observations}
});
function counts(...observations:unknown[]) {
  const {events} = local(observations);
  expect(events,'Emit one aggregate for the batch of local observations').toHaveLength(1);
  return events[0];
}

test('[LRN-01] a meaning-bearing exposure is distinct from demonstrated recognition',()=>{
  const hidden = {...shown,displayed:false};
  const noMeaning = {...shown,term:{...capture,english:''}};
  expect(counts(hidden,noMeaning,shown,{...shown,at:landing+1})).toMatchObject({
    exposures:1,recognition:null,eligiblePairs:1,immediate:0
  });
  const evidence = {kind:'recognition',at:landing+1000,term:capture,source:'task',correct:true};
  expect(counts(shown,evidence)).toMatchObject({exposures:1,recognition:1});
  expect(counts(shown,{...evidence,correct:false})).toMatchObject({recognition:0});
});

test('[LRN-01] hidden terms and terms shown without meanings cannot inflate exposure',()=>{
  const tea = {...capture,english:'tea',hanzi:'茶'};
  const milk = {...capture,english:'',hanzi:'牛奶'};
  expect(counts(shown,{...shown,term:tea,displayed:false},{...shown,term:milk})).toMatchObject({exposures:1});
});

test('[LRN-02] matching the capture itself, an earlier message or a rejected turn earns no recall',()=>{
  expect(counts(reuse(landing-1),{...shown,text:mandarin},{...reuse(landing+1),accepted:false},
    reuse(landing+2,'typed','我喜欢喝茶。'))).toMatchObject({eligiblePairs:1,immediate:0,delayed:0});
});

test('[LRN-02] one learner-word pair counts once per window, even across the UTC year boundary',()=>{
  expect(counts(shown,reuse(landing+1000,'typed','咖啡，咖啡！'),reuse(midnight-1),
    reuse(midnight),reuse(midnight+1),reuse(landing+7*day),reuse(landing+8*day)))
    .toMatchObject({eligiblePairs:1,immediate:1,delayed:1,week:1,missingFollowUp:0});
});

test('[LRN-02] two different captured words reused in one authored message count as two pairs',()=>{
  const tea = {...shown,at:landing+1,text:'我喝 tea。',term:{...capture,english:'tea',hanzi:'茶',
    pinyin:'chá',source_sentence_hanzi:'我喝茶。',source_sentence_pinyin:'Wǒ hē chá.'}};
  expect(counts(shown,tea,reuse(landing+2,'typed','咖啡和茶都好喝。'))).toMatchObject({eligiblePairs:2,immediate:2});
});

test('[LRN-02] the session ends at 30 minutes of inactivity, not 30 minutes after capture',()=>{
  const idle = 30*60_000;
  const at = landing-12*60*60_000;
  const term = {...shown,at};
  expect(counts(term,reuse(at+idle-1))).toMatchObject({immediate:1});
  expect(counts(term,reuse(at+idle))).toMatchObject({immediate:0,delayed:0});
  expect(counts(term,reuse(at+idle-1,'typed','你好！'),reuse(at+idle+1))).toMatchObject({immediate:1});
});

test('[LRN-02] delayed recall starts at UTC midnight, week recall needs seven full elapsed days',()=>{
  for (const [at,delayed,week] of [
    [midnight-1,0,0],[midnight,1,0],[landing+7*day-1,1,0],[landing+7*day,1,1]
  ]) expect(counts(shown,reuse(at))).toMatchObject({delayed,week});
});

for (const source of ['drill','hint','suggested_reply','automatic_insertion','paste','uncertain']) {
  test('[LRN-03] '+source+' does not count as independent recall in any window',()=>{
    const attempts = [shown,reuse(landing+1,source),reuse(midnight,source),reuse(landing+7*day,source)];
    expect(counts(...attempts)).toMatchObject({immediate:0,delayed:0,week:0});
    if (source==='uncertain') expect(counts(shown,reuse(landing+1,source))).toMatchObject({uncertain:1});
    // An assisted match must not consume the learner's first real recall.
    expect(counts(shown,reuse(landing+1,source),reuse(landing+2))).toMatchObject({immediate:1});
  });
}

test('[LRN-04] distinguish missing follow-up from an opportunity with no match',()=>{
  expect(counts(shown)).toMatchObject({eligiblePairs:1,opportunities:0,missingFollowUp:1});
  expect(counts(shown,reuse(midnight,'typed','我想喝水。')))
    .toMatchObject({eligiblePairs:1,opportunities:1,missingFollowUp:0,delayed:0});
});

test('[LRN-04] transmit only consented aggregate counts, never prompts, terms or per-word identifiers',()=>{
  const observations = [{...shown,text:mixed+'私密草稿871'},reuse(landing+1),reuse(midnight+1)];
  expect(local(observations,false).events).toEqual([]);
  const event = counts(...observations);
  expect(event).toEqual({name:'learning',cohort:3,pack:three.pack,exposures:1,recognition:null,
    eligiblePairs:1,opportunities:expect.any(Number),immediate:1,delayed:1,week:0,uncertain:0,missingFollowUp:0});
  expect(JSON.stringify(event)).not.toMatch(/coffee|咖啡|kāfēi|私密草稿871|我喜欢喝/);
  expect(local(observations,false).events).toEqual([]);
});

test('[TRY-03/LRN-04] accept safe cohort events once and reject raw player content at the emission boundary',()=>{
  const safe = [visit(three),exchange(three,landing+1000)];
  const raw = '我喜欢喝 coffee。私密内容765';
  const dirty = [{text:raw},{draft:raw},{reply:{content:raw}},{notebook:[capture]},
    {metadata:{history:[{content:raw}]}},{pack:raw},{participantId:raw},{mode:raw},
    {turnId:raw},{cohort:raw},{id:raw},{sessionId:raw},{name:raw}];
  const input = dirty.map(fields=>({...exchange(three,landing+2000),...fields}));
  const result = analytics(true,[...input,...safe,...safe]);
  expect(JSON.stringify(result)).not.toContain(raw);
  expect(result.events).toEqual(safe);
  expect(analytics(false,safe).events).toEqual([]);
});

test('[LRN-04/TRY-02] declining measurement preserves Lin’s capture, English lock, Mandarin practice and mastery',()=>{
  function play(consent:boolean) {
    const lin = characters[0];
    let game = fresh(characters);
    const observations = [];
    for (const [i,text] of [mixed,mandarin,mandarin,mandarin].entries()) {
      const at = landing+i*1000;
      const reply = practice(text,lin,game.stories.lin);
      game = applyAction(game,lin,{type:'turn',text,reply,id:'turn-'+i,at:new Date(at).toISOString()}).game;
      if (!i) {
        expect(game.learnedWords).toMatchObject([{hanzi:'咖啡',english:'coffee',pinyin:'kāfēi'}]);
        expect(validate(mixed,lin,game.learnedWords).valid).toBe(false);
      }
      observations.push(i?reuse(at):{...shown,term:reply.newly_learned_words[0]});
      if (!consent) expect(local(observations,false).events).toEqual([]);
    }
    expect(game.stories.lin.turns).toHaveLength(4);
    expect(mastered(game.learnedWords[0])).toBe(true);
    return {game,events:local(observations,consent).events};
  }
  const declined = play(false), optedIn = play(true);
  expect(declined.events).toEqual([]);
  expect(declined.game).toEqual(optedIn.game);
  expect(optedIn.events).toMatchObject([{immediate:1,eligiblePairs:1}]);
});
