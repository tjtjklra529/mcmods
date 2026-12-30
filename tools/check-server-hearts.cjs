// Static site tests. No Minecraft or network access.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const {JSDOM, VirtualConsole} = require('jsdom');
const read = k => fs.readFileSync(path.resolve(__dirname,'..',k),'utf8');
const rules = JSON.parse(read('tools/server-hearts.json'));
const releases = JSON.parse(read('catalog.json')).projects.find(p=>p.id === 1823067).files;
const plugins = releases.filter(f => f.role === 'Primary');
const games = [...new Set(plugins.flatMap(f=>f.gameVersions))];
const sorted = set => [...set].map(Number).sort((a,b)=>a-b);
const tested = plugins.filter(f=>Object.keys(rules[f.id].paper).length);
assert.deepEqual([releases.length,plugins.length,games.length,tested.length],[117,45,16,10]);
assert.deepEqual(sorted(Object.keys(rules)),sorted(plugins.map(f=>f.id)));
assert.deepEqual(sorted(tested.map(f=>f.id)),sorted(plugins.filter(f=>f.filename.includes('-0.0.5-') && f.loaders.includes('Paper')).map(f=>f.id)));
const url = 'https://mcmods.esmp.app/projects/cinder-tyrant-server-edition/';
const html = read('projects/cinder-tyrant-server-edition/index.html');
const js = read('assets/server-hearts.js');
const errors=[];
function open(suffix) {
  const {window:w} = new JSDOM(html,{url:url+suffix,runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(e))});
  const d=w.document, all=q=>[...d.querySelectorAll(q)], find=q=>d.querySelector(q);
  w.fetch=()=>assert.fail('Unexpected request');
  assert(find('.odds-calculator').hidden);
  assert.match(find('#heart-odds').textContent,/35%/);
  w.eval(read('assets/filter.js'));
  w.eval(js.replace('  function paint(reset)', '  window.dist = distribution;\n  function paint(reset)'));
  const form=find('[data-filters]');
  const change = values => {
    for(const [k,v] of Object.entries(values)){
      const field=form.elements.namedItem(k);
      field.value=v;
      assert.equal(field.value,v,k);
    }
    form.dispatchEvent(new w.Event('input',{bubbles:true}));
  };
  const visible = () => sorted(all('[data-record]:not([hidden])').map(r=>r.id.slice(5)));
  return {w,d,find,all,form,change,visible};
}
const {w,find,all,form,change,visible}=open('#heart-odds');
assert.equal(find('#heart-odds').open,true);
assert.equal(find('.odds-calculator').hidden,false);
assert.deepEqual(visible(),sorted(releases.map(x=>x.id)));
for(const f of releases) {
  const el=find('#file-'+f.id);
  assert(el.querySelector('a[href="'+f.downloadUrl+'"]'));
  const r=rules[f.id];
  assert.equal(el.hasAttribute('data-revival'),Boolean(r&&Object.keys(r.paper).length));
  const note=el.querySelector('details').textContent;
  assert.equal(note.includes('let your health bar settle'),!!r);
  if (!r)continue;
  const fire={basic:'only those four',projectile:'fireball projectiles',fireball:'credited attacker',
    'campfire-fireball':'campfires and both fireball','campfire-tag':'fire damage tag'};
  assert(note.includes(fire[r.fire]),String(f.id));
  for (const [game,n] of Object.entries(r.paper))assert(note.includes(game+' (Paper #'+n+')'));
}
const pairLinks = all('.ct-pair a');
const pairPins = require('./cinder-server-picker.json');
assert.equal(pairLinks.length,70);
assert.deepEqual(pairLinks.map(a=>a.closest('li').id.slice(5)).sort(),Object.keys(pairPins).sort());
for(const a of pairLinks) {
  const id = a.closest('li').id.slice(5);
  assert.equal(a.href,'https://wiki.mcmods.esmp.app/mods/cinder-tyrant-server-edition/?ctFile='+id+'#check-your-pack');
  assert.equal(pairPins[id],require('./release-digests.json')[id]);
}
change({q:'kiln shard'});
assert.deepEqual(visible(),sorted(plugins.map(f=>f.id)));
assert.equal(all('a[href$="/mods/cinder-tyrant-server-edition/#use-a-kiln-shard"]').length,45);
change({q:''});
let filters=0;
for(const game of ['',...games]) for(const loader of ['','Paper','CraftBukkit','Spigot','Fabric','Forge','NeoForge']) {
  change({game,loader,revival:'checked'});
  assert.deepEqual(visible(),sorted(tested.filter(f=>(!game||f.gameVersions.includes(game))&&(!loader||f.loaders.includes(loader))).map(f=>f.id)));
  filters++;
}
change({game:'1.20.3',loader:'Spigot',role:'Primary',q:'10020052'});
assert(!find('[data-empty]').hidden);
find('.odds-reset').click();
assert.deepEqual(visible(),[10020052]);
assert.equal(form.elements.game.value,'1.20.3');
assert.equal(form.elements.loader.value,'Spigot');
assert(!w.location.search.includes('revival'));
change({q:'',game:'',loader:'',role:'',revival:'checked'});
assert.equal(visible().length,10);
assert.equal(new URL(w.location.href).searchParams.get('revival'),'checked');
let deep=open('?revival=checked&loader=Paper&game=1.21.8#files');
assert.deepEqual(deep.visible(),[10227148]);
assert(!deep.find('#heart-odds').open);
deep.w.close();

