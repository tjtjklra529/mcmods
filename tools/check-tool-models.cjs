// Static checks for Workshop Tool Joints and Field Tools ZIPs. No browser, network or game.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/';
const families={joints:['grand-workshop',1700306,'toolJointsPackId','#tool-joints'],field:['grand-workshop-cultivation',1700318,'fieldToolsPackId','#cultivation-field-tools']};
const url=(family,id)=>'https://wiki.mcmods.esmp.app/mods/'+families[family][0]+'/'+(id?'?toolFile='+id:'')+families[family][3];
const legacy=[9975968,9975969];
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const {index}=catalog(plan);
const projects=JSON.parse(read('catalog.json')).projects;
const all=projects.flatMap(p=>p.files),byID=Object.fromEntries(all.map(f=>[f.id,f]));
const packs=all.filter(f=>f.toolGroup);
const ids=packs.map(f=>f.id),sorted=a=>[...a].sort((a,b)=>a-b);
const eligible=(p,project)=>p.role==='Primary'&&(project===1700318||project===1700306);
const used=(f,family)=>family==='joints'?f.toolJointsPackId:f.fieldToolsPackId;
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const archives=process.env.MCMODS_TOOLS_ROOT;
const counts={ids,dual:0,legacy:0,current:0,archived:0,player:0,server:0,wrong:0,matched:0,verifiedBytes:0,realArchives:!!archives};
A.equal(all.length,957);A.equal(new Set(ids).size,4);
A.deepEqual(sorted(packs.map(p=>p.parentId)),[9127740,9366594,10707256,10717761]);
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
  const pin=f.sha256 || plan.pins[f.id][1];
  let bytes=pin;
  if(archives){
    A.equal(path.basename(f.filename),f.filename);
    bytes=fs.readFileSync(legacy.includes(f.id)?path.join(archives,'..','cultivation-field-tools-2026-12-02',f.filename):path.join(archives,f.toolGroup,f.filename));
    A.equal(bytes.length,f.bytes);
    A.equal(pin,crypto.createHash('sha256').update(bytes).digest('hex'));
  }
  return {size:f.bytes,name:f.filename,arrayBuffer:async()=>bytes};
}
async function scan(w,get,...items){
  Object.defineProperty(get('files'),'files',{configurable:true,value:items.map(input)});
  get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
}
async function lists(jar,mod,field){
  const query='?game='+jar.gameVersions[0]+'&loader='+jar.loaders[0]+'&mods='+mod;
  const {w,get}=open('install/',query,['install']);
  const rows=id=>[...get(id).children].map(r=>Number(r.dataset.file));
  let installed;
  for(const server of [false,true]){
    if(server)get('host').click();
    const required=rows('required');
    A(required.includes(jar.id)&&!required.some(id=>plan.extras[id]),query);
    const expected=sorted(new Set(required.flatMap(n=>plan.builds[n]?.optional||[])));
    A.deepEqual(sorted(rows('extra-list')),server?[]:expected);
    A(!expected.some(n=>legacy.includes(n)));
    A(!rows('world-list').some(n=>ids.includes(n)));
    const candidates=packs.filter(p=>expected.includes(p.id));
    A.equal(candidates.length,field?2:1,query);
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    for(const f of packs)A.equal(text.includes(f.downloadUrl),!server&&expected.includes(f.id));
    for(const i of legacy)A(!text.includes(byID[i].downloadUrl));
    for(const pack of candidates){
      const target=required.find(i=>pack.toolRoutes[i]);
      const setup=pack.toolRoutes[target];
      A.equal(text.includes(setup),!server);
      if(!server){
        const note=get('extra-list').querySelector('[data-file="'+pack.id+'"]');
        A(note.querySelector('a[href="'+setup+'"]'));
        A(note.querySelector('a[href="'+pack.downloadUrl+'"]'));
        A(note.querySelector('a[href="'+pack.pageUrl+'"]'));
        A(note.textContent.includes('untested'));
        if(pack.toolFamily==='field')A(note.textContent.includes('Field Tools above Tool Joints'));
      }
    }
    if(!server){
      await scan(w,get,...candidates,candidates[0]);
      A(get('progress').textContent.includes(' '+candidates.length+' optional.'));
      A.match(get('results').textContent,/Duplicate/);
      if(field){
        const replacement=candidates.find(p=>p.toolFamily==='field');
        await scan(w,get,...legacy.map(i=>byID[i]),replacement);
        A.match(get('progress').textContent,/ 1 optional\./);
        A.equal(get('results').querySelectorAll('a[href="'+replacement.pageUrl+'"]').length,2);
        A.match(get('results').textContent,/Disable this ZIP/);
        counts.dual++;
      }
    }
    counts[server?'server':'player']++;
  }
  w.close();
}
async function run(){
  const rp=open('resource-packs/','',[]);
  for(const p of packs){
    const family=p.toolFamily,[slug,project,slot]=families[family];
    const loc=open('projects/'+slug+'/','',[]);
    const extra=plan.extras[p.id],old=p.toolGroup.endsWith('-1.19.2');
    const related=projects.filter(pr=>pr.id===project||family==='field'&&pr.id===1700306).flatMap(pr=>
      pr.files.filter(f=>f.role==='Primary'&&(pr.id===project||f.edition==='Complete')&&(f.gameVersions[0]==='1.19.2')===old)).map(f=>f.id);
    A.equal(related.length,family==='field'?(old?7:105):(old?8:136));
    A.equal(plan.ownerByFile[p.id],project);
    A.deepEqual(extra.companions,sorted(related));
    A.deepEqual(extra.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    A(!p.testedPlatforms&&!plan.dataPacks[p.id]&&!plan.builds[p.id]);
    A.deepEqual(p.environments,['Client']);A.deepEqual(p.java,[]);
    A.equal(extra.slot,slot);
    A.deepEqual(sorted(Object.keys(extra.toolRoutes).map(Number)),sorted(related.filter(n=>!!plan.builds[n])));
    A.deepEqual(sorted(Object.keys(p.toolRoutes).map(Number)),sorted(related));
    if(archives)counts.verifiedBytes+=input(p).size;
    for(const view of [rp,loc]){
      const row=view.get('file-'+p.id);
      A.equal(row.querySelector('h3').textContent,p.name);
      A.equal(row.querySelector('a.button').href,p.downloadUrl);
      A(row.querySelector('a[href="'+url(family)+'"]'));
      A.match(row.textContent,/resourcepacks\/.*CurseForge lists Fabric.*untested/);
      A(!/Also tested with|datapacks\//.test(row.textContent));
      const links=[...row.querySelectorAll('details li a')];
      A.deepEqual(sorted(links.map(a=>+a.hash.split('-').pop())),sorted(related));
    }
    loc.w.close();
  }
  for(const i of legacy){
    A.equal(rp.get('file-'+i).querySelector('a.button').href,byID[i].downloadUrl);
    A(plan.extras[i].previousFieldTools);
    A(!Object.values(plan.builds).some(b=>b.optional.includes(i)));
    for(const id of plan.extras[i].companions){
      const pack=byID[id].fieldToolsPackId;
      const warnings=packWarnings(plan,[id,i,pack],byID[id].gameVersions[0],index);
      A.equal(warnings.length,1);A.equal(warnings[0].pick,pack);A(warnings[0].present);
      counts.legacy++;
    }
  }
  rp.w.close();
  for(const project of projects){
    if(![1700306,1700318].includes(project.id)){
      for(const jar of project.files)A(!jar.toolJointsPackId&&!jar.fieldToolsPackId);
      continue;
    }
    const route='projects/'+project.slug+'/';
    const {w,d,dialog,get}=open(route,'',['release-index','picker','filter']);
    const button=d.querySelector('.project-head .pick-open'),jump=d.querySelector('.project-head .pick-result');
    for(const jar of project.files.filter(f=>eligible(f,project.id))){
      const n=jar.id,game=jar.gameVersions[0],loader=jar.loaders[0],row=get('file-'+n);
      const field=project.id===1700318||jar.edition==='Complete';
      A.equal(!!jar.fieldToolsPackId,field);
      A.equal(!!jar.toolJointsPackId,project.id===1700306);
      const local=packs.filter(p=>p.id===used(jar,p.toolFamily));
      A.deepEqual(packs.filter(f=>row.querySelector('a[href="'+f.downloadUrl+'"]')),local);
      for(const i of legacy)A(!row.querySelector('a[href="'+byID[i].downloadUrl+'"]'));
      for(const p of local){
        const wrong=packs.find(f=>f.toolFamily===p.toolFamily&&f!==p);
        A.equal(p.toolRoutes[n],url(p.toolFamily,n));
        A(row.querySelector('a[href="'+p.toolRoutes[n]+'"]'));
        A.deepEqual(packWarnings(plan,[n,p.id],game,index),[]);
        const [warn]=packWarnings(plan,[n,wrong.id],game,index);
        A.equal(warn.pick,p.id);A(!warn.present);
        A(packWarnings(plan,[n,p.id,wrong.id],game,index)[0].present);
        counts.wrong++;counts.matched++;
      }
      load(w,'/'+route+'?game='+game+'&loader='+loader+(jar.edition?'&edition='+jar.edition:'')+'&q='+n+'#file-'+n);
      A(!dialog.open&&!dialog.querySelector('.pick-files a[href],#pick-one[href]'));
      button.click();
      if(!plan.builds[n]){
        A(!dialog.open&&button.disabled&&jump.hash==='#file-'+n,n);
        counts.archived++;
        continue;
      }
      A(dialog.open&&get('pick-one').href===jar.downloadUrl,n);
      A.deepEqual([...dialog.querySelectorAll('.pick-tools a')].map(a=>a.href).sort(),local.map(p=>p.toolRoutes[n]).sort());
      A.deepEqual(sorted([...dialog.querySelectorAll('.pick-extras a')].map(a=>+a.href.split('/').pop())),sorted(plan.builds[n].optional));
      await lists(jar,project.slug+(jar.edition?'-'+jar.edition.toLowerCase():''),field);
      counts.current++;
    }
    w.close();
  }
  A.equal(counts.current,66);A.equal(counts.archived,103);A.equal(counts.matched,256);
  A.equal(counts.player,66);A.equal(counts.server,66);A.equal(counts.dual,44);A.equal(counts.legacy,8);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
