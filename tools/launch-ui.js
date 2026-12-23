(()=>{
  'use strict';
  const $=n=>document.getElementById('lg-'+n);
  const el=(parent,tag,text='',cls='')=>{
    const child=document.createElement(tag);
    if(cls)child.className=cls;
    child.textContent=text;
    parent.append(child);
    return child;
  };
  const catalog=JSON.parse(document.getElementById('example-data').textContent);
  const sample={
    api:"Loading Minecraft 1.21.1 with Fabric Loader 0.19.5\n- Mod 'Carry & Quarry' (carryandquarry) 0.3.63-port.1.21.1 requires version 0.116.17+1.21.1 or later of fabric-api, which is missing!",
    legacy:"Loading Minecraft 1.12.2 with Fabric Loader 0.16.14\n- Mod 'Cinder Tyrant' (cindertyrant) 1.1.0 requires any version of mod 'Legacy Fabric API' (legacy-fabric-api), which is missing!",
    loot:"Description: Ticking entity\njava.lang.IllegalStateException: Can not retrieve LootModifierManager until resources have loaded once.\nMinecraft Version: 1.21\nForge: 51.0.33",
    core:"Minecraft Version: 1.20.1\nForge: 47.4.28\nMod ID: 'grandworkshop', Requested by: 'gw_hearthworks', Expected range: '[0.0.1,0.0.2]', Actual version: '[MISSING]'",
    duplicate:"Minecraft Version: 1.21\nNeoForge: 21.0.167\nERROR: fml.modloadingissue.duplicate_mod [gw_companions; a.jar, b.jar]ERROR: fml.modloadingissue.duplicate_mod [gw_signalworks; a.jar, c.jar]",
    java:"java.lang.UnsupportedClassVersionError: Example has been compiled by a more recent version of the Java Runtime (class file version 65.0), this version of the Java Runtime only recognizes class file versions up to 61.0"
  };
  const errors={
    format:'Choose a single text log or crash report. Extract zipped logs first.',
    read:'Couldn’t read this file. Try pasting the error and the first few lines of the launch.',
    lines:'This log has more than 150,000 lines. Paste the start and the error from a single launch.',
    large:'This log exceeds 8 MiB. Paste a smaller section with the game, loader and error.',
    timeout:'The check took too long. Try a short excerpt around the first error.',
    worker:'This browser blocked the local reader. Try opening the page in a current desktop browser.'
  };
  let busy=null,notes='',current=0;
  function reset(){
    current++;
    if(busy){busy.terminate();busy=null;}
    $('status').textContent='';
    $('paste').value='';$('file').value='';$('details').open=false;
    $('results').replaceChildren();$('intro').hidden=false;
    $('tag').textContent='Getting started';
    $('reset').hidden=$('share').hidden=$('notes').hidden=true;
    $('notes').value='';notes='';$('copied').textContent='';
    delete $('drop').dataset.over;
  }
  function finish(r,example){
    if(busy){busy.terminate();busy=null;}
    $('tag').textContent=example?'Example result':'Log check';
    $('status').textContent='';
    const out=$('results');
    const p=t=>el(out,'p',t);
    if(r.error){
      $('status').textContent=errors[r.error]||errors.read;
    }else if(r.mixed){
      $('status').textContent='More than one launch or environment detected';
      p('Choose a single run so the errors and file recommendations match the same Minecraft version and loader.');
    }else{
      const env=[r.game&&r.game!=='unlisted'?'Minecraft '+r.game:'',r.loader,r.dedicated?'Server':''].filter(Boolean);
      $('status').textContent=(env.length?env.join(' · ')+' · ':'')+r.total+(r.total===1?' line':' lines');
      const report=['Pixistone launch check'+(example?' (example)':''),$('status').textContent];
      const say=t=>{report.push(t);p(t);};
      if(r.started)say('The server reached its ready message. Check the time of any later problem before changing the setup.');
      if(r.long)say('Skipped '+r.long+' unusually long lines. A shorter excerpt may help.');
      if(r.omitted)say('Showing the first 24 distinct findings.');
      if(!r.issues.length){
        say(r.started?'No recognized failure in this excerpt.':'No specific match. Check the first error and the lines beginning with “Caused by”. Try the crash report if you have one.');
        el(out,'a','Check the JARs instead','lg-alt').href='https://mcmods.esmp.app/install/#check';
      }
      const guide=launchAdvice.libraryGuide(catalog,r);
      function addLinks(box,links){
        const row=el(box,'div','','lg-links');
        for(const link of links){
          const a=el(row,'a',link.label);
          a.href=link.url;
          report.push(link.label+' — '+link.url);
        }
      }
      if(!guide)for(const issue of r.issues){
        const {title,body,line,links}=launchAdvice.explain(catalog,r,issue);
        const box=el(out,'section','','lg-fix');
        el(box,'small','Line '+line);
        el(box,'h2',title);el(box,'p',body);
        report.push('Line '+line+' · '+title,body);
        if(links.length){
          addLinks(box,links);
          if(links.every(link=>!link.files.length)) el(box,'p','No specific setup selected. Check the game, loader and edition before downloading.');
        }
      }
      if(guide){
        for(const finding of guide.findings){
          const box=el(out,'section','','lg-fix');
          el(box,'h2',finding.title);
          report.push(finding.title);
          const list=el(box,'ul','','lg-affected');
          for(const {name,line} of finding.entries){
            const row=el(list,'li');
            el(row,'small','Line '+line);
            el(row,'span',name);
            report.push('Line '+line+' · '+name);
          }
        }
        const box=el(out,'section','','lg-fix lg-guide');
        el(box,'h2',guide.title);
        el(box,'p',guide.body);
        report.push(guide.title,guide.body);
        for(const item of guide.items){
          const link=el(box,'a','','lg-library');
          link.href=item.url;
          el(link,'strong',item.name);
          el(link,'span','CurseForge · File #'+item.file+' ↗');
          report.push(item.name+' — '+item.url);
        }
        addLinks(box,guide.links);
      }
      if(r.traces.length) {
        const labels=r.traces.map(n=>n==='hud'?'Cinder Heart HUD':catalog.projects[n]?.name).filter(Boolean);
        if(labels.length)say('Code mentioned in the trace — '+labels.join(', ')+'. A stack frame alone cannot establish the cause.');
      }
      notes=report.join('\n');
      $('share').hidden=false;
    }
    if(window.matchMedia('(max-width: 48rem)').matches)$('tag').scrollIntoView({block:'start'});
  }
  function inspect(input,example=false){
    reset();
    $('intro').hidden=true;$('reset').hidden=false;
    $('tag').textContent='Checking locally';
    $('status').textContent='Reading the launch…';
    if(typeof input!=='string'){
      if(!input||!/\.(log|txt)$/i.test(input.name))return finish({error:'format'});
      if(input.size>8388608)return finish({error:'large'});
    }else if(input.length>8388608 || new Blob([input]).size>8388608)return finish({error:'large'});
    let url;
    try{
      url=URL.createObjectURL(new Blob([document.getElementById('worker').textContent],{type:'text/javascript'}));
      const worker=new Worker(url);
      busy=worker;
      const timer=setTimeout(()=>{if(busy===worker)finish({error:'timeout'});},10000);
      worker.onmessage=e=>{clearTimeout(timer);if(busy===worker)finish(e.data,example);};
      worker.onerror=e=>{e.preventDefault();clearTimeout(timer);if(busy===worker)finish({error:'worker'});};
      worker.postMessage({input,keys:catalog.keys});
    }catch{finish({error:'worker'});}
    finally{if(url)URL.revokeObjectURL(url);}
  }
  $('file').onchange=e=>inspect(e.target.files[0]);
  $('run').onclick=()=>inspect($('paste').value);
  $('reset').onclick=()=>{reset();$('file').focus();};
  for(const button of document.querySelectorAll('[data-demo]'))button.onclick=()=>inspect(sample[button.dataset.demo],true);
  $('copy').onclick=async()=>{
    const old=current;
    try{await navigator.clipboard.writeText(notes);if(old===current)$('copied').textContent='Notes copied. The log stays private.';}
    catch{
      if(old!==current)return;
      $('copied').textContent='Select and copy these notes.';
      $('notes').hidden=false;$('notes').value=notes;$('notes').select();
    }
  };
  const drop=$('drop');
  for(const name of ['dragover','drop'])window.addEventListener(name,e=>{if(e.dataTransfer?.files?.length||e.dataTransfer?.types?.includes('Files'))e.preventDefault();});
  drop.ondragover=e=>{e.preventDefault();drop.dataset.over='yes';};
  drop.ondragleave=()=>{delete drop.dataset.over;};
  drop.ondrop=e=>{e.preventDefault();const files=e.dataTransfer.files;inspect(files.length===1?files[0]:null);};
  window.addEventListener('pagehide',reset);
  reset();$('app').hidden=false;
  if(location.hash==='#forge-loot')inspect(sample.loot,true);
})();
