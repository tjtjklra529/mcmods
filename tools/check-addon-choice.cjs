// Run after tools/build.py. No server, site traffic or binary downloads.
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const {projects} = JSON.parse(read('catalog.json'));
const files = projects.find(p => p.slug === 'grand-workshop').files;
const addons = projects.filter(p => /^grand-workshop-(companions|cultivation|hearthworks|passageways|signalworks)$/.test(p.slug));
const builds = JSON.parse(read('tools/collection-builds.json')).builds.filter(b => b.current);
const digests = JSON.parse(read('tools/release-digests.json'));
const baseline = process.argv.includes('--baseline');
const stats = {standalone:0, absent:0, packOnly:0, empty:0, alternatives:0, optionalRetained:0, byProject:{}};
const errors = [], exact = new Map(), pairs = new Set();
const host = 'https://mcmods.esmp.app/';
function load(slug, query = '') {
  const route = 'projects/' + slug + '/';
  const w = new JSDOM(read(route + 'index.html'), {
    url:host + route + query, runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError', e => errors.push(String(e)))
  }).window;
  const d = w.document, $ = s => d.querySelector(s), all = s => [...d.querySelectorAll(s)];
  w.fetch = w.open = url => {errors.push(String(url)); throw Error('Unexpected request');};
  const dialog = $('#download-picker');
  dialog.showModal = () => {dialog.open = true;};
  dialog.close = () => {dialog.open = false;};
  for (const tag of all('script[src]')) {
    const file = new URL(tag.src).pathname.slice(1);
    if (/^assets\/(?:release-index|share-file|picker|addon-choice|filter)\.js$/.test(file)) w.eval(read(file));
  }
  function visit(query) {
    w.history.replaceState({}, '', host + route + query);
    w.dispatchEvent(new w.PopStateEvent('popstate'));
  }
  function change(field, v) {
    const el = $('form[data-filters]').elements.namedItem(field);
    el.value = v;
    assert.equal(el.value,v, field + ' not selectable');
    el.dispatchEvent(new w.Event('input', {bubbles:true}));
  }
  return {w,$,all,visit,change,rows:() => all('[data-record]:not([hidden])')};
}
assert.equal(addons.length,5);
for (const p of addons) {
  const {w,$,all,visit,change,rows} = load(p.slug,'?game=1.21.8&loader=Fabric');
  const label = p.name.split(': ')[1], key = p.slug.replace('grand-workshop-', 'gw_');
  const note = $('[data-addon-builds]');
  const checkHidden = () => {
    assert.ok(note.hidden && !note.querySelector('a').hasAttribute('href'),w.location.href);
    assert.ok(!$('.project-head a[href*="edition=Complete"]'), w.location.href);
  };
  if (!baseline) assert.ok(note && !note.hidden, 'first render ' + key);
  stats.byProject[key] = [];
  for (const build of builds) {
    const {game,loader,id} = build, pair = game + '|' + loader;
    const query = '?' + new URLSearchParams({game,loader});
    const standalone = p.files.filter(f => f.role === 'Primary' && f.gameVersions.includes(game) && f.loaders.includes(loader));
    const file = files.find(f => f.id === id);
    assert.ok(build.modules.includes(key));
    assert.equal(build.sha256, digests[id]);
    assert.ok(file && file.role === 'Primary' && file.edition === 'Complete' && file.channel === 'Release'
              && file.gameVersions.includes(game) && file.loaders.includes(loader));
    visit(query);
    const primary = rows().filter(row => row.dataset.role === 'Primary');
    assert.deepEqual(primary.map(row => +row.id.slice(5)).sort(), standalone.map(f => f.id).sort(),key + ' ' + pair);
    if (standalone.length) {
      stats.standalone++;
      if (!baseline) checkHidden();
      assert.equal($('.project-head .pick-open').disabled, false);
      continue;
    }
    stats.absent++;
    pairs.add(pair);
    const optional = rows().map(row => {
      assert.match(row.dataset.role,/^(Resource pack|Data pack)$/);
      const art = p.files.find(f => f.id === +row.id.slice(5));
      assert.ok([...row.querySelectorAll('a')].some(a => a.href === art.downloadUrl));
      return art.id;
    });
    stats[optional.length ? 'packOnly' : 'empty']++;
    stats.byProject[key].push({pair,complete:id,optional});
    if (baseline) {
      assert.ok(!$('.project-head a[href*="edition=Complete"]'));
      assert.ok($('.project-head .pick-open').disabled);
      continue;
    }
    assert.ok(!note.hidden && note.textContent.includes(label) && note.textContent.includes(loader + ' ' + game));
    assert.ok($('[data-empty]').hidden);
    const href = note.querySelector('a').href;
    assert.equal(href,host+'projects/grand-workshop/'+query+'&edition=Complete&q='+id+'#file-'+id);
    assert.ok(all('.project-head a:not([hidden])').some(a => a.href === href));
    assert.equal($('.project-head a[href*="wiki.mcmods"]').href,
      'https://wiki.mcmods.esmp.app/mods/'+p.slug+'/?mc='+game+'&loader='+loader+'&edition=Complete');
    exact.set(id,href);
    stats.alternatives++;
    if (optional.length) {
      const jump = $('.project-head .pick-result');
      assert.ok(!jump.hidden);
      if (optional.length === 1) assert.equal(jump.hash, '#file-' + optional[0]);
      stats.optionalRetained += optional.length;
      visit(query + '#file-' + optional[0]);
      checkHidden();
      visit(query + '&q=' + optional[0]);
      checkHidden();
    }
    visit(query + '&role=Primary');
    assert.equal(note.hidden,false);
  }
  if (!baseline) {
    visit('');
    checkHidden();
    change('game','1.21.7');
    assert.equal(note.hidden,false);
    change('loader','Forge');
    checkHidden();
    assert.equal($('[data-empty]').hidden,false);
    change('loader','Fabric');
    assert.equal(note.hidden,false);
    change('game','1.21.6');
    checkHidden();
    assert.equal($('.project-head .pick-open').disabled,false);
    visit('?q=Fabric+1.21.8');
    assert.equal(note.hidden,false);
    const q = '?game=1.21.8&loader=Fabric';
    for (const extra of ['&q=missing', '&channel=Alpha', '&role=Source', '&loader=Forge', '&q=Forge',
                         '&q='+p.files[0].id, '&edition=Core','&role=Resource+pack','#file-98765432']) {
      visit(q + extra);
      checkHidden();
    }
    visit('?game=1.21.1');
    checkHidden();
    visit('?loader=Forge');
    checkHidden();
    visit(q);
    assert.equal(note.hidden,false);
  }
  w.close();
}
assert.deepEqual([stats.standalone,stats.absent,pairs.size],[93,27,9]);
if (!baseline) {
  assert.equal(exact.size,9);
  const target = load('grand-workshop');
  for (const [id,href] of exact) {
    const u = new URL(href);
    target.visit(u.search + u.hash);
    assert.deepEqual(target.rows().map(r => r.id),['file-'+id]);
    const file = files.find(f => f.id === id);
    assert.equal(target.rows()[0].querySelector('a.button').href,file.downloadUrl);
    const button = target.$('.project-head .pick-open');
    assert.ok(!button.hidden && !button.disabled && button.textContent.includes(String(id)));
  }
  target.w.close();
}
assert.deepEqual(errors,[]);
console.log(JSON.stringify({baseline,...stats,platforms:pairs.size,targets:exact.size},null,2));
