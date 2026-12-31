// Check exactly 16 historical matches without ever loading remote assets.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM}=require('jsdom');
const {catalog,packWarnings}=require('../assets/install.js');
const read=f=>fs.readFileSync(path.resolve(__dirname,'..',f),'utf8');
const data=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const book=JSON.parse(read('ideas/index.html').split('id="i-data">')[1].split('</script>')[0]);
const files=JSON.parse(read('catalog.json')).projects.find(p=>p.id===1699936).files;
const id=files.find(f=>f.waterRepair).id,targets=[9129820, 9130209, 9206160, 9306448, 9306512, 9306605, 9306658, 9319090, 9319105, 9319112, 9319128, 9319150, 9346881, 9347322, 9425450, 9425462];
const resource=files.find(f=>f.id===id),pack=data.extras[id],{index}=catalog(data);
A.equal(files.length,83);
A.equal(resource.role,'Resource pack');
A.equal(resource.parentId,9425462);
A.deepEqual(resource.environments,['Client']);
A.deepEqual(resource.gameVersions,["1.21.4", "1.21.6", "1.21.11", "26.1", "26.1.2", "26.2", "26.3"]);
A.deepEqual(resource.staticPlatforms,resource.gameVersions.map(g=>[g,'Fabric']));
A.deepEqual(resource.curseForgeGameVersions,['26.3']);
A.deepEqual(resource.curseForgeEnvironments,['Client','Server']);
A.deepEqual(pack.companions,targets);
A.deepEqual(data.pins[id],[resource.bytes,resource.sha256]);
A.equal(pack.slot,'optionalWaterRepairPackId');
A.equal(pack.url,resource.downloadUrl);
A.equal(data.ownerByFile[id],1699936);
A(!data.dataPacks[id]);
A(!Object.values(data.builds).some(b=>b.optional.includes(id)||b.required.includes(id)));
const match=new JSDOM(read('projects/ideas-workshop/index.html'),{url:'https://mcmods.esmp.app/projects/ideas-workshop/'});
const card=n=>match.window.document.getElementById('file-'+n);
A(card(id).textContent.includes('Leave this ZIP off the server'));
A(card(id).querySelector('a.button').href===pack.url);
const result={eligible:0,rejected:0,current:0,optional:0,bytes:0};
for (const f of files.filter(f=>f.role==='Primary')) {
  const valid=targets.includes(f.id);
  const links=packWarnings(data,[f.id,id],f.gameVersions[0],index);
  const guide='https://wiki.mcmods.esmp.app/mods/ideas-workshop/?file='+f.id+'#bottle-and-dye-picker';
  A.equal(links.length,valid?0:1,f.id);
  A.equal(f[pack.slot],valid?id:undefined);
  A.equal(pack.waterRepairRoutes[f.id],valid?guide:undefined);
  A.equal(!!card(f.id).querySelector('a[href="'+pack.url+'"]'),valid);
  A.equal([...card(f.id).querySelectorAll('a[href="'+guide+'"]')].some(a=>a.textContent==='Check water fixes for #'+f.id),valid);
  const replace={9425450:9859149,9425462:9858754}[f.id];
  A.equal(card(f.id).textContent.includes('Prefer to update?'),!!replace);
  if(replace) A(card(f.id).querySelector('a[href$="#file-'+replace+'"]'));
  if(valid) A(!f.optionalWaterNamesPackId);
  A.equal(!!card(id).querySelector('a[href$="#file-'+f.id+'"]'),valid);
  const row=book.files.find(q=>q.id===f.id);
  A.equal(row.waterRepair,valid?id:undefined);
  A.equal(row.waterRepairGuide,valid?guide:undefined);
  if(valid) {
    A(!data.builds[f.id]&&data.history[f.id]);
    A.equal(row.waterRepairURL,pack.url);
    if (f.optionalVanillaItemsPackId) A.equal(packWarnings(data,[f.id,f.optionalVanillaItemsPackId,id],f.gameVersions[0],index).length,0);
    result.eligible++;
  } else result.rejected++;
  if(data.builds[f.id])result.current++;
}
match.window.close();
A.equal(result.eligible,16);A.equal(result.rejected,31);A.equal(result.current,14);
A(read('resource-packs/index.html').includes('file-'+id));
const src=process.env.MCMODS_WATER_ROOT;
if(src){
  const bytes=fs.readFileSync(path.join(src,'1.21.4-26.3',resource.filename));
  A.equal(crypto.createHash('sha256').update(bytes).digest('hex'),resource.sha256);
  A.equal(bytes.length,resource.bytes);
  result.bytes=bytes.length;
}
console.log(JSON.stringify(result));
