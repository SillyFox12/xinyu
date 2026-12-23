import {chromium, expect, test as base, type BrowserContext, type Page} from '@playwright/test';
import {classic} from './alpha3Harness';
import {readFile} from 'node:fs/promises';

const [lin] = classic;
const button = (page: Page, name: string | RegExp) => page.getByRole('button',{name,exact:typeof name==='string'});
const partner = (page: Page) => button(page,'Switch character');
const box = (page: Page) => page.getByRole('textbox',{name:'Message'});
const outgoing = (page: Page) => page.locator('.outgoing');
const key = 'xinyu.game.v2';

// No synthetic sessions reach analytics or a paid provider, even on a preview.
async function guard(context: BrowserContext, origin: string, attempts: string[]) {
  await context.route(/^https?:/, route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin || /^\/api\/(chat|tts|define-chunk|anki|analytics)(\/|$)/i.test(url.pathname)
        || (!['GET','HEAD'].includes(request.method()) && !url.pathname.startsWith('/_next/'))) {
      attempts.push(request.method() + ' ' + url.pathname);
      return route.abort();
    }
    return route.continue();
  });
}

const test = base.extend<{guarded: (context: BrowserContext) => Promise<void>}>({
  guarded: async ({baseURL},use) => {
    const attempts: string[] = [];
    await use(context => guard(context,new URL(baseURL!).origin,attempts));
    expect(attempts,'Unexpected traffic during guest play').toEqual([]);
  }
});
test.beforeEach(async ({context,guarded}) => guarded(context));

async function ready(page: Page, name: string) {
  await expect(partner(page)).toContainText(name);
  const start = button(page,'Start chatting');
  if (await start.isVisible()) await start.click();
  await expect(page.locator('.chatHead')).toContainText('Practice mode');
  await expect(box(page)).toBeEditable();
}
async function send(page: Page, text: string) {
  const count = await outgoing(page).count();
  await box(page).fill(text);
  await button(page,'Send').click();
  await expect(outgoing(page)).toHaveCount(count+1);
  await expect(outgoing(page).last()).toContainText(text);
}
async function choose(page: Page, name: string) {
  await partner(page).click();
  await page.getByRole('dialog').getByRole('button',{name:new RegExp(name)}).click();
  await ready(page,name);
}

test('[GST-01] resume a newly unlocked partner, conversation, notebook and settings after reload and restart',
  async ({baseURL,guarded},info) => {
    test.setTimeout(90000);
    // Reopen the same disposable profile in a new Chromium process. No seeded
    // storage or sessionStorage snapshot can accidentally restore the session.
    const profile = info.outputPath('profile');
    const launch = () => chromium.launchPersistentContext(profile,{
      baseURL,channel:info.project.use.channel,headless:true,serviceWorkers:'block',
      ...info.project.use.launchOptions
    });
    const first = await launch();
    async function resumed(page: Page) {
      await ready(page,'Student Wu');
      await expect(outgoing(page)).toHaveCount(1);
      await expect(outgoing(page)).toContainText('我想喝tea。');
      await expect(page.getByRole('switch',{name:'Pinyin'})).not.toBeChecked();
      await expect(page.getByRole('switch',{name:'Highlight Known Chunks'})).not.toBeChecked();
      await button(page,'Notebook 2').click();
      await expect(page.getByRole('dialog')).toContainText('咖啡');
      await expect(page.getByRole('dialog')).toContainText('茶');
      await button(page,'Close').click();
    }
    try {
      await guarded(first);
      const page = await first.newPage();
      await page.goto('/');
      await ready(page,lin.name);
      await send(page,lin.input);
      for (const name of ['Pinyin','Highlight Known Chunks'])
        await page.getByRole('switch',{name}).click();
      await button(page,'Manage packs').click();
      await page.getByRole('group',{name:/Physics Department/}).getByRole('button',{name:'Play',exact:true}).click();
      await ready(page,'Professor Chen');
      await send(page,'我可以进门吗？');
      await send(page,'我做完实验了。');
      await ready(page,'Professor Chen');
      await send(page,'我愿意加入研究组。');
      await choose(page,'Student Wu');
      await send(page,'我想喝tea。');
      await page.reload();
      await resumed(page);
    } finally { await first.close(); }
    const second = await launch();
    try {
      await guarded(second);
      const page = await second.newPage();
      await page.goto('/');
      await resumed(page);
      await choose(page,'Professor Chen');
      await expect(outgoing(page)).toHaveCount(3);
      await expect(page.getByRole('progressbar',{name:'Reputation'})).toHaveAttribute('aria-valuenow','56');
      await choose(page,'Student Wu');
      await expect(outgoing(page)).toHaveCount(1);
    } finally { await second.close(); }
  });

