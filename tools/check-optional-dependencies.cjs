// From the site root run node tools/check-optional-dependencies.cjs with jsdom installed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const {analyzeProfile} = require('../assets/install.js');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const entry = (fileID, required = true) => ({
  fileID, required, projectID:data.ownerByFile[fileID] ?? data.libraries[fileID].project
});
const optional = fileID => entry(fileID, false);
const pair = '1.21.1|Fabric';
function manifest(items, target = pair) {
  const [version, loader] = target.split('|');
  const id = loader.toLowerCase().replaceAll(' ', '-') + '-0.19.5';
  return JSON.stringify({
    manifestType:'minecraftModpack', manifestVersion:1,
    minecraft:{version,modLoaders:[{id,primary:true}]},
    files:items.map(item => typeof item === 'number' ? entry(item) : item)
  });
}
function inspect(items, bundled = [], target) {
  return analyzeProfile(manifest(items, target), data, {
    zip:true, inspected:true, skipped:0, included:bundled.map(id => ({id}))
  });
}
const notes = result => result.issues.filter(text => text.startsWith('The export marks '));
const core = 9854564, api = 8786256;
const mods = [9972681,9126889];
const example = [...mods,optional(core),optional(api)];
const baseline = inspect(mods);
const reviewed = inspect(example);
assert.deepEqual(reviewed.plan, baseline.plan);
assert.deepEqual(reviewed.choices, baseline.choices);
assert.equal(reviewed.atelier, null);
assert.deepEqual(reviewed.found.filter(row => row.required).map(row => row.id), mods);
assert.equal(notes(reviewed).length,2);
for (const dep of [core,api]) {
  const messages = notes(reviewed).filter(t => t.includes('#' + dep));
  assert.equal(messages.length,1);
  assert(messages[0].includes('#9972681') && messages[0].includes('#9126889'));
  assert(messages[0].includes('compatible release'));
  assert.equal(notes(inspect(example,[dep])).length,1);
}
assert.deepEqual(notes(inspect(example,[core,api])),[]);
assert.deepEqual(notes(inspect([...mods,core,api])),[]);
assert.deepEqual(notes(inspect([optional(mods[0]),optional(core),optional(api)])),[]);
assert.equal(notes(inspect([optional(mods[0]),optional(core),optional(api)],[mods[0]])).length,2);
assert.equal(notes(inspect([9126904,optional(core),optional(api)])).length,2);
assert.deepEqual(notes(inspect([9126904,optional(core),optional(api)],[core,api])),[]);
assert.deepEqual(notes(inspect(example,[],'1.20.1|Fabric')),[]);
assert.deepEqual(notes(inspect([mods[0],optional(core),9061425])),[]); // Accepted earlier Core.
assert.deepEqual(notes(inspect([9964750,optional(6941910),api])),[]); // Another API release.
assert.deepEqual(notes(inspect([mods[0],optional(api),{...entry(api),fileID:1}])),[]);
assert.equal(notes(inspect([...example,9978055])).length,2); // Same-project pack.
assert.deepEqual(notes(inspect([mods[0],optional(6941910)])),[]); // Unrelated optional file.
assert.deepEqual(notes(inspect([mods[0],optional(api),api])),[]);
let combinations = 0;
for (const [target, row] of Object.entries(data.rows)) {
  for (const id of Object.values(row)) {
    const build = data.builds[id];
    for (const dep of build.core ? [build.core,...build.required] : build.required) {
      const messages = notes(inspect([id,optional(dep)],[],target));
      assert.equal(messages.length,1,target + ' #' + id + ' optional #' + dep);
      assert(messages[0].includes('#' + id) && messages[0].includes('#' + dep));
      assert.equal(notes(inspect([id,optional(dep)],[dep],target)).length,0);
      combinations++;
    }
  }
}

async function exercise() {
  const errors = [], requests = [];
  const console = new VirtualConsole();
  console.on('jsdomError', e => errors.push(e));
  const {window:w} = new JSDOM(html,{
    url:'https://mcmods.esmp.app/install/#profile',runScripts:'outside-only',virtualConsole:console
  });
  Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:(...args) => requests.push(args)});
  w.eval(read('assets/profile-archive.js'));
  w.eval(read('assets/install.js'));
  const get = id => w.document.getElementById(id);
  const review = get('profile-review'), file = get('profile-file');
  const before = [w.location.href,get('required').textContent];
  async function load(items) {
    Object.defineProperty(file,'files',{value:[new File([manifest(items)],'manifest.json')],configurable:true});
    file.dispatchEvent(new w.Event('change'));
    for (let i=0; i<50 && !review.querySelector('[data-profile-plan]'); i++) {
      await new Promise(resolve => setImmediate(resolve));
    }
    assert(review.querySelector('[data-profile-plan]'));
    assert.deepEqual([w.location.href,get('required').textContent], before);
    return [...review.querySelectorAll('.warning')].filter(el => el.textContent.startsWith('The export marks '));
  }
  assert.equal((await load(example)).length,2);
  const url = new URL(review.querySelector('[data-profile-plan]').href);
  assert.equal(url.searchParams.get('mods'),'grand-workshop-hearthworks,grand-workshop-cultivation');
  assert.equal((await load([...mods,core,api])).length,0);
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  w.close();
}
exercise().then(() => console.log('Optional dependency checks passed', {combinations})).catch(e => {
  console.error(e);
  process.exitCode = 1;
});
