// Check 26.4 Fabric snapshot aliases, exact API builds, crossed files and local byte pins.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const embedded=(f,k)=>JSON.parse(read(f).split('id="'+k+'"')[1].replace(/^[^>]*>/,'').split('</script>')[0]);
const data=embedded('install/index.html','plan-data'),keys=embedded('launch/index.html','example-data').keys;
const {analyzeProfile,apiConflicts}=require('../assets/install.js'),scan=require('./launch-scan.js');
const slug='heedless-horticulture',base='https://www.curseforge.com/minecraft/mc-mods/';
const garden=embedded('projects/'+slug+'/index.html','download-options')[slug];
assert.deepEqual(embedded('index.html','download-options')[slug],garden);
const apis=[8949691,9009719,9081661,9171702,9268649,9344888,9424393,9557741,9716962];
const stats={profiles:0,logAliases:0,wrong:0,olderLoader:0,files:[],apis:[],bytes:0,archives:0};
const root=process.env.MCMODS_GARDEN_ROOT;
function profile(game,mod,api,loader='0.20.0') {
  return analyzeProfile(JSON.stringify({manifestType:'minecraftModpack',manifestVersion:1,
    minecraft:{version:game,modLoaders:[{id:'fabric-'+loader,primary:true}]},
    files:[{fileID:mod,projectID:1821928,required:true},{fileID:api,projectID:306612,required:true}]}),data);
}
function archive(id,...parts) {
  if(!root)return;
  const bytes=fs.readFileSync(path.join(root,...parts));
  assert.deepEqual(data.pins[id],[bytes.length,crypto.createHash('sha256').update(bytes).digest('hex')]);
  stats.bytes+=bytes.length;
  stats.archives++;
}
assert.equal(garden.choices.length,14);
assert.equal(Object.keys(garden.files).length,13);
assert.equal(garden.choices[0][0],'26.3');
for(let i=1;i<=10;i++) {
  const name='26.4 Snapshot '+i,slugGame='26.4-snapshot-'+i,alias='26.4-alpha.'+i;
  const pair=name+'|Fabric',mod=data.rows[pair][slug],api=apis[Math.min(i,9)-1];
  assert.deepEqual(garden.choices.filter(c=>c[0]===name),[[name,'Fabric','',mod,null]]);
  assert.deepEqual(data.builds[mod].required,[api]);
  for(const g of [slugGame,alias]) {
    assert.equal(scan('Loading Minecraft '+g+' with Fabric Loader 0.20.0',keys).game,name);
    stats.logAliases++;
  }
  if (![4,5].includes(i)) continue;
  const ver=(i===4?'0.163.0':'0.164.1')+'+26.4';
  const file=garden.files[mod], label='fabric-api-'+ver+'.jar';
  assert.equal(file.name,slug+'-0.0.3-fabric-'+slugGame+'.jar');
  assert.equal(file.url,base+slug+'/download/'+mod);
  assert.deepEqual(file.requires,[['Fabric API '+ver,base+'fabric-api/files/'+api]]);
  assert.equal(file.inventoryNotices.length,2);
  assert(file.inventoryNotices[1][1].includes(label));
  assert.deepEqual(data.runtime.mods[mod],[25,'0.20.0',null]);
  assert.deepEqual(data.runtime.libraries[api],[25,i===4?'0.19.3':'0.20.0',null]);
  assert.deepEqual(apiConflicts(data,[mod,api],pair,'0.20.0'),[]);
  for(const g of [name,slugGame,alias]) {
    const p=profile(g,mod,api);
    assert.deepEqual(p.apiIssues,[]);
    assert(p.plan.mods.some(m=>m.id===mod));
    stats.profiles++;
  }
  for(const wrong of apis.filter(a=>a!==api)) {
    const issue=profile(alias,mod,wrong).apiIssues.find(x=>x.id===wrong&&x.mods.includes(mod));
    assert(issue);
    assert.equal(issue.pick,api);
    assert(!issue.present);
    assert(issue.text.includes(ver));
    if(wrong>api)assert(issue.text.includes('Newer API files'));
    stats.wrong++;
  }
  const old=profile(alias,mod,api,'0.19.3');
  assert(JSON.stringify(old.issues).includes('0.20.0'));
  stats.olderLoader++;
  archive(mod,'dist','0.0.3','fabric-backports',slugGame,file.name);
  archive(api,'build','installed-server-smoke',slugGame,'mods',label);
  stats.files.push(mod);
  stats.apis.push(api);
}
for (const g of ['26.4','26.4-alpha.11','26.4-snapshot-11','26.1-snapshot']) {
  assert(!profile(g,stats.files[0],stats.apis[0]).plan?.mods?.some(m=>stats.files.includes(m.id)));
}
assert.equal(stats.wrong,16);
assert.equal(stats.logAliases,20);
console.log(JSON.stringify(stats));

