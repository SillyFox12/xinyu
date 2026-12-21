import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {loadRegistry} from '../lib/packRegistry';
import {characterFile, documents, manifestFile, mei, withFolders, writePack} from './alpha2Harness';
import {lab} from './alpha6Harness';

// Synthetic 16 × 12 color tiles and half a second of mono silence. The
// compressed samples are checked in so running the tests needs no encoder.
function sample(name: string) {
  return readFileSync(join('tests', 'fixtures', 'alpha8', name));
}

// Long enough for user interaction and speech ducking without a track change.
export function silence(seconds = 30) {
  const bytes = Buffer.alloc(44 + seconds * 8000, 128);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(8000, 24); bytes.writeUInt32LE(8000, 28);
  bytes.writeUInt16LE(1, 32); bytes.writeUInt16LE(8, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40);
  return bytes;
}

export const images = {
  png: {mime: 'image/png', bytes: sample('tile.png')},
  jpg: {mime: 'image/jpeg', bytes: sample('tile.jpg')},
  jpeg: {mime: 'image/jpeg', bytes: sample('tile.jpg')},
  webp: {mime: 'image/webp', bytes: sample('tile.webp')}
};
export const tracks = {
  mp3: {mime: 'audio/mpeg', bytes: sample('silence.mp3')},
  wav: {mime: 'audio/wav', bytes: silence()},
  ogg: {mime: 'audio/ogg', bytes: sample('silence.ogg')}
};

export const portrait = 'sprites/mei.png';
export const background = 'backgrounds/Tea room.png';
export const song = 'music/Quiet day.wav';
export const gallery = {25: 'art/25.png', 50: 'art/50.png', 75: 'art/75.png', 100: 'art/100.png'};
export const tea = 'school.tea';
export const park = 'school.park';
export const voices: Record<string, string> = {[tea]: 'zh-CN-XiaoxiaoNeural', [park]: 'zh-CN-YunxiNeural'};
export type Files = Record<string, string | Uint8Array>;
export type Registry = Awaited<ReturnType<typeof loadRegistry>>;

// Proposed optional fields: a scenario playlist on the manifest and a local
// background on each character. Both packs deliberately reuse IDs and paths.
export function pack(id = tea, character: object = {}, music: string[] = []) {
  const name = id === tea ? 'Tea Room' : 'City Park';
  const base = documents(id);
  const manifest = {...JSON.parse(base[manifestFile]), name, music,
    score: {...lab().score, initial: 20, milestones: [25, 50, 75, 100]},
    stages: [lab().stages[0]]};
  return {
    [manifestFile]: JSON.stringify(manifest),
    [characterFile]: JSON.stringify({...mei, name: name + ' Mei', voice: voices[id], ...character})
  };
}

// Keep the installation alive until the last requested asset has been read.
export function installed(packs: Record<string, Files>, run: (registry: Registry) => Promise<void>) {
  return withFolders(async roots => {
    for (const [folder, files] of Object.entries(packs)) writePack(roots.community, folder, files);
    const registry = await loadRegistry({officialRoot: roots.official, communityRoot: roots.community});
    await run(registry);
  });
}
