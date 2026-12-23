// Check the generated public markup, release links and browser state against the site catalog.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const catalog=JSON.parse(read('catalog.json')).projects;
const html=read('hunt/index.html'),js=read('assets/hunt-core.js'),ui=read('assets/hunt.js');
const rules=JSON.parse(read('tools/cinder.json'));
const data=JSON.parse(html.split('id="h-files">')[1].split('</script>')[0]);
const errors=[], base='https://mcmods.esmp.app/hunt/';
const report={files:0,roundTrips:0,rejected:0,modes:{}};
function open(q=''){
  const virtualConsole=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
  const w=new JSDOM(html,{url:new URL(q,base).href,runScripts:'outside-only',virtualConsole}).window;
  w.eval(js);w.eval(ui);
  const $=key=>w.document.getElementById('h-'+key);
  const set=(key,v)=>{
    const el=$(key);
    el.value=String(v);
    el.dispatchEvent(new w.Event(el.tagName==='SELECT'?'change':'input'));
  };
  return {w,$,set};
}
const count=(el)=>[...el.querySelectorAll('strong')].map(e=>Number(e.textContent));
for(const p of catalog.filter(p=>[1762839,1823067].includes(p.id))){
  const server=p.id===1823067;
  const page=read('projects/'+p.slug+'/index.html');
  assert(page.includes('href="/hunt/'+(server?'?edition=server':'')+'"'));
  const published=[...page.matchAll(/data-hunt="(\d+)" href="\/hunt\/\?file=\1"/g)].map(m=>Number(m[1]));
  const files=p.files.filter(f=>f.role==='Primary');
  assert.deepEqual(published.sort(),files.map(f=>f.id).sort());
  for(const f of files){
    const id=String(f.id);
    const rule=server?'server':rules[id][0];
    const shard=server || rule==='equip';
    const item={apple:'Golden Apple',enchanted:'Enchanted Golden Apple',ingot:'Netherite Ingot',equip:'Netherite Ingot'}[rule];
    assert.equal(rule,data[id].rule);
    assert.deepEqual(data[id].loaders,f.loaders);
    assert.deepEqual(data[id].games,f.gameVersions);
    assert(f.name.includes(data[id].version));
    report.files++;
    report.modes[rule]=(report.modes[rule]||0)+1;
    const {w,$,set}=open('?file='+id);
    assert.equal($('file').value,id);
    assert.equal($('details').pathname,'/projects/'+p.slug+'/');
    assert.equal($('details').hash,'#file-'+id);
    assert.equal($('download').href,f.downloadUrl);
    assert.equal($('dodge').search,'?file='+id+'&game='+$('game').value+'&from=hunt');
    assert.equal($('qty-shards').disabled,!shard);
    assert.equal($('qty-heldShards').disabled,!shard);
    assert.equal($('qty-craft').disabled,server);
    assert.equal($('qty-gold').disabled,server);
    if (!server) assert($('craft').textContent.includes(item));
    assert.deepEqual(count($('list')),[12,12,3]);
    set('qty-players',4);set('qty-each',2);
    set('qty-hearts',2);set('qty-spare',1);set('qty-sigils',2);
    set('qty-obsidian',3);set('qty-powder',5);set('qty-diamonds',1);
    if (shard) { set('qty-shards',12);set('qty-heldShards',2); }
    if (!server) { set('qty-craft',3);set('qty-gold',2); }
    const wins=shard?10:9, make=wins-1;
    for (const game of f.gameVersions) {
      set('game',game);
      assert.equal($('file').value,id);
      const again=open(w.location.href);
      assert.equal(again.w.location.href,w.location.href);
      assert.equal(again.$('wins').textContent,String(wins));
      assert.equal(again.$('make').textContent,String(make));
      assert.deepEqual(count(again.$('list')),[4*make-3,4*make-5,make-1,...(server?[]:[10])]);
      assert.equal(again.$('shares').textContent,$('shares').textContent);
      assert(again.$('stash').open);
      again.w.close();report.roundTrips++;
    }
    w.close();
  }
}
assert.equal(report.files,184);
assert.equal(Object.keys(data).length,184);
assert.deepEqual(report.modes,{server:45,ingot:40,equip:35,apple:7,enchanted:57});
assert.equal(report.roundTrips,190);
for (const q of ['file=bad','file=__proto__','file=9981268','file=9980410','file=10227702','file=10267488',
  'file=9564570&shards=1','file=10231014&game=1.5','file=10227676&gold=2','edition=plugin','each=2',
  'file=10231014&edition=server','file=10231014&file=10231014','file=10231014&__proto__=1',
  ...['','-1','1.2','2e1','%2B1','01','0','65','NaN','0x4','1&players=1'].map(n=>'file=10231014&players='+n)]) {
  const {w,$}=open('?'+q);
  assert(!$('bad').hidden && $('tool').hidden,q);w.close();report.rejected++;
}
const {w,$,set}=open('?file=10231014');
set('qty-shards',6);set('qty-craft',2);set('qty-gold',3);
set('file','9564570');
assert.equal($('wins').textContent,'5');
assert.equal($('qty-shards').value,'0');
assert(!w.location.search.includes('shards'));
set('edition','server');
assert.equal($('wins').textContent,'3');
assert.equal($('qty-gold').value,'0');
assert.equal($('qty-craft').value,'0');
set('edition','mod');
set('qty-players','');
assert($('result').hidden && w.location.search.includes('incomplete'));
$('reset').click();assert(!$('result').hidden);
set('qty-hearts',8);
assert(!$('ready').hidden && $('split').hidden);
set('qty-spare',1);
assert.deepEqual(count($('list')),[4,4,1]);
w.close();
assert.deepEqual(errors,[]);
console.log(JSON.stringify(report));
