import {test} from 'vitest';
import assert from 'node:assert/strict';

// Alpha.1 contract boundary. Keys are pack-relative names, values are raw JSON text.
// Only this adapter needs to change if the implementation chooses a different API.
type Files = Record<string, string>;
// One-based positions for JSON syntax errors. For missing documents use
// "manifest" or "characters" on manifest.json. A bad root value uses "$".
type Diagnostic = {
  severity: 'error' | 'warning';
  file: string;
  field?: string; // e.g. greeting.translation
  line?: number;
  column?: number;
  expected?: string;
  suggestion?: string;
};
type Pack = {
  manifest: typeof manifest & {minimumEngineVersion: string; dependencies?: string[]};
  characters: Array<typeof mei & {
    personality: string;
    level: string;
    maxEnglishWords: number;
    requiredQuests: string[];
    portrait: string;
  }>;
};
type Format = {
  // Public JSON Schema for {manifest, characters}, plus the raw starter files.
  packSchema: Record<string, unknown>;
  minimalPack: Files;
  validatePack(files: Files): {pack: Pack | null; diagnostics: Diagnostic[]};
};

// Late binding lets Classic and legacy-save tests run before the format module exists.
async function format(): Promise<Format> {
  const entry = '../lib/packFormat.ts';
  const api: Format = await import(/* @vite-ignore */ entry);
  assert.equal(typeof api.validatePack, 'function', 'Expected validatePack(files) in ' + entry);
  return api;
}

const manifestFile = 'manifest.json';
const characterFile = 'characters/mei/character.json';
const manifest = {schemaVersion: 1, id: 'school.tea-shop', name: 'Tea Shop', version: '1.0.0', language: 'zh-CN'};
const mei = {
  id: 'mei', name: '梅',
  greeting: {text: '你想喝什么茶？', pronunciation: 'Nǐ xiǎng hē shénme chá?', translation: 'What tea would you like?'}
};

function files(meta: object = manifest, character: object = mei): Files {
  return {[manifestFile]: JSON.stringify(meta), [characterFile]: JSON.stringify(character)};
}

function accept(api: Format, input: Files) {
  const {pack, diagnostics} = api.validatePack(input);
  assert.deepEqual(diagnostics, [], JSON.stringify(input));
  assert.ok(pack, 'Expected a valid pack for ' + JSON.stringify(input));
  return pack;
}

function reject(api: Format, input: Files, file: string, field?: string) {
  const {pack, diagnostics} = api.validatePack(input);
  const label = file + ' ' + (field ?? 'parse error') + ' in ' + JSON.stringify(input);
  assert.equal(pack, null, 'Unexpectedly accepted ' + label);
  const error = diagnostics.find(d => d.severity === 'error' && d.file === file &&
    (field === undefined || d.field === field));
  assert.ok(error, 'Missing diagnostic for ' + label + ': ' + JSON.stringify(diagnostics));
  if (field === undefined) {
    assert.ok(Number.isInteger(error.line) && Number(error.line) > 0, 'Missing line for ' + label);
    assert.ok(Number.isInteger(error.column) && Number(error.column) > 0, 'Missing column for ' + label);
  }
  assert.ok(error.expected?.trim(), 'Explain the expected value for ' + label);
  assert.ok(error.suggestion?.trim(), 'Suggest a correction for ' + label);
  return error;
}

