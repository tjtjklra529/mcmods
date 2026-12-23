// Check the server HUD's API floor across profile review, local files and shared checklists.
'use strict';
const fs = require('node:fs'), path = require('node:path');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {JSDOM, VirtualConsole} = require('jsdom');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const read = n => fs.readFileSync(path.join(root,n),'utf8');
const script = process.argv[3] ? path.resolve(process.argv[3]) : path.join(root,'assets/install.js');
const {analyzeProfile, resolve} = require(script);
const code = fs.readFileSync(script, 'utf8');
const html = read('install/index.html');
const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
const mod = 9964750, hud = 9861382, old = 6941910, shared = 8786256;
const pair = '1.21.1|Fabric', selected = ['cinder-tyrant'];
const origin = 'https://mcmods.esmp.app';
const plan = origin+'/install/?game=1.21.1&loader=Fabric&mods=cinder-tyrant';
const counts = {exports:0, profileLinks:0, local:0, releaseAdvice:0, archives:0, jars:0};
const earlier = 9306432, firstEquip = 9854895, otherMod = 9859202;
const inventory = process.argv[4] && JSON.parse(fs.readFileSync(process.argv[4], 'utf8')).files;
const archive = id => {
  const item = inventory[id], b = fs.readFileSync(path.resolve(item.local));
  assert.equal(crypto.createHash('sha256').update(b).digest('hex'), item.sha256);
  return b;
};
if (inventory) {
  // Published class names are an independent cross-check on the reward table.
  let equip = 0;
  for (const [id, file] of Object.entries(inventory)) {
    if (file.projectId !== 1762839 || file.role !== 'Primary') continue;
    const containsHearts = archive(id).includes(Buffer.from('/EquippedHearts.class'));
    assert.equal(data.cinder[id][0] === 'equip', containsHearts, id);
    if (containsHearts) equip++;
    counts.archives++;
  }
  assert.deepEqual([counts.archives,equip],[139,35]);
}
const ids = d => [...d.querySelectorAll('#required li')].map(e=>Number(e.dataset.file));
function profile(ids, optional=[]) {
  return JSON.stringify({manifestType:'minecraftModpack', manifestVersion:1,
    minecraft:{version:'1.21.1',modLoaders:[{id:'fabric-0.18.6',primary:true}]},
    files:ids.map(id=>({fileID:id,required:!optional.includes(id),
      projectID:data.ownerByFile[id] ?? data.libraries[id]?.project ?? data.serverFiles.items[id].project}))});
}
function scan(ids, optional=[], extra=[]) {
  counts.exports++;
  return analyzeProfile(profile(ids,optional),data,
    extra.length ? {zip:true,inspected:true,included:extra.map(id=>({id}))} : null);
}
for (const primary of [mod, 9306432, 9854895]) {
  for (const api of [[],[old],[shared]]) {
    for (const [main,opt,zip] of [[[primary,hud],[],[]],[[primary],[],[hud]],[[primary,hud],[hud],[hud]],[[hud],[],[primary]]]) {
      const review = scan(main.concat(api), opt, zip);
      assert.deepEqual(review.plan.libraries,[shared]);
      assert.deepEqual(review.plan.mods.map(m=>m.id),[mod]);
      assert.deepEqual(review.apiIssues.map(i=>i.pick),api.includes(old)?[shared]:[]);
    }
  }
  for(const review of [scan([primary]),scan([primary,hud],[hud]),scan([primary,9747631]),scan([primary,9967064])]) {
    assert.deepEqual(review.plan.libraries,[old]);
    assert(!review.plan.preferredApi);
  }
}
assert.deepEqual(scan([mod,hud,9982079]).plan.libraries,[shared]);
assert.equal(scan([hud,shared]).plan,null);
assert.equal(scan([mod,hud,old,shared]).plan,null);
assert.deepEqual(resolve(data,pair,selected).libraries,[old]);
const errors=[], network=[];
const bytes = id => Buffer.from('local file fixture ' + id);
function page(url,simulate=false) {
  const vc = new VirtualConsole().on('jsdomError', e=>errors.push(e));
  const {window:w}=new JSDOM(html,{url,runScripts:'outside-only',virtualConsole:vc});
  const d=w.document;
  Object.assign(w,{File,Blob,TextDecoder,DecompressionStream,fetch:(...args)=>network.push(args)});
  if(simulate) {
    Object.defineProperty(w.crypto,'subtle',{value:crypto.webcrypto.subtle});
    const copy=structuredClone(data);
    for(const id of [mod,hud,old,shared,earlier,firstEquip,otherMod]) {
      const b=bytes(id), hash=crypto.createHash('sha256').update(b).digest('hex');
      if(id===hud)Object.assign(copy.serverFiles.items[hud],{bytes:b.length,sha256:hash});
      else if(copy.history[id]) copy.history[id].pin=[b.length,hash];
      else copy.pins[id]=[b.length,hash];
    }
    d.getElementById('plan-data').textContent=JSON.stringify(copy);
  }
  w.eval(read('assets/profile-archive.js'));
  w.eval(code);
  return w;
}
async function waitFor(test) {
  for(let i=0;i<100 && !test();i++) await new Promise(r=>setTimeout(r,3));
  assert(test());
}
function choose(w,field,files) {
  const input=w.document.getElementById(field);
  Object.defineProperty(input,'files',{value:files,configurable:true});
  input.dispatchEvent(new w.Event('change',{bubbles:true}));
}
async function verifyPlan(url) {
  const w=page(url),d=w.document;
  assert.deepEqual(ids(d),[shared,mod]);
  assert.match(d.getElementById('notice').textContent,/Cinder Heart HUD/);
  assert(!d.getElementById('browse').href.includes('api='));
  let copied;
  Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>{copied=text;}}});
  d.getElementById('copy-list').click();
  assert(copied.includes('/download/'+shared) && !copied.includes('/download/'+old));
  assert(!copied.includes('/download/'+hud));
  d.getElementById('share').click();
  assert.equal(new URL(copied).searchParams.get('api'),String(shared));
  assert(!copied.includes(String(hud)) && !copied.includes('private'));
  const other=page(copied);
  assert.deepEqual(ids(other.document),[shared,mod]);
  other.close();
  d.getElementById('clear').click();
  assert(!w.location.search.includes('api='));
  w.close();
}
function advice(el, expected, enabled=true) {
  const text=el.textContent;
  assert.equal(text.includes('The optional HUD shows equipped Hearts'), enabled);
  assert(!text.includes('The full mod already shows Hearts'));
  assert.equal(text.includes('has its own Heart row'), expected===mod || expected===firstEquip);
  assert.equal(text.includes('Adding the HUD won’t let you equip them'), expected===earlier);
  if (expected) assert(text.includes('Cinder Tyrant #' + expected +
    (expected===earlier ? ' uses Hearts for crafting only' : ' has its own Heart row')));
  counts.releaseAdvice++;
}
async function checkAdvice() {
  for (const [files, expected] of [[[earlier,hud],earlier],[[mod,hud],mod],[[firstEquip,hud],firstEquip],
      [[otherMod,hud],null],[[hud],null],[[mod,earlier,hud],null],[[earlier,otherMod,hud],earlier]]) {
    const w=page(plan+'#check',!inventory),d=w.document;
    if (inventory) Object.defineProperty(w.crypto,'subtle',{value:crypto.webcrypto.subtle});
    choose(w,'owned-files',files.map(id=>new File([inventory ? archive(id) : bytes(id)],'renamed-'+id+'.jar')));
    await waitFor(()=>d.querySelectorAll('#owned-results li').length===files.length);
    assert(!d.getElementById('owned-results').textContent.includes('Unrecognized'));
    advice(d.getElementById('review'),expected);
    if (inventory) counts.jars+=files.length;
    choose(w,'profile-file',[new File([profile(files)],'manifest.json')]);
    await waitFor(()=>d.querySelector('#profile-review [data-role="hud"]'));
    advice(d.getElementById('profile-review'),expected);
    w.close();
  }
  for(const [optional,expected] of [[[earlier],null],[[hud],null]]) {
    const w=page(plan+'#profile'),d=w.document;
    choose(w,'profile-file',[new File([profile([earlier,hud],optional)],'manifest.json')]);
    await waitFor(()=>d.querySelector('#profile-review [data-role="hud"]'));
    advice(d.getElementById('profile-review'),expected,!optional.includes(hud));
    w.close();
  }
  for(const [key,expected] of [['cinder-tyrant',mod],['ideas-workshop',null]]) {
    const w=page(plan.replace('cinder-tyrant',key)+'&api='+shared+'#downloads');
    advice(w.document.getElementById('notice'),expected);
    w.close();
  }
}
async function run(){
  await checkAdvice();
  for(const files of [[mod,hud],[mod,hud,shared],[mod,hud,old]]){
    const w=page(plan+'#profile'),d=w.document;
    choose(w,'profile-file',[new File([profile(files)],'private.json')]);
    await waitFor(()=>d.querySelector('[data-profile-plan]'));
    assert.deepEqual(ids(d),[old,mod]);
    assert.equal(w.location.href,plan+'#profile');
    assert(!d.querySelector('[data-profile-pick="'+old+'"]'));
    assert(Boolean(d.querySelector('[data-profile-pick="'+shared+'"]'))===!files.includes(shared));
    await verifyPlan(d.querySelector('[data-profile-plan]').href);
    counts.profileLinks++;
    w.close();
  }
  for(const [initial,files] of [[plan,[hud]], [plan,[mod,hud,shared]], [origin+'/install/',[mod,hud,old]]]){
    const w=page(initial,true),d=w.document;
    choose(w,'owned-files',files.map(id=>({name:'private.jar',size:bytes(id).length,arrayBuffer:async()=>bytes(id)})));
    await waitFor(()=>d.querySelectorAll('#owned-results li').length===files.length);
    assert.equal(initial,w.location.href);
    const button=[...d.querySelectorAll('#review button')].find(b=>/Use compatible Fabric API|Plan for Fabric 1\.21\.1/.test(b.textContent));
    assert(button);
    button.click();
    assert.deepEqual(ids(d),[shared,mod]);
    assert(!d.querySelector('#review').textContent.includes('too old for the selected Cinder Heart HUD'));
    d.querySelector('#forget').click();
    await verifyPlan(w.location.href);
    counts.local++;
    w.close();
  }
  for (const payload of ['987654321','8786256&api=8786256','08786256','6941910','8786256.0','%3Cimg%3E']) {
    const w=page(plan+'&api='+payload);
    if(payload!==String(old)){
      assert.deepEqual(ids(w.document),[]);
      const notice=w.document.getElementById('notice');
      assert.equal(notice.dataset.reviewField,'api');
      const choose=[...notice.querySelectorAll('button')].find(b=>b.textContent.includes('#'+old));
      choose.click();
    }
    assert.deepEqual(ids(w.document),[old,mod]);
    w.close();
  }
  const w=page(plan.replace('1.21.1','1.20.1')+'&api=8786256');
  assert.deepEqual(ids(w.document),[]);
  assert.equal(w.document.getElementById('notice').dataset.reviewField,'api');
  w.close();
  assert.deepEqual(errors,[]);
  assert.deepEqual(network,[]);
  console.log(JSON.stringify({...counts,network:network.length,errors:errors.length}));
}
run().catch(error=>{console.error(error);process.exitCode=1;});
