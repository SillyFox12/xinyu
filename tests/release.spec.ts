import {expect, test, type Page} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {cpSync, readFileSync, symlinkSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {withFolders} from './alpha2Harness';
import {classic} from './alpha3Harness';
import {oldKey, original} from './alpha4Harness';
import {chat, proposal} from './alpha6Harness';
import {physics, withExample} from './betaHarness';

const button = (page: Page, name: string) => page.getByRole('button', {name, exact: true});
const partner = (page: Page) => button(page, 'Switch character');
const box = (page: Page) => page.getByRole('textbox', {name: 'Message'});
const lines = (page: Page) => page.locator('.incoming .chunkLine');

async function ready(page: Page, name: string) {
  await expect(partner(page)).toContainText(name);
  const start = button(page, 'Start chatting');
  if (await start.isVisible()) await start.click();
  await expect(box(page)).toBeEditable();
}

async function send(page: Page, text: string) {
  const count = await lines(page).count();
  await box(page).fill(text);
  await button(page, 'Send').click();
  await expect(lines(page)).toHaveCount(count + 1);
  await expect(page.locator('.outgoing').last()).toContainText(text);
  // A new stage can open a modal and temporarily hide the composer from accessibility queries.
  await expect(page.locator('textarea[aria-label="Message"]')).toHaveValue('');
}

// Build the actual music-free download in a disposable working directory.
// Never overwrite a contributor's Xinyu.html or include their local soundtrack.
function buildStandalone(root: string) {
  for (const dir of ['scripts', 'app', 'node_modules']) {
    symlinkSync(resolve(dir), join(root, dir), 'junction');
  }
  cpSync('public/sprites', join(root, 'public', 'sprites'), {recursive: true});
  execFileSync(process.execPath, [resolve('scripts/practice.mjs')], {cwd: root});
  return pathToFileURL(join(root, 'Xinyu.html')).href;
}

test('[REL-01] freshly packaged HTML plays all three Classic conversations offline and resumes from disk', async ({page}) =>
  withFolders(async roots => {
    const url = buildStandalone(roots.community);
    const requests: string[] = [];
    await page.route(/^https?:/, route => {
      requests.push(new URL(route.request().url()).pathname);
      return route.abort();
    });
    await page.context().setOffline(true);
    await page.goto(url);
    for (const [index, c] of classic.entries()) {
      if (index) {
        await partner(page).click();
        await page.getByRole('dialog').getByRole('button', {name: new RegExp(c.name)}).click();
      }
      await ready(page, c.name);
      await expect(page.locator('.chatHead')).toContainText('Practice mode');
      await expect(lines(page)).toHaveText([c.greeting]);
      const image = partner(page).locator('img');
      await expect(image).toHaveAttribute('src', /^data:image\//);
      await expect.poll(() => image.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await send(page, c.input);
      await expect(lines(page)).toHaveText([c.greeting, c.answer]);
    }
    await page.reload();
    const last = classic[2];
    await ready(page, last.name);
    await expect(lines(page)).toHaveText([last.greeting, last.answer]);
    await expect(button(page, 'Notebook 1')).toBeVisible();
    await box(page).fill('coffee');
    await expect(page.getByRole('alert')).toContainText('咖啡');
    await expect(button(page, 'Send')).toBeDisabled();
    expect(requests).toEqual([]);
  }));

// Feed the shipped connected client the public catalog. Only the provider is
// simulated. The server still validates the client's history, locks and quests.
test('[REL-02] with Classic removed, a later score increase earns the offer and Wu stays playable on reload', async ({page}) =>
  withExample(physics, async registry => {
    const [department] = registry.packIds;
    const student = registry.resolve(department, 'wu')!;
    const html = readFileSync('local/index.html', 'utf8');
    const turns = [
      {id: 'chen', text: '我可以进门吗？', quest: 'entry', delta: 2, answer: '请进！'},
      {id: 'chen', text: '我做完实验了。', quest: 'experiment', delta: 5, answer: '你测了几次？'},
      {id: 'chen', text: '我测了三次。', quest: '', delta: 5, answer: '我们来比较一下数据吧。'},
      {id: 'chen', text: '我愿意加入研究组。', quest: 'join', delta: 6, answer: '欢迎加入研究组！'},
      {id: 'wu', text: '我想喝咖啡。', quest: '', delta: 2, answer: '我也喜欢喝咖啡。'}
    ];
    const sent: string[] = [];
    const unexpected: string[] = [];
    await page.addInitScript(({key, data}) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.setItem(key, data);
        sessionStorage.setItem('seeded', 'yes');
      }
    }, {key: oldKey, data: original});
    await page.route('**/*', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/release') return route.fulfill({contentType: 'text/html; charset=utf-8', body: html});
      if (path === '/api/packs') return route.fulfill({json: registry.catalog});
      if (path === '/api/sfx-tracks') return route.fulfill({json: {tracks: []}});
      if (path === '/favicon.ico') return route.abort();
      if (path !== '/api/chat') {
        unexpected.push(path);
        return route.abort();
      }
      const body = route.request().postDataJSON();
      const step = turns[sent.length];
      expect(body.packId).toBe(department);
      expect(body.id).toBe(step.id);
      expect(body.text).toBe(step.text);
      expect(body.locked).toContain('coffee');
      sent.push(body.text);
      const answer = proposal(body.text, step.quest ? [step.quest] : [], step.delta);
      const {response, result} = await chat(registry, body, {...answer, character_reply_hanzi: step.answer});
      return route.fulfill({status: response.status, json: result});
    });

    const score = page.getByRole('progressbar', {name: 'Reputation'});
    const offer = page.getByText('Professor Chen invited you to join the research group.', {exact: true});
    const join = button(page, 'Join the research group');
    const wu = page.getByRole('dialog').getByRole('button', {name: student.name});
    await page.goto('/release');
    await ready(page, 'Professor Chen');
    await expect(page.locator('.chatHead')).toContainText('Orientation');
    await expect(button(page, 'Notebook 2')).toBeVisible();
    await expect(score).toHaveAttribute('aria-valuenow', '38');
    await send(page, turns[0].text);
    await send(page, turns[1].text);
    await expect(score).toHaveAttribute('aria-valuenow', '45');
    await expect(offer).toBeHidden();
    await expect(join).toHaveCount(0);
    await page.reload();
    await ready(page, 'Professor Chen');
    await expect(page.locator('.outgoing')).toHaveCount(2);
    await send(page, turns[2].text);
    await ready(page, 'Professor Chen');
    await expect(score).toHaveAttribute('aria-valuenow', '50');
    await expect(page.locator('.chatHead')).toContainText('Research');
    await expect(offer).toBeVisible();
    await expect(join).toBeEnabled();
    await partner(page).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(wu.and(page.locator(':enabled'))).toHaveCount(0);
    await page.keyboard.press('Escape');

    await send(page, turns[3].text);
    await expect(page.getByText('All objectives complete')).toBeVisible();
    await partner(page).click();
    await wu.click();
    await ready(page, student.name);
    await box(page).fill('COFFEE');
    await expect(page.getByRole('alert')).toContainText('咖啡');
    await expect(button(page, 'Send')).toBeDisabled();
    await send(page, turns[4].text);
    await page.reload();
    await ready(page, student.name);
    await expect(page.locator('.outgoing')).toHaveCount(1);
    await expect(lines(page).last()).toHaveText(turns[4].answer);
    await expect(offer).toBeHidden();
    await partner(page).click();
    await page.getByRole('dialog').getByRole('button', {name: /Professor Chen/}).click();
    await ready(page, 'Professor Chen');
    await expect(page.locator('.outgoing')).toHaveCount(4);
    await expect(page.getByText('All objectives complete')).toBeVisible();
    await expect(offer).toBeHidden();
    expect(sent).toEqual(turns.map(t => t.text));
    expect(unexpected).toEqual([]);
    expect(await page.evaluate(key => localStorage.getItem(key), oldKey)).toBe(original);
  }));
