import {test, expect, type Page} from '@playwright/test';
import {fork, type ChildProcess} from 'node:child_process';
import {once} from 'node:events';
import {cpSync, renameSync, rmdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname, join} from 'node:path';
import {documents, manifestFile, mei, withFolders, writePack} from './alpha2Harness';
import {restartPage} from './alpha5Harness';
import {reply} from './fixture';

type Installation = {mods: string; restart: () => Promise<void>};

// Copy the shipped HTML once. The same browser, origin and client build must
// see the changed folders after a real launcher restart.
async function withLauncher(page: Page, run: (installation: Installation) => Promise<void>, classic = true) {
  await withFolders(async ({official, community}) => {
    const cwd = dirname(official);
    cpSync('local/index.html', join(cwd, 'local/index.html'));
    if (classic) cpSync('content/xinyu-classic', join(official, 'xinyu-classic'), {recursive: true});
    await page.route('**/api/chat', route => {
      const {text} = route.request().postDataJSON();
      return route.fulfill({json: {
        ...reply, newly_learned_words: [], completed_micro_quests: [],
        grammar_correction: {...reply.grammar_correction, user_original: text}
      }});
    });

    let child: ChildProcess | undefined;
    let port = 0;
    async function stop() {
      if (!child || child.exitCode !== null || child.signalCode !== null) return;
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    async function restart() {
      await page.goto('about:blank');
      await stop();
      child = fork(join(process.cwd(), 'tests/fixtures/alpha5Launcher.mjs'), [String(port)], {
        cwd, execArgv: [], env: {...process.env, OPENROUTER_API_KEY: 'test-only'}
      });
      const [bound] = await Promise.race([
        once(child, 'message'),
        once(child, 'exit').then(([code]) => {throw Error('Launcher exited before startup with code ' + code);})
      ]);
      port = bound;
      const response = await page.goto('http://127.0.0.1:' + port + '/');
      expect(response?.status()).toBe(200);
    }
    try {
      await run({mods: community, restart});
    } finally {
      await stop();
    }
  });
}

function install(mods: string, folder = 'Tea Shop', version = '1.0.0') {
  const files = documents('school.tea-shop', {...mei, name: 'Mei'});
  files[manifestFile] = JSON.stringify({...JSON.parse(files[manifestFile]), version});
  return writePack(mods, folder, files);
}

const partner = (page: Page) => page.getByRole('button', {name: 'Switch character'});
const message = (page: Page) => page.getByRole('textbox', {name: 'Message'});
const classicPartner = /Lin Xiaoyu|Su Fei|Ye Lan/;

async function ready(page: Page) {
  await expect(partner(page)).toBeVisible();
  const start = page.getByRole('button', {name: 'Start chatting'});
  if (await start.isVisible()) await start.click();
}

// Proposed accessible controls for the pack manager. Keep the UI vocabulary
// here so the lifecycle assertions don't depend on a particular layout.
async function manage(page: Page) {
  const button = page.getByRole('button', {name: /^(manage packs|content packs|packs|mods)$/i});
  await expect(button).toBeVisible();
  await button.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return (name: string) => dialog.getByRole('group', {name, exact: true});
}

async function chooseTea(page: Page) {
  const pack = await manage(page);
  await pack('Tea Shop').getByRole('button', {name: /play|select|switch/i}).click();
  await expect(partner(page)).toContainText('Mei');
  await expect(page.locator('.incoming .chunkLine').first()).toHaveText(mei.greeting.text);
}

async function send(page: Page, text: string) {
  await message(page).fill(text);
  await page.getByRole('button', {name: 'Send', exact: true}).click();
  await expect(message(page)).toHaveValue('');
  await expect(page.locator('.outgoing').last()).toContainText(text);
}

test('[MOD-01] the Next.js client can select and chat with a newly discovered partner', async ({page}) => {
  test.setTimeout(120_000);
  await withFolders(async ({official, community}) => {
    cpSync('content/xinyu-classic', join(official, 'xinyu-classic'), {recursive: true});
    install(community);
    // Mount the real Game using exactly the props returned by the server
    // component. Never inject the missing pack into the client ourselves.
    const props = restartPage(official);
    const {buildSync} = createRequire(join(process.cwd(), 'package.json'))('esbuild');
    const contents = [
      "import {createRoot} from 'react-dom/client';",
      "import Game from './app/Game';",
      "createRoot(document.getElementById('root')).render(<Game {...window.pageProps}/>);"
    ].join('\n');
    const bundle = buildSync({stdin: {contents, loader: 'tsx', resolveDir: process.cwd()},
      bundle: true, write: false, jsx: 'automatic', minify: true}).outputFiles[0].text;
    await page.route('**/alpha5-session', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><div id="root"></div>'
    }));
    await page.route('**/api/sfx-tracks', route => route.fulfill({json: {tracks: []}}));
    await page.goto('/alpha5-session');
    await page.evaluate(data => {Object.assign(window, {pageProps: data});}, props);
    await page.addScriptTag({content: bundle});
    await ready(page);
    await chooseTea(page);
    await send(page, '我想喝茶。');
    await expect(page.locator('.incoming .chunkLine')).toHaveCount(2);
  });
});