const start=find('#hearts-start'), end=find('#hearts-end'), keep=find('#hearts-keep');
const emit=e=>e.dispatchEvent(new w.Event('input',{bubbles:true}));
const clickTrial = k => find('[data-trial="'+k+'"]').click();
const expected = new Intl.NumberFormat('en',{style:'percent',maximumFractionDigits:2});
const chance=()=>find('[data-probability]').textContent;
const result=()=>find('[data-result]').textContent;
const check=(n,k,p)=>{
  assert.equal(result(),k+' kept · '+(n-k)+' removed from your row');
  assert.equal(chance(),(p<0.0001?'Less than 0.01%':expected.format(p))+' chance');
  assert.equal(all('.odds-bars span').length,n+1);
  assert(all('.odds-bars span')[k].hasAttribute('data-selected'));
  assert(end.getAttribute('aria-valuetext').includes(chance()));
};
// Independent integer weights. Compare every bin, including tails, with the production recurrence.
let weights=[1n], denominator=1n, bins=0, rendered=0;
for(let n=1;n<=128;n++){
  weights=Array.from({length:n+1},(_,k)=>(weights[k]??0n)*13n+(weights[k-1]??0n)*7n);
  denominator*=20n;
  assert.equal(weights.reduce((a,b)=>a+b),denominator);
  const odds=w.dist(n,false), allKept=w.dist(n,true);
  for(let k=0;k<=n;k++){
    const p=Number(weights[k])/Number(denominator);
    assert(Math.abs(odds[k]-p)<=p*1e-12,[n,k,odds[k],p].join(' '));
    assert.equal(allKept[k],Number(n===k));
    bins++;
  }
  start.value=n;emit(start);
  for(const k of new Set([0,Math.floor(n*.35),n])){
    end.value=k;emit(end);
    check(n,k,odds[k]);
    rendered++;
  }
  keep.click();
  assert(end.hidden&&end.disabled);
  assert.equal(result(),n+' kept · 0 removed from your row');
  assert.equal(chance(),'All Hearts stay equipped');
  keep.click();
  assert(!end.hidden&&!end.disabled);
}
keep.click();
clickTrial(47);
assert.equal(result(),'47 kept · 81 removed from your row');
clickTrial(42);
assert.equal(result(),'42 kept · 86 removed from your row');
assert.equal(start.value,'128');
assert.equal(keep.checked,false);
w.close();
const setup=read('server-plugins/index.html');
const {plans}=JSON.parse(setup.split('data-server-data>')[1].split('</script>')[0]);
let routes=0;
for (const plan of plans) for(const pick of plan.picks){
  const cinder=Boolean(rules[pick.jar]);
  assert.equal(pick.note.includes('After respawning'),cinder);
  if(cinder) routes++;
}
assert(routes>0);
assert.deepEqual(errors,[]);
console.log(JSON.stringify({jars:plugins.length,paper:tested.length,games:games.length,filters,bins,rendered,routes}));
