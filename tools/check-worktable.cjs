// Run with Node 24 and jsdom. Optional local release evidence is read only by this test.
'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT||path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const env=process.env.MCMODS_WORKTABLE_AUDIT, proof=env ? JSON.parse(fs.readFileSync(env,'utf8')) : null;
const projects=JSON.parse(read('catalog.json')).projects;
const find=id=>projects.find(p=>p.id===id);
const site='https://mcmods.esmp.app', slug='grand-workshop';
const clean=[9977827,9983898,10018879,10018941,10024496,10024511,10226483,10226494,10253738,
  10256652,10266772,10269135,10269615,10705756,10705772,10707256,10717761,10717763,10722646,10729746,10729747,10730380,10730384,10730382];
const jar=find(1700306).files.filter(f=>f.role==='Primary');
const affected=jar.map(f=>f.id).filter(n=>!clean.includes(n)).sort((a,b)=>a-b);
const zip=n=>n===9969179?9978051:[10268495,9855369,9855933,9858219,9967528,9967530,9968235,9968410,
  9968887,9969015,9969021,9969126,9969131,9969159,9969171,9969181,9969186,9969187,9969188,9969190].includes(n)?9978055:null;
const guide=n=>'https://wiki.mcmods.esmp.app/mods/grand-workshop/?worktable='+n+'#fix-worktable-names-in-an-older-world';
const html=read('install/index.html'), plan=JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
assert.equal(jar.length,144);
assert.equal(affected.length,120);
assert.deepEqual(plan.worktableNames.files,affected);
if(proof) assert.deepEqual(Object.keys(proof.targetFiles).map(Number),affected);
const stats={archiveBytes:!!proof,diagnostics:0,tested:0,correct:0,atelier:0,localFiles:0,profileChecks:0,
  coreOrComplete:0,standalone:0,withAdvice:0,serverChecks:0};
const origin='https://www.curseforge.com/minecraft/mc-mods/grand-workshop/download/';
for(const id of [9978051,9978055]) {
  const match=affected.filter(n=>zip(n)===id);
  const pack=find(1700306).files.find(f=>f.id===id);
  assert.deepEqual([pack.parentId,...pack.compatibleModFileIds].sort((a,b)=>a-b),match);
  assert.deepEqual(plan.extras[id].companions,match);
  assert(!pack.testedPlatforms.some(([game,loader])=>game==='1.21'&&loader==='Quilt'));
}
for(const project of [find(1700306),find(1700495)]) {
  const page=new JSDOM(read('projects/'+project.slug+'/index.html'),{url:site+'/projects/'+project.slug+'/'});
  const doc=page.window.document;
  for(const file of project.files) {
    const row=doc.getElementById('file-'+file.id);
    assert(row);
    const n=project.id===1700306?file.id:file.dependencies.find(d=>d.projectId===1700306&&d.relation==='Includes')?.fileId;
    const broken=file.role==='Primary'&&affected.includes(n);
    const links=[...row.querySelectorAll('a')].map(a=>a.href);
    const pack=project.id===1700306&&file.role==='Primary'?zip(n):null;
    const urls=links.filter(url=>url.includes('?worktable='));
    assert.deepEqual(urls,broken?[guide(n)]:[],file.id);
    if(project.id===1700306&&file.role==='Primary') {
      assert.equal(file.worktableNamesPackId??null,pack);
      assert.deepEqual(links.filter(l=>[origin+9978051,origin+9978055].includes(l)),pack?[origin+pack]:[]);
      if(file.germanNamesPackId) assert(links.includes(origin+file.germanNamesPackId));
      if(pack) stats.tested++;
      else if(broken) stats.diagnostics++;
      else stats.correct++;
    }
    if(project.id===1700495&&file.role==='Primary') {
      assert.equal(broken,file.id!==9978345);
      if(proof) assert.equal(proof.atelier[file.id].complete,n);
      if(broken) stats.atelier++;
    }
    if(broken&&!pack) {
      const note=row.querySelector('[data-worktable="'+n+'"]');
      assert.match(note.textContent,/Five English worktable names contain extra characters/);
      assert.equal(note.querySelectorAll('a').length,1);
      assert.equal(note.querySelector('a').href,guide(n));
    }
  }
  page.window.close();
}
assert.deepEqual([stats.diagnostics,stats.tested,stats.correct,stats.atelier],[99,21,24,6]);
const errors=[],requests=[],copies=[];
const dom=new JSDOM(html,{url:site+'/install/#check',runScripts:'outside-only',
  virtualConsole:new VirtualConsole().on('jsdomError',e=>errors.push(String(e)))});
