// Check the public "Check downloaded files" action using synthetic fingerprints.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { JSDOM, VirtualConsole } = require('jsdom');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'install/index.html'), 'utf8');
const script = fs.readFileSync(path.join(root, 'assets/install.js'), 'utf8');
const mod = 9964750, api = 6941910, hud = 9861382, shared = 8786256;
const bytes = id => Buffer.from('Offline HUD checklist fixture ' + id);
const errors = [];
let checks = 0;

async function exercise(game, options, run) {
  const url = 'https://mcmods.esmp.app/install/?game=' + game + '&loader=Fabric&mods=cinder-tyrant' + options + '#verify';
  const {window:w} = new JSDOM(html, {url, runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError', e => errors.push(e))});
  try {
    const $ = id => w.document.getElementById(id);
    const data = JSON.parse($('plan-data').textContent);
    for (const id of [mod, api, hud, shared, 9967064, 9747631, 9966262, 5383715, 5955603]) {
      const b = bytes(id), sha256 = crypto.createHash('sha256').update(b).digest('hex');
      const extra = data.serverFiles.items[id];
      if (extra) Object.assign(extra, {sha256, bytes:b.length});
      else data.pins[id] = [b.length, sha256];
    }
    $('plan-data').textContent = JSON.stringify(data);
    Object.defineProperty(w.crypto, 'subtle', {value:crypto.webcrypto.subtle});
    w.fetch = () => { throw new Error('Unexpected request'); };
    w.eval(script);
    const ids = () => [...$('required').children].map(el => +el.dataset.file);
    const choose = async (files, warn) => {
      const items = files.map(item => {
        const [id, name] = Array.isArray(item) ? item : [item, item + '.jar'];
        return new File([bytes(id)], name);
      });
      Object.defineProperty($('files'), 'files', {value:items, configurable:true});
      $('files').dispatchEvent(new w.Event('change'));
      for (let i=0; i<200 && $('results').children.length !== items.length; i++) {
        await new Promise(resolve => setTimeout(resolve, 5));
      }
      assert.equal($('results').children.length, items.length);
      assert.equal(Boolean($('verify-hud')), warn, JSON.stringify(files));
      assert.equal($('progress').textContent.includes('Cinder Heart HUD'), warn);
      checks++;
    };
    await run({$, w, choose, ids, url, data});
    assert.equal(w.localStorage.length + w.sessionStorage.length, 0);
    assert.deepEqual(errors, []);
  } finally { w.close(); }
}

async function main() {
  await exercise('1.21.1', '', async ({$, w, choose, ids, url, data}) => {
    await choose([mod, api, hud], true);
    assert.match($('progress').textContent, /2 of 2 required/);
    const warning = $('verify-hud').querySelector('[data-api-conflict="6941910"]');
    assert.match(warning.textContent, /HUD #9861382.*#6941910 is too old/);
    assert.equal(warning.querySelector('a').href, data.libraries[shared].details);
    assert.match($('verify-hud').textContent, /#9964750 has its own Heart row/);
    const stale = $('verify-hud').querySelector('button');
    $('verify-clear').click();
    assert.equal($('verify-hud'), null);
    stale.click();
    assert.deepEqual(ids(), [api, mod]);
    for (const other of [9967064, 9747631, [hud,'.hud.jar'], [hud,'hud.jar.disabled'], [hud,'hud.JAR']]) {
      await choose([mod, api, other], false);
    }
    await choose([mod, api], false);
    await choose([hud, mod], true);
    assert.equal($('missing-files').querySelector('a'), null);
    assert.match($('missing-files').textContent, /incompatible/);
    await choose([mod, [api,'api.jar.disabled'], hud], true);
    assert.equal($('verify-hud').querySelector('[data-api-conflict]'), null);
    await choose([shared, mod, hud], true);
    assert.match($('progress').textContent, /1 of 2 required/);
    assert.equal(w.location.href, url);
    assert.deepEqual(ids(), [api, mod]);
    $('verify-hud').querySelector('button').click();
    assert.equal($('verify-hud'), null);
    assert.deepEqual(ids(), [shared, mod]);
    assert.equal(new URL(w.location.href).searchParams.get('api'), String(shared));
    $('verify').open = true;
    await choose([hud, mod, shared], false);
    await choose([hud, mod, shared, [api,'old.jar.disabled']], false);
    await choose([hud, mod, shared, api], true);
    assert.match($('verify-hud').textContent, /Keep the matching file.*#8786256/);
    assert.equal($('verify-hud').querySelector('button'), null);
    assert.match($('progress').textContent, /2 of 2 required files matched. 0 optional/);
    $('host').click();
    assert.equal($('verify-hud'), null);
  });
  await exercise('1.21.1', '&side=server', async ({choose}) => {
    await choose([hud, mod, api], false);
  });
  await exercise('1.20.1', '', async ({$, choose}) => {
    await choose([9966262, 5383715, 9747631], false);
    await choose([9966262, 5955603, 9747631], true);
    assert.match($('verify-hud').textContent, /Quilt.*#9747631.*#5383715/);
    assert.equal($('verify-hud').querySelector('button'), null);
  });
  console.log('HUD download checklist checks passed', {checks});
}
main().catch(error => {console.error(error); process.exitCode = 1;});
