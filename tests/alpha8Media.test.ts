import {test} from 'vitest';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {join} from 'node:path';
import {handleSpeech} from '../lib/speech';
import {validatePack} from '../lib/packFormat';
import {withFolders, writePack} from './alpha2Harness';
import {background, gallery, images, installed, pack, park, portrait, song, tea, tracks, voices, type Registry} from './alpha8Harness';

async function assertMedia(registry: Registry, path: string, expected: {mime: string; bytes: Buffer}) {
  const asset = await registry.readAsset(tea, path);
  assert.ok(asset, 'No local asset at ' + path);
  assert.equal(asset.contentType, expected.mime);
  assert.deepEqual(Buffer.from(asset.bytes), expected.bytes);
}

test('[MED-01] the public format recognizes a local background and ordered music list', () => {
  const playlist = [song, 'music/Evening.ogg'];
  const result = validatePack(pack(tea, {background}, playlist));
  assert.deepEqual(result.diagnostics, []);
  assert.ok(result.pack);
  assert.equal(Reflect.get(result.pack.characters[0], 'background'), background);
  assert.deepEqual(Reflect.get(result.pack.manifest, 'music'), playlist);
});

for (const [ext, image] of Object.entries(images)) {
  test('[MED-01] .' + ext + ' works for portrait, background and milestone art with the original bytes', () => {
    const face = 'sprites/mei.' + ext;
    const scene = 'backgrounds/茶室.' + ext;
    const art = Object.fromEntries(Object.keys(gallery).map(n => [n, 'art/' + n + '.' + ext]));
    const paths = [face, scene, ...Object.values(art)];
    const assets = Object.fromEntries(paths.map(path => [path, image.bytes]));
    return installed({room: {...pack(tea, {portrait: face, background: scene, gallery: art}), ...assets}}, async registry => {
      const c = registry.resolve(tea, 'mei');
      assert.ok(c, JSON.stringify(registry.catalog.errors));
      assert.equal(c.portrait, face);
      assert.deepEqual(c.gallery, art);
      for (const path of paths) await assertMedia(registry, path, image);
      assert.equal(Reflect.get(c, 'background'), scene);
    });
  });
}

for (const [ext, track] of Object.entries(tracks)) {
  test('[MED-01] .' + ext + ' music is discoverable and served with its audio MIME type', () => {
    const path = 'music/午后 ' + ext + '.' + ext;
    return installed({room: {...pack(tea, {}, [path]), [path]: track.bytes}}, async registry => {
      assert.ok(registry.resolve(tea, 'mei'), JSON.stringify(registry.catalog.errors));
      await assertMedia(registry, path, track);
      assert.ok(!registry.diagnostics.some(d => d.file === 'manifest.json'), 'Playlist must be recognized');
    });
  });
}

for (const [role, path] of [['portrait', portrait], ['background', background], ['gallery', gallery[25]], ['music', song]]) {
  test('[MED-01] a missing optional ' + role + ' leaves the character and remaining assets usable', () => {
    const files = {...pack(tea, {portrait, background, gallery}, [song]),
      [portrait]: images.png.bytes, [background]: images.png.bytes, [song]: tracks.wav.bytes,
      ...Object.fromEntries(Object.values(gallery).map(name => [name, images.png.bytes]))};
    Reflect.deleteProperty(files, path);
    return installed({room: files}, async registry => {
      assert.ok(registry.resolve(tea, 'mei'), JSON.stringify(registry.catalog.errors));
      assert.equal(await registry.readAsset(tea, path), null);
      await assertMedia(registry, gallery[100], images.png);
    });
  });
}

for (const [ext, sample] of Object.entries({...images, ...tracks})) {
  test('[MED-01] validate .' + ext + ' content before use, including short headers and wrong file types', () => {
    const path = 'assets/file.' + ext;
    const wrong = sample.mime.startsWith('audio/') ? images.png.bytes : tracks.wav.bytes;
    const truncated = sample.bytes.subarray(0, ext === 'png' ? 16 : 12);
    return installed({
      short: {...pack('short'), [path]: truncated},
      wrong: {...pack('wrong'), [path]: wrong},
      healthy: {...pack(tea), [portrait]: images.png.bytes}
    }, async registry => {
      for (const id of ['short', 'wrong']) {
        assert.equal(await registry.readAsset(id, path), null, id + ' must not be served');
        assert.ok(registry.diagnostics.some(d => d.folder === id && d.file === path), id + ' needs a file diagnostic');
      }
      await assertMedia(registry, portrait, images.png);
    });
  });
}

for (const prefix of ['../other/', 'https://example.invalid/']) {
  for (const role of ['background', 'music']) {
    test('[MED-01] reject a ' + role + ' reference outside the pack via ' + prefix, () => {
      const path = prefix + (role === 'music' ? song : background);
      const files = role === 'music' ? pack(tea, {}, [path]) : pack(tea, {background: path});
      return installed({room: files}, async registry => {
        assert.equal(registry.resolve(tea, 'mei'), undefined);
        assert.ok(registry.catalog.errors.some(e => e.folder === 'room'));
        assert.equal(await registry.readAsset(tea, path), null);
      });
    });
  }
}

test('[MED-01] discovery and repeated roster lookups do not read a whole inactive soundtrack', {timeout: 15000}, () =>
  withFolders(async roots => {
    writePack(roots.community, 'tea', pack(tea));
    writePack(roots.community, 'park', {...pack(park, {}, [song]), [song]: tracks.wav.bytes});
    const probe = join(process.cwd(), 'tests/fixtures/alpha8Reads.mjs');
    const report = JSON.parse(execFileSync(process.execPath, [probe, roots.official, roots.community, tea, park, song],
      {encoding: 'utf8', windowsHide: true}));
    assert.equal(report.served, tracks.wav.bytes.length, 'Demand must still serve the entire validated track');
    assert.equal(report.eager, 0, 'Startup may inspect headers but must defer loading the full soundtrack');
  }));

// Third argument mirrors handleChat's registry injection. The provider is
// always synthetic, including in negative tests.
const speech = handleSpeech as (req: Request, speak: (text: string, voice: string) => Promise<Uint8Array>,
  registry: Registry) => Promise<Response>;

test('[MED-02] speech resolves the voice by pack and local character ID, ignoring a client voice override', () =>
  installed({tea: pack(tea), park: pack(park)}, async registry => {
    const calls: string[] = [];
    for (const packId of [tea, park, tea]) {
      const response = await speech(new Request('http://localhost/api/tts', {method: 'POST',
        body: JSON.stringify({packId, id: 'mei', text: '你好。', voice: 'untrusted'})}), async (text, voice) => {
        assert.equal(text, '你好。');
        calls.push(voice);
        return tracks.mp3.bytes;
      }, registry);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('content-type'), 'audio/mpeg');
    }
    assert.deepEqual(calls, [voices[tea], voices[park], voices[tea]]);
  }));

test('[MED-02] a missing pack cannot borrow Classic’s voice by reusing a Classic character ID', () =>
  installed({tea: pack(tea)}, async registry => {
    let calls = 0;
    const response = await speech(new Request('http://localhost/api/tts', {method: 'POST',
      body: JSON.stringify({packId: 'missing', id: 'lin', text: '你好。'})}), async () => {
      calls++;
      return tracks.mp3.bytes;
    }, registry);
    assert.equal(calls, 0);
    assert.ok([400, 404].includes(response.status));
  }));
