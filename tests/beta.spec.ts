import {expect, test, type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {fresh} from '../lib/saveGame';
import {labId, mentor, proposal} from './alpha6Harness';
import {congrats, files, invitation, session, turn} from './alpha7Harness';
import {installed} from './alpha8Harness';
import {edits, offlineTurn, previewPack, starter, withExample, type Registry} from './betaHarness';
import {word} from './fixture';

const html = readFileSync('local/index.html', 'utf8');
const oldLine = '我的旧记录。';
const button = (page: Page, name: string) => page.getByRole('button', {name, exact: true});
const pinyin = (page: Page) => page.getByRole('switch', {name: 'Pinyin'});
const score = (page: Page) => page.getByRole('progressbar', {name: 'Reputation'});
const message = (page: Page) => page.getByRole('textbox', {name: 'Message'});

// Proposed accessible controls for CRT-01. The preview uses the normal chat UI.
function controls(page: Page) {
  return {
    enter: button(page, 'Creator Mode'),
    reset: button(page, 'Reset preview'),
    exit: button(page, 'Exit Creator Mode'),
    stage: page.getByRole('combobox', {name: /stage/i}),
    experiment: page.getByRole('checkbox', {name: /run the experiment/i}),
    facts: page.getByRole('group', {name: /facts/i}),
    unlocks: page.getByRole('group', {name: /unlocks?/i}),
    diagnostics: page.getByRole('group', {name: /diagnostics/i})
  };
}

async function ready(page: Page, name: string) {
  await expect(button(page, 'Switch character')).toContainText(name);
  const start = button(page, 'Start chatting');
  if (await start.isVisible()) await start.click();
  await expect(message(page)).toBeEditable();
}

async function send(page: Page, text: string) {
  await message(page).fill(text);
  await button(page, 'Send').click();
  await expect(page.locator('.outgoing').last()).toContainText(text);
  await expect(message(page)).toHaveValue('');
}

// Intercept the entire client, including any unexpected attempt to use a provider.
// Only the ordinary starter walkthrough gets a simulated online chat response.
async function launch(page: Page, registry: Registry, seed: Record<string, string>, mockChat = false) {
  const unexpected: string[] = [];
  await page.addInitScript(values => {
    if (sessionStorage.getItem('seeded')) return;
    for (const [key, value] of Object.entries(values)) localStorage.setItem(key, value);
    sessionStorage.setItem('seeded', 'yes');
  }, seed);
  await page.route('**/*', route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === new URL(page.url()).origin || request.isNavigationRequest()) {
      if (url.pathname === '/beta') return route.fulfill({contentType: 'text/html; charset=utf-8', body: html});
      if (url.pathname === '/api/packs') return route.fulfill({json: registry.catalog});
      if (url.pathname === '/api/sfx-tracks') return route.fulfill({json: {tracks: []}});
      if (mockChat && url.pathname === '/api/chat') {
        return route.fulfill({json: proposal(request.postDataJSON().text, [], 2)});
      }
      if (url.pathname === '/favicon.ico') return route.abort();
    }
    unexpected.push(request.method() + ' ' + url.origin + url.pathname);
    return route.abort();
  });
  await page.goto('/beta');
  return unexpected;
}

async function expectPlayer(page: Page) {
  await ready(page, mentor.name);
  await expect(page.locator('.outgoing')).toHaveCount(1);
  await expect(page.locator('.outgoing')).toContainText(oldLine);
  await expect(score(page)).toHaveAttribute('aria-valuenow', '40');
  await expect(button(page, 'Notebook 1')).toBeVisible();
  await expect(pinyin(page)).toHaveAttribute('aria-checked', 'false');
}

// Check the stored bytes AND the intervening operations. Writing a simulated
// save and restoring the player's bytes on exit must still fail.
const snapshot = (page: Page) => page.evaluate(() => Object.fromEntries(Object.entries(localStorage)));
async function watchStorage(page: Page) {
  const before = await snapshot(page);
  await page.evaluate(() => {
    const {setItem, removeItem, clear} = Storage.prototype;
    const record = (operation: string) => {
      const log = JSON.parse(sessionStorage.getItem('writes') || '[]');
      sessionStorage.setItem('writes', JSON.stringify([...log, operation]));
    };
    Storage.prototype.setItem = function (key, value) {
      if (this === localStorage) record('set ' + key);
      setItem.call(this, key, value);
    };
    Storage.prototype.removeItem = function (key) {
      if (this === localStorage) record('remove ' + key);
      removeItem.call(this, key);
    };
    Storage.prototype.clear = function () {
      if (this === localStorage) record('clear');
      clear.call(this);
    };
  });
  return async () => {
    expect(await snapshot(page)).toEqual(before);
    expect(await page.evaluate(() => JSON.parse(sessionStorage.getItem('writes') || '[]'))).toEqual([]);
  };
}

async function enter(page: Page) {
  const ui = controls(page);
  if (!await ui.enter.isVisible()) await button(page, 'Manage packs').click();
  await expect(ui.enter, 'Provide an explicit Creator Mode entry point').toBeVisible();
  await ui.enter.click();
  await expect(ui.exit).toBeVisible();
  await expect(page.getByText(/\boffline\b/i).first()).toBeVisible();
  await ready(page, mentor.name);
}

function labSession(page: Page, check: (registry: Registry, unchanged: () => Promise<void>) => Promise<void>) {
  const config = previewPack();
  const model = session(config);
  const player = model.apply(model.start(), turn('real', 2, [], oldLine)).game;
  player.stories.chen.seen = [1];
  player.pinyin = false;
  player.learnedWords = [{...word, character_name: mentor.name, packId: labId, characterId: 'chen'}];
  const seed = {...model.save(player), 'xinyu.packs.v1': JSON.stringify({selected: labId, disabled: []})};
  return installed({Optics: files(config), 'Broken Lab': {'manifest.json': '{'}}, async registry => {
    expect(registry.packIds).toEqual([labId]);
    const requests = await launch(page, registry, seed);
    await expectPlayer(page);
    const unchanged = await watchStorage(page);
    await check(registry, unchanged);
    expect(requests, 'Unexpected network requests').toEqual([]);
  });
}

