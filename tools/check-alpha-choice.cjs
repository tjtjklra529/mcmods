// Real generated pages and filters with synthetic digest responses. No file uploads.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM || 'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const site='https://mcmods.esmp.app',slug='make-n-partake',route='/projects/'+slug+'/';
const file='https://www.curseforge.com/minecraft/mc-mods/'+slug+'/files/10574673';
const cdn='https://edge.forgecdn.net/files/10574/673/MakeNPartake-alpha000001-fabric-26.3.jar';
const digest='51f3490f2837f4631c6fa8954ddf686f1b0c4b9c8b4b0ce8702ac3198067a927';
const profile='?game=26.3&loader=Fabric#file-10574673';
const errors=[],checks={searches:0,conflicts:0,valid:0,comparisons:0,digests:0};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function open(page,query='',noDialog=false) {
  const virtualConsole=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
  const {window:w}=new JSDOM(read(page.slice(1)+'index.html'),{
    url:site+page+query,runScripts:'outside-only',virtualConsole});
  const d=w.document,$=selector=>d.querySelector(selector),dialog=$('#download-picker');
  if(noDialog) dialog.showModal=undefined;
  else dialog.showModal=()=>{dialog.open=true;};
  dialog.close=()=>{dialog.open=false;};
  w.fetch=w.open=()=>assert.fail('Unexpected request');
  Object.defineProperty(w.crypto,'subtle',{value:{
    async digest(name,bytes){assert.equal(name,'SHA-256');checks.digests++;return Buffer.from(bytes,'hex');}
  }});
  w.File.prototype.arrayBuffer=()=>assert.fail('No real files');
  for(const tag of d.querySelectorAll('script[defer][src]')){
    const name=new URL(tag.src).pathname.slice(1);
    w.eval(read(name));
  }
  assert.equal(w.PixistoneReleases.length,877);
  assert(!w.PixistoneReleases.some(x=>x.id===10574673 || x.slug===slug));
  function visit(q,event='popstate'){
    w.history.replaceState({probe:1},'',site+page+q);
    w.dispatchEvent(new w.Event(event));
    assert.equal(w.history.state.probe,1);
  }
  async function identify(box,size,hash,outcome){
    const input=box.querySelector('input[type=file]'),button=box.querySelector('button');
    let reads=0;
    const file={name:'changed-name.jar',size,arrayBuffer:async()=>{reads++;return hash;}};
    Object.defineProperty(input,'files',{value:[file],configurable:true});
    input.dispatchEvent(new w.Event('change',{bubbles:true}));
    while(button.disabled) await tick();
    const status=box.querySelector('p[role=status]');
    assert.equal(status.dataset.outcome,outcome);
    if(size===816058) assert.equal(reads,1);
    else assert.equal(reads,0);
    if(outcome==='different') assert(!status.querySelector('a'));
    assert.equal(w.localStorage.length+w.sessionStorage.length,0);
    checks.comparisons++;
    return status;
  }
  return {w,d,$,dialog,visit,identify};
}
(async()=>{
  const home=open('/');
  const row=home.$('[data-alpha-preview]'),count=home.$('[data-count]');
  assert.equal(count.textContent,'18 projects · 1 test-world Alpha');
  assert(!home.$('#pick-project option[value="'+slug+'"]'));
  assert(!Object.hasOwn(JSON.parse(home.$('#download-options').textContent),slug));
  assert(!read('catalog.json').includes('10574673') && !read('install/index.html').includes('10574673'));
  const search=(q,expected)=>{
    const input=home.$('input[name=q]'); input.value=q;
    input.dispatchEvent(new home.w.Event('input',{bubbles:true}));
    assert.equal(!row.hidden,expected,q);
    assert.equal(count.textContent.includes('1 test-world Alpha'),expected,q);
    if(expected)assert(home.$('[data-empty]').hidden);
    checks.searches++;
  };
  for(const q of ["Make 'n Partake - Alpha 000001 (2×2 grinder)",'0.1.0-alpha000001','cook','food',
    'fries','bratwurst','hamburger','hot dog','spaghetti bolognese','26.3 Fabric','1899955','Project ID 1899955',
    cdn,cdn.replace('edge.','mediafilez.')+'?signature=temporary',site+route+profile,
    site+route+'?q=10574673#file-10574673',file]) search(q,true);
  for(const q of [site+route+'?game=1.20.1',site+route+'?loader=Quilt',site+route+'?q=1234567',
    site+route+'#file-1234567',site+route+'?role=Source','project 10574673','file 1899955',
    cdn.replace('000001','000002'),cdn.replace('673','674'),file.replace('10574673','10574674'),
    'food Forge','0.1.0-alpha000002','fries 1.20.1']) search(q,false);
  search('',true);
  home.visit('?q=partake&loader=Quilt');assert(row.hidden);
  home.visit('?q=10574673#file-10574673');assert(!row.hidden);
  home.visit('?q=10574673#file-1234567');assert(row.hidden);
  home.visit('');assert.equal(count.textContent,'18 projects · 1 test-world Alpha');
  const box=home.$('#identify');
  const match=await home.identify(box,816058,digest,'match');
  assert.match(match.textContent,/Test-world Alpha · Minecraft 26\.3 · Fabric/);
  assert.equal(match.querySelector('a').href,site+route+'?q=10574673#file-10574673');
  assert(!match.querySelector('a[href*="curseforge"]'));
  await home.identify(box,816058,'00'.repeat(32),'different');
  await home.identify(box,3416953,digest,'different');
  home.w.close();
  const page=open(route,'?game=1.20.1&loader=Quilt');
  function block(view){
    view.$('.pick-open')?.click();
    assert(!view.dialog.open && !view.$('#test-conflict').hidden);
    assert.equal(view.$('#test-conflict a').href,site+route);
    assert(!view.$('a[href*="10574673"],#download-picker a[href]'));
    assert(!view.$('.pick-open:not([disabled])'));
    checks.conflicts++;
  }
  function valid(q,event){
    page.visit(q,event);assert(page.$('#test-conflict').hidden,q);
    const button=page.$('.pick-open');assert(!button.hidden && !button.disabled);
    button.click();assert(page.dialog.open);
    assert.equal(page.$('#pick-one').href,file);
    assert.equal(page.$('#pick-one').textContent,'View Alpha on CurseForge');
    assert.equal(page.$('#pick-loader').value,'Fabric');
    assert.equal(page.$('#pick-version').textContent,'26.3');
    assert.equal(page.$('[data-card-download]').href,file);
    assert(!page.$('a[href*="/download/"],a[href^="/install/"]'));
    checks.valid++;
  }
  block(page);
  for(const q of ['?game=26.3&game=1.20.1','?q=1234567#file-1234567','?q=10574673#file-1234567',
    '?loader=Quilt','?channel=Release','?edition=Core','?role=Source','?mc=1.21','?file=1234567',
    '?q=10574673&q=9237631','?q='+encodeURIComponent(site+route+'?loader=Forge'),'#file-1234567']){
    valid(profile);page.visit(q,q.startsWith('#')?'hashchange':'popstate');block(page);
  }
  for(const q of ['','?q=10574673#file-10574673','?q='+encodeURIComponent(cdn),
    '?channel=Alpha&role=Primary&kind=Mod','?version=0.1.0-alpha000001','?q=Fabric+26.3&ref=test']){
    valid(q,'pageshow');page.dialog.close();
  }
  const details=page.$('.test-kitchen details'),local=details.querySelector('.release-check');
  details.open=true;details.dispatchEvent(new page.w.Event('toggle'));
  assert.equal(local.querySelector('code').textContent,digest);
  await page.identify(local,816058,digest,'match');
  await page.identify(local,816058,'00'.repeat(32),'different');
  await page.identify(local,3416953,digest,'different');
  page.w.close();
  const fallback=open(route,'?game=1.19.2',true);
  block(fallback);fallback.visit('');assert.equal(fallback.$('[data-card-download]').href,file);
  fallback.w.close();
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify(checks));
})().catch(err=>{console.error(err);process.exitCode=1;});
