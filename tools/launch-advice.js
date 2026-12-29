/* Resolve only catalog decisions. A log never supplies a URL or rendered label. */
'use strict';
const launchAdvice=(()=>{
  const home='https://mcmods.esmp.app';
  const workshop=1700306;
  const labels={mo_glass:'Mo Glass',minecraft:'Minecraft',java:'Java',forge:'Forge',neoforge:'NeoForge',fabric:'Fabric API',
    'fabric-api':'Fabric API','legacy-fabric-api':'Legacy Fabric API',fabricloader:'Fabric Loader',quilt_loader:'Quilt Loader',
    quilted_fabric_api:'Quilted Fabric API',quilt_base:'Quilt Base',grandworkshop:'Grand Workshop Core'};
  function project(data,name) {return data.keys.ids[name]||data.keys.bundled[name];}
  function label(data,id) {
    if(id==='grandworkshop')return 'Grand Workshop';
    if(id==='cindertyrant_server_hud')return 'Cinder Heart HUD';
    return labels[id]||data.projects[project(data,id)]?.name||'Another mod';
  }
  function route(data,env,id,mode='mod') {
    const {game,loader,dedicated,mixed}=env;
    const pair=game+'|'+loader;
    const p=data.projects[id];
    if(!p||mixed||!Object.hasOwn(data.projects,id)||!['mod','core','complete','plugin','hud'].includes(mode))return null;
    id=Number(id);
    if((mode==='hud' && (id!==1823067||dedicated))||(id===1702292&&dedicated))return null;
    if((mode==='core'||mode==='complete')&&id!==workshop)return null;
    if(mode==='plugin'&&!Object.values(data.keys.plugins).includes(id))return null;
    const path='/projects/'+p.slug+'/';
    const fallback={label:'Browse '+p.name,url:home+path+'#files',files:[]};
    const params=new URLSearchParams({game,loader});
    if (mode==='plugin') {
      const file=data.plugins[pair]?.[id];
      if (!file) return fallback;
      params.set('plugins',p.slug);
      params.set('hud','choose');
      return {label:'Check plugin setup',url:home+'/server-plugins/?'+params+'#setup',files:[file]};
    }
    if (mode==='hud') {
      const file=data.hud[pair];
      return {label:file?'Check this HUD file':'Browse client HUD files',
        url:home+path+(file?'?q='+file+'#file-'+file:'?q=hud#files'),files:file?[file]:[]};
    }
    const key=id===workshop?id+'-'+mode:id;
    let row=data.picks[pair]?.[key];
    // Both old Cinder ports say "Fabric Loader" at startup. Choose only a unique
    // published build. Never infer that the running instance has those mappings.
    let edition='';
    if(!row && mode==='mod' && id===1762839 && loader==='Fabric'){
      const candidates=['Legacy Fabric','Ornithe Fabric'].filter(name=>data.picks[game+'|'+name]?.[key]);
      if(candidates.length===1){
        edition=candidates[0];
        row=data.picks[game+'|'+edition][key];
        params.set('loader',edition);
      }
    }
    if(dedicated&&row?.client)return null;
    if(!row)return fallback;
    params.set('mods',row.key);
    if(dedicated)params.set('side','server');
    if(edition)return {label:'Check '+edition+' setup',url:home+'/install/?'+params+'#downloads',
      files:[row.file],edition,legacyApi:!!row.legacyApi};
    return {label:mode==='complete'?'See Complete by itself':row.core?'Compare the current pair':'Check install plan',
      url:home+'/install/?'+params+'#downloads',files:[row.core,row.file].filter(Boolean)};
  }
  // Resolve the current published setup, never an arbitrary version from a log.
  // A single card prevents separate errors suggesting two different Fabric APIs.
  function libraryGuide(data,env) {
    const {game,loader,mixed,omitted,dedicated,issues}=env;
    if(mixed||omitted||!game||!loader||!issues?.length)return null;
    const plans=new Map(), required=new Map(), findings=new Map(), sources=new Set();
    let target='',hud=null;
    for(const issue of issues){
      const {kind,mod,dep}=issue;
      if(!['missing','version'].includes(kind))return null;
      const isHud=mod==='cindertyrant_server_hud';
      const id=data.keys.ids[mod];
      if(mod==='moreores_quilt')return null;
      const child=Object.hasOwn(data.keys.bundled,mod)&&!id && mod.startsWith('moreores_');
      if(!id&&!child)return null;
      const modes=isHud?['hud']:id===workshop?['core','complete']:['mod'];
      const options=modes.map(mode=>route(data,env,id||data.keys.bundled[mod],mode))
        .filter(link=>link?.files.length);
      if(!options.length)return null;
      for(const link of options){
        const number=link.files.at(-1), pair=game+'|'+(link.edition||loader);
        if(target&&pair!==target)return null;
        target=pair;
        const deps=data.pins[pair]?.[number];
        // The six nested More Ores modules use the Fabric API provided by QFAPI.
        const pin=child&&number===10003144&&dep==='fabric-api'
          ?deps?.quilted_fabric_api:!child&&deps?.[dep];
        const lib=data.libraries[pin];
        if(!lib)return null;
        const previous=required.get(lib.project);
        if(previous&&previous!==pin){
          const shared=data.shared[pair];
          if(lib.project!==306612||![previous,pin].includes(shared))return null;
          required.set(lib.project,shared);
        }else required.set(lib.project,pin);
        if(isHud)hud=link;
        else {
          const key=new URL(link.url).searchParams.get('mods');
          if(!key)return null;
          plans.set(key,number);
        }
      }
      sources.add(mod);
      const key=kind+'|'+dep;
      if(!findings.has(key))findings.set(key,{
        title:(kind==='missing'?'Missing ':'Version mismatch for ')+label(data,dep), entries:[]
      });
      findings.get(key).entries.push({name:label(data,mod),line:issue.line});
    }
    const links=[];
    const core='grand-workshop-core',complete='grand-workshop-complete';
    const collection=[...plans.keys()].some(k=>k.startsWith('grand-workshop-')&&k!==core&&k!==complete);
    if(collection)plans.delete(complete);
    const alternatives=plans.has(core)&&plans.has(complete);
    const platform=target.split('|')[1];
    if(plans.size){
      for(const edition of alternatives?[core,complete]:[null]){
        const keys=[...plans.keys()].filter(k=>!edition||k===edition||k!==core&&k!==complete);
        const params=new URLSearchParams({game,loader:platform,mods:keys.join(',')});
        if(dedicated)params.set('side','server');
        const api=required.get(306612);
        if(hud&&api&&api===data.shared[target])params.set('api',api);
        const label=edition?'Plan with '+(edition===core?'Core':'Complete'):
          sources.size>1?'Check combined setup':'Check install plan';
        links.push({label,url:home+'/install/?'+params+'#downloads',files:keys.map(k=>plans.get(k))});
      }
    }
    if(hud)links.push(hud);
    const items=[...required.values()].map(n=>({file:n,...data.libraries[n]}));
    let body=items.length>1?'These files match':'This file matches';
    body+=' the current releases for Minecraft '+game+' on '+platform+'. ';
    if(alternatives)body+='Choose Core or Complete. ';
    if(hud)body+='Keep the HUD on the player’s computer. ';
    if(items.some(lib=>lib.project===634179))body+='This Quilt bundle includes Fabric API support and Quilt Standard Libraries. ';
    if(items.some(lib=>lib.project===400281))body+='Confirm that your profile uses Legacy Fabric first. ';
    if(items.length===1&&sources.size>1&&issues.every(i=>i.kind==='missing'))body+='Use one copy for these mods. ';
    if(issues.some(i=>i.kind==='version'))body+='Compare versions before replacing a library. Keep just one copy.';
    else if(items.every(lib=>lib.project===306612)&&sources.size===1)body+='Put the API JAR in the mods folder of that instance.';
    return {title:items.length>1?'Libraries for this setup':'Library for this setup',
      body:body.trim(),items,links,findings:[...findings.values()]};
  }
  const fixes={
    disk:['Check free space first','Minecraft ran out of space while writing files. Check the drive or server quota for this instance. Leave room for extraction and saves, then relaunch before changing mods.'],
    display:['Check the graphics session','GLFW could not start the display. Start the game from a desktop session with working graphics drivers. For a headless server, use the dedicated server launch.'],
    runtime:['This happened during play','The crash report describes a ticking failure. Keep the affected world backed up. Test a new world with the same files, then check whether the error follows a particular area or entity.'],
    heap:['The Java heap filled up','Check the memory limit for this instance and how much memory the machine has available. Try a fresh profile with the required mods before changing the limit.'],
    side:['A server tried to load client code','Check for a client HUD, graphics mod or other client-only file in the server’s mods folder. Test a copy with only the required server files.'],
    java:['Check the Java runtime','The runtime could not read a class in this setup. Compare the instance’s Java setting with the requirements for the game, loader and mods. A compatible build of the mod may be needed.']
  };
  function explain(data,env,issue) {
    const {kind,mod,dep,line}=issue;
    const links=[];
    function suggest(id,mode) {
      const link=route(data,env,id,mode);
      if(link&&!links.some(x=>x.url===link.url)) links.push(link);
    }
    const name=label(data,mod), need=dep==='grandworkshop'?'Grand Workshop Core':label(data,dep);
    let title,body;
    if(kind==='forgeLoot') {
      title='Open the world from Singleplayer';
      body='Forge 51.0.33 on Minecraft 1.21 couldn’t read the loot rules. '+
        (issue.quickSingle?'This launch used Quick Play. ':'If you used Quick Play, try opening the world manually. ')+
        'Quit Minecraft, back up your world and launch the same installation to the title screen. Choose Singleplayer, open a copy of the world and try breaking dirt in Survival. '+
        'We saw this error with Forge alone. If it returns, keep the new log and crash report.';
    } else if(fixes[kind]) {
      [title,body]=fixes[kind];
      if(kind==='java'&&issue.target)
        body='The failing class targets Java '+issue.target+'. This process reads up to Java '+issue.runtime+'. Check the runtime selected for this specific instance and the build you installed.';
    } else if (kind==='plugin') {
      const id=data.keys.plugins[mod];
      title=data.projects[id].name+' failed to start';
      body='Check the first cause in the server log. Verify the server software and Minecraft version, then test one plugin JAR in the plugins folder of a separate server copy.';
      suggest(id,'plugin');
    } else {
      const id=project(data,mod)||project(data,dep);
      const isWorkshop=id===workshop||mod.startsWith('gw_');
      if(env.dedicated && (mod==='cindertyrant_server_hud'||mod==='praseodymium')) {
        title='Check the server’s mods folder';
        body=name+' belongs on the player’s client. Try a server copy without this client mod before installing any extra libraries.';
        return {title,body,line,links};
      }
      // Core lacks the collections required by Complete. A separate collection
      // is an option only if its exact game and loader have a published Core pair.
      const nested = mod === 'grandworkshop' && data.keys.bundled[dep] === workshop;
      const needsCore = dep === 'grandworkshop' && data.keys.bundled[mod] === workshop;
      if ((nested || needsCore) && (kind === 'missing' || kind === 'version')) {
        const standalone = needsCore && id !== workshop && route(data,env,id,'mod');
        if (!standalone?.files?.length) {
          const collection = (nested ? dep : mod).slice(3);
          const title = collection.charAt(0).toUpperCase()+collection.slice(1)+' in Grand Workshop';
          const all = route(data,env,workshop,'complete');
          const body = all?.files?.length
            ? (nested ? 'Complete needs its bundled collection. Core alone cannot supply it. ' :
                'There is no standalone collection and Core pair here for this game and loader. ') +
              'Back up your world. In a copy of the profile use one matching Complete JAR with its required libraries. ' +
              'Remove separate Workshop Core and collection JARs from that copy.'
            : 'Check the Minecraft version and loader before replacing any files. Keep Complete separate from Core and individual collections.';
          return {title,body,line,links:all?.files?.length ? [all] : []};
        }
      }
      if(kind==='duplicate') {
        title='Two copies of '+name;
        body=isWorkshop?'Grand Workshop Complete already includes its collections. In a copy of the profile, keep Complete alone or use Core with separate collections. Check for older copies with different filenames too.':
          'Two files provide the same mod ID. Compare the JARs in a copy of the profile, including any bundled modules. Keep one matching copy and try again.';
      } else if(dep==='grandworkshop' && mod.startsWith('gw_')) {
        title=kind==='missing'?'Core is missing':'Core and collection versions differ';
        body=name+' asks for Grand Workshop Core'+(issue.needs?' '+issue.needs:'')+'. ';
        if(issue.found)body+='The log reports '+issue.found+'. ';
        body+='Match the collection and Core together. If you switch to the current pair, update both files in a copy of the profile. Keep Complete separate.';
      } else {
        title=kind==='missing'?(dep?'Missing '+need:'Missing dependency'):(dep?need+' version mismatch':'Dependency version mismatch');
        body=dep?name+' '+(kind==='missing'?'requires '+need+'. ':'rejected the installed version of '+need+'. '):
             name+' could not load one of its dependencies. ';
        if(dep==='fabricloader')body+='Select the required Fabric Loader version in this instance’s launcher or server configuration.';
        else if(dep==='quilted_fabric_api'||dep==='quilt_base')body+='Check the matching QFAPI and Quilt Standard Libraries release. One combined download can supply both.';
        else if(dep==='mo_glass')body+='Check the full setup. Some IDEAS Workshop releases bundle Mo Glass.';
        else if(dep==='legacy-fabric-api')body+='Legacy Fabric API and Fabric API are separate downloads.';
        else if(dep==='fabric-api'||dep==='fabric')body+='Check the API JAR for this game and loader in the mods folder. Fabric Loader and Fabric API have separate versions.';
        else if(dep==='minecraft')body+='Use a mod build for the Minecraft version you launched. Back up your world before changing game versions.';
        else if(dep==='java')body+='Check which Java installation this profile or server actually uses.';
        else body+='Check the requirement on the indicated line, then compare the files for this game and loader.';
      }
      if(env.dedicated && !mod && (dep==='praseodymium'||dep==='cindertyrant_server_hud')) {
        body='The requester needs a player-side component. Check whether the requesting mod belongs on this dedicated server.';
        return {title,body,line,links};
      }
      if(id===workshop) {
        if(mod==='grandworkshop' || !mod) suggest(id,'core');
        suggest(id,'complete');
      } else {
        suggest(id,mod==='cindertyrant_server_hud'||(!mod&&dep==='cindertyrant_server_hud')?'hud':'mod');
        if(isWorkshop&&kind==='duplicate')suggest(workshop,'complete');
      }
    }
    const port=links.find(link=>link.edition);
    if(port){
      body+=' The download for Minecraft '+env.game+' uses '+port.edition+'. Both Legacy Fabric and Ornithe report Fabric Loader, so check which one your profile uses.';
      if(port.legacyApi)body+=' The checklist includes Legacy Fabric API 1.13.5.';
      else if(dep==='legacy-fabric-api')body+=' This file does not require Legacy Fabric API. Check which JAR is installed first.';
    }
    return {title,body,line,links};
  }
  return {route,explain,libraryGuide};
})();
if(typeof module!=='undefined')module.exports=launchAdvice;
