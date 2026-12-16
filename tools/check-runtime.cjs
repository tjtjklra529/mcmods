// Run with Node.js 22+ and jsdom. No connection or exported profile is needed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const {resolve, requirements, compareExport, libraryWarnings} = require('../assets/install.js');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const entry = (fileID, required = true) => ({
  fileID, required, projectID:data.ownerByFile[fileID] ?? data.libraries[fileID].project
});
function exportFor(ids, pair = '1.21.1|Fabric', loader) {
  const [version, name] = pair.split('|');
  const id = loader ?? name.toLowerCase().replaceAll(' ', '-') + '-0.19.5';
  return {
    manifestType:'minecraftModpack', manifestVersion:1,
    minecraft:{version, modLoaders:[{id, primary:true}]},
    files:ids.map(f => typeof f === 'number' ? entry(f) : f)
  };
}
let all = 0, valid = 0, overlap = 0, exact = 0, bounded = 0, unknown = 0;
for (const [pair, choices] of Object.entries(data.rows)) {
  const keys = Object.keys(choices);
  for (let mask = 1; mask < 2 ** keys.length; mask++) {
    const selection = keys.filter((_, n) => mask & (1 << n));
    const result = resolve(data, pair, selection);
    const rules = requirements(data, pair, result);
    all++;
    if (result.overlap) {
      assert.equal(rules, null);
      overlap++;
      continue;
    }
    valid++;
    assert(rules && rules.java);
    assert.deepEqual(rules, requirements(data, pair, resolve(data, pair, selection.reverse())));
    if (!rules.min) {
      unknown++;
      assert.match(pair, /^26\.(3|1\.2)\|Quilt$/);
      assert.equal(compareExport(rules,'0.30.2'),'unlisted');
      continue;
    }
    if (rules.exact) exact++;
    if (rules.end) bounded++;
    assert.equal(compareExport(rules, rules.min.replace(/-beta$/, '')), 'within');
    assert.equal(compareExport(rules, '0.0'), 'older');
    assert.equal(compareExport(rules, '1.2-rc'), 'unknown');
    if (rules.end) assert.equal(compareExport(rules, rules.end + '.0'), 'newer');
  }
}
assert.deepEqual([all,valid,overlap,exact,bounded,unknown],[32647,16638,16009,453,477,2]);
const rule = (pair, ...mods) => requirements(data, pair, resolve(data, pair, mods));
const fabric = '1.20.1|Fabric', cinder = 'cinder-tyrant', carry = 'carry-quarry';
const workshop = 'grand-workshop-complete', bush = 'heedless-horticulture';
assert.equal(rule(fabric,'more-ores-more-fun').min,'0.16.9');
assert.equal(rule(fabric,cinder).text,'Fabric Loader 0.16.14+ · Java 17');
assert.equal(rule(fabric,cinder,carry).text,'Fabric Loader 0.19.5+ · Java 17');
assert.equal(rule(fabric,cinder,carry,'praseodymium').java,21);
assert.equal(rule('1.20.1|Forge',cinder).version,'47.4.28+ (below 48)');
assert.equal(rule('1.21|Forge',workshop).exact,'51.0.33');
assert.equal(rule('1.21|NeoForge',cinder).end,'21.1');
assert.equal(rule('1.21.1|Quilt',cinder).exact,'0.30.2');
assert.equal(rule('26.3|NeoForge',bush).min,'26.3.0.16-beta');
assert.equal(rule('26.3|NeoForge',bush,workshop).min,'26.3.0.118');
assert.equal(rule('26.3|Quilt',bush).min,null);
assert.equal(rule(fabric),null);
assert.deepEqual(libraryWarnings([8527200],'26.3 Snapshot 6|Fabric'),[]);
assert.match(libraryWarnings([8527200],'26.3|Fabric')[0].text,/Snapshot 6/);
assert.deepEqual(libraryWarnings([9967528,8882089],'26.3|Fabric'),[]);
const errors = [], copies = [];
async function exercise() {
  const url = 'https://mcmods.esmp.app/install/?game=1.20.1&loader=Fabric&mods=cinder-tyrant#profile';
  const vc = new VirtualConsole().on('jsdomError', e => errors.push(e));
  const {window:w} = new JSDOM(html,{url,runScripts:'outside-only',virtualConsole:vc});
  w.fetch = () => assert.fail('Unexpected request');
  w.navigator.clipboard = {writeText: async t => copies.push(t)};
  Object.assign(w,{File,Blob,TextDecoder,DecompressionStream});
  w.eval(read('assets/profile-archive.js'));
  w.eval(read('assets/install.js'));
  const d = w.document, get = id => d.getElementById(id);
  const review = get('profile-review'), input = get('profile-file');
  const current = () => [w.location.href,get('required').innerHTML,get('runtime').outerHTML];
  const before = current();
  async function check(ids, target, version, expected) {
    const sample = JSON.stringify({...exportFor(ids,target,version),name:'never-copy-this'});
    Object.defineProperty(input,'files',{value:[new File([sample],'manifest.json')],configurable:true});
    input.dispatchEvent(new w.Event('change'));
    for (let i=0; i<30 && get('profile-status').textContent.includes('Reading'); i++) {
      await new Promise(resolve => setImmediate(resolve));
    }
    assert.equal(review.querySelector('[data-loader-check]')?.dataset.loaderCheck,expected,review.textContent);
    assert.equal(review.textContent.includes('never-copy-this'),false);
    assert.deepEqual(current(),before);
  }
  assert(!get('runtime').hidden);
  assert.match(get('find-runtime').textContent,/Java 17/);
  get('copy-list').click();
  assert(copies[0].includes(rule(fabric,cinder).text));
  await check([9966262],fabric,'fabric-0.9.9','older');
  await check([9966262,entry(9860923,false)],fabric,'fabric-0.16.14','within');
  await check([9966262],fabric,'fabric-0.16.14-rc','unknown');
  await check([9966262,9860923],fabric,'fabric-0.16.14','older');
  await check([9854596],'1.20.1|Forge','forge-48.0','newer');
  await check([10226494],'1.21|Forge','forge-51.0.34','newer');
  await check([9751439],'26.3|Quilt','quilt-0.30.2','unlisted');
  for (const id of [9127722,9127724]) {
    await check([id,8882089],'26.3|Fabric','fabric-0.19.5','within');
    const p = review.querySelector('[data-api-warning]');
    assert.match(p.textContent,/8882089 is too old/);
    assert.equal(p.querySelector('a').href,data.libraries[9078180].details);
    await check([id,9078180],'26.3|Fabric','fabric-0.19.5','within');
    assert.doesNotMatch(review.textContent,/too old/);
  }
  await check([9127722,9127724],'26.3|Fabric','fabric-0.19.5',undefined);
  await check([9967528,8882089],'26.3|Fabric','fabric-0.19.5','within');
  assert(!review.querySelector('[data-api-warning]'));
  get('profile-clear').click();
  assert(!review.querySelector('[data-loader-check]'));
  get('find-clear').click();
  assert.equal(get('find-runtime').textContent,'');
  assert.deepEqual(current(),before);
  get('clear').click();
  assert(get('runtime').hidden && !get('runtime').textContent);
  assert.deepEqual(errors,[]);
  w.close();
  console.log(JSON.stringify({all,valid,overlap,exact,bounded,unknown,profiles:13}));
}
exercise().catch(err => {console.error(err); process.exitCode = 1; });
