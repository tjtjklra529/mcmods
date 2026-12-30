// Local field links, Core compatibility, and the actual player and server checklists.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { JSDOM, VirtualConsole } = require(process.env.MCMODS_JSDOM || 'jsdom');
const { cultivationTip, resolve } = require('../assets/install.js');
const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
const projects = JSON.parse(read('catalog.json')).projects;
const index = new Map(projects.flatMap(p => p.files.map(f => [f.id, f])));
const matrix = JSON.parse(read('tools/workshop-pairs.json'));
const html = read('install/index.html');
const plan = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const wiki = 'https://wiki.mcmods.esmp.app/mods/grand-workshop-cultivation/';
const target = (file, core) => wiki + '?grow=' + file + (core ? '&core=' + core : '') + '#field-plan';
const primary = (id, kind) => projects.find(p => p.id===id).files
  .filter(f => f.role==='Primary' && f.edition===kind).map(f => f.id);
const addon = primary(1700318), complete = primary(1700306,'Complete'), core = primary(1700306,'Core');
const packs = primary(1700495), legacy = primary(1700306);
const report = {links:0, duplicate:0, skipped:0, paired:0, rejected:0, lone:0, bundled:0, packs:0, players:0, servers:0};
const errors = [], events = new VirtualConsole().on('jsdomError', e => errors.push(String(e)));
assert.deepEqual([addon.length,complete.length,core.length,packs.length,legacy.length],[25,87,48,7,9]);
assert.deepEqual(plan.workshopPairs, matrix);

function tip(ids, file, selectedCore=null, pack=null) {
  const got = cultivationTip(plan, ids, pack);
  assert.ok(got, String(file));
  assert.equal(got.file, String(file));
  assert.equal(got.core, selectedCore ? String(selectedCore) : null);
  assert.equal(got.url, target(file, selectedCore));
  assert.equal(got.text.includes('Choose a compatible Core'), addon.includes(file) && !selectedCore);
}
for (const id of addon) {
  tip([id], id);
  report.lone++;
  for (const base of core) {
    if (matrix[id].includes(base)) {
      tip(new Set([id, String(id), base]), id, base);
      report.paired++;
    } else {
      assert.equal(cultivationTip(plan,[id,base]), null);
      report.rejected++;
    }
  }
}
for (const id of complete) {
  tip([id,id],id);
  for (const other of [...core,...addon,...legacy,...complete]) {
    if (id!==other) assert.equal(cultivationTip(plan,[id,other]),null);
  }
  report.bundled++;
}
for (const pack of plan.atelier) {
  assert.ok(packs.includes(pack.id));
  tip(pack.files,pack.id,null,pack.id);
  for (const other of plan.atelier) {
    if (pack.id!==other.id) assert.equal(cultivationTip(plan,pack.files,other.id),null);
  }
  report.packs++;
}
for (const id of [...core,...packs,...legacy]) assert.equal(cultivationTip(plan,[id]),null);
for (const picks of [[9975842,9983898],[9127740,9127724,9861917],[9127740,9975842],[9127740,8909449]]) {
  assert.equal(cultivationTip(plan,picks),null);
}
tip([9127740,9127724,9078180],9127740,9127724);
tip([9975842,9858853],9975842,9858853);

function page(route, ids, duplicate=false) {
  const { window } = new JSDOM(read(route+'/index.html'));
  const doc = window.document;
  let count=0;
  for (const id of ids) {
    const row=doc.getElementById('file-'+id);
    const links=row.querySelectorAll('a[href*="?grow="]');
    if (![...addon,...complete,...packs].includes(id)) {
      assert.equal(links.length,0);
      report.skipped++;
      continue;
    }
    assert.equal(links.length,1,route+' #'+id);
    const file=index.get(id), link=links[0];
    const pair=[...file.gameVersions,...file.loaders].join('|');
    let base=null;
    if (addon.includes(id)) {
      base = id===9975842 ? 9858853 : plan.rows[pair]['grand-workshop-core'];
      assert.ok(matrix[id].includes(base));
      assert.ok(link.textContent.includes('#'+base));
    }
    assert.equal(link.href,target(id,base));
    assert.ok(link.closest('.cultivation-plan'));
    assert.equal(link.closest('details,[hidden]'),null);
    assert.ok([...row.querySelectorAll('a.button')].some(a=>a.href===file.downloadUrl));
    if (duplicate) report.duplicate++;
    else report.links++;
    count++;
  }
  assert.equal(doc.querySelectorAll('a[href*="?grow="]').length,count);
  window.close();
}
for(const p of projects.filter(p=>[1700318,1700306,1700495].includes(p.id))) {
  page('projects/'+p.slug,p.files.map(f=>f.id));
}
page('collections',JSON.parse(read('tools/collection-builds.json')).builds.map(f=>f.id),true);

async function checklists() {
  const settle=()=>new Promise(done=>setImmediate(done));
  for (const [pair, choices] of Object.entries(plan.rows)) {
    for (const mods of ['grand-workshop-cultivation','grand-workshop-complete']) {
      if (!choices[mods]) continue;
      const file=choices[mods], base=addon.includes(file)?choices['grand-workshop-core']:null;
      tip(resolve(plan,pair,[mods]).mods.map(m=>m.id),file,base);
      const [game,loader]=pair.split('|');
      const url='https://mcmods.esmp.app/install/?'+new URLSearchParams({game,loader,mods});
      const {window:w}=new JSDOM(html,{url,runScripts:'outside-only',virtualConsole:events});
      Object.assign(w,{File,Blob,TextDecoder,DecompressionStream});
      w.eval(read('assets/profile-archive.js'));
      w.eval(read('assets/install.js'));
      const field = () => [...w.document.querySelectorAll('[data-cultivation-file] a')].map(a=>a.href);
      const $=n=>w.document.getElementById(n);
      const guide = new URL(target(file,base));
      guide.searchParams.set('mc',game);
      guide.searchParams.set('loader',loader);
      if (!base) guide.searchParams.set('edition','Complete');
      assert.deepEqual(field(),[guide.href]);
      $('copy-list').click();await settle();
      const lines=$('copy-fallback').value.split('\n').filter(l=>l.includes('?grow='));
      assert.deepEqual(lines,['Field planner · '+guide.href]);
      report.players++;
      $('host').click();
      assert.deepEqual(field(),[]);
      $('copy-list').click();await settle();
      assert.ok(!$('copy-fallback').value.includes('?grow='));
      report.servers++;
      w.close();
    }
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(report,{links:119,duplicate:61,skipped:120,paired:54,rejected:1146,
    lone:25,bundled:87,packs:7,players:44,servers:44});
  console.log(JSON.stringify(report));
}
checklists().catch(e=>{console.error(e);process.exitCode=1;});
