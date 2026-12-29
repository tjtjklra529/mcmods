// Verify both the exact historic rows and the five current 26.x player choices.
'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { JSDOM, VirtualConsole } = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const {catalog,packWarnings,analyzeProfile} = require(path.join(root,'assets/install.js'));
const slug = 'cinder-tyrant', base = 'https://mcmods.esmp.app/', outlines = 9972876;
const route = 'projects/'+slug+'/', guide = 'https://wiki.mcmods.esmp.app/mods/cinder-tyrant/#cracked-ember-egg';
const all = JSON.parse(read('catalog.json')).projects;
const files = all.find(p=>p.id===1762839).files;
const file = id => files.find(f=>f.id===id);
const pack = files.find(f=>f.emberEggProfiles), n = pack.id;
const plan = JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index} = catalog(plan);
const warnings = (game,...ids) => packWarnings(plan,ids,game,index);
const matches = {
  '26.1':[9857763,9563281], '26.1.1':[9857766,9563255], '26.1.2':[9857370,9563258],
  '26.2':[9857328,9563234,9856997], '26.3':[9862301,9306442,9630291,9854649]
};
const eligible = Object.values(matches).flat();
const sorted = list => [...list].sort((a,b)=>a-b);
const attached = all.flatMap(p=>p.files).filter(f=>f.emberEggPackId===n);
assert.deepEqual(sorted(attached.map(f=>f.id)),sorted(eligible));
assert.deepEqual(sorted(plan.extras[n].companions),sorted(eligible));
assert.deepEqual(pack.environments,['Client']);
assert.deepEqual(pack.loaders,['Fabric']);
assert.deepEqual(pack.gameVersions,Object.keys(matches));
assert(!('testedPlatforms' in pack));
assert.equal(pack.role,'Resource pack');
assert.equal(pack.parentId,9862301);
assert.equal(plan.extras[n].slot,'emberEggPackId');
assert.equal(plan.ownerByFile[n],1762839);
assert.deepEqual(plan.pins[n],[pack.bytes,pack.sha256]);
assert(!plan.builds[n] && !plan.history[n] && !plan.serverFiles.items[n]);
assert.equal(plan.extras[n].url,pack.downloadUrl);
assert.equal(plan.extras[n].details,pack.pageUrl);
const errors = [], totals = {file:n,affected:0,current:0,archived:0,playerLists:0,serverLists:0,picker:0,exact:0,excluded:0};
const tick = () => new Promise(resolve=>setImmediate(resolve));
function open(page, query, scripts) {
  const {window:w} = new JSDOM(read(page+'index.html'),{url:base+page+query,runScripts:'outside-only',
    virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(String(e)))});
  const d=w.document,get=id=>d.getElementById(id),dialog=get('download-picker');
  if(dialog){dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};}
  w.fetch=w.open=()=>assert.fail('Unexpected request');
  for(const name of scripts)w.eval(read('assets/'+name+'.js'));
  return {w,d,get,dialog};
}
const ui = open(route,'',['release-index','picker','filter']);
const {get,dialog} = ui;
const button = ui.d.querySelector('.project-head .pick-open'), jump = ui.d.querySelector('.project-head .pick-result');
function visit(query){
  ui.w.history.replaceState({},'','/'+route+query);
  ui.w.dispatchEvent(new ui.w.Event('popstate'));
  assert(!dialog.open && !dialog.querySelector('#pick-one[href],#pick-details[href],.pick-extras'));
}
async function check(){
  const library = open('resource-packs/','',[]);
  for (const w of [ui,library]){
    const row=w.get('file-'+n);
    assert.equal(row.querySelector('a.button').href,pack.downloadUrl);
    assert(row.querySelector('a[href="'+guide+'"]'));
    assert(row.textContent.includes('CurseForge lists '+pack.curseForgeGameVersions.join(', ')));
    assert.match(row.textContent,/offline/);
    assert.match(row.textContent,/untested/);
    assert.match(row.textContent,/resourcepacks/);
  }
  library.w.close();
  for(const [game,ids] of Object.entries(matches)){
    const primary=ids[0], query='?game='+game+'&loader=Fabric';
    const options=sorted(primary===9862301 ? [outlines,n] : [n]);
    assert.equal(plan.rows[game+'|Fabric'][slug],primary);
    assert.deepEqual(plan.builds[primary].optional,options);
    for (const number of ids){
      visit(query+'&q='+number+'#file-'+number);
      const row=get('file-'+number);
      assert(!row.hidden);
      assert.equal(row.querySelector('h3').textContent,file(number).name);
      assert.equal(row.querySelector('a.button').href,file(number).downloadUrl);
      assert.equal(row.querySelectorAll('a[href="'+pack.downloadUrl+'"]').length,1);
      assert(row.querySelector('a[href="'+guide+'"]'));
      assert.deepEqual(warnings(game,number,n),[]);
      const manifest={manifestType:'minecraftModpack',manifestVersion:1,
        minecraft:{version:game,modLoaders:[{id:'fabric-0.19.5',primary:true}]},
        files:[number,n].map(fileID=>({fileID,projectID:1762839,required:true}))};
      const imported=analyzeProfile(JSON.stringify(manifest),plan);
      assert.deepEqual(imported.packs,[]);
      assert(imported.plan.mods.some(m=>m.id===primary && m.key===slug));
      button.click();
      if(number===primary){
        assert(dialog.open);
        assert.equal(get('pick-version').textContent,game);
        assert.equal(get('pick-one').href,file(number).downloadUrl);
        assert(get('pick-both').hidden);
        const details=dialog.querySelector('.pick-optional');
        assert(details && !details.open);
        assert.deepEqual(sorted([...details.querySelectorAll('a')].map(a=>Number(a.href.split('/').pop()))),options);
        assert.match(details.textContent,/above Fabric Mods/);
        assert.match(details.textContent,/untested/);
        assert.equal(details.textContent.includes('above or below'),game==='26.3');
        totals.current++; totals.picker++;
      }else{
        assert(!dialog.open && button.disabled && jump.hash==='#file-'+number);
        assert(plan.history[number] && !plan.builds[number]);
        totals.archived++;
      }
      totals.affected++;
    }
    visit(query+'&q='+n+'#file-'+n);
    button.click();
    assert(!dialog.open && !jump.hidden && button.disabled && jump.hash==='#file-'+n);
    assert(!get('file-'+n).hidden);
    totals.exact++;
    const list=open('install/',query+'&mods='+slug,['install']);
    const rows=id=>[...list.get(id).children].map(r=>Number(r.dataset.file));
    const share=async()=>{list.get('copy-list').click();await tick();return list.get('copy-fallback').value;};
    assert(rows('required').includes(primary));
    assert.deepEqual(sorted(rows('extra-list')),options);
    const text=await share();
    assert(text.includes(pack.downloadUrl) && text.includes('above Fabric Mods') && text.includes('untested'));
    assert.equal(text.includes(file(outlines).downloadUrl),game==='26.3');
    assert.equal(text.includes('above or below'),game==='26.3');
    totals.playerLists++;
    list.get('host').click();
    assert.deepEqual(rows('extra-list'),[]);
    assert(!rows('required').includes(n));
    const server=await share();
    assert(!server.includes(pack.downloadUrl) && !server.includes('Cracked Ember Egg'));
    totals.serverLists++;
    list.get('player').click();
    assert.deepEqual(sorted(rows('extra-list')),options);
    list.w.close();
  }
  assert.deepEqual(warnings('26.3',9862301,outlines,n),[]);
  assert.equal(warnings('1.21.1',9964750,n)[0].pick,null);
  assert.equal(warnings('26.3',9751439,n)[0].pick,null);
  for(const query of ['?game=1.21.1&loader=Fabric','?game=26.3&loader=Quilt']){
    visit(query+'&q='+n+'#file-'+n);
    assert(button.disabled && jump.hidden && get('file-'+n).hidden);
    totals.excluded++;
  }
  assert.deepEqual(errors,[]);
  ui.w.close();
  console.log(JSON.stringify(totals));
}
check().catch(e=>{console.error(e);process.exitCode=1;});
