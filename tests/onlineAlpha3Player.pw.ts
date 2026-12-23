import {test as base,expect,type Page,type Route} from '@playwright/test';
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
  calls:string[]; starts:number; remaining:number;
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
          return route.fulfill({json:{available:true,provider:'MockRouter',remaining:mock.remaining}});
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
