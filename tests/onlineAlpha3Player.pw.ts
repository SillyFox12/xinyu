import {chromium,test as base,expect,type Page,type Route} from '@playwright/test';
import {remaining,holdFunds,finish} from '../lib/hostedEconomy';
import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join,extname} from 'node:path';
import {loadRegistry} from '../lib/packRegistry';
import {classic,classicId} from './alpha3Harness';
import {reply,word} from './fixture';
import type {Save} from '../lib/saveGame';

const [lin] = classic;
const button = (page:Page,name:RegExp)=>page.getByRole('button',{name});
const box = (page:Page)=>page.getByRole('textbox',{name:'Message',exact:true});
const head = (page:Page)=>page.locator('.chatHead');
const answers = (page:Page)=>page.locator('.incoming .chunkLine');
const save = (page:Page):Promise<Save>=>page.evaluate(()=>JSON.parse(localStorage.getItem('xinyu.game.v2')!));
const canaries = ['草稿873512','聊天694318','NOTEBOOKCANARY326','TOKENCANARY815','synthetic-private-'];
let bundle:string,html:string;
base.beforeAll(async()=>{
  const {catalog} = await loadRegistry({officialRoot:'content',communityRoot:'examples',hosted:true});
  const props = {...catalog,hosted:true,practiceMode:true};
  const result = await build({bundle:true,write:false,jsx:'automatic',platform:'browser',
    // Resolve within the checkout even when parent directories are unreadable.
    tsconfigRaw:{},plugins:[{name:'player',setup(builder){
      builder.onResolve({filter:/.*/},({importer,path})=>{
        const from = createRequire(importer==='<stdin>'?join(process.cwd(),'package.json'):importer);
        for (const suffix of ['', '.ts','.tsx']) {
          try { return {path:from.resolve(path+suffix),namespace:'player'}; }
          catch { /* try the next source extension */ }
        }
        throw Error('Unresolved player import '+path);
      });
      builder.onLoad({filter:/.*/,namespace:'player'},async({path})=>({
        contents:await readFile(path),loader:extname(path).slice(1) as 'ts'|'tsx'|'js'|'json'
      }));
    }}],
    define:{'process.env.NODE_ENV':'"production"'},
    stdin:{loader:'tsx',resolveDir:process.cwd(),contents:`
      import {createRoot} from 'react-dom/client';
      import Game from './app/Game';
      createRoot(document.getElementById('player')).render(<Game {...${JSON.stringify(props)}}/>);
    `}});
  bundle = result.outputFiles[0].text;
  const css = (await readFile('app/globals.css','utf8')).replace('@import "tailwindcss";','');
  html = '<!DOCTYPE html><meta charset="utf-8"><style>'+css+'</style><div id="player"></div><script src="/player.js"></script>';
});
type Mock = {
  calls:string[]; starts:number; remaining:number; guest?:boolean;
  respond:(route:Route)=>Promise<void>;
};

