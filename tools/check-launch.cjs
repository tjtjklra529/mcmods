// Public, synthetic examples only. Keep real launch logs out of the site repository.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const scan=require('./launch-scan.js'),{route,explain}=require('./launch-advice.js');
const html=read('launch/index.html');
const data=JSON.parse(html.match(/<script type="application\/json" id="example-data">([\s\S]*?)<\/script>/)[1]);
const keys=data.keys;
const test=t=>scan(t,keys);
assert(html.includes("default-src 'none'")&&html.includes("connect-src 'none'")&&html.includes('name="referrer" content="no-referrer"'));
for(const k of ['scan','advice','ui']){
  const content=read('tools/launch-'+k+'.js');
  assert(html.includes(content));
  assert.doesNotMatch(content,/\b(?:fetch|WebSocket|XMLHttpRequest|sendBeacon|localStorage|sessionStorage|innerHTML|indexedDB|document\.cookie)\b/);
}
for(const file of ['index.html','install/index.html','server-plugins/index.html'])assert(read(file).includes('href="/launch/"'));
const forge='Minecraft Version: 1.20.1\nForge: net.minecraftforge:47.4.28\n';
const req="Mod ID: 'grandworkshop', Requested by: 'gw_cultivation', Expected range: '[0.0.1,0.0.1]', Actual version: '0.0.2'";
const mod='Loading Minecraft 1.21.8 with Fabric Loader 0.16.14\n';
const hud=" - Mod 'HUD' (cindertyrant_server_hud) 0.0.1 requires any version of mod 'Fabric API' (fabric-api), which is missing!";
const snap=test('Loading Minecraft 26.3-snapshot-6 with Fabric Loader 0.19.3\nStarting minecraft server version 26.3 Snapshot 6');
assert(!snap.mixed&&snap.game==='26.3 Snapshot 6'&&snap.dedicated);
assert.equal(test('Starting minecraft server version 26.3 Pre-Release 3').game,'26.3 Pre-Release 3');
assert.equal(test('Starting minecraft server version 26.3 Pre-Release 4').game,'unlisted');
const check=test(forge+req);
assert.deepEqual(check.issues,[{kind:'version',mod:'gw_cultivation',dep:'grandworkshop',line:3,needs:'0.0.1',found:'0.0.2'}]);
const first=res=>explain(data,res,res.issues[0]);
// Early Cinder projects use a Fabric Loader banner for both mapping families.
const planner=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
const oldRows=Object.entries(planner.rows).filter(([pair,row])=>/\|(Legacy|Ornithe) Fabric$/.test(pair)&&row['cinder-tyrant']);
assert.equal(oldRows.length,56);
assert(html.includes('data-demo="legacy"'));
const oldBanner=g=>'Loading Minecraft '+g+' with Fabric Loader 0.16.14\n';
const legacyMissing=" - Mod 'Cinder Tyrant' (cindertyrant) 1.1.0 requires any version of mod 'Legacy Fabric API' (legacy-fabric-api), which is missing!";
const oldIssue=" - Mod 'Cinder Tyrant' (cindertyrant) 1.1.0 requires version 0.16.14 or later of mod 'Fabric Loader' (fabricloader), but only the wrong version is present: 0.16.13!";
const oldCounts={'Ornithe Fabric':0,'Legacy Fabric':0,library:0};
for(const [pair,row] of oldRows){
  const [game,loader]=pair.split('|'), file=row['cinder-tyrant'];
  const launchName=game==='1.0'?'1.0.0':game==='1.5.0'?'1.5':game;
  const needs=planner.builds[file].required.includes(8175062);
  oldCounts[loader]++;
  if(needs)oldCounts.library++;
  for(const server of [false,true]){
    const log=oldBanner(launchName).replace('0.16.14',needs?'0.16.14':'0.16.13')+'Minecraft Version: '+game+'\n'+(needs?legacyMissing:oldIssue)
      +(server?'\n at net.fabricmc.loader.impl.launch.knot.KnotServer.main(KnotServer.java:40)':'');
    const env=test(log), result=first(env);
    assert(!env.mixed && env.loader==='Fabric' && env.game===game && env.dedicated===server);
    const [link]=result.links;
    assert.equal(result.links.length,1);
    assert.deepEqual(link.files,[file]);
    assert.equal(link.label,'Check '+loader+' setup');
    const u=new URL(link.url);
    assert.equal(u.pathname,'/install/');
    assert.equal(u.searchParams.get('game'),game);
    assert.equal(u.searchParams.get('loader'),loader);
    assert.equal(u.searchParams.get('mods'),'cinder-tyrant');
    assert.equal(u.searchParams.get('side'),server?'server':null);
    assert.equal(result.body.includes('Legacy Fabric API 1.13.5'),needs);
    if(needs)assert.equal(result.title,'Missing Legacy Fabric API');
  }
}
assert.deepEqual(oldCounts,{'Ornithe Fabric':8,'Legacy Fabric':48,library:11});
assert.equal(first(test(oldBanner('1.12.2')+legacyMissing.replace("mod 'Legacy Fabric API' (legacy-fabric-api)",'legacy-fabric-api'))).title,'Missing Legacy Fabric API');
assert.equal(first(test(oldBanner('1.12.2')+'Cinder Tyrant requires any version of legacy-fabric-api, which is missing!')).title,'Missing Legacy Fabric API');
assert.match(first(test(oldBanner('1.0.0')+legacyMissing)).body,/does not require Legacy Fabric API/);
assert.equal(test(oldBanner('1.12.2')+'[CHAT] '+legacyMissing).issues.length,0);
assert.deepEqual(first(test(oldBanner('1.21.8')+oldIssue)).links[0].files,[10231014]);
assert.equal(first(test(oldBanner('1.12.2')+oldBanner('1.12.1')+legacyMissing)).links.length,0);
assert.equal(test(oldBanner('1.5.1')+'Minecraft Version: 1.5').mixed,true);
const oldEnv=test(oldBanner('1.12.2')+legacyMissing);
const mixinServer='SpongePowered MIXIN Subsystem Version=0.8.7 Service=Knot/Fabric Env=SERVER';
assert.equal(test(oldBanner('1.0.0')+mixinServer).dedicated,true);
assert.equal(test(oldBanner('1.0.0')+mixinServer.replace('SERVER','CLIENT')).dedicated,false);
assert.equal(test(oldBanner('1.0.0')+'[CHAT] '+mixinServer).dedicated,false);
for(const loader of ['','Quilt','NeoForge'])assert.deepEqual(route(data,{...oldEnv,loader},1762839).files,[]);
assert.deepEqual(route(data,oldEnv,1700306,'complete').files,[]);
const ambiguous={...data,picks:{...data.picks,'1.12.2|Ornithe Fabric':data.picks['1.12.2|Legacy Fabric']}};
assert.deepEqual(route(ambiguous,oldEnv,1762839).files,[]);
const exact={...ambiguous,picks:{...ambiguous.picks,'1.12.2|Fabric':{1762839:{key:'cinder-tyrant',file:123}}}};
assert.deepEqual(route(exact,oldEnv,1762839).files,[123]);
assert.deepEqual(first(check).links[0].files,[9983898,9983805]);
assert.deepEqual(first(test(mod+hud)).links[0].files,[9979632]);
const server=test(mod+hud+'\n at net.fabricmc.loader.impl.launch.knot.KnotServer.main(KnotServer.java:40)');
assert(server.dedicated&&!first(server).links.length);
assert.equal(route(data,server,1823067,'hud'),null);
assert.equal(route(data,check,'__proto__'),null);
assert.equal(route(data,check,1762839,'hud'),null);
assert.equal(route(data,check,1823067,'plugin').files.length,0);
const multi=test(forge+'ERROR: fml.modloadingissue.duplicate_mod [gw_hearthworks; a,b]ERROR: fml.modloadingissue.duplicate_mod [gw_cultivation; a,c]');
assert.equal(multi.issues.length,2);
assert.equal(first(multi).links.length,2);
assert.equal(test(mod+mod+hud).mixed,true);
assert.equal(test(forge+req+'\n'+mod).mixed,true);
assert.equal(first(test(forge+req+'\n'+mod)).links.length,0);
const paper=test('Loading Paper 1.21.8-11 for Minecraft 1.21.8\nError occurred while enabling CinderTyrant v0.0.5');
assert(first(paper).links[0].url.includes('plugins=cinder-tyrant-server-edition'));
assert.deepEqual(test('Caused by: java.io.IOException: No space left on device\n'+req).issues.map(i=>i.kind),['disk','version']);
assert.equal(test('Description: Ticking entity').issues[0].kind,'runtime');
const problem='java.lang.IllegalStateException: Can not retrieve LootModifierManager until resources have loaded once.';
const manual='Description: Ticking entity\n'+problem+'\nMinecraft Version: 1.21\nForge: net.minecraftforge:51.0.33';
const banner='Forge mod loading, version 51.0.33, for MC 1.21 with MCP 20240613.102039';
const auto='ModLauncher running: args [--launchTarget, forge_client, --quickPlaySingleplayer, WORLD_PRIVATE]\n'+banner+'\nCaused by: '+problem;
const report=test(manual),direct=test(auto);
assert.deepEqual(report.issues,[{kind:'forgeLoot',mod:'',dep:'',line:2,quickSingle:false}]);
assert.match(first(report).body,/If you used Quick Play/);
assert.match(first(direct).body,/This launch used Quick Play/);
assert.equal(direct.issues[0].line,3);
assert(!first(report).links.length&&!first(direct).links.length);
assert(!JSON.stringify([direct,first(direct)]).includes('WORLD_PRIVATE'));
assert.equal(test(banner+'\n'+problem+'\n'+problem).issues.length,1);
assert.deepEqual(test('Caused by: java.io.IOException: No space left on device\n'+manual).issues.map(i=>i.kind),['disk','forgeLoot']);
assert.equal(test(manual.replace('Forge: net.minecraftforge:51.0.33','| Forge | forge | 51.0.33 |')).issues[0].kind,'forgeLoot');
assert.equal(test('ModLauncher running: args [--fml.mcVersion=1.21, --fml.forgeVersion=51.0.33]\n'+problem).issues[0].kind,'forgeLoot');
for(const s of [
  problem,banner,banner+'\n[CHAT] '+problem,manual.replace(problem,problem+'No'),manual.replace('1.21','1.21.1'),
  manual.replace('Forge:', 'NeoForge:'),manual.replace('51.0.33','51.0.330'),manual.replace('51.0.33','51.0.33-beta'),
  manual+'\nForge: 51.0.32',manual+'\nType: Dedicated Server (map_server.txt)',auto.replace('forge_client','forge_server'),
  auto+'\nStarting minecraft server version 1.21',auto+'\n'+auto,manual+'\n'+mod,manual.replace('Forge:','FakeForge:'),
  banner+'\njava.lang.IllegalArgumentException: Can not retrieve LootModifierManager until resources have loaded once.'
])assert(!test(s).issues.some(i=>i.kind==='forgeLoot'),s);
assert.equal(test(manual.replace('51.0.33','51.0.34')).issues[0].kind,'runtime');
assert.equal(test(manual+'\n[CHAT] ModLauncher running: args [--quickPlaySingleplayer, WORLD_PRIVATE]').issues[0].quickSingle,false);
assert.equal(test('java.lang.OutOfMemoryError: Java heap space').issues[0].kind,'heap');
assert.equal(test('Failed to initialize GLFW').issues[0].kind,'display');
assert.equal(test('Attempted to load class net/minecraft/client/Minecraft for invalid dist DEDICATED_SERVER').issues[0].kind,'side');
const java=test('java.lang.UnsupportedClassVersionError: Example (class file version 65.0), Java only recognizes class file versions up to 61.0').issues[0];
assert(java.target===21&&java.runtime===17);
for(const line of ['[CHAT] ','[Not Secure] <Alice> ','[Server thread/INFO]: <Alice> ','Player issued server command: ']){
  const r=test(line+req);
  assert(!r.issues.length&&!r.traces.length);
}
for(const line of ['- cindertyrant 1.2.1','at com.moreoresx.No.main','unknown things and ideas','Mod file /game is missing mods.toml file','Caused by: java.net.ConnectException: Connection refused']){
  const r=test(line);
  assert(!r.issues.length&&!r.traces.length);
}
for(const [pkg,pid] of Object.entries(keys.packages)){
  const r=test('at '+pkg+'.Example.init(Example.java:10)');
  assert.deepEqual(r.traces,[pkg.endsWith('.hud')?'hud':pid]);
  assert(!r.issues.length);
}
const secret='PRIVATE_TEXT_NOT_FOR_RESULTS';
const junk='https://invalid.example/'+secret+' <img src=x> ';
for(const name of [...new Set([...Object.keys(keys.ids),...Object.keys(keys.bundled)])]){
  const a=test(forge+req.replace('gw_cultivation',name)+'\n'+junk+secret);
  assert.equal(a.issues[0].mod,name);
  assert(!JSON.stringify([a,first(a)]).includes(secret));
  const b=test("Mod ID: '"+name+"' from mod files: "+secret);
  assert.equal(b.issues[0].kind,'duplicate');
  assert(!JSON.stringify(b).includes(secret));
}
assert.deepEqual(test('a\0b'),{error:'format'});
assert.deepEqual(test('x'.repeat(8388609)),{error:'large'});
assert.equal(test('x'.repeat(9000)+'\n'+req).issues[0].line,2);
assert.equal(test('x\n'.repeat(150001)).error,'lines');
console.log(JSON.stringify({projects:Object.keys(data.projects).length, packages:Object.keys(keys.packages).length,
  modPairs:Object.keys(data.picks).length, pluginPairs:Object.keys(data.plugins).length, hudPairs:Object.keys(data.hud).length}));
