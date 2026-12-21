import {expect, test, type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {loadRegistry} from '../lib/packRegistry';
import {withFolders, writePack} from './alpha2Harness';
import {chat, labId, proposal} from './alpha6Harness';
import {access, congrats, files, invitation, notes, scenario, session, type Scenario} from './alpha7Harness';
import {capture} from './fixture';

const html = readFileSync('local/index.html', 'utf8');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
const partner = (page: Page) => page.getByRole('button', {name: 'Switch character'});
const score = (page: Page) => page.getByRole('progressbar', {name: 'Reputation'});
const box = (page: Page) => page.getByRole('textbox', {name: 'Message'});
const objective = (page: Page) => page.getByRole('button', {name: 'Accept the research offer'});

// The shipped client uses the real catalog and chat handler. Only transport
// and the model are replaced. Each navigation rereads the browser's own save.
async function play(page: Page, config: Scenario, seed: Record<string, string> = {}) {
  let registry!: Awaited<ReturnType<typeof loadRegistry>>;
  await withFolders(async roots => {
    const art = Object.fromEntries([25, 50, 75, 100].map(n => ['sprites/' + n + '.png', png]));
    writePack(roots.community, 'Research', {...files(config), ...art});
    registry = await loadRegistry({officialRoot: roots.official, communityRoot: roots.community});
  });
  expect(registry.packIds, JSON.stringify(registry.catalog.errors)).toEqual([labId]);
  await page.addInitScript(values => {
    if (!sessionStorage.getItem('initialized')) {
      for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
      sessionStorage.setItem('initialized', 'yes');
    }
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      set.call(this, key, value);
      if (this === localStorage && key === 'xinyu.game.v2') {
        sessionStorage.setItem('writes', String(Number(sessionStorage.getItem('writes')) + 1));
      }
    };
  }, seed);
  const requests: {id: string; history: {content: string}[]}[] = [];
  await page.route('**/*', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/alpha7') return route.fulfill({contentType: 'text/html; charset=utf-8', body: html});
    if (path === '/api/packs') return route.fulfill({json: registry.catalog});
    if (path === '/api/sfx-tracks') return route.fulfill({json: {tracks: []}});
    if (path === '/api/pack-asset') return route.fulfill({body: png, contentType: 'image/png'});
    if (path !== '/api/chat') return route.abort();
    const body = route.request().postDataJSON();
    requests.push(body);
    const text: string = body.text;
    const quests = config.quests.filter(q => text.includes(q.keywords)).map(q => q.id);
    const delta = text.includes('实验') ? 10 : text.includes('练习') ? 5 : text.includes('扣分') ? -1 : 0;
    const answer = {...proposal(text, quests, delta), character_reply_hanzi: '已记录第' + requests.length + '次。',
      newly_learned_words: text.includes('coffee') ? [capture] : []};
    const {response, result} = await chat(registry, body, answer);
    return route.fulfill({status: response.status, json: result});
  });
  await page.goto('/alpha7');
  await ready(page);
  return requests;
}

async function ready(page: Page) {
  await expect(partner(page)).toBeVisible();
  const start = page.getByRole('button', {name: 'Start chatting'});
  if (await start.isVisible()) await start.click();
  await expect(box(page)).toBeEditable();
}

async function send(page: Page, text: string) {
  await box(page).fill(text);
  await page.getByRole('button', {name: 'Send', exact: true}).click();
  await expect(box(page)).toHaveValue('');
  await expect(page.locator('.outgoing').last()).toContainText(text);
}

const writes = (page: Page) => page.evaluate(() => Number(sessionStorage.getItem('writes')));

test('[STA-01] both partners can use a shared fact after ten more turns and restart, but only Chen has the notes', async ({page}) => {
  const config = scenario();
  const inspect = {on: 'questCompleted' as const, questId: 'inspect'};
  config.reactions.push(
    {...inspect, id: 'use-lab', when: {facts: [access]}, message: 'Shared lab is open.'},
    {...inspect, id: 'use-notes', when: {facts: [notes]}, message: 'Private notes found.'}
  );
  const requests = await play(page, config);
  await send(page, '进门。');
  for (let n = 1; n <= 10; n++) await send(page, '第' + n + '次测量。');
  await page.reload();
  await ready(page);
  await send(page, '检查记录。');
  expect(requests.at(-1)?.history.some(m => m.content.includes('进门'))).toBe(false);
  await expect(page.getByText('Shared lab is open.', {exact: true})).toBeVisible();
  await expect(page.getByText('Private notes found.', {exact: true})).toBeVisible();
  await partner(page).click();
  await page.getByRole('dialog').getByRole('button', {name: /Tutor Wu/}).click();
  await expect(partner(page)).toContainText('Tutor Wu');
  await ready(page);
  await page.reload();
  await ready(page);
  await expect(partner(page)).toContainText('Tutor Wu');
  await send(page, '检查记录。');
  expect(requests.at(-1)?.id).toBe('wu');
  await expect(page.getByText('Shared lab is open.', {exact: true})).toBeVisible();
  await expect(page.getByText('Private notes found.', {exact: true})).toHaveCount(0);
});

