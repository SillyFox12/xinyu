import {expect, test, type Page} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {mei} from './alpha2Harness';
import {proposal} from './alpha6Harness';
import {background, gallery, images, installed, pack, park, portrait, song, tea, tracks, type Files} from './alpha8Harness';

const html = readFileSync('local/index.html', 'utf8');
const button = (page: Page, name: string) => page.getByRole('button', {name, exact: true});
const avatar = (page: Page) => button(page, 'Switch character').locator('img');
const volume = (page: Page) => page.getByRole('slider', {name: 'Music volume'});
const music = (page: Page) => page.getByRole('group', {name: 'Background music'}).locator('audio').first();
const musicPack = (id: string) => ({...pack(id, {}, [song]), [song]: tracks.wav.bytes});
type Log = {media: {id: string; file: string}[]; speech: {packId: string; id: string; text: string}[]};

async function ready(page: Page, name: string) {
  await expect(button(page, 'Switch character')).toContainText(name);
  const start = button(page, 'Start chatting');
  if (await start.isVisible()) await start.click();
  await expect(page.getByRole('textbox', {name: 'Message'})).toBeEditable();
}

async function choose(page: Page, name: string) {
  await button(page, 'Manage packs').click();
  await page.getByRole('group', {name, exact: true}).getByRole('button', {name: 'Play'}).click();
  await ready(page, name);
}

async function exchange(page: Page) {
  await page.getByRole('textbox', {name: 'Message'}).fill('我想喝茶。');
  await button(page, 'Send').click();
  await expect(page.locator('.incoming .chunkLine')).toHaveCount(2);
  await expect(page.getByRole('progressbar', {name: 'Reputation'})).toHaveAttribute('aria-valuenow', '26');
}

// Use the shipped client and registry. The browser decodes real pack files.
// No external requests or operating-system speech are allowed during tests.
function play(page: Page, packs: Record<string, Files>, check: (log: Log) => Promise<void>,
              options: {missing?: string[]; speechFails?: boolean; globalMusic?: boolean} = {}) {
  return installed(packs, async registry => {
    expect(registry.packIds, JSON.stringify(registry.catalog.errors)).toEqual(Object.keys(packs).sort());
    const log: Log = {media: [], speech: []};
    await page.addInitScript(selected => {
      if (!localStorage.getItem('xinyu.packs.v1')) {
        localStorage.setItem('xinyu.packs.v1', JSON.stringify({selected, disabled: []}));
      }
      Object.defineProperty(window, 'speechSynthesis', {value: {
        getVoices: () => [],
        speak(utterance: SpeechSynthesisUtterance) {
          const {text, lang, rate} = utterance;
          sessionStorage.setItem('speech', JSON.stringify({text, lang, rate}));
          utterance.dispatchEvent(new Event('start'));
        },
        cancel() {sessionStorage.removeItem('speech');}
      }});
    }, tea);
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      switch (url.pathname) {
        case '/alpha8': return route.fulfill({contentType: 'text/html; charset=utf-8', body: html});
        case '/api/packs': return route.fulfill({json: registry.catalog});
        case '/api/sfx-tracks': return route.fulfill({json: {tracks: options.globalMusic ? ['/sfx/default.wav'] : []}});
        case '/sfx/default.wav': return route.fulfill({contentType: 'audio/wav', body: tracks.wav.bytes});
        case '/api/pack-asset': {
          const id = url.searchParams.get('pack') ?? '';
          const file = url.searchParams.get('file') ?? '';
          log.media.push({id, file});
          const asset = options.missing?.includes(file) ? null : await registry.readAsset(id, file);
          return asset ? route.fulfill({body: Buffer.from(asset.bytes), contentType: asset.contentType})
            : route.fulfill({status: 404});
        }
        case '/api/chat': return route.fulfill({json: proposal(route.request().postDataJSON().text)});
        case '/api/tts':
          log.speech.push(route.request().postDataJSON());
          return options.speechFails ? route.fulfill({status: 502}) :
            route.fulfill({contentType: 'audio/wav', body: tracks.wav.bytes});
        default: return route.abort();
      }
    });
    try {
      await page.goto('/alpha8');
      await ready(page, 'Tea Room');
      await check(log);
    } finally {
      await page.unrouteAll({behavior: 'wait'});
    }
  });
}

