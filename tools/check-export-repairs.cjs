// Run with Node 24 and jsdom. All profiles, ZIPs and UI interactions stay local.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {crc32} = require('node:zlib');
const {JSDOM, VirtualConsole} = require('jsdom');
const {analyzeProfile, catalog, apiConflicts, libraryWarnings} = require('../assets/install.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const {index} = catalog(data);
const entry = (fileID, required = true) => ({fileID, required,
  projectID:data.ownerByFile[fileID] ?? data.libraries[fileID]?.project ?? data.serverFiles.items[fileID].project});
const optional = id => entry(id, false);
function manifest(ids, pair) {
  const [version, loader] = pair.split('|');
  const release = loader === 'Quilt' ? '0.30.2' : loader === 'Forge' ? '47.4.28' : '0.19.5';
  const id = loader.toLowerCase().replaceAll(' ', '-') + '-' + release;
  return JSON.stringify({manifestVersion:1, manifestType:'minecraftModpack', overrides:'overrides',
    minecraft:{version, modLoaders:[{primary:true,id}]},
    files:ids.map(f => typeof f === 'number' ? entry(f) : f)});
}
function inspect(ids, pair, bundled = [], options = {}) {
  return analyzeProfile(manifest(ids,pair), data, {
    zip:true, inspected:true, skipped:0, included:bundled.map(id => ({id})), ...options
  });
}
const suggestions = result => result.dependencyIssues.flatMap(i => i.pick ? [i.pick] : []);
const counts = {historicalPins:0, originalPairs:0, repairs:0, pairs:0, hudPairs:0, ui:0};

// Build the expected sets from the public file list, independently of the
// planner. Replacing a file or moving it to a new loader can preserve counts.
const projects = JSON.parse(read('catalog.json')).projects;
const previous = JSON.parse(read('tools/previous-files.json'));
const releases = projects.filter(p => p.kind === 'Mod').flatMap(p => p.files)
  .filter(f => f.role === 'Primary');
const clients = projects.flatMap(p => p.files).filter(f => f.role === 'Optional client HUD');
const targets = file => file.gameVersions.flatMap(g => file.loaders.map(l => g+'|'+l));
const released = new Map(), overlays = new Map();
for (const [files, table] of [[releases,released],[clients,overlays]]) {
  for (const file of files) for (const target of targets(file)) {
    if (!table.has(target)) table.set(target, new Set());
    table.get(target).add(file.id);
  }
}
assert.deepEqual(new Set(Object.keys(data.rows)),new Set(released.keys()));
assert.deepEqual(new Set(Object.keys(data.history)),new Set(Object.keys(previous)));
assert.deepEqual(new Set(releases.map(f => f.id)),new Set([...index.keys()].filter(id => index.get(id).pairs)));
const expectedPins = releases.filter(f => previous[f.id] && f.dependencies.some(d =>
  d.relation === 'Required dependency' && d.fileId));
assert.ok(expectedPins.some(f => f.id === 9564570));

// Use original release metadata independently of the embedded upgrade table.
for (const project of projects) {
  for (const {id, dependencies} of project.files) {
    if (!data.history[id]) continue;
    const pins = dependencies.filter(d => d.relation === 'Required dependency' && d.fileId).map(d => d.fileId);
    if (!pins.length) continue;
    const [pair] = index.get(id).pairs;
    assert.deepEqual(suggestions(inspect([id],pair)),pins,'historical pin for #' + id);
    assert.deepEqual(suggestions(inspect([],pair,[id])),pins);
    assert.deepEqual(inspect([id],pair,pins).dependencyIssues,[]);
    assert.deepEqual(inspect([id, ...pins.map(optional)],pair).dependencyIssues.map(w => w.id),pins);
    assert.deepEqual(suggestions(inspect([optional(id)],pair)),[]);
    counts.historicalPins++;
  }
}
assert.equal(counts.historicalPins,expectedPins.length);
assert.deepEqual(suggestions(inspect([9126904],'1.21.1|Fabric')),[9854564,8786256]);
assert.deepEqual(suggestions(inspect([9126904],'1.21.1|Fabric',[],{inspected:false})),[]);
assert.deepEqual(suggestions(inspect([9564570],'1.21.8|Fabric',[],{skipped:1})),[]);
assert.deepEqual(suggestions(inspect([9564570],'1.21.8|Fabric',[null])),[]);
assert.deepEqual(suggestions(inspect([9564570],'1.21.8|Fabric',[],{zip:false})),[]);
assert.deepEqual(suggestions(inspect([9564570],'1.21.8|Fabric',[],{inspected:false})),[]);
assert.deepEqual(suggestions(inspect([9564570],'1.21.7|Fabric')),[]);

const fabric = '26.3|Fabric', forge = '1.20.1|Forge';
function repair(pair, a, b, keep, upgrade) {
  for (const result of [inspect([a,b],pair), inspect([b,a],pair),
                        inspect([b],pair,[a]), inspect([a],pair,[b])]) {
    assert.deepEqual(suggestions(result),[keep]);
    const [issue] = result.dependencyIssues;
    assert(issue.text.includes('#' + a) && issue.text.includes('#' + b));
    const next = [...result.plan.libraries,...result.plan.mods.map(m => m.id)];
    assert(next.includes(upgrade) && !next.includes(keep));
  }
  assert.deepEqual(inspect([a,b,keep],pair).issues,[]);
  assert.deepEqual(inspect([a,b],pair,[keep]).issues,[]);
  const wrong = inspect([a,b,upgrade],pair);
  if (pair === fabric) {
    assert.deepEqual(wrong.apiIssues.map(w => w.pick),[keep]);
    assert.deepEqual(inspect([b,a,8527200],pair).apiIssues.map(w => w.pick),[keep]);
  } else assert.equal(wrong.mismatches.length,1);
  const optionalGood = inspect([a,b,optional(keep)],pair);
  assert.deepEqual(optionalGood.dependencyIssues.map(w => w.id),[keep]);
  assert.match(optionalGood.dependencyIssues[0].text,/as optional/);
  assert.deepEqual(suggestions(optionalGood),[]);
  assert.deepEqual(suggestions(inspect([a,b,optional(upgrade)],pair)),[keep]);
  assert.deepEqual(suggestions(inspect([optional(a),b],pair)),suggestions(inspect([b],pair)));
  const duplicate = inspect([a,b,a],pair);
  assert.equal(duplicate.plan,null);
  assert.deepEqual(duplicate.dependencyIssues.map(w => w.id),[keep]);
  assert.deepEqual(suggestions(duplicate),[]);
  counts.originalPairs++;
}
for (const old of [9127722,9127724]) {
  for (const id of [9862301,9751439]) repair(fabric,old,id,9078180,8882089);
}
for (const id of [9127731,9127740,9967047,9862212,9862213]) repair(fabric,9127724,id,9078180,8882089);
for (const old of [9966971,9975842,9979256]) {
  for (const id of [10018428,9983805,10001303,10009972]) {
    if (index.get(old).key !== index.get(id).key) repair(forge,old,id,9858853,9983898);
  }
}
assert.equal(counts.originalPairs,18);

// Wrong loader and game entries still have a visible mismatch. Never
// recommend switching the correct API to the one for the misplaced file.
for (const [pair, misplaced, library] of [
  ['1.20.1|Fabric',9854907,8784061], ['1.20.1|Quilt',9966262,5955603],
  ['1.21.1|Fabric',10269615,8786256], ['1.21.1|Fabric',9127724,8882089]
]) {
  assert(apiConflicts(data,[misplaced,library]).some(issue => issue.pick)); // Raw files, no profile.
  for (const result of [inspect([misplaced,library],pair), inspect([library],pair,[misplaced])]) {
    assert(result.issues.some(text => text.includes('different Minecraft version or loader')));
    assert.equal(result.plan,null);
    assert.deepEqual(result.apiIssues,[]);
    assert.deepEqual(suggestions(result),[]);
    assert.deepEqual(libraryWarnings([misplaced],pair),[]);
  }
}
const pair = '1.20.1|Fabric';
assert.deepEqual(inspect([9854907,9860923,8784061],pair).apiIssues,[]);
assert.deepEqual(inspect([9854907,9860923,5955603],pair).apiIssues.map(w => w.pick),[8784061]);
assert.deepEqual(inspect([9966262,9860923,8784061],pair).issues,[]);
assert.deepEqual(inspect([9861382,6941910],'1.21.1|Quilt').apiIssues,[]);
assert.deepEqual(inspect([9861382,6941910],'1.21|Fabric').apiIssues,[]);
assert.deepEqual(inspect([9861382,6941910],'1.21.1|Fabric').apiIssues.map(w => w.pick),[8786256]);

// Replay every pair of recognized same-target releases with the recommended
// additions. Loader minimums are independently tested in check-export-loaders.
function replay(ids, pair) {
  const before = inspect(ids,pair);
  const additions = suggestions(before);
  if (!before.plan || before.mismatches.length || !additions.length) return;
  const after = inspect([...ids,...additions],pair);
  const context = pair + ' ' + ids + ' + ' + additions;
  assert.deepEqual(after.mismatches,[],context);
  assert.deepEqual(after.apiIssues.filter(w => !w.loader),[],context);
  assert.deepEqual(after.conflicts,[],context);
  assert.deepEqual(after.dependencyIssues,[],context);
  counts.repairs++;
}
for (const pair of Object.keys(data.rows)) {
  const ids = [...index.keys()].filter(id => index.get(id).pairs?.includes(pair));
  const huds = Object.values(data.serverFiles.items).filter(f => f.type === 'hud' &&
    f.games.some(game => game + '|' + f.loader === pair));
  assert.deepEqual(new Set(ids),released.get(pair),'released mods for '+pair);
  assert.deepEqual(new Set(huds.map(f => f.id)),overlays.get(pair) || new Set(),'client HUDs for '+pair);
  for (let i=0; i<ids.length; i++) {
    for (let j=i+1; j<ids.length; j++) {
      replay([ids[i],ids[j]],pair);
      counts.pairs++;
    }
    for (const hud of huds) {
      replay([ids[i],hud.id],pair);
      counts.hudPairs++;
    }
  }
}
let expectedPairs=0, expectedHuds=0;
for (const [target,files] of released) {
  expectedPairs += files.size*(files.size-1)/2;
  expectedHuds += files.size*(overlays.get(target)?.size || 0);
}
assert.ok(expectedPairs && expectedHuds && counts.repairs);
assert.equal(counts.pairs,expectedPairs);
assert.equal(counts.hudPairs,expectedHuds);

// Import a real stored ZIP in memory and distinguish the repair link from
// the separate list of files the player would get by upgrading.
function zip(text) {
  const name = Buffer.from('manifest.json'), body = Buffer.from(text);
  const u16 = n => Buffer.from([n,n >>> 8]);
  const u32 = n => Buffer.concat([u16(n),u16(n >>> 16)]);
  const fields = [u16(20),u32(0),u32(0),u32(crc32(body)),u32(body.length),u32(body.length),u16(name.length),u16(0)];
  const local = Buffer.concat([u32(0x04034b50),...fields,name,body]);
  const dir = Buffer.concat([u32(0x02014b50),u16(20),...fields,Buffer.alloc(14),name]);
  return new File([local,dir,u32(0x06054b50),u32(0),u16(1),u16(1),u32(dir.length),u32(local.length),u16(0)],'test.zip');
}
async function ui() {
  const errors = [], requests = [], log = new VirtualConsole();
  log.on('jsdomError', e => errors.push(e));
  const {window:w} = new JSDOM(html, {
    url:'https://mcmods.esmp.app/install/#profile', runScripts:'outside-only', virtualConsole:log
  });
  try {
    Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:(...args)=>requests.push(args)});
    w.eval(read('assets/profile-archive.js'));
    w.eval(read('assets/install.js'));
    const get = id => w.document.getElementById(id);
    const box = get('profile-review'), input = get('profile-file');
    const before = [w.location.href,get('required').textContent];
    async function load(ids,pair) {
      Object.defineProperty(input,'files',{value:[zip(manifest(ids,pair))],configurable:true});
      input.dispatchEvent(new w.Event('change'));
      for (let i=0; i<100 && !box.querySelector('[data-profile-id]'); i++) {
        await new Promise(resolve => setImmediate(resolve));
      }
      assert(box.querySelector('[data-profile-id]'));
      assert.deepEqual([w.location.href,get('required').textContent],before);
      counts.ui++;
    }
    for (const [ids,pair,keep,upgrade] of [
      [[9862301,9127722],fabric,9078180,8882089],
      [[10018428,9966971],forge,9858853,9983898],
      [[9564570],'1.21.8|Fabric',7228829,10231014]
    ]) {
      await load(ids,pair);
      const note = box.querySelector('[data-export-dependency="' + keep + '"]');
      const target = index.get(keep);
      assert.equal(note.querySelector('a').getAttribute('href'),target.details || target.path + '#file-' + keep);
      assert.equal(box.querySelectorAll('[data-export-dependency]').length,1);
      assert(!box.querySelector('[data-api-warning]'));
      assert(box.querySelector('[data-profile-pick="' + upgrade + '"]'));
      assert(box.querySelector('[data-profile-plan]'));
    }
    await load([9854907,9860923,8784061],pair);
    assert(box.textContent.includes('different Minecraft version or loader'));
    assert(!box.querySelector('[data-profile-plan], [data-api-conflict], a[href$="/files/5955603"]'));
    await load([9127722,8882089],'1.21.1|Fabric');
    assert(!box.querySelector('[data-api-conflict], [data-api-warning], a[href$="/files/9078180"]'));
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
  } finally { w.close(); }
}
ui().then(() => console.log('Export repair checks passed',counts)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