test('[FMT-01] public JSON Schema pins version 1 and declares the required document fields', async () => {
  const api = await format();
  const schema = api.packSchema;
  assert.ok(schema, 'Expected a public packSchema export');
  assert.match(String(schema.$schema), /^https?:\/\/json-schema\.org\/.+schema#?$/);
  assert.deepEqual(JSON.parse(JSON.stringify(schema)), schema, 'Schema must be portable JSON');
  // Walk the published contract so inline definitions and reusable $defs both work.
  // Validation itself belongs to validatePack, never to a copy in this test.
  const declarations: Record<string, unknown>[] = [];
  function visit(value: unknown) {
    if (!value || typeof value !== 'object') return;
    if (!Array.isArray(value)) declarations.push(value as Record<string, unknown>);
    Object.values(value).forEach(visit);
  }
  visit(schema);
  for (const fields of [Object.keys(manifest), Object.keys(mei), Object.keys(mei.greeting)]) {
    assert.ok(declarations.some(({required}) =>
      Array.isArray(required) && fields.every(field => required.includes(field))
    ), 'Missing required fields in schema: ' + fields.join(', '));
  }
  const versions = declarations.map(d => (d.properties as Record<string, unknown> | undefined)?.schemaVersion);
  assert.ok(versions.some(value => {
    const rule = value as {const?: unknown; enum?: unknown[]} | undefined;
    return rule?.const === 1 || (rule?.enum?.length === 1 && rule.enum[0] === 1);
  }), 'schemaVersion must be constrained to numeric 1');
});

test('[FMT-01] published starter contains exactly two raw documents for Mei', async () => {
  const api = await format();
  assert.ok(api.minimalPack, 'Expected a public minimalPack export');
  assert.deepEqual(Object.keys(api.minimalPack).sort(), [characterFile, manifestFile]);
  for (const raw of Object.values(api.minimalPack)) assert.equal(typeof raw, 'string');
  const pack = accept(api, {...api.minimalPack});
  assert.equal(pack.manifest.schemaVersion, 1);
  assert.deepEqual(pack.characters.map(c => c.id), ['mei']);
});

test('[FMT-01] two minimal documents validate offline with the documented defaults', async () => {
  const key = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  try {
    const pack = accept(await format(), files());
    const {dependencies = [], ...metadata} = pack.manifest;
    assert.deepEqual(dependencies, []);
    assert.deepEqual(metadata, {...manifest, minimumEngineVersion: '0.2.0'});
    assert.equal(pack.characters.length, 1);
    const c = pack.characters[0];
    assert.equal(c.id, mei.id);
    assert.equal(c.name, mei.name);
    assert.deepEqual(c.greeting, mei.greeting);
    assert.ok(c.personality.trim(), 'Missing default persona');
    assert.equal(c.level.toLowerCase(), 'beginner');
    assert.equal(c.maxEnglishWords, 3);
    assert.deepEqual(c.requiredQuests, []);
    assert.ok(c.portrait.trim(), 'Missing fallback portrait');
  } finally {
    if (key === undefined) delete process.env.OPENROUTER_API_KEY;
    else process.env.OPENROUTER_API_KEY = key;
  }
});

test('[FMT-01] names and folders can change independently of stable IDs, with an inline personality', async () => {
  const api = await format();
  const meta = {...manifest, id: 'campus-2.shop3', name: '校园', version: '12.10.101'};
  const custom = {...mei, id: 'shop-2', name: '小梅', personality: 'Patient and curious.'};
  const pack = accept(api, {
    [manifestFile]: JSON.stringify(meta),
    'characters/renamed/character.json': JSON.stringify(custom),
    'characters/second/character.json': JSON.stringify(mei)
  });
  assert.equal(pack.manifest.id, meta.id);
  assert.equal(pack.manifest.version, meta.version);
  assert.deepEqual(pack.characters.map(c => c.id).sort(), ['mei', 'shop-2']);
  const shopkeeper = pack.characters.find(c => c.id === custom.id);
  assert.equal(shopkeeper?.name, custom.name);
  assert.equal(shopkeeper?.personality, custom.personality);
});

test('[FMT-02] malformed JSON identifies the affected document and parse location', async () => {
  const api = await format();
  for (const file of [manifestFile, characterFile]) {
    const error = reject(api, {...files(), [file]: '{\n  "name": @\n}'}, file);
    assert.equal(error.line, 2);
    assert.equal(error.column, 11);
  }
});

test('[FMT-02] require a manifest, at least one character and object-shaped documents', async () => {
  const api = await format();
  reject(api, {[characterFile]: JSON.stringify(mei)}, manifestFile, 'manifest');
  reject(api, {[manifestFile]: JSON.stringify(manifest)}, manifestFile, 'characters');
  for (const file of [manifestFile, characterFile]) {
    for (const value of ['null', '[]', '"text"', '42']) {
      reject(api, {...files(), [file]: value}, file, '$');
    }
  }
});

test('[FMT-02] every required field rejects omission, null, wrong types and whitespace-only text', async () => {
  const api = await format();
  // JSON.stringify omits undefined properties, so each case changes just one field.
  const invalidText = [undefined, null, 42, false, [], {}, '', ' \t\n　'];
  for (const field of ['id', 'name', 'language', 'version']) {
    for (const value of invalidText) reject(api, files({...manifest, [field]: value}), manifestFile, field);
  }
  for (const field of ['id', 'name']) {
    for (const value of invalidText) reject(api, files(manifest, {...mei, [field]: value}), characterFile, field);
  }
  for (const greeting of [undefined, null, false, [], 'hello', 1]) {
    reject(api, files(manifest, {...mei, greeting}), characterFile, 'greeting');
  }
  for (const field of ['text', 'pronunciation', 'translation']) {
    for (const value of invalidText) {
      const greeting = {...mei.greeting, [field]: value};
      reject(api, files(manifest, {...mei, greeting}), characterFile, 'greeting.' + field);
    }
  }
  for (const personality of [null, 42, [], {}]) {
    reject(api, files(manifest, {...mei, personality}), characterFile, 'personality');
  }
});

test('[FMT-02] IDs use lowercase segments with internal hyphens, dots only between pack segments', async () => {
  const api = await format();
  accept(api, files({...manifest, id: 'tea-2'}));
  for (const id of ['Mei', '小梅', 'tea shop', 'tea_shop', 'a/b', '-tea', 'tea-', '.tea', 'tea.', 'a..b', 'a.-b', 'a-.b']) {
    reject(api, files({...manifest, id}), manifestFile, 'id');
    reject(api, files(manifest, {...mei, id}), characterFile, 'id');
  }
  reject(api, files(manifest, {...mei, id: 'tea.mei'}), characterFile, 'id');
});

test('[FMT-02] only numeric schema 1 and zh-CN are supported', async () => {
  const api = await format();
  for (const schemaVersion of [undefined, null, '1', true, 0, 1.5, 2]) {
    reject(api, files({...manifest, schemaVersion}), manifestFile, 'schemaVersion');
  }
  for (const language of ['zh', 'zh-TW', 'ru-RU', 'en-US']) {
    reject(api, files({...manifest, language}), manifestFile, 'language');
  }
});

test('[FMT-02] require three integer components and compare minimum engine against 0.2.0 numerically', async () => {
  const api = await format();
  for (const field of ['version', 'minimumEngineVersion']) {
    for (const value of [null, 1, '', '1', '1.2', '1.2.3.4', '-1.0.0', '0.-1.0', '0.1.-1', 'v0.1.0', '0.1.x', '0.1.0-beta']) {
      reject(api, files({...manifest, [field]: value}), manifestFile, field);
    }
  }
  for (const minimumEngineVersion of ['0.0.0', '0.1.100', '0.2.0']) {
    const pack = accept(api, files({...manifest, minimumEngineVersion}));
    assert.equal(pack.manifest.minimumEngineVersion, minimumEngineVersion);
  }
  for (const minimumEngineVersion of ['0.2.1', '0.3.0', '0.10.0', '1.0.0']) {
    reject(api, files({...manifest, minimumEngineVersion}), manifestFile, 'minimumEngineVersion');
  }
});

test('[FMT-02] unknown fields warn at their own paths and leave the normalized pack unchanged', async () => {
  const api = await format();
  const expected = accept(api, files());
  const {pack, diagnostics} = api.validatePack(files(
    {...manifest, versoin: '9.9.9'},
    {...mei, personalty: 'ignored', greeting: {...mei.greeting, extra: true}}
  ));
  assert.deepEqual(pack, expected);
  assert.deepEqual(diagnostics.map(d => [d.severity, d.file, d.field]).sort(), [
    ['warning', manifestFile, 'versoin'],
    ['warning', characterFile, 'personalty'],
    ['warning', characterFile, 'greeting.extra']
  ].sort());
});