async function initialPreview(page: Page) {
  const ui = controls(page);
  await expect(page.locator('.chatHead')).toContainText('Induction');
  await expect(score(page)).toHaveAttribute('aria-valuenow', '38');
  await expect(page.locator('.outgoing')).toHaveCount(0);
  await expect(ui.experiment).toBeVisible();
  await expect(ui.experiment).not.toBeChecked();
  await expect(ui.facts).toContainText(/lab-access\s*[:=]?\s*false/i);
  await expect(ui.facts).toContainText(/private-notes\s*[:=]?\s*false/i);
  await expect(ui.unlocks).toContainText(/offer\s*[:=]?\s*locked\b/i);
}

test('[CRT-01] installing a broken sibling keeps ordinary play available without entering a preview', ({page}) =>
  labSession(page, async () => {
    await expect(controls(page).reset).toBeHidden();
    await button(page, 'Manage packs').click();
    const broken = page.getByRole('group', {name: 'Broken Lab'});
    await expect(broken).toContainText(/manifest\.json|malformed JSON|parse JSON/i);
    await page.keyboard.press('Escape');
    await expectPlayer(page);
  }));

test('[CRT-01] explicit offline preview diagnoses an invalid pack alongside the playable pack', ({page}) =>
  labSession(page, async (_, unchanged) => {
    await enter(page);
    await expect(controls(page).diagnostics).toContainText('Broken Lab');
    await expect(controls(page).diagnostics).toContainText(/manifest\.json|malformed JSON|parse JSON/i);
    await initialPreview(page);
    await unchanged();
  }));

test('[CRT-01] temporary stage and quest selections affect play and reset to pack defaults', ({page}) =>
  labSession(page, async (_, unchanged) => {
    const ui = controls(page);
    await enter(page);
    await initialPreview(page);
    await ui.stage.selectOption({label: 'Research'});
    await expect(page.locator('.chatHead')).toContainText('Research');
    await ui.experiment.check();
    await expect(ui.experiment).toBeChecked();
    const quest = button(page, 'Run the experiment').and(page.locator(':enabled'));
    await expect(quest).toHaveCount(0);
    await unchanged();
    await ui.reset.click();
    await initialPreview(page);
    await expect(quest).toBeVisible();
    await unchanged();
  }));

test('[CRT-01] preview matches offline turns, fact changes and the normal research unlock at 50', ({page}) =>
  labSession(page, async (registry, unchanged) => {
    const ui = controls(page);
    await enter(page);
    await initialPreview(page);
    const roster = registry.roster(labId);
    let game = fresh(roster);
    for (const text of ['完成实验。', '进门。']) {
      const result = offlineTurn(roster[0], text, game);
      game = result.game;
      const story = game.stories.chen;
      await send(page, text);
      await expect(page.locator('.incoming .chunkLine').last()).toHaveText(story.turns.at(-1)!.reply.character_reply_hanzi);
      await expect(score(page)).toHaveAttribute('aria-valuenow', String(story.affection));
      await expect(ui.experiment).toBeChecked();
      for (const notice of result.messages) await expect(page.getByText(notice, {exact: true})).toBeVisible();
      await expect(ui.facts).toContainText(new RegExp('lab-access\\s*[:=]?\\s*' + game.variables['lab-access'], 'i'));
      await expect(ui.facts).toContainText(new RegExp('private-notes\\s*[:=]?\\s*' + story.facts['private-notes'], 'i'));
      const unlocked = game.unlocks.includes('offer');
      await expect(ui.unlocks).toContainText(unlocked ? /offer\s*[:=]?\s*unlocked\b/i : /offer\s*[:=]?\s*locked\b/i);
      await expect(button(page, 'Accept the research offer').and(page.locator(':enabled'))).toHaveCount(unlocked ? 1 : 0);
      await unchanged();
    }
    await ui.reset.click();
    await initialPreview(page);
    for (const notice of [congrats, invitation]) await expect(page.getByText(notice, {exact: true})).toBeHidden();
    await unchanged();
  }));

test('[CRT-01] a practice capture and preference change never reach the real save, even temporarily', ({page}) =>
  labSession(page, async (_, unchanged) => {
    const ui = controls(page);
    await enter(page);
    await send(page, '我想喝tea。');
    await expect(page.locator('.mined')).toContainText('tea → 茶');
    await pinyin(page).click();
    await expect(pinyin(page)).toHaveAttribute('aria-checked', 'true');
    await unchanged();
    await ui.exit.click();
    await expectPlayer(page);
    await unchanged();
    await enter(page);
    await initialPreview(page);
    await expect(page.locator('.mined')).toHaveCount(0);
    await unchanged();
    await page.reload();
    await expectPlayer(page);
    await expect(ui.exit).toBeHidden();
  }));

test('[UX-01] a first launch after installing the edited starter shows the greeting and completes a chat', ({page}) =>
  withExample(starter, async registry => {
    const requests = await launch(page, registry, {}, true);
    await ready(page, edits.name);
    const lines = page.locator('.incoming .chunkLine');
    await expect(lines.first()).toHaveText(edits.greeting.text);
    await send(page, '我想喝茶。');
    await expect(lines).toHaveCount(2);
    await expect(lines.last()).toHaveText(/\p{Script=Han}/u);
    expect(requests).toEqual([]);
  }, true));
