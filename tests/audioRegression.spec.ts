import {expect, test as base, type Locator, type Page} from '@playwright/test';
import {classic} from './alpha3Harness';

const normal = 'Play Audio (1.0x)';
const slow = 'Slow (0.75x)';
// Upper bound for Lin's short greeting. The implementation can time out earlier.
const stallLimitMs = 30_000;

type SpeechStub = {
  utterances: SpeechSynthesisUtterance[];
  cancellations: number;
};
declare global {
  interface Window { speechProbe: SpeechStub }
}

// Both the normal CI suite and the keyless Alpha.1 suite exercise browser
// playback. Self-hosted TTS gets a synthetic outage. Hosted TTS must stay off.
const test = base.extend({
  page: async ({page,baseURL}, use, info) => {
    const unexpected: string[] = [];
    const hosted = info.project.metadata.hostedPractice === true;
    const origin = new URL(baseURL!).origin;
    page.on('pageerror', error => unexpected.push(error.message));
    await page.route(/^https?:/,route => {
      const url = new URL(route.request().url());
      if (url.origin === origin && url.pathname === '/api/tts' && !hosted)
        return route.fulfill({status:503});
      if (url.origin !== origin || /^\/api\/(tts|anki|chat|define-chunk)(\/|$)/.test(url.pathname)) {
        unexpected.push('Unexpected request to ' + url.pathname);
        return route.abort();
      }
      return route.continue();
    });
    await use(page);
    expect(unexpected).toEqual([]);
  }
});

