// Check every game and loader advertised by each primary Cinder release.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const book=JSON.parse(read('catalog.json')).projects;
const html=read('hunt/index.html'),js=read('assets/hunt-core.js'),ui=read('assets/hunt.js');
const core=require('../assets/hunt-core.js');
const errors=[], base='https://mcmods.esmp.app/hunt/';
function open(q) {
  const virtualConsole=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
  const w=new JSDOM(html,{url:new URL(q,base).href,runScripts:'outside-only',virtualConsole}).window;
  w.eval(js);w.eval(ui);
  const $=key=>w.document.getElementById('h-'+key);
  const set=(key,v)=>{
    const el=$(key);
    el.value=String(v);
    assert.equal(el.value,String(v),key);
    el.dispatchEvent(new w.Event(el.tagName==='SELECT'?'change':'input'));
  };
  return {w,$,set};
}
const proofs={files:0,links:0,rodCases:0,paperChanges:0,olderAvoided:0};
const paper=book.find(p=>p.id===1823067).files
  .filter(f=>f.role==='Primary'&&f.loaders.includes('Paper'))
  .sort((a,b)=>Date.parse(b.date)-Date.parse(a.date));
// A single-platform file implicitly keeps its loader when the game changes.
{
  const {w,$,set}=open('?edition=server');
  set('game','1.20.2');
  assert.equal($('loader').value,'Paper');
  assert.equal($('file').value,'9983452');
  w.close();
}
{
  const {w,$,set}=open('?file=9984337&game=1.21.8&loader=Paper');
  set('game','1.21.7');
  assert.equal($('file').value,'9984337'); // The installed file still works.
  set('game','1.21.5');
  assert.equal($('file').value,'10227132');
  set('file','9974886'); // Choosing the older file explicitly is always allowed.
  set('loader','Spigot');set('loader','Paper');
  assert.equal($('file').value,'9974886');
  set('loader','');set('game','1.21.8');
  assert.equal($('loader').value,'');
  assert.equal($('file').value,'9984337'); // All keeps the full platform group.
  set('game','1.21.11');
  assert.equal($('file').value,'');
  assert(!$('download').hasAttribute('href'));
  w.close();
}
for (const project of book.filter(p=>[1762839,1823067].includes(p.id))) {
  for (const f of project.files.filter(f=>f.role==='Primary')) {
    proofs.files++;
    for (const game of f.gameVersions) for (const loader of f.loaders) {
      const file=f.downloadUrl.split('/').pop();
      const query=new URLSearchParams({file,game,loader,rods:4,powder:3});
      const {w,$,set}=open('?'+query);
      assert($('bad').hidden && !$('body').hidden);
      assert.equal($('game').value,game);
      assert.equal($('loader').value,loader);
      assert.equal($('file').value,file);
      assert.equal($('download').href,f.downloadUrl);
      const back=new URL($('details').href);
      assert.equal(back.searchParams.get('game'),game);
      assert.equal(back.searchParams.get('q'),file);
      assert.equal(back.searchParams.get('loader'),loader);
      assert.equal(back.hash,'#file-'+file);
      assert.equal(new URL(w.location.href).searchParams.get('rods'),'4');
      assert.match($('rods').textContent,/4 stored blaze rods into 8 powder/);
      assert.match($('rods').textContent,/1 more blaze rod\./);
      assert.match($('rods').textContent,/one extra powder/);
      assert.equal($('list').querySelectorAll('strong')[1].textContent,'1');
      // Changing edition, even through a missing combination, cannot upgrade or redirect the old file.
      const current=$('edition').value;
      set('edition',current==='mod'?'server':'mod');
      set('edition',current);
      assert.equal($('game').value,game);
      assert.equal($('loader').value,loader);
      assert.equal($('file').value,file);
      assert.equal($('download').href,f.downloadUrl);
      assert.equal($('qty-rods').value,'4');
      if(loader==='Paper'&&game===f.gameVersions[0]){
        for(const target of [...$('game').options].map(o=>o.value)){
          if(target===game)continue;
          const matches=paper.filter(row=>row.gameVersions.includes(target));
          const wanted=f.gameVersions.includes(target)?f:matches[0];
          set('game',target);
          assert.equal($('loader').value,'Paper');
          if(!wanted){
            assert($('file').disabled&&!$('download').hasAttribute('href'));
          }else{
            assert.equal($('file').value,String(wanted.id),file+' to '+target);
            assert.equal($('download').href,wanted.downloadUrl);
            const params=new URL(w.location.href).searchParams;
            assert.equal(params.get('game'),target);
            assert.equal(params.get('file'),String(wanted.id));
            assert.equal(params.get('loader'),'Paper');
            assert.equal(params.get('rods'),'4');
            assert.equal(new URL($('details').href).hash,'#file-'+wanted.id);
            const same=matches.find(row=>row.loaders.join()===f.loaders.join());
            if(wanted!==f&&same&&same.id!==wanted.id)proofs.olderAvoided++;
          }
          proofs.paperChanges++;
          set('game',game);set('file',file);
        }
      }
      w.close();
      proofs.links++;
    }
  }
}
assert.deepEqual([proofs.files,proofs.links],[184,243]);
assert.equal(proofs.olderAvoided,248);
for (const rule of Object.keys(core.products)) for (const each of [0,1,7,999]) {
  for (const players of [1,3,64]) for (const powder of [0,1,3,4,11,12,999]) for (const rods of [0,1,2,4,6,999]) {
    const plan=core.calculate(rule,{...core.defaults,players,each,powder,rods});
    const total=4*players*each;
    const missing=Math.max(0,total-powder-rods*2);
    assert.equal(plan.need.powder,missing);
    assert.equal(plan.shares.reduce((n,r)=>n+r.powder,0),missing);
    assert(plan.convert>=0 && plan.convert<=rods && [0,1].includes(plan.sparePowder));
    assert.equal(2*plan.convert+missing-plan.sparePowder,Math.max(0,total-powder));
    if (plan.convert) assert(powder+2*(plan.convert-1)+missing<total);
    proofs.rodCases++;
  }
}
for(const q of ['file=9984337&loader=Forge','file=10242790&loader=Paper','loader=Paper','file=9984337&loader=',
                'file=9984337&loader=Paper&loader=Paper','file=9984337&rods=1000','file=9984337&rods=01']) {
  const {w,$}=open('?'+q);
  assert(!$('bad').hidden && $('tool').hidden,q);w.close();
}
{
  const {w,$,set}=open('?file=9563646&game=1.21.2&loader=Fabric&hearts=1');
  set('edition','server');
  assert($('body').hidden && $('actions').hidden && $('end').hidden && $('file').disabled);
  assert.equal($('game').value,'1.21.2');
  assert.match($('notice').textContent,/No Server Edition file/);
  assert(!$('download').hasAttribute('href'));
  assert(w.location.search.includes('incomplete'));
  set('edition','mod');
  assert.equal($('game').value,'1.21.2');
  assert.equal($('file').value,'9563646');
  assert.equal($('loader').value,'Fabric');
  assert.equal($('qty-hearts').value,'1');
  assert(!$('actions').hidden && !$('body').hidden);
  w.close();
}
for(const loader of ['','Spigot','CraftBukkit']) {
  const {w,$,set}=open('?file=9984337&game=1.21.8'+(loader?'&loader='+loader:''));
  set('game','1.21.11');
  assert($('actions').hidden && !$('download').hasAttribute('href'));
  set('game','1.21.6');
  assert.equal($('file').value,'9977317');
  set('game','1.21.11');
  assert(!$('download').hasAttribute('href') && $('actions').hidden && $('body').hidden);
  set('loader','Paper');
  assert.equal($('file').value,'10226851');
  w.close();
}
{
  const {w,$,set}=open('?file=10231014&game=1.21.8&shards=1&hearts=3&heldShards=1&rods=7&sigils=2&powder=1&diamonds=2&obsidian=1');
  assert.equal($('wins').textContent,'0');
  set('edition','server');
  for(const k of ['hearts','heldShards','sigils']) assert.equal($('qty-'+k).value,'0');
  assert.equal($('qty-rods').value,'7');
  assert.equal($('qty-powder').value,'1');
  assert.equal($('qty-diamonds').value,'2');
  assert.equal($('qty-obsidian').value,'1');
  assert.equal($('qty-shards').value,'1');
  assert.equal($('wins').textContent,'3');
  assert.equal($('make').textContent,'3');
  assert.match($('notice').textContent,/Cleared/);
  const replay=open(w.location.href);
  assert.equal(replay.$('rods').textContent,$('rods').textContent);
  replay.w.close();w.close();
}
assert.deepEqual(errors,[]);
console.log(JSON.stringify(proofs));
