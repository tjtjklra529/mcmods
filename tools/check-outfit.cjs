// Check the public equipment and plugin handoffs against the actual release catalog.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const read=n=>fs.readFileSync(path.resolve(__dirname,'..',n),'utf8');
const errors=[],events=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const prefix='useful-stuff-',mod=prefix+'survival-tools',plugin=prefix+'server-tools',art=prefix+'server-resources',home='https://mcmods.esmp.app/';
const pins=JSON.parse(read('tools/outfit-files.json')), hashes=JSON.parse(read('tools/release-digests.json'));
const published=JSON.parse(read('catalog.json')).projects.filter(x=>[1821831,1822067,1822077].includes(x.id));
const expected=(slug,mc,loader,id)=>'https://wiki.mcmods.esmp.app/mods/'+slug+'/?'+
  new URLSearchParams(id===9740372?{mc,oldpack:id}:loader?{mc,loader}:{mc})+'#gear-list';
const page=(name,query='')=>new JSDOM(read(name+'/index.html'),{url:home+name+'/'+query,runScripts:'outside-only',virtualConsole:events}).window;
const totals={links:0,players:0,servers:0,checklists:0};
const later=()=>new Promise(done=>setImmediate(done));
async function run(){
 const ids=[];
 for(const proj of published){
   const key=proj.id===1821831?mod:proj.slug;
   const places=['projects/'+proj.slug];
   if(key===plugin)places.push('server-plugins');
   if(key===art)places.push('resource-packs');
   for(const slug of places) {
     const w=page(slug),doc=w.document;let n=0;
     for(const f of proj.files) {
       const links=[...doc.querySelectorAll('#file-'+f.id+' [data-outfit]')];
       if(f.role!=='Primary'){assert.equal(links.length,0);continue;}
       if(slug.startsWith('projects/'))ids.push(String(f.id));
       const p=pins[f.id];
       assert.equal(p.project,proj.id);assert.equal(p.sha256,hashes[f.id]);
       assert.deepEqual(p.games,f.gameVersions);assert.deepEqual(p.loaders,f.loaders);
       const routes=f.testedPlatforms||p.games.flatMap(g=>p.loaders.length?p.loaders.map(l=>[g,l==='Bukkit'?'CraftBukkit':l]):[[g,'']]);
       const wanted=routes.map(([g,l])=>expected(key,g,l,f.id)).sort();
       assert.deepEqual(links.map(a=>a.href).sort(),wanted);
       assert(links.every(a=>a.dataset.outfit===String(f.id)));
       n+=links.length;
     }
     totals.links+=n;
     assert.equal(doc.querySelectorAll('[data-outfit]').length,n);w.close();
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
     const found=[...doc.querySelectorAll('#notice [data-outfit="'+id+'"] a')].map(a=>a.href);
     assert.deepEqual(found,[expected(mod,game,loader)]);
     doc.getElementById('copy-list').click();await later();
     assert(doc.getElementById('copy-fallback').value.includes(found[0]));
     totals[side]++;
   }
   w.close();
 }
 const tested=[];
 const servers=JSON.parse(read('server-plugins/index.html').split('data-server-data>')[1].split('</script>')[0]);
 for(const row of servers.plans){
   const f=row.picks.find(p=>pins[p.jar]);if(!f)continue;
   const loader=row.server==='Bukkit'?'CraftBukkit':row.server;
   tested.push([f.jar,row.game,loader,f.pack].join('|'));
   assert(pins[f.pack].games.includes(row.game)&&f.pack!==9740372);
   const w=page('server-plugins','?'+new URLSearchParams({game:row.game,loader:row.server,plugins:plugin})+'#setup');
   w.eval(read('assets/filter.js'));w.eval(read('assets/server-plan.js'));
   const doc=w.document,a=doc.querySelector('[data-plan-rows] [data-outfit]');
   assert.equal(a.href,expected(plugin,row.game,loader));
   assert(doc.querySelector('[data-plan-list]').value.includes(a.href));
   doc.querySelector('[data-pick][value="'+plugin+'"]').click();
   assert(!doc.querySelector('[data-plan-list]').value.includes(a.href));
   totals.checklists++;w.close();
 }
 const supported=Object.entries(pins).filter(([,p])=>p.project===1822067).flatMap(([jar,p])=>p.routes.map(r=>[jar,...r].join('|')));
 assert.deepEqual(tested.sort(),supported.sort());
 assert.deepEqual(totals,{links:51,players:3,servers:3,checklists:16});assert.deepEqual(errors,[]);
 console.log(JSON.stringify(totals));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
