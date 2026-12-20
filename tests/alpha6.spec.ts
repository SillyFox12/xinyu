import {expect, test, type Page} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {assistant, calibration, chat, mentor, proposal, registryFor, type Message} from './alpha6Harness';
import {correction} from './fixture';

let bundle: string;
function client() {
  if (bundle) return bundle;
  const contents = [
    "import {createRoot} from 'react-dom/client';",
    "import Game from './app/Game';",
    "createRoot(document.getElementById('root')).render(<Game {...window.session}/>);"
  ].join('\n');
  if (process.env.ESBUILD_BINARY_PATH) {
    bundle = execFileSync(process.env.ESBUILD_BINARY_PATH, ['--loader=tsx', '--bundle', '--jsx=automatic', '--minify'],
      {input: contents, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024});
  } else {
    const {buildSync} = createRequire(join(process.cwd(), 'package.json'))('esbuild');
    bundle = buildSync({stdin: {contents, loader: 'tsx', resolveDir: process.cwd()},
      bundle: true, write: false, jsx: 'automatic', minify: true}).outputFiles[0].text;
  }
  return bundle;
}

const partner = (page: Page) => page.getByRole('button', {name: 'Switch character'});
const message = (page: Page) => page.getByRole('textbox', {name: 'Message'});
const score = (page: Page) => page.getByRole('progressbar', {name: /reputation/i});
const romance = /affection|flirty|blushing|building chemistry|after hours|♥/i;

async function dismissBriefing(page: Page) {
  const start = page.getByRole('button', {name: 'Start chatting'});
  if (await start.isVisible()) await start.click();
}

// Feed the actual Game the registry's catalog. In AI mode even rejected
// proposals pass through the real chat handler. Only the provider is mocked.
async function mount(page: Page, answer?: (text: string, index: number) => object) {
  const registry = await registryFor();
  const calls: Message[][] = [];
  await page.route('**/alpha6-session', route => route.fulfill({
    contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><div id="root"></div>'
  }));
  await page.route('**/api/sfx-tracks', route => route.fulfill({json: {tracks: []}}));
  await page.route('**/api/chat', async route => {
    if (!answer) return route.abort();
    const body = route.request().postDataJSON();
    const turn = answer(body.text, calls.length);
    const outcome = await chat(registry, body, turn, turn);
    calls.push(...outcome.calls);
    await route.fulfill({status: outcome.response.status, json: outcome.result});
  });
  await page.goto('/alpha6-session');
  await page.evaluate(session => {Object.assign(window, {session});}, {...registry.catalog, practiceMode: !answer});
  await page.addScriptTag({content: client()});
  await expect(partner(page)).toContainText(mentor.name);
  return calls;
}

async function submit(page: Page, text: string) {
  await message(page).fill(text);
  await page.getByRole('button', {name: 'Send', exact: true}).click();
}

test('[PRO-01] the briefing, reputation bar, objectives and hints belong to the active mentorship', async ({page}) => {
  await mount(page);
  await expect(page.getByRole('heading', {name: 'Induction'}).first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText(romance);
  await dismissBriefing(page);
  await expect(score(page)).toBeVisible();
  await expect(score(page)).toHaveAttribute('aria-valuemin', '0');
  await expect(score(page)).toHaveAttribute('aria-valuemax', '200');
  await expect(score(page)).toHaveAttribute('aria-valuenow', '40');
  await expect(page.locator('aside')).toContainText('Calibrate the lens');
  await page.getByRole('button', {name: /Need a hint/i}).click();
  await page.getByRole('button', {name: new RegExp(calibration.text)}).click();
  await expect(message(page)).toHaveValue(calibration.text);
  await submit(page, calibration.text);
  await expect(page.locator('.chatHead')).toContainText('Research');
  await dismissBriefing(page);
  await page.getByRole('button', {name: /Need a hint/i}).click();
  await expect(page.getByRole('button', {name: /我来写报告/})).toBeVisible();
  await expect(page.locator('body')).not.toContainText(romance);
});

test('[PRO-01] a practice correction displays a single reputation reward and updates the bar', async ({page}) => {
  await mount(page);
  await dismissBriefing(page);
  await submit(page, correction.user_original);
  await page.getByRole('button', {name: /1 Grammar Tip/}).click();
  await page.getByRole('button', {name: 'Practice Corrected Sentence'}).click();
  const before = await score(page).getAttribute('aria-valuenow', {timeout: 5000});
  await page.getByRole('textbox', {name: 'Corrected sentence'}).fill(correction.corrected_hanzi);
  await page.getByRole('button', {name: 'Check sentence'}).click();
  await expect(page.locator('.drillResult')).toContainText(/\+1.*reputation/i);
  await expect(score(page)).toHaveAttribute('aria-valuenow', String(Number(before) + 1));
  await expect(page.locator('body')).not.toContainText(romance);
});

test('[AI-01] switching partners isolates model history and returning restores only Chen’s dialogue', async ({page}) => {
  const calls = await mount(page, (text, index) => index === 2
    ? {...proposal(text, [], 0), character_reply_hanzi: '请给我看看笔记。'}
    : proposal(text, [], 0));
  const first = '我的笔记是蓝色的。';
  const second = '我找到了信号。';
  for (const [index, [name, text]] of [[mentor.name, first], [assistant.name, second], [mentor.name, '再看一次。']].entries()) {
    if (index) {
      await partner(page).click();
      await page.getByRole('dialog').getByRole('button', {name: new RegExp(name)}).click();
      await expect(partner(page)).toContainText(name);
    }
    await dismissBriefing(page);
    await submit(page, text);
    await expect(message(page)).toHaveValue('');
  }
  expect(calls).toHaveLength(3);
  expect(calls[1].slice(1)).toEqual([
    {role: 'assistant', content: assistant.greeting.text}, {role: 'user', content: second}
  ]);
  expect(calls[2].slice(1)).toEqual([
    {role: 'assistant', content: mentor.greeting.text}, {role: 'user', content: first},
    {role: 'assistant', content: proposal(first).character_reply_hanzi}, {role: 'user', content: '再看一次。'}
  ]);
  expect(JSON.stringify(calls[2])).not.toContain(assistant.personality);
});

for (const failure of ['duplicate', 'invalid score'] as const) {
  test('[AI-01] ' + failure + ' preserves the draft and save until a valid resubmission', async ({page}) => {
    const attempts = failure === 'duplicate' ? 2 : 1;
    const calls = await mount(page, (text, index) => {
      if (index >= attempts) return proposal(text);
      return failure === 'duplicate'
        ? {...proposal(text), character_reply_hanzi: mentor.greeting.text}
        : proposal(text, [], 999);
    });
    await dismissBriefing(page);
    const snapshot = () => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)
      .filter(([key]) => key.startsWith('xinyu.'))));
    const before = await snapshot();
    const draft = '实验准备好了。';
    await submit(page, draft);
    await expect(page.getByRole('alert')).toBeVisible();
    expect(calls).toHaveLength(attempts);
    await expect(message(page)).toHaveValue(draft);
    await expect(page.locator('.outgoing')).toHaveCount(0);
    expect(await snapshot()).toEqual(before);
    await page.getByRole('button', {name: 'Send', exact: true}).click();
    await expect(message(page)).toHaveValue('');
    await expect(page.locator('.outgoing')).toHaveCount(1);
    await expect(page.locator('.outgoing')).toContainText(draft);
    expect(calls).toHaveLength(attempts + 1);
  });
}
