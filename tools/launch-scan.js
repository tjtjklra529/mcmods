/* No raw text, paths, filenames, account strings or unknown identifiers may cross out of this worker. */
'use strict';
function inspectLog(text, data) {
  if (!text || !text.trim() || text.includes('\0')) return {error:'format'};
  if (text.length > 8388608) return {error:'large'};
  const ids = data.ids, plugins = data.plugins;
  const has = (table,key) => Object.prototype.hasOwnProperty.call(table,key);
  const known = id => id && (has(ids,id) || has(data.bundled,id));
  const library = new Set(['minecraft','fabric','fabric-api','fabricloader','quilt_loader','quilted_fabric_api','forge','neoforge','java','grandworkshop']);
  const prefixes = Object.keys(data.packages).sort((a,b)=>b.length-a.length);
  const games = new Set(), loaders = new Set(), reports = new Map(), traces = new Set();
  const forgeBuilds = new Set();
  let quickSingle=false, lootLine=0;
  library.add('quilt_base');
  library.add('mo_glass');
  library.add('legacy-fabric-api');
  let total=0, long=0, dedicated=false, started=false, pending=null, args=null, omitted=false, boots=0;
  function environment(game,loader) {
    if (game) {
      const match = game.toLowerCase()
        .replace(/^26\.([34])-alpha\.(10|[1-9])$/, '26.$1 snapshot $2')
        .replace(/^26\.3-pre[.-]([1-3])$/, '26.3 pre-release $1')
        .replace(/^26\.3-rc[.-]([1-3])$/, '26.3 release candidate $1')
        .replace(/-snapshot-/g,' snapshot ');
      // The launcher and the published file can use different names for these two releases.
      const alias=match==='1.0.0'?'1.0':match==='1.5'?'1.5.0':'';
      games.add(data.games.find(g=>g.toLowerCase()===match) || (alias && data.games.includes(alias) ? alias : 'unlisted'));
    }
    if (loader) {
      const match=data.loaders.find(x=>x.toLowerCase()===loader.toLowerCase());
      if (match) loaders.add(match);
    }
  }
  function report(kind,mod='',dep='',line=total,details={}) {
    const key=[kind,mod,dep].join('/');
    if (reports.has(key)) return;
    if (reports.size>=24) {omitted=true;return;}
    reports.set(key,{kind,mod,dep,line,...details});
  }
  function dependency(mod,dep,missing,at,expected='',found='') {
    if (!known(mod) && !known(dep)) return;
    const versions={};
    if (dep==='grandworkshop') {
      const exact=expected.match(/^(?:\[(0\.0\.[12]),\1\]|(0\.0\.[12]))$/);
      if(exact) versions.needs=exact[1]||exact[2];
      if(/^0\.0\.[12]$/.test(found)) versions.found=found;
    }
    report(missing?'missing':'version',known(mod)?mod:'',library.has(dep)||known(dep)?dep:'',at,versions);
  }
  function duplicate(id) {if(known(id)) report('duplicate',id);}
  function trace(s) {
    const clean = s.replaceAll('/','.');
    for (const prefix of prefixes) {
      const i=clean.indexOf(prefix+'.');
      if (i<0 || (i>0 && /[\w$]/.test(clean[i-1]))) continue;
      const p=data.packages[prefix];
      if (p===1823067 && prefix.includes('.hud')) traces.add('hud');
      else traces.add(p);
      break;
    }
  }
  for(const entry of text.matchAll(/[^\n\r]*(?:\r\n|\n|\r|$)/g)) {
    if (!entry[0]) break;
    if (++total>150000) return {error:'lines'};
    if (entry[0].length>8192) {long++;continue;}
    const s=entry[0].replace(/\x1b\[[\d;]*m|§[0-9a-fklmnor]/gi,'').trim();
    if (!s || /\[(?:CHAT|Server)\]|\[Not Secure\]|(?:^|\s|:)<[\w.]{1,32}>\s|\bissued server command:|\bPlayer Chat\b/i.test(s)) continue;
    if (/^at net\.fabricmc\.loader\.impl\.launch\.(?:knot\.KnotServer|server\.FabricServerLauncher)\.main\(/.test(s)) dedicated=true;
    if (/\bSpongePowered MIXIN Subsystem\b.*\bService=Knot\/Fabric Env=SERVER\b/.test(s)) dedicated=true;
    let m;
    if (/\bLoading Minecraft [\w.-]+(?: (?:Snapshot|Pre-Release|Release Candidate) \d+)? with (Fabric|Quilt) Loader\b|ModLauncher running: args|\[bootstrap\] Loading (?:Paper|Spigot)\b/i.test(s)) boots++;
    if ((m=s.match(/\b(Forge|NeoForge) mod loading, version ([\w.+-]+), for MC ([\w.-]+(?: (?:Snapshot|Pre-Release|Release Candidate) \d+)?)/i))) {
      environment(m[3],m[1]);
      if(/^Forge$/i.test(m[1])) forgeBuilds.add(m[2]);
    }
    if ((m=s.match(/\|\s*(Forge|NeoForge)\s*\|\s*\1\s*\|\s*(\d[^\s|]*)/i))) {
      environment(null,m[1]);
      if(/^Forge$/i.test(m[1])) forgeBuilds.add(m[2]);
    }
    if (/^fabricloader:\s*Fabric Loader \d/i.test(s)) environment(null,'Fabric');
    if (/^Quilt Loader Version: \d/i.test(s)) environment(null,'Quilt');
    if (/Failed to initialize GLFW|GLFW error during init:/i.test(s)) report('display');
    if (/^Description: Ticking (?:entity|block entity|world|player|server)\b/i.test(s)) report('runtime');
    if (!lootLine && /^(?:Caused by: )?java\.lang\.IllegalStateException: Can not retrieve LootModifierManager until resources have loaded once\.$/.test(s)) lootLine=total;
    if (/^Type:\s*Dedicated Server\b/i.test(s)) dedicated=true;
    if ((m=s.match(/\bLoading Minecraft ([a-z0-9._-]+(?: (?:Snapshot|Pre-Release|Release Candidate) \d+)?) with (Fabric|Quilt) Loader\b/i))) environment(m[1],m[2]);
    if ((m=s.match(/^(?:Minecraft Version(?: ID)?|Game Version):\s*([\w.-]+(?: (?:Snapshot|Pre-Release|Release Candidate) \d+)?)$/i))) environment(m[1]);
    if (/ModLauncher running: args/i.test(s)) {
      const game=s.match(/--fml\.mcVersion(?:,\s*|=)([\w.-]+)/i);
      const platform=/--fml\.neoForgeVersion\b/i.test(s)?'NeoForge':/--fml\.forgeVersion\b/i.test(s)?'Forge':'';
      environment(game?.[1],platform);
      if(/--launchTarget(?:,\s*|=)(?:neo)?forge_?server\b/i.test(s)) dedicated=true;
      const build=s.match(/--fml\.forgeVersion(?:,\s*|=)([\w.+-]+)/i);
      if(build)forgeBuilds.add(build[1]);
      if(/(?:^|[\s,\[])--quickPlaySingleplayer(?:,\s*|=)\S/.test(s))quickSingle=true;
    }
    if ((m=s.match(/^((?:Neo)?Forge)(?: version)?:\s*(?:net\.(?:minecraftforge|neoforged):(?:(?:forge|neoforge):)?)?(\d\S*)/i))) {
      environment(null,m[1]);
      if(/^Forge$/i.test(m[1]))forgeBuilds.add(m[2]);
    }
    if ((m=s.match(/(?:^|:\s+)(?:This server is running |Loading )(Paper|Spigot|CraftBukkit)\b.{0,220}?\((?:MC:\s*|for Minecraft )([\w.-]+(?: (?:Snapshot|Pre-Release|Release Candidate) \d+)?)\)/i))) {
      const impl=/CraftBukkit version \S*-Spigot-/i.test(s)?'Spigot':m[1];
      environment(m[2],impl);dedicated=true;
    } else if((m=s.match(/\bThis server is running Paper version (\d+\.\d+(?:\.\d+)?)-\d+-/i))) {
      environment(m[1],'Paper');dedicated=true;
    }
    if ((m=s.match(/\bLoading (Paper|Spigot) [\w.+-]+.{0,120} for Minecraft ([\w.-]+(?: (?:Snapshot|Pre-Release|Release Candidate) \d+)?)/i))) {environment(m[2],m[1]);dedicated=true;}
    if ((m=s.match(/\bStarting minecraft server version ([\w.-]+(?: (?:Snapshot|Pre-Release|Release Candidate) \d+)?)/i))) {environment(m[1]);dedicated=true;}
    if (/\bDone \([\d.,]+s\)! For help/i.test(s)) started=true;
    if (/(?:IOException|FileSystemException|Exception|Error|failed|\bERROR\b).{0,800}(?:No space left on device|not enough space on the disk|disk is full)/i.test(s)
         || /^(?:Caused by: )?(?:No space left on device|There is not enough space on the disk)/i.test(s)) report('disk');
    if (/java\.lang\.OutOfMemoryError: (?:Java heap space|GC overhead limit exceeded)/.test(s)) report('heap');
    if (/java\.lang\.UnsupportedClassVersionError:/.test(s)) {
      const versions=s.match(/class file version (\d{2})\.0\).{0,200}?up to (\d{2})\.0/i);
      const detail={};
      if (versions && +versions[1]>+versions[2] && +versions[1]<=69 && +versions[2]>=52) {
        detail.target=+versions[1]-44; detail.runtime=+versions[2]-44;
      }
      report('java','','',total,detail);
    }
    if (/Attempted to load class .{1,310} for invalid dist DEDICATED_SERVER|Cannot load class .{1,310} in environment type SERVER/i.test(s)) {dedicated=true;report('side');}
    if (/^(?:at |Caused by: |java\.|net\.|org\.)|(?:Exception|Error):/.test(s)) trace(s);
    if ((m=s.match(/(?:Error occurred while (?:enabling|loading)|Could not (?:load|enable) plugin|Error enabling)\s+['"]?([a-z0-9_-]+)\b/i))) {
      const plugin=m[1].toLowerCase();
      if(has(plugins,plugin)) report('plugin',plugin);
    }
    if ((m=s.match(/Mod ID:\s*'([\w.-]+)',\s*Requested by:\s*'([\w.-]+)',\s*Expected range:\s*'([^']{1,140})',\s*Actual version:\s*'([^']{1,140})'/i))) {
      dependency(m[2],m[1],/^\[MISSING\]$/i.test(m[4]),total,m[3],m[4]);
    }
    if ((m=s.match(/(?:Failure message:|ModLoadingException:)\s*Mod\s+([\w.-]+)\s+requires\s+([\w.-]+)\s*(.*)$/i))) {
      pending={line:total,mod:m[1],dep:m[2],expected:m[3]};
    } else if (pending && total-pending.line<=3 && (m=s.match(/^Currently,\s*([\w.-]+) is (.+)$/i)) && pending.dep===m[1]) {
      dependency(pending.mod,pending.dep,/not installed/i.test(m[2]),pending.line,pending.expected,m[2]); pending=null;
    }
    if (/Failure message:\s*fml\.modloadingissue\.missingdependency/i.test(s)) args={line:total};
    else if (args && total-args.line<=6 && (m=s.match(/^Failure message arg ([1-4]):\s*(.{1,190})$/i))) {
      args[m[1]]=m[2];
      if(m[1]==='4' && args[1] && args[2]){
        dependency(args[2],args[1],/^(?:null|\[MISSING\])$/i.test(m[2]),args.line,args[3],m[2]); args=null;
      }
    }
    if ((m=s.match(/Mod ID:\s*'([\w.-]+)'\s+from mod files:/i))) duplicate(m[1]);
    for (const dupe of s.matchAll(/fml\.modloadingissue\.duplicate_mod\s*\[([\w.-]+);/gi)) duplicate(dupe[1]);
    if ((m=s.match(/\bDuplicate mods? (?:found|present)[!: ]+['"]?([\w.-]+)/i))) duplicate(m[1]);
    // Fabric Loader prints just the ID when no candidate exists. Installed mods
    // get a name and ID, while built-ins like Minecraft omit the "mod" prefix.
    if ((m=s.match(/\bMod\s+'[^']{1,160}'\s*\(([\w.-]+)\)\s+\S{1,180}\s+requires\s+(.+)$/i))) {
      const named=m[2].match(/^.{0,220}?\b(?:mod|library|of)\s+'[^']{1,130}'\s*\(([\w.-]+)\)(.*)$/i);
      const bare=!named && m[2].match(/^.{1,220}?\bof\s+(?:(?:mod|library)\s+)?['"]?([\w.-]+)['"]?,(.*)$/i);
      const dep=named||bare;
      if(dep) {
        const id=dep[1].toLowerCase();
        const missing=/^,?\s*(?:which\s+)?(?:is\s+)?(?:missing|not installed|not present)\b/i.test(dep[2]);
        const wrong=/^,?\s*(?:but\s+)?(?:only .{1,80}present|.{0,50}?\b(?:wrong|incompatible) versions?)\b/i.test(dep[2]);
        if((named||library.has(id)||known(id)) && (missing||wrong)) dependency(m[1],id,missing,total);
      }
    }
    if ((m=s.match(/(?:^|[-:]\s+)(More Ores,? More Fun|Cinder Tyrant|Grand Workshop|Heedless Horticulture|Carry (?:&|and) Quarry|Praseodymium) requires (?:(?:any version|version .{1,160}?) of )?([\w.-]+), which is missing!/i))) {
      const id=m[1].replace(/&/g,'and').replace(/[^a-z]/gi,'').toLowerCase().replace('moreoresmorefun','moreores');
      dependency(id,m[2],true,total);
    }
  }
  const mixed=boots>1||games.size>1||loaders.size>1||forgeBuilds.size>1;
  const first=(set)=>set.size===1?[...set][0]:'';
  // Crash reports can put the game and loader AFTER the stack trace.
  if(lootLine && !dedicated && !mixed && first(games)==='1.21' &&
      first(loaders)==='Forge' && first(forgeBuilds)==='51.0.33') {
    reports.delete('runtime//');
    report('forgeLoot','','',lootLine,{quickSingle});
  }
  return {game:first(games),loader:first(loaders),mixed,dedicated,started,total,long,omitted,
          issues:[...reports.values()].sort((a,b)=>Number(b.kind==='disk')-Number(a.kind==='disk')||a.line-b.line),
          traces:[...traces]};
}
if(typeof module!=='undefined') module.exports=inspectLog;
else self.onmessage=async({data:{input,keys}})=>{
  try {
    let source=input;
    if (typeof input!=='string') {
      if(input.size>8388608) return self.postMessage({error:'large'});
      source=await input.text();
    }
    self.postMessage(inspectLog(source,keys));
  } catch {self.postMessage({error:'read'});}
};
