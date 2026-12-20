import {test, expect, type Page} from '@playwright/test';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {handleChat} from '../lib/chat';
import {minimalPack, validatePack} from '../lib/packFormat';
import {reply} from './fixture';
import legacy from './fixtures/xinyu.game.v1.json' with {type: 'json'};
import classic from '../content/xinyu-classic/manifest.json' with {type: 'json'};

const legacyKey = 'xinyu.game.v1';
const raw = JSON.stringify(legacy);

// Seed only the first navigation in each fresh Playwright context. Reloading
// must exercise persistence rather than reinstalling the fixture.
async function seed(page: Page, value = raw, failure?: 'read' | 'write') {
  await page.addInitScript(({key, value, failure}) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(key, value);
    if (failure === 'read') {
      Storage.prototype.getItem = () => {throw new DOMException('Disabled', 'SecurityError');};
    }
    if (failure === 'write') {
      Storage.prototype.setItem = () => {throw new DOMException('Full', 'QuotaExceededError');};
    }
  }, {key: legacyKey, value, failure});
}

test('[SAV-01] the legacy player resumes Su, then Lin with a completed drill even after reload', async ({page}) => {
  await seed(page);
  await page.goto('/');
  await page.getByRole('button', {name: 'Start chatting'}).click();
  await expect(page.getByRole('button', {name: 'Switch character'})).toContainText('Su Fei');
  await expect(page.locator('.outgoing')).toContainText(legacy.stories.su.turns[0].text);
  await expect(page.locator('.affection strong')).toHaveText('9');
  await expect(page.getByRole('switch', {name: 'Pinyin'})).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('switch', {name: 'Highlight Known Chunks'})).toHaveAttribute('aria-checked', 'false');
  await page.getByRole('button', {name: 'Switch character'}).click();
  await page.getByRole('button', {name: /Lin Xiaoyu/}).click();
  await page.getByRole('button', {name: 'Start chatting'}).click();
  for (const reload of [false, true]) {
    if (reload) await page.reload();
    await expect(page.locator('.outgoing')).toHaveCount(3);
    await expect(page.locator('.drillResult')).toHaveCount(1);
    await expect(page.locator('.affection strong')).toHaveText('28');
    await expect(page.getByRole('button', {name: 'Notebook 2'})).toBeVisible();
  }
});

for (const scenario of ['invalid JSON', 'invalid story', 'read', 'write'] as const) {
  test('[SAV-01] warn and preserve the original bytes after ' + scenario + ' failure', async ({page}) => {
    const invalid = structuredClone(legacy);
    Reflect.deleteProperty(invalid.stories.lin, 'turns');
    const value = scenario === 'invalid JSON' ? raw.slice(0, -1)
      : scenario === 'invalid story' ? JSON.stringify(invalid) : raw;
    await seed(page, value, scenario === 'read' || scenario === 'write' ? scenario : undefined);
    await page.goto('/');
    await expect(page.getByRole('alert').filter({hasText: /storage|save|recover|memory/i})).toBeVisible();
    // Named access remains available in the simulated getItem failure.
    expect(await page.evaluate(key => window.localStorage[key], legacyKey)).toBe(value);
    if (scenario === 'read' || scenario === 'write') {
      await page.reload();
      await page.getByRole('button', {name: 'Start chatting'}).click();
      await expect(page.locator('.outgoing')).toContainText(legacy.stories.su.turns[0].text);
    }
  });
}

test('[LRN-02] an unauthorized AI write rejects the entire turn before any progress or learning changes', async ({page}) => {
  await seed(page);
  let requests = 0;
  await page.route('**/api/chat', async route => {
    const body = route.request().postDataJSON();
    const request = new Request('http://localhost/api/chat', {method: 'POST', body: JSON.stringify(body)});
    const response = await handleChat(request, 'synthetic-key', async () => {
      requests++;
      const forged = {
        ...reply, grammar_correction: {...reply.grammar_correction, user_original: body.text},
        newly_learned_words: [], learnedWords: [], practiced: true, mandarin_usage_count: 500
      };
      return Response.json({choices: [{message: {content: JSON.stringify(forged)}}]});
    });
    await route.fulfill({status: response.status, json: await response.json()});
  });
  await page.goto('/');
  await page.getByRole('button', {name: 'Start chatting'}).click();
  const snapshot = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)
    .filter(([key]) => key.startsWith('xinyu.'))));
  const before = await snapshot();
  const box = page.getByRole('textbox', {name: 'Message'});
  await box.fill('咖啡');
  await page.getByRole('button', {name: 'Send', exact: true}).click();
  await expect(page.getByRole('alert').filter({hasText: /format|invalid|rejected/i})).toBeVisible();
  expect(requests).toBe(1);
  await expect(box).toHaveValue('咖啡');
  await expect(page.locator('.outgoing')).toHaveCount(1);
  await expect(page.locator('.affection strong')).toHaveText('9');
  expect(await snapshot()).toEqual(before);
});

