(() => {
  'use strict';
  const core = window.PixistoneHunt;
  const $ = key => document.getElementById('h-'+key);
  const files = JSON.parse($('files').textContent);
  const ids = Object.keys(files).sort((a,b) => Number(b)-Number(a));
  const fields = Object.keys(core.defaults);
  const materials = {obsidian:'Obsidian',powder:'Blaze powder',diamonds:'Diamonds',gold:'Gold ingots'};
  const labels = {players:'Players',each:'Hearts per player',craft:'Crafts',shards:'Kiln Shards for group',
    spare:'Spare Sigils',hearts:'Loose Hearts',heldShards:'Kiln Shards',sigils:'Cinder Sigils',...materials,rods:'Blaze rods'};
  const edition = id => files[id].rule === 'server' ? 'server' : 'mod';
  const project = id => 'cinder-tyrant'+(edition(id)==='server' ? '-server-edition' : '');
  const display = id => files[id].loaders.join(' / ')+' · v'+files[id].version+' · #'+id;
  const amount = (n,word) => n+' '+word+(n===1?'':'s');
  const input = k => $('qty-'+k);
  const query = new URLSearchParams(location.search);
  const uses = (key,rule) => core.supports(rule,key);
  const known = (obj,key) => Object.hasOwn(obj,key);
  const element = (tag,text) => {const node=document.createElement(tag);node.textContent=text;return node;};
  const decimal = s => /^(0|[1-9]\d{0,2})$/.test(s) ? Number(s) : NaN;
  function setOptions(el,keys,label,value) {
    el.replaceChildren(...keys.map(k=>new Option(label(k),k)));
    el.value=keys.includes(value)?value:keys[0];
  }
  function selectFiles(id) {
    const loader=$('loader').value;
    const valid=ids.filter(k=>edition(k)===$('edition').value && files[k].games.includes($('game').value)
      && (!loader || files[k].loaders.includes(loader)));
    // Keep a compatible installed file. Only All needs the old platform group.
    // With a specific loader the newest compatible file is already first.
    const same=!loader && id && valid.find(k=>files[k].loaders.join('|')===files[id].loaders.join('|'));
    const choosePlatform=id && !loader && !same && valid.length && !valid.includes(id);
    const choice=valid.includes(id)?id:same||valid[0];
    setOptions($('file'),valid,k=>'#'+k+' · v'+files[k].version+(loader?'':' · '+(files[k].loaders.length===1?files[k].loaders[0]:files[k].loaders.length+' platforms')),choice);
    $('file').disabled=!choice;
    if (!choice) $('file').replaceChildren(new Option('No matching file',''));
    else if (choosePlatform) {
      $('file').prepend(new Option('Choose a file',''));
      $('file').value='';
    }
  }
  function selectGames(game,id,loader='') {
    const rows=ids.filter(k=>edition(k)===$('edition').value);
    const list=[...new Set(rows.flatMap(k=>files[k].games))];
    list.sort((a,b)=>b.localeCompare(a,'en',{numeric:true}));
    if (!list.includes(game)) list.unshift(game);
    setOptions($('game'),list,v=>v,game);
    const loaders=[...new Set(rows.flatMap(k=>files[k].loaders))].sort();
    setOptions($('loader'),['',...loaders],k=>k||'All',loader);
    $('loader-label').textContent=$('edition').value==='server'?'Server software':'Mod loader';
    selectFiles(id);
  }
  function launch() {
    const mode=query.get('edition')??'mod';
    const id=query.get('file')??(mode==='server'?'10227676':'10231014');
    if (!known(files,id) || (query.has('edition') && mode!==edition(id))) return false;
    const {games,rule}=files[id];
    const game=query.get('game')??games[games.length-1];
    const loader=query.get('loader');
    if (!games.includes(game) || (loader!==null && (!query.has('file') || !files[id].loaders.includes(loader)))) return false;
    for (const [k,v] of query) {
      if (/^(utm_[a-z_]+|fbclid|gclid)$/.test(k)) continue;
      if (query.getAll(k).length!==1) return false;
      if (['file','edition','game','loader'].includes(k)) continue;
      if (!query.has('file') || !uses(k,rule) || !core.valid(k,decimal(v))) return false;
    }
    $('edition').value=edition(id);
    selectGames(game,id,loader||'');
    for (const k of fields) {
      const row=document.createElement('label');
      const el=document.createElement('input');
      el.id='h-qty-'+k;
      el.type='text';
      el.inputMode='numeric';
      el.autocomplete='off';
      el.setAttribute('aria-describedby','h-error');
      el.value=query.get(k)??core.defaults[k];
      el.addEventListener('input',()=>{ $('notice').textContent=''; update(); });
      row.append(element('span',labels[k]), el);
      const group=fields.indexOf(k)<5?'requests':'owned';
      $(group).append(row);
      if (group==='owned' && Number(el.value)>0) $('stash').open=true;
    }
    return true;
  }
  if (!launch()) { $('bad').hidden=false;return; }
  // Remember file and platform choices for this visit only, even while a filter has no result.
  const selected=new Map();
  const choice=()=>selected.get($('edition').value) || {};
  let previous, active, generation=0;
  // Every entry is one spent Sigil. H and S are victories with a partial pickup.
  // Pass loose Hearts round the party before setting aside recipe ingredients.
  function score(rule,c,plan,log) {
    const shards=core.supports(rule,'shards');
    if (typeof log!=='string' || (shards?/[^BHSNF]/:/[^HNF]/).test(log)) throw new RangeError('Bad fight log');
    let hearts=c.hearts,held=c.heldShards,wins=0;
    for (const result of log) {
      if (result!=='F') wins++;
      if (result==='H'||result==='B') hearts++;
      if (result==='S'||result==='B') held++;
    }
    const personal=c.players*c.each,paid=Math.min(personal,hearts);
    const quotient=Math.floor(paid/c.players),remainder=paid%c.players;
    const portions=[];
    if (remainder) portions.push([1,remainder,quotient+1]);
    portions.push([remainder+1,c.players,quotient]);
    const crafts=Math.min(c.craft,hearts-paid);
    const left=Math.max(0,plan.target-hearts,c.shards-held);
    const after=c.sigils+plan.make-log.length,stock=Math.max(0,after);
    return {shards,hearts,held,wins,portions,crafts,left,stock,
      missing:Math.max(0,left-stock),spentExtra:Math.max(0,-after),
      next:paid<personal?remainder+1:0,extra:Math.max(0,hearts-plan.target)};
  }
  function fightLog() {
    const saved=new Map();
    let state,version=0,confirm=false,storage=true;
    const storageKey='pixistone.hunt.v1:';
    const eventText={B:'Heart and Shard',H:'Heart',S:'Shard',N:'No pickups',F:'No win'};
    const clearCopy=()=>{
      version++;
      $('copied').textContent='';
      $('fallback').hidden=true;
      $('fallback').value='';
      confirm=false;
      $('clear').textContent='Clear fights';
      $('cancel').hidden=true;
    };
    function hide(){
      clearCopy();
      state=null;
      $('loot').removeAttribute('href');
      $('run').hidden=true;
    }
    function load(rule,c,plan,link,header,id,game,loader) {
      hide();
      const key=link.search,shards=core.supports(rule,'shards');
      let log=saved.get(key);
      if (log===undefined && storage) {
        try {log=sessionStorage.getItem(storageKey+key)||'';}
        catch {storage=false;}
      }
      try {score(rule,c,plan,log);}
      catch {log='';}
      state={rule,c,plan,key,log,header,shards};
      const q=new URLSearchParams({reward:id,mc:game});
      if (loader) q.set('platform',loader);
      const loot=new URL($('guide').href);
      loot.search=q;
      loot.hash='your-rewards';
      $('loot').href=loot.href;
      $('won').textContent=shards?'Won · Heart + Shard':'Won · Heart';
      $('heart-only').hidden=$('shard-only').hidden=!shards;
      $('none').textContent=shards?'Neither':'No Heart';
      $('missed').open=false;
      $('run').hidden=false;
      paint();
    }
    function change(log) {
      if (!state) return;
      state.log=log;
      if (log) saved.set(state.key,log); else saved.delete(state.key);
      if (storage) {
        try {
          if (log) sessionStorage.setItem(storageKey+state.key,log);
          else sessionStorage.removeItem(storageKey+state.key);
        } catch { storage=false; }
      }
      paint();
    }
    function paint() {
      clearCopy();
      const {rule,c,log,plan,header}=state;
      const t=score(rule,c,plan,log),lines=[header];
      $('next').textContent=!t.left?'Goals covered':t.next?'Next Heart → Player '+t.next:
        t.crafts<c.craft?'Next Heart → crafting':'Collect the remaining Shards';
      $('left').textContent=amount(t.left,'win')+' left · '+amount(t.wins,'win')+' in '+amount(log.length,'summon');
      lines.push($('next').textContent,$('left').textContent);
      $('lot').replaceChildren();
      function row(name,value){
        const p=element('p','');
        p.append(element('b',name),element('span',value));
        $('lot').append(p);
        lines.push(name+' · '+value);
      }
      row('Hearts',t.hearts+' of '+plan.target+(t.extra?' · '+t.extra+' extra':''));
      if (c.each) for (const [first,last,n] of t.portions) {
        const group=first===last?'Player '+first:'Players '+first+'–'+last;
        row(group,n+' of '+c.each+(first===last?'':' each'));
      }
      if (c.craft) row('For crafting',t.crafts+' of '+c.craft+' Hearts');
      if (t.shards) row('Kiln Shards',t.held+' collected'+(c.shards?' · goal '+c.shards:''));
      const stock=amount(t.stock,'Sigil')+' left from the plan.';
      $('stock').textContent=stock+(t.spentExtra?' You spent '+t.spentExtra+' more than planned.':'');
      $('short').textContent=t.missing?'Bring '+amount(t.missing,'more Sigil')+' for the remaining wins. Craft with '+
        (4*t.missing)+' obsidian, '+(4*t.missing)+' blaze powder and '+amount(t.missing,'diamond')+'.':'';
      lines.push($('stock').textContent);
      if (t.missing) lines.push($('short').textContent);
      $('edit').hidden=!log;
      $('last').textContent=log?'Last summon · '+eventText[log.at(-1)]+'.':'';
      $('save').textContent='Give one loose Heart to each player in turn. '+(c.craft?'Set aside recipe Hearts after everyone has their share. ':'')+
        (storage?'This tab remembers fights for each exact plan.':'This page remembers fights until you reload.')+
        ' Plan links leave out the log.';
      state.report=lines.join('\n');
    }
    for(const [key,code] of [['won','B'],['heart-only','H'],['shard-only','S'],['none','N'],['failed','F']]) {
      $(key).onclick=()=>{
        if (!state || $(key).hidden) return;
        change(state.log+(code==='B'&&!state.shards?'H':code));
      };
    }
    $('undo').onclick=()=>{if(state)change(state.log.slice(0,-1));};
    $('clear').onclick=()=>{
      if (!state || !state.log) return;
      if (confirm) {change('');return;}
      confirm=true;
      $('clear').textContent='Clear all '+state.log.length+(state.log.length===1?' entry':' entries')+'?';
      $('cancel').hidden=false;
    };
    $('cancel').onclick=clearCopy;
    $('report').onclick=async()=>{
      if (!state) return;
      clearCopy();
      const v=version,text=state.report;
      try {
        await navigator.clipboard.writeText(text);
        if(v===version)$('copied').textContent='Progress copied.';
      } catch {
        if(v!==version)return;
        $('fallback').value=text;
        $('fallback').hidden=false;
        $('fallback').focus();
        $('fallback').select();
      }
    };
    return {load,hide};
  }
  const tracker=fightLog();
  function applyFile() {
    tracker.hide();
    const id=$('file').value, game=$('game').value, loader=$('loader').value;
    const canPlan=Boolean(id);
    for (const key of ['body','end','actions']) $(key).hidden=!canPlan;
    $('platforms').textContent='';
    if (!canPlan) {
      active=null;
      generation++;
      for (const key of ['download','details','dodge','guide']) $(key).removeAttribute('href');
      const plugin=$('edition').value==='server';
      $('project').href='/projects/cinder-tyrant'+(plugin?'-server-edition':'')+'/';
      $('project').textContent=plugin?'Cinder Tyrant Server Edition':'Cinder Tyrant';
      const other=ids.some(k=>edition(k)===$('edition').value && files[k].games.includes(game));
      $('notice').textContent=!$('file').disabled?
        'The available platforms changed. Choose your server software or select a file for Minecraft '+game+'.':
        'No '+(loader?loader+' ':plugin?'Server Edition ':'mod ')+'file for Minecraft '+game+
        (other?'. Choose another platform or Minecraft version.':'. Choose a different Minecraft version or go back to the previous edition.');
      history.replaceState(null,'','/hunt/?incomplete=1');
      return;
    }
    selected.set($('edition').value,{id,loader});
    const {rule,download}=files[id];
    const slug=project(id), server=rule==='server', product=core.products[rule];
    const changedEdition=previous && (previous==='server')!==server;
    const cleared=[];
    for (const key of fields) {
      const el=input(key);
      el.parentElement.hidden=!uses(key,rule);
      el.disabled=el.parentElement.hidden;
      if (el.disabled || (changedEdition && ['hearts','heldShards','sigils'].includes(key)) || (key==='craft' && previous && product!==core.products[previous])) {
        if (el.value!=='0') cleared.push(labels[key]);
        el.value='0';
      }
    }
    previous=rule;
    $('notice').textContent=cleared.length ? 'Release changed. Cleared '+cleared.join(' and ')+'.' : '';
    $('project').href='/projects/'+slug+'/';
    $('project').textContent=server?'Cinder Tyrant Server Edition':'Cinder Tyrant';
    const filters=new URLSearchParams({q:id,game});
    if (loader) filters.set('loader',loader);
    $('details').href=$('project').pathname+'?'+filters+'#file-'+id;
    $('download').href=download;
    $('platforms').textContent=files[id].loaders.length>1 ? 'This plugin file lists '+files[id].loaders.join(', ')+'. Check file details for tested builds.' : '';
    const guide=new URLSearchParams({mc:game});
    const platform=loader || (files[id].loaders.length===1 ? files[id].loaders[0] : '');
    if (platform) guide.set('loader',platform);
    guide.set('file',id);
    $('guide').href='https://wiki.mcmods.esmp.app/mods/'+slug+'/?'+guide;
    $('dodge').href='/dodge/?file='+id;
    if (product) input('craft').previousElementSibling.textContent=product+'s for group';
    $('rules').textContent=server ?
      'Each win drops a Heart and a Kiln Shard. You can equip Hearts. The plugin has no Heart crafting recipe.' :
      (rule==='equip' ? 'Each win drops a Heart and a Kiln Shard. You can equip Hearts.' :
      'Each win drops one Heart. This file only lets you craft with Hearts. It has no Kiln Shards.')+
      ' Each '+product+' costs one additional Heart.';
    $('craft').textContent=server ?
      'Hold the Sigil in your main hand with your offhand empty. Tap the top of a solid block once with a clear 3 × 3 × 3 space above it.' :
      'For one '+product+', place one loose Heart and four gold ingots in five separate slots, in any order.';
    update();
  }
  function split(rows,keys) {
    const groups=[];
    rows.forEach((share,i)=>{
      const last=groups[groups.length-1];
      if (last && keys.every(k=>last.share[k]===share[k])) last.end=i+1;
      else groups.push({start:i+1,end:i+1,share});
    });
    const text=[];
    $('shares').replaceChildren();
    for (const {start,end,share} of groups) {
      const who=start===end?'Player '+start:'Players '+start+'–'+end+' each';
      const items=keys.filter(k=>share[k]).map(k=>materials[k]+' × '+share[k]).join(', ') || 'Nothing to gather';
      const row=element('p','');
      row.append(element('b',who),element('span',items));
      $('shares').append(row);
      text.push(who+' — '+items);
    }
    return text;
  }
  function update() {
    tracker.hide();
    $('skip').hidden=true;
    generation++;
    active=null;
    $('text').hidden=true;
    $('text').value='';
    $('message').textContent='';
    const id=$('file').value;
    if (!id) return;
    const rule=files[id].rule, game=$('game').value;
    const params=new URLSearchParams({file:id,game});
    const loader=$('loader').value;
    if (loader) params.set('loader',loader);
    const c={...core.defaults}, errors=[];
    for (const k of fields) {
      const el=input(k);
      const n=decimal(el.value);
      const bad=uses(k,rule) && !core.valid(k,n);
      el.setAttribute('aria-invalid',String(bad));
      if (bad) {
        errors.push(el.previousElementSibling.textContent+' needs a whole number '+(k==='players'?'from 1 to 64.':'from 0 to 999.'));
        if ($('owned').contains(el)) $('stash').open=true;
      } else if (uses(k,rule)) {
        c[k]=n;
        if (c[k]!==core.defaults[k]) params.set(k,n);
      }
    }
    $('error').textContent=errors.join(' ');
    $('result').hidden=errors.length>0;
    $('invalid').hidden=!errors.length;
    if (errors.length) {
      // A manually copied address must never look like the last valid shopping list.
      const bad=new URLSearchParams({file:id,game,incomplete:'1'});
      history.replaceState(null,'','/hunt/?'+bad);
      return;
    }
    const plan=core.calculate(rule,c);
    const {wins,make,need,shares,extraHearts,extraShards,extraSigils}=plan;
    const link=new URL('/hunt/?'+params,location.href);
    if (link.href!==location.href) history.replaceState(null,'',link);
    $('wins').textContent=wins;
    $('wins-label').textContent=wins===1?'win needed':'wins needed';
    $('make').textContent=make;
    $('make-label').textContent=make===1?'Sigil to craft':'Sigils to craft';
    const surplus=[amount(extraHearts,'Heart'),amount(extraSigils,'Sigil')];
    if (uses('shards',rule)) surplus.push(amount(extraShards,'Shard'));
    $('balance').textContent='Surplus after the hunt, including reserves — '+surplus.join(' · ')+'.';
    const keys=Object.keys(need).filter(k=>need[k]);
    const gather=[];
    $('list').replaceChildren();
    for (const k of keys) {
      const row=element('li','');
      row.append(element('span',materials[k]),element('strong',need[k]));
      $('list').append(row);
      gather.push(materials[k]+' × '+need[k]);
    }
    $('ready').hidden=keys.length>0;
    const tips=[];
    if (plan.convert) tips.push('Turn '+amount(plan.convert,'stored blaze rod')+' into '+(2*plan.convert)+' powder.');
    if (need.powder) tips.push('For the missing powder, use '+amount(Math.ceil(need.powder/2),plan.convert?'more blaze rod':'blaze rod')+'.');
    if (plan.sparePowder || need.powder%2) tips.push('Keep one extra powder after conversion.');
    if (tips.length) tips.push('Future drops aren’t counted.');
    $('rods').textContent=tips.join(' ');
    $('split').hidden=!keys.length || c.players===1;
    const assignment=split(shares,keys);
    const goals=[amount(c.players,'player'),amount(c.each,'Heart')+' each'];
    if (c.craft) goals.push(amount(c.craft,core.products[rule])+' for group');
    if (c.shards) goals.push(amount(c.shards,'Kiln Shard')+' for group');
    if (c.spare) goals.push(amount(c.spare,'reserve Sigil'));
    const lines=['Cinder Tyrant'+(rule==='server'?' Server Edition':'')+' · Minecraft '+game+' · '+display(id),
      goals.join(' · '),amount(wins,'win')+' needed · '+amount(make,'Sigil')+' to craft',
      gather.length?'Gather '+gather.join(', '):'All supplies covered.'];
    if (loader) lines.splice(1,0,'Selected platform · '+loader);
    if (tips.length) lines.push($('rods').textContent);
    if (!$('split').hidden) lines.push(...assignment);
    lines.push($('balance').textContent,link.href);
    $('skip').hidden=false;
    tracker.load(rule,c,plan,link,lines.slice(0,loader?2:1).join('\n'),id,game,loader);
    active={link:link.href,copy:lines.join('\n')};
  }
  $('edition').addEventListener('change',()=>{
    const {id,loader}=choice();
    selectGames($('game').value,id,loader);
    applyFile();
  });
  $('game').addEventListener('change',()=>{
    const old=$('file').value || choice().id;
    if (old && !$('loader').value && files[old].loaders.length===1 && !files[old].games.includes($('game').value))
      $('loader').value=files[old].loaders[0];
    selectFiles(old);
    applyFile();
  });
  $('loader').addEventListener('change',()=>{selectFiles($('file').value || choice().id);applyFile();});
  $('file').addEventListener('change',applyFile);
  $('reset').addEventListener('click',()=>{
    for (const k of fields) input(k).value=core.defaults[k];
    $('notice').textContent='Counts reset for this release.';
    update();
  });
  for (const key of ['link','copy']) $(key).addEventListener('click',async()=>{
    if (!active) return;
    const value=active[key], stamp=++generation;
    $('text').hidden=true;
    try {
      await navigator.clipboard.writeText(value);
      if (generation===stamp) $('message').textContent=key==='link'?'Link copied.':'Plan copied with a link.';
    } catch {
      if (generation!==stamp) return;
      $('message').textContent='Select and copy the text below.';
      $('text').hidden=false;
      $('text').value=value;
      $('text').focus();
      $('text').select();
    }
  });
  $('tool').hidden=false;
  applyFile();
})();
