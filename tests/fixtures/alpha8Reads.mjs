// Run in a child process so observing filesystem reads cannot affect other
// tests. Allow bounded validation reads before the first asset request.
import fs from 'node:fs';
import {registerHooks, syncBuiltinESMExports} from 'node:module';
import {extname, resolve} from 'node:path';

const [, , officialRoot, communityRoot, active, inactive, track] = process.argv;
const file = resolve(communityRoot, 'park', track);
const size = fs.statSync(file).size;
let eager = 0;
const matches = path => typeof path === 'string' && resolve(path) === file;
for (const [api, method] of [[fs, 'readFileSync'], [fs, 'readFile'], [fs.promises, 'readFile']]) {
  const original = api[method];
  api[method] = function (path, ...args) {
    if (matches(path)) eager++;
    return original.call(this, path, ...args);
  };
}
const open = fs.promises.open;
fs.promises.open = async function (path, ...args) {
  const handle = await open.call(this, path, ...args);
  if (matches(path)) {
    const read = handle.read.bind(handle);
    let bytes = 0;
    handle.read = async (...params) => {
      const result = await read(...params);
      bytes += result.bytesRead;
      if (bytes >= size) eager++;
      return result;
    };
    const readAll = handle.readFile.bind(handle);
    handle.readFile = (...params) => {eager++; return readAll(...params);};
  }
  return handle;
};
syncBuiltinESMExports();
// Resolve TypeScript imports the same way as the local launcher.
registerHooks({resolve(name, context, next) {
  if (context.parentURL?.endsWith('.ts') && name.startsWith('.') && !extname(name)) name += '.ts';
  return next(name, context);
}});
const {loadRegistry} = await import('../../lib/packRegistry.ts');
const registry = await loadRegistry({officialRoot, communityRoot});
for (let i = 0; i < 10; i++) registry.resolve(active, 'mei');
const beforeRequest = eager;
const asset = await registry.readAsset(inactive, track);
process.stdout.write(JSON.stringify({eager: beforeRequest, served: asset?.bytes.length}));
