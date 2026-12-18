// Run with Node 24 and jsdom. Only the local site catalog and in-memory exports are used.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {crc32} = require('node:zlib');
const {JSDOM, VirtualConsole} = require('jsdom');
const staged = fs.existsSync(path.join(__dirname, 'install.js'));
const root = path.resolve(__dirname, staged ? '../../mcmods-home' : '..');
const script = path.join(staged ? __dirname : path.join(root, 'assets'), 'install.js');
const {analyzeProfile, resolve} = require(script);
const html = fs.readFileSync(path.join(root, 'install/index.html'), 'utf8');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const entry = (fileID, required = true) => ({
  fileID, required, projectID:data.ownerByFile[fileID] ?? data.libraries[fileID]?.project ?? data.serverFiles.items[fileID].project
});
const optional = id => entry(id, false);
function manifest(files, pair = '1.21.1|Fabric', version = '0.19.5') {
  const [game, loader] = pair.split('|');
  const id = loader.toLowerCase().replaceAll(' ', '-') + '-' + version;
  return JSON.stringify({
    manifestType:'minecraftModpack', manifestVersion:1, overrides:'overrides',
    minecraft:{version:game, modLoaders:[{id,primary:true}]},
    files:files.map(item => typeof item === 'number' ? entry(item) : item)
  });
}
function inspect(files, {pair, version, bundled = [], ...scan} = {}) {
  return analyzeProfile(manifest(files, pair, version), data,
    {zip:true, inspected:true, skipped:0, included:bundled.map(id => ({id})), ...scan});
}
const gaps = (files, options) => inspect(files, options).dependencyIssues.filter(w => w.pick).map(w => w.pick);
const carry = 9982079, api = 8786256, older = 6941910, core = 9854564;
const incomplete = [carry, optional(older)];
const checked = inspect(incomplete);
assert.equal(checked.issues.length, 1);
assert(checked.issues[0].includes('#' + carry) && checked.issues[0].includes('#' + api));
assert.match(checked.issues[0], /#6941910 is optional and does not meet/);
assert.deepEqual(checked.plan, inspect([carry, api]).plan);
assert.deepEqual(checked.found.filter(row => row.required).map(row => row.id), [carry]);
assert.deepEqual(checked.apiIssues, []); // An optional API isn't active.
assert.deepEqual(gaps([carry]), [api]);
assert.deepEqual(gaps([carry, optional(api)]), []); // Existing optional warning covers this.
assert.equal(inspect([carry, optional(api)]).issues.length, 1);
assert.deepEqual(gaps([carry], {bundled:[api]}), []);
assert.deepEqual(gaps([carry, optional(api)], {bundled:[api]}), []);
assert.deepEqual(gaps([], {bundled:[carry]}), [api]);
assert.deepEqual(inspect([carry, api]).issues, []);
assert.deepEqual(gaps([carry, older]), []);
assert.equal(inspect([carry, older]).apiIssues.length, 1);
assert.equal(inspect([carry], {bundled:[older]}).apiIssues.length, 1);
assert.deepEqual(gaps([9964750, api]), []); // Different required file, same API project.
assert.deepEqual(gaps([9964750, carry]), [api]);
assert.deepEqual(gaps([9964750, carry, optional(older)]), [api]);
const hud = 9861382; // The HUD raises Cinder's Fabric API floor.
const shared = inspect([9964750, hud, optional(api)]);
assert.deepEqual(shared.plan.libraries, [api]);
assert.equal(shared.dependencyIssues.length, 1);
assert.match(shared.dependencyIssues[0].text, /#8786256 as optional/);
assert.deepEqual(gaps([9964750, hud, optional(older)]), [api]);
assert.deepEqual(gaps([9964750, hud, api]), []);
assert.deepEqual(gaps([9972681, 9126889, 9978055]), [core, api]); // Language pack shares Core's project.
assert.deepEqual(gaps([9972681, 9061425, api]), []); // Compatible earlier Core.
assert.deepEqual(gaps([9971993], {pair:'1.21.1|Forge',version:'52.1.20'}), [10018941]);
assert.deepEqual(gaps([9126904]), [core,api]); // Archived Hearthworks requires this Core and its API.
assert.deepEqual(gaps([9126904,9061425]), [api]);
assert.deepEqual(gaps([9126904,9061425,api]), []);
assert.deepEqual(gaps([optional(carry)]), []);
assert.deepEqual(gaps([carry, {...entry(api),fileID:1}]), []);
assert.deepEqual(gaps([carry], {pair:'1.20.1|Fabric'}), []);
assert.deepEqual(analyzeProfile(manifest([carry]), data).dependencyIssues, []);
for (const options of [{zip:false}, {inspected:false}, {skipped:1}, {bundled:[null]}]) {
  assert.deepEqual(gaps(incomplete, options), []);
}
for (const [pair, version, mod, lib] of [
  ['1.20.1|Forge','47.4.28',9973248,5955603],
  ['1.21.1|NeoForge','21.1.267',9974261,api]
]) {
  assert.deepEqual(inspect([mod, optional(lib)], {pair,version}).issues, []);
  for (const result of [inspect([mod, lib], {pair,version}), inspect([mod], {pair,version,bundled:[lib]})]) {
    assert.equal(result.issues.length, 1);
    assert(result.issues[0].includes('#' + lib) && result.issues[0].includes(pair.split('|')[1]));
    assert.deepEqual(result.plan.libraries, []);
  }
}
let checklists = 0, dependencies = 0;
for (const [pair, row] of Object.entries(data.rows)) {
  for (const [key, id] of Object.entries(row)) {
    const plan = resolve(data, pair, [key]);
    const files = [...plan.mods.map(m => m.id), ...plan.libraries];
    const label = pair + ' #' + id;
    assert.deepEqual(inspect(files, {pair}).dependencyIssues, [], label);
    const build = data.builds[id];
    const required = [...(build.core ? [row['grand-workshop-core']] : []), ...build.required];
    assert.deepEqual(gaps([id], {pair}), required, label);
    assert.deepEqual(gaps([id], {pair,bundled:required}), [], label);
    checklists++;
    dependencies += required.length;
  }
}

// A stored ZIP with a real CRC exercises the manifest reader and import UI together.
function zip(text) {
  const body = Buffer.from(text), name = Buffer.from('manifest.json');
  const u16 = n => Buffer.from([n, n >>> 8]);
  const u32 = n => Buffer.concat([u16(n), u16(n >>> 16)]);
  const fields = [u16(20), u32(0), u32(0), u32(crc32(body)), u32(body.length),
    u32(body.length), u16(name.length), u16(0)];
  const local = Buffer.concat([u32(0x04034b50), ...fields, name, body]);
  const directory = Buffer.concat([u32(0x02014b50), u16(20), ...fields, Buffer.alloc(14), name]);
  return new File([local, directory, u32(0x06054b50), u32(0), u16(1), u16(1),
    u32(directory.length), u32(local.length), u16(0)], 'example.zip');
}
async function exercise() {
  const errors = [], requests = [], log = new VirtualConsole();
  log.on('jsdomError', e => errors.push(e));
  const {window:w} = new JSDOM(html, {
    url:'https://mcmods.esmp.app/install/#profile', runScripts:'outside-only', virtualConsole:log
  });
  try {
    Object.assign(w, {File, Blob, TextDecoder, DecompressionStream, fetch:(...args) => requests.push(args)});
    w.eval(fs.readFileSync(path.join(root, 'assets/profile-archive.js'), 'utf8'));
    w.eval(fs.readFileSync(script, 'utf8'));
    const get = id => w.document.getElementById(id);
    const box = get('profile-review'), input = get('profile-file');
    const before = [w.location.href, get('required').textContent];
    async function load(file) {
      Object.defineProperty(input, 'files', {value:[file], configurable:true});
      input.dispatchEvent(new w.Event('change'));
      for (let i=0; i<100 && !box.querySelector('[data-profile-plan]'); i++) {
        await new Promise(resolve => setImmediate(resolve));
      }
      assert(box.querySelector('[data-profile-plan]'));
      assert.deepEqual([w.location.href, get('required').textContent], before);
      return [...box.querySelectorAll('[data-export-dependency]')];
    }
    const warnings = await load(zip(manifest(incomplete)));
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0].querySelector('a').href, data.libraries[api].details);
    assert(!box.textContent.includes('The loader version matches.'));
    const combined = await load(zip(manifest([9972681,9126889])));
    assert.equal(combined.length, 2);
    const coreNote = combined.find(el => Number(el.dataset.exportDependency) === core);
    assert.equal(coreNote.querySelector('a').getAttribute('href'), '/projects/grand-workshop/#file-' + core);
    assert(coreNote.textContent.includes('#9972681') && coreNote.textContent.includes('#9126889'));
    assert.equal((await load(new File([manifest(incomplete)], 'manifest.json'))).length, 0);
    assert.equal((await load(zip(manifest([carry,api])))).length, 0);
    assert(box.textContent.includes('The loader version matches.'));
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
  } finally { w.close(); }
}
exercise().then(() => console.log('Export dependency checks passed', {checklists, dependencies})).catch(e => {
  console.error(e);
  process.exitCode = 1;
});
