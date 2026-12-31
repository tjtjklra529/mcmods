// From the site root run node tools/check-pack-games.cjs with jsdom installed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {JSDOM, VirtualConsole} = require('jsdom');
const {catalog, packWarnings, analyzeProfile} = require('../assets/install.js');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const files = JSON.parse(read('catalog.json')).projects.flatMap(p => p.files);
const {index} = catalog(data);
const warnings = (ids, game) => packWarnings(data, ids, game, index);
let links = 0;
for (const [file, pack] of Object.entries(data.extras)) {
  const id = Number(file);
  const primary = files.find(f => f.id === id);
  const linked = files.filter(f => Object.entries(f).some(([k,v]) => k.endsWith('PackId') && v === id));
  assert.deepEqual(pack.games, primary.gameVersions);
  assert.deepEqual(pack.companions, linked.map(f => f.id).sort((a,b) => a-b));
  assert.equal(files.find(f => f.id === primary.parentId)[pack.slot], id);
  for (const mod of linked) {
    for (const game of mod.gameVersions.filter(g => pack.games.includes(g))) {
      if (pack.bottleUpdate) {
        assert.equal(id,10724189);
        assert.equal(warnings([id, mod.id], game)[0].pick,mod.optionalVanillaItemsPackId);
      } else assert.deepEqual(warnings([id, mod.id], game), []);
    }
    links++;
  }
}
assert.equal(Object.keys(data.extras).length, 69);
assert.equal(links, 1886);
assert.deepEqual(data.extras[10009611].companions, [8904791,8909876,10003144]);
const shapes=files.find(f=>f.id===10009611);
assert.deepEqual(shapes.checkedCompanions,[8904791]);
assert.deepEqual(shapes.runtimeCompanions,[8909876,10003144]);
assert.deepEqual(warnings([10009611,8904791],'1.20.1'),[]);
assert.equal(warnings([10009611,8904791],'1.20.2').length,1);
for (const pack of [9969375,9978051,9982455]) {
  assert.deepEqual(data.extras[pack].companions, pack===9982455 ? files.filter(f=>f.germanNamesPackId===9982455).map(f=>f.id).sort((a,b)=>a-b) : pack===9978051 ? [9969179] : data.extras[10723721].companions);
  assert.deepEqual(warnings([9969179,pack], '1.19.2'), []);
  if (pack===9978051) assert.equal(warnings([10707256,pack], '1.19.2')[0].pick, null);
  else assert.deepEqual(warnings([10707256,pack], '1.19.2'), []);
}
const doors = files.find(f=>f.fireboxDoors === '1.19.2').id;
const grain = files.find(f=>f.grainGlaze === '1.19.2').id;
const legacyTools = files.filter(f=>f.toolGroup?.endsWith('-1.19.2')).map(f=>f.id).sort((a,b)=>a-b);
assert.equal(legacyTools.length,2);
const loft = files.find(f=>f.climbJoinery==='1.19.2').id;
assert.deepEqual(data.builds[10707256].optional, [9969375,9982455,doors,grain,...legacyTools,loft,files.find(f=>f.floorMarkerArrows==="1.19.2").id,files.find(f=>f.porterFieldCase==="1.19.2").id,files.find(f=>f.chimneyCaps==="1.19.2").id,files.find(f=>f.workshopLabels==="1.19.2").id]);
assert.equal(data.extras[grain].slot,'grainGlazePackId');
assert.equal(data.extras[doors].slot,'fireboxDoorsPackId');
const entry = (fileID, required = true) => ({
  fileID, required, projectID:data.ownerByFile[fileID] ?? data.libraries[fileID]?.project ?? data.serverFiles.items[fileID].project
});
const manifest = items => JSON.stringify({
  manifestType:'minecraftModpack', manifestVersion:1,
  minecraft:{version:'1.21.1',modLoaders:[{id:'fabric-0.19.5',primary:true}]},
  files:items.map(item => typeof item === 'number' ? entry(item) : item)
});
const analyze = (items, ids = []) => analyzeProfile(manifest(items), data, {
  zip:true, inspected:true, skipped:0, included:ids.map(id => ({id}))
});
const base = [9982079,8786256];
const wrong = 9965247, right = 9965246, off = entry(wrong, false);
const different = analyze([...base,wrong]);
assert.equal(different.packs.length, 1);
assert.deepEqual(different.plan, analyze(base).plan);
assert.equal(different.packs[0].pick, right);
assert(!different.packs[0].present);
assert(different.issues.includes(different.packs[0].text));
assert(analyze([...base,wrong,right]).packs[0].present);
assert(!analyze([...base,wrong,entry(right,false)]).packs[0].present);
assert.deepEqual(analyze([...base,off]).packs, []);
assert.deepEqual(analyze([...base,right]).packs, []);
assert.deepEqual(analyze([...base,10227275,10227676]).packs, []);
assert.deepEqual(analyze([...base,off], [wrong]).packs, different.packs);
assert(analyze([...base,off], [wrong]).issues.some(t => t.includes('resourcepacks')));
assert.deepEqual(analyze([right,entry(9982079,false)], [9982079]).packs, []);
assert.match(analyze([9964750,right]).packs[0].text, /No listed companion/);
assert.deepEqual(analyze([9964750,right,9982079]).packs, []);
assert.equal(analyze([9964750,wrong]).packs[0].pick, null);
assert.equal(analyze([9964750,wrong,entry(9982079,false)]).packs[0].pick, null);
assert.deepEqual(warnings([wrong], null), []);
assert.deepEqual(warnings([right,9982079], null), []);
assert.deepEqual(warnings([9965247,9982079,9965247], '1.21.1'), different.packs);
assert.deepEqual(warnings([9965647, ...data.extras[9965647].companions], '26.1.1'), []);
// Same project, different pack families. Do not mix text, icons or toolbox skins.
for (const [pack, matching] of [[9978055,9978051],[9969241,9969375],[9982383,9982455]]) {
  assert.equal(warnings([9969179,pack], '1.19.2')[0].pick, matching);
}
assert.equal(warnings([9969179,10228927], '1.19.2')[0].pick, null);

