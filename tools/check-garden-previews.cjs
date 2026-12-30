// Check installer imports, launch logs, package identity and search without making web requests.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const embedded=(f,k)=>JSON.parse(read(f).split('id="'+k+'"')[1].replace(/^[^>]*>/,'').split('</script>')[0]);
const data=embedded('install/index.html','plan-data'),keys=embedded('launch/index.html','example-data').keys;
const pinned=embedded('install/index.html','profile-loaders');
const {analyzeProfile,resolve}=require('../assets/install.js'), scan=require('./launch-scan.js');
const slug='heedless-horticulture',base='https://www.curseforge.com/minecraft/mc-mods/';
const garden=embedded('projects/'+slug+'/index.html','download-options')[slug];
const catalog=JSON.parse(read('catalog.json')).projects.find(p=>p.id===1821928);
const previews=catalog.files.filter(f=>/^26\.3 /.test(f.gameVersions[0]));
const apiByGame=[8307080,8385904,null,8450092,8525706,8527200,8616111,8631844,8722594,8784341,8805306,8831858,8842669,8852207,8859051,8882089];
const names=[...Array.from({length:10},(_,i)=>'26.3 Snapshot '+(i+1)),
  ...['Pre-Release','Release Candidate'].flatMap(kind=>[1,2,3].map(n=>'26.3 '+kind+' '+n))];
