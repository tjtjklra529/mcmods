// Check the public mining handoffs against the actual release catalog.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const read=n=>fs.readFileSync(path.resolve(__dirname,'..',n),'utf8');
const errors=[],events=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const mod='more-ores-more-fun',home='https://mcmods.esmp.app/';
const pins=JSON.parse(read('tools/expedition-files.json')), hashes=JSON.parse(read('tools/release-digests.json'));
const published=JSON.parse(read('catalog.json')).projects.find(x=>x.slug===mod);
const expected=(mining,mc,loader)=>'https://wiki.mcmods.esmp.app/mods/'+mod+'/?'+
  new URLSearchParams(loader?{mc,loader,mining}:{mc,mining})+'#expedition';
const page=(name,query='')=>new JSDOM(read(name+'/index.html'),{url:home+name+'/'+query,runScripts:'outside-only',virtualConsole:events}).window;
const totals={links:0,players:0,servers:0};
const later=()=>new Promise(done=>setImmediate(done));
async function run(){
 const ids=[];
 for(const slug of ['projects/'+mod,'resource-packs']){
   const w=page(slug),doc=w.document;let n=0;
   for(const f of published.files){
     const links=[...doc.querySelectorAll('#file-'+f.id+' [data-expedition]')];
     if(f.deepClusters){
       assert.equal(links.length,0);
       assert.equal(pins[f.id],undefined);
       assert.equal(f.clusterRoutes[f.parentId],'https://wiki.mcmods.esmp.app/mods/'+mod+'/?clusters=8909876#deep-clusters');
       const row=doc.getElementById('file-'+f.id);
       assert.equal(row.querySelectorAll('a[href="'+f.clusterRoutes[f.parentId]+'"]').length,1);
       continue;
     }
     const pack=f.role==='Resource pack';
     if(f.role==='Source'||f.lensReadings||f.toolMarks||f.storageBlocks||f.masonryFixes||f.cinnabarDagger||f.pyriteArmor||f.gemSmithing||f.vesperwoodShelves||(slug==='resource-packs'&&!pack)){assert.equal(links.length,0);continue;}
     if(slug.startsWith('projects/'))ids.push(String(f.id));
     assert.deepEqual(pins[f.id],{project:published.id,games:f.gameVersions,loaders:f.loaders,role:f.role,channel:f.channel,sha256:hashes[f.id]});
     assert.deepEqual(links.map(a=>[a.dataset.expedition,a.href]),[[String(f.id),expected(f.id,'1.20.1',pack?'':f.loaders[0])]]);
     n++;totals.links++;
   }
   assert.equal(doc.querySelectorAll('[data-expedition]').length,n);w.close();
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
     const found=[...doc.querySelectorAll('#notice [data-expedition="'+id+'"] a')].map(a=>a.href);
     assert.deepEqual(found,[expected(id,game,loader)]);
     doc.getElementById('copy-list').click();await later();
     assert(doc.getElementById('copy-fallback').value.includes(found[0]));
     totals[side]++;
   }
   w.close();
 }
 assert.deepEqual(totals,{links:5,players:2,servers:2});assert.deepEqual(errors,[]);
 console.log('Expedition routes and copied lists checked',totals);
}
run().catch(e=>{console.error(e);process.exitCode=1;});
