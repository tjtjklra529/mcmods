// Run with Node. Check the planner independently of the page's rendering.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const data=require('./fletching.json'),api=require('./fletching-core.js')(data);
const read=name=>fs.readFileSync(path.resolve(__dirname,'..',name),'utf8');
const page=read('fletching/index.html');
const catalog=JSON.parse(read('catalog.json')).projects;
const mod=catalog.find(row=>row.id===1821831);
assert.deepEqual(JSON.parse(page.split('id="example-data">')[1].split('</script>')[0]),data);
for (const name of ['core','ui']) assert(page.includes(read('tools/fletching-'+name+'.js')));
for(const k of Object.values(data.files)){
  const file=mod.files.find(f=>f.id===k);
  assert.deepEqual(file.gameVersions,['26.1.2']);
  assert(page.includes('href="'+file.pageUrl+'"'));
}
assert.equal((page.match(/href="https:\/\/www.curseforge.com\//g)||[]).length,3);
assert.equal((read('projects/'+mod.slug+'/index.html').match(/href="\/fletching\/"/g)||[]).length,1);
assert.equal(api.coreMap.size,15);assert.equal(api.keys.size,12);assert.equal(api.shaftMap.size,4);
const coreIds=[...api.coreMap.keys()],all=[...api.keys.values()].map(m=>api.trim(m.items[0]));
const sets=[[]];
for(const id of all)for(const set of [...sets])if(set.length<3)sets.push([...set,id]);
assert.equal(sets.length,299);
let verified=0,allPotions=0,rejected=0;
function check(p) {
  const v=api.calculate(p);
  assert.deepEqual(api.decode(api.encode(p)),p);
  const a=p.type==='arrows', r=p.type==='rework', quantity=a?Math.ceil(p.qty/8):p.qty;
  assert.equal(v.count,a?quantity*8:quantity);
  assert.equal(v.batches,quantity);
  assert.equal(v.steps.length,(a?1:0)+Math.max(a?0:1,Math.ceil((p.effects.length+p.dyes.length)/2)));
  if(a){
    assert.equal(v.steps.at(-1).kind,'assemble');
    assert.equal(v.steps.at(-1).output,'8 arrows');
    assert.equal(v.steps.at(-1).slots[1],api.pretty(p.shaft));
    assert.equal(v.steps.at(-1).slots[2],'Feather');
  }
  let needed=[r?'arrow':p.core,...p.effects,...p.dyes,...(a?[p.shaft,'feather']:[])];
  const count={};
  for(const key of needed){
    const label=api.pretty(key);
    count[label]=(count[label]||0)+quantity;
  }
  assert.deepEqual(Object.fromEntries(v.bill),count);
  assert.equal(v.bottles,p.effects.filter(id=>id.includes('~')||id==='honey_bottle').length*quantity);
  const uses=v.steps.flatMap(step=>step.slots.filter(Boolean)).filter(name=>!name.startsWith('Previous '));
  assert.deepEqual(uses.sort(),needed.map(api.pretty).sort());
  assert.equal(v.steps[0].slots[r?2:0],api.pretty(r?'arrow':p.core));
  for (const step of v.steps.slice(1))assert.equal(step.slots[r?2:0],r?'Previous arrow':'Previous shot');
  verified++;
  return v;
}
const sample={...api.initial(),effects:[]};
for(const core of coreIds)for(const shaft of [null,...api.shaftMap.keys()])for(const effects of sets){
  const cfg={...sample,qty:17,type:shaft?'arrows':'shots',core,shaft:shaft||'stick',effects};
  const calc=check(cfg);
  assert(calc.stat.speed<=1.5 && calc.stat.gravity>=0.5);
}
for (const effect of data.modifiers)for (const item of effect.items)
  for(const dye of api.dyeMap)for(const type of api.types){
    check({...sample,type,qty:3,effects:[api.trim(item)],dyes:[dye,dye]});
  }
for(const [id,m]of api.finishMap){
  if(!m.potion)continue;
  check({...sample,effects:[id,'honey_bottle','wind_charge'],dyes:['blue_dye','green_dye'],qty:65});
  assert(!api.valid({...sample,effects:[id,id]}));allPotions++;
}
for(const qty of [1,7,8,9,16,63,64,65,4096])check({...sample,qty});
// A string is invalid in memory. URL segments are text by definition, so /8/ decodes to the number 8.
assert(!api.valid({...sample,qty:'8'}));
assert.equal(api.decode(api.encode(sample)).qty,8);
for(const p of [{qty:0},{qty:4097},{qty:1.75},{type:'spectral_arrow'},{shaft:'bone'},
    {core:'flint_and_steel'},{effects:['sugar','redstone']},{effects:['snowball','ice']},
    {effects:['honey_bottle','cobweb']},{effects:['potion~water']},{effects:all.slice(0,4)},
    {dyes:['blue_dye','red_dye','gray_dye']},{dyes:['water']},{effects:['constructor']}]){
  const cfg={...sample,...p};assert(!api.valid(cfg));
  assert.throws(()=>api.calculate(cfg));assert(!api.decode(api.encode(cfg)));rejected++;
}
for(const url of ['1','',api.encode(sample)+'/','2/shots/12/flint/stick//',api.encode(sample).replace('/8/','/08/'),'a'.repeat(500)]){
  assert(!api.decode(url));rejected++;
}
assert(api.calculate({...sample,type:'rework'}).status);
assert.equal(check({...sample,shaft:'breeze_rod',qty:33,effects:['breeze_rod']}).bill.find(r=>r[0]==='Breeze Rod')[1],10);
assert.equal(check({...sample,core:'quartz',shaft:'breeze_rod',effects:['sugar']}).stat.speed,1.5);
assert.equal(check({...sample,core:'iron_nugget',shaft:'stick',effects:['iron_ingot']}).stat.damage,3);
assert.equal(check({...sample,core:'iron_nugget',type:'rework',effects:['iron_ingot']}).stat.damage,2.5);
console.log(JSON.stringify({files:3,coreIds:coreIds.length,sets:sets.length,verified,allPotions,rejected}));
