// Pin both ore maker editions, check release handoffs and exercise local import/export without player files.
// Use Node 24+ with jsdom. No requests are made and no user texture is stored.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const crypto=require('node:crypto'),zlib=require('node:zlib');
const {JSDOM,VirtualConsole}=require(process.env.MCMODS_JSDOM||'jsdom');
const root=process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const sha=(body,encoding='hex')=>crypto.createHash('sha256').update(body).digest(encoding);
const site='https://mcmods.esmp.app',slug='more-ores-more-fun',route='/projects/'+slug+'/',projectURL=site+route;
const guide='https://wiki.mcmods.esmp.app/mods/'+slug+'/';
const download='Ore-Shapes-Offline-1.20.1.html', live=read('inlays/index.html'),offline=read('inlays/'+download);
const offlineHash='ec94361ff7d804fab48dfa8bfefebe6d10b94aa48e2943e0a041693878f23e42';
assert.equal(sha(offline),offlineHash,'Review the portable artifact before changing its pin');
const players={Fabric:8909876,Quilt:10003144};
const checked=[
  [8909876,'Fabric',7325512,'38835b33dc60a309840797c1dc76df90b07a9ddac30a15f7f2bdf1ab1f258a07'],
  [8904791,'Fabric',7381500,'5e65f495f7d5dc1a64c3caf2cb51521dcbbc9451b54654f2cf31c276c7068883'],
  [10003144,'Quilt',7195754,'82b3faf3343cc4a8c75b9352e8519168c2066da5fa25ea1049a080cdd323b071']
];
const errors=[],requests=[],events=new VirtualConsole().on('jsdomError',e=>errors.push(String(e)));
const seen=(...args)=>{requests.push(String(args[0]));assert.fail('Unexpected outbound request');};
function windowFor(markup,url){
  const w=new JSDOM(markup,{url,runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:events}).window;
  w.fetch=w.open=w.navigator.sendBeacon=seen;
  w.XMLHttpRequest=w.WebSocket=w.EventSource=w.Worker=function(...args){seen(...args);};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  return w;
}
function handoffs(d){
  const project=JSON.parse(read('catalog.json')).projects.find(p=>p.slug===slug);
  assert.equal(project.id,1699926);
  const pins=JSON.parse(read('tools/expedition-files.json')), hashes=JSON.parse(read('tools/release-digests.json'));
  const w=windowFor(read(route.slice(1)+'index.html'),projectURL),doc=w.document;
  const dialog=doc.querySelector('#download-picker');
  dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
  const link=loader=>{
    const links=[...doc.querySelectorAll('a[href="/inlays/"]')];
    assert.equal(links.length,1);
    const a=links[0];
    assert.equal(a.textContent,'Make an ore pack');
    assert(a.closest('.project-head .action-set'));
    assert(!a.closest('[hidden], [inert], [aria-hidden=true], dialog, details, [download]'));
    assert.match(a.parentElement.textContent,/optional client tool for Fabric or Quilt 1\.20\.1 only/i);
    const setup=loader?'game=1.20.1&loader='+loader+'&mods='+slug+'#downloads':'mods='+slug;
    assert.equal(doc.querySelector('.project-head [data-installer]').href,site+'/install/?'+setup);
    const mining=loader?'?mc=1.20.1&loader='+loader+'&mining='+players[loader]:'';
    assert.equal(doc.querySelector('.project-head a[href^="https://wiki."]').href,guide+mining);
  };
  link();
  for(const tag of doc.querySelectorAll('script[src]')){
    const name=new URL(tag.src).pathname.slice(1);
    if(/^assets\/(release-index|share-file|picker|filter)\.js$/.test(name))w.eval(read(name));
  }
  const choices=JSON.parse(doc.querySelector('#download-options').textContent)[slug];
  const targets=[...d.querySelectorAll('main a[href]')];
  for(const url of [projectURL,guide])assert(targets.some(a=>a.href===url),url);
  for(const [id,loader,bytes,digest] of checked){
    const pin=pins[id],f=project.files.find(f=>f.id===id);
    assert.equal(pin.project,project.id);
    assert.equal(pin.role,'Primary');
    assert.deepEqual(pin.loaders,[loader]);
    assert.deepEqual(pin.games,['1.20.1']);
    assert.equal(pin.sha256,digest);assert.equal(hashes[id],digest);assert.equal(f.bytes,bytes);
    assert.equal(f.role,pin.role);assert.deepEqual(f.loaders,pin.loaders);assert.deepEqual(f.gameVersions,pin.games);
    assert.equal(f.downloadUrl,project.projectUrl+'/download/'+id);
    assert.equal(f.pageUrl,project.projectUrl+'/files/'+id);
    const ref=targets.find(a=>a.href===f.pageUrl);
    assert(ref && ref.textContent.includes('#'+id),f.pageUrl);
    w.history.replaceState({},'',route+'?q='+id+'#file-'+id);
    w.dispatchEvent(new w.Event('popstate'));
    const button=doc.querySelector('.project-head .pick-open');
    assert.equal(f.optionalOreShapesPackId,10009611);
    const oreLink=doc.querySelector('#file-'+id+' a[href="'+project.projectUrl+'/download/10009611"]');
    assert(oreLink);
    assert.equal(oreLink.closest('p').textContent.includes('Files checked offline for this earlier build'),id===8904791);
    if(id===8904791){
      assert(!choices.choices.some(c=>c[3]===id));
      assert(button.disabled&&button.hidden);
      assert.equal(doc.querySelector('.project-head .pick-result').hash,'#file-'+id);
      assert.equal(doc.querySelector('#file-'+id+' a.button').href,f.downloadUrl);
      assert(!doc.querySelector('.project-head [data-installer][href]'));
      assert.equal(doc.querySelector('.project-head a[href^="https://wiki."]').href,guide+'?mc=1.20.1&loader=Fabric&mining='+id);
      continue;
    }
    assert(choices.choices.some(([game,platform,,file])=>game==='1.20.1'&&platform===loader&&file===id));
    assert(choices.files[id].optional.some(([,url])=>url===project.projectUrl+'/download/10009611'));
    link(loader);
    button.click();assert(dialog.open);
    assert.equal(doc.querySelector('#pick-loader').value,loader);
    assert.equal(doc.querySelector('#pick-version').textContent,'1.20.1');
    assert.equal(doc.querySelector('#pick-one').href,f.downloadUrl);
    assert(doc.querySelector('#pick-both').hidden);
    dialog.close();
  }
  w.close();
}
function verifyPage(w,portable){
  const d=w.document, policy=d.head.querySelector('meta[http-equiv="Content-Security-Policy" i]');
  assert(policy);
  assert(!d.querySelector('script[src], link[rel="stylesheet"], iframe, object, embed, form[action]'));
  for(const node of d.querySelectorAll('[src]'))assert.match(node.getAttribute('src'),/^data:/);
  const csp=new Map(policy.content.split(';').filter(s=>s.trim()).map(s=>{
    const [name,...values]=s.trim().split(/\s+/);return [name,values];
  }));
  for(const name of ['default-src','connect-src','object-src','form-action','base-uri'])assert.deepEqual(csp.get(name),["'none'"],name);
  assert(!csp.has('script-src-elem'));
  const scripts=[...d.querySelectorAll('script:not([type="application/json"])')];
  assert.equal(scripts.length,portable?4:5);
  const expected=scripts.map(tag=>{
    assert(policy.compareDocumentPosition(tag)&w.Node.DOCUMENT_POSITION_FOLLOWING);
    assert.doesNotMatch(tag.textContent,/\b(fetch\s*\(|XMLHttpRequest\b|WebSocket\b|EventSource\b|sendBeacon\s*\()/);
    return "'sha256-"+sha(tag.textContent,'base64')+"'";
  });
  assert.deepEqual(csp.get('script-src').sort(),expected.sort());
  if(portable){
    assert(!d.querySelector('a[href],link,[src],form,iframe,img'));
    assert.deepEqual(csp.get('style-src'),[...d.querySelectorAll('style')].map(t=>"'sha256-"+sha(t.textContent,'base64')+"'"));
  }else{
    assert.deepEqual(csp.get('font-src'),['data:']);
    assert.deepEqual(csp.get('img-src'),['data:']);
    assert.deepEqual(csp.get('style-src'),["'unsafe-inline'"]);
    assert.equal(sha(scripts[0].textContent),'1e080c3ef8d355967fc696fbc3aae3be96abcc62bd9dca7429335e9566dbc156');
    assert.equal(d.querySelector('main h1').textContent.trim(),'Make an ore pack');
    assert.match(d.querySelector('main').textContent,/experimental client tool/i);
    const header=d.querySelector('header.mast'),logo=header.querySelector('.wordmark');
    assert.equal(logo.href,site+'/');assert.equal(logo.textContent,'Pixistone');
    for(const url of [site+'/#projects','https://wiki.mcmods.esmp.app/'])assert([...header.querySelectorAll('nav a')].some(a=>a.href===url));
    assert(d.querySelector('footer.foot').textContent.includes('Pixistone (TurtleThePro820)'));
    const a=d.querySelector('a[download="'+download+'"]');
    assert.equal(a.href,site+'/inlays/'+download);
    assert.equal(a.textContent.trim(),'Download offline tool');
    assert(!a.closest('[hidden], [inert], [aria-hidden=true], dialog'));
    handoffs(d);
  }
  assert.match(d.querySelector('main').textContent,/Fabric\s+&\s+Quilt\s+(?:Java\s+)?1\.20\.1/);
  assert(d.querySelector('input[type="file"]#files[multiple]'));
  assert(d.querySelector('button#make:disabled'));
  const weights=d.querySelector('#weights[type="application/json"]');
  assert.equal(d.querySelectorAll('script[type="application/json"]').length,1);
  assert.equal(sha(weights.textContent),'cfb02d0be71bff21e2622f4d94cf7d84d543a6df413d6b4108750e019893e709');
  return {scripts:scripts.map(s=>s.textContent),weights:JSON.parse(weights.textContent),policy:policy.content};
}
// Make asymmetric, opaque PNG inputs from numbers. No Minecraft assets or user uploads.
function png(seed){
  const u=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n>>>0);return b;};
  function chunk(name,data){
    const body=Buffer.concat([Buffer.from(name),data]);return Buffer.concat([u(data.length),body,u(zlib.crc32(body))]);
  }
  const bytes=Buffer.alloc(16*65);
  for(let y=0;y<16;y++)for(let x=0;x<16;x++)bytes.set([x*11,y*11,seed*25+x+y,255],65*y+4*x+1);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.from([0,0,0,16,0,0,0,16,8,6,0,0,0])),
    chunk('IDAT',zlib.deflateSync(bytes)),chunk('IEND',Buffer.alloc(0))]);
}
function archive(bytes,ids){
  const data=Buffer.from(bytes),dirs=new Map();
  let at=0;
  while(data.readUInt32LE(at)===0x04034b50){
    assert.equal(data.readUInt16LE(at+8),0);
    const count=data.readUInt32LE(at+18),n=data.readUInt16LE(at+26);
    const key=data.toString('utf8',at+30,at+30+n);
    const start=at+30+n+data.readUInt16LE(at+28);
    const body=data.subarray(start,start+count);
    assert.equal(zlib.crc32(body),data.readUInt32LE(at+14));assert(!dirs.has(key));
    dirs.set(key,body);at=start+count;
  }
  assert.equal(data.readUInt32LE(at),0x02014b50);
  assert.equal(data.readUInt32LE(data.length-22),0x06054b50);
  assert.equal(data.readUInt16LE(data.length-12),dirs.size);
  assert.equal(JSON.parse(dirs.get('pack.mcmeta')).pack.pack_format,15);
  const names=[...dirs.keys()].filter(k=>k.endsWith('.json'));
  assert.deepEqual(names.sort(),ids.map(id=>'assets/moreores/models/block/'+id+'.json').sort());
  const textures=new Set();
  for(const name of names){
    const model=JSON.parse(dirs.get(name));
    assert.equal(model.parent,'minecraft:block/cube');
    for(const face of ['north','south','east','west','up','down']){
      const ref=model.textures[face];
      assert(ref.startsWith('moreores_inlays:block/'));
      const key='assets/moreores_inlays/textures/'+ref.split(':')[1]+'.png';
      const png=dirs.get(key);assert(png,key);textures.add(key);
      assert.equal(png.readUInt32BE(16),16);assert.equal(png.readUInt32BE(20),16);
    }
  }
  assert.equal(dirs.size,1+names.length+textures.size);
  if(ids.length===559)assert.equal(textures.size,855);
  return sha(data);
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function exercise(w,app,portable){
  const d=w.document,get=id=>d.getElementById(id),zips=[],names=[];
  const pane=d.querySelector('[data-font-panel]');
  w.URL.createObjectURL=b=>{zips.push(b);return 'blob:local-'+zips.length;};
  w.URL.revokeObjectURL=()=>{};
  w.HTMLAnchorElement.prototype.click=function(){assert.match(this.href,/^blob:local-/);names.push(this.download);};
  Object.assign(w,{Blob,TextEncoder,TextDecoder,Response,DecompressionStream,ReadableStream,Uint8Array,ArrayBuffer,DataView});
  w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({createImageData:(width,height)=>({
    width,height,data:new Uint8ClampedArray(width*height*4)})},{get:(target,k)=>target[k]||(()=>{})});
  for(const script of app.scripts)w.eval(script);
  assert(!get('gameRock').hidden && get('fromFiles').hidden && !get('saveLinked').disabled);
  assert.equal(get('linked').getAttribute('aria-pressed'),'true');
  assert.match(get('gameList').textContent,/Aluminum Ore .*4 models/);
  get('personal').click();
  assert(get('gameRock').hidden && !get('fromFiles').hidden);
  await tick();
  if(!portable){
    assert(!pane.hidden);
    const select=pane.querySelector('[data-font-select]');
    assert.equal(select.value,'zen');
    assert.equal(select.selectedOptions[0].textContent,'Zen Kaku Gothic Antique');
    select.value='orbitron';select.dispatchEvent(new w.Event('change'));
    pane.querySelector('[data-font-apply]').click();
    assert.equal(d.documentElement.dataset.font,'orbitron');assert.equal(pane.dataset.lit,'on');
    pane.querySelector('[data-font-reset]').click();
    assert.equal(select.value,'zen');assert.equal(pane.dataset.lit,'off');
  }
  const {patterns,groups}=w.OreInlays;
  assert.equal(groups.size,79);assert.equal(patterns.size,559);
  assert.deepEqual([...patterns.keys()].sort(),Object.keys(app.weights).sort());
  assert(Object.values(app.weights).every(v=>Number.isSafeInteger(v)&&v>0));
  assert.equal(get('one').getAttribute('aria-pressed'),'true');
  assert.equal(get('ore').value,'aluminum_ore');assert(get('make').disabled);
  const inputs=['stone','deepslate','deepslate_top','netherrack','end_stone'].map((name,i)=>new File([png(i)],name+'.png'));
  Object.defineProperty(get('files'),'files',{value:inputs});
  get('files').dispatchEvent(new w.Event('change'));
  for(let i=0;i<2000&&get('dropbox').getAttribute('aria-busy')==='true';i++)await tick();
  assert.equal(get('dropbox').getAttribute('aria-busy'),'false');
  assert(!get('make').disabled && get('warnings').hidden);
  assert.match(get('summary').textContent,/Aluminum Ore.*1 ore.*4 models/);
  const single=[...patterns].filter(([,p])=>p.block==='aluminum_ore').map(([id])=>id);
  assert.equal(single.length,4);
  get('next').click();get('make').click();
  assert.equal(names[0],'Ore-Shapes-1.20.1-aluminum_ore.zip');
  const one=archive(await zips[0].arrayBuffer(),single);
  get('rocks').click();assert.equal(get('rocks').getAttribute('aria-pressed'),'true');
  assert.match(get('summary').textContent,/79 ores.*559 models/);
  get('include-deepslate').click();assert.match(get('summary').textContent,/47 ores.*263 models/);
  get('include-deepslate').click();get('make').click();
  assert.equal(zips.length,2);
  assert.match(names[1],/^Ore-Shapes-1\.20\.1-[a-z_-]+\.zip$/);
  const all=archive(await zips[1].arrayBuffer(),[...patterns.keys()]);
  get('one').click();get('clear').click();
  assert(get('make').disabled && get('clear').hidden);
  await tick();w.close();
  return {one,all};
}
async function run(){
  const view=windowFor(live,site+'/inlays/');
  const page=verifyPage(view,false);
  const checkedLive=await exercise(view,page,false);
  const local=windowFor(offline,'file:///portable/'+download);
  const portable=verifyPage(local,true);
  assert.deepEqual(page.scripts.slice(1),portable.scripts);
  assert.deepEqual(page.weights,portable.weights);
  assert.deepEqual(await exercise(local,portable,true),checkedLive);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log(JSON.stringify({route:'/inlays/',players,releasePins:Object.fromEntries(checked.map(([id,,,pin])=>[id,pin])),
    clientOnly:true,checks:'Site and offline DOM, synthetic PNGs, local ZIP comparisons',
    ores:79,patterns:559,widgets:['one','rocks'],exports:checkedLive,requests:requests.length,
    inlineScripts:page.scripts.length,policy:page.policy,sha256:sha(live),offlineSha256:sha(offline)}));
}
run().catch(error=>{console.error(error);process.exitCode=1;});