test('[EVT-17] the research quest becomes playable at 50 and stays available after demotion and restart', async ({page}) => {
  await play(page, scenario());
  await send(page, '进门。');
  await send(page, '完成实验。');
  await expect(score(page)).toHaveAttribute('aria-valuenow', '45');
  await expect(page.getByText(congrats, {exact: true})).toBeVisible();
  await expect(objective(page).and(page.locator(':enabled'))).toHaveCount(0);
  const before = await writes(page);
  await send(page, '练习。');
  await expect(page.getByText(invitation, {exact: true})).toBeVisible();
  await expect(objective(page)).toBeEnabled();
  expect(await writes(page)).toBe(before + 1);
  await send(page, '扣分。');
  await page.reload();
  await ready(page);
  await expect(score(page)).toHaveAttribute('aria-valuenow', '49');
  await expect(objective(page)).toBeEnabled();
  await expect(page.getByText(invitation, {exact: true})).toHaveCount(0);
  await send(page, '接受。');
  await expect(objective(page).and(page.locator(':enabled'))).toHaveCount(0);
});

test('[EVT-17] a gated partner is unselectable until the qualifying turn, then remains playable', async ({page}) => {
  const config = scenario(40);
  config.reactions[0].questId = 'experiment';
  config.unlocks[0].target = {kind: 'character', id: 'wu'};
  await play(page, config);
  const wu = page.getByRole('dialog').getByRole('button', {name: /Tutor Wu/});
  await partner(page).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(wu.and(page.locator(':enabled'))).toHaveCount(0);
  await page.keyboard.press('Escape');
  await send(page, '完成实验。');
  await send(page, '扣分。');
  await page.reload();
  await ready(page);
  await partner(page).click();
  await wu.click();
  await expect(partner(page)).toContainText('Tutor Wu');
  await ready(page);
  await send(page, '你好。');
});

test('[EVT-18] a conflicting turn writes nothing, including its proposed vocabulary capture', async ({page}) => {
  const config = scenario(40);
  config.reactions[0].questId = 'experiment';
  config.reactions.push({id: 'deny', on: 'questCompleted', questId: 'experiment',
    when: {minimumScore: 50}, set: [{...access, value: false}]});
  await play(page, config);
  const before = await writes(page);
  const snapshot = () => page.evaluate(() => localStorage.getItem('xinyu.game.v2'));
  const saved = await snapshot();
  const draft = '实验后我喜欢喝coffee。';
  await box(page).fill(draft);
  await page.getByRole('button', {name: 'Send', exact: true}).click();
  await expect(page.getByRole('alert').or(page.locator('.outgoing')).first()).toBeVisible();
  expect(await writes(page), 'Rejected actions must not touch the save').toBe(before);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(box(page)).toHaveValue(draft);
  await expect(page.locator('.outgoing')).toHaveCount(0);
  await expect(score(page)).toHaveAttribute('aria-valuenow', '40');
  await expect(page.getByRole('button', {name: 'Notebook 0'})).toBeVisible();
  expect(await snapshot()).toBe(saved);
});

test('[EVT-17] unlocked artwork can be viewed even below the usual gallery threshold', async ({page}) => {
  const config = scenario(40);
  config.reactions[0].questId = 'experiment';
  config.unlocks[0].target = {kind: 'illustration', id: '75'};
  await play(page, config);
  await send(page, '完成实验。');
  await send(page, '扣分。');
  await page.reload();
  await ready(page);
  await expect(score(page)).toHaveAttribute('aria-valuenow', '49');
  const gallery = page.getByRole('button', {name: 'Gallery'});
  await expect(gallery).toBeVisible();
  await gallery.click();
  const image = page.getByRole('dialog').locator('img[src*="75.png"]');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBe(1);
});

test('[EVT-19] loading an eligible older save restores access silently and never replays the reward', async ({page}) => {
  const old = scenario(50);
  old.unlocks = [];
  old.facts[0].default = true;
  const {start, save} = session(old);
  const game = start();
  game.stories.chen.quests = ['experiment'];
  const config = scenario(50);
  config.version = '1.0.1';
  config.facts[0].default = true;
  await play(page, config, save(game));
  // An unconditionally visible quest must not pass as a reconciled unlock.
  // Read the saved IDs before sending anything that could earn the offer.
  await expect.poll(() => page.evaluate(id => {
    const raw = localStorage.getItem('xinyu.game.v2');
    return raw && JSON.parse(raw).packs[id]?.unlocks;
  }, labId)).toEqual(['offer']);
  await expect(page.getByText(congrats, {exact: true})).toHaveCount(0);
  await expect(page.getByText(invitation, {exact: true})).toHaveCount(0);
  for (const text of ['扣分。', '练习。']) {
    await send(page, text);
    await expect(objective(page)).toBeEnabled();
    await expect(page.getByText(congrats, {exact: true})).toHaveCount(0);
    await expect(page.getByText(invitation, {exact: true})).toHaveCount(0);
  }
});
