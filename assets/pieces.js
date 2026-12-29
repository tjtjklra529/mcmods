(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {files,pieces} = JSON.parse($('piece-data').textContent);
  const release = $('release'), finish = $('finish'), pick = $('piece');
  const query = new URLSearchParams(location.search);
  const collection=$('collection');
  const byKey=new Map(pieces.map(p=>[p.id,p]));
  const byId = key => byKey.get(key);
  const families=new Map(pieces.map(p=>[p.slug,p.family]));
  const supports=(f,p)=>p.method==='grid'?f.grid:p.method==='hearth'&&f.hearth;
  function blueprint(file,p) {
    if (!file || !p || (p.method !== 'table' && p.method !== 'grid' && p.method !== 'hearth') || supports(file,p)) return null;
    const url = new URL('https://wiki.mcmods.esmp.app/mods/grand-workshop/');
    url.search = new URLSearchParams({mc:file.game,loader:file.loader,edition:'Complete',file:file.id,blueprint:p.id});
    url.hash = 'workshop-blueprints';
    return url.href;
  }
  const title=p=>p.material+' '+p.design;
  // Match by the English item name, even if only one variant is on the list.
  const counts=new Map();
  for (const p of pieces) counts.set(title(p),(counts.get(title(p)) || 0)+1);
  const ambiguous=p=>counts.get(title(p))>1;
  const caption=p=>ambiguous(p)?title(p)+' · '+p.family:title(p);
  const fileLabel = f => f.loader+' '+f.game+' · #'+f.id+(f.channel === 'Release' ? '' : ' · '+f.channel);
  const url = (file,piece) => {
    const link = new URL('/workshop/',location.origin);
    link.searchParams.set('file',file.id);
    link.searchParams.set('piece',piece.id);
    return link;
  };
  const make = (parent,tag,text) => {
    const child = document.createElement(tag);
    if (text) child.textContent = text;
    parent.append(child);
    return child;
  };
  const group = current => {
    const opt = make(release,'optgroup');
    opt.label = current ? 'Current files' : 'Earlier files';
    for (const f of files) if (f.current === current) opt.append(new Option(fileLabel(f),f.id));
  };
  release.add(new Option('Choose a Complete file',''));
  group(true);
  group(false);
  for(const [slug,name] of [...families].sort((a,b)=>a[1].localeCompare(b[1]))) collection.add(new Option(name,slug));
  const options = () => pieces.filter(p => p.slug===collection.value && p.material === finish.value);
  const chooseFinish = keep=>{
    const names=[...new Set(pieces.filter(p=>p.slug===collection.value).map(p=>p.material))];
    finish.replaceChildren(new Option('Choose finish',''));
    for(const name of names)finish.add(new Option(name,name));
    finish.value=names.includes(keep)?keep:names[0]||'';
  };
  function chooseItem(p) {
    collection.value=p?.slug||'cabinetry';
    chooseFinish(p?.material);
    if(!p)finish.value='';
    chooseDesign(p?.design);
  }
  function jump(p) {
    chooseItem(p);
    render(true);
    pick.focus({preventScroll:true});
    $('recipe-app').scrollIntoView?.({block:'start'});
  }
  function chooseDesign(keep) {
    pick.replaceChildren(new Option('Choose piece',''));
    const rows = options();
    for (const p of rows) pick.add(new Option(p.design,p.id));
    pick.value = (rows.find(p => p.design === keep) || rows[0])?.id || '';
    pick.disabled = !rows.length;
  }
  const list = window.installPieceList?.({
    pieces, fileLabel, recipeUrl:url, query, caption, ambiguous,
    choose:jump
  });
  const canvas=$('model'), variant=$('variant');
  let revision=0, angle=30, state='base', design=null, drawing='';
  const jobs=new WeakMap();
  function normalState(p){return p.id.startsWith('gw_signalworks:')?'lit':'base';}
  function artFile(p,f) {
    return p.shape==='gw_climbworks:platform_support' && [10253738,10256652].includes(f.id)?f.id:0;
  }
  async function draw(node,p,large,file){
    const stamp={};
    jobs.set(node,stamp);
    let ok=false;
    const mode=large?state:normalState(p);
    try {ok=await window.drawWorkshopPiece(node,p.id,{file:file.id,yaw:large?angle:30,pitch:21,state:mode});} catch {}
    if(jobs.get(node)!==stamp)return;
    node.hidden=!ok;
    if(large){
      const suffix=p.variant==='open'?(mode==='open'?'Open':'Closed'):p.variant==='lit'?(mode==='lit'?'Lit':'Unlit'):'';
      $('model-note').textContent=ok?['Model preview',suffix].filter(Boolean).join(' · '):'Preview unavailable';
      $('turns').hidden=!ok;
    }
  }
  function preview(p,f){
    if(design!==p){
      design=p;
      state=normalState(p);
      angle=30;
    }
    const key=[p.id,state,angle,artFile(p,f)].join('/');
    if(key===drawing)return;
    drawing=key;
    variant.hidden=!p.variant;
    variant.textContent=p.variant==='open'?(state==='open'?'Close':'Open'):(state==='lit'?'Show unlit':'Show lit');
    draw(canvas,p,true,f);
  }
  for(const [id,by] of [['turn-left',-45],['turn-right',45],['variant',0]]){
    $(id).addEventListener('click',()=>{
      if(!design)return;
      if(by)angle=(angle+by+360)%360;
      else state=state==='base'?design.variant:'base';
      preview(design,files.find(f=>f.id===Number(release.value)));
    });
  }
  function related(p,file) {
    const tray = $('tray');
    const key=[p.slug,p.material,p.slug==='climbworks'&&[10253738,10256652].includes(file.id)?file.id:0].join('/');
    if (tray.dataset.finish !== key) {
      tray.replaceChildren();
      tray.dataset.finish = key;
      for (const option of options()) {
        const button = make(tray,'button');
        button.type = 'button';
        button.value = option.id;
        const canvas = make(button,'canvas');
        canvas.width = canvas.height = 156;
        canvas.setAttribute('aria-hidden','true');
        make(button,'span',option.design);
        if (ambiguous(option)) button.setAttribute('aria-label',caption(option));
        draw(canvas,option,false,file);
        button.addEventListener('click',() => {
          pick.value = button.value;
          render(true);
          if ($('piece-name').getBoundingClientRect().top < 0) $('recipe').scrollIntoView({block:'start'});
        });
      }
    }
    $('other-title').textContent = p.material+' · '+p.family;
    for (const button of tray.children) button.setAttribute('aria-pressed',String(button.value === p.id));
  }
  function diagram(p) {
    const symbols = {M:p.blockLabel,C:'Chest',G:'Glowstone Dust',R:'Redstone Dust',F:'Furnace'};
    const board = $('squares'), legend = $('legend'), description = [];
    board.replaceChildren();
    legend.replaceChildren();
    function symbol(root,letter) {
      const label = make(root,'span',letter === '.' ? '' : letter);
      label.dataset.symbol = letter;
      label.setAttribute('aria-hidden','true');
    }
    for (const [letter,name] of Object.entries(symbols)) if (p.grid.includes(letter)) {
      const li = make(legend,'li');
      symbol(li,letter);
      li.append('1 × '+name);
    }
    for (const [index,letter] of [...p.grid].entries()) {
      symbol(board,letter);
      if (letter !== '.') description.push('Row '+(Math.floor(index/3)+1)+', column '+(index%3+1)+', '+symbols[letter]+'.');
    }
    board.setAttribute('aria-label',description.join(' ')+' Leave other squares empty.');
  }
  function render(change) {
    revision++;
    $('copied').textContent = $('manual-link').value = '';
    $('manual-link').hidden = true;
    const file = files.find(f => String(f.id) === release.value);
    const p = byId(pick.value);
    const valid = file && p && p.material === finish.value && p.slug===collection.value;
    $('bad-choice').hidden = Boolean(valid);
    $('recipe').hidden = !valid;
    $('room-entry').hidden = !valid;
    $('piece-project').href = '/projects/grand-workshop/?edition=Complete'+(valid ? '#file-'+file.id : '');
    $('piece-plan').hidden = !valid || !file.current;
    $('piece-install').removeAttribute('href');
    $('problem').replaceChildren();
    if (!valid) {
      for(const id of ['download','guide','requirements','newer','open-room'])$(id).removeAttribute('href');
      if (list) list(null,null,null,false);
      return;
    }
    const room = new URL('/workshop/room/',location.origin);
    room.searchParams.set('file',file.id);
    room.searchParams.set('piece',p.id);
    $('open-room').href = room;
    if (file.current) {
      const setup = new URLSearchParams({game:file.game,loader:file.loader,mods:'grand-workshop-complete'});
      $('piece-install').href = '/install/?'+setup+'#downloads';
    }
    const name=title(p);
    const material=p.base.endsWith(' Planks')?p.base.slice(0,-1):p.base;
    const extra=p.extras;
    const shaped=supports(file,p), stone=p.method==='stonecutter';
    $('family').textContent=p.family;
    $('piece-name').textContent=name;
    canvas.setAttribute('aria-label',caption(p)+' model');
    const guide=new URL('https://wiki.mcmods.esmp.app/mods/grand-workshop-'+p.slug+'/');
    guide.searchParams.set('wcPiece',p.id);
    guide.searchParams.set('wcFile',file.id);
    guide.hash='complete-bench';
    $('guide').href=guide;
    preview(p,file);
    related(p,file);
    $('exact').hidden=!shaped;
    $('shared').hidden=shaped||stone;
    $('stone').hidden=!stone;
    const directions=$('stone-instructions');
    directions.replaceChildren();
    if (stone) {
      directions.append('Use one '+p.blockLabel+' from Grand Workshop. ');
      if (ambiguous(p)) {
        directions.append('Two results share this name. To find the '+p.family+' design, check the item ID with advanced tooltips on.');
        make(directions,'code',p.id);
      } else {
        directions.append('Choose '+name+' from the results.');
      }
    }
    if(shaped)diagram(p);
    else {
      $('squares').replaceChildren();
      $('legend').replaceChildren();
      $('squares').removeAttribute('aria-label');
    }
    $('station').textContent=p.table;
    const duplicate=pieces.filter(o=>o.material===p.material&&o.method===p.method&&o.extras.join()===extra.join()).length;
    $('problem').textContent=shaped||stone?'':p.method==='table'?'Select this fixture at the worktable. It has no separate crafting or stonecutter recipe.':
      'On this file, '+duplicate+' pieces share the same crafting ingredients. Changing their positions won’t pick the result. Use the worktable to make the '+name+'.';
    const link=blueprint(file,p);
    if (link) {
      $('problem').append(' If your world uses the optional Workshop Blueprints data pack, you can also ');
      const recipe=make($('problem'),'a','craft this piece with a grid');
      recipe.dataset.blueprint=p.id;
      recipe.href=link;
      $('problem').append('.');
    }
    $('how').textContent=shaped||stone?'Or use the '+p.table:'For one '+name;
    $('ingredients').replaceChildren();
    for(const ingredient of [material,...extra])make($('ingredients'),'li','1 × '+ingredient);
    $('shape').textContent=p.design.charAt(0)+p.design.slice(1).toLowerCase()+(ambiguous(p)?' ('+p.family+')':'');
    const supplies=extra.map(item=>item==='Chest'?'a plain chest':'one '+item.toLowerCase()).join(' and ');
    $('craft').textContent=(supplies?'Keep '+supplies+' in your inventory. ':'')+
      'Hold one '+(material==='Bricks'?'block of bricks':material)+' in your main hand and use the worktable while standing. Leave space for the result.';
    $('command').textContent = '/workshop shape '+p.shape;
    $('file-name').textContent = fileLabel(file);
    $('file-detail').textContent = file.name;
    $('requirements').href = '/projects/grand-workshop/?edition=Complete#file-'+file.id;
    $('history').hidden = file.current;
    const newer = files.find(f => f.current && f.loader === file.loader && f.game === file.game);
    $('newer').hidden = !newer || file.current;
    $('newer').removeAttribute('href');
    if (newer && !file.current) $('newer').href = url(newer,p);
    $('download').href = file.download;
    $('download').textContent = file.current ? 'Download Complete' : 'Download earlier file #'+file.id;
    $('announcement').textContent = caption(p)+'. '+fileLabel(file)+'. '+(shaped?'Crafting table or ':stone?'Stonecutter or ':'')+p.table+'.';
    if (list) list(file,p,newer,change);
    else if (change) history.replaceState(null,'',url(file,p));
  }
  const exact = query.getAll('file').length <= 1 && query.getAll('piece').length <= 1;
  release.value = exact ? query.get('file') ?? files.find(f => f.current && f.loader==='Fabric' && f.game==='26.3')?.id ?? '' : '';
  const initial = byId(exact ? query.get('piece') ?? 'gw_storage:walnut_cabinet' : '');
  chooseItem(initial);
  collection.addEventListener('change',()=>{
    const keep=byId(pick.value);
    chooseFinish(keep?.material);
    chooseDesign(keep?.design);
    render(true);
  });
  finish.addEventListener('change',() => { chooseDesign(byId(pick.value)?.design); render(true); });
  pick.addEventListener('change',() => render(true));
  release.addEventListener('change',() => render(true));
  $('copy-recipe').addEventListener('click',async () => {
    const f = files.find(x => x.id === Number(release.value)), item = byId(pick.value);
    if (!f || !item) return;
    const link = url(f,item).href, stamp = revision;
    try {
      await navigator.clipboard.writeText(link);
      if (revision === stamp) $('copied').textContent = 'Recipe link copied.';
    } catch {
      if (revision !== stamp) return;
      $('manual-link').value = link;
      $('manual-link').hidden = false;
      $('manual-link').focus();
      $('manual-link').select();
      $('copied').textContent = 'Copy the selected link.';
    }
  });
  const search=$('design-search'), hits=$('design-results');
  function filter(){
    hits.replaceChildren();
    const words=search.value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    const found=words.length?pieces.filter(p=>{
      const text=(title(p)+' '+p.family+' '+p.id).toLowerCase();
      return words.every(w=>text.includes(w));
    }):[];
    $('design-status').textContent=!words.length?'':found.length===0?'No designs found. Try a material or a shorter name.':
      (found.length>12?'First 12 of '+found.length:found.length===1?'1 match':found.length+' matches');
    for(const p of found.slice(0,12)){
      const btn=make(hits,'button',title(p));
      btn.type='button';
      make(btn,'small',p.family);
      btn.addEventListener('click',()=>{search.value='';filter();jump(p);});
    }
    hits.hidden=!found.length;
  }
  search.addEventListener('input',filter);
  search.addEventListener('keydown',e=>{
    if(e.key==='Escape'){search.value='';filter();}
    if(e.key==='Enter'&&hits.childElementCount===1){e.preventDefault();hits.firstElementChild.click();}
  });
  render(false);
  $('recipe-app').hidden = false;
})();
