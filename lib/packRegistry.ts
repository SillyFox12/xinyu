import type {Dirent} from 'node:fs';
import {lstat, readdir, readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {validatePack} from './packFormat';

// Alpha.2 limits per pack, including JSON documents and text files.
const defaults = {maxFiles: 256, maxFileBytes: 16 * 1024 ** 2, maxPackBytes: 64 * 1024 ** 2};
type Options = {
  officialRoot: string;
  communityRoot: string;
  limits?: Partial<typeof defaults>;
  readDirectory?: (path: string) => Promise<Dirent[]>;
};
type Character = NonNullable<ReturnType<typeof validatePack>['pack']>['characters'][number];
type Asset = {bytes: Buffer; contentType: string};
type Pack = {folder: string; name: string; characters: Map<string, Character>; assets: Map<string, Asset>};
type Diagnostic = {folder: string; file: string; severity: 'warning' | 'error'; message: string};

function mediaType(file: string, bytes: Buffer) {
  if (/\.png$/i.test(file) && bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
    && bytes.toString('latin1', 12, 16) === 'IHDR') return 'image/png';
  if (/\.wav$/i.test(file) && bytes.toString('latin1', 0, 4) === 'RIFF'
    && bytes.toString('latin1', 8, 12) === 'WAVE') return 'audio/wav';
  throw Error('Invalid or unsupported media type');
}

export async function loadRegistry(options: Options) {
  const limits = {...defaults, ...options.limits};
  const list = options.readDirectory ?? (path => readdir(path, {withFileTypes: true}));
  const diagnostics: Diagnostic[] = [];
  const packs = new Map<string, Pack>();
  const conflicts = new Set<string>();

  async function loadFolder(root: string, folder: string, official: boolean) {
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
      const bytes = await readFile(path);
      if (bytes.length !== stat.size) throw Error('File size changed during scan');
      if (/^(manifest\.json|characters\/[^/]+\/character\.json)$/.test(relative)) {
        files[relative] = bytes.toString('utf8');
      } else {
        assets.set(relative, {bytes, contentType: mediaType(relative, bytes)});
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
      file = 'manifest.json';
      if (!official && (id === 'official' || id.startsWith('official.'))) throw Error('Reserved official namespace');
      const byId = new Map<string, Character>();
      for (const character of characters) {
        if (byId.has(character.id)) throw Error('Duplicate character ID ' + character.id);
        if (character.portrait !== 'default' && assets.get(character.portrait)?.contentType !== 'image/png') {
          throw Error('Invalid local portrait reference for ' + character.id);
        }
        for (const image of Object.values(character.gallery)) {
          if (assets.get(image)?.contentType !== 'image/png') throw Error('Invalid gallery reference for ' + character.id);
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

  for (const root of [options.officialRoot, options.communityRoot]) {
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
      return asset ? {...asset, bytes: Uint8Array.from(asset.bytes)} : null;
    }
  };
}

let startup: ReturnType<typeof loadRegistry> | undefined;
export function gameRegistry() {
  return startup ??= loadRegistry({
    officialRoot: join(process.cwd(), 'content'),
    communityRoot: join(process.cwd(), 'mods')
  });
}
