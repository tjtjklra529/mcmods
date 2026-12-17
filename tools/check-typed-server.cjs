'use strict';
// A version typed in the release finder must lead to the same server setup as the menus.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const page = read('server-plugins/index.html');
const filter = read('assets/filter.js'), server = read('assets/server-plan.js');
const base = 'https://mcmods.esmp.app/server-plugins/';
const errors = [];
const slug = 'cinder-tyrant-server-edition';
const oldFile = 'https://www.curseforge.com/minecraft/bukkit-plugins/' + slug + '/files/9747781';
const pair = {game:'1.21.1',loader:'Paper'};
const records = new Map();
for (const project of JSON.parse(read('catalog.json')).projects) {
  if (project.kind !== 'Server plugin') continue;
  for (const f of project.files) {
    if (f.role !== 'Primary' || !f.filename.endsWith('.jar') || f.channel !== 'Release') continue;
    const platforms = f.testedPlatforms ?? f.gameVersions.flatMap(g => f.loaders.map(l => [g, l]));
    for (const [game, loader] of platforms) {
      const key = game + '~' + loader;
      if (!records.has(key)) records.set(key, new Map());
      const files = records.get(key);
      const old = files.get(project.slug);
      if (!old || Date.parse(f.date) > Date.parse(old.date)) files.set(project.slug, f);
    }
  }
}

function open(params) {
  const console = new VirtualConsole().on('jsdomError', e => errors.push(e));
  const {window:w} = new JSDOM(page, {url:base+'?'+new URLSearchParams(params)+'#setup',
    runScripts:'outside-only',virtualConsole:console});
  w.fetch = w.open = () => errors.push('Unexpected request');
  const d = w.document;
  const panel = d.querySelector('[data-server-plan]');
  const form = d.querySelector('[data-filters]');
  const control = key => form.elements.namedItem(key);
  const el = key => panel.querySelector('[data-'+key+']');
  function set(key,value) {
    control(key).value = value;
    assert.equal(control(key).value,value);
    control(key).dispatchEvent(new w.Event(key==='q'?'input':'change',{bubbles:true}));
  }
  function picked() {
    return [...panel.querySelectorAll('[data-pick]:checked')].map(el => el.value);
  }
  function shown(game,loader,only) {
    const key = game+'~'+loader;
    const files = records.get(key);
    const expected = only || [...files.keys()];
    assert.equal(el('selection').hidden,false,key);
    assert.deepEqual(picked().sort(),[...expected].sort(),key);
    assert.equal(el('plan-title').textContent,loader+' · Minecraft '+game);
    if (!expected.length) {
      assert.equal(el('copy-plan').disabled,true);
      assert.equal(el('plan-link').value,'');
      return;
    }
    const share = new URL(el('plan-link').value);
    assert.equal(share.origin+share.pathname+share.hash,base+'#setup');
    assert.deepEqual([...share.searchParams.keys()].sort(),['game','loader','plugins']);
    assert.equal(share.searchParams.get('game'),game);
    assert.equal(share.searchParams.get('loader'),loader);
    assert.deepEqual(share.searchParams.get('plugins').split(',').sort(),[...expected].sort());
    for (const project of expected) {
      const f = files.get(project);
      assert.ok(!d.getElementById('file-'+f.id).hidden,f.filename);
      assert.ok(el('plan-list').value.includes(f.downloadUrl),f.filename);
    }
  }
  function hidden() {
    assert.equal(el('selection').hidden,true);
    assert.equal(el('plan-link').value,'');
    assert.equal(el('plan-list').value,'');
    assert.equal(panel.querySelectorAll('[data-jar]').length,0);
  }
  function ids() {
    return [...d.querySelectorAll('[data-record]:not([hidden])')].map(x => +x.id.slice(5));
  }
  w.eval(filter);
  w.eval(server);
  return {w,d,form,control,el,set,picked,shown,hidden,ids};
}

const pause = () => new Promise(resolve => setTimeout(resolve,15));
async function go(w,direction) {
  const pop = new Promise((resolve,reject) => {
    const timeout = setTimeout(() => reject(new Error('Missing '+direction+' transition')),3000);
    w.addEventListener('popstate',() => {clearTimeout(timeout); resolve();},{once:true});
  });
  w.history[direction]();
  await pop;
  await pause();
}

