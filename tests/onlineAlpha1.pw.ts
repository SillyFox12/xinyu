import {expect, test as base, type Locator, type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {classic} from './alpha3Harness';
import {correction} from './fixture';

const [lin,su] = classic;
const button = (page: Page, name: string | RegExp) => page.getByRole('button',{name,exact:typeof name==='string'});
const partner = (page: Page) => button(page,'Switch character');
const composer = (page: Page) => page.getByRole('textbox',{name:'Message'});
const answers = (page: Page) => page.locator('.incoming .chunkLine');
const notebook = (page: Page) => button(page,/^Notebook \d+$/);

// Enforce the same request policy locally and against an explicitly selected
// preview. Never forward funded actions, including calls made during startup.
const test = base.extend<{practice: Page}>({
  practice: async ({page,baseURL},use,info) => {
    const origin = new URL(baseURL!).origin;
    const blocked: string[] = [];
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.name + ': ' + error.message));
    await page.context().route(/^https?:/, route => {
      const req = route.request();
      const url = new URL(req.url());
      const path = url.pathname;
      if (url.origin !== origin || /^\/api\/(chat|tts|define-chunk|anki)(\/|$)/i.test(path) ||
          (req.method() !== 'GET' && req.method() !== 'HEAD' && !path.startsWith('/_next/'))) {
        blocked.push(req.method() + ' ' + path);
        return route.abort();
      }
      return route.continue();
    });
    await use(page);
    await info.attach('Network guard',{body:JSON.stringify({blocked,errors}),contentType:'application/json'});
    expect(blocked,'Practice attempted a provider, external site or write').toEqual([]);
    expect(errors).toEqual([]);
  }
});

async function ready(page: Page, name: string) {
  await expect(partner(page)).toContainText(name);
  // A single optional stage briefing is allowed. Never traverse auth or a paywall.
  const start = button(page,'Start chatting');
  if (await start.isVisible()) await start.click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.chatHead')).toContainText('Practice mode');
  await expect(composer(page)).toBeEditable();
}

async function openLin(page: Page, path='/') {
  const response = await page.goto(path,{waitUntil:'domcontentloaded'});
  expect(response?.status()).toBe(200);
  await ready(page,lin.name);
  await expect(answers(page)).toHaveText([lin.greeting]);
  return response!;
}

async function send(page: Page, text: string) {
  const before = await answers(page).count();
  await composer(page).fill(text);
  await button(page,'Send').click();
  await expect(answers(page)).toHaveCount(before+1);
  await expect(page.locator('.outgoing').last()).toContainText(text);
  await expect(composer(page)).toHaveValue('');
}

