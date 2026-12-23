import type {Dirent, Stats} from 'node:fs';
import {lstat, open, readdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {classicId, validatePack} from './packFormat';
import {hostedPractice} from './hostedPractice';

// Alpha.2 limits per pack, including JSON documents and text files.
const defaults = {maxFiles: 256, maxFileBytes: 16 * 1024 ** 2, maxPackBytes: 64 * 1024 ** 2};
type Options = {
  officialRoot: string;
  communityRoot: string;
  hosted?: boolean;
  limits?: Partial<typeof defaults>;
  readDirectory?: (path: string) => Promise<Dirent[]>;
};
type Character = NonNullable<ReturnType<typeof validatePack>['pack']>['characters'][number];
type Asset = {read: () => Promise<Buffer>; contentType: string};
type Pack = {folder: string; name: string; characters: Map<string, Character>; assets: Map<string, Asset>};
type Diagnostic = {folder: string; file: string; severity: 'warning' | 'error'; message: string};

function mediaType(file: string, bytes: Buffer) {
  const header = bytes.toString('latin1', 0, 64);
  const riff = header.startsWith('RIFF');
  if (/\.png$/i.test(file) && bytes.length >= 33 && header.startsWith('\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR')) return 'image/png';
  if (/\.jpe?g$/i.test(file) && bytes.length >= 20 && header.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (/\.webp$/i.test(file) && bytes.length >= 30 && riff && /^WEBPVP8[ LX]/.test(header.slice(8))) return 'image/webp';
  if (/\.wav$/i.test(file) && bytes.length >= 44 && riff && header.startsWith('WAVE', 8)) return 'audio/wav';
  if (/\.ogg$/i.test(file) && bytes.length >= 36 && header.startsWith('OggS\x00') && /vorbis|OpusHead/.test(header)) return 'audio/ogg';
  if (/\.mp3$/i.test(file) && bytes.length >= 32 && (/^ID3[\x02-\x04]/.test(header) ||
    (bytes[0] === 255 && (bytes[1] & 0xe6) === 0xe2))) return 'audio/mpeg';
  throw Error('Invalid or unsupported media type');
}

async function readMedia(path: string, original: Stats, limit = original.size) {
  const handle = await open(path, 'r');
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.nlink !== 1 || stat.dev !== original.dev || stat.ino !== original.ino ||
        stat.size !== original.size || stat.mtimeMs !== original.mtimeMs) throw Error('Media file changed');
    const bytes = Buffer.alloc(Math.min(limit, stat.size));
    const {bytesRead} = await handle.read(bytes);
    if (bytesRead !== bytes.length) throw Error('Incomplete media file');
    return bytes;
  } finally {
    await handle.close();
  }
}