async function run() {
  const {w,d,set,form,control,el,shown,hidden,ids,picked} = open({q:'Paper 1.21.1'});
  shown(pair.game,pair.loader);
  assert.equal(picked().length,3);
  assert.equal(control('game').value,'');
  assert.equal(control('loader').value,'');
  const scripted = () => new URL(w.location.href).searchParams;
  // Simulate an in-page navigation and a new pair attached to the next entry.
  panelPick(slug).click();
  function panelPick(key) { return d.querySelector('[data-pick][value="'+key+'"]'); }
  const first = picked();
  w.history.pushState(null,'',w.location.search+'#file-9747781');
  set('q','Spigot 1.21.1');
  shown(pair.game,'Spigot');
  assert.ok(!scripted().has('plugins'));
  panelPick(first[0]).click();
  const next = picked();
  await go(w,'back');
  shown(pair.game,'Paper',first);
  assert.equal(control('q').value,'Paper 1.21.1');
  await go(w,'forward');
  shown(pair.game,'Spigot',next);
  assert.equal(control('q').value,'Spigot 1.21.1');
  control('q').value = '';
  w.dispatchEvent(new w.PageTransitionEvent('pageshow',{persisted:true}));
  await pause();
  shown(pair.game,'Spigot',next);
  assert.equal(control('q').value,'Spigot 1.21.1');

  set('q','Heedless MC1.21.1 Spigot');
  hidden();
  assert.ok(ids().length > 0);
  el('choices').querySelector('button').click();
  assert.equal(control('q').value,'');
  assert.equal(scripted().get('game'),pair.game);
  assert.equal(scripted().get('loader'),'Spigot');
  assert.equal(d.activeElement,el('pick'));
  shown(pair.game,'Spigot',next);
  set('q','Paper 1.21.1');
  hidden();
  assert.deepEqual(ids(),[]);
  assert.equal(el('choices').childElementCount,0);
  set('q','');
  shown(pair.game,'Spigot',next);
  set('loader','Paper');
  shown(pair.game,'Paper');
  for (const q of [oldFile,oldFile.replace('/files/','/download/'),'#9747781','cinder-tyrant-server-0.0.1-mc1.21.1.jar']) {
    set('q',q);
    hidden();
    assert.deepEqual(ids(),[9747781]);
  }
  set('q','Cinder Tyrant');
  hidden();
  assert.ok(ids().includes(9747781));
  assert.ok(!ids().includes(9751674));
  set('q','');
  shown(pair.game,'Paper');

  form.reset();
  await pause();
  hidden();
  assert.equal(w.location.search,'');
  set('game',pair.game);
  set('q','paper');
  shown(pair.game,'Paper');
  set('game','');
  hidden();
  assert.ok(el('choices').querySelector('a').href.includes('loader=Paper'));
  set('q','1.21.1');
  set('loader','Paper');
  shown(pair.game,'Paper');
  set('loader','');
  for (const q of ['Craft Bukkit 26.1.2','Paper 1.21.2','Forge 1.21.1','Paper Spigot 1.21.1','Paper 1.21.1 1.21']) {
    set('q',q);
    hidden();
    assert.deepEqual(ids(),[]);
    if (q.startsWith('Craft')) assert.match(el('choices').querySelector('a').href,/loader=Bukkit/);
  }
  let tests = 0;
  for (const key of records.keys()) {
    const [game,loader] = key.split('~');
    set('q',loader.replace('CraftBukkit','craft-bukkit')+' Minecraft '+game);
    shown(game,loader);
    tests++;
  }
  w.close();

  for (const plugins of [slug,'','removed-plugin']) {
    const view = open({q:'paper 1.21.1',plugins});
    view.shown(pair.game,'Paper',plugins===slug ? [slug] : []);
    if (plugins==='removed-plugin') assert.match(view.el('plan-status').textContent,/unavailable/);
    view.w.close();
  }
  assert.deepEqual(errors,[]);
  console.log('Typed server setup passed for '+tests+' published pairs, menu combinations, file history, conflicting terms, shared subsets, reset and back/forward.');
}
run().catch(err => {console.error(err); process.exitCode = 1;});
