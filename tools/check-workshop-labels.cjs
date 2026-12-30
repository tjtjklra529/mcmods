// Static checks for both Workshop Labels ZIPs. No browser, network or game.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings,analyzeProfile}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='grand-workshop-hearthworks',project=1700306;
const guide='https://wiki.mcmods.esmp.app/mods/grand-workshop/',anchor='#workshop-labels';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index}=catalog(plan);
const projects=JSON.parse(read('catalog.json')).projects;
const all=projects.flatMap(p=>p.files),byID=Object.fromEntries(all.map(f=>[f.id,f]));
const packs=all.filter(f=>f.workshopLabels);
const ids=packs.map(f=>f.id),sorted=a=>[...a].sort((a,b)=>a-b);
const matches=Object.keys(plan.hearth.files).map(Number).filter(n=>plan.hearth.files[n][0]==='complete');
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const archives=process.env.MCMODS_LABELS_ROOT;
const counts={ids,current:0,profiles:0,archived:0,player:0,server:0,wrong:0,matched:0,multiple:0,verifiedBytes:0,realArchives:!!archives};
A.equal(all.length,937);A.equal(matches.length,87);A.equal(new Set(ids).size,2);
A.deepEqual(sorted(packs.map(p=>p.parentId)),[10707256,10717761]);
function open(page,query,scripts){
  const w=new JSDOM(read(page+'index.html'),{url:base+page+query,runScripts:'outside-only',virtualConsole:vc}).window;
  const get=id=>w.document.getElementById(id);
  const dialog=get('download-picker');
  if(dialog){dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};}
  w.fetch=w.open=(...args)=>{requests.push(args[0]);throw Error('Network attempt')};
  Object.defineProperty(w.crypto,'subtle',{value:{digest:async (alg,value)=>{
    A.equal(alg,'SHA-256');
    return typeof value==='string'?Buffer.from(value,'hex'):crypto.createHash('sha256').update(value).digest();
  }}});
  for(const name of scripts)w.eval(read('assets/'+name+'.js'));
  return {w,d:w.document,get,dialog};
}
function load(w,suffix){
  w.history.replaceState({},'',suffix);
  w.dispatchEvent(new w.PopStateEvent('popstate'));
}
function input(f){
  const pin=plan.pins[f.id][1];
  let bytes=pin;
  if(archives){
    A.equal(path.basename(f.filename),f.filename);
    bytes=fs.readFileSync(path.join(archives,f.workshopLabels,f.filename));
    A.equal(bytes.length,f.bytes);
    A.equal(pin,crypto.createHash('sha256').update(bytes).digest('hex'));
  }
  return {size:f.bytes,name:f.filename,arrayBuffer:async()=>bytes};
}
async function scan(w,get,...items){
  Object.defineProperty(get('files'),'files',{configurable:true,value:items.map(input)});
  get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
}
async function lists(jar,p,mod){
  const query='?game='+jar.gameVersions[0]+'&loader='+jar.loaders[0]+'&mods='+mod;
  const {w,get}=open('install/',query,['install']);
  const rows=id=>[...get(id).children].map(r=>Number(r.dataset.file));
  const setup=p.labelRoutes[jar.id];
  for(const server of [false,true]){
    if(server)get('host').click();
    const required=rows('required');
    A(required.includes(jar.id)&&!required.some(id=>plan.extras[id]),query);
    if(mod===slug){
      const core=Number(new URL(byID[jar.fireboxDoorsPackId].fireboxRoutes[jar.id]).searchParams.get('core'));
      A(required.includes(core),query+' '+core+' '+JSON.stringify(required));
    }
    const expected=sorted(new Set(required.flatMap(n=>plan.builds[n]?.optional||[])));
    A(expected.includes(p.id));
    A.deepEqual(sorted(rows('extra-list')),server?[]:expected);
    A(!rows('world-list').some(n=>ids.includes(n)));
    if(!server){
      const note=get('extra-list').querySelector('[data-file="'+p.id+'"]');
      A(note.querySelector('a[href="'+setup+'"]'));
      A(note.querySelector('a[href="'+p.downloadUrl+'"]'));
      A(note.querySelector('a[href="'+p.pageUrl+'"]'));
      A(note.textContent.includes(plan.extras[p.id].hint));
    }
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const f of packs)A.equal(text.includes(f.downloadUrl),!server&&f===p);
    A.equal(text.includes(setup),!server);
    A.equal(text.includes(plan.extras[p.id].hint),!server);
    if(!server){
      await scan(w,get,p);
      A.match(get('progress').textContent,/ 1 optional\./);
      await scan(w,get,p,p);
      A.match(get('progress').textContent,/ 1 optional\./);
      A.match(get('results').textContent,/Duplicate/);
      const others=expected.filter(i=>!ids.includes(i));
      if(others.length){
        counts.multiple++;
        const other=byID[others[0]];
        const first=input(p);
        const second={size:other.bytes,name:other.filename,arrayBuffer:async()=>plan.pins[other.id][1]};
        Object.defineProperty(get('files'),'files',{configurable:true,value:[first,second]});
        get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
        A.match(get('progress').textContent,/ 2 optional\./);
      }
    }
    counts[server?'server':'player']++;
  }
  w.close();
}
function profile(game,loader,entries){
  const files=entries.map(f=>({projectID:plan.ownerByFile[f.id],fileID:f.id,required:true}));
  return analyzeProfile(JSON.stringify({manifestVersion:1,manifestType:'minecraftModpack',files,
    minecraft:{version:game,modLoaders:[{id:loader.toLowerCase()+'-1.0',primary:true}]}}),plan);
}
async function run(){
  const home=open('','?q=workshop+labels',['release-index','picker','filter']);
  function search(query,expected){
    load(home.w,'/?q='+query);
    const rows=[...home.d.querySelectorAll('[data-pack-match]:not([hidden])')];
    A.deepEqual(sorted(rows.map(row=>+row.dataset.id)),sorted(expected),query);
  }
  search('workshop+labels',ids);
  search('workshop+labels+trellis',ids);
  search('workshop+labels+english+shutters',ids);
  search('workshop+labels&game=1.19.2',[packs.find(f=>f.parentId===10707256).id]);
  search('workshop+labels&game=1.21.8&loader=Fabric',[packs.find(f=>f.parentId===10717761).id]);
  search('workshop+labels&game=1.19.2&loader=NeoForge',[]);
  for(const p of packs)for(const [game,loader] of p.staticPlatforms)search('workshop+labels&game='+game+'&loader='+loader,[p.id]);
  search('workshop+labels&game=1.21.7&loader=Forge',[]);
  home.w.close();
  const rp=open('resource-packs/','',[]);
  const loc=open('projects/grand-workshop/','',[]);
  for(const p of packs){
    const extra=plan.extras[p.id],legacy=p.parentId===10707256;
    const related=matches.filter(i=>(byID[i].gameVersions[0]==='1.19.2')===legacy);
    A.equal(related.length,legacy?5:82);
    A.equal(plan.ownerByFile[p.id],project);
    A.deepEqual(extra.companions,sorted(related));
    A.deepEqual(extra.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A(!plan.dataPacks[p.id]&&!plan.builds[p.id]);
    A.equal(p.sha256,plan.pins[p.id][1]);
    A.equal(p.bytes,plan.pins[p.id][0]);
    A(!p.testedPlatforms&&!p.checkedPlatforms);
    A.deepEqual(p.curseForgeLoaders,['Fabric']);
    A.deepEqual(p.curseForgeGameVersions,[legacy?'1.19.2':'26.3']);
    A.equal(p.staticPlatforms.length,legacy?1:23);
    A.equal(p.filename,'workshop-labels-0.0.1-mc'+p.workshopLabels+'.zip');
    A.deepEqual(related.sort((a,b)=>a-b),plan.extras[legacy?10739917:10739916].companions.filter(n=>plan.ownerByFile[n]===project));
    A.deepEqual(p.environments,['Client']);A.deepEqual(p.java,[]);
    A.equal(extra.slot,'workshopLabelsPackId');
    A.deepEqual(sorted(Object.keys(extra.labelRoutes).map(Number)),sorted(related.filter(n=>!!plan.builds[n])));
    A.deepEqual(sorted(Object.keys(p.labelRoutes).map(Number)),sorted(related));
    if(archives)counts.verifiedBytes+=input(p).size;
    for(const view of [rp,loc]){
      const row=view.get('file-'+p.id);
      A.equal(row.querySelector('h3').textContent,p.name);
      A.equal(row.querySelector('a.button').href,p.downloadUrl);
      A(row.querySelector('a[href="'+guide+anchor+'"]'));
      A.match(row.textContent,/resourcepacks\/.*CurseForge lists Fabric.*file checks.*untested/);
      A(!/Also tested with|datapacks\//.test(row.textContent));
      const links=[...row.querySelectorAll('details li a')];
      A.deepEqual(sorted(links.map(a=>+a.hash.split('-').pop())),sorted(related));
    }
  }
  loc.w.close();rp.w.close();
  for(const f of all)A.equal(ids.includes(f.workshopLabelsPackId),matches.includes(f.id));
  for(const key of ['grand-workshop']){
    const route='projects/'+key+'/',complete=key!==slug;
    const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
    const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
    for(const jar of projects.find(project=>project.slug===key).files.filter(f=>matches.includes(f.id))){
      const n=jar.id,p=byID[jar.workshopLabelsPackId],wrong=packs.find(f=>f!==p);
      const game=jar.gameVersions[0],loader=jar.loaders[0],row=get('file-'+n);
      const setup=p.labelRoutes[n],href=new URL(setup);
      A.equal(href.origin+href.pathname,guide);
      A.equal(href.hash,anchor);
      A.deepEqual([...href.searchParams],[['labelFile',String(n)]]);
      const gui=game.startsWith('26.')||['1.21.4','1.21.6','1.21.7','1.21.8','1.21.11'].includes(game);
      A.equal(gui,byID[jar.optionalPackId].guiOnly.includes(n));
      A.equal(row.textContent.includes('Held and dropped items keep their block models.'),gui);
      A.equal(row.textContent.includes('The 16 flat icons also appear on held and dropped items.'),!gui);
      A(row.textContent.includes('Move the ZIP above '+(['Forge','NeoForge'].includes(loader)?'Mod Resources':'Fabric Mods')+' in Resource Packs.'));
      A(row.querySelector('a[href="'+byID[jar.fireboxDoorsPackId].downloadUrl+'"]'));
      A.deepEqual(packs.filter(f=>row.querySelector('a[href="'+f.downloadUrl+'"]')),[p]);
      A(row.querySelector('a[href="'+setup+'"]'));
      A(row.querySelector('a[href="'+byID[jar.chimneyCapsPackId].downloadUrl+'"]'));
      A(row.textContent.includes('Optional English (US) names for Complete.'));
      A(p.labelRoutes[n]!==byID[jar.chimneyCapsPackId].chimneyRoutes[n]);
      A.deepEqual(packWarnings(plan,[n,p.id],game,index),[]);
      const [warn]=packWarnings(plan,[n,wrong.id],game,index);
      A.equal(warn.pick,p.id);A(!warn.present);
      A(packWarnings(plan,[n,p.id,wrong.id],game,index)[0].present);
      const profileRow=complete?[jar]:[jar,byID[new URL(byID[jar.fireboxDoorsPackId].fireboxRoutes[n]).searchParams.get('core')]];
      const includes=profile(game,loader,[...profileRow,p]),stock=profile(game,loader,profileRow);
      A.deepEqual(includes.plan,stock.plan);
      A(!includes.issues.some(v=>/Workshop Labels/.test(v)),includes.issues);
      A(!profile(game,loader,[p]).plan);
      counts.profiles++;
      counts.wrong++;counts.matched++;
      load(w,'/'+route+'?game='+game+'&loader='+loader+(complete?'&edition=Complete':'')+'&q='+n+'#file-'+n);
      A(!dialog.open&&!dialog.querySelector('.pick-files a[href],#pick-one[href]'));
      button.click();
      if(!plan.builds[n]){
        A(!dialog.open&&button.disabled&&jump.hash==='#file-'+n,n);
        counts.archived++;
        continue;
      }
      A(dialog.open&&get('pick-one').href===jar.downloadUrl,n);
      A.equal(dialog.querySelector('.pick-labels a').href,setup);
      A.equal(dialog.querySelector('.pick-appliance a').href,byID[jar.optionalPackId].applianceRoutes[n]);
      A.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>+a.href.split('/').pop())),sorted(plan.builds[n].optional));
      A.equal(plan.extras[p.id].labelRoutes[n],setup);
      A(dialog.querySelector('.pick-optional').textContent.includes(plan.extras[p.id].hint));
      A(dialog.querySelector('.pick-firebox a'));
      await lists(jar,p,complete?'grand-workshop-complete':slug);
      counts.current++;
    }
    w.close();
  }
  A.equal(counts.profiles,87);A.equal(counts.wrong,87);A.equal(counts.current,24);A.equal(counts.archived,63);A.equal(counts.matched,87);
  A.equal(counts.player,24);A.equal(counts.server,24);A(counts.multiple>0);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
