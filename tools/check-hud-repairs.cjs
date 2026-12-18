// Run with Node 24 and jsdom. The ZIP reader and the installer both run offline.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {crc32} = require('node:zlib');
const {JSDOM, VirtualConsole} = require('jsdom');
const {analyzeProfile, libraryConflicts} = require('../assets/install.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const entry = (fileID, required = true) => ({fileID, required,
  projectID:data.ownerByFile[fileID] ?? data.libraries[fileID]?.project ?? data.serverFiles.items[fileID].project});
function manifest(version, ids) {
  return JSON.stringify({manifestVersion:1, manifestType:'minecraftModpack', overrides:'overrides',
    minecraft:{version, modLoaders:[{primary:true, id:'fabric-0.19.5'}]},
    files:ids.map(f => typeof f === 'number' ? entry(f) : f)});
}
function inspect(game, files, bundled = [], options = {}) {
  return analyzeProfile(manifest(game, files), data, {
    zip:true, inspected:true, skipped:0, included:bundled.map(id => ({id})), ...options
  });
}
const optional = id => entry(id, false);
const counts = {hudRepairs:0, excluded:0, providers:0, ui:0};

// Both HUDs cover two patches, but each patch requires a different Fabric API.
const hudCases = [
  ['1.21.8', 9979632, 6749190, 7228829],
  ['1.21.7', 9979632, 7228829, 6749190],
  ['1.21.10', 9981268, 7343466, 7343486],
  ['1.21.9', 9981268, 7343486, 7343466]
];
function checkHud() {
  for (const [game, hud, wrong, fixed] of hudCases) {
    assert.equal(data.hudLibraries[hud][game], fixed);
    assert(!data.libraryGames[wrong].includes(game));
    assert(data.libraryGames[fixed].includes(game));
    for (const result of [
      inspect(game,[hud, wrong]), inspect(game,[wrong, hud]),
      inspect(game,[hud],[wrong]), inspect(game,[wrong],[hud]), inspect(game,[],[wrong, hud])
    ]) {
      assert.equal(result.plan, null);
      assert.equal(result.conflicts.length, 1);
      const [issue] = result.conflicts;
      assert.equal(issue.id, wrong);
      assert.equal(issue.pick, fixed, 'HUD #' + hud + ' on ' + game + ' needs #' + fixed);
      assert(!issue.present);
      counts.hudRepairs++;
    }
    const unresolved = {fileID:1, projectID:306612, required:true};
    for (const review of [
      analyzeProfile(manifest(game,[hud, wrong]),data),
      inspect(game,[hud, wrong],[],{inspected:false}),
      inspect(game,[hud, wrong],[],{skipped:1}),
      inspect(game,[hud, wrong],[null]),
      inspect(game,[optional(hud), wrong]),
      inspect(game,[hud, wrong, unresolved]),
      inspect(game,[hud, wrong, wrong]),
      inspect(game,[hud, wrong, hud]),
      inspect(game,[hud, wrong],[hud]),
      inspect(game,[hud, wrong, 9861382])
    ]) {
      assert.equal(review.conflicts.length, 1);
      assert(!review.conflicts[0].pick);
      counts.excluded++;
    }
    const complete = inspect(game,[hud, fixed]);
    assert.deepEqual(complete.conflicts, []);
    assert.deepEqual(complete.dependencyIssues, []);
    assert.deepEqual(complete.apiIssues, []);
    assert.deepEqual(inspect(game,[hud]).dependencyIssues.map(w => w.pick), [fixed]);
    const inactive = inspect(game,[hud, optional(wrong)]);
    assert.deepEqual(inactive.conflicts, []);
    assert.deepEqual(inactive.dependencyIssues.map(w => w.pick), [fixed]);
  }
}