const w=dom.window,d=w.document,el=id=>d.getElementById(id);
const noNetwork=(...args)=>{requests.push(String(args[0]));throw Error('Network attempt')};
Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:noNetwork,open:noNetwork});
w.navigator.sendBeacon=noNetwork;
w.navigator.clipboard={writeText:async t=>copies.push(t)};
const registry=new Map();
for(const f of jar) {
  const rec=proof?.primaryFiles[f.id];
  if(proof) assert(rec, f.id);
  const bytes=rec ? fs.readFileSync(path.resolve(process.env.MCMODS_WORKTABLE_ROOT,rec.local)) : Buffer.from('local test '+f.id);
  const hash=crypto.createHash('sha256').update(bytes).digest('hex');
  const pin=plan.pins[f.id]||plan.history[f.id].pin;
  if(rec) {
    assert.equal(hash,rec.sha256);
    assert.deepEqual(pin,[bytes.length,hash]);
  } else pin.splice(0,2,bytes.length,hash);
  registry.set(f.id,{name:f.filename,size:bytes.length,arrayBuffer:async()=>bytes});
}
if(!proof) el('plan-data').textContent=JSON.stringify(plan);
Object.defineProperty(w.crypto,'subtle',{value:crypto.webcrypto.subtle});
w.eval(read('assets/profile-archive.js'));
w.eval(read('assets/install.js'));
function verify(scope,ids) {
  const expected=[...new Set(ids)].filter(n=>affected.includes(n));
  const rows=[...el(scope).querySelectorAll('[data-worktable]')];
  assert.deepEqual(rows.map(row=>Number(row.dataset.worktable)),expected,scope+' '+ids);
  for(const row of rows) {
    assert.equal(row.querySelectorAll('a').length,1);
    const id=Number(row.dataset.worktable), address=new URL(guide(id));
    if(scope==='notice') {
      const file=jar.find(f=>f.id===id);
      address.searchParams.set('mc',file.gameVersions[0]);
      address.searchParams.set('loader',file.loaders[0]);
      address.searchParams.set('edition',file.edition);
    }
    assert.equal(row.querySelector('a').href,address.href);
  }
}
function select(key,value) {
  if(el(key).value===value) return;
  el(key).value=value;
  assert.equal(el(key).value,value);
  el(key).dispatchEvent(new w.Event('change'));
}
function exercisePlans() {
  for(const [pair,options] of Object.entries(plan.rows)) {
    const [game,loader]=pair.split('|');
    const choices=Object.entries(options).filter(([k])=>k.startsWith(slug+'-'));
    if(!choices.length) continue;
    select('game',game);select('loader',loader);
    for(const [k,id] of choices) {
      const mod=el('options').querySelector('input[value="'+k+'"]');
      assert(mod,k);
      mod.click();
      const required=[...el('required').children].map(row=>Number(row.dataset.file));
      const bases=required.filter(n=>registry.has(n));
      assert.equal(bases.length,1,k+pair);
      const n=bases[0];
      if(registry.has(id)) {
        assert.equal(n,id);
        stats.coreOrComplete++;
      } else {
        if(proof) assert.equal(n,proof.standalone[id].core);
        stats.standalone++;
      }
      verify('notice',[n]);
      const optional=[...el('extra-list').children].map(row=>Number(row.dataset.file));
      assert.deepEqual(optional.filter(z=>[9978051,9978055].includes(z)),zip(n)?[zip(n)]:[]);
      el('copy-list').click();
      const copy=copies.pop();
      const listed=copy.split(/\s+/).filter(link=>link.includes('?worktable='));
      assert.deepEqual(listed,affected.includes(n)?[el('notice').querySelector('[data-worktable] a').href]:[]);
      if(affected.includes(n)) stats.withAdvice++;
      el('host').click();
      verify('notice',[]);
      assert.equal(el('extra-list').children.length,0);
      el('copy-list').click();
      assert(!copies.pop().includes('?worktable='));
      stats.serverChecks++;
      el('player').click();
      verify('notice',[n]);
      el('clear').click();
      verify('notice',[]);
    }
  }
  assert.deepEqual([stats.coreOrComplete,stats.standalone],[46,93]);
}
async function inspect(input,files,done) {
  Object.defineProperty(el(input),'files',{value:files,configurable:true});
  el(input).dispatchEvent(new w.Event('change'));
  for(let i=0;i<200&&!done();i++) await new Promise(resolve=>setTimeout(resolve,3));
  assert(done(),input);
}
async function run() {
  try {
    for(const [id,file] of registry) {
      await inspect('owned-files',[file],()=>el('owned-results').children.length===1);
      verify('review',[id]);
      stats.localFiles++;
    }
    await inspect('owned-files',[registry.get(10023252),registry.get(10023252)],()=>el('owned-results').children.length===2);
    verify('review',[10023252]);
    el('forget').click();
    verify('review',[]);
    for(const file of jar) {
      const profile={manifestType:'minecraftModpack',manifestVersion:1,
        minecraft:{version:file.gameVersions[0],modLoaders:[{id:file.loaders[0].toLowerCase()+'-0.19.5',primary:true}]},
        files:[{fileID:file.id,projectID:1700306,required:true}]};
      const make=()=>new File([JSON.stringify(profile)],'manifest.json');
      await inspect('profile-file',[make()],()=>!el('profile-status').textContent.includes('Reading'));
      verify('profile-review',[file.id]);
      stats.profileChecks++;
    }
    exercisePlans();
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify(stats));
  } finally {w.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});

