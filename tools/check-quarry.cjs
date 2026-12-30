// Check the public guide's totals by consuming a simulated inventory in the shown order.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const {plan}=require('../assets/quarry.js');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const book=JSON.parse(read('tools/quarry.json'));
for(const recipes of Object.values(book.sets)){
  const g='carryandquarry:glass_shard', r='carryandquarry:oxidizer_reagent';
  for(const [item,block] of [['salt','pink_salt_block'],['limestone_powder','limestone']]) {
    const key=block+'_from_'+item, loose='carryandquarry:'+item;
    assert(!recipes[key]);
    recipes[key]={kind:'crafting_shaped',out:'carryandquarry:'+block,
      slots:[loose,loose,'',loose,loose,'','','',''],yieldCount:1,optional:'Mineral Packing'};
  }
  assert(!recipes.glass_refining);
  recipes.glass_refining={kind:'crafting_shaped',out:'carryandquarry:amorphous_impurity',
    yieldCount:1,optional:'Glass Refining',slots:[g,g,g,g,r,g,g,g,g]};
}
const Html=read('quarry/index.html');
const base='https://mcmods.esmp.app';
const records=JSON.parse(Html.split('id="q-data">')[1].split('</script>')[0]);
const installed=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const project=JSON.parse(read('catalog.json')).projects.find(p=>p.id===1720494);
const primary=project.files.filter(f=>f.role==='Primary');
const rows=read('projects/carry-quarry/index.html');
assert.equal((rows.match(/data-quarry-book="/g)||[]).length,40);
const totals={sets:Object.keys(book.sets).length,files:0,recipes:0,plans:0,current:0,shaped:0,leaves:0,templates:0,chance:0};
assert.deepEqual(records.sets,book.sets);
assert.deepEqual(records.icons,book.icons);
assert.deepEqual(records.names,book.names);
const errors=[];
function visit(query) {
  const virtualConsole=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
  const w=new JSDOM(Html,{url:base+'/quarry/?'+query,runScripts:'outside-only',virtualConsole}).window;
  w.eval(read('assets/shard-odds.js'));
  w.eval(read('assets/shard-plan.js'));
  w.eval(read('assets/quarry.js'));
  const $=n=>w.document.getElementById('q-'+n);
  function set(n,value) {
    $(n).value=value;
    $(n).dispatchEvent(new w.Event(['file','item'].includes(n)?'change':'input'));
  }
  return {w,$,set};
}
function verify(b,k,q) {
  const p=plan(b,k,q), r=b[k];
  assert.equal(p.rounds,r.kind==='chance'?q:Math.ceil(q/r.yieldCount));
  assert.equal(p.output,p.rounds*r.yieldCount);
  const successful=r.kind!=='chance';
  if (successful) assert.ok(p.output>=q && p.output-q<r.yieldCount);
  else assert.equal(p.output,0);
  assert.equal(p.steps.at(-1).key,k);
  assert.equal(new Set(p.steps.map(s=>s.key)).size,p.steps.length);
  const stock=new Map(p.goods);
  for (const [part,n]of stock) {
    assert.ok(n>0 && Number.isInteger(n));
    const matches=Object.values(b).filter(z=>r.optional!=='Mineral Packing' && z.optional!=='Mineral Packing' && z.out===part && !['special','chance'].includes(z.kind));
    if (part.startsWith('carryandquarry:')) assert.notEqual(matches.length,1,part);
  }
  for(const s of p.steps) {
    const row=b[s.key];
    assert.equal(s.output,row.yieldCount*s.runs);
    for(const id of row.slots) if(id) {
      assert.ok(stock.get(id)>=s.runs,k+' '+id);
      stock.set(id,stock.get(id)-s.runs);
    }
    stock.set(row.out,(stock.get(row.out)||0)+s.output);
  }
  assert.equal(stock.get(r.out),p.output);
  stock.delete(r.out);
  assert.deepEqual([...stock].filter(([,n])=>n).sort(),[...p.spare].sort());
  for(const [id,n] of p.spare) {
    const producer=p.steps.find(s=>b[s.key].out===id);
    assert.ok(n>0&&n<b[producer.key].yieldCount);
  }
  totals.plans++;
}
const {w,$,set}=visit('file=9856531');
assert.equal($('file').options.length,40);
assert.equal($('name').textContent,'Steel Ingot');
for (const f of primary) {
  totals.files++;
  const row=records.files.find(x=>x.id===f.id);
  assert.equal(row.url,f.pageUrl);
  assert.equal(row.loader,f.loaders[0]);
  assert.equal(row.game,f.gameVersions[0]);
  assert.equal(row.channel,f.channel);
  assert.equal(row.current,installed.rows[row.game+'|'+row.loader]['carry-quarry']===f.id);
  assert.ok(rows.includes('data-quarry-book="'+f.id+'" href="/quarry/?file='+f.id+'"'));
  const b=book.sets[row.book];
  set('file',String(f.id));
  assert.equal($('item').options.length,Object.keys(b).length);
  set('item','netherite_chisel');
  assert.equal($('source').href,f.pageUrl);
  assert.ok($('download').href.endsWith('?q='+f.id+'#file-'+f.id));
  const hasTemplate=![9860852,9306071].includes(f.id);
  assert.equal($('cost').textContent.includes('Upgrade template'),hasTemplate);
  assert.equal($('list').textContent.includes('Upgrade template'),hasTemplate);
  totals.templates+=Number(hasTemplate);
  set('item','ceramic_cream');
  const leaves=b.ceramic_cream.slots.includes('#minecraft:leaves');
  assert.equal($('cost').textContent.includes('Any leaves'),leaves);
  totals.leaves+=Number(leaves);
  set('item','amorphous_impurity');
  assert.equal($('label').textContent,'How many attempts?');
  assert.match($('result').textContent,/get none/);
  totals.chance++;
  for (const k of Object.keys(b)) {
    totals.recipes++;
    if (b[k].kind==='crafting_shaped') totals.shaped++;
    for (const q of [1,2,3,7,8,9,17,31,64,65,123,1000,4096]) verify(b,k,q);
  }
  if(row.current){
    totals.current++;
    const url=base+'/install/?game='+row.game+'&loader='+row.loader+'&mods=carry-quarry';
    const win=new JSDOM(read('install/index.html'),{url,runScripts:'outside-only'}).window;
    Object.assign(win,{File,Blob,TextDecoder,DecompressionStream});
    win.eval(read('assets/profile-archive.js'));win.eval(read('assets/install.js'));
    assert.equal(win.document.querySelectorAll('#required a[href="/quarry/?file='+f.id+'"]').length,1);
    win.close();
  }
}
assert.deepEqual(totals,{sets:5,files:40,recipes:3056,plans:39728,current:19,shaped:298,leaves:20,templates:38,chance:40});
set('file','9856531'); set('item','stainless_steel_block'); set('amount','1');
assert.match($('list').textContent,/8Limestone/);
assert.match($('waste').textContent,/3 × Limestone Powder/);
assert.equal($('steps').querySelectorAll('a').length,5);
assert.ok($('steps').querySelector('a').href.endsWith('?file=9856531&recipe=limestone_powder&amount=32'));
set('amount','4096');
for(const a of $('steps').querySelectorAll('a')) assert.ok(Number(new URL(a.href).searchParams.get('amount'))<=4096);
set('item','rope_ladder');set('amount','17');
assert.equal($('result').textContent,'Makes 24 in 3 batches · 7 extra');
assert.equal($('list').textContent,'9String9Stick');
$('copy').click();
assert.ok(!$('manual').hidden && $('text').value.includes('9 × String'));
$('share').click();
assert.equal($('text').value,base+'/quarry/?file=9856531&recipe=rope_ladder&amount=17');
set('search','limestone stair');
assert.ok([...$('item').options].every(o=>o.textContent.includes('Stairs')));
set('search','<b>nothing</b>');assert.ok($('recipe').hidden);
set('search','');assert.ok(!$('recipe').hidden);
set('item','shulker_camouflage_helmet');
assert.equal($('name').textContent,'Shulker Camouflage Helmet');
assert.equal($('diagram').textContent,'AAAAA');
set('item','bindle');assert.ok($('note').textContent.includes('Minecraft Bundle'));
for (const n of ['0','1.1','-5','4097','']) {set('amount',n);assert.ok($('plan').hidden);}
for (const query of ['file=9999999','file=9025143&recipe=cracked_limestone_bricks_from_smelting_polished_limestone_bricks','recipe=unknown','recipe=__proto__']) {
  const test=visit(query);assert.ok(test.$('recipe').hidden && !test.$('error').hidden);test.w.close();
}
// Exercise all ordered recipe-set pairs. A search result is never a substitute
// for the requested item when switching to a different installed file.
const releases=Object.keys(book.sets).map(key=>records.files.filter(f=>f.book===key));
let changedIngredients=0,unavailable=0,checked=0;
const cracked='cracked_limestone_bricks_from_smelting_';
for (const from of releases) for (const to of releases) {
  const first=from[0],last=to[0],source=book.sets[first.book],target=book.sets[last.book];
  for (const [k,filter] of [['bundle','bundle'],[cracked+'smooth_limestone_bricks','limestone'],
      [cracked+'polished_limestone_bricks','limestone'],['ceramic_cream',
        source.ceramic_cream.slots.includes('#minecraft:leaves')?'leaves':'litter']]) {
    if (!source[k]) continue;
    const view=visit('file='+first.id+'&recipe='+k+'&amount=17');
    const {w,$,set}=view;
    set('search',filter);
    assert.equal($('item').value,k);
    const oldName=$('item').selectedOptions[0].textContent;
    set('file',last.id);
    assert.equal($('search').value,'');
    assert.equal($('amount').value,'17');
    const args=new URLSearchParams(w.location.search);
    assert.equal(args.get('file'),String(last.id));
    assert.equal(args.get('recipe'),k);
    assert.equal(args.get('amount'),'17');
    if (target[k]) {
      assert.equal($('item').value,k);
      assert(!$('recipe').hidden && $('error').hidden);
      assert.equal($('source').href,last.url);
      const link=new URL($('trip').href);
      assert.equal(link.searchParams.get('make'),k+'~17');
      assert.equal(link.searchParams.get('file'),String(last.id));
      if (k==='ceramic_cream') {
        const leaves=target[k].slots.includes('#minecraft:leaves');
        if (leaves!==(filter==='leaves')) changedIngredients+=from.length*to.length;
        assert.match($('list').textContent,leaves?/51Any leaves/:/51Leaf Litter/);
        $('copy').click();
        assert($('text').value.includes(leaves?'51 × Any leaves':'51 × Leaf Litter'));
      }
    } else {
      unavailable+=from.length*to.length;
      assert($('recipe').hidden && !$('error').hidden);
      assert($('error').textContent.includes(oldName) && $('error').textContent.includes('#'+last.id));
      assert.equal($('item').value,'');
      assert($('item').selectedOptions[0].disabled);
      assert($('copy').disabled && $('share').disabled && !$('trip').hasAttribute('href'));
      const replay=visit(args.toString());
      assert(replay.$('recipe').hidden && replay.$('error').textContent.includes(oldName));
      replay.w.close();
    }
    set('file',first.id);
    assert.equal($('item').value,k);
    assert(!$('recipe').hidden && $('error').hidden);
    assert.equal($('amount').value,'17');
    assert.equal($('source').href,first.url);
    assert(!$('copy').disabled && !$('share').disabled);
    w.close();
    checked++;
  }
}
assert.equal(checked,75);
assert.equal(changedIngredients,800);
assert.equal(unavailable,474);
for(const suffix of ['file=9025143','recipe=bindle','amount=7']) {
  const {w,$,set}=visit('file=9860852&recipe=bundle&amount=17&'+suffix);
  assert($('recipe').hidden && !$('error').hidden && $('copy').disabled);
  assert.match($('error').textContent,/repeats/);
  set('file','9856531');
  assert($('recipe').hidden);
  set('item','rope_ladder');
  assert(!$('recipe').hidden && $('error').hidden && !$('copy').disabled);
  w.close();
}
Object.assign(totals,{switchCases:checked,changedIngredients,unavailable});
assert.deepEqual(errors,[]);
w.close();
console.log(JSON.stringify(totals));