// Proposed transport only. The real game handles consent, mode changes, draft
// retention, state updates and all retries. No request reaches a provider.
const test = base.extend<{mock:Mock}>({
  mock:async({page,baseURL},use)=>{
    const leaks:string[] = [],unexpected:string[] = [];
    const inspect = (where:string,value:string)=>{
      for (const secret of canaries) if (value.includes(secret)||value.includes(encodeURIComponent(secret))) leaks.push(where);
    };
    const mock:Mock = {calls:[],starts:0,remaining:3,respond:route=>route.fulfill({
      json:reply,headers:{'x-remaining-messages':'2'}
    })};
    const logs:Promise<void>[] = [];
    page.on('console',message=>{
      inspect('console',message.text());
      for (const arg of message.args()) logs.push(arg.jsonValue().then(value=>{
        inspect('console argument',JSON.stringify(value)??'');
      }).catch(()=>{}));
    });
    page.on('pageerror',error=>inspect('crash',String(error.stack??error)));
    await page.context().route(/^https?:/,async route=>{
      const request = route.request(),url = new URL(request.url()),path = url.pathname;
      if (url.origin===baseURL && /^\/api\/(chat|define-chunk|tts|anki)(\/|$)/.test(path)) {
        mock.calls.push(path);
        if (path==='/api/chat') return mock.respond(route);
        return route.abort();
      }
      inspect('non-provider request',JSON.stringify([url.href,request.postData(),await request.allHeaders()]));
      if (url.origin===baseURL) {
        if (path==='/api/ai/status' && request.method()==='GET')
          return route.fulfill({json:{available:true,provider:'MockRouter',remaining:mock.remaining,guest:mock.guest}});
        if (path==='/api/ai/start' && request.method()==='POST') {
          mock.starts++;
          return route.fulfill({json:{remaining:mock.remaining}});
        }
        if (/^\/api\/(analytics|trace|crash)/.test(path)) return route.fulfill({status:204});
        if (request.method()==='GET') {
          if (path==='/api/sfx-tracks') return route.fulfill({json:{tracks:[]}});
          if (path==='/') return route.fulfill({contentType:'text/html',body:html});
          if (path==='/player.js') return route.fulfill({contentType:'application/javascript',body:bundle});
          if (path==='/api/pack-asset'||['image','media','font'].includes(request.resourceType()))
            return route.fulfill({status:204});
        }
      }
      unexpected.push(path);
      return route.abort();
    });
    await use(mock);
    await Promise.all(logs);
    expect(leaks,'Sensitive text reached browser diagnostics or telemetry').toEqual([]);
    expect(unexpected,'Nonlocal traffic or unexpected writes').toEqual([]);
  }
});

async function open(page:Page) {
  await page.goto('/');
  await button(page,/^Start chatting$/i).click();
  await expect(head(page)).toContainText(/Practice mode/i);
  await expect(box(page)).toBeEditable();
  await expect.poll(async()=> (await save(page))?.packs[classicId]?.stories.lin.seen).toContain(1);
}
async function offer(page:Page) {
  const optIn = button(page,/use ai|try ai|switch to ai|start ai/i);
  await expect(optIn,'Provide a deliberate way to opt into AI from Practice').toBeVisible({timeout:1500});
  await optIn.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  return dialog;
}
async function start(page:Page,mock:Mock) {
  const before = mock.calls.length;
  const consent = await offer(page);
  await consent.getByRole('button',{name:/start ai|agree and start/i}).click();
  await expect(head(page)).toContainText(/AI (chat|mode)/i);
  await expect(head(page)).toContainText(new RegExp('\\b'+mock.remaining+' (messages|credits)','i'));
  expect(mock.calls).toHaveLength(before);
}
async function send(page:Page,text:string) {
  await box(page).fill(text);
  await button(page,/^Send$/).click();
}