for (const state of ['missing', 'empty']) {
  test('[MOD-01] launcher can play Classic when mods is ' + state, async ({page}) => {
    await withLauncher(page, async ({mods, restart}) => {
      if (state === 'missing') rmdirSync(mods);
      await restart();
      await ready(page);
      await expect(partner(page)).toContainText(classicPartner);
      await send(page, '你好！');
    });
  });
}

test('[MOD-01] dropping a folder next to Classic makes its character playable after launcher restart', async ({page}) => {
  await withLauncher(page, async ({mods, restart}) => {
    await restart();
    await ready(page);
    await expect(partner(page)).toContainText(classicPartner);
    install(mods);
    await restart();
    await ready(page);
    await chooseTea(page);
    const [request] = await Promise.all([page.waitForRequest('**/api/chat'), send(page, '我想喝茶。')]);
    expect(request.postDataJSON()).toMatchObject({packId: 'school.tea-shop', id: 'mei'});
  });
});

test('[MOD-02] active packs stay playable alongside an invalid folder with an actionable reason', async ({page}) => {
  await withLauncher(page, async ({mods, restart}) => {
    install(mods);
    writePack(mods, 'Broken Shop', {[manifestFile]: '{'});
    await restart();
    await ready(page);
    const pack = await manage(page);
    await expect(pack('Xinyu Classic')).toContainText(/\bactive\b/i);
    await expect(pack('Tea Shop')).toContainText(/\bactive\b/i);
    const broken = pack('Broken Shop');
    await expect(broken).toContainText(/\binvalid\b/i);
    await expect(broken).toContainText(/manifest\.json|malformed JSON|parse JSON/i);
    await expect(broken.getByRole('button', {name: /play|select|switch|enable/i}).and(page.locator(':enabled'))).toHaveCount(0);
  });
});

test('[MOD-02] disabling the selected pack falls back to Classic and preserves the story on re-enable', async ({page}) => {
  await withLauncher(page, async ({mods, restart}) => {
    install(mods);
    await restart();
    await ready(page);
    await chooseTea(page);
    await send(page, '我想喝绿茶。');
    const pack = await manage(page);
    await pack('Tea Shop').getByRole('button', {name: /disable/i}).click();
    await expect(partner(page)).toContainText(classicPartner);
    await expect(page.locator('.outgoing')).toHaveCount(0);

    await restart();
    await ready(page);
    await expect(partner(page)).toContainText(classicPartner);
    const disabled = (await manage(page))('Tea Shop');
    await expect(disabled).toContainText(/\bdisabled\b/i);
    await expect(disabled).toContainText(/player|user|by you|you disabled|manually/i);
    await expect(disabled.getByRole('button', {name: /play|select|switch/i}).and(page.locator(':enabled'))).toHaveCount(0);
    await disabled.getByRole('button', {name: /enable/i}).click();
    await disabled.getByRole('button', {name: /play|select|switch/i}).click();
    await expect(partner(page)).toContainText('Mei');
    await expect(page.locator('.outgoing')).toHaveText(['我想喝绿茶。']);
  });
});

test('[MOD-02] removal falls back to Classic and a compatible reinstall in another folder restores only its own story', async ({page}) => {
  await withLauncher(page, async ({mods, restart}) => {
    const folder = install(mods);
    await restart();
    await ready(page);
    await chooseTea(page);
    await send(page, '我要一杯茶。');
    renameSync(folder, join(dirname(mods), 'uninstalled'));
    await restart();
    await ready(page);
    await expect(partner(page)).toContainText(classicPartner);
    await expect(page.locator('.outgoing')).toHaveCount(0);
    await send(page, '早上好！');

    install(mods, 'New folder', '1.0.1');
    await restart();
    await ready(page);
    await chooseTea(page);
    await expect(page.locator('.outgoing')).toHaveText(['我要一杯茶。']);
    await expect(page.locator('.incoming .chunkLine').last()).toHaveText(reply.character_reply_hanzi);
  });
});

test('[MOD-02] removing the last pack leaves an explanation and no stale conversation', async ({page}) => {
  await withLauncher(page, async ({mods, restart}) => {
    const folder = install(mods);
    await restart();
    await ready(page);
    await expect(partner(page)).toContainText('Mei');
    await send(page, '你好！');
    renameSync(folder, join(dirname(mods), 'uninstalled'));
    await restart();
    await expect(page.getByText(/no (playable|active|available|installed) (characters|packs)/i)).toBeVisible();
    await expect(message(page)).toHaveCount(0);
    await expect(page.locator('.outgoing')).toHaveCount(0);
  }, false);
});
