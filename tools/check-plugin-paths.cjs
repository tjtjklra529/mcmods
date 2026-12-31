// The generated project links must agree with the separate, live server chooser.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const base = 'https://mcmods.esmp.app';
const errors = [];
function visit(route, script) {
  const url = new URL(route, base);
  const console = new VirtualConsole().on('jsdomError', e => errors.push(e));
  const w = new JSDOM(read(url.pathname.slice(1)+'index.html'), {
    url: url.href, runScripts: 'outside-only', virtualConsole: console
  }).window;
  w.fetch = w.open = () => { throw Error('Unexpected network request'); };
  const d = w.document;
  for (const asset of ['filter',script]) {
    assert.ok(d.querySelector('script[src^="/assets/'+asset+'.js?v="]'));
    w.eval(read('assets/'+asset+'.js'));
  }
  return {d, w};
}

const catalog = JSON.parse(read('catalog.json')).projects.filter(p => p.kind === 'Server plugin');
const server = visit('/server-plugins/','server-plan');
const data = JSON.parse(server.d.querySelector('[data-server-data]').textContent);
server.w.close();
let checks = 0, parentChecks = 0, jars = 0;
const visible = (el, selector) => [...el.querySelectorAll(selector)].filter(n => !n.closest('[hidden]'));
for (const project of catalog) {
  const local = '/projects/'+project.slug+'/';
  const {w,d} = visit(local,'plugin-paths');
  const form = d.querySelector('[data-filters]');
  const planner = d.querySelector('[data-plugin-planner]');
  const target = id => d.getElementById('file-'+id);
  function filter(game='',loader='',q='',hash='') {
    w.history.replaceState(null,'',local+hash);
    for (const [key,value] of Object.entries({game,loader,q})) {
      const field = form.elements.namedItem(key);
      field.value = value;
      assert.equal(field.value,value);
    }
    form.dispatchEvent(new w.Event('input',{bubbles:true}));
  }
  const route = (game,loader) => base+'/server-plugins/?'+new URLSearchParams({game,loader,plugins:project.slug})+'#setup';
  const pair = (game,server) => data.plans.find(p => p.game === game && p.server === server)
    ?.picks.find(p => +data.jars[p.jar].project === project.id);
  const links = [...d.querySelectorAll('[data-plugin-choice]')];
  let expected = 0;
  for (const plan of data.plans) {
    const pick = pair(plan.game,plan.server);
    if (!pick) continue;
    expected++;
    const url = route(plan.game,plan.server);
    assert.equal(links.filter(a => a.href === url && a.closest('[data-record]') === target(pick.jar)).length,1);
    filter(plan.game,plan.server);
    assert.equal(planner.hidden,false);
    assert.equal(planner.href,url);
    assert.deepEqual(visible(d,'[data-plugin-choice]').map(a => a.href),[url]);
    checks++;
  }
  assert.equal(links.length,expected);
  for (const file of project.files) {
    const row = target(file.id);
    if (file.role === 'Primary') {
      jars++;
      filter('','',String(file.id));
      const options = visible(row,'[data-plugin-choice]');
      if (options.length === 0) assert.ok(planner.hidden && !planner.hasAttribute('href'));
      else if (options.length === 1) assert.equal(planner.href,options[0].href);
      else assert.equal(planner.hash,'#'+row.id);
      continue;
    }
    if (!file.parentId) continue;
    const link = row.querySelector('details a[href*="#file-'+file.parentId+'"]');
    assert.ok(link);
    const parent = target(file.parentId);
    const pairs = n => n.dataset.pairs?.split('|') || n.dataset.game.split('|').flatMap(g =>
      n.dataset.loader.split('|').map(s => g+'~'+s));
    for (const choice of pairs(row)) {
      const [game,loader] = choice.split('~');
      if (!game || !loader) continue;
      filter(game,loader,String(file.id));
      assert.ok(!row.hidden);
      assert.ok(planner.hidden);
      const query = new URL(link.href).searchParams;
      const games = pairs(parent).filter(p => p.startsWith(game+'~'));
      assert.equal(query.get('game'),games.length ? game : null);
      assert.equal(query.get('loader'),(games.length ? games : pairs(parent)).some(p=>p.endsWith('~'+loader)) ? loader : null);
      assert.equal(link.hash,'#file-'+file.parentId);
      assert.ok(!query.has('q'));
      parentChecks++;
    }
  }
  if (project.id===1823067) {
    filter('1.21.7','Paper','','#file-9984337');
    assert.ok(planner.hidden);
    filter('1.21.7','Spigot','','#file-9984337');
    assert.equal(planner.href,route('1.21.7','Spigot'));
    filter('','','Paper 1.21.7');
    assert.equal(planner.href,route('1.21.7','Paper'));
    filter('1.21.7','Paper','Spigot 1.21.7');
    assert.ok(planner.hidden && !planner.hasAttribute('href'));
    filter('1.21.7','Fabric','9979632');
    assert.equal(target(9979632).querySelector('details a[href*="#file-"]').search,'?game=1.21.7');
    filter();
    assert.equal(target(9979632).querySelector('details a[href*="#file-"]').search,'');
    const source = visit(local+'?game=1.21.7&loader=Paper&q=10227150','plugin-paths');
    const parent = source.d.querySelector('#file-10227150 details a[href*="#file-"]');
    assert.equal(parent.href,base+local+'?game=1.21.7&loader=Paper#file-10227148');
    const linked = visit(parent.href,'plugin-paths');
    source.w.close();
    assert.equal(linked.d.querySelector('[data-plugin-planner]').href,route('1.21.7','Paper'));
    linked.w.close();
  }
  w.close();
}

for (const [slug,game,loader,jar,pack,hud,api] of [
  ['cinder-tyrant-server-edition','1.21.7','Paper',10227148,9979366,9979632,6749190],
  ['cinder-tyrant-server-edition','1.21.8','Spigot',9984337,9979366,9979632,7228829],
  ['cinder-tyrant-server-edition','1.20.4','Paper',9983457,9747793],
  ['heedless-horticulture-server-edition','1.20.1','Paper',9751674,9751698],
  ['heedless-horticulture-server-edition','1.20.2','Paper',9751674,10018547],
  ['useful-stuff-server-tools','1.20.1','Paper',10020665,10020415],
  ['useful-stuff-server-tools','1.20.2','Paper',10020665,10021138],
  ['useful-stuff-server-tools','26.1.2','Bukkit',9740555,9855334]
]) {
  const url = '/server-plugins/?'+new URLSearchParams({game,loader,plugins:slug})+'#setup';
  const {w,d} = visit(url,'server-plan');
  const panel = d.querySelector('[data-server-plan]');
  assert.deepEqual(visible(panel,'[data-pick]:checked').map(n=>n.value),[slug]);
  const ids = visible(panel,'a[href*="/download/"]').map(a=>Number(a.pathname.split('/').pop()));
  const files = catalog.find(p=>p.slug===slug).files;
  const outline = hud && files.find(f=>f.id===hud).heartOutlineId;
  if (hud) {
    assert.equal(outline,10735311);
    const artwork = files.find(f=>f.id===outline);
    assert.equal(artwork.role,'Resource pack');
    assert.ok(artwork.gameVersions.includes(game));
  }
  assert.deepEqual(ids,[jar,pack,hud,api,outline].filter(Boolean));
  w.close();
}
assert.deepEqual(errors,[]);
assert.ok(checks>0 && parentChecks>0);
console.log('Server project links checked', {projects:catalog.length,jars,checks,parentChecks});