async function exportText(page: Page) {
  const file = page.waitForEvent('download',{timeout:6000});
  await button(page,/\.tsv/i).click();
  const download = await file;
  expect(download.suggestedFilename()).toMatch(/\.tsv$/i);
  const tsv = await readFile(await download.path(),'utf8');
  expect(tsv).toContain('#separator:tab');
  expect(tsv).toMatch(/咖啡.*\t.*coffee/);
  expect(tsv).not.toMatch(/\[sound:|<img /i);
}

test('[WEB-01/05] first visit reaches Lin and accepts an answer without setup', async ({practice:page},info) => {
  const start = Date.now();
  const response = await openLin(page);
  const bytes = (await response.body()).length;
  expect(bytes).toBeGreaterThan(0);
  if (process.env.XINYU_PREVIEW_URL) {
    expect(new URL(page.url()).protocol).toBe('https:');
    expect(await page.evaluate(() => window.isSecureContext)).toBe(true);
  }
  await expect.poll(() => partner(page).locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await info.attach('First load',{body:JSON.stringify({bytes,readyMs:Date.now()-start}),contentType:'application/json'});
  await expect(button(page,'Need a hint?')).toBeVisible();
  await expect(page.getByRole('button',{name:/sign in|subscribe|buy now|enter api key|install/i})).toHaveCount(0);
  await send(page,lin.input);
  await expect(answers(page).last()).toHaveText(lin.answer);
});

test('[WEB-02] hints, Pinyin, a vocabulary lock, correction drill and real text download', async ({practice:page}) => {
  await openLin(page);
  const toggle = page.getByRole('switch',{name:'Pinyin'});
  const roman = page.locator('.incoming .roman').first();
  if (!await toggle.isChecked()) await toggle.click();
  await expect(roman).toBeVisible();
  await toggle.click();
  await expect(roman).toBeHidden();
  await toggle.click();
  await expect(roman).toBeVisible();
  await button(page,'Need a hint?').click();
  const hint = page.locator('.hints button').first();
  const phrase = await hint.locator('[lang=zh]').innerText();
  await hint.click();
  await expect(composer(page)).toHaveValue(phrase);
  await button(page,'Send').click();
  await expect(answers(page)).toHaveCount(2);
  await send(page,lin.input);
  await expect(notebook(page)).toHaveAccessibleName('Notebook 1');
  await composer(page).fill('coffee');
  await expect(button(page,'Send')).toBeDisabled();
  await expect(page.locator('.composer').getByRole('alert')).toContainText('咖啡');
  await send(page,correction.user_original);
  await button(page,/1 Grammar Tip/).click();
  await button(page,'Practice Corrected Sentence').click();
  const drill = page.getByRole('textbox',{name:'Corrected sentence'});
  await drill.fill(correction.user_original);
  await drill.press('Enter');
  await expect(drill).toHaveAttribute('aria-invalid','true');
  await drill.fill(correction.corrected_hanzi);
  await drill.press('Enter');
  await expect(page.getByText('✓ Practiced',{exact:true})).toBeVisible();
  await notebook(page).click();
  await expect(page.getByRole('article')).toContainText('咖啡');
  await exportText(page);
});

test('[WEB-02] Lin and Su keep separate stories and share vocabulary', async ({practice:page}) => {
  await openLin(page);
  await send(page,lin.input);
  for (const target of [su,lin]) {
    await partner(page).click();
    await page.getByRole('dialog').getByRole('button',{name:new RegExp(target.name)}).click();
    await ready(page,target.name);
    if (target === su) {
      await expect(answers(page)).toHaveText([su.greeting]);
      await expect(page.locator('.outgoing')).toHaveCount(0);
      await send(page,su.input);
    }
    await expect(answers(page)).toHaveText([target.greeting,target.answer]);
    await expect(notebook(page)).toHaveAccessibleName('Notebook 1');
  }
});

test('[WEB-02/ARC-03] approved Physics runs beside Classic with independent reputation', async ({practice:page}) => {
  await openLin(page);
  await send(page,lin.input);
  const play = async (name: RegExp, character: string) => {
    await button(page,'Manage packs').click();
    const dialog = page.getByRole('dialog');
    const pack = dialog.getByRole('group',{name});
    await expect(pack,'Include Physics Department in the approved preview catalog').toBeVisible();
    await pack.getByRole('button',{name:'Play',exact:true}).click();
    await ready(page,character);
  };
  const reputation = page.getByRole('progressbar',{name:'Reputation'});
  await play(/Physics Department/,'Professor Chen');
  await expect(reputation).toHaveAttribute('aria-valuenow','38');
  await expect(page.locator('.outgoing')).toHaveCount(0);
  await send(page,'我可以进门吗？');
  await expect(answers(page).last()).toHaveText('请进！');
  await expect(reputation).toHaveAttribute('aria-valuenow','44');
  await play(/Xinyu Classic/,lin.name);
  await expect(answers(page)).toHaveText([lin.greeting,lin.answer]);
  await expect(reputation).toHaveCount(0);
  await play(/Physics Department/,'Professor Chen');
  await expect(reputation).toHaveAttribute('aria-valuenow','44');
  await expect(page.locator('.outgoing')).toHaveCount(1);
});

test('[WEB-03] client mode switches cannot activate AI or remote phrase lookup', async ({practice:page}) => {
  await page.addInitScript(() => {
    localStorage.setItem('practiceMode','false');
    localStorage.setItem('xinyu.mode','ai');
  });
  await openLin(page,'/?mode=ai&practiceMode=false');
  await answers(page).first().evaluate(line => {
    const node = document.createTreeWalker(line,NodeFilter.SHOW_TEXT).nextNode()!;
    const start = node.textContent!.indexOf('我叫');
    const selection = window.getSelection()!;
    const range = document.createRange();
    range.setStart(node,start);
    range.setEnd(node,start+2);
    selection.removeAllRanges();
    selection.addRange(range);
    line.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}));
  });
  await button(page,'+ Save Chunk').click();
  await expect(notebook(page)).toHaveAccessibleName('Notebook 1');
  await send(page,lin.input);
  await expect(answers(page).last()).toHaveText(lin.answer);
  await notebook(page).click();
  await expect(page.getByRole('article')).toHaveCount(2);
  await expect(page.getByRole('dialog')).toContainText('我叫');
});