const sorted=names.filter(name=>previews.some(f=>f.gameVersions[0]===name));
assert(previews.length>0&&previews.length<=15);
assert.equal(sorted.length,previews.length);
assert.equal(garden.choices.length,14+previews.length);
assert.equal(garden.choices[0][0],'26.3');
assert.deepEqual(embedded('index.html','download-options')[slug],garden);
const control='26.3|Fabric', ideas='26.3 Snapshot 6|Fabric';
assert.equal(data.rows[control][slug],9751439);
assert.equal(data.rows['26.3|Quilt'][slug],9751439);
assert.equal(data.rows['26.3|Forge'][slug],9751606);
assert.equal(data.rows['26.3|NeoForge'][slug],9751498);
assert.equal(pinned.loaders[control],'fabric-0.19.5');
assert.deepEqual(resolve(data,control,[slug]).libraries,[8882089]);
assert.equal(data.rows[ideas]['ideas-workshop'],9858587);
assert.deepEqual(resolve(data,ideas,['ideas-workshop']).libraries,[8528275,8527200]);
if (data.rows[ideas][slug]) {
  const plan=resolve(data,ideas,[slug,'ideas-workshop']);
  assert.deepEqual(plan.libraries,[8527200,8528275]);
  assert.equal(plan.mods.length,2);
}
assert(!data.rows['26.3 Snapshot 3|Fabric']);
const stats={profiles:0,logAliases:0,wrong:0,crossed:0,olderLoader:0,files:[],apis:[],bytes:0,archives:0,typed:0,menus:0};
function profile(game,mod,api,loader='0.19.5') {
  return analyzeProfile(JSON.stringify({manifestType:'minecraftModpack',manifestVersion:1,
    minecraft:{version:game,modLoaders:[{id:'fabric-'+loader,primary:true}]},
    files:[{fileID:mod,projectID:1821928,required:true},{fileID:api,projectID:306612,required:true}]}),data);
}
function archive(id,dir,...parts) {
  if(!dir)return;
  const bytes=fs.readFileSync(path.join(dir,...parts));
  assert.deepEqual(data.pins[id],[bytes.length,crypto.createHash('sha256').update(bytes).digest('hex')]);
  stats.bytes+=bytes.length;
  stats.archives++;
}
const guide=mc=>'https://wiki.mcmods.esmp.app/mods/'+slug+'/?'+new URLSearchParams({mc,loader:'Fabric'})+'#check-your-files';
const errors=[], vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const w=new JSDOM(read('index.html'),{url:'https://mcmods.esmp.app/',runScripts:'outside-only',virtualConsole:vc}).window;
w.fetch=w.open=()=>assert.fail('Unexpected network request');
const d=w.document, dialog=d.getElementById('download-picker');
dialog.showModal=()=>{dialog.open=true;};
dialog.close=()=>{dialog.open=false;};
const pick=k=>d.getElementById('pick-'+k);
w.eval(read('assets/picker.js'));
const choose=(k,value,event='change')=>{
  const field=pick(k);
  if(typeof value==='boolean')field.checked=value;
  else field.value=value;
  field.dispatchEvent(new w.Event(event,{bubbles:true}));
};
choose('project',slug);
d.querySelector('.quick-pick button').click();
assert(dialog.open);
assert.equal(pick('version').textContent,'26.3');
assert(!pick('snap').checked);
choose('snap',true);
for(const [i,name] of [...sorted,'26.3'].entries()){
  choose('game',String(i),'input');
  assert.equal(pick('version').textContent,name);
  choose('loader','Fabric');
  assert.equal(pick('one').href,base+slug+'/download/'+data.rows[name+'|Fabric'][slug]);
  if(name!=='26.3'){
    const link=dialog.querySelector('[data-inventory-notice="Match the 26.3 preview"] a');
    assert.equal(link.textContent,'Check your files');
    assert.equal(link.href,guide(name));
  } else assert(!dialog.querySelector('[data-inventory-notice="Match the 26.3 preview"]'));
  stats.menus++;
}
choose('snap',false);
assert.equal(pick('version').textContent,'26.3');
dialog.close();
w.eval(read('assets/filter.js'));
const form=d.querySelector('[data-filters]');
function search(q){
  for(const [name,v] of Object.entries({q,game:'',loader:'',kind:''})) form.elements.namedItem(name).value=v;
  form.dispatchEvent(new w.Event('input',{bubbles:true}));
  return [...d.querySelectorAll('[data-record]:not([hidden]) a[href*="/heedless-horticulture/download/"]')]
    .filter(a=>!a.closest('[hidden]')).map(a=>a.href);
}
for (const f of previews) {
  const n=f.id,name=f.gameVersions[0],pair=name+'|Fabric',api=apiByGame[names.indexOf(name)];
  const [,phase,count]=name.match(/^26\.3 (Snapshot|Pre-Release|Release Candidate) (\d+)$/);
  const family=({'Snapshot':'snapshot','Pre-Release':'pre','Release Candidate':'rc'})[phase];
  const game='26.3-'+family+'-'+count,alias='26.3-'+(family==='snapshot'?'alpha':family)+'.'+count;
  assert(api,game);
  assert.equal(f.filename,'heedless-horticulture-0.0.3-fabric-'+game+'.jar');
  assert.deepEqual(f.gameVersions,[name]);
  assert.deepEqual(f.loaders,['Fabric']);
  assert.deepEqual(f.java,['Java 25']);
  assert.deepEqual(f.environments,['Client','Server']);
  assert.deepEqual(f.dependencies.map(dep=>dep.fileId),[api]);
  assert.equal(f.dependencies[0].fileUrl,base+'fabric-api/files/'+api);
  assert.equal(data.rows[pair][slug],n);
  assert.deepEqual(data.runtime.mods[n],[25,'0.19.5',null]);
  assert.deepEqual(data.builds[n].required,[api]);
  assert.deepEqual(resolve(data,pair,[slug]).libraries,[api]);
  assert(!pinned.loaders[pair]&&!pinned.beta.includes(n));
  assert.deepEqual(garden.choices.filter(c=>c[0]===name),[[name,'Fabric','',n,null]]);
  assert.equal(garden.files[n].url,base+slug+'/download/'+n);
  const notices=data.itemAdvice.filter(x=>x.files.includes(n)&&x.label==='Check your files');
  assert.equal(notices.length,1);
  assert.equal(notices[0].url,guide(name));
  assert(notices[0].text.includes(name+' with '+data.libraries[api].name+'.'));
  assert.equal(notices[0].text.includes('two prickly cushion recipes'),names.indexOf(name)<2);
  const filename='fabric-api-'+data.libraries[api].name.split(' ')[2]+'.jar';
  archive(n,process.env.MCMODS_GARDEN_ROOT,'dist','0.0.3','fabric-26.3-snapshots',game,f.filename);
  archive(api,process.env.MCMODS_PREVIEW_APIS,filename);
  for(const g of [game,alias,name]){
    assert.equal(scan('Loading Minecraft '+g+' with Fabric Loader 0.19.5',keys).game,name,g);
    stats.logAliases++;
    const p=profile(g,n,api);
    assert.deepEqual(p.apiIssues,[]);
    assert.equal(p.pair,pair);
    assert(p.plan.mods.some(m=>m.id===n));
    stats.profiles++;
    assert.deepEqual(search('Heedless Horticulture '+g+' Fabric'),[f.downloadUrl],g);
    stats.typed++;
  }
  for(const other of previews){
    if(n===other.id)continue;
    const a=other.dependencies[0].fileId;
    const issues=profile(alias,n,a).apiIssues;
    assert(issues.some(issue=>issue.id===a&&issue.mods.includes(n)&&issue.pick===api&&!issue.present),JSON.stringify({name,n,a,issues}));
    stats.wrong++;
    assert(!profile(game,other.id,api).plan?.mods?.some(m=>m.id===other.id));
    stats.crossed++;
  }
  const old=profile(alias,n,api,'0.19.3');
  assert(JSON.stringify(old.issues).includes('0.19.5'));
  stats.olderLoader++;
  assert(!profile('26.3',n,api).plan?.mods?.some(m=>m.id===n));
  stats.files.push(n);
  stats.apis.push(api);
}
for(const g of ['26.3-snapshot-3','26.3-alpha.3','26.3-rc-4','26.3-pre.4']){
  assert.equal(scan('Loading Minecraft '+g+' with Fabric Loader 0.19.5',keys).game,'unlisted');
  assert.deepEqual(search('Heedless Horticulture '+g+' Fabric'),[],g);
}
assert.deepEqual(search('Heedless Horticulture 26.3 Fabric'),[base+slug+'/download/9751439']);
assert.deepEqual(errors,[]);
assert.equal(stats.wrong,previews.length*(previews.length-1));
assert.equal(stats.files.length,previews.length);
w.close();
console.log(JSON.stringify(stats));
