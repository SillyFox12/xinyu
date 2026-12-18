import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync, type Dirent} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {minimalPack, type validatePack} from '../lib/packFormat';

// Proposed Alpha.2 boundary. Keep the loader adapter here until the registry ships.
// Paths are relative to the owning pack, including paths passed to readAsset.
type Character = NonNullable<ReturnType<typeof validatePack>['pack']>['characters'][number];
export type Registry = {
  packIds: readonly string[];
  resolve(packId: string, characterId: string): Character | undefined;
  diagnostics: readonly {
    folder: string; file: string; severity: 'error' | 'warning'; message: string;
  }[];
  readAsset(packId: string, path: string): Promise<{bytes: Uint8Array; contentType: string} | null>;
};
type Options = {
  officialRoot: string;
  communityRoot: string;
  // Tests lower per-pack limits so boundaries can be checked with tiny fixtures.
  limits?: {maxFiles?: number; maxFileBytes?: number; maxPackBytes?: number};
  readDirectory?: (path: string) => Promise<Dirent[]>;
};
export async function load(roots: Roots, options: Omit<Options, 'officialRoot' | 'communityRoot'> = {}) {
  const entry = '../lib/packRegistry.ts';
  const api: {loadRegistry(options: Options): Promise<Registry>} = await import(/* @vite-ignore */ entry);
  assert.equal(typeof api.loadRegistry, 'function', 'Expected loadRegistry(options) in ' + entry);
  return api.loadRegistry({officialRoot: roots.official, communityRoot: roots.community, ...options});
}

export const characterFile = 'characters/mei/character.json';
export const manifestFile = 'manifest.json';
export const mei = JSON.parse(minimalPack[characterFile]);
export function documents(id: string, character = mei) {
  return {
    [manifestFile]: JSON.stringify({...JSON.parse(minimalPack[manifestFile]), id}),
    [characterFile]: JSON.stringify(character)
  };
}

type Roots = {official: string; community: string};
export async function withFolders(run: (roots: Roots) => Promise<void>) {
  const parent = mkdtempSync(join(tmpdir(), 'xinyu-alpha2-'));
  const roots = {official: join(parent, 'content'), community: join(parent, 'mods')};
  try {
    mkdirSync(roots.official);
    mkdirSync(roots.community);
    await run(roots);
  } finally {
    rmSync(parent, {recursive: true, force: true});
  }
}

export function writePack(root: string, folder: string, files: Record<string, string | Uint8Array>) {
  const pack = join(root, folder);
  for (const [name, data] of Object.entries(files)) {
    const path = join(pack, name);
    mkdirSync(dirname(path), {recursive: true});
    writeFileSync(path, data);
  }
  return pack;
}

// Check both the public list and direct lookup. A rejected pack must never
// remain reachable just because a caller already knows its ID.
export function assertRejected(registry: Registry, folder: string, id: string, reason: RegExp) {
  assert.ok(!registry.packIds.includes(id), 'Unexpectedly activated ' + folder);
  assert.equal(registry.resolve(id, 'mei'), undefined, folder);
  const errors = registry.diagnostics.filter(d => d.folder === folder && d.severity === 'error');
  assert.ok(errors.length, 'Expected a diagnostic identifying ' + folder);
  assert.match(errors.map(d => d.message).join('\n'), reason, folder);
}
