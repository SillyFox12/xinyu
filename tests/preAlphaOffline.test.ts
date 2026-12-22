import {test} from 'vitest';
import assert from 'node:assert/strict';
import {characters} from '../data/characters';
import {POST as defineChunk} from '../app/api/define-chunk/route';
import {handleChat, type ChatTurnResponse} from '../lib/chat';
import {applyAction, validate} from '../lib/gameEngine';
import {definition, fresh, openSave, saveSession} from '../lib/saveGame';
import {practice} from '../lib/practice';
import {handleSpeech} from '../lib/speech';
import {tsv} from '../lib/ankiExport';
import {classic, classicId, classicRegistry} from './alpha3Harness';
import {storage} from './alpha4Harness';
import {chat, proposal} from './alpha6Harness';
import {physics, withExample} from './betaHarness';
import {correction, reply} from './fixture';
import {examples} from './fixtures/preAlphaMandarin';

const post = (body: object) => new Request('http://localhost/test', {method:'POST',body:JSON.stringify(body)});
const providerReply = (value: unknown) => Response.json({choices:[{message:{content:JSON.stringify(value)}}]});

// The chunk handler reads the process key and global fetch. Install a local
// substitute before invoking it, and surface attempts even if the handler
// catches the error. No real model, database or hosted account is involved.
async function isolated(run: () => Promise<void>, transport?: typeof fetch) {
  const original = globalThis.fetch;
  const oldKey = process.env.OPENROUTER_API_KEY;
  const oldModel = process.env.OPENROUTER_MODEL;
  const unexpected: string[] = [];
  try {
    globalThis.fetch = async (url, init) => {
      if (transport && String(url) === 'https://openrouter.ai/api/v1/chat/completions' &&
          new Headers(init?.headers).get('authorization') === 'Bearer synthetic-test-only')
        return transport(url, init);
      unexpected.push(String(url));
      throw Error('Network access is disabled in Pre-Alpha tests');
    };
    process.env.OPENROUTER_API_KEY = 'synthetic-test-only';
    process.env.OPENROUTER_MODEL = 'synthetic-model';
    await run();
    assert.deepEqual(unexpected, []);
  } finally {
    globalThis.fetch = original;
    if (oldKey === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = oldKey;
    if (oldModel === undefined) delete process.env.OPENROUTER_MODEL;
    else process.env.OPENROUTER_MODEL = oldModel;
  }
}

function request(id: string, text: string, length = 0) {
  const history = Array.from({length}, (_,i) => ({
    role: i%2 ? 'assistant' : 'user', content: '第' + (i+1) + '句。'
  }));
  return {id,packId:classicId,text,history,locked:[],quests:[],affection:0};
}

test('[ECO-01/COST-08] Classic short and maximum histories, corrections, mixing, and invalid boundaries', () =>
  isolated(async () => {
    const registry = await classicRegistry();
    for (const partner of classic) {
      for (const length of [0,16]) {
        const body = request(partner.id, correction.user_original, length);
        const answer = {...proposal(body.text), grammar_correction:correction};
        const {response,result,calls} = await chat(registry,body,answer);
        assert.equal(response.status,200);
        assert.equal(calls.length,1);
        assert.deepEqual(calls[0].slice(1,-1), body.history);
        assert.ok(calls[0][0].content.includes(partner.name));
        assert.deepEqual(result.grammar_correction,correction);
      }
    }
    const maximum = request('lin','茶'.repeat(500),16);
    assert.equal((await chat(registry,maximum,proposal(maximum.text))).response.status,200);
    for (const bad of [request('lin','茶'.repeat(501)), request('lin','你好',17),
      { ...request('lin','你好'),history:[{role:'assistant', content:'茶'.repeat(501)}] },
      { ...request('lin','我喜欢喝coffee。'),locked:['coffee'] }]) {
      const {calls,response} = await chat(registry,bad);
      assert.equal(response.status,400);
      assert.equal(calls.length,0);
    }
  }));

test('[ARC-01/02] bundled and registry Classic produce identical turns, corrected grammar, notebook and saves', () =>
  isolated(async () => {
    const registry = await classicRegistry();
    const play = async (bundled: boolean) => {
      const roster = bundled ? characters : registry.roster(classicId);
      const pack = definition(roster);
      const local = storage({});
      openSave(local.disk,[pack]);
      let game = fresh(roster);
      const lin = roster.find(c => c.id === 'lin')!;
      for (const [i,text] of [classic[0].input,correction.user_original].entries()) {
        const body = request('lin',text);
        const answer = i ? {...proposal(text),grammar_correction:correction} : reply;
        let requests = 0;
        const response = await handleChat(post({...body, affection:game.stories.lin.affection,
          quests:game.stories.lin.quests,locked:game.learnedWords.map(w => w.english)}),
          'synthetic-personal-key',async () => { requests++; return providerReply(answer); },
          bundled ? undefined : registry);
        assert.equal(response.status,200);
        assert.equal(requests,1);
        const parsed: ChatTurnResponse = await response.json();
        game = applyAction(game,lin,{type:'turn',id:'turn-'+i,at:'2026-12-22T12:00:00Z',text,reply:parsed}).game;
      }
      assert.equal(game.stories.lin.turns.length,2);
      assert.deepEqual(game.stories.lin.quests,['preferences_feelings']);
      assert.deepEqual(game.stories.lin.turns[1].reply.grammar_correction,correction);
      assert.equal(game.learnedWords[0].mandarin_usage_count,1);
      assert.equal(validate('coffee',lin,game.learnedWords).valid,false);
      saveSession(local.disk,pack,game);
      const view = openSave(storage(local.snapshot()).disk,[pack]);
      assert.deepEqual(view.packs[classicId].stories.lin,game.stories.lin);
      return {view,export:tsv(view.learnedWords)};
    };
    assert.deepEqual(await play(true),await play(false));
  }));

test('[ARC-03/ECO-01] Physics conversations use the isolated roster and reject absent partners before inference', () =>
  isolated(() => withExample(physics, async registry => {
    const [packId] = registry.packIds;
    const body = {...request('chen','我可以进门吗？'),packId,affection:38};
    const {calls,response,result} = await chat(registry,body,proposal(body.text,['entry','join']));
    assert.equal(response.status,200);
    assert.match(calls[0][0].content,/Professor Chen/);
    assert.doesNotMatch(calls[0][0].content,/Lin Xiaoyu|Join the research group/);
    assert.deepEqual(result.completed_micro_quests,['entry']);
    for (const bad of [{...body,id:'lin'}, {...body,packId:classicId}, {...body,packId:'missing'}]) {
      const denied = await chat(registry,bad);
      assert.equal(denied.response.status,400);
      assert.equal(denied.calls.length,0);
    }
  })));

// Verify delivery to the right partner, not the quality of a fabricated answer.
// Each grammar-error case deliberately receives a correction for another input.
test('[EDU-02] 90 dialogue prompts preserve the speaker and context and reject misattributed feedback', () =>
  isolated(() => withExample(physics, async lab => {
    const cafe = await classicRegistry();
    const cases = examples.filter(c => ['natural','correction','persona','ambiguous'].includes(c.category));
    assert.equal(cases.length,90);
    for (const c of cases) {
      const registry = c.partner === 'chen' ? lab : cafe;
      const packId = c.partner === 'chen' ? lab.packIds[0] : classicId;
      const partner = registry.resolve(packId,c.partner);
      assert.ok(partner,c.id);
      assert.equal(partner.level,c.level,c.id);
      const history = [{role:'assistant',content:c.context}];
      const body = {...request(c.partner,c.input),packId,history,affection:partner.score.initial};
      const wrongOriginal = c.category === 'correction';
      const answer = wrongOriginal ? {...proposal(c.input),grammar_correction:correction} : proposal(c.input);
      const {calls,response,result} = await chat(registry,body,answer);
      assert.equal(calls.length,1,c.id);
      assert.ok(calls[0][0].content.includes(partner.name),c.id);
      assert.deepEqual(calls[0].slice(1),[...history,{role:'user',content:c.input}],c.id);
      if (wrongOriginal) {
        assert.notEqual(c.input,correction.user_original,c.id);
        assert.equal(response.status,502,c.id);
        assert.ok(result.error && !result.grammar_correction,c.id);
      } else {
        assert.equal(response.status,200,c.id);
        assert.equal(result.grammar_correction.has_error,false,c.id);
        assert.equal(result.grammar_correction.user_original,c.input,c.id);
      }
    }
  })));

test('[ECO-01] repeated assistant replies have a bounded second attempt and a visible failure', () =>
  isolated(async () => {
    const registry = await classicRegistry();
    const previous = '别这么着急嘛，我们还不太熟呢！';
    const body = {...request('lin',classic[0].input),history:[{role:'assistant',content:previous}]};
    const duplicate = {...reply,character_reply_hanzi:previous};
    for (const second of [reply,duplicate]) {
      const {response,calls,result} = await chat(registry,body,duplicate,second);
      assert.equal(calls.length,2);
      assert.equal(response.status,second === reply ? 200 : 502);
      if (second === reply) assert.deepEqual(result,reply);
      else assert.ok(result.error && !result.newly_learned_words);
    }
  }));

test('[EDU-02/ECO-01] 40 phrase and tone cases preserve the selected span and sentence across the lookup route', async () => {
  const cases = examples.filter(c => c.selection);
  let index = 0;
  await isolated(async () => {
    assert.equal(cases.length,40);
    for (const c of cases) {
      const response = await defineChunk(post({chunk_hanzi:c.selection,full_sentence_hanzi:c.input}));
      assert.equal(response.status,200,c.id);
      const result = await response.json();
      assert.equal(result.hanzi,c.selection,c.id);
      assert.equal(c.category === 'reading' ? result.pinyin : result.english_meaning,c.expected,c.id);
    }
    assert.equal(index,40);
  },async (_, init) => {
    const c = cases[index++];
    const body = JSON.parse(String(init?.body));
    assert.equal(body.model,'synthetic-model');
    assert.deepEqual(JSON.parse(body.messages.at(-1).content),{chunk_hanzi:c.selection,full_sentence_hanzi:c.input});
    return providerReply({hanzi:c.selection,pinyin:c.category === 'reading' ? c.expected : 'synthetic',
      english_meaning:c.category === 'meaning' ? c.expected : 'synthetic',usage_note:'Mock lookup only.'});
  });
});

test('[COST-05/08/ARC-04] provider failures leave local practice, vocabulary capture and text export available', () =>
  isolated(async () => {
    const body = request('lin',classic[0].input);
    for (const failure of [402,429,503,'timeout','malformed'] as const) {
      const response = await handleChat(post(body),'synthetic-test-only',async () => {
        if (failure === 'timeout') throw new DOMException('synthetic timeout','TimeoutError');
        if (failure === 'malformed') return providerReply({invalid:true});
        return new Response(null,{status:failure});
      });
      assert.equal(response.ok,false);
      assert.ok((await response.json()).error);
    }
    const speech = await handleSpeech(post(body),async () => {throw Error('No speech runtime')});
    assert.equal(speech.status,502);
    delete process.env.OPENROUTER_API_KEY;
    const lin = characters.find(c => c.id === 'lin')!;
    const game = fresh(characters);
    const spoken = practice(body.text,lin,game.stories.lin);
    const after = applyAction(game,lin,{type:'turn',text:body.text,reply:spoken,id:'local',at:'2026-12-22T00:00:00Z'}).game;
    assert.equal(after.stories.lin.turns[0].reply.character_reply_hanzi,classic[0].answer);
    const text = tsv(after.learnedWords);
    assert.match(text,/咖啡/);
    assert.doesNotMatch(text,/\[sound:|synthetic-test-only/);
  }));
