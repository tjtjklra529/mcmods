// Check the local fingerprint finder and the chosen checklist with synthetic bytes.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {JSDOM, VirtualConsole} = require('jsdom');
const root = path.resolve(__dirname, '..');
const script = path.join(root,'assets','install.js');
const url = 'https://mcmods.esmp.app/install/?game=1.21.1&loader=Fabric&mods=cinder-tyrant#check';
const errors = [], requests = [];
const dom = new JSDOM(fs.readFileSync(path.join(root,'install/index.html'),'utf8'), {
  url, runScripts:'outside-only', virtualConsole:new VirtualConsole().on('jsdomError', e => errors.push(e))
});
const w = dom.window, d = w.document;
const one = q => d.querySelector(q);
const all = q => [...d.querySelectorAll(q)];
const data = JSON.parse(one('#plan-data').textContent);
const mod = 9964750, api = 6941910, art = 9972876, hud = 9861382, plugin = 9982866, pack = 9747796;
const earlier = 9854895;
const bytes = id => Buffer.from('Offline installer test ' + id);
for (const id of [mod,api,art,hud,plugin,pack,earlier,'combined']) {
  const b = bytes(id), sha256 = crypto.createHash('sha256').update(b).digest('hex');
  const extra = id === 'combined' ? data.serverFiles.combined[0] : data.serverFiles.items[id];
  if (extra) Object.assign(extra,{sha256,bytes:b.length});
  else if (data.history[id]) data.history[id].pin = [b.length,sha256];
  else data.pins[id] = [b.length,sha256];
}
one('#plan-data').textContent = JSON.stringify(data);
Object.defineProperty(w.crypto, 'subtle', {value:crypto.webcrypto.subtle});
w.fetch = (...args) => requests.push(args);
w.eval(fs.readFileSync(script, 'utf8'));
let checks = 0;
async function choose(field, files) {
  const input = one('#' + field);
  const items = files.map(([id,name]) => new File([bytes(id)], name));
  Object.defineProperty(input, 'files', {value:items, configurable:true});
  input.dispatchEvent(new w.Event('change'));
  const selector = field === 'files' ? '#results li' : '#owned-results li';
  for (let n=0; n<200 && all(selector).length !== items.length; n++) {
    await new Promise(resolve => setTimeout(resolve,5));
  }
  assert.equal(all(selector).length, items.length);
  assert.equal(one('#results img, #owned-results img'), null);
  checks++;
  return all(selector);
}
async function inspect(items, required, optional, rename, missing = []) {
  const owned = await choose('owned-files',items);
  assert(one('#owned-count').textContent.startsWith(items.length + ' of ' + items.length));
  assert.equal(all('#required .in-hand').length, required);
  assert.equal(all('#extra-list .in-hand').length, optional);
  assert(one('#review').textContent.includes(required + ' of 2 required files.'));
  const planned = await choose('files',items);
  const status = one('#progress').textContent;
  assert(status.startsWith(required + ' of 2 required files matched. ' + optional + ' optional.'));
  if (rename) assert(status.includes('Rename ' + rename + ' file'));
  else assert(!status.includes('Rename'));
  assert.equal(one('#missing').hidden,!missing.length);
  assert.deepEqual(all('#missing-files a').map(a=>+a.textContent.split('#').at(-1)),missing);
  for (const [pos, [id]] of items.entries()) {
    assert.equal(+owned[pos].dataset.match, id);
    assert(planned[pos].textContent.includes('#'+id));
  }
  return [owned,planned];
}

async function test() {
  const good = [[mod,'MY-BOSS.jar'],[api,'renamed.jar'],[art,'CUSTOM.zip']];
  const bad = [[mod,'<img onerror=bad>.zip'],[api,'library.jar.zip'],[art,'pack.jar']];
  const upper = [[mod,'boss.JAR'],[api,'api.JaR'],[art,'pack.ZIP']];
  for (const items of [bad,upper]) {
    const [owned, planned] = await inspect(items,0,0,3);
    for (const [pos, ending] of ['.jar in the mods','.jar in the mods','.zip in the resourcepacks'].entries()) {
      assert(owned[pos].querySelector('.warning').textContent.includes(ending));
      assert(!owned[pos].querySelector('.matched'));
      assert(planned[pos].classList.contains('unmatched'));
      assert(planned[pos].textContent.includes(ending));
    }
  }
  const [clean, ready] = await inspect(good,2,1,0);
  assert(clean.every(li => li.querySelector('.matched')));
  assert(ready.every(li => !li.classList.contains('unmatched')));
  for (const order of [[...bad,...good],[...good,...bad]]) {
    const [owned, planned] = await inspect(order,2,1,0);
    assert.equal(owned.filter(li => li.textContent.includes('Identical copy')).length,3);
    assert.equal(planned.filter(li => li.textContent.includes('Duplicate')).length,3);
    assert.equal(planned.filter(li => li.classList.contains('unmatched')).length,3);
  }
  const [mixed] = await inspect([[mod,'.secret.jar'],[api,'api.jar.disabled'],good[2]],0,1,2);
  assert.match(mixed[0].textContent,/leading dot/);
  assert.match(mixed[1].textContent,/If you want to enable/);
  await inspect([bad[0],bad[0]],0,0,1,[api]);
  await inspect([good[0],bad[2]],1,0,1,[api]);
  const [previous, unknown] = await choose('owned-files',[[earlier,'archived.zip'],['unknown','file.jar']]);
  assert.match(previous.textContent,/Earlier release.*\.jar/);
  assert.match(unknown.textContent,/No exact match/);
  assert(!unknown.textContent.includes('lowercase'));
  const separate = [[hud,'hud.zip'],[plugin,'plugin.JAR'],[pack,'server.jar'],['combined','combined.jar']];
  for (const field of ['owned-files','files']) {
    const rows = await choose(field,separate);
    for (const [idx, advice] of ['.jar in the mods','.jar in the plugins','.zip in the resourcepacks','.zip in the resourcepacks'].entries()) {
      assert(rows[idx].textContent.includes(advice));
    }
  }
  one('#forget').click();
  one('#verify-clear').click();
  assert.equal(one('#owned-results').textContent + one('#review').textContent + one('#results').textContent,'');
  assert.equal(w.location.href,url);
  assert.equal(w.localStorage.length + w.sessionStorage.length,0);
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  console.log('Installer filename checks passed', {checks});
}
test().catch(error => {console.error(error);process.exitCode=1;}).finally(() => w.close());