export async function loadRegistry(options: Options) {
  const limits = {...defaults, ...options.limits};
  const list = options.readDirectory ?? (path => readdir(path, {withFileTypes: true}));
  const diagnostics: Diagnostic[] = [];
  const packs = new Map<string, Pack>();
  const conflicts = new Set<string>();

  async function loadFolder(root: string, folder: string, official: boolean, approvedId?: string) {
    const files: Record<string, string> = {};
    const assets = new Map<string, Asset>();
    let count = 0, total = 0, file = '';
    async function scan(relative: string) {
      file = relative;
      const path = join(root, folder, relative);
      const stat = await lstat(path);
      if (stat.isSymbolicLink()) throw Error('Linked paths are forbidden');
      if (stat.isDirectory()) {
        const names = (await list(path)).map(entry => entry.name).sort();
        for (const name of names) await scan(relative ? relative + '/' + name : name);
        return;
      }
      if (!stat.isFile() || stat.nlink !== 1) throw Error('Unsupported file or hard link');
      if (++count > limits.maxFiles) throw Error('File count limit exceeded');
      total += stat.size;
      if (stat.size > limits.maxFileBytes || total > limits.maxPackBytes) throw Error('Byte limit exceeded');
      if (/\.(md|txt)$/i.test(relative)) return;
      if (/^(manifest\.json|characters\/[^/]+\/character\.json)$/.test(relative)) {
        const bytes = await readFile(path);
        if (bytes.length !== stat.size) throw Error('File size changed during scan');
        files[relative] = bytes.toString('utf8');
      } else {
        // Preserve the bundled artwork snapshot. Inspect only headers for everything else.
        const cache = official && /\.(png|jpe?g|webp)$/i.test(relative);
        const header = await readMedia(path, stat, cache ? stat.size : 64);
        assets.set(relative, {contentType: mediaType(relative, header),
          read: cache ? async () => header : () => readMedia(path, stat)});
      }
    }

    try {
      await scan('');
      const result = validatePack(files);
      for (const d of result.diagnostics) {
        diagnostics.push({...d, folder, message: d.suggestion});
      }
      if (!result.pack) return;
      const {manifest: {id}, characters} = result.pack;
      if (approvedId && (id !== approvedId || result.pack.manifest.version !== '1.0.0')) return;
      file = 'manifest.json';
      if (!official && (id === 'official' || id.startsWith('official.'))) throw Error('Reserved official namespace');
      function present(path: string, kind: 'image' | 'audio') {
        const extension = kind === 'image' ? /\.(png|jpe?g|webp)$/i : /\.(mp3|wav|ogg)$/i;
        if (/[:\\]/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..') || !extension.test(path))
          throw Error('Invalid local ' + kind + ' reference: ' + path);
        if (assets.has(path)) return true;
        diagnostics.push({folder, file: path, severity: 'warning', message: 'Missing optional ' + kind});
        return false;
      }
      const music = characters[0].music.filter(path => present(path, 'audio'));
      const byId = new Map<string, Character>();
      for (const character of characters) {
        if (byId.has(character.id)) throw Error('Duplicate character ID ' + character.id);
        character.music = music;
        if (character.portrait !== 'default' && !present(character.portrait, 'image')) character.portrait = 'default';
        if (character.background && !present(character.background, 'image')) character.background = undefined;
        for (const [key, image] of Object.entries(character.gallery)) {
          if (!present(image, 'image')) delete character.gallery[Number(key)];
        }
        byId.set(character.id, character);
      }
      const previous = packs.get(id);
      if (previous || conflicts.has(id)) {
        const message = 'Duplicate pack ID ' + id;
        if (previous) diagnostics.push({folder: previous.folder, file, severity: 'error', message});
        packs.delete(id);
        conflicts.add(id);
        throw Error(message);
      }
      packs.set(id, {folder, name: result.pack.manifest.name, characters: byId, assets});
    } catch (error) {
      diagnostics.push({folder, file, severity: 'error', message: String(error)});
    }
  }

  if (options.hosted) {
    await loadFolder(options.officialRoot, 'xinyu-classic', true, classicId);
    await loadFolder(options.communityRoot, 'physics-department', false, 'example.physics-department');
  } else for (const root of [options.officialRoot, options.communityRoot]) {
    const entries = await list(root).catch(error => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    for (const entry of entries) {
      if (entry.isDirectory() || entry.isSymbolicLink()) {
        await loadFolder(root, entry.name, root === options.officialRoot);
      }
    }
  }

  const packIds = [...packs.keys()].sort();
  return {
    packIds,
    catalog: {
      packs: packIds.map(id => {
        const pack = packs.get(id)!;
        return {manifest: {id, name: pack.name}, characters: [...pack.characters.values()]};
      }),
      errors: diagnostics.filter(d => d.severity === 'error').map(({folder,file,message}) => ({folder,file,message}))
    },
    diagnostics,
    roster(id: string) {
      return Array.from(packs.get(id)?.characters.values() ?? []);
    },
    resolve: (id: string, character: string) => packs.get(id)?.characters.get(character),
    // Never resolve a caller-supplied path on disk, even after a pack changes.
    async readAsset(id: string, path: string) {
      const asset = packs.get(id)?.assets.get(path);
      if (!asset) return null;
      try {
        const bytes = await asset.read();
        if (mediaType(path, bytes) !== asset.contentType) return null;
        return {bytes: Uint8Array.from(bytes), contentType: asset.contentType};
      } catch {
        return null;
      }
    }
  };
}

let startup: ReturnType<typeof loadRegistry> | undefined;
export function gameRegistry() {
  return startup ??= loadRegistry({
    officialRoot: join(process.cwd(), 'content'),
    communityRoot: join(process.cwd(), hostedPractice ? 'examples' : 'mods'),
    hosted: hostedPractice
  });
}
