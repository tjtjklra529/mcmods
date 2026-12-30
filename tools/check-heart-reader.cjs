// Static site tests. Use Node.js 22+ with jsdom. No file uploads or network requests.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {JSDOM, VirtualConsole} = require('jsdom');
const {cinderStart} = require('../assets/install.js');
const root = path.join(__dirname,'..');
const read = k => fs.readFileSync(path.join(root,k),'utf8');
const digest = k => crypto.createHash('sha256').update(fs.readFileSync(path.join(root,k))).digest('hex');
const html = read('projects/cinder-tyrant/index.html');
const files = JSON.parse(read('catalog.json')).projects.find(p=>p.id === 1762839).files;
const data = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const equip = files.filter(f=>data.cinder[f.id]?.[0]==='equip');
const legacy = files.filter(f=>data.cinder[f.id] && data.cinder[f.id][0]!=='equip');
assert.deepEqual([files.length,equip.length,legacy.length],[164,35,104]);
assert.equal(digest('assets/cinder-heart.png'),'cf9281f519315a638d15ce8ffb40652d7944a16af71b28fb53613cd9ed1ca0cc');
for (const p of JSON.parse(read('catalog.json')).projects) {
  if (p.id !== 1762839) assert(!read('projects/'+p.slug+'/index.html').includes('heart-reader.'));
}
const errors = [];
let tested = 0;
const open = (params = '') => {
  const dom = new JSDOM(html, {url:'https://mcmods.esmp.app/projects/cinder-tyrant/'+params,
    runScripts:'outside-only',virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(e))});
  const w = dom.window, d=w.document;
  const one = q => d.querySelector(q);
  const all = q => [...d.querySelectorAll(q)];
  w.fetch=()=>assert.fail('Unexpected network request');
  for(const name of ['filter','heart-reader']) w.eval(read('assets/'+name+'.js'));
  const form=one('form[data-filters]');
  const change = (obj) => {
    for(const [name,value] of Object.entries(obj)) {
      const field = form.elements.namedItem(name);
      field.value=value;
      assert.equal(field.value,value);
    }
    form.dispatchEvent(new w.Event('input', {bubbles:true}));
  };
  const visible = () => all('[data-record]:not([hidden])').map(r=>Number(r.id.slice(5))).sort((a,b)=>a-b);
  const check = (entries) => {
    assert.deepEqual(visible(),entries.map(f=>f.id).sort((a,b)=>a-b), w.location.href);
    tested++;
  };
  return {w,d,one,all,form,change,visible,check};
};
async function run(){
  const {w,d,one,all,form,change,check}=open();
  check(files);
  for (const f of files) {
    const row=one('#file-'+f.id);
    assert.equal(row.querySelector('a.button').href,f.downloadUrl);
    const note=row.querySelector('.heart-note');
    const info=cinderStart(data,[f.id]);
    if(f.role!=='Primary'){
      assert(!note && !info && !row.hasAttribute('data-heart'));
      continue;
    }
    const use=data.cinder[f.id][0];
    const expected=({apple:'a golden apple',enchanted:'an enchanted golden apple',ingot:'a netherite ingot',equip:'a netherite ingot'})[use];
    assert.equal(row.dataset.heart,info.equip?'equip':'craft');
    assert(note.textContent.includes(expected));
    assert.equal(!!note.querySelector('a[href$="/mods/cinder-tyrant/#use-a-kiln-shard"]'),info.equip);
    assert.equal(note.textContent.includes('no Kiln Shard'),!info.equip);
    assert((info.trade || info.loot).includes(expected));
    if(info.equip) {
      assert.match(note.textContent,/\+2 max HP/);
      assert.match(info.row,/ninth shows 4/);
      assert.match(info.loot,/offhand empty/);
    } else {
      assert.match(note.textContent,/Crafting only/);
      assert.equal(info.row,'');
      assert(!note.textContent.includes('Equip'));
    }
  }
  for(const [use,list] of [['equip',equip],['craft',legacy]]){
    change({q:'',game:'',loader:'',heart:use});
    check(list);
    for(const loader of new Set(files.filter(f=>f.role==='Primary').flatMap(f=>f.loaders))){
      change({loader});
      check(list.filter(f=>f.loaders.includes(loader)));
    }
    for (const f of list) {
      const [game]=f.gameVersions, [loader]=f.loaders;
      change({game,loader,q:''});
      check(list.filter(x=>x.gameVersions.includes(game)&&x.loaders.includes(loader)));
      change({q:'#'+f.id});
      check([f]);
      const notice=one('[data-heart-context]');
      const equipFile=use==='equip';
      assert.equal(one('.heart-reader-body').hidden,!equipFile);
      assert(notice.textContent.includes('#'+f.id));
      const link=equipFile?one('.heart-reader-body .text-link'):notice.querySelector('a');
      const target=new URL(link.href);
      assert.equal(target.hash,equipFile?'#heart-odds':'#your-rewards');
      assert.deepEqual([...target.searchParams],[['mc',game],['loader',loader],['file',String(f.id)]]);
    }
  }
  change({q:'',game:'1.21.8',loader:'Fabric',heart:'equip'});
  check(files.filter(f=>f.id===10231014));
  assert.equal(new URL(w.location.href).searchParams.get('heart'),'equip');
  change({heart:'craft'});
  check(files.filter(f=>f.id===9564570));
  change({q:'',game:'1.12.2',loader:'',heart:'equip'});
  check([]);
  assert(!one('[data-empty]').hidden&&!one('.heart-clear').hidden);
  one('.heart-clear').click();
  check(files.filter(f=>f.gameVersions.includes('1.12.2')));
  assert.equal(d.activeElement,form.elements.namedItem('heart'));
  assert.equal(form.elements.namedItem('game').value,'1.12.2');
  change({role:'Source',game:'',heart:'equip'});
  check([]);
  one('.heart-clear').click();
  check(files.filter(f=>f.role==='Source'));
  change({role:'',q:'equippable'});
  check(equip);
  change({q:'kiln shard'});
  check(equip);
  change({q:'crafting only'});
  check(legacy);
  change({q:'enchanted golden apple'});
  check(files.filter(f=>data.cinder[f.id]?.[0]==='enchanted'));
  change({q:'',heart:'equip'});
  form.reset();
  await new Promise(resolve=>w.setTimeout(resolve,10));
  check(files);
  assert(!new URL(w.location.href).searchParams.has('heart'));
  const slider=one('#heart-count');
  assert(!slider.hidden && !one('label[for="heart-count"]').hidden);
  assert.equal(slider.valueAsNumber,12);
  for(let i=0;i<=24;i++) {
    slider.value=i;
    slider.dispatchEvent(new w.Event('input',{bubbles:true}));
    assert.equal(all('.heart-strip span:not([data-vacant])').length,Math.min(9,i));
    assert.equal(one('.heart-strip b').textContent,i>9?String(i-8):'');
    assert.equal(one('.heart-example output').textContent,String(i));
    assert(one('[data-heart-health]').textContent.endsWith((20+2*i)+' max HP.'));
    assert(slider.getAttribute('aria-valuetext').includes(one('[data-heart-count]').textContent));
  }
  w.close();
  const exact=open('?q=10231014&heart=equip#heart-row');
  exact.check(files.filter(f=>f.id===10231014));
  assert(exact.one('#heart-row').open);
  exact.w.close();
  const linked=open('?game=1.21.8&loader=Fabric&heart=equip#heart-row');
  linked.check(files.filter(f=>f.id===10231014));
  assert(linked.one('#heart-row').open);
  assert.equal(linked.one('.heart-strip b').textContent,'4');
  linked.w.close();
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({files:files.length,equip:equip.length,craft:legacy.length,filters:tested,preview:25}));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
