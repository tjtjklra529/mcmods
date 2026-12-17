'use strict';
// Run with Node and jsdom after regenerating install/index.html. All file bytes are synthetic.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require('jsdom');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const dom = new JSDOM(read('install/index.html'), {
  url:'https://mcmods.esmp.app/install/?game=1.21.1&loader=Fabric&mods=cinder-tyrant#downloads',
  runScripts:'outside-only'
});
const w = dom.window;
const one = selector => w.document.querySelector(selector);
const all = selector => [...w.document.querySelectorAll(selector)];
const data = JSON.parse(one('#plan-data').textContent);
const input = one('#files');
const tick = () => new Promise(resolve => setImmediate(resolve));
function synthetic(id, name) {
  const bytes = Buffer.from('local fixture ' + id);
  data.pins[id] = [bytes.length, crypto.createHash('sha256').update(bytes).digest('hex')];
  return {name, size:bytes.length, arrayBuffer:async () => bytes};
}
const mod = synthetic(9964750, '<img src=x>.jar');
const api = synthetic(6941910, 'renamed.jar');
const art = synthetic(9972876, 'private-art.zip');
const unknown = {name:'other.jar', size:1};
one('#plan-data').textContent = JSON.stringify(data);
w.eval(read('assets/install.js'));
one('#verify').open = true;

function select(files) {
  Object.defineProperty(input, 'files', {value:files, configurable:true});
  input.dispatchEvent(new w.Event('change'));
}
async function check(files) {
  select(files);
  for (let i=0; i<200 && all('#results li').length < files.length; i++) {
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.equal(all('#results li').length, files.length);
}
function missing(ids) {
  assert.equal(one('#missing').hidden, ids.length === 0);
  const links = all('#missing-files li a');
  assert.equal(links.length, ids.length);
  for (const [i,id] of ids.entries()) {
    const row = one('#required > li[data-file="' + id + '"]');
    assert.equal(links[i].href, row.querySelector('a.button').href);
    assert.ok(links[i].textContent.includes(row.querySelector('h3').textContent));
    assert.ok(links[i].textContent.includes('#'+id));
    const filename = data.builds[id]?.filename;
    if (filename) assert.equal(links[i].parentNode.querySelector('small').textContent, filename);
  }
}
function cleared() {
  missing([]);
  assert.ok(one('#verify-clear').hidden);
  assert.equal(one('#progress').textContent + one('#results').textContent, '');
}
async function test() {
  cleared();
  const url = w.location.href;
  Object.defineProperty(w.crypto, 'subtle', {value:null, configurable:true});
  select([mod]);
  assert.match(one('#progress').textContent, /Web Crypto/);
  missing([]);
  one('#verify-clear').click();
  cleared();
  assert.equal(w.document.activeElement, input);
  Object.defineProperty(w.crypto, 'subtle', {value:crypto.webcrypto.subtle});
  await check([mod, mod, art, unknown]);
  assert.match(one('#progress').textContent, /1 of 2 required files matched\. 1 optional/);
  assert.match(one('#results').textContent, /Duplicate/);
  assert.ok(!one('#verify-clear').hidden && !one('#results img'));
  missing([6941910]);
  assert.equal(w.location.href, url);
  assert.equal(w.localStorage.length + w.sessionStorage.length, 0);
  await check([api]);
  missing([9964750]);
  await check([art, {...mod, arrayBuffer:async () => { throw Error('unreadable'); }}]);
  missing([6941910,9964750]);
  assert.match(one('#results').textContent, /Unable to read/);
  assert.doesNotMatch(one('#missing').textContent, /incompatible|uninstall|delete/i);
  await check([mod, api]);
  missing([]);
  assert.match(one('#progress').textContent, /2 of 2 required files matched\. 0 optional/);
  select([]);
  cleared();

  // A stale local read must not repopulate the UI after the plan or selection changes.
  for (const action of ['clear', 'pagehide', 'new selection', 'plan change']) {
    let finish;
    select([{...api, arrayBuffer:() => new Promise(resolve => {finish = resolve;})}]);
    assert.match(one('#progress').textContent, /Checking file/);
    if (action === 'clear') one('#verify-clear').click();
    if (action === 'pagehide') w.dispatchEvent(new w.Event('pagehide'));
    if (action === 'new selection') await check([api]);
    if (action === 'plan change') one('#options input[value="grand-workshop-hearthworks"]').click();
    finish(await api.arrayBuffer());
    await tick();
    if (action === 'new selection') missing([9964750]);
    else cleared();
  }
  const required = all('#required > li').map(el => +el.dataset.file);
  assert.ok(required.includes(9854564), 'The Workshop add-on needs Core');
  assert.equal(required.filter(id => data.libraries[id]?.project === 306612).length, 1);
  await check([unknown]);
  missing(required);
  one('#game').value = '1.20.1';
  one('#game').dispatchEvent(new w.Event('change'));
  cleared();
  console.log('Required file links, shared libraries, automatic Core, optional files, privacy and reset checks passed.');
}
test().catch(error => {console.error(error);process.exitCode=1;}).finally(() => w.close());
