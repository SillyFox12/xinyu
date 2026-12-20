import assert from 'node:assert/strict';
import type {Character} from '../data/characters';
import {handleChat} from '../lib/chat';
import {advance, completeCorrectionDrill, type Progress, type Turn} from '../lib/gameEngine';
import {loadRegistry} from '../lib/packRegistry';
import {validatePack} from '../lib/packFormat';
import {withFolders, writePack} from './alpha2Harness';
import {reply} from './fixture';

// Proposed Alpha.6 additions to the existing public manifest. One fixture
// drives validation, play, saves, the model prompt and the browser.
export const labId = 'school.optics';
export const mentor = {
  id: 'chen', name: 'Professor Chen', role: 'Research mentor',
  personality: 'A patient optical physicist who asks for measurements.',
  level: 'Intermediate Mandarin', maxEnglishWords: 1,
  greeting: {text: '今天测什么？', pronunciation: 'Jīntiān cè shénme?', translation: 'What are we measuring today?'},
  dialogue: [{keywords: '校准', text: '先检查刻度。', pronunciation: 'Xiān jiǎnchá kèdù.', translation: 'Check the scale first.'}]
};
export const assistant = {
  ...mentor, id: 'wu', name: 'Tutor Wu', personality: 'A cautious radio astronomer.',
  greeting: {text: '信号清楚吗？', pronunciation: 'Xìnhào qīngchu ma?', translation: 'Is the signal clear?'}
};
export const calibration = {text: '我会校准仪器。', pronunciation: 'Wǒ huì jiàozhǔn yíqì.', translation: 'I can calibrate the instrument.'};
const report = {text: '我来写报告。', pronunciation: 'Wǒ lái xiě bàogào.', translation: 'I will write the report.'};
const review = {text: '请检查数据。', pronunciation: 'Qǐng jiǎnchá shùjù.', translation: 'Please check the data.'};

export function lab() {
  return {
    schemaVersion: 1, id: labId, name: 'Optics Lab', version: '1.0.0', language: 'zh-CN',
    score: {name: 'Reputation', minimum: 0, maximum: 200, initial: 40, milestones: [45, 60, 150, 200]},
    quests: [
      {id: 'calibrate', name: 'Calibrate the lens', keywords: '校准', requiredQuests: [] as string[], minimumScore: 0},
      {id: 'report', name: 'Submit the lab report', keywords: '报告', requiredQuests: ['calibrate'], minimumScore: 45}
    ],
    stages: [
      {id: 'induction', name: 'Induction', threshold: 0, requiredQuests: [] as string[],
        guidance: 'Explain the optical bench.', hints: [calibration], lines: [mentor.greeting]},
      {id: 'research', name: 'Research', threshold: 45, requiredQuests: ['calibrate'],
        guidance: 'Discuss measurement uncertainty.', hints: [report], lines: [review]},
      {id: 'review', name: 'Peer review', threshold: 60, requiredQuests: ['calibrate', 'report'],
        guidance: 'Compare the published results.', hints: [review], lines: [review]}
    ]
  };
}

export function documents(manifest = lab()) {
  return {
    'manifest.json': JSON.stringify(manifest),
    'characters/chen/character.json': JSON.stringify(mentor),
    'characters/wu/character.json': JSON.stringify(assistant)
  };
}

export function roster(manifest = lab()) {
  const {pack, diagnostics} = validatePack(documents(manifest));
  assert.ok(pack, JSON.stringify(diagnostics.filter(d => d.severity === 'error')));
  return pack.characters;
}

export async function registryFor(files: Record<string, string> = documents()) {
  let registry!: Awaited<ReturnType<typeof loadRegistry>>;
  await withFolders(async roots => {
    writePack(roots.community, 'Optics', files);
    registry = await loadRegistry({officialRoot: roots.official, communityRoot: roots.community});
  });
  assert.ok(registry.resolve(labId, mentor.id), JSON.stringify(registry.catalog.errors));
  return registry;
}

// Retain the existing wire and save field names. Extend the two engine calls
// with a final character argument so Classic callers can keep their defaults.
export const progress = advance as unknown as (
  before: Progress, text: string, delta: number, completed: string[], character: Character
) => Progress;
export const drill = completeCorrectionDrill as (
  before: Progress & {turns: Turn[]}, index: number, attempt: string, character: Character
) => Progress & {turns: Turn[]};

export function proposal(text: string, quests: string[] = [], delta = 6) {
  return {...reply, character_reply_hanzi: '你的数据很准确。', character_reply_pinyin: 'Nǐ de shùjù hěn zhǔnquè.',
    english_translation: 'Your data are accurate.', grammar_correction: {...reply.grammar_correction, user_original: text},
    completed_micro_quests: quests, newly_learned_words: [], affection_delta: delta};
}

export type Message = {role: string; content: string};
export async function chat(registry: Awaited<ReturnType<typeof registryFor>>, body: object, ...answers: object[]) {
  const calls: Message[][] = [];
  const request = new Request('http://localhost/api/chat', {method: 'POST', body: JSON.stringify(body)});
  const response = await handleChat(request, 'test-only', async (_, init) => {
    const answer = answers[calls.length];
    calls.push(JSON.parse(String(init?.body)).messages);
    if (!answer) throw Error('Unexpected extra provider request');
    return Response.json({choices: [{message: {content: JSON.stringify(answer)}}]});
  }, registry);
  return {calls, response, result: await response.json()};
}
