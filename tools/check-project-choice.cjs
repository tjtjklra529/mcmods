// Run node tools/check-project-choice.cjs [download root] [optional wiki dist] with jsdom.
// Local fixtures only. No navigation, external scripts, or downloads.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.argv[2] || process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..'));
const wiki = process.argv[3] || process.env.MCMODS_WIKI_SNAPSHOT;
const read = (file, dir = root) => fs.readFileSync(path.resolve(dir, file), 'utf8');
const errors = [];
const vc = new VirtualConsole().on('jsdomError', e => errors.push(String(e)));
const site = 'https://mcmods.esmp.app';
const guide = 'https://wiki.mcmods.esmp.app';
const code = read('assets/filter.js');
const totals = {choices:0, noPin:0, resets:0, supported:0, wikiRows:0, wikiVisits:0, earlier:0, hearth:0};
const pages = {
  'carry-quarry': [9306071,9860852],
  'cinder-tyrant': [9564570,10231014,9578476],
  'cinder-tyrant-server-edition': [9747605,9854535,10227676,9982465],
  'grand-workshop': [8909908,10269615,9969187,10722646,10018879,10729746,9968887,10729747,9969126,10730380,9977827,10730384,9968893,10730382]
};

function open(route, dir, url) {
  return new JSDOM(read(route + 'index.html', dir),
    {url, runScripts:'outside-only', virtualConsole:vc}).window;
}

async function project(slug, cases) {
  const installation = 'projects/' + slug + '/';
  const page = 'mods/' + slug + '/';
  const destination = guide + '/' + page;
  const workshop = slug === 'grand-workshop';
  const server = slug === 'cinder-tyrant-server-edition';
  const w = open(installation, root, site + '/' + installation + '?q=' + cases[0]);
  const d = w.document;
  const header = d.querySelector('.project-head .action-set a[href^="' + guide + '/mods/"]');
  const form = d.querySelector('[data-filters]');
  const row = id => d.getElementById('file-' + id);
  const supported = [...d.querySelectorAll('[data-record][data-role="Primary"]')]
    .filter(r => !workshop || r.dataset.edition === 'Complete');
  totals.supported += supported.length;
  assert.equal(header.href,destination);
  w.eval(code);
  let reader, table;
  if (wiki) {
    reader = open(page, wiki, destination);
    table = new Map(JSON.parse(reader.document.getElementById('plan-files').textContent).releases.map(r => [r[0],r]));
    assert.equal(supported.length,table.size,slug);
    for (const r of supported) {
      const match = table.get(Number(r.id.slice(5)));
      assert(match, r.id);
      assert.deepEqual(r.dataset.game.split('|').sort(),match[1].slice().sort(),r.id);
      assert.deepEqual(r.dataset.loader.split('|').sort(),match[2].slice().sort(),r.id);
      totals.wikiRows++;
    }
    reader.matchMedia = () => ({matches:false,addEventListener(){}});
    reader.eval(read('assets/wiki.js',wiki));
    reader.eval(read('assets/plan-file.js',wiki));
  }
  function choose(q='',game='',loader='') {
    for (const [k,v] of Object.entries({q:String(q),game,loader})) {
      const control = form.elements.namedItem(k);
      control.value = v;
      assert.equal(control.value,v,slug + ' ' + k);
    }
    form.dispatchEvent(new w.Event('input',{bubbles:true}));
  }
  function anchor(id) {
    w.history.replaceState(null,'',id ? '#file-'+id : '#files');
    w.dispatchEvent(new w.Event('hashchange'));
  }
  function noPin() {
    assert(!new URL(header.href).searchParams.has('file'),header.href);
    totals.noPin++;
  }
  function verify(id,game,loader) {
    const item = row(id);
    assert(!item.hidden,id);
    const params = new URLSearchParams({mc:game || item.dataset.game});
    if (loader || !item.dataset.loader.includes('|')) params.set('loader',loader || item.dataset.loader);
    if (workshop) params.set('edition','Complete');
    params.set('file',id);
    assert.equal(header.href,destination + '?' + params);
    totals.choices++;
    if (!reader) return;
    reader.history.replaceState(null,'',header.href);
    reader.dispatchEvent(new reader.Event('popstate'));
    const card = reader.document.querySelector('.release-results');
    assert.equal(card.dataset.planFile,String(id),header.href);
    const action = card.querySelector('[data-plan-id] a');
    assert.equal(new URL(action.href).pathname.split('/').pop(),String(id));
    const back = new URL(reader.document.querySelector('.guide-actions a.download-link').href);
    assert.equal(back.origin + back.pathname,site + '/' + installation);
    assert.equal(back.searchParams.get('q'),String(id));
    assert.equal(back.hash,'#file-'+id);
    if (!table.get(id)[3].length) {
      assert.match(card.querySelector('[data-plan-id]').textContent,/Earlier file/);
      totals.earlier++;
    }
    totals.wikiVisits++;
  }

  verify(cases[0]);
  if (!server) assert(d.querySelector('.project-head [data-installer]').hidden,'earlier file checklist');
  choose();
  assert.equal(header.href,destination);
  anchor(cases[0]);
  verify(cases[0]);
  anchor(null);
  assert.equal(header.href,destination);
  for (const id of cases.slice(1)) {
    const item = row(id);
    choose('#'+id);
    const games = item.dataset.game.split('|');
    if (games.length > 1) noPin();
    else verify(id);
    if (server) {
      for (const game of games) {
        choose(String(id),game);
        verify(id,game);
        if (item.dataset.loader.includes('|')) {
          choose(String(id),game,'CraftBukkit');
          verify(id,game,'CraftBukkit');
        }
      }
    }
  }
  choose(cases[0],row(cases[1]).dataset.game.split('|')[0],'NeoForge');
  noPin();
  choose();
  const extra = d.querySelector('[data-record]:not([data-role="Primary"])');
  assert(extra);
  choose(extra.id.slice(5));
  noPin();
  if (workshop) {
    for (const id of [10226483,8909449]) {
      choose(id);
      assert(!row(id).hidden);
      noPin();
    }
  }
  choose(cases[0]);
  verify(cases[0]);
  form.reset();
  await new Promise(resolve => w.setTimeout(resolve,5));
  assert.equal(header.href,destination);
  totals.resets++;
  w.close();
  reader?.close();
}

