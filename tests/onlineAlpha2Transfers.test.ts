import {test} from 'vitest';
import assert from 'node:assert/strict';
import {mastered} from '../lib/gameEngine';
import {openSave} from '../lib/saveGame';
import {classicId} from './alpha3Harness';
import {storage} from './alpha4Harness';
import {fixture,gameKey,guestAPI,installed,packsKey,physicsId,portable,saved,selected} from './onlineAlpha2Harness';

test('[GST-01/03] the frozen v0.2.0 guest resumes both packs with drill, mastery, provenance and permanent rewards',async () => {
  const definitions = await installed();
  const local = saved();
  const view = openSave(local.disk,definitions);
  assert.deepEqual(view.blocked,{});
  const classic = view.packs[classicId];
  const lab = view.packs[physicsId];
  assert.equal(classic.id,'su');
  assert.equal(classic.stories.lin.turns[1].practiced,true);
  assert.equal(classic.stories.lin.turns[1].drillId,'test-drill');
  assert.equal(lab.id,'wu');
  assert.equal(lab.variables['lab-access'],true);
  assert.deepEqual(lab.unlocks,['research-offer','lab-partner']);
  const [coffee,tea] = view.learnedWords;
  assert.equal(mastered(coffee),true);
  assert.equal(mastered(tea),false);
  assert.deepEqual(view.learnedWords.map(w=>[w.packId,w.characterId,w.exported_to_anki]),
    [[classicId,'lin',true],[physicsId,'wu',false]]);
  assert.deepEqual(view.preferences,fixture().preferences);
  assert.deepEqual(openSave(storage(local.snapshot()).disk,definitions),view);
});

test('[GST-01] a guest can temporarily lose a pack without losing its progress on disk',async () => {
  const definitions = await installed();
  const local = saved();
  const expected = openSave(local.disk,definitions);
  const reduced = openSave(local.disk,definitions.slice(0,1));
  assert.equal(reduced.packs[physicsId],undefined);
  assert.deepEqual(reduced.learnedWords,expected.learnedWords);
  assert.deepEqual(openSave(storage(local.snapshot()).disk,definitions),expected);
});

test('[GST-02/03] a fresh destination recovers every gameplay field while retaining its own identity',async () => {
  const encode = await guestAPI('exportProgress');
  const preview = await guestAPI('previewImport');
  const apply = await guestAPI('importProgress');
  const packs = await installed();
  const source = saved();
  source.disk.setItem('guestId','SOURCE_GUEST');
  source.disk.setItem('access_token','SOURCE_TOKEN');
  source.disk.setItem('entitlements','SOURCE_PLUS');
  const before = source.snapshot();
  const file = encode(source.disk);
  assert.deepEqual(source.snapshot(),before);
  assert.deepEqual(JSON.parse(file),portable());
  const target = storage({guestId:'DESTINATION',analytics:'declined'});
  const clean = target.snapshot();
  assert.deepEqual(preview(target.disk,file,packs).conflicts,[]);
  assert.deepEqual(target.snapshot(),clean);
  apply(target.disk,file,packs,true);
  const restarted = storage(target.snapshot());
  assert.equal(restarted.disk.getItem('guestId'),'DESTINATION');
  assert.equal(restarted.disk.getItem('analytics'),'declined');
  assert.deepEqual(JSON.parse(restarted.disk.getItem(packsKey)!),selected);
  assert.deepEqual(openSave(restarted.disk,packs),openSave(source.disk,packs));
  assert.deepEqual(JSON.parse(encode(restarted.disk)),portable());
});

for (const condition of ['absent','disabled','incompatible']) {
  test('[GST-02] simulated website → download → embed keeps Physics data when the pack is '+condition,async () => {
    const encode = await guestAPI('exportProgress');
    const preview = await guestAPI('previewImport');
    const apply = await guestAPI('importProgress');
    const all = await installed();
    const [classic,lab] = all;
    const available = condition==='absent' ? [classic] : [classic,condition==='disabled'
      ? {...lab,enabled:false} : {...lab,score:{...lab.score,maximum:999}}];
    // Each edition gets independent Storage. The explicit file is the only bridge.
    const website = saved(), download = storage({}), embedded = storage({});
    const file = encode(website.disk);
    assert.ok(preview(download.disk,file,available).unavailable.includes(physicsId));
    apply(download.disk,file,available,true);
    const partial = openSave(download.disk,available);
    assert.ok(partial.packs[classicId]);
    assert.equal(partial.packs[physicsId],undefined);
    assert.deepEqual(partial.learnedWords,fixture().learnedWords);
    assert.equal(embedded.disk.length,0);
    apply(embedded.disk,encode(download.disk),all,true);
    assert.deepEqual(openSave(embedded.disk,all),openSave(website.disk,all));
  });
}

