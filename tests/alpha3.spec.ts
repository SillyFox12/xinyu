import {test, expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {classic, resolve, starterId, starterRegistry} from './alpha3Harness';
import {minimalPack} from '../lib/packFormat';
import {reply} from './fixture';

test('[CLS-01] Classic UI switches partners, shows each tip and exchanges messages with mocked AI', async ({page}) => {
  const requests: {id: string; history: {role: string; content: string}[]}[] = [];
  await page.route('**/api/chat', async route => {
    const body = route.request().postDataJSON();
    requests.push(body);
    await route.fulfill({json: {
      ...reply, newly_learned_words: [], completed_micro_quests: [],
      grammar_correction: {...reply.grammar_correction, user_original: body.text}
    }});
  });
  await page.goto('/');
  for (const [index, partner] of classic.entries()) {
    if (index) {
      await page.getByRole('button', {name: 'Switch character'}).click();
      await page.getByRole('dialog').getByRole('button', {name: new RegExp(partner.name)}).click();
    }
    await page.getByRole('button', {name: 'Start chatting'}).click();
    const lines = page.locator('.incoming .chunkLine');
    await expect(lines).toHaveText([partner.greeting]);
    await page.getByRole('button', {name: 'Grammar tip'}).click();
    await expect(page.locator('.incoming .tip')).toContainText(partner.tip);
    await page.getByRole('textbox', {name: 'Message'}).fill('你好！');
    await page.getByRole('button', {name: 'Send', exact: true}).click();
    await expect(lines).toHaveText([partner.greeting, reply.character_reply_hanzi]);
    expect(requests).toHaveLength(index + 1);
    expect(requests[index].history).toEqual([{role: 'assistant', content: partner.greeting}]);
  }
});

// Mount the real client with the serializable pack list from an isolated
// registry. The test never moves the player's content or changes their save.
function practiceBundle(packs: unknown[]) {
  const entry = [
    "import {createRoot} from 'react-dom/client';",
    "import Game from './app/Game';",
    'const packs = ' + JSON.stringify(packs) + ';',
    "createRoot(document.getElementById('root')).render(<Game practiceMode packs={packs}/>);"
  ].join('\n');
  if (process.env.ESBUILD_BINARY_PATH) {
    return execFileSync(process.env.ESBUILD_BINARY_PATH, [
      '--loader=tsx', '--bundle', '--jsx=automatic', '--minify'
    ], {input: entry, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024});
  }
  const {buildSync} = createRequire(join(process.cwd(), 'package.json'))('esbuild');
  return buildSync({stdin: {contents: entry, loader: 'tsx', resolveDir: process.cwd()},
    bundle: true, write: false, jsx: 'automatic', minify: true}).outputFiles[0].text;
}

test('[CLS-02] the two-file pack alone starts an offline game and completes a first exchange', async ({page}) => {
  const registry = await starterRegistry();
  const mei = resolve(registry, starterId, 'mei');
  const manifest = JSON.parse(minimalPack['manifest.json']);
  const bundle = practiceBundle([{manifest, characters: [mei]}]);
  const unexpected: string[] = [];
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/isolated') return route.fulfill({
      contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><div id="root"></div>'
    });
    if (path === '/api/sfx-tracks') return route.fulfill({json: {tracks: []}});
    if (path.startsWith('/api/') || /^\/sprites\/(lin|su|ye)\//.test(path)) unexpected.push(path);
    return route.abort();
  });
  await page.goto('/isolated');
  await page.addScriptTag({content: bundle});
  const lines = page.locator('.incoming .chunkLine');
  await expect(lines).toHaveText([mei.greeting.text]);
  const start = page.getByRole('button', {name: 'Start chatting'});
  if (await start.isVisible()) await start.click();
  await expect(page.getByText(/Lin Xiaoyu|Su Fei|Ye Lan|Building chemistry|After hours/)).toHaveCount(0);
  const message = '我喜欢喝茶。';
  await page.getByRole('textbox', {name: 'Message'}).fill(message);
  await page.getByRole('button', {name: 'Send', exact: true}).click();
  await expect(page.locator('.outgoing')).toContainText(message);
  await expect(lines).toHaveCount(2);
  await expect(lines.last()).toHaveText(/\p{Script=Han}/u);
  await expect(lines.last()).not.toHaveText(mei.greeting.text);
  expect(unexpected).toEqual([]);
});
