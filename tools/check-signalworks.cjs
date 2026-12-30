// Local Signalworks links, Core compatibility, and the actual player and server checklists.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { JSDOM, VirtualConsole } = require(process.env.MCMODS_JSDOM || 'jsdom');
const { signalworksTip, resolve } = require('../assets/install.js');
const read = f => fs.readFileSync(path.resolve(__dirname, '..', f), 'utf8');
const projects = JSON.parse(read('catalog.json')).projects;
const index = new Map(projects.flatMap(p => p.files.map(f => [f.id, f])));
const matrix = JSON.parse(read('tools/workshop-pairs.json'));
const html = read('install/index.html');
const plan = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const wiki = 'https://wiki.mcmods.esmp.app/mods/grand-workshop-signalworks/';
function target(id,selectedCore=null) {
  const f = index.get(id);
  const params = new URLSearchParams(packs.includes(id)?{lampFile:id}:{lampFile:id,mc:f.gameVersions[0],loader:f.loaders[0]});
  if (f.edition==='Complete') params.set('edition','Complete');
  if (selectedCore) params.set('lampCore',selectedCore);
  return wiki+'?'+params+'#lamp-bench';
}
const pins = JSON.parse(read('tools/lamp-profiles.json'));
const primary = (id, kind) => projects.find(p => p.id===id).files
  .filter(f => f.role==='Primary' && f.edition===kind).map(f => f.id);
const addon = primary(1700328), complete = primary(1700306,'Complete'), core = primary(1700306,'Core');
const packs = primary(1700495), legacy = primary(1700306);
const report = {links:0, duplicate:0, skipped:0, paired:0, rejected:0, lone:0, bundled:0, packs:0, players:0, servers:0};
const errors = [], events = new VirtualConsole().on('jsdomError', e => errors.push(String(e)));
assert.deepEqual([addon.length,complete.length,core.length,packs.length,legacy.length],[22,87,48,7,9]);
assert.deepEqual(plan.workshopPairs, matrix);
assert.deepEqual(plan.lampPatterns,[10249208,10265931,10266772,10268003,10268495,10269135,10269615,10705756,10705772,10707256,10717761,10717763,10722646,10729746,10729747,10730380,10730384,10730382]);
assert.deepEqual(new Set(Object.keys(pins).map(Number)),new Set([...addon,...complete,...packs]));
assert.equal(Object.values(pins).filter(p=>p.unprotected).length,25);

function tip(ids, file, selectedCore=null, pack=null) {
  const got = signalworksTip(plan, ids, pack);
  assert.ok(got, String(file));
  assert.equal(got.file, String(file));
  assert.equal(got.core, selectedCore ? String(selectedCore) : null);
  assert.equal(got.url, target(file, selectedCore));
  const provider = selectedCore || (pack ? plan.atelier.find(p=>p.id===pack).files.find(id=>complete.includes(id)) : file);
  const warning = plan.recycling[provider]==='unprotected';
  assert.equal(got.unprotected,warning);
  assert.equal(got.shaped,pins[file].mode==='shaped');
  if (selectedCore || !addon.includes(file)) {
    assert.equal(got.text.includes('Eight lamps share'),!got.shaped);
    assert.equal(got.text.includes('own crafting pattern'),got.shaped);
  }
  assert.equal(got.text.includes('Put named'),warning);
  if (!addon.includes(file)) assert.equal(Boolean(pins[file].unprotected),warning);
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
      assert.equal(signalworksTip(plan,[id,base]), null);
      report.rejected++;
    }
  }
}
for (const id of complete) {
  tip([id,id],id);
  for (const other of [...core,...addon,...legacy,...complete]) {
    if (id!==other) assert.equal(signalworksTip(plan,[id,other]),null);
  }
  report.bundled++;
}
for (const pack of plan.atelier) {
  assert.ok(packs.includes(pack.id));
  tip(pack.files,pack.id,null,pack.id);
  for (const other of plan.atelier) {
    if (pack.id!==other.id) assert.equal(signalworksTip(plan,pack.files,other.id),null);
  }
  report.packs++;
}
for (const id of [...core,...packs,...legacy]) assert.equal(signalworksTip(plan,[id]),null);
for (const picks of [[9364813,9127308],[9127808,9127724,9861917],[9127808,9862213],[9127808,8909449]]) {
  assert.equal(signalworksTip(plan,picks),null);
}
tip([9127808,9127724,9078180],9127808,9127724);
tip([9364813,9364761],9364813,9364761);