test.describe('[TRY-02] Lin teaches coffee during the guest trial',()=>{
  const mixed = '我喜欢喝 coffee。';
  const mandarin = '我喜欢喝咖啡。';
  const coffee = {english:'coffee',hanzi:'咖啡',pinyin:'kāfēi'};

  test.beforeEach(async({page,mock})=>{
    mock.guest = true;
    await open(page);
    await expect(button(page,/^Notebook 0$/)).toBeVisible();
    const consent = await offer(page);
    await consent.getByRole('button',{name:/start ai/i}).click();
    await expect(head(page)).toContainText(/AI chat/i);
  });

  test('one structured capture locks English and accepts Mandarin reuse',async({page,mock})=>{
    const sent:string[] = [];
    mock.respond = route=>{
      const {id,text} = route.request().postDataJSON();
      expect(id).toBe(lin.id);
      sent.push(text);
      const answer = text===mixed ? reply : {
        ...reply,character_reply_hanzi:'你每天都喝吗？',character_reply_pinyin:'Nǐ měitiān dōu hē ma?',
        english_translation:'Do you drink it every day?',newly_learned_words:[],completed_micro_quests:[]
      };
      return route.fulfill({headers:{'x-remaining-messages':String(mock.remaining-sent.length)},
        json:{...answer,grammar_correction:{...answer.grammar_correction,user_original:text}}});
    };
    await send(page,mixed);
    await expect(answers(page)).toHaveCount(2);
    const notebook = button(page,/^Notebook 1$/);
    await expect(notebook).toBeVisible();
    const first = await save(page);
    expect(first.packs[classicId].stories.lin.turns).toMatchObject([
      {text:mixed,reply:{newly_learned_words:[coffee]}}
    ]);
    expect(first.learnedWords).toMatchObject([{...coffee,characterId:lin.id,mandarin_usage_count:0}]);
    await notebook.click();
    const entry = page.getByRole('dialog').getByRole('article');
    await expect(entry).toHaveCount(1);
    for (const value of Object.values(coffee)) await expect(entry).toContainText(value);
    await button(page,/^Close$/).click();

    await box(page).fill(mixed);
    await expect(button(page,/^Send$/)).toBeDisabled();
    await box(page).press('Enter');
    await expect(page.locator('.composer').getByRole('alert')).toContainText('咖啡');
    expect(sent).toEqual([mixed]);
    expect(await save(page)).toEqual(first);

    await send(page,mandarin);
    await expect(answers(page)).toHaveCount(3);
    expect(sent).toEqual([mixed,mandarin]);
    await expect.poll(async()=> (await save(page)).learnedWords).toMatchObject([
      {...coffee,mandarin_usage_count:1}
    ]);
  });

  test('dialogue alone cannot complete the lesson without a structured capture',async({page,mock})=>{
    mock.respond = route=>route.fulfill({json:{...reply,newly_learned_words:[],
      grammar_correction:{...reply.grammar_correction,user_original:mixed}}});
    const before = await save(page);
    await Promise.all([page.waitForResponse('**/api/chat'),send(page,mixed)]);
    await expect(box(page)).toBeEditable();
    expect(await save(page)).toEqual(before);
    await expect(box(page)).toHaveValue(mixed);
  });
});

