// Check Porter Field Case and Porter Toolbox without fetching or opening a file in Minecraft.
'use strict';
const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),crypto=require('node:crypto');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const dir=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(dir,f),'utf8');
const {catalog,packWarnings,resolve,serverPlan}=require(path.join(dir,'assets/install.js'));
const base='https://mcmods.esmp.app/',slug='grand-workshop',addon=slug+'-companions',atelier=slug+'-atelier';
const route=(key,n,old=false)=>'https://wiki.mcmods.esmp.app/mods/'+key+'/?toolbox='+n+(old?'&style=toolbox':'')+'#porter-toolbox';
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const options=JSON.parse(new JSDOM(read('index.html')).window.document.getElementById('download-options').textContent);
const {index}=catalog(plan);
const projects=JSON.parse(read('catalog.json')).projects;
const all=projects.flatMap(p=>p.files),byID=Object.fromEntries(all.map(f=>[f.id,f]));
const picks=all.filter(f=>f.porterFieldCase||f.porterToolbox).map(f=>f.id),sorted=a=>[...a].sort((a,b)=>a-b);
const errors=[],requests=[],vc=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const proofRoot=process.env.MCMODS_PORTER_ROOT;
const proof=proofRoot && JSON.parse(fs.readFileSync(path.join(proofRoot,'audit/CHECKS.json'),'utf8'));
const counts={jars:0,current:0,archived:0,profiles:0,packs:0,matched:0,alternates:0,runtime:0,staticOnly:0,prior:0,scans:0,wrong:0,duplicate:0,switched:0,verifiedBytes:0};
function open(section,query,scripts=[]){
  const w=new JSDOM(read(section+'index.html'),{url:base+section+query,runScripts:'outside-only',virtualConsole:vc}).window;
  const get=id=>w.document.getElementById(id);
  const dialog=get('download-picker');
  if(dialog){dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};}
  w.fetch=w.open=(...args)=>{requests.push(args[0]);throw Error('Network attempt')};
  Object.defineProperty(w.crypto,'subtle',{value:{digest:async (alg,value)=>crypto.createHash('sha256').update(value).digest()}});
  for(const name of scripts)w.eval(read('assets/'+name+'.js'));
  return {w,d:w.document,get,dialog};
}
function load(w,suffix){
  w.history.replaceState({},'',suffix);
  w.dispatchEvent(new w.PopStateEvent('popstate'));
}
const bytes={};
async function scan(w,get,p){
  if(!bytes[p.id])return;
  const file={size:p.bytes,name:p.filename,arrayBuffer:async()=>bytes[p.id]};
  Object.defineProperty(get('files'),'files',{configurable:true,value:[file]});
  get('files').dispatchEvent(new w.Event('change'));await new Promise(r=>setImmediate(r));
  A.match(get('progress').textContent,/ 1 optional\./);counts.scans++;
}
async function choices(pair,key,n,pack,other) {
  const [game,loader]=pair.split('|'),mod=key===slug?slug+'-complete':key;
  const query='?game='+game+'&loader='+loader+'&mods='+mod;
  const {w,get}=open('install/',query,['install']);
  const rows=()=>[...get('extra-list').children].filter(e=>picks.includes(Number(e.dataset.file)));
  for(const p of [pack,...(other?[other]:[])]){
    if (p===other){
      const select=get('porter-style');
      select.value='toolbox';select.dispatchEvent(new w.Event('change',{bubbles:true}));
      counts.switched++;
      A.equal(new URL(w.location.href).searchParams.get('kit'),'toolbox');
    }
    const url=route(key,n,p===other);
    A.deepEqual(rows().map(e=>Number(e.dataset.file)),[p.id],query);
    A(rows()[0].querySelector('a[href="'+url+'"]'),url);
    A.equal(rows()[0].textContent.includes('checked in game'),!!p.runtimeCompanions?.includes(n));
    get('copy-list').click();await new Promise(r=>setImmediate(r));
    const text=get('copy-fallback').value;
    A.equal(text.split(p.downloadUrl).length,2);A.equal(text.split(url).length,2);
    if(other)A(!text.includes((p===other?pack:other).downloadUrl));
    await scan(w,get,p);
  }
  get('host').click();
  A.deepEqual(rows(),[]);A(!get('porter-style'));
  w.close();
}
async function run(){
  A.equal(all.length,928);A.equal(picks.length,5);
  const rp=open('resource-packs/','');
  for(const id of picks){
    const p=byID[id],extra=plan.extras[id],old=!!p.porterToolbox;
    const field=old?'toolbox':'fieldCase';
    A.equal(extra.slot,old?'porterToolboxPackId':'fieldCasePackId');
    A.deepEqual(extra.companions,sorted([p.parentId,...p.compatibleModFileIds]));
    if(old){
      A.deepEqual(extra.companions,sorted([...p.checkedCompanions,...p.runtimeCompanions]));
      A(p.testedPlatforms&&p.curseForgeOfficialTags.includes(p.testedPlatforms[0][1]));
    }else A(!p.testedPlatforms&&p.staticPlatforms.length);
    A.deepEqual(extra[field+'Routes'],p[field+'Routes']);
    const row=rp.get('file-'+id);
    A.equal(row.querySelector('a.button').href,p.downloadUrl);
    A(row.querySelector('a[href="'+route(slug,p.parentId,old)+'"]'));
    A.equal(p.sha256,plan.pins[id][1]);
    if(proof){
      const file=old?path.resolve(proofRoot,'../..',proof.packs[id].archive):path.join(proofRoot,p.porterFieldCase,p.filename);
      bytes[id]=fs.readFileSync(file);
      A.equal(bytes[id].length,p.bytes);
      A.equal(crypto.createHash('sha256').update(bytes[id]).digest('hex'),p.sha256);
      counts.verifiedBytes+=p.bytes;
    }
    counts.packs++;
  }
  rp.w.close();
  for(const key of [slug,addon,atelier]){
    const page=open('projects/'+key+'/','',['release-index','picker','filter']);
    const button=page.d.querySelector('.project-head .pick-open');
    for(const f of projects.find(p=>p.slug===key).files){
      if(f.role!=='Primary'||key===slug&&f.edition!=='Complete'){
        A(!f.fieldCasePackId&&!f.fieldCaseClientPack);continue;
      }
      const n=f.id,target=f.toolboxComplete||n,baseKey=key===atelier?slug:key;
      const p=byID[f.fieldCasePackId||f.fieldCaseClientPack];
      const other=byID[f.toolboxClientPack||f.porterToolboxPackId||(key===addon?f.optionalPackId:null)];
      const pick=options[key].files[n];
      const game=f.gameVersions[0],pair=game+'|'+f.loaders[0],row=page.get('file-'+n);
      A(p?.porterFieldCase,f.name);
      for(const zip of [p,...(other?[other]:[])]){
        const uri=route(baseKey,target,zip===other);
        A.equal(row.querySelectorAll('a[href="'+zip.downloadUrl+'"]').length,1,f.name);
        A.equal(row.querySelectorAll('a[href="'+uri+'"]').length,1,f.name);
        if (pick) A.equal(zip===p?pick.porterGuide:pick.porterAlternative.guide,uri);
      }
      if(pick){
        A.equal(pick.optional.filter(o=>o[1]===p.downloadUrl).length,1);
        A.equal(!!pick.porterAlternative,!!other);
        if(other){
          A(!pick.optional.some(o=>o[1]===other.downloadUrl));
          load(page.w,'/projects/'+key+'/?game='+game+'&loader='+f.loaders[0]+'&q='+n+'#file-'+n);
          button.click();
          const style=page.get('pick-porter-style');
          A(style,'No style picker for '+n);
          for(const [styleName,zip] of [['toolbox',other],['case',p]]){
            style.value=styleName;style.dispatchEvent(new page.w.Event('change',{bubbles:true}));
            const list=[...page.dialog.querySelectorAll('.pick-extras a')].filter(a=>picks.includes(+a.href.split('/').pop()));
            A.deepEqual(list.map(a=>a.href),[zip.downloadUrl]);
            A.equal(page.dialog.querySelector('.pick-porter a').href,route(baseKey,target,zip===other));
          }
          page.dialog.close();
        }
      }
      if(key===atelier){
        A(plan.atelier.find(a=>a.id===n).files.includes(target));
        A.equal(byID[target].fieldCasePackId,p.id);counts.profiles++;
        if(other)counts.alternates++;
        continue;
      }
      counts.jars++;
      A.equal(plan.extras[p.id].fieldCasePairs[n],pair);
      A.deepEqual(packWarnings(plan,[n,p.id],game,index),[]);
      if(other){
        counts.matched++;
        A.equal(plan.extras[other.id].toolboxPairs[n],pair);
        const tested=other.runtimeCompanions.includes(n);
        counts[tested?'runtime':'staticOnly']++;
        if(proof){A.equal(proof.files[n].runtime,tested);A.equal(proof.files[n].pack,other.id);}
        if([other.parentId,...(other.testedPlatforms?other.runtimeCompanions:[])].includes(n)||[10269135,10268495,10730384,10722646].includes(n))counts.prior++;
        A.deepEqual(packWarnings(plan,[n,other.id],game,index),[]);
        const conflict=packWarnings(plan,[n,p.id,other.id],game,index);
        A(conflict.some(w=>w.text.includes('Enable only one')));counts.duplicate++;
        for(const wrong of picks.filter(i=>byID[i].porterToolbox&&i!==other.id)){
          A.equal(packWarnings(plan,[n,wrong],game,index)[0].pick,other.id);
          counts.wrong++;
        }
      }
      if(!pick){A(!plan.builds[n]);counts.archived++;continue;}
      counts.current++;
      const mod=key===slug?slug+'-complete':key;
      for(const style of ['case','toolbox']){
        const result=resolve(plan,pair,[mod],null,style);
        A.deepEqual(result.optional.filter(i=>picks.includes(i)),[style==='case'||!other?p.id:other.id]);
        A.deepEqual(serverPlan(plan,result).optional,[]);
      }
      await choices(pair,key,n,p,other);
    }
    page.w.close();
  }
  A.deepEqual([counts.current,counts.archived,counts.matched,counts.runtime,counts.staticOnly,counts.wrong,counts.duplicate,counts.switched],
    [40,68,52,8,44,104,52,19]);
  A.deepEqual([counts.jars,counts.profiles,counts.alternates,counts.prior],[108,7,3,12]);
  A.equal(counts.scans,proof?59:0);
  A.deepEqual(errors,[]);A.deepEqual(requests,[]);
  console.log(JSON.stringify(counts));
}
run().catch(e=>{console.error(e);process.exitCode=1;});
