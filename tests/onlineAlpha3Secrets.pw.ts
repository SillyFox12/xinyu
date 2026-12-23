import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {classic} from './alpha3Harness';
import {reply} from './fixture';

test('[AI-01] generated assets, browser traffic and exported progress stay isolated when the test key is missing',
  async ({page,baseURL}) => {
    const leaks: string[] = [], attempts: string[] = [];
    const inspect = (surface:string,data:string) => {
      if (/synthetic-private-(development|production|legacy)/.test(data)) leaks.push(surface);
    };
    const assets: Promise<void>[] = [];
    let scripts = 0;
    page.on('response',response => {
      const kind = response.request().resourceType();
      if (!['script','document','stylesheet'].includes(kind) || !response.ok()) return;
      assets.push(response.text().then(body=>{
        inspect(kind,body);
        if (kind==='script' && body.length) scripts++;
      }));
    });
    page.on('console',message=>inspect('console',message.text()));
    page.on('pageerror',error=>inspect('page error',error.message));
    await page.context().route(/^https?:/,async route=>{
      const req = route.request(), url = new URL(req.url());
      inspect('request',JSON.stringify([req.url(),await req.allHeaders(),req.postData()]));
      if (url.origin!==baseURL || !['GET','HEAD'].includes(req.method()) ||
          /^\/api\/(chat|define-chunk|anki|tts)/.test(url.pathname)) {
        attempts.push(url.pathname);
        if (url.origin===baseURL && url.pathname==='/api/chat') return route.fulfill({json:reply});
        return route.abort();
      }
      return route.continue();
    });
    await page.goto('/');
    const button = (name:RegExp)=>page.getByRole('button',{name});
    await button(/Start chatting/).click();
    await page.getByRole('textbox',{name:'Message'}).fill(classic[0].input);
    await button(/^Send$/).click();
    await expect(button(/Notebook 1/)).toBeVisible();
    await button(/Guest settings/i).click();
    const [download] = await Promise.all([page.waitForEvent('download'),button(/export progress/i).click()]);
    const file = await readFile(await download.path(),'utf8');
    expect(file).toContain('咖啡');
    inspect('export',file);
    inspect('browser storage',await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage])));
    inspect('rendered page',await page.content());
    await Promise.all(assets);
    expect(scripts).toBeGreaterThan(0);
    expect(leaks).toEqual([]);
    expect(attempts,'No hosted test key. A legacy or production key must not activate AI.').toEqual([]);
  });