test('[GST-03] preview and cancellation are read-only, confirmed replacement can be undone after restart',async () => {
  const preview = await guestAPI('previewImport');
  const apply = await guestAPI('importProgress');
  const undo = await guestAPI('restoreProgress');
  const incoming = portable();
  incoming.save.packs[classicId].id = 'lin';
  incoming.save.preferences.pinyin = true;
  incoming.selection.selected = classicId;
  const file = JSON.stringify(incoming);
  const packs = await installed();
  const local = saved();
  const before = local.snapshot();
  assert.ok(preview(local.disk,file,packs).conflicts.includes(classicId));
  assert.deepEqual(local.snapshot(),before);
  assert.throws(()=>apply(local.disk,file,packs,false));
  assert.deepEqual(local.snapshot(),before);
  apply(local.disk,file,packs,true);
  const reboot = storage(local.snapshot());
  assert.equal(openSave(reboot.disk,packs).packs[classicId].id,'lin');
  assert.equal(openSave(reboot.disk,packs).preferences.pinyin,true);
  assert.deepEqual(JSON.parse(reboot.disk.getItem(packsKey)!),incoming.selection);
  undo(reboot.disk);
  assert.deepEqual(JSON.parse(reboot.disk.getItem(gameKey)!),fixture());
  assert.deepEqual(JSON.parse(reboot.disk.getItem(packsKey)!),selected);
});

test('[GST-03] reject corrupt, unsupported and structurally invalid files before writing anything',async () => {
  const preview = await guestAPI('previewImport');
  const apply = await guestAPI('importProgress');
  const packs = await installed();
  const original = portable();
  const bad = [
    '{','null','[]','{}',JSON.stringify({...original,version:999}),
    JSON.stringify({...original,selection:{selected:17,disabled:null}}),
    JSON.stringify({...original,save:{...original.save,learnedWords:{}}})
  ];
  const wrongStory = portable();
  Object.assign(wrongStory.save.packs[classicId].stories.lin.turns[0].reply,{newly_learned_words:null});
  const wrongWord = portable();
  wrongWord.save.learnedWords[0].mandarin_usage_count = -1;
  const missing = portable();
  missing.save.packs[physicsId].id = 'nonexistent';
  const invalidFact = portable();
  Object.assign(invalidFact.save.packs[physicsId].variables,{'lab-access':'yes'});
  for (const file of [...bad,...[wrongStory,wrongWord,missing,invalidFact].map(v=>JSON.stringify(v))]) {
    const local = saved();
    const before = local.snapshot();
    const writes: string[] = [];
    local.disk.setItem = key => {writes.push(key);};
    assert.throws(()=>preview(local.disk,file,packs));
    assert.throws(()=>apply(local.disk,file,packs,true));
    assert.deepEqual(writes,[]);
    assert.deepEqual(local.snapshot(),before);
  }
});

test('[GST-03] file metadata cannot transfer credentials, subscriptions, consent or trial allowances',async () => {
  const apply = await guestAPI('importProgress');
  const packs = await installed();
  for (const location of ['envelope','save','preferences','pack'] as const) {
    const input = portable();
    const destinations = {envelope:input,save:input.save,preferences:input.save.preferences,pack:input.save.packs[classicId]};
    Object.assign(destinations[location],{
      entitlement:'UNAUTHORIZED_PLUS',access_token:'SECRET_TOKEN',apiKey:'PRIVATE_KEY',
      guestId:'IMPORTED_GUEST',remaining:999999,analyticsConsent:true
    });
    const local = storage({guestId:'local',analyticsConsent:'false'});
    const before = local.snapshot();
    // Reject the whole file or sanitize it before any state is persisted.
    try { apply(local.disk,JSON.stringify(input),packs,true); }
    catch { assert.deepEqual(local.snapshot(),before); continue; }
    assert.deepEqual(JSON.parse(local.disk.getItem(gameKey)!),fixture());
    assert.equal(local.disk.getItem('guestId'),'local');
    assert.equal(local.disk.getItem('analyticsConsent'),'false');
    assert.doesNotMatch(JSON.stringify(local.snapshot()),/UNAUTHORIZED_PLUS|SECRET_TOKEN|PRIVATE_KEY|IMPORTED_GUEST|999999/);
  }
});

test('[GST-03] failed import writes preserve both the original save and selected pack',async () => {
  const apply = await guestAPI('importProgress');
  const packs = await installed();
  const incoming = portable();
  incoming.selection.selected = classicId;
  incoming.save.preferences.pinyin = true;
  for (const failKey of [gameKey,packsKey]) {
    const local = saved();
    const before = local.snapshot();
    const write = local.disk.setItem;
    local.disk.setItem = (key,value) => {
      if (key===failKey) throw new DOMException('No space','QuotaExceededError');
      write(key,value);
    };
    assert.throws(()=>apply(local.disk,JSON.stringify(incoming),packs,true));
    for (const key of [gameKey,packsKey]) assert.equal(local.disk.getItem(key),before[key]);
  }
});
