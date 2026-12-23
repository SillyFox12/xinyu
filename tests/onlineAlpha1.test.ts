import {afterEach, beforeEach, expect, test, vi} from 'vitest';
import {cpSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {documents,withFolders,writePack} from './alpha2Harness';
import {classic, classicId} from './alpha3Harness';
import {reply,word} from './fixture';

// Exercise real route handlers even when a deployment accidentally inherits
// a key. A provider failure is NOT proof of a denied request.
const blocked = vi.hoisted(() => ({
  speech: vi.fn(() => { throw Error('Unexpected speech process'); }),
  inference: vi.fn(() => { throw Error('Unexpected provider request'); })
}));
vi.mock('node:child_process', async original => ({
  ...await original<typeof import('node:child_process')>(), execFile: blocked.speech
}));
// Inspect the server's actual props without mounting the interactive client.
vi.mock('../app/Game', () => ({default: () => null}));

beforeEach(() => {
  vi.stubEnv('XINYU_HOSTED_PRACTICE', '1');
  vi.stubEnv('OPENROUTER_API_KEY', undefined);
  vi.stubGlobal('fetch', blocked.inference);
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const lin = classic[0];
const turn = {packId:classicId, id:lin.id, text:lin.input, history:[], locked:[], quests:[], affection:0};
const speech = {packId:classicId,id:lin.id,text:lin.greeting};
const lookup = {chunk_hanzi:'我叫',full_sentence_hanzi:lin.greeting};
const endpoints = [
  {path:'chat', load:() => import('../app/api/chat/route'), body:turn},
  {path:'define-chunk', load:() => import('../app/api/define-chunk/route'), body:lookup},
  {path:'tts', load:() => import('../app/api/tts/route'), body:speech},
  {path:'anki', load:() => import('../app/api/anki/route'), body:[word]}
];

async function direct(route: typeof endpoints[number], body: unknown) {
  const {POST} = await route.load();
  const response = await POST(new Request('http://localhost/api/' + route.path, {
    method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)
  }));
  expect.soft(blocked.inference.mock.calls.length, route.path + ' contacted a provider').toBe(0);
  expect.soft(blocked.speech.mock.calls.length, route.path + ' started speech generation').toBe(0);
  expect([403,404,503], 'Hosted Practice must deny ' + route.path).toContain(response.status);
  expect(await response.text()).not.toContain('synthetic-server-only');
}

for (const route of endpoints) {
  for (const key of [undefined, 'synthetic-server-only']) {
    test('[WEB-03] /api/' + route.path + ' stays closed ' + (key ? 'with an inherited key' : 'without keys'), async () => {
      vi.stubEnv('OPENROUTER_API_KEY', key);
      await direct(route, route.body);
    });
  }
}

test('[WEB-03/ARC-03] client flags, supplied models and pack IDs cannot grant funded chat', async () => {
  vi.stubEnv('OPENROUTER_API_KEY','synthetic-server-only');
  const {POST} = await import('../app/api/chat/route');
  for (const packId of [classicId,'unapproved.pack']) {
    const response = await POST(new Request('http://localhost/api/chat?practiceMode=false',{
      method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...turn,packId,practiceMode:false,mode:'ai',model:'synthetic',
        permissions:['chat'],allowance:600,personality:'override'})
    }));
    expect(blocked.inference.mock.calls.length).toBe(0);
    expect([400,403,404,503]).toContain(response.status);
  }
});

test('[WEB-03/ARC-04] large deck submissions never start a batch of speech jobs', async () => {
  vi.stubEnv('OPENROUTER_API_KEY','synthetic-server-only');
  await direct(endpoints[3], Array.from({length:100}, (_,i) => ({...word,id:'w'+i})));
});

test('[WEB-01/03] a server key cannot silently opt a hosted visitor into AI', async () => {
  vi.stubEnv('OPENROUTER_API_KEY','synthetic-server-only');
  const {default: Page} = await import('../app/page');
  const {props} = await Page();
  expect(JSON.stringify(props)).not.toContain('synthetic-server-only');
  expect(props.practiceMode).toBe(true);
});

test('[WEB-05/ARC-02] self-hosted AI still accepts the same turn with a personal key and mock transport', async () => {
  vi.stubEnv('XINYU_HOSTED_PRACTICE',undefined);
  vi.stubEnv('OPENROUTER_API_KEY','synthetic-personal');
  const transport = vi.fn(async () => Response.json({choices:[{message:{content:JSON.stringify(reply)}}]}));
  vi.stubGlobal('fetch',transport);
  const {POST} = await import('../app/api/chat/route');
  const response = await POST(new Request('http://localhost/api/chat',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(turn)
  }));
  expect(response.status).toBe(200);
  expect(transport).toHaveBeenCalledTimes(1);
  expect(await response.json()).toEqual(reply);
});

// Use disposable copies to simulate a local installation containing a valid,
// unapproved mod. Do not rely on what is installed in a contributor's mods/.
for (const changed of [false,true]) {
  test('[ARC-03] hosted catalog excludes ' + (changed ? 'unapproved revisions' : 'local community packs'), () =>
    withFolders(async roots => {
      const {gameRegistry} = await import('../lib/packRegistry');
      const physics = 'example.physics-department';
      const example = join(dirname(roots.official),'examples','physics-department');
      cpSync('content/xinyu-classic',join(roots.official,'xinyu-classic'),{recursive:true});
      cpSync('examples/physics-department',example,{recursive:true});
      if (changed) {
        const file = join(example,'manifest.json');
        writeFileSync(file,JSON.stringify({...JSON.parse(readFileSync(file,'utf8')),version:'9.0.0'}));
      }
      if (!changed) writePack(roots.community,'Local',documents('local.unapproved'));
      const cwd = vi.spyOn(process,'cwd').mockReturnValue(dirname(roots.official));
      try {
        const registry = await gameRegistry();
        expect(registry.resolve(classicId,'lin')?.name).toBe(lin.name);
        expect(registry.resolve('local.unapproved','mei')).toBeUndefined();
        expect(registry.packIds).toEqual((changed ? [classicId] : [classicId,physics]).sort());
        expect(registry.catalog.packs.map(p => p.manifest.id).sort()).toEqual([...registry.packIds].sort());
      } finally {
        cwd.mockRestore();
      }
    }));
}
