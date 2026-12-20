import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {dirname, join} from 'node:path';

export type ClientPack = {
  manifest: {id: string};
  characters: {id: string; name: string; greeting: {text: string}}[];
};

export function restartPage(official: string): {packs: ClientPack[]; practiceMode: boolean} {
  const script = join(process.cwd(), 'tests', 'fixtures', 'alpha5Page.cjs');
  const props = JSON.parse(execFileSync(process.execPath, [script], {
    cwd: dirname(official), encoding: 'utf8', windowsHide: true,
    env: {...process.env, OPENROUTER_API_KEY: ''}
  }));
  assert.ok(Array.isArray(props.packs), 'Expected the Next.js page to supply the installed packs');
  return props;
}
