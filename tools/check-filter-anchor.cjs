// An incoming #file-N and typed search must still describe the same release.
// Exercise the initial URL, address-bar changes, refresh and deliberate edits.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const scripts = ['release-index', 'share-file', 'filter'].map(n => read('assets/' + n + '.js'));
const origin = 'https://mcmods.esmp.app';
const files = new Map(JSON.parse(read('catalog.json')).projects.flatMap(p =>
  p.files.map(f => [f.id, {...f, page:'/projects/' + p.slug + '/'}])));
const stats = {pages:0, conflicts:0, reloads:0, compatible:0, edits:0, resets:0};
const visible = node => node && !node.closest('[hidden]');
function urlFor(route, text, id) {
  const url = new URL(route, origin);
  url.searchParams.set('q', text);
  url.searchParams.set('keep', 'untouched');
  url.hash = 'file-' + id;
  return url.href;
}

function open(route, address) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errors.push(e.message));
  const {window:w} = new JSDOM(read(route.slice(1) + 'index.html'), {
    url:address, virtualConsole, runScripts:'outside-only'
  });
  const doc = w.document;
  let clicks = 0;
  doc.addEventListener('click', event => {event.preventDefault(); clicks++;}, true);
  w.history.replaceState({probe:1}, '', address);
  for (const script of scripts) w.eval(script);
  const form = doc.querySelector('[data-filters]');
  const input = form.elements.namedItem('q');
  const helper = () => doc.querySelector('[data-release-help]');
  const shown = selector => [...doc.querySelectorAll(selector)].filter(visible);
  function clean() {
    assert.deepEqual(errors, []);
    assert.equal(clicks, 0);
    assert.equal(w.history.length, 1);
    assert.equal(w.history.state.probe, 1);
    assert.equal(new URL(w.location).searchParams.get('keep'), 'untouched');
    assert(!w.location.href.includes('transient'));
    assert(!input.value.includes('transient'));
  }
  function visit(next, event = 'popstate') {
    w.history.replaceState({probe:1}, '', next);
    w.dispatchEvent(new w.Event(event));
  }
  function blocked(expected) {
    clean();
    const href = w.location.href;
    assert(visible(helper()), href);
    assert.equal(shown('[data-record], [data-file-match], [data-pack-match], [data-included], [data-complete-builds]').length, 0, href);
    assert.equal(shown('a[href*="/download/"], .project-head [data-installer]').length, 0, href);
    const links = shown('a[data-review-file]');
    assert.deepEqual(links.map(a => Number(a.dataset.reviewFile)).sort(), expected.slice().sort(), href);
    for (const link of links) {
      const file = files.get(Number(link.dataset.reviewFile));
      assert.equal(link.href, origin + file.page + '?q=' + file.id + '#file-' + file.id);
    }
  }
  function available(id) {
    clean();
    assert(!visible(helper()), w.location.href);
    const file = files.get(id);
    assert(shown('a[href*="/download/"]').some(a => a.href === file.downloadUrl), w.location.href);
  }
  function type(text) {
    input.value = text;
    input.dispatchEvent(new w.Event('input', {bubbles:true}));
  }
  return {w, visit, blocked, available, type, form, helper};
}

const boss = files.get(10231014);
const other = files.get(9862301);
const forge = files.get(10265204);
const quilt = files.get(10023626);
const cases = [
  [boss.page, [
    ['Fabric ' + other.filename, boss.id, other.id],
    ['Cinder Tyrant ' + other.filename.toUpperCase(), boss.id, other.id],
    ['Fabric ' + boss.name, other.id, boss.id],
    ['Fabric 1.21.8', other.id],
    ['Quilt', boss.id],
    ['source code', 10267477],
    ['Cinder Tyrant 1.2.2', boss.id],
    ['Fabric ' + other.cdnUrl + '?key=transient', boss.id, other.id],
    ['Quilt ' + quilt.filename, boss.id, quilt.id],
  ], ['Fabric 1.21.8', boss.id]],
  [files.get(10268495).page, [
    ['Core', 10268495], ['Minecraft 1.21', 10268495], ['Neo Forge', 10268495],
  ], ['Complete Fabric 1.21.1', 10268495]],
  [forge.page, [
    ['Quilt', forge.id], ['NeoForge ' + forge.filename, quilt.id, forge.id],
    ['Quilt 1.21.1 ' + quilt.filename, forge.id, quilt.id],
  ], ['NeoForge 1.21', forge.id]],
  ['/resource-packs/', [
    ['Paper 1.20.3', 10021138],
  ], ['Paper 1.20.4', 10021138]],
  ['/', [
    ['Cinder Tyrant ' + other.filename, boss.id, other.id],
    ['Fabric 1.21.8', other.id],
  ], ['Fabric ' + boss.filename, boss.id]],
];

(async () => {
  for (const [route, faults, [search, valid]] of cases) {
    const ui = open(route, urlFor(route, faults[0][0], faults[0][1]));
    try {
      stats.pages++;
      for (const [i, [query, anchor, second]] of faults.entries()) {
        const ids = second ? [anchor, second] : [anchor];
        if (i) ui.visit(urlFor(route, query, anchor), i % 2 ? 'hashchange' : 'popstate');
        ui.blocked(ids);
        stats.conflicts++;
        ui.visit(ui.w.location.href);
        ui.blocked(ids);
        stats.reloads++;
        const good = urlFor(route, search, valid);
        ui.visit(good);
        ui.available(valid);
        assert.equal(ui.w.location.href, good);
        stats.compatible++;
      }
      if (route === boss.page) {
        ui.type(other.filename);
        ui.available(other.id);
        assert.equal(ui.w.location.hash, '#files');
        ui.type('');
        ui.available(valid);
        assert.equal(ui.w.location.hash, '#file-' + valid);
        stats.edits += 2;
      }
      ui.visit(urlFor(route, faults[0][0], faults[0][1]));
      ui.form.reset();
      await new Promise(resolve => ui.w.setTimeout(resolve, 5));
      assert(!visible(ui.helper()));
      ui.type(String(valid));
      ui.available(valid);
      stats.resets++;
    } finally {ui.w.close();}
  }
  console.log(JSON.stringify(stats));
})().catch(e => {console.error(e); process.exitCode = 1;});
