// Run node tools/check-design-labels.cjs with jsdom after generating the two pages.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = file => fs.readFileSync(path.resolve(__dirname,'..',file),'utf8');
const errors = [];
const base = 'https://mcmods.esmp.app/workshop/';
const html = read('workshop/index.html');
const {pieces} = JSON.parse(html.split('id="piece-data">')[1].split('</script>')[0]);
const title = p => p.material+' '+p.design;
const name = p => title(p)+' · '+p.family;
const ids = [179,372,182,375,183,436,203,396,206,399,207,460];
const batch = ids.map(i => pieces[i]);
const repeated = pieces.filter(p => pieces.some(q => q!==p && title(q)===title(p)));
assert.deepEqual(new Set(repeated),new Set(batch));
assert.equal(new Set(batch.map(name)).size,12);
for (let i=0;i<batch.length;i+=2) {
  const a=batch[i], b=batch[i+1];
  assert.equal(title(a),title(b));
  assert.equal(a.blockLabel,b.blockLabel);
  assert.notEqual(a.id,b.id);
  assert.notEqual(a.shape,b.shape);
}
function open(url,room=false) {
  const virtualConsole = new VirtualConsole().on('jsdomError',e => errors.push(e.message));
  const {window:w} = new JSDOM(room?read('workshop/room/index.html'):html,{url,runScripts:'outside-only',virtualConsole});
  const $ = id => w.document.getElementById(id);
  const event = (id,value,type='change') => {
    $(id).value=value;
    $(id).dispatchEvent(new w.Event(type));
  };
  let saved;
  w.navigator.clipboard={async writeText(text){saved=text;}};
  w.drawWorkshopPiece=()=>true;
  w.WorkshopRoomRenderer={async draw(){return true;}};
  for (const script of room?['room-plan','room']:['piece-list','pieces']) w.eval(read('assets/'+script+'.js'));
  return {w,$,event,copy(){ $('list-copy').click();return saved; }};
}
const encoded = 'v2.'+ids.map(i=>i+'x1').join('.');
const url = base+'room/?file=10268495&piece='+encodeURIComponent(batch[0].id);
function build() {
  const {w,$,event}=open(url,true);
  try {
    for (const [i,p] of batch.entries()) {
      event('room-search',title(p),'input');
      assert.equal($('room-results').childElementCount,2);
      const result=$('room-results').querySelector('[data-piece="'+p.id+'"]');
      assert.equal(result.querySelector('small').textContent,p.family);
      result.click();
      assert.equal($('room-picked').textContent,name(p));
      assert.equal($('room-picked').title,p.id);
      assert.equal($('room-palette').querySelector('[aria-pressed=true]').getAttribute('aria-label'),name(p));
      const cell=$('room-grid').children[i];
      cell.click();
      assert(cell.title.endsWith(name(p)));
      assert.equal(cell.getAttribute('aria-label'),cell.title);
    }
    event('room-method','direct');
    for (const p of batch) assert($('room-stock').textContent.includes(name(p)));
    const link=new URL($('room-bill').href);
    assert.equal(link.searchParams.get('list'),encoded);
    assert.equal(link.searchParams.get('method'),'direct');
    return link;
  } finally {w.close();}
}
function verify(link,file) {
  link.searchParams.set('file',file);
  const {w,$,event,copy}=open(link.href);
  try {
    for (const method of ['direct','table']) {
      const table=method==='table';
      event('list-method',method);
      const sums=Object.fromEntries([...$('list-totals').children].map(el=>[el.dataset.name,+el.dataset.qty]));
      assert.deepEqual(sums,table ? {'Oak Planks':6,'Dark Oak Planks':6} : {'Honey Oak Block':6,'Walnut Block':6});
      const text=copy();
      assert.equal($('list-note').textContent.includes('share a name'),!table);
      for (const [i,p] of batch.entries()) {
        const row=$('list-body').children[i], button=row.querySelector('.list-open');
        assert.equal(row.dataset.piece,p.id);
        assert.equal(row.querySelector('strong').textContent,name(p));
        for (const element of row.querySelectorAll('button,input')) assert(element.getAttribute('aria-label').includes(name(p)));
        const station=table?p.table:'Stonecutter';
        assert(text.includes('1 × '+name(p)+' · '+station+'\n  '+(table?'/workshop shape '+p.shape:p.id)+'\n'));
        button.click();
        assert.equal($('command').textContent,'/workshop shape '+p.shape);
        assert($('shape').textContent.includes(p.family));
        assert.equal($('stone-instructions').querySelector('code').textContent,p.id);
        assert($('stone-instructions').textContent.includes(p.family));
        assert($('announcement').textContent.includes(name(p)));
        const q=new URL(w.location.href).searchParams;
        assert.equal(q.get('piece'),p.id);
        assert.equal(q.get('list'),encoded);
        assert.equal(q.get('method'),method);
      }
    }
    $('list-clear').click();
    $('list-add').click();
    assert.equal($('list-body').querySelector('strong').textContent,name(batch.at(-1)));
    assert($('list-feedback').textContent.includes(name(batch.at(-1))));
    event('design-search','Brass Lattice Gate','input');
    $('design-results').firstElementChild.click();
    assert.equal($('stone-instructions').querySelector('code'),null);
    assert.equal($('shape').textContent,'Lattice gate');
    $('list-add').click();
    assert.equal($('list-body').lastElementChild.querySelector('strong').textContent,'Brass Lattice Gate');
  } finally {w.close();}
}
const link=build();
for (const file of [10268495,9977827]) verify(link,file);
assert.deepEqual(errors,[]);
console.log('Six pairs kept both item IDs, collection names, worktable commands and exact costs on two Complete files.');
