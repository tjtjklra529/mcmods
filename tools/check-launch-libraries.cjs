// Check the public log helper against the install planner, including combined setups.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=n=>fs.readFileSync(path.resolve(__dirname,'..',n),'utf8');
const data=(k,id)=>JSON.parse(read(k+'/index.html').split('id="'+id+'">')[1].split('</script>')[0]);
const site=data('launch','example-data'),plan=data('install','plan-data');
const scan=require('./launch-scan.js'),{libraryGuide}=require('./launch-advice.js');
const {resolve,serverPlan}=require('../assets/install.js');
const stats={profiles:0,pins:0,messages:0,plans:0,combinations:0,shared:0,blocked:0};
const ids=Object.entries(site.keys.ids);
const library=(g,env)=>libraryGuide(g,env);
function input(pair,lines,server=false){
  const [game,loader]=pair.split('|');
  return 'Loading Minecraft '+game+' with '+(loader.endsWith('Fabric')?'Fabric':loader)+' Loader 0.19.5\n'+
    lines.join('\n')+(server?'\nType: Dedicated Server':'');
}
function message(mod,dep,wrong=false){
  return " - Mod 'Example' ("+mod+") 1.0 requires any version of "+(wrong?
    "mod 'Example' ("+dep+"), but only the wrong version is present: 0.0.1!":dep+', which is missing!');
}
function get(pair,lines,server=false){
  const env=scan(input(pair,lines,server),site.keys);
  assert(env.issues.length);
  return library(site,env);
}
function verify(result,pair,server){
  const [game,loader]=pair.split('|');
  assert(result?.items.length && result.links.length);
  for(const item of result.items){
    assert.equal(item.url,plan.libraries[item.file].details);
    assert.equal(item.name,plan.libraries[item.file].name);
    assert.match(item.url,/^https:\/\/www\.curseforge\.com\/minecraft\/mc-mods\/[a-z-]+\/files\/\d+$/);
    if(plan.libraryGames[item.file])assert(plan.libraryGames[item.file].includes(game));
  }
  for(const link of result.links){
    const u=new URL(link.url);
    assert.equal(u.origin,'https://mcmods.esmp.app');
    if(u.pathname==='/install/'){
      assert.equal(u.searchParams.get('game'),game);
      assert.equal(u.searchParams.get('loader'),loader);
      assert.equal(u.searchParams.get('side'),server?'server':null);
      const keys=u.searchParams.get('mods').split(',');
      let resolved=resolve(plan,pair,keys,Number(u.searchParams.get('api')));
      if(server)resolved=serverPlan(plan,resolved);
      assert(resolved.mods && !resolved.conflict);
      for(const file of link.files)assert(resolved.mods.some(m=>m.id===file));
      for(const item of result.items)assert(resolved.libraries.includes(item.file),[pair,keys,item.file]);
      stats.plans++;
    }else{
      assert(!server && u.pathname==='/projects/cinder-tyrant-server-edition/');
      assert.equal(u.hash,'#file-'+site.hud[pair]);
    }
  }
}
for(const [pair,targets]of Object.entries(site.pins)){
  stats.profiles++;
  const samples=new Map();
  for(const [file,deps]of Object.entries(targets)){
    const hud=site.hud[pair]===+file;
    const project=hud?1823067:plan.ownerByFile[file];
    const mod=ids.find(([,p])=>p===project)[0];
    const client=hud||plan.clientOnly.includes(+file);
    stats.pins++;
    for(const [dep,n]of Object.entries(deps)){
      if(hud)assert.equal(plan.hudLibraries[file][pair.split('|')[0]],n);
      else assert(plan.builds[file].required.includes(n));
      for(const server of [false,true])for(const wrong of [false,true]){
        const line=message(mod,dep,wrong);
        const result=get(pair,[line],server);
        if(client&&server){assert.equal(result,null);stats.blocked++;continue;}
        assert.deepEqual(result?.items.map(i=>i.file),[n],[pair,mod,dep]);
        assert(result.links.some(link=>link.files.includes(+file)));
        verify(result,pair,server);
        stats.messages++;
        samples.set(line,{line,n,mod});
      }
    }
  }
  const tests=[...samples.values()];
  for(let i=0;i<tests.length;i++)for(const b of tests.slice(i+1)){
    const a=tests[i];
    const result=get(pair,[a.line,b.line]);
    verify(result,pair,false);
    const sameProject=site.libraries[a.n].project===site.libraries[b.n].project;
    if(sameProject && a.n!==b.n)stats.shared++;
    const expected=sameProject?[a.n===b.n?a.n:plan.shared[pair]]:[a.n,b.n];
    assert.deepEqual(result.items.map(item=>item.file),expected);
    assert.deepEqual(get(pair,[b.line,a.line]).items.map(item=>item.file).sort(),[...expected].sort());
    stats.combinations++;
  }
}
const game='1.21.1|Fabric',carry=message('carryandquarry','fabric-api');
const heart=message('cindertyrant_server_hud','fabric-api');
const tyrant=message('cindertyrant','fabric-api');
const one=(p,lines)=>get(p,lines)?.items.map(i=>i.file);
assert.deepEqual(one(game,[carry]),[8786256]);
assert.deepEqual(one(game,[tyrant]),[6941910]);
assert.deepEqual(one(game,[tyrant,heart]),[8786256]);
assert.deepEqual(one('1.21.7|Fabric',[heart]),[6749190]);
assert.deepEqual(one('1.21.8|Fabric',[heart]),[7228829]);
assert.deepEqual(one('26.3 Snapshot 6|Fabric',[message('ideas','mo_glass')]),[8528275]);
assert.deepEqual(one('26.3|Quilt',[message('heedlesshorticulture','fabric-api')]),[8882089]);
assert.deepEqual(one('26.3|Fabric',[message('heedlesshorticulture','fabric-api'),carry]),[9078180]);
for(const mod of Object.keys(site.keys.bundled).filter(n=>n.startsWith('moreores_'))){
  assert.deepEqual(one('1.20.1|Quilt',[message(mod,'fabric-api')]),[5955603]);
  assert.equal(get('1.20.1|Fabric',[message(mod,'fabric-api')]),null);
}
for(const line of [input(game,[carry, input(game,[carry])]),carry,input('1.20.1|Forge',[carry]),
    input('1.14|Fabric',[tyrant]),input('1.21.1|Fabric',[message('gw_hearthworks','fabric-api')]),
    input('1.21.1|Fabric',[carry, message('carryandquarry','minecraft')]),
    input('26.3|Fabric',[message('ideas','mo_glass')]),input('1.0|Fabric',[message('cindertyrant','legacy-fabric-api')]),
    input(game,[carry,'Duplicate mods present: carryandquarry']),input('1.21.1|Quilt',[message('cindertyrant','quilt_base')])]){
  assert.equal(library(site,scan(line,site.keys)),null,line);
  stats.blocked++;
}
const excerpt=scan(input(game,[carry]),site.keys);
assert.equal(library(site,{...excerpt,omitted:true}),null);
assert.equal(library(site,{...excerpt,mixed:true}),null);
assert.equal(stats.profiles,73);
assert.equal(stats.pins,168);
console.log(JSON.stringify(stats));