test('[MED-01] load the active portrait, defer locked artwork and never preload the other pack', ({page}) => {
  const art = Object.fromEntries(Object.values(gallery).map(path => [path, images.png.bytes]));
  const room = {...pack(tea, {portrait, gallery}), [portrait]: images.png.bytes, ...art};
  const garden = {...pack(park, {portrait}, [song]), [portrait]: images.png.bytes, [song]: tracks.wav.bytes};
  return play(page, {[tea]: room, [park]: garden}, async ({media}) => {
    await expect(avatar(page)).toHaveJSProperty('naturalWidth', 16);
    expect(media).toContainEqual({id: tea, file: portrait});
    expect(media.some(m => m.file.startsWith('art/'))).toBe(false);
    await exchange(page);
    await button(page, 'Gallery').click();
    const image = page.getByRole('dialog').locator('img[src*="25.png"]');
    await expect(image).toHaveJSProperty('naturalWidth', 16);
    expect(media.some(m => m.id === park)).toBe(false);
    expect(media).toContainEqual({id: tea, file: gallery[25]});
    expect(media.some(m => m.file.startsWith('art/') && m.file !== gallery[25])).toBe(false);
    await page.keyboard.press('Escape');
    await choose(page, 'City Park');
    await expect(avatar(page)).toHaveJSProperty('naturalWidth', 16);
    expect(media).toContainEqual({id: park, file: portrait});
  });
});

