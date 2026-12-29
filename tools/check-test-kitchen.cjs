// Offline checks for the Alpha page, its one-file picker and the homepage filter.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM, VirtualConsole}=require('jsdom');
const root=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const slug='make-n-partake', home='https://mcmods.esmp.app', route='/projects/'+slug+'/';
const file='https://www.curseforge.com/minecraft/mc-mods/'+slug+'/files/10574673';
const wiki='https://wiki.mcmods.esmp.app/mods/'+slug+'/';
const errors=[];
function view(address) {
  const page=read(address.slice(1)+'index.html');
  const virtualConsole=new VirtualConsole().on('jsdomError',err=>errors.push(err.message));
  const w=new JSDOM(page,{url:home+address,runScripts:'outside-only',virtualConsole}).window;
  w.fetch=()=>assert.fail('Unexpected request');
  w.open=()=>assert.fail('Unexpected navigation');
  const d=w.document;
  const dialog=d.querySelector('#download-picker');
  dialog.showModal=()=>{dialog.open=true;};
  dialog.close=()=>{dialog.open=false;};
  for (const tag of d.querySelectorAll('script[src]')) {
    const name=new URL(tag.src).pathname.slice(1);
    if (['assets/filter.js','assets/picker.js','assets/test-kitchen.js','assets/release-index.js'].includes(name)) w.eval(read(name));
  }
  return {d,w,dialog};
}
const regular=view('/');
const {d,w}=regular;
const card=d.querySelector('[data-alpha-preview]');
const form=d.querySelector('[data-filters]');
assert.equal(card.querySelector('h3 a').pathname,route);
assert(!card.hidden);
assert(!card.querySelector('a[href*="curseforge.com"]'));
assert(!Object.hasOwn(JSON.parse(d.getElementById('download-options').textContent),slug));
assert(!d.querySelector('#pick-project option[value="'+slug+'"]'));
let filters=0;
function search(q,expected,game='',loader='',kind='') {
  for (const [key,val] of Object.entries({game,loader,kind,q})) {
    const fld=form.elements.namedItem(key);
    fld.value=val;
    assert.equal(fld.value,val,key);
  }
  form.elements.namedItem('q').dispatchEvent(new w.Event('input',{bubbles:true}));
  assert.equal(!card.hidden,expected,JSON.stringify([q,game,loader,kind]));
  if (expected) assert(d.querySelector('[data-empty]').hidden,q);
  filters++;
}
for(const q of ["Make 'n Partake",'Make ’n Partake','make-n-partake','partake','MakeNPartake',
                 '#10574673','1899955','10574673','MakeNPartake-alpha000001-fabric-26.3.jar',
                 'fabric 26.3 cookbook','bread','grinder',file,wiki]) search(q,true);
search('cookbook',true,'26.3','Fabric','Mod');
search('partake',false,'1.20.1','Fabric');
search('partake',false,'26.3','Quilt');
search(wiki,false,'26.3','Quilt');
search('',false,'26.3','Forge');
search('',false,'','','Resource pack');
search('cinder tyrant',false);
search('partake 1.21',false);
search('10574674',false);
search('grand workshop',false);
search('',true);
w.close();
const preview=view(route);
const doc=preview.d, dial=preview.dialog;
const el=name=>doc.getElementById('pick-'+name);
const data=JSON.parse(doc.getElementById('download-options').textContent);
assert.deepEqual(Object.keys(data),[slug]);
assert.deepEqual(data[slug].choices,[['26.3','Fabric','',10574673,null]]);
assert.equal(data[slug].files['10574673'].channel,'Alpha');
assert.equal(data[slug].files['10574673'].url,file);
assert(doc.querySelector('a[href="'+wiki+'"]'));
assert(doc.querySelector('a[href="'+file+'"]'));
assert(!doc.querySelector('a[href*="/download/"],a[href^="/install/"],[download]'));
assert(doc.querySelector('link[rel=canonical]').href===home+route);
for (const term of ['separate test world','bread recipe','people you trust','pick up your stations','untested',
                    'Java 25','0.19.5','Fabric API','/trigger chef set 1','one more']) {
  assert(doc.querySelector('main').textContent.includes(term),term);
}
assert(!dial.open);
doc.querySelector('.pick-open').click();
assert(dial.open);
assert.equal(doc.activeElement,el('one'));
assert.equal(el('game').disabled,false);
assert.equal(el('game').type,'range');
assert.equal(el('game').min,'0');
assert.equal(el('game').max,'0');
assert(el('back').disabled && el('next').disabled);
assert(!el('game').closest('[hidden]'));
assert.equal(el('game').getAttribute('aria-valuetext'),'26.3');
el('game').focus();
assert.equal(doc.activeElement,el('game'));
el('game').click();
el('game').dispatchEvent(new preview.w.Event('input',{bubbles:true}));
assert.equal(el('game').disabled,false);
assert.equal(el('version').textContent,'26.3');
assert.equal(el('game').value,'0');
assert.equal(doc.querySelector('[data-card-download]').href,file);
assert(doc.querySelector('.test-kitchen .intro').textContent.includes('six granite blocks and an iron ingot'));
assert(!doc.querySelector('main').textContent.includes('2×2'));
assert.equal(el('loader').value,'Fabric');
assert.equal(el('loader').options.length,1);
assert(el('both').hidden && !el('one').hidden);
assert.equal(el('one').href,file);
assert.equal(el('one').textContent,'View Alpha on CurseForge');
assert(dial.querySelector('.pick-warning').textContent.includes('Alpha'));
assert.equal(el('details').hash,'#file-10574673');
assert(doc.getElementById('file-10574673'));
dial.querySelector('.pick-close').click();
assert(!dial.open);
preview.w.close();
assert.deepEqual(errors,[]);
console.log(JSON.stringify({filters,version:'26.3',loader:'Fabric',channel:'Alpha',file:10574673,automaticInstall:false}));
