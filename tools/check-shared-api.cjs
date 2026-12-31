// Compare loose-file repairs, profile imports and player/server checks without opening any files remotely.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT || path.join(__dirname,'..');
const before=process.argv.includes('--before');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const html=read('install/index.html'),source=read('assets/install.js');
const d=JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const p=JSON.parse(read('pair/index.html').split('<script id="pair-data" type="application/json">')[1].split('</script>')[0]);
const I=require(path.join(root,'assets/install.js')),M=require(path.join(root,'assets/pair-core.js'));
const list=ids=>({ids,unknown:0});
const compare=(l,r=l)=>M.compare(p,{player:list(l),server:list(r)});
const ids=m=>[...m.mods.map(x=>x.id),...m.libraries];
const stats={plans:0,unified:0,repairs:0,missing:0,different:0,profiles:0,profileDifferences:0,scans:0,network:0};
function profile(files,pair='26.3|Fabric',optional=[],included=[]){
 const [version,name]=pair.split('|'),id=name.toLowerCase()+'-'+(name==='Quilt'?'0.30.2':'0.19.5');
 const pack={manifestType:'minecraftModpack',manifestVersion:1,minecraft:{version,modLoaders:[{id,primary:true}]},
   files:files.map(fileID=>({fileID,required:!optional.includes(fileID),projectID:d.ownerByFile[fileID]??d.libraries[fileID].project}))};
 return I.analyzeProfile(JSON.stringify(pack),d,{zip:true,inspected:true,included:included.map(id=>({id})),skipped:0});
}
for(const [row,opts]of Object.entries(d.rows)){
 const keys=Object.keys(opts);
 for(let i=0;i<keys.length;i++)for(let j=i;j<keys.length;j++){
  const m=I.resolve(d,row,[keys[i],keys[j]]);
  if(!m.mods)continue;
  const full=ids(m),server=ids(I.serverPlan(d,m)),pair=compare(full,server);
  A.equal(pair.rows.review.length,0,row);A(pair.targets.includes(row));stats.plans++;
  A.deepEqual(I.apiConflicts(d,full),[]);
  if(!m.unified)continue;
  stats.unified++;
  const mods=m.mods.map(o=>o.id),shared=d.shared[row];
  const bad=new Set(mods.flatMap(id=>d.apiRules[id]?.bad||[]));
  for (const id of bad){
   const files=[...mods,id],issue=I.apiConflicts(d,files).find(w=>w.id===id);
   A(issue);A(m.libraries.includes(shared));stats.repairs++;
   if(!issue.pick)stats.missing++;else if(issue.pick!==shared)stats.different++;
   const imported=profile(files,row).apiIssues.find(w=>w.id===id);
   A(imported);stats.profiles++;if(imported.pick!==shared)stats.profileDifferences++;
   if(!before){
    A.equal(issue.pick,shared,files.join());A.equal(imported.pick,shared);
    A.equal(issue.present,false);A.equal(I.apiConflicts(d,[...files].reverse())[0].pick,shared);
    const keep=I.apiConflicts(d,[shared,...files])[0];A.equal(keep.pick,shared);A(keep.present);
    A.deepEqual(I.apiConflicts(d,[...mods,shared]),[]);
   }
  }
 }
}
A.equal(stats.plans,1140);A.equal(stats.unified,67);A.equal(stats.repairs,397);
A.equal(stats.missing,before?15:0);A.equal(stats.different,before?224:0);
if(!before)A.equal(stats.profileDifferences,0);
const garden=9751439,ideas=9858754,carry=9856531,old=8882089,earlier=8805306,shared=9078180;
const profilePick=(files,pair,optional,included)=>profile(files,pair,optional,included).apiIssues.map(w=>w.pick);
for (const name of ['Fabric','Quilt']) {
 A.deepEqual(profilePick([garden,earlier],'26.3|'+name),[old]);
 A.deepEqual(profilePick([garden,earlier,ideas],'26.3|'+name,[ideas]),[old]);
 A.deepEqual(profilePick([garden,earlier],'26.3|'+name,[],[ideas]),[name==='Quilt'?old:shared]);
}
A.deepEqual(profilePick([garden,ideas,old],'26.3|Quilt'),[]);
A.deepEqual(profilePick([garden,ideas,old],'26.2|Fabric'),[]);
A.deepEqual(profilePick([garden,ideas,old],'26.3|NeoForge'),[]);
A.deepEqual(profilePick([9127722,garden,old]),[shared]);
A.equal(I.apiConflicts(d,[garden,earlier])[0].pick,old);
for(const jar of [9751498,9751606,9859149,9740320,10730117]){
 const issue=I.apiConflicts(d,[jar,ideas,old]);
 A(issue.length);if(!before)A(issue.every(w=>!w.pick&&!w.present));
}
async function scan(){
 const errors=[];
 const {window:w}=new JSDOM(html,{url:'https://mcmods.esmp.app/install/?game=26.3&loader=Quilt&mods=heedless-horticulture#check',
   runScripts:'outside-only',virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(String(e)))});
 w.fetch=w.open=()=>{stats.network++;throw Error('Network attempt')};
 const $=sel=>w.document.querySelector(sel),input=$('#owned-files');
 const {pins}=I.catalog(d);
 // The file reader consumes only the catalog's size and digest, no player files.
 Object.defineProperty(w.crypto,'subtle',{value:{digest:async (algorithm,hex)=>{A.equal(algorithm,'SHA-256');return Buffer.from(hex,'hex')}}});
 w.eval(source);
 async function check(files,expected){
  const values=files.map(id=>({name:'sample-'+id+'.jar',size:pins[id][0],arrayBuffer:async()=>pins[id][1]}));
  Object.defineProperty(input,'files',{value:values,configurable:true});
  input.dispatchEvent(new w.Event('change'));
  for(let i=0;i<120 && !$('#owned-results li');i++)await new Promise(r=>setImmediate(r));
  A.equal(w.document.querySelectorAll('#owned-results [data-match]').length,files.length);
  const a=$('#review [data-api-conflict] a');
  A.equal(a?.href,expected?d.libraries[expected].details:undefined,files.join());
  A.equal($('#loader').value,'Quilt');A.equal($('#game').value,'26.3');A($('#required [data-file="8882089"]'));
  if(expected===shared&&!before)A($('#review [data-api-conflict]').textContent.includes('Fabric 26.3'));
  stats.scans++;
 }
 await check([garden,ideas,old],before?null:shared);
 await check([old,ideas,garden],before?null:shared);
 await check([garden,carry,earlier],before?old:shared);
 await check([garden,earlier],old);
 await check([garden,ideas,shared],null);
 await check([garden,ideas,old,shared],before?null:shared);
 A.equal(stats.network,0);A.deepEqual(errors,[]);w.close();
}
scan().then(()=>console.log(JSON.stringify(stats))).catch(e=>{console.error(e);process.exitCode=1;});
