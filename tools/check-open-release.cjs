// Open a shared address as a player would. Use the homepage's platform index
// independently of the project filters and the catalog for download destinations.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM, VirtualConsole } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const origin = 'https://mcmods.esmp.app';
const { projects } = JSON.parse(read('catalog.json'));
const releases = new Map(projects.flatMap(p => p.files.map(f => [String(f.id), { project:p, file:f }])));
const home = new JSDOM(read('index.html'));
const index = JSON.parse(home.window.document.querySelector('[data-file-index]').textContent);
home.window.close();
const scripts = ['release-index','share-file','filter'].map(k => read('assets/' + k + '.js'));
const counts = { projects:0, releases:0, platformPairs:0, editions:0, rejected:0, reviewed:0, restored:0, recovered:0 };
const reviewTargets = new Set();
const route = project => '/projects/' + project.slug + '/';
const visible = node => node && !node.closest('[hidden]');

function open(address) {
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errors.push(e.message));
  const { window:w } = new JSDOM(read(address.pathname.slice(1) + 'index.html'), {
    url:address.href, runScripts:'outside-only', virtualConsole
  });
  const doc = w.document;
  const form = doc.querySelector('[data-filters]');
  const rows = [...doc.querySelectorAll('[data-record]')];
  const helper = () => doc.querySelector('[data-release-help]');
  let clicks = 0;
  doc.addEventListener('click', event => { event.preventDefault(); clicks++; }, true);
  w.history.replaceState({probe:1}, '', address.href);
  for (const script of scripts) w.eval(script);
  function clean() {
    assert.deepEqual(errors, [], address.href);
    assert.equal(clicks, 0, 'Resolving a link must never trigger a click');
    assert.equal(w.history.length, 1);
    assert.equal(w.history.state.probe, 1);
  }
  function visit(next) {
    assert.equal(next.pathname, w.location.pathname);
    w.history.replaceState({probe:1}, '', next.href);
    w.dispatchEvent(new w.PopStateEvent('popstate', {state:w.history.state}));
  }
  function valid(url, file) {
    clean();
    assert.equal(w.location.href, url.href);
    for (const field of form.querySelectorAll('[name]')) {
      assert.equal(field.value, url.searchParams.get(field.name) || '', url.href);
    }
    assert(!visible(helper()), url.href);
    const shown = rows.filter(r => !r.hidden);
    assert.deepEqual(shown.map(r => r.id), ['file-' + file.id], url.href);
    const action = shown[0].querySelector('a.button');
    assert(visible(action), url.href);
    assert.equal(action.href, file.downloadUrl);
  }
  function rejected(ids) {
    clean();
    assert(rows.every(r => r.hidden), address.href);
    assert(!visible(doc.querySelector('.project-head [data-installer]')), address.href);
    assert(![...doc.querySelectorAll('a[href*="/download/"]')].some(visible), address.href);
    const panel = helper();
    assert(visible(panel), address.href);
    assert(panel.textContent.trim());
    for (const a of panel.querySelectorAll('a')) {
      assert.equal(a.origin, origin);
      assert(!a.hasAttribute('download'));
      assert(!a.pathname.includes('/download/'));
    }
    const links = [...panel.querySelectorAll('a[data-review-file]')];
    assert.deepEqual(links.map(a => a.dataset.reviewFile).sort(), ids.map(String).sort(), address.href);
    for (const a of links) {
      assert(visible(a));
      const id = a.dataset.reviewFile;
      const url = new URL(a.href);
      assert.equal(url.pathname, route(releases.get(id).project), address.href);
      assert.deepEqual(url.searchParams.getAll('q'), [id], address.href);
      assert.equal(url.hash, '#file-' + id);
      assert(!url.searchParams.has('keep'));
      reviewTargets.add(url.href);
      counts.reviewed++;
    }
    counts.rejected++;
  }
  return { w, form, rows, helper, clean, visit, valid, rejected };
}