test.use({serviceWorkers:'block',reducedMotion:'reduce'});
test.beforeEach(async ({page},info) => {
  const hosted = info.project.metadata.hostedPractice === true;
  await page.addInitScript(() => {
    const probe = window.speechProbe = {utterances:[] as SpeechSynthesisUtterance[],cancellations:0};
    Object.defineProperty(window,'speechSynthesis',{value:{
      speak(utterance: SpeechSynthesisUtterance) { probe.utterances.push(utterance); },
      cancel() { probe.cancellations++; },
      getVoices() { return [{lang:'zh-CN',name:'Mock Mandarin',localService:true}]; }
    }});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Start chatting'}).click();
  await expect(page.locator('.incoming .chunkLine')).toHaveText([classic[0].greeting]);
  if (hosted) await expect(page.locator('.chatHead')).toContainText('Practice mode');
});

const tools = (page: Page) => page.locator('.incoming .tools').first();
const control = (page: Page, name: string) => tools(page).getByRole('button',{name,exact:true});

async function spoken(page: Page, count: number, rate: number) {
  await expect.poll(() => page.evaluate(() => window.speechProbe.utterances.length)).toBe(count);
  const utterance = await page.evaluate(() => {
    const {text,lang,rate} = window.speechProbe.utterances.at(-1)!;
    return {text,lang,rate};
  });
  expect(utterance).toEqual({text:classic[0].greeting,lang:'zh-CN',rate});
}

async function signal(page: Page, type: 'start'|'end'|'error', index = 0) {
  await page.evaluate(({type,index}) => {
    const utterance = window.speechProbe.utterances[index];
    const event = type === 'error'
      ? new SpeechSynthesisErrorEvent(type,{utterance,error:'voice-unavailable'})
      : new SpeechSynthesisEvent(type,{utterance});
    utterance.dispatchEvent(event);
  },{type,index});
}

// Compare to the idle geometry at this viewport, never to hard-coded CSS sizes.
// The toolbar height catches a large margin even if the button itself fits.
async function size(locator: Locator) {
  return locator.evaluate(el => {
    const {width,height} = el.getBoundingClientRect();
    const row = el.closest('.tools, .phrase')!;
    return {width,height,rowHeight:row.getBoundingClientRect().height,classes:[...el.classList]};
  });
}
async function stable(locator: Locator, idle: Awaited<ReturnType<typeof size>>) {
  const current = await size(locator);
  for (const key of ['width','height','rowHeight'] as const)
    expect.soft(Math.abs(current[key]-idle[key]),key + ' changed from ' + idle[key] + ' to ' + current[key])
      .toBeLessThanOrEqual(1);
  expect.soft(current.classes,'Game startup styles must stay off audio controls').not.toContain('loading');
}

for (const width of [390,1280]) {
  test.describe('Pronunciation at ' + width + 'px', () => {
    test.use({viewport:{width,height:844}});
    for (const [name,rate,label] of [[normal,1,'1.0×'],[slow,0.75,'0.75×']] as const) {
      test('[WEB-04] ' + label + ' keeps its size and toolbar height while waiting and speaking', async ({page}) => {
        const play = control(page,name);
        await expect(play).toHaveText(label);
        const idle = await size(play);
        await play.click();
        await spoken(page,1,rate);
        const stop = control(page,'Stop audio');
        await stable(stop,idle);
        await expect(stop).toHaveText(label);
        await signal(page,'start');
        await stable(stop,idle);
        await signal(page,'end');
        await expect(play).toBeEnabled();
        await stable(play,idle);
      });
    }
  });
}

test('[WEB-04] icon-only phrasebook pronunciation stays within its row', async ({page}) => {
  await page.getByRole('button',{name:'Stage Phrasebook'}).click();
  const row = page.locator('.phrase').first();
  const play = row.getByRole('button',{name:normal,exact:true});
  const idle = await size(play);
  await play.click();
  const stop = row.getByRole('button',{name:'Stop audio'});
  await stable(stop,idle);
  await stop.click();
  await expect(play).toBeEnabled();
});

test('[WEB-05] unavailable Mandarin voice gives a compact retry that replays the same phrase', async ({page}) => {
  const play = control(page,normal);
  const idle = await size(play);
  await play.click();
  await spoken(page,1,1);
  await signal(page,'error');
  const retry = tools(page).getByRole('button').filter({hasText:/retry/i});
  await expect(retry).toBeVisible();
  const failed = await size(retry);
  expect(failed.rowHeight).toBeLessThanOrEqual(idle.rowHeight+1);
  expect(failed.width).toBeLessThanOrEqual((await size(control(page,slow))).width+1);
  await retry.click();
  await spoken(page,2,1);
  await signal(page,'start',1);
  await signal(page,'end',1);
  await expect(play).toHaveText('1.0×');
  await expect(retry).toHaveCount(0);
});

for (const started of [false,true]) {
  test('[WEB-05] recover when speech ' + (started ? 'starts but never ends' : 'never starts'), async ({page}) => {
    await page.clock.install();
    await control(page,slow).click();
    await spoken(page,1,0.75);
    if (started) await signal(page,'start');
    await expect(control(page,'Stop audio')).toBeVisible();
    const before = await page.evaluate(() => window.speechProbe.cancellations);
    await page.clock.fastForward(stallLimitMs);
    const retry = tools(page).getByRole('button').filter({hasText:/retry/i});
    await expect(retry,'Stalled speech must yield a retry within 30 seconds').toBeVisible({timeout:1500});
    await expect(control(page,'Stop audio')).toHaveCount(0);
    expect(await page.evaluate(() => window.speechProbe.cancellations)).toBeGreaterThan(before);
    await retry.click();
    await spoken(page,2,0.75);
    await signal(page,'start',1);
    await signal(page,'end',0); // Late callback from the timed-out attempt.
    await expect(control(page,'Stop audio')).toBeVisible();
    await signal(page,'end',1);
    await expect(control(page,slow)).toHaveText('0.75×');
  });
}

test('[WEB-05] stop and normal completion clear pending speech timers', async ({page}) => {
  await page.clock.install();
  await control(page,normal).click();
  await spoken(page,1,1);
  await control(page,'Stop audio').click();
  await expect(control(page,normal)).toHaveText('1.0×');
  await control(page,slow).click();
  await spoken(page,2,0.75);
  await signal(page,'start',1);
  await signal(page,'end',1);
  await expect(control(page,slow)).toHaveText('0.75×');
  const before = await page.evaluate(() => window.speechProbe.cancellations);
  await page.clock.fastForward(stallLimitMs * 2);
  expect(await page.evaluate(() => window.speechProbe.cancellations)).toBe(before);
  await expect(tools(page)).not.toContainText(/retry/i);
  await expect(control(page,'Stop audio')).toHaveCount(0);
});