test('[MED-01] the active background is rendered and removed on a switch to a pack without one', ({page}) =>
  play(page, {[tea]: {...pack(tea, {background}), [background]: images.png.bytes}, [park]: pack(park)}, async ({media}) => {
    const rendered = () => page.evaluate(file => [...document.querySelectorAll('body, body *')].some(el => {
      const style = getComputedStyle(el);
      const src = el instanceof HTMLImageElement ? el.currentSrc : '';
      const urls = [...style.backgroundImage.matchAll(/url\("([^"]+)"\)/g)].map(match => match[1]);
      return el.getClientRects().length > 0 && style.visibility !== 'hidden' &&
        [src, ...urls].some(value => value && new URL(value, location.href).searchParams.get('file') === file);
    }), background);
    await expect.poll(rendered).toBe(true);
    await expect.poll(() => media).toContainEqual({id: tea, file: background});
    await choose(page, 'City Park');
    await expect.poll(rendered).toBe(false);
  }));

test('[MED-01] an unavailable portrait after discovery shows fallback art and chat still advances', ({page}) =>
  play(page, {[tea]: {...pack(tea, {portrait}), [portrait]: images.png.bytes}}, async ({media}) => {
    await expect.poll(() => media.some(m => m.file === portrait)).toBe(true);
    await exchange(page);
    await expect.poll(() => avatar(page).evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  }, {missing: [portrait]}));

test('[MED-01] a missing soundtrack after discovery leaves chat usable and no broken track playing', ({page}) =>
  play(page, {[tea]: musicPack(tea)}, async ({media}) => {
    await expect.poll(() => media.some(m => m.file === song)).toBe(true);
    await exchange(page);
    await expect(button(page, 'Pause music')).toHaveCount(0);
  }, {missing: [song]}));

for (const ext of ['mp3', 'ogg'] as const) {
  test('[MED-01] the browser can play local ' + ext.toUpperCase() + ' music', ({page}) => {
    const path = 'music/silence.' + ext;
    return play(page, {[tea]: {...pack(tea, {}, [path]), [path]: tracks[ext].bytes}}, async ({media}) => {
      await expect(music(page)).toBeAttached();
      await expect.poll(() => music(page).evaluate((el: HTMLAudioElement) => el.readyState)).toBeGreaterThanOrEqual(2);
      await expect(music(page)).toHaveJSProperty('paused', false);
      expect(media).toContainEqual({id: tea, file: path});
    });
  });
}

test('[MED-02] players keep their mute and volume between scenarios using the default soundtrack', ({page}) =>
  play(page, {[tea]: pack(tea), [park]: pack(park)}, async () => {
    await expect(music(page)).toHaveJSProperty('paused', false);
    await volume(page).press('End');
    await volume(page).press('ArrowLeft');
    await expect(volume(page)).toHaveValue('99');
    await button(page, 'Mute music').click();
    await choose(page, 'City Park');
    await expect(volume(page)).toHaveValue('99');
    await expect(music(page)).toHaveJSProperty('muted', true);
    await expect(music(page)).toHaveJSProperty('volume', 0);
    await button(page, 'Unmute music').click();
    await expect(music(page)).toHaveJSProperty('volume', 0.99);
  }, {globalMusic: true}));

test('[MED-02] stop the previous scenario track and preserve the player’s volume and mute across switches and reload', ({page}) =>
  play(page, {[tea]: musicPack(tea), [park]: musicPack(park)}, async ({media}) => {
    await expect(music(page)).toHaveJSProperty('paused', false);
    const original = await music(page).elementHandle();
    expect(media.some(m => m.id === park)).toBe(false);
    await volume(page).press('Home');
    await volume(page).press('ArrowRight');
    await expect(volume(page)).toHaveValue('1');
    await expect(music(page)).toHaveJSProperty('volume', 0.01);
    await choose(page, 'City Park');
    await expect.poll(() => original!.evaluate((el: HTMLAudioElement) => el.paused)).toBe(true);
    await expect(music(page)).toHaveJSProperty('paused', false);
    expect(media).toContainEqual({id: park, file: song});
    await expect(volume(page)).toHaveValue('1');
    await expect(music(page)).toHaveJSProperty('volume', 0.01);
    await button(page, 'Mute music').click();
    await choose(page, 'Tea Room');
    await expect(button(page, 'Unmute music')).toBeVisible();
    await expect(music(page)).toHaveJSProperty('muted', true);
    await page.reload();
    await ready(page, 'Tea Room');
    await expect(volume(page)).toHaveValue('1');
    await expect(music(page)).toHaveJSProperty('muted', true);
    await button(page, 'Unmute music').click();
    await expect(music(page)).toHaveJSProperty('volume', 0.01);
  }));

test('[MED-02] the same local character ID requests the active pack’s voice after a switch', ({page}) =>
  play(page, {[tea]: pack(tea), [park]: pack(park)}, async ({speech}) => {
    expect(speech).toEqual([]);
    for (const id of [tea, park]) {
      if (id === park) await choose(page, 'City Park');
      await button(page, 'Play Audio (1.0x)').click();
      await expect(button(page, 'Stop audio')).toBeVisible();
      await expect.poll(() => speech.length).toBe(id === tea ? 1 : 2);
      await button(page, 'Stop audio').click();
    }
    expect(speech.map(({packId, id}) => [packId, id])).toEqual([[tea, 'mei'], [park, 'mei']]);
  }));

test('[MED-02] unavailable voices fall back at the requested speed, duck music and stop on a pack switch', ({page}) =>
  play(page, {[tea]: pack(tea), [park]: pack(park)}, async () => {
    const spoken = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('speech') ?? 'null'));
    await expect(music(page)).toHaveJSProperty('paused', false);
    await button(page, 'Slow (0.75x)').click();
    await expect.poll(spoken).toEqual({text: mei.greeting.text, lang: 'zh-CN', rate: 0.75});
    await expect.poll(() => music(page).evaluate((el: HTMLAudioElement) => el.volume)).toBeCloseTo(0.0875, 4);
    await choose(page, 'City Park');
    await expect.poll(spoken).toBeNull();
    await expect(music(page)).toHaveJSProperty('volume', 0.35);
    await button(page, 'Mute music').click();
    await button(page, 'Play Audio (1.0x)').click();
    await expect.poll(spoken).toEqual({text: mei.greeting.text, lang: 'zh-CN', rate: 1});
    await button(page, 'Stop audio').click();
    await expect.poll(spoken).toBeNull();
    await expect(music(page)).toHaveJSProperty('volume', 0);
    await expect(button(page, 'Unmute music')).toBeVisible();
    await exchange(page);
  }, {speechFails: true, globalMusic: true}));
