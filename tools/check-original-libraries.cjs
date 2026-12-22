// Compare the API for an existing profile with the API for a fresh current checklist.
// Node 24 and jsdom. All input, ZIPs, profile checks and simulated loose JARs stay local.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {crc32} = require('node:zlib');
const {createHash, webcrypto} = require('node:crypto');
const {JSDOM, VirtualConsole} = require('jsdom');
const {analyzeProfile, catalog} = require('../assets/install.js');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const {pins} = catalog(data);
const oldComplete = 9127722, oldCore = 9127724, addon = 8907384;
const original = 9078180, current = 8882089, wrong = 8786256, snapshot = 8527200;
const counts = {wrongGame:0, mixed:0, optionalCores:0, controls:0, zips:0, loose:0, checklistLinks:0};
const file = (fileID, required = true) => ({
  fileID, required, projectID:data.ownerByFile[fileID] ?? data.libraries[fileID].project
});
const optional = id => file(id, false);
function manifest(ids, version = '26.3') {
  return JSON.stringify({manifestVersion:1, manifestType:'minecraftModpack', overrides:'overrides',
    minecraft:{version, modLoaders:[{primary:true,id:'fabric-0.19.5'}]},
    files:ids.map(f => typeof f === 'number' ? file(f) : f)});
}
function inspect(ids, included = [], overrides = {}, version = '26.3') {
  return analyzeProfile(manifest(ids,version), data, {
    zip:true, inspected:true, skipped:0, included:included.map(id => ({id})), ...overrides
  });
}
function split(result, bad, conditional = false, apiOptional = false) {
  const fix = result.conflicts.find(w => w.id === bad);
  assert(fix,'Expected Minecraft version conflict for #' + bad);
  assert.equal(fix.originalPick,original,'Original profile needs #9078180 for wrong API #' + bad);
  assert.equal(fix.originalLoader,'Fabric Loader 0.19.5 or later');
  assert.equal(fix.pick,current);
  assert.equal(!!fix.originalCoreOptional,conditional);
  assert.equal(!!fix.originalOptional,apiOptional);
  if (conditional) assert.equal(fix.originalCore,oldCore);
  assert.deepEqual(result.plan.libraries,[current]);
}
function noSplit(result) {
  assert(result.conflicts.every(w => !w.originalPick));
  counts.controls++;
}
function profiles() {
  // Independent published IDs. The older two Workshop releases require a newer API
  // than the current defaults. The snapshot has a separate same-game version warning.
  assert.equal(data.libraries[original].name,'Fabric API 0.162.0+26.3');
  assert.equal(data.libraries[current].name,'Fabric API 0.160.5+26.3');
  const otherGames = Object.keys(data.libraries).map(Number).filter(n =>
    data.libraries[n].project === 306612 && data.libraryGames[n] && !data.libraryGames[n].includes('26.3'));
  assert(otherGames.includes(wrong) && otherGames.length >= 48);
  for (const id of [oldComplete,oldCore]) {
    assert.equal(data.apiRules[id].requires,'>=0.162.0+26.3');
    for (const bad of otherGames) {
      for (const r of [inspect([id,bad]),inspect([bad,id]),inspect([bad],[id]),inspect([id],[bad])]) {
        split(r,bad);
        counts.wrongGame++;
      }
    }
    const others = [9862301,9751439]; // Cinder Tyrant and Heedless Horticulture
    if (id === oldCore) others.push(9127731,9127740,9967047,9862212,9862213);
    for (const other of others) {
      const both = [id,other];
      split(inspect([...both,wrong]),wrong);
      split(inspect([wrong,other],[id]),wrong);
      split(inspect([...both,optional(original),wrong]),wrong,false,true);
      assert.deepEqual(inspect(both).dependencyIssues.map(w => w.pick),[original]);
      for (const tooOld of [current,snapshot]) {
        const version = inspect([...both,tooOld]);
        assert(version.apiIssues.some(w => w.pick === original));
        assert(!version.conflicts.length);
      }
      const kept = inspect([...both,original]);
      assert.deepEqual(kept.issues,[]);
      const upgraded = [...kept.plan.mods.map(m => m.id), ...kept.plan.libraries];
      assert(!upgraded.includes(id) && upgraded.includes(current));
      assert.deepEqual(inspect(upgraded).issues,[]);
      counts.mixed++;
    }
    // A mod that already raises the checklist API does not require a second, identical link.
    const shared = inspect([id,9856531,wrong]); // Carry & Quarry
    assert.equal(shared.conflicts[0].pick,original);
    noSplit(shared);
    for (const ids of [[id,wrong,id],[oldComplete,oldCore,wrong],[id,wrong,7228829],
                       [id,wrong,original],[optional(id),9751439,wrong]]) noSplit(inspect(ids));
    noSplit(inspect([id,7228829],[],{},'1.21.1'));
    noSplit(inspect([id,wrong],[],{},'1.21.1'));
  }
  // With the add-on but no active Core, an accepted optional historical Core can set
  // its own floor. No mention of that file should imply it is already installed.
  const addons = Object.keys(data.history).map(Number).filter(id => data.workshopPairs[id]?.includes(oldCore));
  assert(addons.includes(addon) && addons.length >= 7);
  for (const id of addons) {
    for (const extra of [[],[9751439],[9862301]]) {
      const ids = [id,optional(oldCore),...extra];
      split(inspect([...ids,wrong]),wrong,true);
      split(inspect(ids,[wrong]),wrong,true);
      split(inspect([wrong,optional(oldCore),...extra],[id]),wrong,true);
      split(inspect([...ids,optional(original),wrong]),wrong,true,true);
      const enabled = inspect([id,oldCore,original,...extra]);
      assert.deepEqual(enabled.issues,[]);
      assert(inspect([...ids,current]).dependencyIssues.some(w => w.pick === original));
      counts.optionalCores++;
    }
  }
  for (const owner of [oldComplete,oldCore]) {
    const direct = analyzeProfile(manifest([owner,wrong]),data);
    split(direct,wrong);
    assert.equal(direct.conflicts[0].originalCoreOptional,false);
  }
  // Require a complete scan to infer an optional Core. An existing accepted Core wins.
  const conditional = [addon,optional(oldCore),wrong];
  noSplit(analyzeProfile(manifest(conditional),data));
  for (const options of [{zip:false},{inspected:false},{skipped:1}]) noSplit(inspect(conditional,[],options));
  noSplit(inspect(conditional,[null]));
  noSplit(inspect([...conditional,9861917]));
  noSplit(inspect([addon,wrong]));
  noSplit(inspect([addon,optional(9748126),wrong]));
  noSplit(inspect([9967528,wrong]));
  noSplit(inspect([9861917,wrong]));
  noSplit(inspect([wrong]));
}