test('[WEB-03/05] audio unavailable leaves chat, notebook and text export usable', async ({practice:page}) => {
  await page.addInitScript(() => Object.defineProperty(window,'speechSynthesis',{value:undefined}));
  await openLin(page);
  const sound = button(page,'Play Audio (1.0x)').first();
  if (await sound.isVisible() && await sound.isEnabled()) {
    await sound.click();
    await expect(page.getByText(/Retry|audio unavailable|speech unavailable/i).first()).toBeVisible();
  }
  await send(page,lin.input);
  await notebook(page).click();
  const deck = button(page,/\.apkg/i);
  if (await deck.isVisible() && await deck.isEnabled()) {
    await deck.click();
    await expect(page.getByRole('dialog').getByRole('status')).toContainText(/unavailable|text.only/i);
  }
  await exportText(page);
});

test('[WEB-05/COST-05] a loaded session can still learn and export during an outage', async ({practice:page}) => {
  await openLin(page);
  await page.context().setOffline(true);
  await send(page,lin.input);
  await expect(answers(page).last()).toHaveText(lin.answer);
  await notebook(page).click();
  await exportText(page);
});

test('[WEB-04] a keyboard user can reach the composer, send and open the notebook', async ({practice:page}) => {
  await openLin(page);
  async function tabTo(target: Locator) {
    for (let i=0;i<60;i++) {
      if (await target.evaluate(el => el === document.activeElement)) return;
      await page.keyboard.press('Tab');
    }
    await expect(target).toBeFocused();
  }
  await tabTo(composer(page));
  await page.keyboard.insertText(lin.input);
  await page.keyboard.press('Tab');
  await expect(button(page,'Send')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(answers(page).last()).toHaveText(lin.answer);
  await tabTo(notebook(page));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('咖啡');
});

for (const [width,height] of [[360,800],[390,844],[768,1024],[1280,800]]) {
  test.describe('layout ' + width, () => {
    const touch = width < 1280;
    test.use({viewport:{width,height},hasTouch:touch,isMobile:touch});
    test('[WEB-04] reachable controls, scroll, reduced keyboard space and rotation', async ({practice:page}) => {
      const activate = async (target: Locator) => {
        await target.scrollIntoViewIfNeeded();
        await expect(target).toBeInViewport();
        if (touch) await target.tap();
        else await target.click();
      };
      await openLin(page);
      expect(await page.evaluate(() => innerWidth)).toBe(width);
      await activate(composer(page));
      await composer(page).fill(lin.input);
      // Chromium cannot show the real OS keyboard. Simulate lost viewport height.
      if (touch) await page.setViewportSize({width,height:height-300});
      await expect(composer(page)).toBeFocused();
      await activate(button(page,'Send'));
      await expect(answers(page).last()).toHaveText(lin.answer);
      await page.setViewportSize({width,height});
      for (let i=0;i<4;i++) await send(page,'你好。');
      await answers(page).first().scrollIntoViewIfNeeded();
      await expect(answers(page).first()).toBeInViewport();
      await activate(notebook(page));
      await expect(page.getByRole('dialog')).toContainText('咖啡');
      await activate(button(page,'Close'));
      if (touch) await page.setViewportSize({width:height,height:width});
      await activate(partner(page));
      await expect(page.getByRole('dialog')).toContainText(su.name);
      await activate(button(page,'Close'));
      await activate(composer(page));
      await composer(page).fill('谢谢。');
      await activate(button(page,'Send'));
      await expect(answers(page)).toHaveCount(7);
      await activate(notebook(page));
      await expect(page.getByRole('dialog')).toContainText('咖啡');
    });
  });
}