base('[TRY-01/TRY-03] identical onboarding and lesson, stable guest balances after reload and browser restart',async({baseURL},info)=>{
  base.setTimeout(90000);
  const onboarding = [];
  for (const arm of [3,5]) {
    const profile = info.outputPath('guest-'+arm);
    const ledger = new Map<string,unknown>();
    let draws = 0, calls = 0;
    const economy = {
      enabled:true,guestExchanges:arm,accounts:{},openingBalance:5000,
      limits:{trial:5000,subscriber:5000,global:5000},
      statement:async()=>({balance:5000,charges:[]}),
      trialDraw:()=>{draws++;return arm===3?0:0.999;}
    };
    const policy = {model:'mock',route:'mock',revision:'1',inputRate:1,outputRate:1,
      input:100,output:100,history:2,timeoutMs:500,retries:0,attemptCost:200,exchangeCost:200,exchangeMs:500,quota:10};
    const launch = async()=>{
      const context = await chromium.launchPersistentContext(profile,{
        baseURL,headless:true,channel:info.project.use.channel,serviceWorkers:'block',...info.project.use.launchOptions
      });
      const page = await context.newPage();
      await context.route(/^https?:/,async route=>{
        const url = new URL(route.request().url());
        if (url.origin!==baseURL) return route.abort();
        if (url.pathname==='/') return route.fulfill({contentType:'text/html',body:html});
        if (url.pathname==='/player.js') return route.fulfill({contentType:'application/javascript',body:bundle});
        if (url.pathname==='/api/sfx-tracks') return route.fulfill({json:{tracks:[]}});
        if (!['/api/chat','/api/ai/status','/api/ai/start'].includes(url.pathname)) return route.abort();
        // Resolve the actual profile on every request. Only provider I/O and
        // transport are simulated. The real ledger assigns and debits the arm.
        const guest = await page.evaluate(()=>JSON.parse(localStorage.getItem('xinyu.guest.v1')!));
        const who = {guestId:guest.guestId,account:'guest:'+guest.guestId,session:guest.sessionId,network:'local'};
        if (url.pathname!=='/api/chat') return route.fulfill({json:{
          provider:'MockRouter',guest:true,available:true,remaining:remaining(ledger,economy,who)
        }});
        const id = 'turn-'+(++calls);
        const denied = holdFunds(ledger,economy,id,who,policy,true,id);
        if (denied) return route.fulfill({status:denied});
        finish(ledger,id,{attempts:[{chargeId:id,cost:100}],reply});
        return route.fulfill({json:reply,headers:{'x-remaining-messages':String(remaining(ledger,economy,who))}});
      });
      return page;
    };
    const guestId = (page:Page)=>page.evaluate(()=>JSON.parse(localStorage.getItem('xinyu.guest.v1')!).guestId);
    let page = await launch();
    try {
      await page.goto('/');
      const briefing = await page.getByRole('dialog').innerText();
      await button(page,/^Start chatting$/i).click();
      await expect(head(page)).toContainText('Practice mode');
      await expect(head(page)).toContainText(arm+' AI exchanges');
      await expect(answers(page)).toHaveText([lin.greeting]);
      expect.soft(draws).toBe(1);
      expect(calls).toBe(0);
      const owner = await guestId(page);
      const consent = await offer(page);
      const copy = (await consent.innerText()).replace(/\b[35](?= (?:AI )?(?:messages|exchanges))/g,'N');
      await consent.getByRole('button',{name:/start ai/i}).click();
      await expect(head(page)).toContainText('AI chat');
      await send(page,lin.input);
      await expect(head(page)).toContainText((arm-1)+' AI exchanges');
      await expect(answers(page)).toHaveText([lin.greeting,reply.character_reply_hanzi]);
      onboarding.push({briefing,copy,conversation:await page.locator('.feed').innerText()});
      economy.guestExchanges = 8-arm;
      for (const restart of [false,true]) {
        if (restart) {
          await page.context().close();
          page = await launch();
          await page.goto('/');
        } else await page.reload();
        await expect(button(page,/Try AI free/i)).toBeVisible();
        expect(await guestId(page)).toBe(owner);
        await expect(answers(page)).toHaveText([lin.greeting,reply.character_reply_hanzi]);
        expect.soft(await head(page).innerText()).toContain((arm-1)+' AI exchanges');
        expect.soft(draws).toBe(1);
        expect(calls).toBe(1);
      }
    } finally { await page.context().close(); }
  }
  expect(onboarding[1]).toEqual(onboarding[0]);
});