async function exercise() {
  const errors = [], requests = [];
  const console = new VirtualConsole();
  console.on('jsdomError', e => errors.push(e));
  const {window:w} = new JSDOM(html, {
    url:'https://mcmods.esmp.app/install/?game=26.3&loader=Fabric&mods=carry-quarry',
    runScripts:'outside-only', virtualConsole:console
  });
  const doc = w.document, get = id => doc.getElementById(id);
  const fake = structuredClone(data);
  const bytes = id => Buffer.from('local fixture ' + id);
  for (const id of [...base,wrong,right]) {
    const b = bytes(id);
    fake.pins[id] = [b.length, crypto.createHash('sha256').update(b).digest('hex')];
  }
  get('plan-data').textContent = JSON.stringify(fake);
  Object.defineProperty(w.crypto,'subtle',{value:crypto.webcrypto.subtle});
  Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:(...args) => requests.push(args)});
  w.eval(read('assets/profile-archive.js'));
  w.eval(read('assets/install.js'));
  const plan = () => [w.location.href, ...Array.from(doc.querySelectorAll('.planned-file'), el => el.dataset.file)];
  const before = plan();
  async function select(input, files, done) {
    Object.defineProperty(get(input),'files',{value:files,configurable:true});
    get(input).dispatchEvent(new w.Event('change'));
    for (let i=0; i<100 && !done(); i++) await new Promise(resolve => setTimeout(resolve,2));
    assert(done());
    assert.deepEqual(plan(), before);
  }
  const inspect = items => select('profile-file',[new File([manifest(items)],'manifest.json')],
    () => get('profile-review').querySelector('[data-profile-id]'));
  const own = ids => select('owned-files',ids.map(id => ({
    name:'untrusted-name', size:bytes(id).length, arrayBuffer:async () => bytes(id)
  })),() => get('owned-results').children.length === ids.length);
  const notes = el => get(el).querySelectorAll('[data-pack-warning]');
  function confirm(el) {
    const rows = notes(el);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].dataset.packWarning, String(wrong));
    assert.match(rows[0].textContent,/Minecraft 1\.21\.1/);
    assert.equal(rows[0].querySelector('a').href,data.extras[right].details);
  }
  await inspect([...base,wrong]);
  confirm('profile-review');
  assert.equal(get('profile-review').querySelectorAll('[data-profile-pick]').length,0);
  assert(get('profile-review').querySelector('[data-profile-plan]'));
  await inspect([...base,off]);
  assert.equal(notes('profile-review').length,0);
  await own([...base,wrong]);
  confirm('review');
  await own([...base,wrong,right]);
  assert.match(notes('review')[0].textContent,/already have/);
  await own([...base,right]);
  assert.equal(notes('review').length,0);
  await own([wrong]);
  assert.equal(notes('review').length,0);
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  w.close();
}
exercise().then(() => console.log('Pack checks passed', {packs:Object.keys(data.extras).length,links})).catch(e => {
  console.error(e);
  process.exitCode = 1;
});
