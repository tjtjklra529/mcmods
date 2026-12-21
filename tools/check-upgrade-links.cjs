// Check archived rows against the planner, the original public metadata and the live filter script.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname, '..'));
const read = file => fs.readFileSync(path.resolve(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const base = 'https://mcmods.esmp.app';
const data = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const catalog = json('catalog.json').projects;
const files = new Map(catalog.flatMap(project => project.files.map(f => [f.id, {project,f}])));
const pins = json('tools/previous-files.json'), hashes = json('tools/release-digests.json');
const pairs = json('tools/workshop-pairs.json');
const script = read('assets/filter.js');
const all = (root, selector) => [...root.querySelectorAll(selector)];
const reports = new Map(), goals = new Map();
const counts = {archived:0, noEdition:0, existing:0, links:0, Release:0, Beta:0, Alpha:0,
  newlyEquippable:0, mismatchedCore:0, updateAddons:0, collectionRows:0, visibleTargets:0};
const custom = new Set([9424088,9563234,9563255,9563258,9563281,9563460,9563503,9563528,9563621,
  9563646,9563811,9564363,9564521,9564570,9565278,9578201,9856997,9966971,9979256]);
assert.deepEqual(Object.keys(pins).sort(),Object.keys(data.history).sort());
function open(route, search='') {
  return new JSDOM(read(route.slice(1)+'index.html'),{url:base+route+search,runScripts:'outside-only'}).window;
}
const routes = [...new Set(Object.values(data.history).map(item=>item.path))];
for(const route of routes) {
  const w=open(route);
  const d=w.document;
  for(const node of all(d,'[data-current-file]')) {
    const n=Number(node.closest('[data-record]').id.slice(5));
    assert.equal(data.history[n]?.path,route,'Changed non-archive '+n);
  }
  for(const [id,item] of Object.entries(data.history)) {
    if(item.path!==route) continue;
    const n=Number(id), {project,f}=files.get(n);
    const row=d.getElementById('file-'+n);
    assert.ok(row,'No archived row for '+n);
    assert.equal(f.role,'Primary');
    assert.equal(row.querySelector('a.button').href,f.downloadUrl);
    assert.deepEqual(pins[n],[f.bytes,hashes[n]]);
    assert.ok(row.textContent.includes(hashes[n]));
    assert.equal(row.querySelector('[data-file-plan]'),null);
    counts.archived++;
    const notes=all(row,'[data-current-file]');
    if(!item.key) {
      assert.equal(notes.length,0);
      assert.equal(project.id,1700306);
      assert.ok(!f.edition);
      assert.match(row.textContent,/predates Core and Complete/);
      counts.noEdition++;
      continue;
    }
    assert.equal(item.pairs.length,1);
    const [pair]=item.pairs;
    const [game,loader]=pair.split('|');
    const target=data.rows[pair][item.key], current=files.get(target);
    assert.ok(!data.history[target]);
    assert.ok(data.builds[target]);
    assert.equal(current.project.id,project.id);
    assert.equal(current.f.edition,f.edition);
    assert.equal(current.f.role,'Primary');
    assert.deepEqual(current.f.gameVersions,[game]);
    assert.deepEqual(current.f.loaders,[loader]);
    assert.deepEqual(f.gameVersions,[game]);
    assert.deepEqual(f.loaders,[loader]);
    assert.ok(current.f.date>f.date);
    assert.deepEqual(data.pins[target],[current.f.bytes,hashes[target]]);
    const href=route+'?q='+target+'#file-'+target;
    const paths=all(row,'a').filter(a=>a.href===current.f.downloadUrl || a.href===base+href);
    assert.equal(paths.length,1,'Missing or duplicate current file '+target+' on '+n);
    if(custom.has(n)) {
      assert.equal(notes.length,0);
      counts.existing++;
      continue;
    }
    assert.equal(notes.length,1);
    const note=notes[0];
    assert.equal(Number(note.dataset.currentFile),target);
    const a=note.querySelector('a');
    assert.equal(a.getAttribute('href'),href,'Retain no stale filters on '+n);
    assert.equal(a.getAttribute('aria-label'),a.textContent+', '+project.name+' #'+target);
    assert.ok(a.textContent.includes(loader+' '+game));
    assert.ok(a.textContent.includes('('+current.f.channel+')'));
    if(f.edition) assert.ok(a.textContent.includes(f.edition+' file'));
    if(data.cinder[n]?.[0]!=='equip' && data.cinder[target]?.[0]==='equip') {
      assert.match(a.textContent,/Equip Hearts/);
      counts.newlyEquippable++;
    } else assert.doesNotMatch(a.textContent,/Equip Hearts/);
    const lost=(pairs[n]||[]).filter(core=>!pairs[target].includes(core));
    if(lost.length) {
      for(const core of lost) assert.ok(note.textContent.includes('#'+core));
      assert.match(note.textContent,/Check the matching Core/);
      counts.mismatchedCore++;
    } else assert.doesNotMatch(note.textContent,/Check the matching Core/);
    const affected=Object.keys(pairs).filter(i=>pairs[i].includes(n)&&!pairs[i].includes(target));
    if(affected.length) {
      assert.equal(n,9858853);
      assert.deepEqual(affected.sort(),['9966971','9975842','9979256']);
      assert.match(note.textContent,/Cultivation, Hearthworks or Passageways 0\.0\.1/);
      counts.updateAddons++;
    } else assert.doesNotMatch(note.textContent,/Update those add-ons/);
    reports.set(n,note.outerHTML);
    counts.links++;
    counts[current.f.channel]++;
    goals.set(target,{route,href,game,loader,key:item.key});
  }
  w.close();
}
// A Complete row can also appear on /collections/. Follow its link back to the full file details.
const collection=open('/collections/');
for(const row of all(collection.document,'[data-record]')) {
  const n=Number(row.id.slice(5));
  const links=all(row,'[data-current-file]');
  assert.equal(links.length,Number(reports.has(n)));
  if(links.length) {
    assert.equal(links[0].outerHTML,reports.get(n));
    assert.equal(files.get(n).f.edition,'Complete');
    counts.collectionRows++;
  }
}
collection.close();
// Exercise the actual filter and each resulting install checklist. Reuse a DOM per project.
for(const route of routes) {
  const group=[...goals].filter(([,v])=>v.route===route);
  if(!group.length) continue;
  const w=open(route,group[0][1].href.slice(route.length));
  const d=w.document;
  w.eval(script);
  const form=d.querySelector('[data-filters]');
  for(const [i,[n,info]] of group.entries()) {
    if(i>0) {
      w.history.replaceState(null,'',info.href);
      form.elements.namedItem('q').value=String(n);
      form.dispatchEvent(new w.Event('input',{bubbles:true}));
    }
    assert.deepEqual(all(d,'[data-record]:not([hidden])').map(r=>r.id),['file-'+n],info.href);
    const row=d.getElementById('file-'+n);
    assert.ok(!row.closest('[hidden]'));
    assert.equal(row.querySelector('a.button').href,files.get(n).f.downloadUrl);
    assert.ok(!row.querySelector('[data-current-file]'));
    const install=new URL(row.querySelector('[data-file-plan]').href);
    assert.equal(install.origin+install.pathname,base+'/install/');
    assert.equal(install.searchParams.get('game'),info.game);
    assert.equal(install.searchParams.get('loader'),info.loader);
    assert.equal(install.searchParams.get('mods'),info.key);
    counts.visibleTargets++;
  }
  w.close();
}
assert.deepEqual(counts,{archived:210,noEdition:9,existing:19,links:182,Release:166,Beta:16,Alpha:0,
  newlyEquippable:9,mismatchedCore:16,updateAddons:1,collectionRows:26,visibleTargets:102});
console.log(JSON.stringify(counts));
