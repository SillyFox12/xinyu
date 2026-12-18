import {test} from 'vitest';
import assert from 'node:assert/strict';
import {symlinkSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {assertRejected, characterFile, documents, load, manifestFile, mei, withFolders, writePack} from './alpha2Harness';

// A one-pixel PNG and an 8 kHz mono WAV with two silent samples.
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const wav = Buffer.from('524946462600000057415645666d74201000000001000100401f0000401f00000100080064617461020000008080', 'hex');
const portrait = 'sprites/mei.png';
const song = 'music/quiet.wav';

test('[SEC-01] only approved pack media is served, with the original bytes and correct type', () =>
  withFolders(async roots => {
    const path = writePack(roots.community, 'shop', {
      ...documents('shop', {...mei, portrait}), [portrait]: png, [song]: wav, 'README.md': 'A test pack.'
    });
    writePack(roots.community, 'other', documents('other'));
    const registry = await load(roots);
    assert.equal(registry.resolve('shop', 'mei')?.portrait, portrait);
    for (const [file, bytes, type] of [[portrait, png, 'image/png'], [song, wav, 'audio/wav']] as const) {
      const asset = await registry.readAsset('shop', file);
      assert.ok(asset, file);
      assert.equal(asset.contentType, type);
      assert.deepEqual(Buffer.from(asset.bytes), bytes);
    }
    writeFileSync(join(path, 'late.png'), png);
    for (const file of [characterFile, manifestFile, 'README.md', 'missing.png', 'late.png', join(path, portrait)]) {
      assert.equal(await registry.readAsset('shop', file), null, file);
    }
    assert.equal(await registry.readAsset('missing', portrait), null);
    assert.equal(await registry.readAsset('other', portrait), null);
  }));

test('[SEC-01] reject executable files, active markup, expression rules and disguised media before activation', () =>
  withFolders(async roots => {
    const invalid: Record<string, Record<string, string | Buffer>> = {
      script: {'startup.js': '// inert test fixture'},
      binary: {'addon.exe': 'placeholder'},
      markup: {'page.html': '<p>example</p>'},
      vector: {'sprites/mei.svg': '<svg/>'},
      expression: {'rules.json': JSON.stringify({expression: '1 + 2'})},
      mismatch: {[portrait]: wav},
      invalid: {[song]: 'plain text'}
    };
    for (const [folder, extra] of Object.entries(invalid)) {
      writePack(roots.community, folder, {...documents(folder), [portrait]: png, ...extra});
    }
    writePack(roots.community, 'valid', documents('valid'));
    const registry = await load(roots);
    assert.deepEqual(registry.packIds, ['valid']);
    for (const folder of Object.keys(invalid)) {
      assertRejected(registry, folder, folder, /unsupported|forbidden|invalid|not allowed|type|format|expression|media|permitted/i);
      assert.equal(await registry.readAsset(folder, portrait), null, folder);
    }
  }));

test('[SEC-01] reject external and out-of-pack references in character data and asset lookups', () =>
  withFolders(async roots => {
    const other = writePack(roots.community, 'other', {...documents('other'), [portrait]: png});
    const paths = ['https://media.invalid/mei.png', '//media.invalid/mei.png', 'file:///outside.png',
      '../other/sprites/mei.png', '..\\other\\sprites\\mei.png', join(other, portrait)];
    paths.forEach((path, i) => {
      const id = 'bad-' + i;
      writePack(roots.community, id, documents(id, {...mei, portrait: path}));
    });
    writePack(roots.community, 'safe', documents('safe'));
    const registry = await load(roots);
    assert.ok(await registry.readAsset('other', portrait));
    for (const [i, path] of paths.entries()) {
      const id = 'bad-' + i;
      assertRejected(registry, id, id, /path|reference|local|outside|portrait|remote|asset/i);
      assert.equal(await registry.readAsset('safe', path), null, path);
    }
  }));

test('[SEC-01] a linked directory cannot grant one pack access to another pack’s media', () =>
  withFolders(async roots => {
    const owner = writePack(roots.community, 'owner', {...documents('owner'), [portrait]: png});
    const linked = writePack(roots.community, 'linked', documents('linked', {...mei, portrait}));
    // Both ends are synthetic and inside this test's disposable directory.
    symlinkSync(join(owner, 'sprites'), join(linked, 'sprites'), process.platform === 'win32' ? 'junction' : 'dir');
    const registry = await load(roots);
    assert.ok(await registry.readAsset('owner', portrait));
    assertRejected(registry, 'linked', 'linked', /link|outside|path|junction/i);
    assert.equal(await registry.readAsset('linked', portrait), null);
  }));

test('[SEC-01] enforce file count per pack, including the manifest and character documents', () =>
  withFolders(async roots => {
    writePack(roots.community, 'exact', documents('exact'));
    writePack(roots.community, 'over', {...documents('over'), 'README.md': 'one more'});
    const registry = await load(roots, {limits: {maxFiles: 2}});
    assert.ok(registry.resolve('exact', 'mei'));
    assertRejected(registry, 'over', 'over', /file|count|limit/i);
  }));

for (const limit of ['maxFileBytes', 'maxPackBytes'] as const) {
  test('[SEC-01] ' + limit + ' accepts the exact byte limit and rejects one extra UTF-8 byte', () =>
    withFolders(async roots => {
      const exact = documents('exact', {...mei, personality: '茶'.repeat(100)});
      const over = documents('extra', {...mei, personality: '茶'.repeat(100) + '!'});
      const bytes = Object.values(exact).map(value => Buffer.byteLength(value));
      const max = limit === 'maxFileBytes' ? Math.max(...bytes) : bytes[0] + bytes[1];
      assert.equal(Buffer.byteLength(over[characterFile]), bytes[1] + 1);
      writePack(roots.community, 'exact', exact);
      writePack(roots.community, 'extra', over);
      const registry = await load(roots, {limits: {[limit]: max}});
      assert.ok(registry.resolve('exact', 'mei'));
      assertRejected(registry, 'extra', 'extra', /size|byte|limit|large/i);
    }));
}
