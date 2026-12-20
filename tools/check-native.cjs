// Run node tools/check-native.cjs [directory with the two public .hmod files].
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {webcrypto,createHash} = require('node:crypto');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = f => fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const errors = [];
const source = read('assets/horizon.js');
const native = read('horizon/index.html');
const home = read('index.html');
const project = read('projects/useful-stuff-tjtjklra529/index.html');
const tick = () => new Promise(resolve => setImmediate(resolve));
function launch(html, route) {
  const virtualConsole = new VirtualConsole().on('jsdomError',e => errors.push(String(e)));
  const w = new JSDOM(html, {url:'https://mcmods.esmp.app/'+route, runScripts:'outside-only',virtualConsole}).window;
  w.fetch = () => assert.fail('Unexpected network request');
  return w;
}
async function run() {
  let searches=0, matched=0, rejected=0;
  const w = launch(native,'horizon/');
  const doc = w.document;
  const get = id=>doc.getElementById(id);
  const items = [...doc.querySelectorAll('.native-files [data-build]')];
  assert.equal(items.length,2);
  assert.equal(doc.querySelectorAll('[data-record], [data-installer], [data-filters]').length,0);
  assert.equal(doc.querySelector('.button[href]').href,'https://playhorizon.dev/mods/useful_stuff');
  assert(doc.querySelector('a[href$="#identify-your-0-0-1-world-before-upgrading"]'));
  assert(doc.querySelector('a[href="/projects/useful-stuff-tjtjklra529/"]'));
  assert(!read('install/index.html').includes('.hmod'));
  assert(!read('catalog.json').includes('.hmod'));
  assert(!source.match(/fetch\(|localStorage|sendBeacon|XMLHttpRequest/));
  for (const [html,route] of [[home,''],[project,'projects/useful-stuff-tjtjklra529/']]) {
    const win = launch(html,route);
    const d = win.document;
    win.eval(read('assets/filter.js'));
    const form = d.querySelector('[data-filters]');
    const nativeResult = d.querySelector('[data-native-result]');
    const empty = d.querySelector('[data-empty]');
    assert(nativeResult.hidden);
    assert(d.querySelector('a[href="/horizon/"]:not([data-native-result] a)'));
    for(const [query,expected,game='',loader=''] of [
      ['Horizon',true],['Horizon 26.3',true],['xHorizon',true],['hmod',true],
      ['Useful Stuff for Horizon',true],['useful-stuff-horizon-0.0.1.hmod',true],
      ['Useful_Stuff 0.0.1 Horizon',true],['useful-stuff-horizon-0.0.1-r2.hmod',true],
      ['https://playhorizon.dev/mods/useful_stuff',true],['Horizon 26.4',false],
      ['Horizon Fabric',false],['Horizon',false,'','Forge'],['Horizon',false,'26.1.2'],
      ['Cinder Tyrant Horizon',false],['9740687',false],['',false]
    ]) {
      for (const [name,val] of Object.entries({q:query,game,loader})) {
        form.elements.namedItem(name).value=val;
        assert.equal(form.elements.namedItem(name).value,val);
      }
      form.dispatchEvent(new win.Event('input'));
      assert.equal(!nativeResult.hidden,expected,query);
      if (expected) {
        assert(empty.hidden);
        assert.equal(d.querySelector('[data-count]').textContent,'1 Horizon edition');
        assert.equal(d.querySelectorAll('[data-record]:not([hidden])').length,0);
      }
      searches++;
    }
    win.close();
  }
  w.eval(source);
  const button = get('identify-package');
  const input = get('native-file');
  assert(button.hidden);
  Object.defineProperty(w.crypto,'subtle',{value:webcrypto.subtle});
  w.File=File;
  w.eval(source);
  assert(!button.hidden);
  let picked=0;
  input.click=()=>{picked++;};
  button.click();
  assert.equal(picked,1);
  async function send(file,expected) {
    Object.defineProperty(input,'files',{value:[file],configurable:true});
    input.dispatchEvent(new w.Event('change'));
    for(let i=0;i<100 && button.disabled;i++) await new Promise(r=>setTimeout(r,5));
    assert(!button.disabled);
    assert.equal(get('package-result').dataset.outcome,expected);
    assert.equal(input.value,'');
    assert(get('package-result').textContent.length > 12);
  }
  for(const item of items) {
    const filename=item.querySelector('p code').textContent;
    const size=+item.dataset.length;
    const digest=item.querySelector('.digest').textContent;
    assert(/^[a-f0-9]{64}$/.test(digest));
    const data=process.argv[2] ? fs.readFileSync(path.join(process.argv[2],filename)) : Buffer.alloc(size);
    if(process.argv[2]){
      assert.equal(createHash('sha256').update(data).digest('hex'),digest);
      for(const name of [filename,'renamed.hmod']) {
        await send(new File([data],name),item.dataset.build);
        matched++;
      }
    }
    data[8]^=1;
    await send(new File([data],filename),'different');rejected++;
    await send({size:size+1,arrayBuffer:()=>assert.fail('wrong length read')},'different');rejected++;
    await send({size,arrayBuffer:async()=>{throw Error('locked');}},'error');
  }
  assert.deepEqual(errors,[]);
  w.close();
  console.log(JSON.stringify({searches,matched,rejected,errors}));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