function compatible() {
  const seen = new Set();
  for (const project of index.projects) {
    let ui;
    try {
      for (const [id, , , platforms, , , editions = []] of project.files) {
        const { project:owner, file } = releases.get(String(id));
        assert.equal(project.local, route(owner));
        assert(!seen.has(id));
        seen.add(id);
        const setups = index.platforms[platforms];
        assert(setups.length);
        for (const pair of setups) {
          const [game, loader] = pair.split('~');
          for (const edition of editions.length ? editions : ['']) {
            const url = new URL(project.local, origin);
            url.searchParams.set('q', id);
            if (game) url.searchParams.set('game', game);
            if (loader) url.searchParams.set('loader', loader);
            if (edition) url.searchParams.set('edition', edition);
            url.hash = 'file-' + id;
            if (!ui) ui = open(url);
            else ui.visit(url);
            ui.valid(url, file);
          }
          counts.platformPairs++;
        }
        counts.editions += editions.length;
      }
      for (const href of reviewTargets) {
        const url = new URL(href);
        if (url.pathname !== project.local) continue;
        ui.visit(url);
        ui.valid(url, releases.get(url.searchParams.get('q')).file);
        counts.recovered++;
      }
      counts.projects++;
    } finally { ui?.w.close(); }
  }
  assert.equal(seen.size, releases.size);
  assert.equal(counts.recovered, reviewTargets.size);
  counts.releases = seen.size;
}

async function conflicts() {
  const boss = '/projects/cinder-tyrant/';
  const workshop = '/projects/grand-workshop/';
  const art = '/projects/useful-stuff-server-resources/';
  const correct = new URL(boss + '?q=10231014&game=1.21.8&loader=Fabric#file-10231014', origin);
  const cases = [
    [boss, 'q=9862301&game=26.3&loader=Fabric', 10231014, [9862301,10231014]],
    [boss, 'q=cinder-tyrant-26.3-1.2.2.jar', 10231014, [9862301,10231014]],
    [boss, 'q=10231014&q=10267477', 10231014, [10231014,10267477]],
    [boss, 'q=10231014&game=1.21.8&game=26.3', 10231014, [10231014]],
    [boss, 'q=10231014&loader=Fabric&loader=Forge', 10231014, [10231014]],
    [boss, 'q=10231014&heart=equip&heart=craft', 10231014, [10231014]],
    [boss, 'q=10231014&edition=Complete', 10231014, [10231014]],
    [boss, 'q=10231014&loader=Quilt', 10231014, [10231014]],
    [boss, 'q=10231014&game=26.3', 10231014, [10231014]],
    [boss, 'q=10268495', 10268495, [10268495]],
    [workshop, 'q=10268495&edition=Complete&edition=Core', 10268495, [10268495]],
    [workshop, 'q=10268495&edition=Core', 10268495, [10268495]],
    // Both options exist separately on this file. That particular pair does not.
    [art, 'q=10021138&game=1.20.3&loader=Paper', 10021138, [10021138]]
  ];
  for (const [page, fields, anchor, ids] of cases) {
    const url = new URL(page + '?' + fields + '&keep=private#file-' + anchor, origin);
    const ui = open(url);
    try {
      ui.rejected(ids);
      if (page === boss) {
        ui.visit(correct);
        ui.valid(correct, releases.get('10231014').file);
        ui.visit(url);
        ui.rejected(ids);
        counts.restored++;
      }
      ui.form.reset();
      await new Promise(resolve => ui.w.setTimeout(resolve, 5));
      ui.clean();
      assert(!visible(ui.helper()), url.href);
      assert(ui.rows.every(visible), url.href);
      const q = ui.form.elements.namedItem('q');
      q.value = ui.rows[0].id.slice(5);
      q.dispatchEvent(new ui.w.Event('input', {bubbles:true}));
      ui.clean();
      assert.deepEqual(ui.rows.filter(visible), [ui.rows[0]]);
    } finally { ui.w.close(); }
  }
}

(async () => {
  await conflicts();
  compatible();
  console.log(JSON.stringify(counts));
})().catch(err => { console.error(err); process.exitCode = 1; });