// Hearthworks uses a distinct installation chapter. Compare each header to the public catalog.
function collectionHeaders() {
  const {projects} = JSON.parse(read('catalog.json'));
  for (const slug of ['grand-workshop-hearthworks','grand-workshop-cultivation']) {
    const hearth = slug === 'grand-workshop-hearthworks';
    const files = projects.find(p => p.slug === slug).files;
    const route = 'projects/' + slug + '/';
    const w = open(route, root, site + '/' + route);
    const header = w.document.querySelector('.project-head .action-set a[href^="' + guide + '/mods/"]');
    const destination = guide + '/mods/' + slug + '/';
    const input = w.document.querySelector('[data-filters] [name=q]');
    w.eval(code);
    function search(q) {
      input.value = q;
      input.dispatchEvent(new w.Event('input',{bubbles:true}));
    }
    for (const file of hearth ? files : [files.find(f => f.role === 'Primary')]) {
      search(file.id);
      assert(!w.document.getElementById('file-' + file.id).hidden,file.id);
      if (hearth && file.role === 'Primary') {
        assert.equal(file.gameVersions.length,1);
        assert.equal(file.loaders.length,1);
        const q = new URLSearchParams({mc:file.gameVersions[0],loader:file.loaders[0],hearth:file.id});
        assert.equal(header.href,destination + '?' + q + '#installation-and-edition',file.id);
        totals.hearth++;
      } else {
        const target = new URL(header.href);
        assert(!target.hash && !target.searchParams.has('hearth') && !target.searchParams.has('file'),file.id);
        totals.noPin++;
      }
    }
    search('');
    assert.equal(header.href,destination);
    w.close();
  }
  assert.equal(totals.hearth,40);
}

(async () => {
  for (const [slug, ids] of Object.entries(pages)) await project(slug, ids);
  collectionHeaders();
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(totals));
})().catch(err => {console.error(err); process.exitCode = 1;});
