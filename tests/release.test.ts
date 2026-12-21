import {test} from 'vitest';
import assert from 'node:assert/strict';
import {applyAction, available, mastered, validate} from '../lib/gameEngine';
import {definition, openSave, saveSession, type Game} from '../lib/saveGame';
import {practice} from '../lib/practice';
import {classic, classicId, classicRegistry, resolve} from './alpha3Harness';
import {learnedWords, oldKey, original, preferences, selectedId, storage, stories} from './alpha4Harness';
import {chat, proposal} from './alpha6Harness';
import {physics, withExample, type Registry} from './betaHarness';

type Disk = ReturnType<typeof storage>;

// Always go through the public roster and the real save format. Restarting
// reconstructs storage from strings so no in-memory story can survive.
function resume(registry: Registry, disk: Disk, packId: string) {
  assert.deepEqual(registry.packIds, [packId]);
  const pack = definition(registry.roster(packId));
  const view = openSave(disk.disk, [pack]);
  assert.deepEqual(view.blocked, {});
  assert.deepEqual(Object.keys(view.packs), [packId]);
  const game: Game = {...view.preferences, ...view.packs[packId], learnedWords: view.learnedWords};
  return {game, save: (current: Game) => saveSession(disk.disk, pack, current)};
}

const migratedWords = learnedWords.map(w => ({...w, packId: classicId, characterId: 'lin'}));
const migratedStories = Object.fromEntries(Object.entries(stories).map(([id, story]) =>
  [id, {...story, facts: {}}]));

test('[REL-01] the published Classic roster resumes all legacy stories, settings and notebook entries exactly once', async () => {
  const registry = await classicRegistry();
  const disk = storage();
  const {game, save} = resume(registry, disk, classicId);
  assert.equal(game.id, selectedId);
  assert.deepEqual(game.stories, migratedStories);
  assert.deepEqual(game.learnedWords, migratedWords);
  for (const [key, value] of Object.entries(preferences)) assert.equal(Reflect.get(game, key), value, key);
  save(game);
  assert.equal(disk.snapshot()[oldKey], original);
  const next = storage(disk.snapshot());
  assert.deepEqual(resume(registry, next, classicId).game, game);
  assert.deepEqual(next.snapshot(), disk.snapshot());
});

test('[REL-01] continue Su’s legacy chat through the AI handler, restart in practice and retain both exchanges', async () => {
  const registry = await classicRegistry();
  const disk = storage();
  const first = resume(registry, disk, classicId);
  const su = resolve(registry, classicId, selectedId);
  const story = first.game.stories[su.id];
  const text = '今天一起跳舞吗？';
  const history = [{role: 'assistant', content: su.greeting.text}, ...story.turns.flatMap(t => [
    {role: 'user', content: t.text}, {role: 'assistant', content: t.reply.character_reply_hanzi}
  ])];
  const answer = {...proposal(text), character_reply_hanzi: '好呀，我们下午见！',
    character_reply_pinyin: 'Hǎo ya, wǒmen xiàwǔ jiàn!', english_translation: 'Sure, see you this afternoon!'};
  const {response, calls, result} = await chat(registry, {
    packId: classicId, id: su.id, text, history, affection: story.affection, quests: story.quests, locked: ['coffee']
  }, answer);
  assert.equal(response.status, 200, JSON.stringify(result));
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].slice(1), [...history, {role: 'user', content: text}]);
  assert.equal(result.character_reply_hanzi, answer.character_reply_hanzi);
  const ai = applyAction(first.game, su, {id: 'online', type: 'turn', text, reply: result, at: '2026-12-21T12:00:00Z'});
  first.save(ai.game);

  const restarted = storage(disk.snapshot());
  const second = resume(registry, restarted, classicId);
  assert.deepEqual(second.game.stories.su.turns.map(t => t.text), [...stories.su.turns.map(t => t.text), text]);
  const offline = classic.find(c => c.id === su.id)!;
  const reply = practice(offline.input, su, second.game.stories.su);
  assert.equal(reply.character_reply_hanzi, offline.answer);
  const practiceGame = applyAction(second.game, su, {id: 'offline', type: 'turn', text: offline.input, reply,
    at: '2026-12-21T12:01:00Z'}).game;
  second.save(practiceGame);
  const {game} = resume(registry, storage(restarted.snapshot()), classicId);
  assert.deepEqual(game.stories.su.turns.map(t => t.reply.character_reply_hanzi),
    [...stories.su.turns.map(t => t.reply.character_reply_hanzi), answer.character_reply_hanzi, offline.answer]);
  assert.deepEqual(game.stories.lin, migratedStories.lin);
  assert.deepEqual(game.stories.ye, migratedStories.ye);
  assert.deepEqual(game.learnedWords, migratedWords);
  assert.equal(restarted.snapshot()[oldKey], original);
});

const department = 'example.physics-department';
const entry = '我可以进门吗？';
const experiment = '我做完实验了。';
const join = '我愿意加入研究组。';

