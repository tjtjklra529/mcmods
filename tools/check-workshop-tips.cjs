// Run with Node.js 22+ and jsdom. No connection or exported profile is needed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const {resolve, workshopTips} = require('../assets/install.js');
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
const crypto = require('node:crypto');
const kinds = ids => workshopTips(data, ids).map(t => t.key);
const rows = Object.entries(data.workshop);
assert.equal(rows.length,160);
const n = match => rows.filter(([,a]) => match(a)).length;
assert.deepEqual([n(a => a[2]), n(a => a[3]), n(a => a[4])],[25,36,8]);
let applicable = 0, pairs = 0;
const totals = {bucket:0,batch:0,porter:0,manual:0};
for (const [pair, available] of Object.entries(data.rows)) {
  const [game, loader] = pair.split('|');
  for (const slug of ['grand-workshop-complete','grand-workshop-core','grand-workshop-companions']) {
    if (!available[slug]) continue;
    pairs++;
    const ids = resolve(data,pair,[slug]).mods.map(m=>m.id);
    const tips = kinds(ids);
    if (tips.length) applicable++;
    for (const key of tips) totals[key]++;
    assert.equal(tips.includes('bucket'),slug === 'grand-workshop-complete' && ['1.21','1.21.1'].includes(game));
    assert.equal(tips.includes('batch'),['Fabric','Quilt'].includes(loader) && /^(1\.19\.2|1\.20\.[134])$/.test(game));
    assert.equal(tips.includes('porter') || tips.includes('manual'),slug !== 'grand-workshop-core');
    assert.equal(tips.includes('manual'),pair==='1.19.2|Fabric' && slug !== 'grand-workshop-core');
    assert.deepEqual(tips,kinds([...ids,...ids].reverse()));
  }
}
assert.deepEqual([pairs,applicable,totals],[62,45,{bucket:8,batch:14,porter:38,manual:2}]);
for (const [id,[edition,pair,display,respawn]] of rows) {
  const result = kinds([Number(id)]);
  assert.equal(result.includes('bucket'),display);
  assert.equal(result.includes('batch'),respawn);
  assert.equal(result.includes('manual') || result.includes('porter'),edition==='complete');
  if (edition==='core') {
    for (const [addon,[kind,setup]] of rows) {
      if (kind!=='addon') continue;
      const accepted = data.workshopPairs[addon].includes(Number(id));
      assert.equal(kinds([Number(id),Number(addon)]).some(k=>k==='manual'||k==='porter'),accepted);
      if (accepted) assert.equal(pair,setup);
    }
  }
}
for (const ids of [[9366591,9127605], [9364773,9127308], [9364773,9061532], [9364497,9127422],
                   [9355064,9127436], [9969015,9126878], [9126883,9364773,9854559]]) {
  assert.ok(!kinds(ids).some(k=>k==='manual'||k==='porter'));
}
assert.deepEqual(kinds([9969015,8786256]),['bucket','porter']);
assert.deepEqual(kinds([9969015,10268495]),[]);
assert.deepEqual(kinds([9964750,9972876]),[]);
const errors = [];
async function exercise() {
  const fake = structuredClone(data);
  const bytes = id => Buffer.from('fake archive ' + id);
  const samples = [9969015,9964750,9854559,9364773,9969179,10707256,10268495,8786256];
  for (const id of samples) {
    const b = bytes(id), pin = [b.length,crypto.createHash('sha256').update(b).digest('hex')];
    if (fake.history[id]) fake.history[id].pin = pin;
    else fake.pins[id] = pin;
  }
  const dom = new JSDOM(html,{url:'https://mcmods.esmp.app/install/#check',runScripts:'outside-only',virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(e))});
  const w = dom.window, d = w.document;
  const one = q => d.querySelector(q), all = q => [...d.querySelectorAll(q)];
  const tick = () => new Promise(resolve => setTimeout(resolve,3));
  one('#plan-data').textContent = JSON.stringify(fake);
  Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:()=>assert.fail('Unexpected request')});
  w.eval(read('assets/profile-archive.js'));
  w.eval(read('assets/install.js'));
  assert.ok(one('#check').open);
  const file = id => ({name:'<img onerror=evil> secret-' + id + '.jar',size:bytes(id).length,arrayBuffer:async () => bytes(id)});
  function select(...files) {
    const input = one('#owned-files');
    Object.defineProperty(input,'files',{value:files.map(f => typeof f === 'number' ? file(f) : f),configurable:true});
    input.dispatchEvent(new w.Event('change'));
  }
  async function check(...files) {
    select(...files);
    for(let i=0;i<100 && all('#owned-results li').length !== files.length;i++) await tick();
    assert.equal(all('#owned-results li').length,files.length);
    assert.equal(one('#owned-results img'),null);
    assert.ok(!w.location.href.includes('secret'));
    assert.equal(w.localStorage.length + w.sessionStorage.length,0);
  }
  select(9964750);
  assert.match(one('#owned-count').textContent,/Web Crypto/);
  Object.defineProperty(w.crypto,'subtle',{value:crypto.webcrypto.subtle});
  const tags = scope => all(scope+' [data-workshop-tip]').map(p=>p.dataset.workshopTip);
  await check(9854559);
  assert.deepEqual(tags('#review'),['batch']);
  await check(9854559,9364773);
  assert.deepEqual(tags('#review'),['batch','porter']);
  await check(10707256);
  assert.deepEqual(tags('#review'),['batch','manual']);
  await check(9969179);
  assert.deepEqual(tags('#review'),['batch','manual']);
  await check(9969015,8786256);
  assert.deepEqual(tags('#review'),['bucket','porter']);
  one('#review button').click();
  assert.deepEqual(tags('#notice'),['bucket','porter']);
  const info = one('#notice details.workshop-tips');
  assert(!info.open);
  info.querySelector('summary').click();
  assert(info.open);
  assert.match(info.textContent,/empty hand/);
  const copies = [];
  w.navigator.clipboard={writeText:async t=>copies.push(t)};
  one('#copy-list').click();
  one('#share').click();
  assert.equal(copies[0].split('Buckets near displays').length,2);
  assert.equal(copies[0].split('Porter pickups').length,2);
  assert(!/secret|bucket|porter/i.test(copies[1]));
  const state = [w.location.href,one('#downloads').innerHTML];
  async function profile(ids) {
    const input=one('#profile-file');
    const blob=new File([JSON.stringify(exportFor(ids))],'manifest.json');
    Object.defineProperty(input,'files',{value:[blob],configurable:true});
    input.dispatchEvent(new w.Event('change'));
    for(let i=0;i<50 && one('#profile-status').textContent.includes('Reading');i++) await tick();
    assert(!one('#profile-status').textContent.includes('Reading'));
    assert.equal(w.location.href,state[0]);
    assert.deepEqual(tags('#notice'),['bucket','porter']);
    assert(info.open);
    return tags('#profile-review');
  }
  assert.deepEqual(await profile([9969015,8786256]),['bucket','porter']);
  assert.deepEqual(await profile([9964750,entry(9969015,false)]),[]);
  assert.deepEqual(await profile([9969015,10268495]),[]);
  await check(9964750);
  assert.deepEqual(tags('#review'),[]);
  one('#clear').click();
  assert.equal(one('#notice .workshop-tips'),null);
  assert.deepEqual(errors,[]);
  w.close();
  console.log(JSON.stringify({pairs,applicable,totals,archivedAndCurrent:rows.length}));
}
exercise().catch(err=>{console.error(err);process.exitCode=1;});
