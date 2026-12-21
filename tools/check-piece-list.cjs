// Run from the downloads checkout with jsdom available. No game files are executed.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const markup = read('workshop/index.html');
const data = JSON.parse(markup.split('id="piece-data">')[1].split('</script>')[0]);
const base = 'https://mcmods.esmp.app/workshop/';
const first = 'gw_storage%3Awalnut_cabinet';
const example = '?file=9977827&piece='+first+'&list=v1.68x2.70x1.8x4&method=table';
const errors = [];
const codes = ['piece-list','pieces'].map(k => read('assets/'+k+'.js'));
const pause = () => new Promise(resolve => setImmediate(resolve));
function start(url=base) {
  const virtualConsole = new VirtualConsole().on('jsdomError',e => errors.push(e.message));
  const {window:w} = new JSDOM(markup,{url,runScripts:'outside-only',virtualConsole});
  const $ = id => w.document.getElementById(id);
  const event = (el,value) => {
    el.value = String(value);
    el.dispatchEvent(new w.Event('change',{bubbles:true}));
  };
  w.drawWorkshopPiece = async () => true;
  w.HTMLElement.prototype.scrollIntoView = () => {};
  for (const code of codes) w.eval(code);
  const sums = () => Object.fromEntries([...$('list-totals').children].map(el => [el.dataset.name,+el.dataset.qty]));
  const tools = () => [...$('list-tools').children].map(el => el.textContent);
  return {w,$,event,sums,tools};
}
const table = {'Dark Oak Planks':3,Chest:3,'Gold Ingot':4,'Glowstone Dust':4,'Redstone Dust':4};
const grid = {'Walnut Block':3,Chest:3,'Brass Block':4,'Glowstone Dust':4,'Redstone Dust':4};
async function run() {
  const {w,$,event,sums,tools} = start(base+'?file=9977827&piece='+first);
  try {
    assert.equal(data.files.length,76);
    assert.equal(data.pieces.length,80);
    assert.equal(data.files.filter(f => f.legacyCost).length,24);
    assert($('list-plan').hidden && !$('list-empty').hidden);
    $('list-example').click();
    assert.equal(w.location.href,base+example);
    assert.deepEqual(sums(),table);
    assert.deepEqual(tools(),['Carpenter’s Worktable + 3 Oak Planks','Metalsmith’s Worktable + 3 Iron Ingots']);
    $('list-share').click();
    await pause();
    assert.equal($('list-fallback').value,base+example);
    const check = () => [...$('list-totals').querySelectorAll('input')].filter(el=>el.checked).length;
    $('list-totals').querySelector('input').click();
    assert.equal(check(),1);
    $('list-amount').value='2';
    $('list-add').click();
    assert.equal(check(),0);
    assert.equal(sums()['Dark Oak Planks'],5);
    event($('list-body').querySelector('input'),2);
    assert.deepEqual(sums(),table);
    $('list-clear').click();
    assert(!$('list-undo').hidden);
    assert.equal(w.location.href,base+example.split('&list')[0]);
    $('list-undo').click();
    assert.deepEqual(sums(),table);
    for (const f of data.files) {
      event($('release'),f.id);
      assert.equal($('list-method').disabled,!f.grid);
      assert.equal($('list-old').hidden,!f.legacyCost);
      assert.equal($('list-limit').hidden,f.grid);
      assert.deepEqual(sums(),table);
      assert.equal($('download').href,'https://www.curseforge.com/minecraft/mc-mods/grand-workshop/download/'+f.id);
      if (f.grid) {
        event($('list-method'),'grid');
        assert.deepEqual(sums(),grid);
        assert($('list-setup').hidden);
        assert.deepEqual(tools(),[]);
        event($('list-method'),'table');
      }
    }
    event($('release'),10268495);
    event($('list-method'),'grid');
    $('list-copy').click();
    await pause();
    assert.match($('list-fallback').value,/3 × Walnut Block/);
    assert.doesNotMatch($('list-fallback').value,/Dark Oak Planks|one sheet of paper/);
    event($('release'),9977827);
    assert.equal($('list-method').value,'table');
    assert.deepEqual(sums(),table);
    event($('release'),9366577);
    $('list-copy').click();
    await pause();
    assert.match($('list-fallback').value,/named or customized/);
    assert.match($('list-fallback').value,/3 × Dark Oak Planks/);
    assert.match($('list-fallback').value,/Carpenter’s Worktable \+ 3 Oak Planks/);
    $('list-body').querySelectorAll('.list-open')[2].click();
    assert.equal($('piece').value,'gw_signalworks:brass_strip_light');
    assert.equal($('piece-name').textContent,'Brass Strip Light');
    assert.deepEqual(sums(),table);
    $('list-body').querySelectorAll('.list-remove')[1].click();
    assert.equal(sums().Chest,2);
    $('list-undo').click();
    assert.deepEqual(sums(),table);
  } finally {w.close();}
  const bad = ['v1.80x1','v1.00x1','v1.0x1000','v2.0x1','v1.2x1.2x2','v1.1x0','v1.1x05','v1.',
    'v1.5x3..8x1','v1.5x3%20','v1.6x1&list=v1.5x1'];
  for (const token of bad) {
    const v=start(base+example.replace('v1.68x2.70x1.8x4',token));
    assert(!v.$('list-warn').hidden && v.$('list-plan').hidden && !v.$('recipe').hidden);
    assert.deepEqual(v.sums(),{});
    v.w.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Grand Workshop materials verified for 76 Complete files, 5 alternate grids and '+bad.length+' invalid links.');
}
run().catch(error => {console.error(error);process.exitCode=1;});
