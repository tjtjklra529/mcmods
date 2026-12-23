// Check navigation from a single published file using the generated catalog and planner.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = name => fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const base = 'https://mcmods.esmp.app';
const catalog = JSON.parse(read('catalog.json'));
const java = JSON.parse(read('tools/historical-java.json'));
const plan = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const errors = [], totals = {mods:0, releases:0, historical:0, checklists:0, chooser:0, packing:0, labels:0};
const vc = new VirtualConsole().on('jsdomError', e => errors.push(String(e)));
function page(route, scripts) {
  const url = new URL(route,base);
  const win = new JSDOM(read(url.pathname.slice(1)+'index.html'),{url:url.href,runScripts:'outside-only',virtualConsole:vc}).window;
  for (const script of scripts) win.eval(read('assets/'+script+'.js'));
  const $ = sel => win.document.querySelector(sel);
  function set(sel,v) {
    const field=$(sel);
    field.value=String(v);
    assert.equal(field.value,String(v),sel);
    field.dispatchEvent(new win.Event('input',{bubbles:true}));
    if (field.tagName==='SELECT') field.dispatchEvent(new win.Event('change',{bubbles:true}));
  }
  return {$,set,win};
}
function anchor(p,id) {
  const addr = new URL(p.win.location);
  addr.hash=id?'file-'+id:'files';
  p.win.history.replaceState(null,'',addr);
  p.win.dispatchEvent(new p.win.Event('hashchange'));
}
function verify(link,file) {
  assert(link.href && !link.closest('[hidden]'),file);
  const target=new URL(link.href), q=target.searchParams;
  assert.equal(target.origin,base);
  assert.equal(target.pathname,'/install/');
  assert.equal(target.hash,'#downloads');
  assert.equal(plan.rows[q.get('game')+'|'+q.get('loader')][q.get('mods')],file);
}
const recipe=page('/quarry/?file=9860852&recipe=ceramic_cream',['shard-odds','shard-plan','quarry']);
const trip=page('/quarry/trip/?file=9860852',['shard-odds','shard-plan','trip-core','trip']);
for (const project of catalog.projects.filter(p=>p.kind==='Mod')) {
  const p=page('/projects/'+project.slug+'/', ['filter']);
  const header=p.$('.project-head [data-installer]');
  const standard=header.href;
  const tripLink=p.$('[data-packing-link]');
  assert.equal(Boolean(tripLink),project.id===1720494);
  totals.mods++;
  for (const file of project.files.filter(f=>f.role==='Primary')) {
    const id=file.id, row=p.$('#file-'+id);
    p.set('[name=q]',String(id));
    assert(!row.hidden,id);
    assert.equal(p.win.document.querySelectorAll('[data-record][data-role="Primary"]:not([hidden])').length,1,id);
    const options=[...row.querySelectorAll('[data-file-plan]')];
    if (!options.length) {
      assert(header.hidden && !header.hasAttribute('href'),id);
      totals.historical++;
    } else if (options.length===1) {
      verify(header,id);
      assert.equal(header.href,options[0].href);
      totals.checklists++;
    } else {
      assert.equal(new URL(header.href).hash,'#file-'+id);
      assert(!header.hidden);
      totals.chooser++;
    }
    if (Object.hasOwn(java,id)) {
      const expected=plan.exportLoaders[id];
      assert.deepEqual(expected,[expected[0],null]);
      assert.equal(row.querySelector('[data-file-runtime]').textContent,'Fabric Loader '+expected[0]+'+ · Java '+java[id]);
      assert(plan.history[id] && file.loaders.length===1 && file.loaders[0]==='Fabric');
      totals.labels++;
    }
    if (tripLink) {
      const url=base+'/quarry/trip/?file='+id;
      assert(!tripLink.hidden);
      assert.equal(tripLink.href,url);
      assert.equal(row.querySelector('[data-quarry-trip]').href,url);
      recipe.set('#q-file',id);
      trip.set('#file',id);
      for (const a of [recipe.$('#q-install'),trip.$('#install')]) {
        if (options.length) verify(a,id);
        else assert(a.closest('[hidden]') && !a.hasAttribute('href'),id);
      }
      assert.equal(recipe.$('#q-source').href,file.pageUrl);
      assert.equal(trip.$('#source').href,file.pageUrl);
      totals.packing++;
    }
    totals.releases++;
  }
  p.set('[name=q]','');
  assert.equal(header.href,standard,project.slug+' stale checklist');
  assert(!header.hidden);
  if (tripLink) {
    anchor(p,10265204);
    verify(header,10265204);
    assert.equal(tripLink.href,base+'/quarry/trip/?file=10265204');
    anchor(p,9306071);
    assert(header.hidden && !header.hasAttribute('href'));
    assert.equal(tripLink.href,base+'/quarry/trip/?file=9306071');
    anchor(p,null);
    assert.equal(header.href,standard);
    assert.equal(tripLink.href,base+'/quarry/trip/');
    p.set('[name=game]','1.21');
    assert.equal(tripLink.getAttribute('href'),'#files');
    p.set('[name=loader]','NeoForge');
    verify(header,10265204);
    assert.equal(tripLink.href,base+'/quarry/trip/?file=10265204');
    p.set('[name=q]','9860852');
    assert(header.hidden && tripLink.hidden);
    assert(!header.hasAttribute('href') && !tripLink.hasAttribute('href'));
    p.set('[name=q]','');
    p.set('[name=loader]','');
    p.set('[name=game]','');
    for (const f of project.files.filter(f=>f.role!=='Primary')) {
      p.set('[name=q]',f.id);
      assert(header.hidden && tripLink.hidden,f.id);
    }
    p.set('[name=q]','https://www.curseforge.com/minecraft/mc-mods/carry-quarry/files/9860852');
    verify(header,9860852);
    assert.equal(tripLink.href,base+'/quarry/trip/?file=9860852');
  }
  p.win.close();
}
recipe.win.close(); trip.win.close();
assert.equal(totals.labels,Object.keys(java).length);
assert.equal(totals.packing,40);
assert.deepEqual(errors,[]);
console.log(JSON.stringify(totals));