// These libraries provide fabric, but none provides fabric-api, even
// though they share the CurseForge project number with today's libraries.
const earlyFiles = [2702281, 2712283, 2722319, 2742310];
const providerCases = [
  ['1.21.1', 10268495, 8786256],
  ['1.21.1', 9854564, 8786256],
  ['1.20.1', 9969126, 8784061],
  ['26.3', 9967528, 8882089]
];
function checkProvider(legacy) {
  assert.equal(data.libraryGames[legacy], undefined);
  for (const [game, mod, fixed] of providerCases) {
    assert.deepEqual(libraryConflicts(data,[legacy],game,null), []);
    const single = inspect(game,[legacy]);
    assert.deepEqual(single.apiIssues, []);
    assert.deepEqual(single.conflicts, []);
    for (const result of [
      inspect(game,[mod, legacy]), inspect(game,[legacy],[mod]),
      inspect(game,[mod],[legacy]), analyzeProfile(manifest(game,[legacy, mod]),data)
    ]) {
      const problem = result.apiIssues.find(w => w.id === legacy && w.mods?.includes(mod));
      assert(problem, 'Missing module check for #' + mod + ' with #' + legacy);
      assert.equal(problem.pick, fixed);
      assert.equal(data.libraries[problem.pick].project, 306612);
      assert(!problem.present);
      counts.providers++;
    }
    assert.deepEqual(inspect(game,[mod, fixed]).apiIssues, []);
    assert.deepEqual(inspect(game,[mod, fixed, optional(legacy)]).apiIssues, []);
    assert.deepEqual(inspect(game,[optional(mod), legacy]).apiIssues, []);
  }
  const [companion] = Object.entries(data.builds).find(([, b]) => b.required.includes(legacy));
  const [pair] = Object.entries(data.rows).find(([, row]) => Object.values(row).includes(+companion));
  const [game, loader] = pair.split('|');
  assert.equal(loader, 'Fabric');
  assert.deepEqual(inspect(game,[+companion, legacy]).apiIssues, []);
}

// Single-entry, stored ZIP. The same bytes go through the public profile reader.
function zip(text) {
  const name = Buffer.from('manifest.json'), body = Buffer.from(text);
  const u16 = n => Buffer.from([n, n >>> 8]);
  const u32 = n => Buffer.concat([u16(n),u16(n >>> 16)]);
  const fields = [u16(20),u32(0),u32(0),u32(crc32(body)),u32(body.length),u32(body.length),u16(name.length),u16(0)];
  const local = Buffer.concat([u32(0x04034b50),...fields,name,body]);
  const dir = Buffer.concat([u32(0x02014b50),u16(20),...fields,Buffer.alloc(14),name]);
  return new File([local,dir,u32(0x06054b50),u32(0),u16(1),u16(1),u32(dir.length),u32(local.length),u16(0)],'client.zip');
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
    async function load(game, ids) {
      Object.defineProperty(input,'files',{value:[zip(manifest(game,ids))],configurable:true});
      input.dispatchEvent(new w.Event('change'));
      for (let i=0; i<100 && !box.querySelector('[data-profile-id]'); i++) {
        await new Promise(resolve => setImmediate(resolve));
      }
      assert(box.querySelector('[data-profile-id]'), get('profile-status').textContent);
      assert.deepEqual([w.location.href,get('required').textContent], before);
      counts.ui++;
    }
    for (const [game,hud,wrong,fixed] of hudCases) {
      await load(game,[hud,wrong]);
      const warning = box.querySelector('[data-library-conflict="' + wrong + '"]');
      assert(warning);
      assert.match(warning.textContent, /Cinder Heart HUD/);
      assert(!/current checklist/i.test(warning.textContent));
      assert.equal(warning.querySelector('a')?.href, data.libraries[fixed].details);
      assert(!box.querySelector('[data-profile-plan]'));
      await load(game,[hud,fixed]);
      assert(!box.querySelector('[data-library-conflict], [data-export-dependency], [data-profile-plan]'));
      await load(game,[optional(hud),wrong]);
      assert(!box.querySelector('a[href="' + data.libraries[fixed].details + '"]'));
    }
    for (const [game,mod,fixed] of providerCases) {
      for (const legacy of earlyFiles) {
        await load(game,[mod,legacy]);
        const alert = box.querySelector('[data-api-conflict="' + legacy + '"]');
        assert(alert?.textContent.includes('#' + mod));
        assert.equal(alert.querySelector('a')?.href, data.libraries[fixed].details);
      }
      await load(game,[mod,fixed]);
      assert(!box.querySelector('[data-api-conflict], [data-library-conflict]'));
    }
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
  } finally { w.close(); }
}

async function main() {
  checkHud();
  for (const legacy of earlyFiles) checkProvider(legacy);
  await ui();
  console.log('HUD and API repair checks passed', counts);
}
main().catch(error => { console.error(error); process.exitCode = 1; });
