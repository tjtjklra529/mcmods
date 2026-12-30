// Run from the downloads checkout with jsdom available. No game files are executed.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const {createHash} = require('node:crypto');
const read = file => fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const markup = read('workshop/index.html');
const data = JSON.parse(markup.split('id="piece-data">')[1].split('</script>')[0]);
const base = 'https://mcmods.esmp.app/workshop/';
const first = 'gw_storage%3Awalnut_cabinet';
const example = '?file=9977827&piece='+first+'&list=v1.68x2.70x1.8x4&method=table';
const errors = [];
const codes = ['piece-list','pieces'].map(k => read('assets/'+k+'.js'));
const pause = () => new Promise(resolve => setImmediate(resolve));
function start(url=base,lazy=false) {
  const virtualConsole = new VirtualConsole().on('jsdomError',e => errors.push(e.message));
  const {window:w} = new JSDOM(markup,{url,runScripts:'outside-only',virtualConsole});
  const $ = id => w.document.getElementById(id);
  const event = (el,value) => {
    el.value = String(value);
    el.dispatchEvent(new w.Event('change',{bubbles:true}));
  };
  const previews = [], waiting = new Set();
  let reveal;
  if (lazy) w.IntersectionObserver = class {
    constructor(show) { reveal = target => show([{isIntersecting:true,target}]); }
    observe(target) { waiting.add(target); }
    unobserve(target) { waiting.delete(target); }
    disconnect() { waiting.clear(); }
  };
  w.drawWorkshopPiece = (canvas,id,options) => {
    if (canvas.dataset.index !== undefined) previews.push([id,options.file,options.state]);
    return true;
  };
  w.HTMLElement.prototype.scrollIntoView = () => {};
  for (const code of codes) w.eval(code);
  const sums = () => Object.fromEntries([...$('list-totals').children].map(el => [el.dataset.name,+el.dataset.qty]));
  const tools = () => [...$('list-tools').children].map(el => el.textContent);
  return {w,$,event,sums,tools,previews,waiting,reveal};
}
const table = {'Dark Oak Planks':3,Chest:3,'Gold Ingot':4,'Glowstone Dust':4,'Redstone Dust':4};
const grid = {'Walnut Block':3,Chest:3,'Brass Block':4,'Glowstone Dust':4,'Redstone Dust':4};
async function run() {
  const {w,$,event,sums,tools} = start(base+'?file=9977827&piece='+first);
  try {
    assert.equal(data.files.length,87);
    assert.equal(data.pieces.length,528);
    const orderHash = n => createHash('sha256').update(data.pieces.slice(0,n).map(p=>p.id).join('\n')).digest('hex');
    assert.equal(orderHash(80),'ff0b9d498433b463243e1e6c885056d5a38ac21189829abc8b5d19f6e683432e');
    assert.equal(orderHash(528),'40d17e50348531365e5c7c8314c90d3fefa0b825f0397f7d708982b562a22f94');
    assert.equal(data.files.filter(f => f.grid).length,16);
    assert.equal(data.files.filter(f => f.hearth).length,42);
    assert.equal(data.files.filter(f => f.legacyCost).length,24);
    assert($('list-plan').hidden && !$('list-empty').hidden);
    $('list-example').click();
    assert.equal(w.location.href,base+example);
    assert.deepEqual(sums(),table);
    assert.deepEqual(tools(),['Carpenter’s Worktable + 3 Oak Planks','Metalsmith’s Worktable + 3 Iron Ingots']);
    $('list-share').click();
    await pause();
    assert.equal($('list-fallback').value,base+example);
    const check = () => [...$('list-totals').querySelectorAll('input')].filter(el=>el.checked).length;
    const row = name => [...$('list-totals').children].find(r=>r.dataset.name===name);
    const have = name => row(name).querySelector('.list-have');
    const missing = name => Number(row(name).dataset.missing);
    $('list-totals').querySelector('input').click();
    assert.equal(check(),1);
    $('list-amount').value='2';
    $('list-add').click();
    assert.equal(check(),0);
    assert.equal(sums()['Dark Oak Planks'],5);
    assert.equal(missing('Dark Oak Planks'),2);
    assert.equal(have('Dark Oak Planks').value,'3');
    event($('list-body').querySelector('input'),2);
    assert.deepEqual(sums(),table);
    $('list-clear').click();
    assert(!$('list-undo').hidden);
    assert.equal(w.location.href,base+example.split('&list')[0]);
    $('list-undo').click();
    assert.deepEqual(sums(),table);
    assert.equal(check(),1);
    event(have('Gold Ingot'),'2.5');
    assert($('list-missing').disabled);
    event(have('Gold Ingot'),3);
    $('list-missing').click();
    await pause();
    assert.deepEqual($('list-fallback').value.split('\n').slice(1),[
      '3 × Chest','1 × Gold Ingot','4 × Glowstone Dust','4 × Redstone Dust'
    ]);
    $('list-share').click();
    await pause();
    assert.equal($('list-fallback').value,base+example);
    $('list-body').querySelector('.list-remove').click();
    $('list-undo').click();
    assert.equal(missing('Dark Oak Planks'),0);
    for (const f of data.files) {
      event($('release'),f.id);
      assert.equal(missing('Gold Ingot'),1);
      assert.equal(missing('Dark Oak Planks'),0);
      assert.equal($('list-method').disabled,!f.grid);
      assert.equal($('list-old').hidden,!f.legacyCost);
      assert.equal($('list-limit').hidden,f.grid);
      assert.deepEqual(sums(),table);
      assert.equal($('download').href,'https://www.curseforge.com/minecraft/mc-mods/grand-workshop/download/'+f.id);
      if (f.grid) {
        event($('list-method'),'grid');
        assert.deepEqual(sums(),grid);
        assert.equal(missing('Brass Block'),4);
        assert.equal(missing('Walnut Block'),3);
        assert($('list-setup').hidden);
        assert.deepEqual(tools(),[]);
        event($('list-method'),'table');
      }
    }
    event($('release'),10268495);
    event($('list-method'),'grid');
    $('list-copy').click();
    await pause();
    assert.match($('list-fallback').value,/3 × Walnut Block/);
    assert.doesNotMatch($('list-fallback').value,/Dark Oak Planks|one sheet of paper/);
    event($('release'),9977827);
    assert.equal($('list-method').value,'table');
    assert.deepEqual(sums(),table);
    event($('release'),9366577);
    $('list-copy').click();
    await pause();
    assert.match($('list-fallback').value,/named or customized/);
    assert.match($('list-fallback').value,/3 × Dark Oak Planks/);
    assert.match($('list-fallback').value,/Carpenter’s Worktable \+ 3 Oak Planks/);
    $('list-body').querySelectorAll('.list-open')[2].click();
    assert.equal($('piece').value,'gw_signalworks:brass_strip_light');
    assert.equal($('piece-name').textContent,'Brass Strip Light');
    assert.deepEqual(sums(),table);
    $('list-body').querySelectorAll('.list-remove')[1].click();
    assert.equal(sums().Chest,2);
    $('list-undo').click();
    assert.deepEqual(sums(),table);
  } finally {w.close();}
  const bad = ['v1.80x1','v1.00x1','v1.0x1000','v2.0x1','v1.2x1.2x2','v1.1x0','v1.1x05','v1.',
    'v1.5x3..8x1','v1.5x3%20','v1.6x1&list=v1.5x1'];
  for (const token of bad) {
    const v=start(base+example.replace('v1.68x2.70x1.8x4',token));
    assert(!v.$('list-warn').hidden && v.$('list-plan').hidden && !v.$('recipe').hidden);
    assert.deepEqual(v.sums(),{});
    v.w.close();
  }

  const link=(file,order,method) => base+'?file='+file+'&piece='+first+'&list='+order+'&method='+method;
  // A v1 grid list acquires a stonecutter piece. Undo must preserve the quantities
  // and calculations when the last design that needs v2 has been removed.
  const gate = 'gw_passageways:honey_oak_arched_gate';
  const migrate=start(base+'?file=10268495&piece='+encodeURIComponent(gate)+'&list=v1.68x1&method=grid');
  {
    const {w,$,event,sums}=migrate;
    try {
      assert.equal($('piece').value,gate);
      assert.equal($('list-method').value,'grid');
      assert.deepEqual(sums(),{'Walnut Block':1,Chest:1});
      $('list-add').click();
      assert.equal($('list-method').value,'direct');
      assert.equal(new URL(w.location.href).searchParams.get('list'),'v2.68x1.344x1');
      assert.deepEqual(sums(),{'Walnut Block':1,Chest:1,'Honey Oak Block':1});
      assert.equal($('list-body').querySelectorAll('small')[1].textContent,'Stonecutter');
      $('list-body').querySelectorAll('.list-remove')[1].click();
      assert.equal($('list-method').value,'grid');
      assert.equal(new URL(w.location.href).searchParams.get('list'),'v1.68x1');
      $('list-undo').click();
      assert.equal($('list-method').value,'direct');
      event($('release'),9977827);
      assert.deepEqual(sums(),{'Dark Oak Planks':1,Chest:1,'Honey Oak Block':1});
      assert.equal($('list-method').value,'direct');
      $('list-body').querySelectorAll('.list-remove')[1].click();
      assert.equal($('list-method').value,'table');
      assert.match($('list-status').textContent,/worktables/);
      assert.deepEqual(sums(),{'Dark Oak Planks':1,Chest:1});
      $('list-undo').click();
      assert.equal($('list-method').value,'direct');
      assert.equal($('list-body').children.length,2);
    } finally {w.close();}
  }
  // Same courtyard, three generations of recipes. Check all public file IDs.
  const yardTable={'Oak Planks':3,'Gold Ingot':2,'Glowstone Dust':2,Bricks:1,Furnace:1,'Dark Oak Planks':1,Chest:1};
  const yardOrder='v2.344x1.346x2.307x2.210x1.68x1';
  const yard=start(base+'?file=9977827&piece='+first);
  {
    const {w,$,event,sums,tools}=yard;
    try {
      $('list-courtyard').click();
      assert.equal(w.location.href,link(9977827,yardOrder,'table'));
      assert.deepEqual(sums(),yardTable);
      assert(tools().includes('Ceramicist’s Worktable + 3 Terracotta'));
      assert.equal($('list-count').textContent,'7 pieces');
      event($('list-method'),'direct');
      for(const f of data.files){
        event($('release'),f.id);
        const exact=f.grid, appliance=f.hearth;
        const expected={'Honey Oak Block':3,'Gold Ingot':2,'Glowstone Dust':2,Furnace:1,Chest:1,
          [appliance?'Fired Brick Block':'Bricks']:1,[exact?'Walnut Block':'Dark Oak Planks']:1};
        assert.deepEqual(sums(),expected);
        assert.equal($('list-method').value,'direct');
        assert.equal(w.location.href,link(f.id,yardOrder,'direct'));
        assert.equal($('list-limit').hidden,appliance&&exact);
        assert.equal(tools().length,1+Number(!appliance)+Number(!exact));
        assert.deepEqual([...$('list-body').querySelectorAll('small')].map(e=>e.textContent),
          ['Stonecutter','Stonecutter','Metalsmith’s Worktable',appliance?'Crafting table':'Ceramicist’s Worktable',
            exact?'Crafting table':'Carpenter’s Worktable']);
        if (!$('newer').hidden) {
          const promoted=new URL($('newer').href);
          assert.equal(promoted.searchParams.get('method'),'direct');
          assert.equal(promoted.searchParams.get('list'),yardOrder);
        }
      }
      event($('release'),9977827);
      $('list-copy').click();await pause();
      const clip=$('list-fallback').value;
      assert.match(clip,/3 × Honey Oak Block \(Workshop\)/);
      assert.match(clip,/Compact Furnace · Crafting table/);
      assert.match(clip,/Courtyard Lantern · Metalsmith’s Worktable/);
      assert.doesNotMatch(clip,/Ceramicist’s Worktable/);
      assert(clip.endsWith(link(9977827,yardOrder,'direct')));
      $('list-clear').click();$('list-undo').click();
      assert.equal($('list-method').value,'direct');
      const opened=start(w.location.href);
      try {
        assert(opened.$('list-warn').hidden);
        assert.deepEqual(opened.sums(),sums());
        assert.equal(opened.$('list-method').value,'direct');
      } finally {opened.w.close();}
    } finally {w.close();}
  }
  // Distinct selected appliance recipe becomes shared. No stonecutter rows
  // remain, so the file switch must show the new worktable cost explicitly.
  const stove=start(link(9977827,'v2.210x3','direct'));
  try {
    assert.deepEqual(stove.sums(),{'Fired Brick Block':3,Furnace:3});
    assert(stove.$('list-setup').hidden);
    stove.event(stove.$('release'),9366577);
    assert.deepEqual(stove.sums(),{Bricks:3,Furnace:3});
    assert.equal(stove.$('list-method').value,'table');
    assert.match(stove.$('list-status').textContent,/worktables/);
    assert(!stove.$('list-setup').hidden);
    assert.equal(stove.w.location.href,link(9366577,'v2.210x3','table'));
  } finally {stove.w.close();}
  const all='v2.'+data.pieces.map((p,i)=>i+'x999').join('.');
  // 528 designs yield one piece each and need 160 extra ingredients in total.
  // Multiply all figures by the editable 999-unit cap to catch overflow or loss.
  const extras={Chest:48,Furnace:16,'Glowstone Dust':64,'Redstone Dust':32};
  const totals={
    table:{...extras,'Gold Ingot':52,'Copper Ingot':32,'Oak Planks':72,'Iron Ingot':56,'Birch Planks':32,Stone:60,
      'Block of Quartz':28,'Acacia Planks':32,'Dark Oak Planks':76,Sandstone:24,'Cobbled Deepslate':40,Terracotta:8,Bricks:16},
    direct:{...extras,'Brass Block':44,'Copper Block':24,'Honey Oak Block':72,'Iron Block':48,
      'Ivory Birch Block':32,'Limestone Block':52,'Marble Block':28,'Red Cedar Block':32,'Walnut Block':76,
      'Sandstone Block':24,'Slate Block':40,'Terracotta Block':8,'Fired Brick Block':16,
      'Gold Ingot':8,'Copper Ingot':8,'Iron Ingot':8,Stone:8}
  };
  for (const how of ['table','direct']) {
    const source=link(10268495,all,how);
    const v=start(source,true);
    try {
      const expected=Object.fromEntries(Object.entries(totals[how]).map(([k,n])=>[k,n*999]));
      assert(v.$('list-warn').hidden);
      assert.equal(v.$('list-count').textContent,'527472 pieces');
      assert.equal(v.$('list-body').children.length,528);
      assert.equal(v.waiting.size,528);
      assert.equal(v.previews.length,0);
      const show = selector => v.reveal(v.$('list-body').querySelector(selector));
      show('[data-piece="gw_signalworks:brass_strip_light"]');
      show('[data-piece="gw_storage:walnut_cabinet"]');
      await pause();
      assert.equal(v.waiting.size,526);
      assert.deepEqual(v.previews,[['gw_signalworks:brass_strip_light',10268495,'lit'],['gw_storage:walnut_cabinet',10268495,'base']]);
      assert.deepEqual(v.sums(),expected);
      assert.equal(Object.values(expected).reduce((a,b)=>a+b),688*999);
      assert.equal(v.tools().length, how==='table'?4:2);
      v.$('list-add').click();assert.match(v.$('list-feedback').textContent,/already have 999/);
      v.$('list-share').click();await pause();
      const share=v.$('list-fallback').value;
      assert.equal(share,source);
      const reopened=start(share);
      try {
        assert.equal(reopened.$('list-method').value,how);
        assert.deepEqual(reopened.sums(),expected);
        assert.equal(reopened.$('list-body').children.length,528);
      }finally{reopened.w.close();}
    } finally {v.w.close();}
  }
  const rejected=[
    link(9977827,'v2.528x1','table'),link(9977827,'v2.1x1.1x1.80x1','direct'),
    link(9977827,'v2.80x1','grid'),link(9977827,'v1.5x1','direct'),
    link(9977827,'v2.210x0','direct'),link(9977827,'v2.0210x1','table'),
    link(9366577,'v2.210x1','direct'),link(9977827,'v2.307x2','direct'),
    link(9977827,'v2.344x2','unknown'),link(9977827,'v2.344x2','direct')+'&method=table',
    link(9977827,'v2.344x1.344x1','direct'),link(9977827,'v2.344x1.68x1000','table'),
    link(9977827,'v2.344x1.','direct'),link(9977827,all+'.0x1','direct'),
    link(9977827,'v1.8x4','grid'),link(1234,'v2.344x1','table'),
    link(9977827,'v2.344x1','table').replace(first,'gw_storage%3Aobsolete'),
    link(9977827,'v2.344x1','table')+'&file=9977827',
    link(9977827,'v2.344x1','table')+'&piece='+first
  ];
  for (const url of rejected) {
    const v=start(url);
    try {
      assert(!v.$('list-warn').hidden && v.$('list-plan').hidden, url.slice(0,160));
      assert.deepEqual(v.sums(),{});
    }finally{v.w.close();}
  }
  assert.deepEqual(errors,[]);
  console.log('Grand Workshop materials verified for 87 Complete files, 528 designs, both 999-unit list round trips, v1/v2 migration and '+(bad.length+rejected.length)+' invalid links.');
}
run().catch(error => {console.error(error);process.exitCode=1;});
