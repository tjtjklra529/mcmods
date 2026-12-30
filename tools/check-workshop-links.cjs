// Check room and materials links against the edition and role on every catalog file.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = name => fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const errors = [];
const vc = new VirtualConsole().on('jsdomError', e => errors.push(String(e)));
const base = 'https://mcmods.esmp.app', slug = 'grand-workshop';
const project = JSON.parse(read('catalog.json')).projects.find(p=>p.slug===slug);
const route = '/projects/'+slug+'/', address = base+route;
const win = new JSDOM(read(route.slice(1)+'index.html'),{url:address,runScripts:'outside-only',virtualConsole:vc}).window;
win.eval(read('assets/filter.js'));
const $ = q=>win.document.querySelector(q);
const room = $('[data-room-link]');
const install = $('.project-head [data-installer]');
function set(key, text) {
  const box = $('[name='+key+']');
  box.value = String(text);
  assert.equal(box.value,String(text));
  box.dispatchEvent(new win.Event('input',{bubbles:true}));
}
function hash(id) {
  win.history.replaceState(null,'',address+(id?'#file-'+id:'#files'));
  win.dispatchEvent(new win.Event('hashchange'));
}
function verify(id) {
  if (id) {
    assert(!room.hidden);
    assert.equal(room.href,base+'/workshop/room/?file='+id);
    assert(room.textContent.includes('#'+id));
  } else {
    assert(room.hidden);
    assert(!room.hasAttribute('href'));
  }
}
let complete=0, earlier=0, excluded=0;
for (const f of project.files) {
  const primary = f.role === 'Primary' && f.edition === 'Complete';
  const row = $('#file-'+f.id);
  const own = row.querySelector('[data-workshop-room]');
  assert.equal(Boolean(own),primary);
  set('q',f.id);
  assert(!row.hidden);
  verify(primary ? f.id : null);
  if (!primary) { excluded++; continue; }
  assert.equal(own.href,room.href);
  assert.equal(own.dataset.workshopRoom,String(f.id));
  assert.equal(row.querySelector('.piece-guide a').href,base+'/workshop/?file='+f.id);
  if (!row.querySelector('[data-file-plan]')) {
    earlier++;
    assert(install.hidden && !install.hasAttribute('href'));
  }
  complete++;
}
set('q','');
assert.equal(room.href,base+'/workshop/room/');
for (const f of project.files) {
  hash(f.id);
  verify(f.role === 'Primary' && f.edition === 'Complete' ? f.id : null);
}
hash(null);
set('edition','Core');
verify(null);
set('edition','Complete');
assert.equal(room.getAttribute('href'),'#files');
set('q','9366577');
verify(9366577);
set('loader','Quilt');
verify(null);
set('q','10269615');
verify(10269615);
set('loader','');
set('edition','');
set('q','https://www.curseforge.com/minecraft/mc-mods/grand-workshop/files/9366577');
verify(9366577);
set('q','');
assert.equal(room.href,base+'/workshop/room/');
assert(!room.hidden);
assert.deepEqual([complete, earlier, excluded],[87,63,102]);
assert.deepEqual(errors,[]);
win.close();
console.log(JSON.stringify({complete,earlier,excluded,anchors:project.files.length}));
