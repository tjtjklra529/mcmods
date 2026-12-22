// Run with Node.js 22+ and jsdom. No connection or exported profile is needed.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const {resolve, cinderStart} = require('../assets/install.js');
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
const rows = Object.entries(data.cinder);
assert.equal(rows.length,139);
const total = field => rows.filter(([,a])=>a.includes(field)).length;
assert.deepEqual(['equip','ingot','enchanted','apple','radius'].map(total),[35,40,57,7,9]);
let current = 0, equipped = 0;
const note = (...ids) => cinderStart(data, ids);
for (const [file, [reward, spacing]] of rows) {
  const id = Number(file);
  const info = note(id);
  const main = data.builds[id];
  const title = main?.filename || data.history[id].title;
  assert.equal(info.id, id);
  assert.equal(data.ownerByFile[id], 1762839);
  assert.deepEqual(note(id,id,8786256,9972876),info);
  assert.equal(info.equip, !title.includes('1.1.0'), title);
  assert.equal(info.equip, reward === 'equip');
  assert.equal(info.map.endsWith('#dodge-map'),info.equip);
  assert.equal(info.loot.includes('Kiln Shard'),info.equip);
  assert.equal(info.loot.includes('Right-click'),info.equip);
  assert.equal(info.timer.endsWith('/mods/cinder-tyrant/#use-a-kiln-shard'),info.equip);
  assert.equal(info.shard.includes('overlap'),info.equip);
  assert.equal(info.loot.includes('no Shard'),!info.equip);
  assert.equal(info.loot.includes('crafting only'),!info.equip);
  assert.equal(info.use.includes('box'),spacing === 'box');
  assert.match(info.trade || info.loot,/4 gold ingots/);
  assert.match(info.recipe,/4 obsidian.*4 blaze powder.*1 diamond/);
  assert.match(info.dodge,/outside the fan/);
  if (!main) assert.equal(spacing,'box');
}
for (const [pair, available] of Object.entries(data.rows)) {
  const id = available['cinder-tyrant'];
  if (!id) continue;
  const result = resolve(data,pair,['cinder-tyrant']);
  assert.deepEqual(cinderStart(data,result.mods.map(m=>m.id)),note(id));
  current++;
  if (note(id).equip) equipped++;
}
assert.equal(current,109);
assert.equal(equipped,29);
assert.match(note(9578516).loot,/for a golden apple/);
assert.match(note(9578493).loot,/for a golden apple/);
assert.match(note(9578262).loot,/for an enchanted golden apple/);
assert.match(note(9306432).loot,/for a netherite ingot/);
assert.match(note(9854895).use,/box/);
assert.match(note(9964750).use,/more than 64/);
assert.equal(note(9964750,9306432),null);
assert.equal(note(...Object.keys(data.ownerByFile).map(Number).filter(n=>!data.cinder[n])),null);
assert.equal(note(),null);
const errors = [];
async function exercise() {
  const fake = structuredClone(data);
  const bytes = id => Buffer.from('fake archive ' + id);
  const samples = [9964750,9306432,9854895,9578516,9578262,8786256,9972876];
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
  const record = q => one(q+' .cinder-start')?.dataset.cinderFile;
  await check(9972876);
  assert.equal(record('#review'),undefined);
  await check(9578516);
  assert.match(one('#review .cinder-start').textContent,/for a golden apple/);
  await check(9306432);
  assert.equal(record('#review'),'9306432');
  await check(9306432,9964750);
  assert.equal(record('#review'),undefined);
  await check(9964750,8786256);
  assert.equal(record('#review'),'9964750');
  one('#review button').click();
  assert.equal(record('#notice'),'9964750');
  const box = one('#notice details.cinder-start');
  assert.equal(box.open,false);
  box.querySelector('summary').click();
  assert.equal(box.open,true);
  assert.equal(all('#notice .sigil-grid span').map(e=>e.className.slice(-1)).join(''),'OBOBDBOBO');
  const active = note(9964750);
  for (const k of ['map','timer']) active[k] = active[k].replace('#','?mc=1.21.1&loader=Fabric#');
  assert.equal(box.querySelector('a').href,active.map);
  const copies = [];
  w.navigator.clipboard={writeText:async t=>copies.push(t)};
  one('#copy-list').click();
  one('#share').click();
  for (const [k,v] of Object.entries(active)) {
    if(typeof v === 'string') assert.equal(copies[0].split(v).length,2,k);
  }
  assert(!/secret|sigil|reward|dodge-map/i.test(copies[1]));
  await tick();
  const state = [w.location.href,one('#downloads').innerHTML];
  async function profile(ids) {
    const input=one('#profile-file');
    const blob=new File([JSON.stringify(exportFor(ids))],'manifest.json');
    Object.defineProperty(input,'files',{value:[blob],configurable:true});
    input.dispatchEvent(new w.Event('change'));
    for(let i=0;i<50 && one('#profile-status').textContent.includes('Reading');i++) await tick();
    assert(!one('#profile-status').textContent.includes('Reading'));
    assert.equal(w.location.href,state[0]);
    assert.equal(one('#downloads').innerHTML,state[1]);
    return record('#profile-review');
  }
  assert.equal(await profile([9306432]),'9306432');
  assert.match(one('#profile-review .cinder-start').textContent,/crafting only/);
  assert.equal(await profile([9854895]),'9854895');
  assert.match(one('#profile-review .cinder-start').textContent,/box/);
  assert.equal(await profile([9964750,8786256]),'9964750');
  assert.equal(await profile([9964750,9306432]),undefined);
  assert.equal(await profile([entry(9964750,false),8786256]),undefined);
  one('#profile-clear').click();
  assert.equal(record('#profile-review'),undefined);
  one('#clear').click();
  assert.equal(record('#notice'),undefined);
  assert.deepEqual(errors,[]);
  w.close();
  console.log(JSON.stringify({current,equipped,archivedAndCurrent:rows.length}));
}
exercise().catch(err=>{console.error(err);process.exitCode=1;});
