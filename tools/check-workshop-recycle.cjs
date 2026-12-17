// Run with Node.js 22+ and jsdom. No connection or exported profile is needed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const {resolve, workshopTips, recyclingTip} = require('../assets/install.js');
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
const rows = Object.entries(data.workshop);
const main = rows.filter(([,a])=>a[0] !== 'addon').map(([id])=>Number(id));
const withLoss = main.filter(id=>data.recycling[id]==='unprotected');
assert.deepEqual([main.length,withLoss.length],[133,55]);
assert.deepEqual(data.recycling, JSON.parse(read('tools/recycling.json')));
assert.deepEqual(main.map(String).sort(),Object.keys(data.recycling).sort());
const helper = ids=>recyclingTip(data, ids);
for (const id of main) {
  const advice=helper([id]);
  assert.equal(advice.file,String(id));
  assert.equal(advice.text.includes('erase stored data'),withLoss.includes(id));
  assert.match(advice.text,/workshop batch 1 first/);
  assert.match(advice.text,/Extra ingredients are lost/);
  assert.deepEqual(advice,helper([id,String(id),9364773]));
  for (const other of main) if(id!==other) assert.equal(helper([id,other]),null);
}
for (const id of Object.keys(data.ownerByFile)) if(!main.includes(Number(id))) assert.equal(helper([id]),null);
let choices=0,porter=0;
for(const [pair, available] of Object.entries(data.rows)) {
  for(const slug of ['grand-workshop-complete','grand-workshop-core','grand-workshop-companions']) {
    if(!available[slug]) continue;
    const ids=resolve(data,pair,[slug]).mods.map(m=>m.id);
    const advice=helper(ids);
    assert.ok(advice && !advice.text.includes('erase stored data'));
    const flag=workshopTips(data,ids).some(t=>t.text.includes('drops can merge'));
    assert.equal(flag,slug!=='grand-workshop-core');
    choices++;
    if(flag) porter++;
  }
}
assert.deepEqual([choices,porter],[62,40]);
const errors = [];
async function exercise() {
  const fake = structuredClone(data);
  const bytes = id => Buffer.from('fake archive ' + id);
  const samples = [...main,9364773,9964750,8786256];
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
    await tick();
    assert.equal(all('#owned-results li').length,files.length);
    assert.equal(one('#owned-results img'),null);
    assert.ok(!w.location.href.includes('secret'));
    assert.equal(w.localStorage.length + w.sessionStorage.length,0);
  }
  select(9964750);
  assert.match(one('#owned-count').textContent,/Web Crypto/);
  Object.defineProperty(w.crypto,'subtle',{value:crypto.webcrypto.subtle});
  const tip=q=>one(q+' [data-workshop-recycle]');
  for(const id of main) {
    await check(id);
    const row=tip('#review');
    assert.ok(row,'file '+id);
    assert.equal(row.dataset.workshopRecycle, String(id));
    assert.ok(row.textContent.endsWith(helper([id]).text));
    assert.equal(all('#review [data-workshop-recycle]').length,1);
  }
  await check(9969015,10268495);
  assert.equal(tip('#review'),null);
  await check(9364773);
  assert.equal(tip('#review'),null);
  await check(9969015,8786256);
  one('#review button').click();
  assert.ok(tip('#notice'));
  assert.ok(one('#notice').textContent.includes('drops can merge'));
  const info=one('#notice .workshop-tips');
  info.querySelector('summary').click();
  assert.ok(info.open);
  const copies=[];
  w.navigator.clipboard={writeText:async t=>copies.push(t)};
  one('#copy-list').click();
  one('#share').click();
  assert.equal(copies[0].split('/workshop batch 1').length,2);
  assert.equal(copies[0].split('drops can merge').length,2);
  assert.ok(!copies[1].includes('recycle')&&!copies[1].includes('secret'));
  const state=[w.location.href,one('#downloads').innerHTML];
  async function profile(ids) {
    const input=one('#profile-file');
    const blob=new File([JSON.stringify(exportFor(ids))],'manifest.json');
    Object.defineProperty(input,'files',{value:[blob],configurable:true});
    input.dispatchEvent(new w.Event('change'));
    for(let i=0;i<50 && one('#profile-status').textContent.includes('Reading');i++) await tick();
    assert(!one('#profile-status').textContent.includes('Reading'));
    assert.equal(w.location.href,state[0]);
    assert.ok(tip('#notice'));
    assert(info.open);
    return tip('#profile-review');
  }
  assert.ok((await profile([9969015,8786256])).textContent.endsWith(helper([9969015]).text));
  assert.equal(await profile([9964750,entry(9969015,false)]),null);
  assert.equal(await profile([9969015,10268495]),null);
  one('#clear').click();
  assert.equal(tip('#notice'),null);
  assert.deepEqual(errors,[]);
  w.close();
  console.log(JSON.stringify({choices,porter,archives:main.length,unprotected:withLoss.length}));
}
exercise().catch(err=>{console.error(err);process.exitCode=1;});
