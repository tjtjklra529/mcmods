/* Resolve only catalog decisions. A log never supplies a URL or rendered label. */
'use strict';
const launchAdvice=(()=>{
  const home='https://mcmods.esmp.app';
  const workshop=1700306;
  const labels={minecraft:'Minecraft',java:'Java',forge:'Forge',neoforge:'NeoForge',fabric:'Fabric API',
    'fabric-api':'Fabric API','legacy-fabric-api':'Legacy Fabric API',fabricloader:'Fabric Loader',quilt_loader:'Quilt Loader',
    quilted_fabric_api:'Quilted Fabric API',quilt_base:'Quilt Base',grandworkshop:'Grand Workshop Core'};
  function project(data,name) {return data.keys.ids[name]||data.keys.bundled[name];}
  function label(data,id) {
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
    const name=label(data,mod), need=label(data,dep);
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
  return {route,explain};
})();
if(typeof module!=='undefined')module.exports=launchAdvice;
