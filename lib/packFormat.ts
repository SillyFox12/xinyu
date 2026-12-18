const engineVersion = '0.2.0';
const text = {type: 'string', pattern: '\\S', description: 'nonblank text'};
const version = {type: 'string', pattern: '^\\d+\\.\\d+\\.\\d+$', description: 'a version such as 1.0.0'};
const segment = '[a-z0-9]+(?:-[a-z0-9]+)*';
const manifest = {
  type: 'object',
  required: ['schemaVersion', 'id', 'name', 'version', 'language'],
  properties: {
    schemaVersion: {const: 1},
    id: {type: 'string', pattern: '^' + segment + '(?:\\.' + segment + ')*$', description: 'a lowercase pack ID such as school.tea-shop'},
    name: text, version, language: {const: 'zh-CN'},
    minimumEngineVersion: {...version, default: engineVersion}
  }
} as const;
const character = {
  type: 'object',
  required: ['id', 'name', 'greeting'],
  properties: {
    id: {type: 'string', pattern: '^' + segment + '$', description: 'a lowercase character ID such as mei-2'},
    name: text,
    personality: {type: 'string', default: 'Friendly, patient and supportive.'},
    portrait: {...text, default: 'default'},
    greeting: {
      type: 'object',
      required: ['text', 'pronunciation', 'translation'],
      properties: {text, pronunciation: text, translation: text}
    }
  }
} as const;

export const packSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object', required: ['manifest', 'characters'],
  properties: {manifest, characters: {type: 'array', minItems: 1, items: character}}
};

export const minimalPack = {
  'manifest.json': JSON.stringify({
    schemaVersion: 1, id: 'school.tea-shop', name: 'Tea Shop', version: '1.0.0', language: 'zh-CN'
  }, null, 2),
  'characters/mei/character.json': JSON.stringify({
    id: 'mei', name: '梅',
    greeting: {text: '你想喝什么茶？', pronunciation: 'Nǐ xiǎng hē shénme chá?', translation: 'What tea would you like?'}
  }, null, 2)
};

type Diagnostic = {
  severity: 'error' | 'warning';
  file: string;
  field?: string;
  line?: number;
  column?: number;
  expected: string;
  suggestion: string;
};

type ObjectRule = {
  required: readonly string[];
  properties: Record<string, ObjectRule | {const: string | number} |
    {type: string; pattern?: string; description?: string; default?: string}>;
};

// Every v1 property is required or has a default after validation.
type Normalized<T> = T extends {properties: infer P}
  ? {-readonly [K in keyof P]: Normalized<P[K]>}
  : T extends {const: infer C} ? C : string;

// Only the object, string and constant rules used by the v1 documents.
function check(value: unknown, rule: ObjectRule, file: string, diagnostics: Diagnostic[], path = '') {
  const error = (field: string, expected: string) => diagnostics.push({
    severity: 'error', file, field, expected, suggestion: 'Set ' + field + ' to ' + expected + '.'
  });
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    error(path || '$', 'a JSON object');
    return;
  }
  const record = value as Record<string, unknown>;
  const field = (key: string) => path ? path + '.' + key : key;
  for (const key of Object.keys(record)) {
    if (Object.hasOwn(rule.properties, key)) continue;
    diagnostics.push({severity: 'warning', file, field: field(key),
      expected: Object.keys(rule.properties).join(', '), suggestion: 'Remove or rename this unknown field.'});
    delete record[key];
  }
  for (const [key, child] of Object.entries(rule.properties)) {
    if (!Object.hasOwn(record, key) && !rule.required.includes(key)) {
      if ('default' in child) record[key] = child.default;
      continue;
    }
    const item = record[key];
    if ('properties' in child) check(item, child, file, diagnostics, field(key));
    else if ('const' in child) {
      if (item !== child.const) error(field(key), JSON.stringify(child.const));
    } else if (typeof item !== 'string' || (child.pattern && !new RegExp(child.pattern).test(item))) {
      error(field(key), child.description ?? 'a string');
    }
  }
}

function parseLocation(raw: string, error: unknown) {
  // V8 sometimes reports an unexpected token without its offset.
  const message = String(error);
  const position = /position (\d+)/.exec(message);
  const token = /Unexpected token '(.)'/.exec(message)?.[1];
  const offset = position ? Number(position[1]) : token
    ? raw.replace(/"(?:[^"\\]|\\.)*"/g, s => ' '.repeat(s.length)).indexOf(token)
    : raw.length;
  const lines = raw.slice(0, offset).split(/\r\n?|\n/);
  return {line: lines.length, column: lines[lines.length - 1].length + 1};
}

export function validatePack(files: Record<string, string>) {
  const diagnostics: Diagnostic[] = [];
  function read(file: string, rule: ObjectRule) {
    let value: unknown;
    try {
      value = JSON.parse(files[file]);
    } catch (error) {
      diagnostics.push({severity: 'error', file, ...parseLocation(files[file], error),
        expected: 'valid JSON', suggestion: 'Check the punctuation and quotes at this position.'});
      return;
    }
    check(value, rule, file, diagnostics);
    return value;
  }

  const paths = Object.keys(files).filter(p => /^characters\/[^/]+\/character\.json$/.test(p)).sort();
  const file = 'manifest.json';
  if (!paths.length) diagnostics.push({severity: 'error', file, field: 'characters',
    expected: 'at least one character', suggestion: 'Add characters/mei/character.json.'});
  if (!Object.hasOwn(files, file)) {
    diagnostics.push({severity: 'error', file, field: 'manifest',
      expected: 'a pack manifest', suggestion: 'Add manifest.json at the pack root.'});
    return {pack: null, diagnostics};
  }

  const meta = read(file, manifest) as Normalized<typeof manifest>;
  const entries = paths.map(path => read(path, character) as Normalized<typeof character>);
  if (diagnostics.some(d => d.severity === 'error')) return {pack: null, diagnostics};

  const required = meta.minimumEngineVersion.split('.').map(Number);
  const current = engineVersion.split('.').map(Number);
  const i = current.findIndex((part, index) => part !== required[index]);
  if (i >= 0 && required[i] > current[i]) {
    diagnostics.push({severity: 'error', file, field: 'minimumEngineVersion',
      expected: engineVersion + ' or earlier', suggestion: 'Upgrade Xinyu or use a compatible pack.'});
    return {pack: null, diagnostics};
  }

  const characters = entries.map(entry => ({
    ...entry, level: 'Beginner', maxEnglishWords: 3, requiredQuests: [] as string[]
  }));
  return {pack: {manifest: meta, characters}, diagnostics};
}