test('[LRN-01] a missing scene image leaves the original notebook entry readable and exportable', async ({page}) => {
  await seed(page);
  await page.route('**/sprites/lin/25.svg', route => route.fulfill({status: 404}));
  await page.goto('/');
  await page.getByRole('button', {name: 'Start chatting'}).click();
  await page.getByRole('button', {name: 'Notebook 2'}).click();
  const notebook = page.getByRole('dialog');
  const phrase = notebook.locator('article').filter({hasText: '说实话'});
  await expect(phrase).toContainText('Lin Xiaoyu');
  await expect(phrase).toContainText('to be honest');
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    notebook.getByRole('button', {name: /Text only/}).click()
  ]);
  const parts: Buffer[] = [];
  for await (const part of await download.createReadStream()) parts.push(Buffer.from(part));
  const text = Buffer.concat(parts).toString('utf8');
  expect(text).toContain('说实话');
  expect(text).not.toMatch(/<img|\[sound:|coffee/);
});

// Reuse one bundle to mount the actual offline Game with different packs on
// the same origin. No installation UI or filesystem discovery is needed.
let bundle: string;
async function mount(page: Page, id: string, name = 'Mei', version = '1.0.0', stages?: typeof classic.stages) {
  if (!bundle) {
    const {buildSync} = createRequire(join(process.cwd(), 'package.json'))('esbuild');
    const contents = [
      "import {createRoot} from 'react-dom/client';",
      "import Game from './app/Game';",
      "createRoot(document.getElementById('root')).render(<Game practiceMode packs={[window.testPack]}/>);"
    ].join('\n');
    bundle = buildSync({stdin: {contents, loader: 'tsx', resolveDir: process.cwd()},
      bundle: true, write: false, jsx: 'automatic', minify: true}).outputFiles[0].text;
  }
  const file = 'characters/mei/character.json';
  const character = JSON.parse(minimalPack[file]);
  const manifest = {...JSON.parse(minimalPack['manifest.json']), id, version, stages};
  const {pack} = validatePack({
    'manifest.json': JSON.stringify(manifest),
    [file]: JSON.stringify({...character, name, greeting: {
      text: '咖啡还是茶？', pronunciation: 'Kāfēi háishi chá?', translation: 'Coffee or tea?'
    }})
  });
  expect(pack).toBeTruthy();
  await page.route('**/alpha4-session', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><div id="root"></div>'
  }), {times: 1});
  await page.goto('/alpha4-session');
  await page.evaluate(data => {Object.assign(window, {testPack: data});}, pack);
  await page.addScriptTag({content: bundle});
  if (!stages) await expect(page.getByRole('button', {name: 'Switch character'})).toContainText(name);
}

async function send(page: Page, text: string) {
  const box = page.getByRole('textbox', {name: 'Message'});
  await box.fill(text);
  await page.getByRole('button', {name: 'Send', exact: true}).click();
  await expect(box).toHaveValue('');
  await expect(page.locator('.outgoing').last()).toContainText(text);
}

test('[SAV-02] two packs with the same character ID and display name keep independent histories', async ({page}) => {
  await mount(page, 'school.tea');
  await send(page, '我喜欢茶。');
  await mount(page, 'school.cafe');
  await expect(page.locator('.outgoing')).toHaveCount(0);
  await send(page, '你好吗？');
  await mount(page, 'school.tea', 'Renamed Mei', '2.0.0');
  await expect(page.locator('.outgoing')).toHaveCount(1);
  await expect(page.locator('.outgoing')).toContainText('我喜欢茶。');
});

test('[SAV-03] a stage redesign blocks resumption and warns, then rollback restores the same conversation', async ({page}) => {
  const id = 'school.tea';
  await mount(page, id);
  await send(page, '我喜欢茶。');
  await mount(page, id, 'Mei', '2.0.0', classic.stages);
  await expect(page.getByRole('alert').filter({hasText: /stage|incompatible|progression/i})).toBeVisible();
  await expect(page.locator('.outgoing')).toHaveCount(0);
  await mount(page, id);
  await expect(page.locator('.outgoing')).toHaveCount(1);
  await expect(page.locator('.outgoing')).toContainText('我喜欢茶。');
});

test('[LRN-01] a genuine capture stays locked, highlighted and mastered after switching Mandarin packs', async ({page}) => {
  await mount(page, 'school.cafe', 'Original Mei');
  await send(page, '我喜欢喝coffee。');
  await expect(page.getByRole('button', {name: 'Notebook 1'})).toBeVisible();
  await mount(page, 'school.tea', 'New Mei');
  const box = page.getByRole('textbox', {name: 'Message'});
  await box.fill('COFFEE');
  await expect(page.getByRole('alert').filter({hasText: /coffee/i})).toContainText('咖啡');
  await expect(page.getByRole('button', {name: 'Send', exact: true})).toBeDisabled();
  const mark = page.locator('.incoming .chunkLine').first().locator('mark').filter({hasText: '咖啡'});
  await expect(mark).toHaveAttribute('data-status', 'learning');
  for (const text of ['咖啡，咖啡！', '我喜欢咖啡。', '你喝咖啡吗？']) await send(page, text);
  await expect(mark).toHaveAttribute('data-status', 'mastered');
  await mount(page, 'school.cafe', 'Renamed Mei');
  await expect(mark).toHaveAttribute('data-status', 'mastered');
  await page.getByRole('button', {name: 'Notebook 1'}).click();
  const entry = page.getByRole('dialog').locator('article');
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText('Original Mei');
  await expect(entry).toContainText('Mastered');
});
