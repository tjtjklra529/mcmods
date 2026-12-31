'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM} = require('jsdom');
const {resolve, findSetups, includedChoice} = require('../assets/install.js');
const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8');
const html = read('install/index.html'), script = read('assets/install.js');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const builds = JSON.parse(read('tools/collection-builds.json')).builds.filter(b => b.current);
const files = JSON.parse(read('catalog.json')).projects.find(p=>p.slug==='grand-workshop').files;
const digests = JSON.parse(read('tools/release-digests.json'));
const complete = 'grand-workshop-complete', core = 'grand-workshop-core';
const hearth = 'grand-workshop-hearthworks', signal = 'grand-workshop-signalworks';
const cinder = 'cinder-tyrant', carry = 'carry-quarry';
const addons = Object.keys(data.projects).filter(k => k.startsWith('grand-workshop-') && ![core,complete].includes(k));
assert.equal(addons.length,5);
assert.equal(builds.length,24);
const gaps = [];
for (const [target,options] of Object.entries(data.rows)) {
  const file = builds.find(b => b.game+'|'+b.loader === target);
  assert.equal(file?.id,options[complete]);
  if (file) {
    const release = files.find(f=>f.id===file.id);
    assert.ok(release && release.role==='Primary' && release.gameVersions.includes(file.game)
      && release.loaders.includes(file.loader),'published Complete release for '+target);
    assert.equal(file.sha256,digests[file.id]);
    assert.equal(file.sha256,data.pins[file.id][1]);
    assert.equal(new Set(file.modules).size,19);
    for (const key of addons) assert.ok(file.modules.includes(key.replace('grand-workshop-','gw_')));
  }
  for (const key of addons) {
    const choice = includedChoice(data,target,[key]);
    if (!file || options[key]) {
      assert.equal(choice,undefined);
      continue;
    }
    assert.deepEqual(choice,{target,next:[complete],addons:[key]});
    assert.deepEqual(resolve(data,target,[key]),{missing:[key]});
    assert.ok(!findSetups(data,[key]).some(m => m.target === target));
    gaps.push([target,key,file.id]);
  }
}
assert.equal(gaps.length,27);
assert.equal(new Set(gaps.map(([target]) => target)).size,9);

const fabric = '1.21.8|Fabric';
for (const invalid of [[],[core],[complete],[hearth,'unknown'],[hearth,'constructor'],[hearth,carry]]) {
  assert.equal(includedChoice(data,fabric,invalid),undefined);
}
const broken = JSON.parse(JSON.stringify(data));
broken.workshop[10253738][1] = '1.21.7|Fabric';
assert.equal(includedChoice(broken,fabric,[hearth]),undefined);
broken.workshop[10253738][1] = fabric;
broken.builds[10253738].required = [5605482];
assert.deepEqual(resolve(broken,fabric,[cinder,complete]),{conflict:true});
assert.equal(includedChoice(broken,fabric,[hearth,cinder]),undefined);

function visit(target,mods,suffix='') {
  const [game,loader] = target.split('|');
  const url = 'https://mcmods.esmp.app/install/?game='+game+'&loader='+loader+'&mods='+mods.join(',')+suffix;
  const {window:w} = new JSDOM(html,{url,runScripts:'outside-only'});
  const d = w.document;
  w.eval(script);
  const el = id => d.getElementById(id);
  const ids = () => [...d.querySelectorAll('#required li')].map(n => +n.dataset.file).sort((a,b) => a-b);
  const change = (id,val) => {
    el(id).value = val;
    assert.equal(el(id).value,val);
    el(id).dispatchEvent(new w.Event('change',{bubbles:true}));
  };
  return {w,d,el,ids,change};
}

for (const [target,key,id] of gaps) {
  const {w,d,el,ids} = visit(target,[key]);
  assert.deepEqual(ids(),[]);
  assert.equal(new URL(w.location.href).searchParams.get('mods'),key);
  assert.ok(el('notice').textContent.includes(data.projects[key].name.split(': ')[1]));
  assert.ok(el('notice').textContent.includes('19 collections'));
  assert.equal(el('use-included').type,'button');
  el('use-included').click();
  assert.equal(d.activeElement,el('downloads'));
  assert.equal(el('game').value+'|'+el('loader').value,target);
  assert.equal(new URL(w.location.href).searchParams.get('mods'),complete);
  assert.ok(el('required').querySelector('a[href="'+data.builds[id].url+'"]'));
  assert.deepEqual(ids(),[id,...data.builds[id].required].sort((a,b) => a-b));
  assert.equal(el('use-included'),null);
  w.close();
}

{
  const {w,d,el,ids,change} = visit(fabric,[hearth,cinder,core,signal],'&side=server#find');
  const before = w.location.href;
  assert.ok(!el('find-included').hidden);
  assert.equal(el('find-included-target').value,fabric);
  assert.ok(el('find-included-target').labels.length);
  change('find-loader','Fabric');
  assert.ok([...el('find-included-target').options].every(o => o.value.endsWith('|Fabric')));
  el('find-included').open = true;
  change('find-included-target','1.21.7|Fabric');
  el('find-included-preview').click();
  assert.equal(d.activeElement,el('find-target'));
  assert.equal(el('find-target').value,'1.21.7|Fabric');
  assert.match(el('find-change').textContent,/Complete includes .*Hearthworks/);
  assert.doesNotMatch(el('find-change').textContent,/remove/);
  assert.equal(el('find-included').hidden,true);
  assert.equal(w.location.href,before);
  assert.deepEqual(ids(),[]);
  el('find-restore').click();
  assert.equal(el('find-included-target').value,fabric);
  assert.equal(w.location.href,before);
  el('find-included-preview').click();
  el('find-apply').click();
  assert.deepEqual(ids(),[7228829,10231014,10253738]);
  assert.equal(new URL(w.location.href).searchParams.get('side'),'server');
  assert.equal(new URL(w.location.href).searchParams.get('mods'),cinder+','+complete);
  w.close();
}
{
  const {w,el,ids} = visit('1.20.1|Forge',[carry,cinder,core,hearth,signal,complete]);
  assert.match(el('use-included').textContent,/Keep Complete/);
  el('use-included').click();
  // A new Complete release can replace an older build on this exact route.
  const current = builds.filter(b=>b.game==='1.20.1' && b.loader==='Forge');
  assert.equal(current.length,1);
  assert.deepEqual(ids(),[9854596,9973248,current[0].id].sort((a,b)=>a-b));
  assert.ok(el('required').querySelector('a[href="'+files.find(f=>f.id===current[0].id).downloadUrl+'"]'));
  assert.equal(new URL(w.location.href).searchParams.get('mods'),[cinder,complete,carry].join(','));
  w.close();
}
for (const invalid of [[hearth,'unknown'],[hearth,carry]]) {
  const {w,el} = visit(fabric,invalid);
  assert.equal(el('use-included'),null);
  if (invalid.includes('unknown')) assert.ok(el('find-included').hidden);
  w.close();
}
console.log('Verified 27 explicit Complete alternatives on 9 platforms, all 24 current release hashes and 19 modules, draft previews, server setup, overlaps and conflicts.');