// A single stored manifest.json entry. Exercise the unmodified local ZIP reader.
function zip(ids) {
  const name = Buffer.from('manifest.json'), body = Buffer.from(manifest(ids));
  const u16 = n => Buffer.from([n,n >>> 8]);
  const u32 = n => Buffer.concat([u16(n),u16(n >>> 16)]);
  const fields = [u16(20),u32(0),u32(0),u32(crc32(body)),u32(body.length),u32(body.length),u16(name.length),u16(0)];
  const local = Buffer.concat([u32(0x04034b50),...fields,name,body]);
  const dir = Buffer.concat([u32(0x02014b50),u16(20),...fields,Buffer.alloc(14),name]);
  return new File([local,dir,u32(0x06054b50),u32(0),u16(1),u16(1),u32(dir.length),u32(local.length),u16(0)],'profile.zip');
}

async function interaction() {
  const errors = [], requests = [], log = new VirtualConsole();
  log.on('jsdomError', e => errors.push(e));
  const {window:w} = new JSDOM(html, {
    url:'https://mcmods.esmp.app/install/#profile',runScripts:'outside-only',virtualConsole:log
  });
  const get = id => w.document.getElementById(id);
  try {
    Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:(...args) => requests.push(args)});
    Object.defineProperty(w,'crypto',{value:webcrypto});
    // Exercise matching and rendering with in-memory stand-ins. Only the jsdom copy's
    // file digests change. The dependency table retains the published IDs and URLs.
    const demo = new Map(), testData = structuredClone(data);
    for (const id of [oldComplete,oldCore,wrong,current,original,9751439,addon]) {
      const bytes = Buffer.from('local file ' + id);
      const pin = [bytes.length,createHash('sha256').update(bytes).digest('hex')];
      assert(pins[id]);
      if (testData.history[id]) testData.history[id].pin = pin;
      else testData.pins[id] = pin;
      demo.set(id,new File([bytes], 'file-' + id + '.jar'));
    }
    get('plan-data').textContent = JSON.stringify(testData);
    w.eval(read('assets/profile-archive.js'));
    w.eval(read('assets/install.js'));
    const before = [w.location.href,get('required').textContent];
    async function select(input, files, done) {
      Object.defineProperty(input,'files',{value:files,configurable:true});
      input.dispatchEvent(new w.Event('change'));
      for (let i=0; i<200 && !done(); i++) await new Promise(resolve => setImmediate(resolve));
      assert(done(), get('profile-status').textContent);
      assert.deepEqual([w.location.href,get('required').textContent],before);
    }
    const box = get('profile-review'), review = get('review');
    async function load(ids) {
      await select(get('profile-file'), [zip(ids)], () => !!box.querySelector('[data-profile-id]'));
      counts.zips++;
    }
    async function loose(ids) {
      await select(get('owned-files'), ids.map(id => demo.get(id)), () =>
        get('owned-results').querySelectorAll('[data-match]').length === ids.length);
      counts.loose++;
    }
    function distinct(host) {
      const note = host.querySelector('[data-library-conflict="' + wrong + '"]');
      const repair = note?.querySelector('[data-original-library="' + original + '"]');
      assert.equal(repair?.href,data.libraries[original].details,host.textContent.slice(0,1000));
      assert.deepEqual(Array.from(note.querySelectorAll('a'),a => a.href),
        [data.libraries[original].details,data.libraries[current].details]);
      assert.match(note.textContent,/current checklist/i);
      assert.match(note.textContent,/Fabric Loader 0\.19\.5 or later/);
      assert(!note.textContent.includes('0.19.3'));
      assert.equal(host.querySelectorAll('[data-original-library]').length,1);
      assert.equal(host.querySelectorAll('.warning a[href="' + repair.href + '"]').length,1);
      return note;
    }
    function checklist() {
      const url = new URL(box.querySelector('[data-profile-plan]').href);
      assert.equal(url.pathname,'/install/');
      assert.equal(url.searchParams.get('game'),'26.3');
      assert.equal(url.searchParams.get('loader'),'Fabric');
      assert(!url.searchParams.has('api'));
      assert(!url.href.includes(String(original)));
      const view = new JSDOM(html,{url:url.href,runScripts:'outside-only',virtualConsole:log});
      try {
        view.window.eval(read('assets/install.js'));
        const required = view.window.document.getElementById('required');
        assert(required.querySelector('[data-file="' + current + '"]'));
        assert(!required.querySelector('[data-file="' + original + '"]'));
      } finally { view.window.close(); }
      counts.checklistLinks++;
    }
    for (const owner of [oldComplete,oldCore]) {
      await load([owner,9751439,wrong]);
      distinct(box);
      checklist();
      await loose([owner,9751439,wrong]);
      distinct(review);
      await load([owner,9751439,original]);
      assert(!box.querySelector('[data-original-library],[data-library-conflict],[data-api-conflict]'));
      await loose([owner,9751439,original]);
      assert(!review.querySelector('[data-original-library],[data-library-conflict],[data-api-conflict]'));
    }
    for (const extra of [[],[optional(original)]]) {
      await load([addon,optional(oldCore),9751439,wrong,...extra]);
      const text = distinct(box).textContent;
      assert(text.includes('#' + oldCore) && /optional|enable/i.test(text));
      if (extra.length) assert(/optional/i.test(text));
      checklist();
    }
    await load([oldComplete,snapshot]);
    const api = box.querySelector('[data-api-conflict="' + snapshot + '"]');
    assert.equal(api?.querySelector('a')?.href,data.libraries[original].details);
    await load([oldComplete,9856531,wrong]);
    const shared = box.querySelector('[data-library-conflict="' + wrong + '"]');
    assert.equal(shared.querySelectorAll('a').length,1);
    assert.equal(shared.querySelector('a').href,data.libraries[original].details);
    await load([9967528,wrong]);
    assert(!box.querySelector('[data-original-library]'));
    assert.equal(box.querySelector('[data-library-conflict] a').href,data.libraries[current].details);
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,[]);
  } finally { w.close(); }
}

profiles();
interaction().then(() => console.log('Original library checks passed',counts)).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
