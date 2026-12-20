import {test} from 'vitest';
import assert from 'node:assert/strict';
import {cpSync, renameSync, rmdirSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {classicId, minimalPack} from '../lib/packFormat';
import {documents, mei, withFolders, writePack} from './alpha2Harness';
import {restartPage, type ClientPack} from './alpha5Harness';

function checkClassic(packs: ClientPack[]) {
  const classic = packs.find(pack => pack.manifest.id === classicId);
  assert.deepEqual(classic?.characters.map(c => c.id).sort(), ['lin', 'su', 'ye']);
}

for (const state of ['missing', 'empty']) {
  test('[MOD-01] Next.js keeps Classic playable when mods is ' + state, {timeout: 30_000}, async () => {
    await withFolders(async ({official, community}) => {
      cpSync('content/xinyu-classic', join(official, 'xinyu-classic'), {recursive: true});
      if (state === 'missing') rmdirSync(community);
      const {packs} = restartPage(official);
      checkClassic(packs);
      assert.equal(packs.length, 1);
    });
  });
}

test('[MOD-01] Next.js discovers every new folder alongside Classic and drops removed content on restart', {timeout: 30_000}, async () => {
  await withFolders(async ({official, community}) => {
    cpSync('content/xinyu-classic', join(official, 'xinyu-classic'), {recursive: true});
    checkClassic(restartPage(official).packs);

    const tea = writePack(community, 'Tea Shop', minimalPack);
    writePack(community, 'Campus', documents('school.campus', {...mei, name: 'Campus Mei'}));
    const {packs: installed} = restartPage(official);
    checkClassic(installed);
    assert.deepEqual(installed.map(p => p.manifest.id).sort(), [classicId, 'school.campus', 'school.tea-shop']);
    const shop = installed.find(p => p.manifest.id === 'school.tea-shop');
    assert.equal(shop?.characters[0].greeting.text, mei.greeting.text);
    assert.equal(installed.find(p => p.manifest.id === 'school.campus')?.characters[0].name, 'Campus Mei');

    renameSync(tea, join(dirname(official), 'uninstalled'));
    const {packs: remaining} = restartPage(official);
    checkClassic(remaining);
    assert.deepEqual(remaining.map(p => p.manifest.id).sort(), [classicId, 'school.campus']);
  });
});