for (const limit of [2,4]) {
  test('[TRY-01] a new guest can practice freely beside a visible '+limit+'-exchange AI trial offer',async({page,mock})=>{
    mock.guest = true;
    mock.remaining = limit;
    await open(page);
    await expect(button(page,/try ai|ai trial/i)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await send(page,lin.input);
    await expect(answers(page).last()).toHaveText(lin.answer);
    expect(mock.calls).toEqual([]);
    expect(mock.starts).toBe(0);
    await expect(head(page)).toContainText(new RegExp('\\b'+limit+' (?:AI )?(?:messages|exchanges)','i'));
    await expect(head(page)).not.toContainText(/\b20\b/);
    const prompt = await offer(page);
    await expect(prompt).toContainText(/free trial|free (?:AI )?(?:messages|exchanges)|guest trial/i);
    await expect(prompt).toContainText(new RegExp('\\b'+limit+'\\b'));
    expect(mock.starts).toBe(0);
  });
}

test('[TRY-01] the last accepted exchange returns to playable Practice without a signup or extra request',async({page,mock})=>{
  mock.guest = true;
  mock.remaining = 2;
  await open(page);
  const consent = await offer(page);
  await consent.getByRole('button',{name:/start ai|agree and start/i}).click();
  await expect(head(page)).toContainText(/AI (chat|mode)/i);
  await expect(head(page)).toContainText(/\b2 (?:AI )?(?:messages|exchanges)/i);
  mock.respond = route=>route.fulfill({json:reply,headers:{'x-remaining-messages':'1'}});
  await send(page,lin.input);
  await expect(answers(page).last()).toHaveText(reply.character_reply_hanzi);
  await expect(head(page)).toContainText(/\b1 (?:AI )?(?:message|exchange)/i);
  await expect(head(page)).toContainText(/AI (chat|mode)/i);
  mock.remaining = 0;
  mock.respond = route=>route.fulfill({headers:{'x-remaining-messages':'0'},json:{
    ...reply,character_reply_hanzi:'明天见！',character_reply_pinyin:'Míngtiān jiàn!',english_translation:'See you tomorrow!',
    newly_learned_words:[],completed_micro_quests:[],grammar_correction:{...reply.grammar_correction,user_original:'再见！'}
  }});
  await send(page,'再见！');
  await expect(answers(page).last()).toHaveText('明天见！');
  await expect(head(page)).toContainText(/\b0 (?:AI )?(?:messages|exchanges)/i);
  await expect(head(page)).toContainText(/Practice mode/i);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(box(page)).toBeEditable();
  await send(page,'谢谢！');
  await expect(answers(page)).toHaveCount(4);
  await expect(button(page,/^Notebook 1$/)).toBeVisible();
  expect(mock.starts).toBe(1);
  expect(mock.calls).toEqual(['/api/chat','/api/chat']);
});

test('[PRV-02/03] discloses data before explicit start and keeps declined drafts, notebook and tokens local',async({page,mock})=>{
  await page.addInitScript(entry=>{
    localStorage.setItem('xinyu.mode','ai');
    localStorage.setItem('xinyu.token',entry.token);
  },{token:canaries[3]});
  await open(page);
  const saved = await save(page);
  saved.learnedWords.push({...word,id:'private',english:'tea',context_note:canaries[2],hanzi:'茶'});
  await page.evaluate(snapshot=>localStorage.setItem('xinyu.game.v2',JSON.stringify(snapshot)),saved);
  await page.reload();
  await expect(button(page,/^Notebook 1$/)).toBeVisible();
  await send(page,canaries[1]);
  await expect(answers(page)).toHaveCount(2);
  await box(page).fill(canaries[0]);
  const dialog = await offer(page);
  for (const term of [/MockRouter/i,/current message/i,/recent|last \d+/i,/language/i,/progress|quest|stage/i])
    await expect(dialog).toContainText(term);
  expect(mock.starts).toBe(0);
  expect(mock.calls).toEqual([]);
  await dialog.getByRole('button',{name:/cancel|stay in practice/i}).click();
  await expect(box(page)).toHaveValue(canaries[0]);
  await expect(head(page)).toContainText(/practice mode/i);
  await button(page,/^Send$/).click();
  await expect(answers(page)).toHaveCount(3);
  expect(mock.starts).toBe(0);
  expect(mock.calls).toEqual([]);
});

test('[AI-03/04] one accepted submission adds one turn, one reward set and one credit debit even on double send',async({page,mock})=>{
  await open(page);
  await start(page,mock);
  const initial = (await save(page)).packs[classicId].stories.lin;
  let release!:()=>void;
  const gate = new Promise<void>(resolve=>{release=resolve;});
  const respond = mock.respond;
  mock.respond = async route=>{await gate;await respond(route);};
  try {
    await box(page).fill(lin.input);
    await box(page).press('Enter');
    await expect.poll(()=>mock.calls.length).toBe(1);
    await page.keyboard.press('Enter');
    await expect(button(page,/^Send$/)).toBeDisabled();
    expect((await save(page)).packs[classicId].stories.lin).toEqual(initial);
  } finally { release(); }
  await expect(answers(page)).toHaveText([lin.greeting,reply.character_reply_hanzi]);
  await expect(box(page)).toHaveValue('');
  await expect(head(page)).toContainText(/2 (messages|credits)/i);
  await expect.poll(async()=> (await save(page)).learnedWords.length).toBe(1);
  const saved = await save(page);
  const after = saved.packs[classicId].stories.lin;
  expect(after.turns).toHaveLength(1);
  expect(after.turns[0]).toMatchObject({text:lin.input,reply,bonus:3,gain:9});
  expect(after.affection).toBe(initial.affection+9);
  expect(after.quests).toEqual(reply.completed_micro_quests);
  expect(saved.learnedWords[0].english).toBe('coffee');
  expect(mock.calls).toEqual(['/api/chat']);
});

for (const [problem,status,reason] of [
  ['provider outage',503,/unavailable|offline|service/i],
  ['depleted credits',429,/allowance|credit|messages/i],
  ['invalid reply',502,/reply|response|format/i],
  ['broken JSON',200,/reply|response|format/i]
] as const) {
  test('[AI-03/04] '+problem+' keeps the draft and prior rewards, then switches to local Practice until opt-in',async({page,mock})=>{
    await open(page);
    await send(page,'你好！');
    await expect(answers(page)).toHaveCount(2);
    await start(page,mock);
    const before = await save(page);
    const remaining = status===429?0:3;
    const error = {503:'AI service unavailable',429:'No messages remaining',502:'Invalid AI reply',200:''}[status];
    mock.respond = route=>route.fulfill({status,contentType:'application/json',
      headers:{'x-remaining-messages':String(remaining)},body:status===200?'{"bad":':JSON.stringify({error})});
    await send(page,lin.input);
    const alert = page.getByRole('alert').filter({hasText:reason});
    await expect(alert).toBeVisible();
    await expect(box(page)).toHaveValue(lin.input);
    await expect(answers(page)).toHaveCount(2);
    await expect(page.locator('.outgoing')).toHaveCount(1);
    expect(await save(page)).toEqual(before);
    await expect(head(page)).toContainText(new RegExp('\\b'+remaining+' (messages|credits)','i'));
    await button(page,/use practice|switch to practice|continue in practice/i).click();
    await expect(head(page)).toContainText(/Practice mode/i);
    await expect(box(page)).toHaveValue(lin.input);
    expect(await save(page)).toEqual(before);
    await button(page,/^Send$/).click();
    await expect(answers(page).last()).toHaveText(lin.answer);
    await expect(answers(page)).toHaveCount(3);
    await expect(button(page,/^Notebook 1$/)).toBeVisible();
    mock.respond = route=>route.fulfill({headers:{'x-remaining-messages':'2'},json:{
      ...reply,newly_learned_words:[],completed_micro_quests:[],
      grammar_correction:{...reply.grammar_correction,user_original:'再见！'},
      character_reply_hanzi:'明天见！',character_reply_pinyin:'Míngtiān jiàn!',english_translation:'See you tomorrow!'
    }});
    await page.reload();
    await expect(head(page)).toContainText(/Practice mode/i);
    await send(page,'谢谢！');
    await expect(answers(page)).toHaveCount(4);
    expect(mock.calls).toEqual(['/api/chat']);
    expect(mock.starts).toBe(1);
    // Simulate service recovery. Only a deliberate opt-in may resume spending.
    await start(page,mock);
    expect(mock.starts).toBe(2);
    await send(page,'再见！');
    await expect(answers(page).last()).toHaveText('明天见！');
    expect(mock.calls).toEqual(['/api/chat','/api/chat']);
  });
}