function page(route, ids, duplicate=false) {
  const { window } = new JSDOM(read(route+'/index.html'));
  const doc = window.document;
  let count=0;
  for (const id of ids) {
    const row=doc.getElementById('file-'+id);
    const links=row.querySelectorAll('a[href*="?lampFile="]');
    if (![...addon,...complete,...packs].includes(id)) {
      assert.equal(links.length,0);
      report.skipped++;
      continue;
    }
    assert.equal(links.length,1,route+' #'+id);
    const file=index.get(id), link=links[0];
    assert.equal(link.href,target(id));
    assert.equal(link.textContent,'Plan Signalworks lamps and materials');
    assert.equal(link.parentElement.textContent.includes('Put named'),Boolean(pins[id].unprotected));
    assert.equal(pins[id].channel||'Release',file.channel);
    assert.ok(link.closest('.lamp-plan'));
    assert.equal(link.closest('details,[hidden]'),null);
    assert.ok([...row.querySelectorAll('a.button')].some(a=>a.href===file.downloadUrl));
    if (duplicate) report.duplicate++;
    else report.links++;
    count++;
  }
  assert.equal(doc.querySelectorAll('a[href*="?lampFile="]').length,count);
  window.close();
}
for(const p of projects.filter(p=>[1700328,1700306,1700495].includes(p.id))) {
  page('projects/'+p.slug,p.files.map(f=>f.id));
}
page('collections',JSON.parse(read('tools/collection-builds.json')).builds.map(f=>f.id),true);

async function checklists() {
  const settle=()=>new Promise(done=>setImmediate(done));
  for (const [pair, choices] of Object.entries(plan.rows)) {
    for (const mods of ['grand-workshop-signalworks','grand-workshop-complete']) {
      if (!choices[mods]) continue;
      const file=choices[mods], base=addon.includes(file)?choices['grand-workshop-core']:null;
      tip(resolve(plan,pair,[mods]).mods.map(m=>m.id),file,base);
      const [game,loader]=pair.split('|');
      const url='https://mcmods.esmp.app/install/?'+new URLSearchParams({game,loader,mods});
      const {window:w}=new JSDOM(html,{url,runScripts:'outside-only',virtualConsole:events});
      Object.assign(w,{File,Blob,TextDecoder,DecompressionStream});
      w.eval(read('assets/profile-archive.js'));
      w.eval(read('assets/install.js'));
      const field = () => [...w.document.querySelectorAll('[data-signalworks-file] a')].map(a=>a.href);
      const $=n=>w.document.getElementById(n);
      assert.deepEqual(field(),[target(file,base)]);
      $('copy-list').click();await settle();
      const lines=$('copy-fallback').value.split('\n').filter(l=>l.includes('?lampFile='));
      assert.deepEqual(lines,['Lamp planner · '+target(file,base)]);
      report.players++;
      $('host').click();
      assert.deepEqual(field(),[]);
      $('copy-list').click();await settle();
      assert.ok(!$('copy-fallback').value.includes('?lampFile='));
      report.servers++;
      w.close();
    }
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(report,{links:116,duplicate:61,skipped:119,paired:51,rejected:1005,
    lone:22,bundled:87,packs:7,players:41,servers:41});
  console.log(JSON.stringify(report));
}
checklists().catch(e=>{console.error(e);process.exitCode=1;});
