import {test} from 'vitest';
import assert from 'node:assert/strict';
import {readdir} from 'node:fs/promises';
import {basename} from 'node:path';
import {assertRejected, characterFile, documents, load, manifestFile, mei, withFolders, writePack} from './alpha2Harness';

test('[REG-01] reversing discovery order preserves the roster and namespaced lookups', () =>
  withFolders(async roots => {
    writePack(roots.community, 'first', documents('school.zoo', {...mei, personality: 'Quiet'}));
    writePack(roots.community, 'second', documents('school.cafe', {...mei, personality: 'Cheerful'}));
    const start = (order: number) => load(roots, {
      readDirectory: async path => (await readdir(path, {withFileTypes: true}))
        .sort((a, b) => order * a.name.localeCompare(b.name))
    });
    const first = await start(1);
    const reversed = await start(-1);
    assert.deepEqual([...first.packIds].sort(), ['school.cafe', 'school.zoo']);
    assert.deepEqual(reversed.packIds, first.packIds);
    for (const registry of [first, reversed]) {
      const quiet = registry.resolve('school.zoo', 'mei');
      const cheerful = registry.resolve('school.cafe', 'mei');
      assert.ok(quiet && cheerful);
      assert.equal(quiet.name, cheerful.name);
      assert.equal(quiet.personality, 'Quiet');
      assert.equal(cheerful.personality, 'Cheerful');
      assert.equal(registry.resolve('school.unknown', 'mei'), undefined);
      assert.equal(registry.resolve('school.cafe', 'missing'), undefined);
    }
  }));

test('[REG-01] startup scans each root once and repeated turn lookups use the same snapshot', () =>
  withFolders(async roots => {
    const scans: string[] = [];
    const start = () => load(roots, {readDirectory: async path => {
      scans.push(path);
      return readdir(path, {withFileTypes: true});
    }});
    writePack(roots.community, 'shop', documents('tea', {...mei, name: 'Before'}));
    const registry = await start();
    for (const root of Object.values(roots)) {
      assert.equal(scans.filter(path => path === root).length, 1, basename(root));
    }
    const startupScans = scans.length;
    writePack(roots.community, 'shop', documents('tea', {...mei, name: 'After'}));
    writePack(roots.community, 'new', documents('new'));
    for (let turn = 0; turn < 10; turn++) {
      assert.equal(registry.resolve('tea', 'mei')?.name, 'Before');
      assert.equal(registry.resolve('new', 'mei'), undefined);
    }
    assert.equal(scans.length, startupScans);
    const restarted = await start();
    assert.equal(restarted.resolve('tea', 'mei')?.name, 'After');
    assert.ok(restarted.resolve('new', 'mei'));
  }));

test('[REG-02] isolate a malformed sibling, preserve file diagnostics and keep warnings playable', () =>
  withFolders(async roots => {
    writePack(roots.community, 'broken', {...documents('bad'), [characterFile]: '{'});
    writePack(roots.community, 'unreadable', {...documents('oops'), [manifestFile]: 'not JSON'});
    writePack(roots.community, 'healthy', documents('good', {...mei, typo: 'ignored'}));
    const registry = await load(roots);
    assert.deepEqual(registry.packIds, ['good']);
    const character = registry.resolve('good', 'mei');
    assert.ok(character && !Object.hasOwn(character, 'typo'));
    for (const [folder, file, severity] of [
      ['broken', characterFile, 'error'], ['unreadable', manifestFile, 'error'], ['healthy', characterFile, 'warning']
    ]) {
      assert.ok(registry.diagnostics.some(d => d.folder === folder && d.file === file &&
        d.severity === severity && d.message.trim()), 'Missing diagnostic for ' + folder);
    }
    assert.equal(registry.resolve('bad', 'mei'), undefined);
  }));

test('[REG-02] duplicate character IDs invalidate the whole pack, even in distinct folders', () =>
  withFolders(async roots => {
    writePack(roots.community, 'twins', {
      ...documents('twins'),
      'characters/second/character.json': JSON.stringify({...mei, name: 'Another name'}),
      'characters/third/character.json': JSON.stringify({...mei, id: 'unique'})
    });
    const registry = await load(roots);
    assertRejected(registry, 'twins', 'twins', /duplicate|conflict|same ID/i);
    assert.equal(registry.resolve('twins', 'unique'), undefined);
  }));

test('[REG-02] all community claimants of one pack ID are disabled with individual explanations', () =>
  withFolders(async roots => {
    for (const folder of ['one', 'two']) writePack(roots.community, folder, documents('club.art'));
    writePack(roots.community, 'other', documents('club.math'));
    const registry = await load(roots);
    assert.deepEqual(registry.packIds, ['club.math']);
    for (const folder of ['one', 'two']) {
      assertRejected(registry, folder, 'club.art', /duplicate|conflict|same ID/i);
      assert.ok(registry.diagnostics.some(d => d.folder === folder && d.message.includes('club.art')));
    }
  }));

test('[REG-02] official ownership follows the trusted root, with an exact namespace boundary', () =>
  withFolders(async roots => {
    writePack(roots.official, 'classic', documents('official.classic', {...mei, name: 'Original'}));
    writePack(roots.community, 'copy', documents('official.classic', {...mei, name: 'Copy'}));
    writePack(roots.community, 'fake', documents('official.new'));
    writePack(roots.community, 'bare', documents('official'));
    writePack(roots.community, 'similar', documents('officially.independent'));
    const registry = await load(roots);
    assert.deepEqual([...registry.packIds].sort(), ['official.classic', 'officially.independent']);
    assert.equal(registry.resolve('official.classic', 'mei')?.name, 'Original');
    assert.ok(registry.diagnostics.some(d => d.folder === 'copy' && d.severity === 'error'));
    assertRejected(registry, 'fake', 'official.new', /official|reserved/i);
    assertRejected(registry, 'bare', 'official', /official|reserved/i);
  }));