test('[REL-02] the published department identifies Professor Chen and one unlockable graduate student', () =>
  withExample(physics, async registry => {
    const chen = resolve(registry, department, 'chen');
    const wu = resolve(registry, department, 'wu');
    assert.equal(registry.roster(department).length, 2);
    assert.equal(chen.name, 'Professor Chen');
    assert.equal(chen.classic, false);
    assert.equal(wu.classic, false);
    assert.deepEqual([chen.score.name, chen.score.minimum, chen.score.maximum], ['Reputation', 0, 200]);
    assert.deepEqual(chen.stages.map(s => s.id), ['orientation', 'research']);
    assert.deepEqual(chen.quests.map(q => q.id).sort(), ['entry', 'experiment', 'join']);
    assert.ok(chen.facts.some(f => f.scope === 'scenario' && f.id === 'lab-access' && !f.default));
    assert.deepEqual(chen.unlocks.filter(u => u.target.kind === 'character').map(u => u.target.id), [wu.id]);
    assert.match([wu.name, wu.role, wu.personality, wu.scene].join(' '),
      /\b(?:post)?grad(?:uate)?\s+student\b|\b(?:master['’]?s|doctoral|Ph\.?D\.?)\s+(?:student|candidate)\b|研究生|硕士生|博士生/i,
      'The published character should identify Wu as a graduate student');
  }));

// Two separate installations share only the player's serialized storage.
// The Physics registry has an empty official root and no access to Classic.
for (const order of [[entry, experiment], [experiment, entry]]) {
  test('[REL-02] complete Physics without Classic, starting with ' + order[0] + ' and resume as Wu', async () => {
    const originalRegistry = await classicRegistry();
    const legacy = storage();
    const before = resume(originalRegistry, legacy, classicId).game;
    let disk = storage(legacy.snapshot());
    await withExample(physics, async registry => {
      assert.equal(registry.resolve(classicId, 'lin'), undefined);
      const chen = resolve(registry, department, 'chen');
      const wu = resolve(registry, department, 'wu');
      const session = resume(registry, disk, department);
      let game = session.game;
      function play(text: string) {
        const partner = resolve(registry, department, game.id);
        const story = game.stories[partner.id];
        const reply = practice(text, partner, story, game.unlocks);
        const result = applyAction(game, partner, {type: 'turn', id: partner.id + '-' + story.turns.length,
          text, reply, at: '2026-12-21T12:02:00Z'});
        game = result.game;
        assert.equal(game.stories[partner.id].turns.length, story.turns.length + 1, text);
        assert.match(reply.character_reply_hanzi, /\p{Script=Han}/u);
        return result.messages;
      }

      assert.equal(game.id, chen.id);
      assert.equal(game.stories.chen.affection, 38);
      assert.equal(game.variables['lab-access'], false);
      assert.equal(available(chen, game.unlocks, 'quest', 'join'), false);
      assert.equal(available(wu, game.unlocks, 'character', wu.id), false);
      assert.deepEqual(game.learnedWords, migratedWords);
      assert.equal(validate('我想喝coffee。', chen, game.learnedWords).valid, false);

      assert.deepEqual(play(order[0]), []);
      assert.equal(game.stories.chen.affection, 44);
      assert.equal(game.stories.chen.stage, 1);
      assert.equal(game.variables['lab-access'], order[0] === entry);
      assert.deepEqual(game.unlocks, []);
      assert.deepEqual(play(order[1]), ['Professor Chen invited you to join the research group.']);
      assert.equal(game.stories.chen.affection, 50);
      assert.equal(game.stories.chen.stage, 2);
      assert.equal(game.variables['lab-access'], true);
      assert.deepEqual(game.unlocks, ['research-offer']);
      assert.equal(available(chen, game.unlocks, 'quest', 'join'), true);
      assert.equal(available(wu, game.unlocks, 'character', wu.id), false);
      assert.deepEqual(play(join), ['Switch characters to compare results with Wu.']);
      assert.deepEqual([...game.stories.chen.quests].sort(), ['entry', 'experiment', 'join']);
      assert.equal(available(wu, game.unlocks, 'character', wu.id), true);
      play('我喜欢喝咖啡。');
      game = {...game, id: wu.id};
      assert.deepEqual(play('我也喜欢咖啡。'), []);
      play('我想喝tea。');
      session.save(game);
    });

    disk = storage(disk.snapshot());
    await withExample(physics, async registry => {
      const {game, save} = resume(registry, disk, department);
      assert.equal(game.id, 'wu');
      assert.deepEqual(game.unlocks, ['research-offer', 'lab-partner']);
      assert.equal(game.variables['lab-access'], true);
      assert.equal(game.stories.chen.stage, 2);
      assert.deepEqual([...game.stories.chen.quests].sort(), ['entry', 'experiment', 'join']);
      assert.deepEqual(game.stories.chen.turns.map(t => t.text), [...order, join, '我喜欢喝咖啡。']);
      assert.deepEqual(game.stories.wu.quests, []);
      assert.deepEqual(game.stories.wu.turns.map(t => t.text), ['我也喜欢咖啡。', '我想喝tea。']);
      const wu = resolve(registry, department, game.id);
      const next = applyAction(game, wu, {type: 'turn', id: 'resume', text: '你好！',
        reply: practice('你好！', wu, game.stories.wu, game.unlocks), at: '2026-12-21T12:03:00Z'});
      assert.equal(next.game.stories.wu.turns.length, 3);
      assert.deepEqual(next.messages, [], 'The permanent rewards must not replay');
      save(next.game);
    });

    const restored = resume(originalRegistry, storage(disk.snapshot()), classicId).game;
    assert.deepEqual(restored.stories, before.stories);
    assert.equal(restored.id, selectedId);
    const [coffee, chunk, tea] = restored.learnedWords;
    assert.equal(restored.learnedWords.length, 3);
    assert.deepEqual(coffee, {...migratedWords[0], mandarin_usage_count: 3});
    assert.ok(mastered(coffee));
    assert.deepEqual(chunk, migratedWords[1]);
    assert.equal(tea.packId, department);
    assert.equal(tea.characterId, 'wu');
    assert.equal(tea.hanzi, '茶');
    const su = resolve(originalRegistry, classicId, selectedId);
    assert.equal(validate('我想喝tea。', su, restored.learnedWords).valid, false);
    assert.equal(validate('我想喝茶。', su, restored.learnedWords).valid, true);
  });
}
