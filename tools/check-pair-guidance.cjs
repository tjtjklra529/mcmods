// Check the public links and warnings, including a one-sided comparison and a changed list.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const errors = [], requests = [];
const url = 'https://mcmods.esmp.app/pair/';
const w = new JSDOM(read('pair/index.html'), {url, runScripts:'outside-only',
  virtualConsole: new VirtualConsole().on('jsdomError', e=>errors.push(String(e)))}).window;
w.fetch = target => requests.push(target);
const doc = w.document, $ = q => doc.querySelector(q);
const files = JSON.parse($('#pair-data').textContent).files;
const planner = JSON.parse(read('install/index.html').match(/<script[^>]*id="plan-data"[^>]*>([\s\S]+?)<\/script>/)[1]);
for (const f of Object.values(files)) for (const pair of f.targets || []) assert(planner.rows[pair],pair);
for (const asset of ['pair-core','pair']) w.eval(read('assets/'+asset+'.js'));
let applied=0, repairs=0;
function use(side, ids, unknown=0) {
  const panel = $('#pair-'+side);
  const el = key => panel.querySelector('.'+key);
  if (el('pair-paste').hidden) el('paste').click();
  el('pair-paste').querySelector('textarea').value = ['Pixistone/1',side,unknown,ids.join(',')].join(' ');
  el('apply').click();
  assert.equal(el('notice').textContent,'');
  applied++;
}
function fixes(id, n) {
  const nodes=[...doc.querySelectorAll('.pair-fix')];
  assert.equal(nodes.length,n);
  for (const a of nodes) {
    const lib=planner.libraries[id];
    assert.equal(a.href, lib.details);
    assert(a.textContent.includes(lib.name));
    assert.equal(a.rel,'noopener noreferrer');
    assert.equal(a.target,'_blank');
    assert(!a.closest('[hidden]'));
    repairs++;
  }
}
function reset() {
  $('#pair-reset').click();
  assert($('#pair-preview').hidden && $('#pair-results').hidden);
  assert(!$('.pair-fix'));
}
const ok=[9982079,8786256], bad=[9982079,6941910];
for (const side of ['server','player']) {
  const other=side==='server'?'player':'server';
  use(side,bad);
  assert(!$('#pair-preview').hidden && $('#pair-results').hidden);
  assert.match($('#pair-preview').textContent,/Carry & Quarry.*0\.116\.17/);
  fixes(8786256,1);
  use(other,bad);
  assert($('#pair-preview').hidden && !$('#pair-results').hidden);
  fixes(8786256,2);
  assert.match($('#pair-status').textContent,/^2 to review · 1 matching mod/);
  assert.equal($('#pair-scope a').getAttribute('href'),'/install/?game=1.21.1&loader=Fabric#check');
  use(other,ok);
  fixes(8786256,1);
  assert($('.pair-fix').closest('article').querySelector('.column-'+side));
  use(side,ok);
  fixes(null,0);
  assert.equal($('#pair-status').textContent,'1 matching mod');
  use(side,bad,1);
  fixes(null,0);
  assert($('.review').textContent.includes('Unchecked'));
  reset();
}
for (const [side,ids,issue] of [
  ['server',[9967064],/remove from server/],
  ['player',[9982079,9982079,8786256],/duplicate/],
  ['server',[9126878,8786256],/Check Grand Workshop Core/],
  ['player',[10268495,9126878,8786256],/already included/]
]) {
  use(side,ids);
  assert.match($('#pair-preview').textContent,issue);
  assert(!$('#pair-preview').textContent.includes('only on player'));
  reset();
}
use('player',[9979632,6749190]);
use('server',[7228829]);
assert.match($('.review').textContent,/Libraries for different Minecraft versions/);
assert.equal($('#pair-platform').textContent,'');
fixes(null,0);
reset();
use('player',[9861382]);
fixes(8786256,1);
use('player',[...ok,10227275]);
use('server',ok);
assert.match($('.review').textContent,/Different Minecraft versions/);
assert.equal($('#pair-platform').textContent,'');
assert.equal($('#pair-scope a').getAttribute('href'),'/install/#check');
fixes(null,0);
use('player',[...ok,9861382]);
assert(!$('.review'));
assert($('.local').textContent.includes('player only'));
assert.equal($('#pair-platform').textContent,'1.21.1 · Fabric');
reset();
use('player',[9854564,9972681,6941910]);
use('server',[9854564,9972681,8786256]);
fixes(8786256,1);
assert.match($('.review').textContent,/Grand Workshop/);
reset();
assert.deepEqual(errors,[]);
assert.deepEqual(requests,[]);
assert.equal(w.location.href,url);
assert.equal(w.localStorage.length+w.sessionStorage.length,0);
w.close();
console.log(JSON.stringify({applied,repairs,errors,requests}));
