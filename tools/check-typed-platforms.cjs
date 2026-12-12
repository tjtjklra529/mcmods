// Check that a typed game and loader select exactly the same files as the menus.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('index.html');
const code = read('assets/filter.js');
function open(query = '') {
  const page = new JSDOM(html, {url: 'https://mcmods.esmp.app/' + query, runScripts: 'outside-only'});
  page.window.eval(code);
  return page.window;
}
const page = open();
const doc = page.document;
function change(q, game = '', loader = '', kind = '') {
  const form = doc.querySelector('[data-filters]');
  for (const [name, value] of Object.entries({q,game,loader,kind})) {
    const field = form.elements.namedItem(name);
    field.value = value;
    assert.equal(field.value, value);
  }
  form.dispatchEvent(new page.Event('input', {bubbles:true}));
}
function results(document = doc) {
  return [...document.querySelectorAll('[data-record]:not([hidden])')].map(card => [
    card.querySelector('h3').textContent,
    ...[...card.querySelectorAll('a:not([hidden])')].filter(a => !a.closest('[hidden]')).map(a => a.href)
  ]);
}
const buttons = [...doc.querySelectorAll('[data-card-download],[data-core-download]')];
const choices = buttons.flatMap(button => JSON.parse(button.dataset.cardDownload || button.dataset.coreDownload));
const pairs = new Set(choices.map(([game,loader]) => game + '~' + loader));
for (const typed of ['Cinder Tyrant Fabric 1.21.6','1.21.6 cinder fabric','cinder MC1.21.6 FABRIC','Cinder Fabric Minecraft 1.21.6']) {
  change('cinder','1.21.6','Fabric');
  const menu = results();
  assert(menu[0].some(href => /\/download\/\d+$/.test(href)));
  change(typed);
  assert.deepEqual(results(), menu, typed);
  const reopened = open(page.location.search);
  assert.deepEqual(results(reopened.document), menu);
  reopened.close();
}
for (const key of pairs) {
  const [game,loader] = key.split('~');
  change('',game,loader);
  const menu = results();
  assert(menu.length > 0, 'No menu entries ' + key);
  change(loader.toUpperCase()+' '+game);
  assert.deepEqual(results(), menu, key);
  assert(doc.querySelector('[data-count]').textContent.includes(game), key);
}
for (const [q, game, loader] of [['Cinder 1.21.6','1.21.7',''],['Cinder Fabric','','Forge'],
  ['Cinder 1.21.60','','Fabric'],['Cinder 26.4 Snapshot 999 Fabric','','']]) {
  change(q,game,loader);
  assert.deepEqual(results(), [], q);
  assert.equal(doc.querySelector('[data-empty]').hidden, false, q);
}
for (const [q,g,l,k] of [['Core','1.21.11','Fabric','Mod'],['Cinder','1.21.11','Paper','Server plugin'],
  ['Complete','1.21','Forge',''],['Cinder','1.21.7','Fabric',''],['Cinder','1.20.1','NeoForge','']]) {
  change(q,g,l,k);
  const menu=results();
  change(q+' '+l+' '+g,'','',k);
  assert.deepEqual(results(),menu,[q,g,l,k].join(' '));
}
change('Cinder Fabric 1.21.6');
change('');
assert.equal(results().length, JSON.parse(read('catalog.json')).projects.length);
assert.equal(page.location.search,'');
page.close();
console.log(JSON.stringify({downloadChoices:choices.length, distinctPairs:pairs.size,
  typedSearch:'Typed game and loader choices matched the homepage menus, including direct links and requirements. Conflicting filters rejected.'}));
