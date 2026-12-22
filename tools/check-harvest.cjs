// Check the public recipe and plugin handoffs against the actual release catalog.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const read=n=>fs.readFileSync(path.resolve(__dirname,'..',n),'utf8');
const errors=[],events=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const mod='heedless-horticulture',plugin=mod+'-server-edition',home='https://mcmods.esmp.app/';
const pins=JSON.parse(read('tools/garden-files.json')), hashes=JSON.parse(read('tools/release-digests.json'));
const published=JSON.parse(read('catalog.json')).projects.filter(x=>[mod,plugin].includes(x.slug));
const expected=(slug,mc,loader)=>'https://wiki.mcmods.esmp.app/mods/'+slug+'/?'+
  new URLSearchParams(loader?{mc,loader}:{mc})+(slug===mod?'#garden-list':'#harvest-planner');
const page=(name,query='')=>new JSDOM(read(name+'/index.html'),{url:home+name+'/'+query,runScripts:'outside-only',virtualConsole:events}).window;
const totals={mod:0,plugin:0,repeat:0,players:0,servers:0,checklists:0};
const later=()=>new Promise(done=>setImmediate(done));
async function run(){
 const ids=[];
 for(const proj of published){
   for(const slug of proj.slug===mod?['projects/'+mod]:['projects/'+plugin,'server-plugins']){
     const w=page(slug),doc=w.document;let n=0;
     for(const f of proj.files){
       const links=[...doc.querySelectorAll('#file-'+f.id+' [data-harvest]')];
       if(f.role!=='Primary'){assert.equal(links.length,0);continue;}
       if(slug.startsWith('projects/'))ids.push(String(f.id));
       assert.deepEqual(pins[f.id],{project:proj.id,games:f.gameVersions,loaders:f.loaders,sha256:hashes[f.id]});
       const wanted=f.gameVersions.flatMap(g=>{
         const routes=proj.slug===mod?f.loaders:f.testedPlatforms.filter(([v])=>v===g).map(([,l])=>l);
         return (proj.slug===mod||routes.length===1?routes:['']).map(l=>expected(proj.slug,g,l));
       });
       assert.deepEqual(links.map(a=>a.href),wanted);
       assert(links.every(a=>a.dataset.harvest===String(f.id)));
       totals[proj.slug===mod?'mod':slug==='server-plugins'?'repeat':'plugin']+=links.length;
       n+=links.length;
     }
     assert.equal(doc.querySelectorAll('[data-harvest]').length,n);w.close();
   }
 }
 assert.deepEqual(ids.sort(),Object.keys(pins).sort());
 const tool=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
 for(const [pair,options]of Object.entries(tool.rows)){
   if(!options[mod])continue;
   const [game,loader]=pair.split('|'),w=page('install','?'+new URLSearchParams({game,loader,mods:mod}));
   const id=options[mod],doc=w.document;
   assert(pins[id].games.includes(game)&&pins[id].loaders.includes(loader));
   Object.assign(w,{File,Blob,TextDecoder,DecompressionStream});
   w.eval(read('assets/profile-archive.js'));w.eval(read('assets/install.js'));
   for(const side of ['players','servers']){
     if(side==='servers')doc.getElementById('host').click();
     const found=[...doc.querySelectorAll('#notice [data-harvest="'+id+'"] a')].map(a=>a.href);
     assert.deepEqual(found,[expected(mod,game,loader)]);
     doc.getElementById('copy-list').click();await later();
     assert(doc.getElementById('copy-fallback').value.includes(found[0]));
     totals[side]++;
   }
   w.close();
 }
 const supported=published.find(p=>p.slug===plugin).files.flatMap(f=>f.role==='Primary'?f.testedPlatforms:[]);
 const tested=[];
 const servers=JSON.parse(read('server-plugins/index.html').split('data-server-data>')[1].split('</script>')[0]);
 for(const row of servers.plans){
   const f=row.picks.find(p=>pins[p.jar]);if(!f)continue;
   const loader=row.server==='Bukkit'?'CraftBukkit':row.server;
   tested.push([row.game,loader]);
   assert(pins[f.jar].games.includes(row.game)&&pins[f.jar].loaders.includes(loader));
   const w=page('server-plugins','?'+new URLSearchParams({game:row.game,loader:row.server,plugins:plugin})+'#setup');
   w.eval(read('assets/filter.js'));w.eval(read('assets/server-plan.js'));
   const doc=w.document,a=doc.querySelector('[data-plan-rows] [data-harvest]');
   assert.equal(a.href,expected(plugin,row.game,loader));
   assert(doc.querySelector('[data-plan-list]').value.includes(a.href));
   doc.querySelector('[data-pick][value="'+plugin+'"]').click();
   assert(!doc.querySelector('[data-plan-list]').value.includes(a.href));
   totals.checklists++;w.close();
 }
 assert.deepEqual(tested.sort(),supported.sort());
 assert.deepEqual(errors,[]);
 assert.deepEqual(totals,{mod:12,plugin:7,repeat:7,players:12,servers:12,checklists:15});
 console.log(JSON.stringify(totals));
}
run().catch(e=>{console.error(e,totals,errors.slice(0,2));process.exitCode=1;});
