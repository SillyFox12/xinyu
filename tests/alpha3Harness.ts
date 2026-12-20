import assert from 'node:assert/strict';
import {cpSync, existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadRegistry} from '../lib/packRegistry';
import {minimalPack} from '../lib/packFormat';
import {handleChat, type ChatTurnResponse} from '../lib/chat';
import {practice} from '../lib/practice';
import {emptyProgress, type Progress} from '../lib/gameEngine';
import {withFolders, writePack} from './alpha2Harness';
import {reply} from './fixture';

export const classicId = 'official.xinyu-classic';
export const starterId = 'school.tea-shop';
export const classic = [
  {id: 'lin', name: 'Lin Xiaoyu', limit: 3, tip: '想 + verb',
   greeting: '你好！我叫小雨。你想喝点什么？', input: '我喜欢喝coffee。', answer: '好的！你想吃点儿蛋糕吗？'},
  {id: 'su', name: 'Su Fei', limit: 2, tip: 'Add 吗',
   greeting: '嗨，我是苏菲！你也喜欢跳舞吗？', input: '我喜欢跳舞。', answer: '太好了！你每天都练习吗？'},
  {id: 'ye', name: 'Ye Lan', limit: 1, tip: '还没 + verb',
   greeting: '这么晚还没睡？你想听什么歌？', input: '我喜欢听音乐。', answer: '我也喜欢音乐。你会弹吉他吗？'}
] as const;

type Registry = Awaited<ReturnType<typeof loadRegistry>>;
type Character = NonNullable<ReturnType<Registry['resolve']>>;

// Alpha.3 adapter for the existing practice and chat entry points. Use a real
// resolved character in practice and an explicit registry for server requests.
export const practiceTurn = practice as unknown as
  (text: string, character: Character, progress: Progress) => ChatTurnResponse;
const chat = handleChat as (
  req: Request, key: string, send: typeof fetch, registry: Registry
) => Promise<Response>;

export function resolve(registry: Registry, packId: string, id: string) {
  const character = registry.resolve(packId, id);
  assert.ok(character, 'Missing ' + packId + '/' + id + ' — ' + JSON.stringify(registry.diagnostics));
  return character;
}

// Copy the published content into a disposable installation. A test may edit
// that copy to prove that the engine actually consumes the pack's definitions.
export async function classicRegistry(edit?: (directory: string) => void) {
  const source = join(process.cwd(), 'content', 'xinyu-classic');
  assert.ok(existsSync(join(source, 'manifest.json')), 'Missing content/xinyu-classic/manifest.json');
  let result!: Registry;
  await withFolders(async roots => {
    const target = join(roots.official, 'classic-copy');
    cpSync(source, target, {recursive: true});
    edit?.(target);
    result = await loadRegistry({officialRoot: roots.official, communityRoot: roots.community});
  });
  return result;
}

export function editDocument(directory: string, file: string, change: (raw: string) => string) {
  const path = join(directory, file);
  const raw = readFileSync(path, 'utf8');
  const changed = change(raw);
  assert.notEqual(changed, raw, 'Expected an editable definition in ' + file);
  writeFileSync(path, changed);
}

export async function starterRegistry() {
  let result!: Registry;
  await withFolders(async roots => {
    writePack(roots.community, 'tea', minimalPack);
    result = await loadRegistry({officialRoot: roots.official, communityRoot: roots.community});
  });
  assert.deepEqual(result.packIds, [starterId]);
  return result;
}

// The only simulated service is the model. The production handler builds the
// prompt, validates the request and parses the provider response.
export async function aiTurn(registry: Registry, packId: string, id: string, greeting: string,
                             progress: Progress = emptyProgress()) {
  const text = '你好！';
  const turn = {...reply, character_reply_hanzi: '你好！你喜欢喝茶吗？',
    character_reply_pinyin: 'Nǐ hǎo! Nǐ xǐhuan hē chá ma?', english_translation: 'Hi! Do you like tea?',
    newly_learned_words: [], completed_micro_quests: [],
    grammar_correction: {...reply.grammar_correction, user_original: text}};
  const history = [{role: 'assistant', content: greeting}];
  const request = new Request('http://localhost/api/chat', {method: 'POST', body: JSON.stringify({
    packId, id, history, text, locked: [], affection: progress.affection, quests: progress.quests
  })});
  type Message = {role: string; content: string};
  const calls: Message[][] = [];
  const response = await chat(request, 'synthetic-key', async (_, init) => {
    calls.push(JSON.parse(String(init?.body)).messages);
    return Response.json({choices: [{message: {content: JSON.stringify(turn)}}]});
  }, registry);
  return {response, calls, turn, history, text};
}
