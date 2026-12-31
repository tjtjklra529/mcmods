// Paste actual links from the public wiki buttons on the home and project searches.
// The catalog supplies the expected download URL independently of the search code.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const site = 'https://mcmods.esmp.app/', wiki = 'https://wiki.mcmods.esmp.app/mods/';
const projects = JSON.parse(read('catalog.json')).projects;
const files = new Map(projects.flatMap(p => p.files.map(f => [String(f.id),{p,f}])));
const errors = [], vc = new VirtualConsole().on('jsdomError', e => errors.push(e.message));
const stats = {projects:0, releases:0, links:0, crossProject:0, home:0, owner:0, replay:0, rejected:0, keys:{}};
const keys = ['file','ctFile','reward','hearth','grow','porter','lampFile','gateFile','pack','mining','oldpack'];
const visible = el => !el.closest('[hidden]');
function open(route = '') {
  const {window:w} = new JSDOM(read(route+'index.html'),{url:site+route,runScripts:'outside-only',virtualConsole:vc});
  const d = w.document, form = d.querySelector('[data-filters]');
  for (const script of d.querySelectorAll('script[defer][src]')) {
    const name = new URL(script.src).pathname.slice(1);
    if (name !== 'assets/release-check.js') w.eval(read(name));
    if (name === 'assets/filter.js') break;
  }
  const fixed = [...d.querySelectorAll('[data-record],[data-pack-match]')];
  function enter(q, replay = false) {
    if (replay) {
      w.history.replaceState(null,'','?'+new URLSearchParams({q}));
      w.dispatchEvent(new w.PopStateEvent('popstate'));
      stats.replay++;
    } else {
      form.elements.q.value = q;
      form.elements.q.dispatchEvent(new w.Event('input',{bubbles:true}));
    }
    assert.deepEqual(errors, [], q);
    return [...fixed,...d.querySelectorAll('[data-file-match]')].filter(visible);
  }
  function check(href,id,replay=false) {
    const results = enter(href,replay), msg = route+' '+href;
    assert.deepEqual(results.map(r=>r.dataset.fileMatch || r.id.slice(5)),id?[id]:[],msg);
    if (!id) { stats.rejected++; return; }
    const {p,f} = files.get(id);
    const row = results[0];
    assert.equal(row.querySelector('a.button[href]').href, f.downloadUrl, msg);
    if (route) { stats.owner++; return; }
    const target = new URL(row.querySelector('a:not(.button)').href);
    assert.equal(target.origin+target.pathname,site+'projects/'+p.slug+'/',msg);
    assert.equal(target.hash,'#file-'+id,msg);
    const query = new URL(href).searchParams;
    for (const [source,key] of [['mc','game'],['loader','loader'],['edition','edition']]) {
      if (!query.has(source)) continue;
      if(source==='edition' && query.get(source)==='standalone') {
        assert.equal(p.slug,'grand-workshop-signalworks');
        assert.equal(query.get('lampFile'),id);
        assert(!target.searchParams.has('edition'),msg);
        continue;
      }
      const expected = source==='mc' && query.get(source)==='1.5' ? '1.5.0' : query.get(source);
      assert.equal(target.searchParams.get(key),expected,msg);
    }
    stats.home++;
  }
  return {d,enter,check,close:()=>w.close()};
}
const home = open();
// These sections on the wiki identify a release even without a query string.
const chapters = new Map([
  ['10231014','cinder'], ['9861917','workshop-core'], ['9971294','atelier-profile'],
  ['9974713','cultivation'], ['9985017','passageways'], ['9984923','signalworks'],
  ['9129177','praseodymium']
]);
const releases = new Set();
for (const project of projects) {
  const page = open('projects/'+project.slug+'/');
  const links = new Map();
  function add(a,id) {
    if (!a.href.startsWith(wiki)) return;
    const params = new URL(a.href).searchParams;
    const key = keys.find(k => params.get(k)===id);
    if (!key || links.has(a.href)) return;
    links.set(a.href,id);
    stats.keys[key] = (stats.keys[key] || 0)+1;
    if (a.pathname !== '/mods/'+project.slug+'/') stats.crossProject++;
  }
  for (const a of page.d.querySelectorAll('li.file a[href^="'+wiki+'"]')) add(a,a.closest('li.file').id.slice(5));
  for (const f of project.files) {
    if (f.role !== 'Primary' && project.slug !== 'cinder-tyrant-server-edition') continue;
    const id = String(f.id);
    page.enter(id);
    for (const a of page.d.querySelectorAll('.project-head a[href^="'+wiki+'"]')) if (visible(a)) add(a,id);
  }
  if (links.size) stats.projects++;
  for (const [href,id] of links) {
    home.check(href,id);
    page.check(href,id);
    releases.add(id);
    stats.links++;
  }
  for (const [id,prefix] of chapters) {
    if (files.get(id).p.slug !== project.slug) continue;
    const url = wiki+project.slug+'/#'+prefix+'-'+id;
    home.check(url,id);
    page.check(url,id);
  }
  page.close();
}
stats.chapters = chapters.size;
stats.releases = releases.size;
for (const key of keys.filter(k=>k!=='reward')) assert(stats.keys[key]>0,key);
assert(stats.crossProject >= 415 && stats.releases >= 468 && stats.links >= 1087);
home.check(wiki+'cinder-tyrant/?mc=1.5&loader=Legacy+Fabric&file=9578476','9578476');
const setup = wiki+'useful-stuff-survival-tools/?mc=26.1.2&loader=Forge';
const cards = home.enter(setup);
assert.equal(cards.length,1,setup);
const browse = new URL(cards[0].querySelector('[data-project-files]').href);
assert.equal(browse.pathname,'/projects/useful-stuff-tjtjklra529/');
assert.equal(browse.searchParams.get('game'),'26.1.2');
assert.equal(browse.searchParams.get('loader'),'Forge');
const tools = open('projects/useful-stuff-tjtjklra529/');
for (const [loader,id] of [['Forge','9740687'],['Quilt','9740320'],['NeoForge','9738575']]) {
  const link = setup.replace('Forge',loader);
  const pack = String(files.get(id).f.optionalMagnetRecipeId);
  assert.equal(files.get(pack).f.role,'Data pack');
  const found = tools.enter(link);
  assert.deepEqual(found.map(r=>r.id.slice(5)),[id,pack],link);
  for (const row of found) {
    const file = files.get(row.id.slice(5)).f;
    assert.equal(row.querySelector('a.button[href]').href,file.downloadUrl,link);
  }
  stats.owner++;
  tools.check(link+'&file='+id,id);
  home.check(link+'&file='+id,id);
  tools.check(link+'&file='+pack);
  tools.check(link+'&file='+id+'&file='+id);
  tools.check(link+'&file='+(loader==='Forge'?'9740320':'9740687'));
}
tools.close();
const server = open('projects/cinder-tyrant-server-edition/');
for (const view of [home, server]) {
  const rows = view.enter(wiki+'cinder-tyrant-server-hud-and-resources/?mc=1.21.7#install-on-minecraft-1-21-7',true);
  assert.deepEqual(rows.map(row=>Number(row.dataset.fileMatch || row.id.slice(5))).sort(),[10735311,9979366,9979632]);
  view.check(wiki+'cinder-tyrant-server-edition/?reward=9984337&mc=1.21.7&platform=Spigot#your-rewards','9984337');
}
const exact = wiki+'cinder-tyrant-server-edition/?mc=1.21.7&loader=Spigot&file=9984337&reward=9984337#dodge-map';
const mod = wiki+'cinder-tyrant/?mc=1.21.8&loader=Fabric&file=10231014';
for (const view of [home,server]) {
  view.check(exact,'9984337',true);
  for (const bad of [exact.replace('mc=1.21.7','mc=1.20.1'),exact.replace('reward=9984337','reward=10231014'),
    exact.replace('loader=Spigot','loader=Spigot&loader=Paper'),exact.replace('loader=Spigot','loader=Forge'),
    exact.replace('file=9984337','file=9984337&file=9984337'),exact.replace('reward=','unknown='),
    exact.replace('.app/', '.app.invalid/'),exact.replace('wiki.', 'other@wiki.'),exact.replace('server-edition','wrong'),
    exact.replace('9984337','999999999'),exact+' Fabric']) view.check(bad);
  view.check(exact,'9984337');
}
server.check(mod);
home.check(mod,'10231014',true);
home.check(mod.replace('cinder-tyrant','carry-quarry'));
home.check(mod.replace('file=', 'hearth='));
home.check(mod+'#cinder-10255074');
home.check(mod+'&file=9860852',null,true);
home.check(wiki+'grand-workshop-cultivation/?grow=10259178&core=10231014#field-plan');
server.close();
home.close();
console.log(JSON.stringify(stats));