for (const failure of ['blocked','full','discarded'] as const) {
  test('[GST-01] warn and keep playing when local writes are '+failure,async ({page}) => {
    await page.addInitScript(({failure,key}) => {
      if (failure === 'blocked') {
        Object.defineProperty(window,'localStorage',{get(){ throw new DOMException('Denied','SecurityError'); }});
        return;
      }
      const write = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k,value) {
        if (this === localStorage && k === key) {
          if (failure === 'full') throw new DOMException('Full','QuotaExceededError');
          return; // Simulate a write that silently disappears.
        }
        write.call(this,k,value);
      };
    },{failure,key});
    await page.goto('/');
    await ready(page,lin.name);
    await send(page,lin.input);
    await expect(button(page,'Notebook 1')).toBeVisible();
    await expect(page.getByRole('alert').filter({hasText:/memory|temporary|not saved|won.t be saved|unavailable/i}).first()).toBeVisible();
    await send(page,'我喜欢喝咖啡。');
  });
}

test('[GST-01] a quota failure during play leaves the last durable save readable',async ({page}) => {
  await page.goto('/');
  await ready(page,lin.name);
  await send(page,lin.input);
  await expect.poll(() => page.evaluate(k => localStorage.getItem(k),key)).toContain(lin.input);
  const before = await page.evaluate(k => {
    const saved = localStorage.getItem(k);
    Storage.prototype.setItem = () => {throw new DOMException('Storage full','QuotaExceededError');};
    return saved;
  },key);
  await send(page,'我喜欢喝咖啡。');
  await expect(page.getByRole('alert').filter({hasText:/memory|full|not saved/i})).toBeVisible();
  expect(await page.evaluate(k => localStorage.getItem(k),key)).toBe(before);
  await page.reload();
  await ready(page,lin.name);
  await expect(outgoing(page)).toHaveCount(1);
  await expect(button(page,'Notebook 1')).toBeVisible();
});

// Proposed accessible names for the user-facing transfer and privacy controls.
async function settings(page: Page) {
  await button(page,/guest settings|save (?:and|&) privacy|manage progress/i).click();
  return page.getByRole('dialog');
}
test('[GST-02/03] transfer only via a chosen file, preview a conflict, cancel, confirm and restore',
  async ({page,browser,baseURL,guarded}) => {
    await page.goto('/');
    await ready(page,lin.name);
    await send(page,lin.input);
    const source = await settings(page);
    const [file] = await Promise.all([
      page.waitForEvent('download'),source.getByRole('button',{name:/export (progress|save)/i}).click()
    ]);
    const buffer = await readFile(await file.path());
    expect(buffer.toString('utf8')).toContain('咖啡');
    const other = await browser.newContext({baseURL,serviceWorkers:'block'});
    try {
      await guarded(other);
      const target = await other.newPage();
      await target.goto('/');
      await ready(target,lin.name);
      await expect(button(target,'Notebook 0')).toBeVisible();
      await send(target,'我要喝tea。');
      const dialog = await settings(target);
      const upload = () => dialog.locator('input[type=file]').setInputFiles({
        name:file.suggestedFilename(), mimeType:'application/json', buffer
      });
      await upload();
      await expect(dialog).toContainText(/conflict|replace|overwrite/i);
      await dialog.getByRole('button',{name:/cancel/i}).click();
      await target.reload();
      await ready(target,lin.name);
      await expect(outgoing(target)).toContainText('我要喝tea。');
      await settings(target);
      await upload();
      await dialog.getByRole('button',{name:/confirm import|replace progress/i}).click();
      await expect(outgoing(target)).toContainText(lin.input);
      await target.reload();
      await ready(target,lin.name);
      await settings(target);
      await dialog.getByRole('button',{name:/restore (backup|previous)|undo import/i}).click();
      await expect(outgoing(target)).toContainText('我要喝tea。');
    } finally { await other.close(); }
  });

test('[GST-04] guest settings explain the limits of identity after browser data is cleared',async ({page}) => {
  await page.goto('/');
  await ready(page,lin.name);
  const dialog = await settings(page);
  await expect(dialog).toContainText(/clear|reset|delete browser data/i);
  await expect(dialog).toContainText(/guest|anonymous/i);
  await expect(dialog).not.toContainText(/guaranteed once|one (lifetime )?trial per (human|person)/i);
});

test('[GST-05] declining analytics leaves capture, practice and return visits available',async ({page}) => {
  await page.goto('/');
  await ready(page,lin.name);
  const dialog = await settings(page);
  const choice = dialog.getByRole('switch',{name:/analytics/i});
  await expect(choice).not.toBeChecked();
  await choice.click();
  await expect(choice).toBeChecked();
  await choice.click();
  await expect(choice).not.toBeChecked();
  await button(page,'Close').click();
  await send(page,lin.input);
  await page.reload();
  await ready(page,lin.name);
  await send(page,'我喜欢喝咖啡。');
  await button(page,'Notebook 1').click();
  await expect(page.getByRole('article')).toContainText('1/3');
});
