// Compare published resources by recipe ID. Source packaging and other matching outputs
// can change without altering a single ingredient.
(() => {
  'use strict';
  const bodies=new WeakMap(), profiles=new WeakMap();
  function signature(row) {
    if (!bodies.has(row)) {
      const {also, optional, ...body}=row[1];
      bodies.set(row,JSON.stringify(body));
    }
    return bodies.get(row);
  }
  function status(a,b) {
    if (!a) return b ? 'right' : 'absent';
    if (!b) return 'left';
    return signature(a)===signature(b) ? 'same' : 'changed';
  }
  function slots(r) {
    if (r.grid) return r.grid.flat().filter(Boolean);
    if (r.ingredients) return r.ingredients;
    if (r.ingredient) return Array(r.inputCount || 1).fill(r.ingredient);
    return [r.input,r.material].filter(Boolean);
  }
  function dynamic(row) {
    return row[0].endsWith('_map_cloning') || row[1].type==='ideas:colored_water'
      || row[1].type==='ideas:carry_quarry_bindle_recoloring';
  }
  function returnsLadder(row) {
    const [key,r]=row;
    return key==='moreladders:waxed_oxidized_copper_ladder' && r.result?.[0]===key &&
      r.result[1]===1 && r.ingredients?.length===2 && r.ingredients.includes(key) &&
      r.ingredients.includes('minecraft:honeycomb');
  }
  function select(book,id) {
    if (!profiles.has(book)) profiles.set(book,new Map());
    const cache=profiles.get(book);
    const key=book.files[id].set;
    if (!cache.has(key)) cache.set(key,new Map(book.sets[key].map(i=>[book.rows[i][0],book.rows[i]])));
    return cache.get(key);
  }
  function compare(book,first,second) {
    return totalsFor(select(book,first),select(book,second));
  }
  function totalsFor(a,b) {
    const totals={left:0,right:0,changed:0,same:0};
    for (const [id,row] of a) totals[status(row,b.get(id))]++;
    totals.right=b.size-totals.same-totals.changed;
    return totals;
  }
  if (typeof module!=='undefined' && module.exports) {
    module.exports={status,slots,dynamic,compare};
    return;
  }
  const get=id=>document.getElementById('i-'+id);
  const info=JSON.parse(get('data').textContent);
  const wiki='https://wiki.mcmods.esmp.app/mods/ideas-workshop/';
  const methods={
    crafting_shaped:'Crafting grid',crafting_shapeless:'Shapeless crafting',woodcutting:'Woodcutter',
    stonecutting:'Stonecutter',smelting:'Furnace',counted_smelting:'Furnace',smoking:'Smoker',
    blasting:'Blast furnace',crafting_transmute:'Crafting transfer',colored_water:'Colored water',
    explorer_map_cloning:'Map copying',recoloring:'Recoloring',carry_quarry_bindle_recoloring:'Bindle recoloring'
  };
  const owners={ideas:'IDEAS',mo_glass:'Mo Glass',moreladders:'More Ladders',moredyes:'More Dyes',
    ideas_glassworks:'Glassworks',ideas_farmhand:'Farmhand',ideas_trailcraft:'Trailcraft'};
  function el(tag,text,cls) {
    const n=document.createElement(tag);
    if (text!==undefined) n.textContent=text;
    if (cls) n.className=cls;
    return n;
  }
  function link(text,href) {
    const a=el('a',text);a.href=href;return a;
  }
  function button(text,click,cls) {
    const b=el('button',text,cls);b.type='button';b.addEventListener('click',click);return b;
  }
  function image(key) {
    const img=el('img');img.alt='';img.src='data:image/png;base64,'+info.icons[key];return img;
  }
  function label(key,file) {
    return key.split('|').map(v=>v.startsWith('#')?v:
      info.overrides[file.id]?.[v] || info.names[v] ||
      v.split(':').pop().replaceAll('_',' ').replace(/\b[a-z]/g,c=>c.toUpperCase())).join(' or ');
  }
  const station=r=>methods[r.type.split(':').pop()];
  const name=(row,file)=>row[1].result ? label(row[1].result[0],file) :
    row[1].color ? label(row[1].color,file)+' Bindle' : 'Colored Water';
  const fold=s=>s.toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const number=n=>n.toLocaleString('en');
  const files=new Map(info.files.map(f=>[String(f.id),f]));
  const first=get('first'),second=get('second'),crafts=get('crafts'),find=get('find');
  const keyOf=f=>f.game+' · #'+f.id;
  const display=f=>keyOf(f)+' · '+f.channel+(f.blocked?' · startup issue':'');
  const cardID=f=>'/projects/ideas-workshop/#file-'+f.id;
  const browse=f=>wiki+'?mc='+encodeURIComponent(f.mc)+'#recipe-finder';
  const share=()=>location.href;
  let catalog,A,B,left,right,list=[],focus='',filter='all',matches=[],limit=45;
  function warn(message) {
    const p=get('error');
    p.hidden=false;
    p.replaceChildren(document.createTextNode(message+' '),link('Start over','/ideas/'));
  }
  const preview=get('distinct'), painted=get('painted');
  const glazing=get('glazing'), glazingIds=Object.keys(info.glazing);
  function glassCut(key) {
    return key.endsWith('_to_horizontal')?'to_horizontal':key.endsWith('_from_horizontal')?'from_horizontal':'column';
  }
  function glassMethod(key) {
    return ({column:'From three blocks',from_horizontal:'Turn upright',to_horizontal:'Lay flat'})[glassCut(key)];
  }
  function glassGuide(f,id) {
    const url=new URL(f.glazingGuide);
    url.searchParams.set('glazingColor',id.split(':')[1].split('_')[0]);
    return url.href;
  }
  const paintedIds=Object.keys(info.painted.recipes);
  function paintedRow(id) {
    return [id,{...info.painted.recipes[id],type:'minecraft:crafting_shaped'},'ideas'];
  }
  function copperGuide(f,id,n) {
    const [color,part]=id.split(':')[1].split('_architectural_');
    const url=new URL(f.paintedGuide);
    url.searchParams.set('color',color);
    url.searchParams.set('paintedPart',part);
    url.searchParams.set('paintedCrafts',n);
    return url.href;
  }
  function activeRows(f) {
    const rows=select(catalog,f.id);
    if (!(preview.checked && f.distinctPack) && !(painted.checked && f.paintedPack) && !(glazing.checked && f.glazingPack)) return rows;
    const updated=new Map(rows);
    if (glazing.checked && f.glazingPack) {
      for (const id of glazingIds) updated.set(id,[id,info.glazing[id],'ideas']);
    }
    if (painted.checked && f.paintedPack) {
      for (const id of paintedIds) updated.set(id,paintedRow(id));
    }
    if (preview.checked && f.distinctPack) for (const id of info.distinct.games[f.game]) {
      const row=rows.get(id);
      updated.set(id,[id,{...info.distinct.recipes[id],type:'minecraft:crafting_shaped'},row[2]]);
    }
    return updated;
  }
  function recipeURL(other,id,fixed) {
    const q=new URLSearchParams({file:A.id});
    if (other) q.set('with',other.id);
    if (id) q.set('recipe',id);
    if (fixed && crafts.valueAsNumber>1 && crafts.validity.valid) q.set('crafts',String(crafts.valueAsNumber));
    if (preview.checked && (A.distinctPack || other?.distinctPack)) q.set('distinct','1');
    if (painted.checked && (A.paintedPack || other?.paintedPack)) q.set('painted','1');
    if (glazing.checked && (A.glazingPack || other?.glazingPack)) q.set('glazing','1');
    return '/ideas/?'+q;
  }
  function writeURL() {
    const url=recipeURL(B,focus,!get('times').hidden);
    if (location.pathname+location.search!==url) history.replaceState(null,'',url);
    get('feedback').textContent='';get('link').hidden=true;
  }
  function fileNotes(f) {
    const box=el('div',undefined,'i-file');
    if (f.blocked) box.append(el('p',f.notes[0],'i-risk'));
    const summary=el('details');
    summary.append(el('summary',(f===A?'A':'B')+' · '+number((f===A?left:right).size)+' recipes · File notes'));
    summary.append(el('code',f.name));
    for (const note of f.notes.slice(f.blocked?1:0)) summary.append(el('p',note));
    if (f.waterPack) summary.append(link('English water labels',wiki+'#colored-water-names'));
    const nav=el('div',undefined,'i-nav');
    nav.append(link('File details',cardID(f)));
    if (!f.blocked) nav.append(link('CurseForge',f.url));
    if (!f.older) nav.append(link('Planner',browse(f)));
    else nav.append(link('See #'+f.latest,cardID(files.get(String(f.latest)))));
    if (f.waterRepair) {
      nav.append(link('Colored Water Repair ZIP',f.waterRepairURL),link('Water fixes for #'+f.id,f.waterRepairGuide));
      summary.append(el('p','Keep your JAR installed. Enable the optional repair ZIP above IDEAS on your client. Disable Colored Water Names.'));
    }
    if (f.distinctGuide) {
      const label=preview.checked?'Distinct Recipes · '+info.distinct.games[f.game].length+' changes':'Distinct Recipes setup';
      nav.append(link(label,f.distinctGuide));
    } else if (preview.checked || painted.checked) box.append(el('p','Original recipes only for this file.','i-risk'));
    if (f.paintedGuide) {
      if (painted.checked && f.paintedIcon) {
        const warning=el('p','This file lacks 16 inventory icons. Recipes and drops are separate. Back up your save before upgrading to ','i-risk');
        warning.append(link('#'+f.latest+' for '+f.game,cardID(files.get(String(f.latest)))),' to restore the icons.');
        warning.append(' Staying on this release? ',link('Use the optional client icon pack',f.paintedIconGuide),'.');
        box.append(warning);
      }
      nav.append(link(painted.checked?'Painted Copper · 16 additions':'Painted Copper setup',f.paintedGuide));
    }
    if (f.glazingGuide) {
      nav.append(link(glazing.checked?'Glass Turning · 24 additions':'Glass Turning setup',f.glazingGuide));
    } else if (glazing.checked) box.append(el('p','Glass Turning is unavailable on Snapshot 6.','i-risk'));
    box.append(summary,nav);
    return box;
  }
  function describe(row,f) {
    const [key,r,owner]=row;
    const items=slots(r);
    const hint=glazingIds.includes(key)?'glass turning vertical horizontal slabs world pack '+glassMethod(key):paintedIds.includes(key)?'painted copper world pack':r.color ? 'dye bindle carry quarry' : r.type==='ideas:colored_water' ?
      'water bucket dye glowstone dust black water' : key.endsWith('_map_cloning')?'blank map copy':'';
    return fold([key,name(row,f),r.result?.[0],owner,owners[owner],station(r),hint,...items,...items.map(s=>label(s,f))].join(' '));
  }
  function rebuild(request) {
    A=files.get(first.value); B=files.get(second.value);
    if (A===B) {second.value='';B=undefined;}
    for (const option of second.options) option.disabled=option.value===first.value;
    get('swap').disabled=!B;
    preview.disabled=!(A.distinctPack || B?.distinctPack);
    if (preview.disabled) preview.checked=false;
    get('mode-note').textContent=preview.disabled?'This pack is unavailable for the selected files.':
      preview.checked?'Showing the optional world pack on compatible files. Turn it off to see the original recipes.':
      'Showing the original files. The optional world pack separates recipes that share a pattern.';
    painted.disabled=!(A.paintedPack || B?.paintedPack);
    if (painted.disabled) painted.checked=false;
    get('painted-note').textContent=painted.disabled?'Painted Copper is unavailable for these files.':
      painted.checked?'Showing 16 added recipes. Use the Painted Copper filter to see only these panels and corners.':
      'Add 16 panel and corner recipes to compatible files. The world host installs this optional pack.';
    if (painted.checked && !preview.checked) get('mode-note').textContent='Turn on Distinct Recipes to preview its bookshelf, barrel and dye changes too.';
    glazing.disabled=!(A.glazingPack || B?.glazingPack);
    if (glazing.disabled) glazing.checked=false;
    get('glazing-note').textContent=glazing.disabled?'Glass Turning is unavailable on Snapshot 6.':
      glazing.checked?'Showing 24 added recipes. Use the Glass Turning filter to compare all eight colors.':
      'Stack three glass blocks for six vertical slabs or turn slabs one for one.';
    left=activeRows(A);right=B?activeRows(B):new Map();
    get('notices').replaceChildren(fileNotes(A));
    if (B) get('notices').append(fileNotes(B));
    const sums=B?totalsFor(left,right):null;
    const ids=new Set([...left.keys(),...right.keys()]);
    list=[];
    for (const id of ids) {
      const a=left.get(id), b=right.get(id), row=a||b;
      const title=name(row,a?A:B);
      const terms=describe(row,a?A:B)+(a && b && (a!==b||A.id===9030711||B.id===9030711)?' '+describe(b,B):'');
      list.push({id,title,terms,s:status(a,b),method:glazingIds.includes(id)?glassMethod(id):station(row[1]),out:row[1].result?.[0]});
    }
    list.sort((a,b)=>a.title.localeCompare(b.title,'en')||a.id.localeCompare(b.id,'en'));
    filter='all';
    const options=[['all','All',ids.size]];
    const overrides=new Set([A,B].filter(f=>f?.distinctPack).flatMap(f=>info.distinct.games[f.game]));
    if (preview.checked) {
      for (const item of list) item.custom=overrides.has(item.id);
      options.push(['distinct','Pack recipes',overrides.size]);
    }
    if (glazing.checked) options.push(['glazing','Glass Turning',glazingIds.length]);
    if (painted.checked) options.push(['painted','Painted Copper',paintedIds.length]);
    if (B) options.push(['left','Only in A',sums.left],['right','Only in B',sums.right],
      ['changed','Changed',sums.changed],['same','Same',sums.same]);
    get('summary').replaceChildren();
    for (const [id,label,count] of options) {
      const b=button(label,()=>{filter=id;find.value='';search();});
      b.dataset.kind=id;b.append(el('span',number(count)));b.disabled=!count;
      get('summary').append(b);
    }
    get('shortcuts').replaceChildren();
    const keys=['ideas:builders_wand','ideas_farmhand:row_planter','ideas:surveyors_tape','ideas:dye_vial'];
    for (const id of keys.filter(k=>ids.has(k)).slice(0,3)) {
      const btn=button(name(left.get(id)||right.get(id),left.has(id)?A:B),()=>{
        find.value='';filter='all';search(id);
      });
      if(info.icons[id]) btn.prepend(image(id));
      get('shortcuts').append(btn);
    }
    if (!ids.has(request) && (paintedIds.includes(request) || glazingIds.includes(request))) {
      request='';
      find.value='';
    }
    if (!ids.has(request) && request) {
      if (!catalog.rows.some(row=>row[0]===request)) {
        warn('That recipe ID is missing from this catalog.');request='';
      } else {
        find.value=request;
      }
    }
    search(request);
  }
  function search(request) {
    const raw=find.value.trim(),term=fold(raw), words=term.split(' ');
    // Keep an exact, known recipe when neither selected file supplies it.
    const absent=request && !left.has(request) && !right.has(request);
    const rows=absent?[]:list.filter(e=>(filter==='all'||e.s===filter||(filter==='distinct'&&e.custom)||(filter==='painted'&&paintedIds.includes(e.id))||(filter==='glazing'&&glazingIds.includes(e.id))) &&
      (raw===e.id||words.every(word=>e.terms.includes(word))));
    if (term) {
      const rank=e=>e.id===raw?0:(fold(e.title)===term?1:(fold(e.title).startsWith(term)?2:3));
      rows.sort((a,b)=>rank(a)-rank(b));
    }
    matches=rows;
    const selected=matches.findIndex(e=>e.id===request);
    focus=absent?request:matches[Math.max(0,selected)]?.id||'';
    limit=Math.max(45,selected+25);
    for(const n of get('summary').children) n.setAttribute('aria-pressed',String(n.dataset.kind===filter));
    get('count').textContent=number(matches.length)+(matches.length===1?' recipe':' recipes');
    const div=get('results');div.replaceChildren();div.scrollTop=0;
    const offset=Math.max(0,selected-20);
    const previous=start=>{
      const go=button('Show earlier recipes',()=>{
        go.remove();
        const keep=Array.from(div.children);
        div.replaceChildren();
        const before=Math.max(0,start-45);
        if(before) previous(before);
        more(before,start);
        div.append(...keep);
        div.children[before?1:0]?.focus();
      },'i-more');
      div.append(go);
    };
    if(offset) previous(offset);
    more(offset);render();
    const opt=div.querySelector('[aria-pressed=true]');
    if (opt && selected>1) div.scrollTop=Math.max(0,opt.offsetTop-div.clientHeight/3);
  }
  function more(offset,end=limit) {
    const div=get('results');
    for (const item of matches.slice(offset,end)) {
      const b=button('',()=>{
        focus=item.id;render();
        if (window.matchMedia?.('(max-width: 760px)').matches) {
          get('title').tabIndex=-1;get('title').focus({preventScroll:true});
          get('detail').scrollIntoView({block:'start'});
        }
      },'i-row');
      b.dataset.id=item.id;b.dataset.kind=item.s;
      const sub=item.method+(B?' · '+({left:'A only',right:'B only',same:'Same',changed:'Changed'})[item.s]:'');
      b.append(el('strong',item.title),el('span',sub),el('code',item.id));
      b.setAttribute('aria-pressed',String(item.id===focus));div.append(b);
    }
    if (end===limit && matches.length>limit) {
      const go=button('Show more',()=>{go.remove();const i=div.childElementCount,n=limit;limit+=45;more(n);div.children[i]?.focus();},'i-more');
      div.append(go);
    }
  }
  function delta(from,to) {
    const diff=new Map();
    for(const id of slots(from[1]))diff.set(id,(diff.get(id)||0)+1);
    for(const id of slots(to[1]))diff.set(id,(diff.get(id)||0)-1);
    return Array.from(diff).filter(([,n])=>n>0);
  }
  function changeText(a,b,n) {
    if(dynamic(a)||dynamic(b))return 'The copying or coloring method changed.';
    const describe=(row,other,f)=>delta(row,other).map(([v,count])=>number(n*count)+' × '+label(v,f)).join(', ');
    const before=describe(a,b,A), after=describe(b,a,B);
    if(before && after) return 'A uses '+before+'. B uses '+after+'.';
    if(before||after) return (before?'A':'B')+' needs an extra '+(before||after)+'.';
    if(a[1].type!==b[1].type && station(a[1])!==station(b[1]))return station(a[1])+' → '+station(b[1])+'.';
    if(a[1].result[1]!==b[1].result[1])return 'Output changed from '+number(n*a[1].result[1])+' to '+number(n*b[1].result[1])+'.';
    if(a[1].type!==b[1].type)return 'Both files use a furnace. Only the recipe type changed.';
    return 'The recipe changed.';
  }
  function recipeDetails(card,row,f,n) {
    const [key,r]=row;
    const changed=preview.checked && f.distinctPack && info.distinct.games[f.game].includes(key);
    const glass=glazing.checked && f.glazingPack && glazingIds.includes(key);
    if (glass) {
      card.append(el('p','Glass Turning · world pack · '+glassMethod(key),'i-special'));
      card.append(el('p','Use the Mo Glass bundled with IDEAS. Mine the eight colors of vertical slabs before removing the world ZIP.','i-risk'));
      if (f.game!=='26.3') card.append(el('p','Horizontal slab drops may vary. Use Silk Touch and test doubles on a copy.','i-risk'));
      if (key.startsWith('ideas:aconite_')) card.append(el('p','Aconite dye is hidden. Bring existing Aconite glass or slabs.','i-risk'));
    }
    const copper=painted.checked && f.paintedPack && paintedIds.includes(key);
    if (copper) {
      card.append(el('p','Painted Copper · world pack','i-special'));
      if (key.startsWith('ideas:aconite_')) card.append(el('p','Aconite dye is hidden. You must already have it to craft this piece.','i-risk'));
      card.append(el('p','Use a pickaxe to recover the matching piece.','i-muted'));
    }
    if (changed) card.append(el('p','Distinct Recipes · world pack','i-special'));
    if (r.requires) card.append(el('p','Requires Carry & Quarry.','i-risk'));
    if (dynamic(row)) {
      const message=r.color ? 'Combine a bindle with '+label(r.color,f).toLowerCase()+' dye.' :
        r.type==='ideas:colored_water' ?
        'Combine a water bucket with loose dye. Add the same dye again to condense it, or add glowstone dust to make it glow.' :
        'Use the original explorer map and empty maps. The number of copies depends on the number of empty maps.';
      card.append(el('p',message,'i-special'));
    } else {
      const items=slots(r), ids=[...new Set(items)];
      const list=el('ul',undefined,'i-list');
      const span=v=>{
        const i=ids.indexOf(v),token=el('span',String(i+1),'i-token');
        token.dataset.index=i;return token;
      };
      if (r.grid) {
        const grid=el('div',undefined,'i-board');
        grid.setAttribute('role','img');
        grid.setAttribute('aria-label','One craft. '+r.grid.map((cells,index)=>
          'Row '+(index+1)+', '+cells.map(v=>v?label(v,f):'empty').join(', ')).join('. '));
        for (let y=0;y<3;y++) for (let x=0;x<3;x++) {
          const ingredient=r.grid[y]?.[x],cell=el('div');
          if (ingredient) {cell.append(span(ingredient));cell.title=label(ingredient,f);}
          grid.append(cell);
        }
        card.append(grid);
        if(n>1) card.append(el('p','Grid for one craft','i-muted'));
      }
      for (const id of ids) {
        const count=returnsLadder(row) && id===key ? 1 : items.filter(v=>v===id).length*n;
        const li=el('li');
        const other=f===A?right.get(key):left.get(key);
        if(other && !dynamic(other) && delta(row,other).some(([v])=>v===id)) li.className='i-difference';
        if (r.grid) li.append(span(id));
        li.append(el('strong',number(count)+' ×'),el('span',label(id,f)));li.title=id;
        list.append(li);
      }
      card.append(list);
      if (r.cookingtime) card.append(el('p',number(r.cookingtime)+' ticks per operation. Fuel is extra.','i-muted'));
      if (items.some(id=>id.includes('#'))) card.append(el('p','Choose a matching item for each # group.','i-muted'));
      if (returnsLadder(row)) {
        card.append(el('p','Each craft uses one honeycomb and returns the same type of ladder you put in. '+
          (n>1?'Reuse one ladder for all '+number(n)+' crafts.':'You need a waxed oxidized copper ladder to start.'),'i-risk'));
      } else if (items.includes(r.result[0])) {
        card.append(el('p','This recipe already uses '+label(r.result[0],f)+'. You need one to start.','i-risk'));
      }
    }
    const ink=['ideas:colored_water','ideas:qol_ink_sac'].includes(key);
    if (ink) card.append(el('p','Black dye and a water bucket also match '+(key==='ideas:colored_water'?'Ink Sac':'Black Water')+'. Check the output first.','i-risk'));
    if (f.dye && (ink||key==='ideas:dye_basin'||key.startsWith('ideas:chromatic_'))) {
      card.append(el('p','Use loose dye. A bundle or harness in an extra IDEAS color can be consumed, including the contents.','i-risk'));
    }
    if (key.includes('shulker_box')) {
      if (f.id===9030711) card.append(el('p','Empty the box first. This recipe loses the contents.','i-risk'));
      if (f.shulker) card.append(el('p','With Carry & Quarry installed, use only vanilla dyes on placed shulker boxes.','i-risk'));
    }
    if (r.also?.length) {
      const overlaps=el('details',undefined,'i-risk');
      overlaps.append(el('summary',r.also.length===1?'Also matches '+label(r.also[0],f):
        'Also matches '+r.also.length+' other outputs'));
      overlaps.append(el('p','Check the output slot before taking anything.'));
      for (const id of r.also) overlaps.append(el('p',label(id,f)+' · '+id));
      card.append(overlaps);
    }
    const foot=el('div',undefined,'i-foot');
    if (r.result) foot.append(el('code',r.result[0]));
    foot.append(el('span',owners[row[2]]));
    if (glass) {
      foot.append(link('Download Glass Turning',f.glazingURL),link('Plan this color',glassGuide(f,key)),
        link('Optional English names · client',f.glazingNamesURL));
    } else if (copper) {
      foot.append(link('Download Painted Copper',f.paintedURL),link('Plan this craft',copperGuide(f,key,n)));
    } else if (changed) foot.append(link('Pack recipes and setup',f.distinctGuide));
    else if (!f.older) {
      const args=new URLSearchParams({mc:f.mc,recipe:key});
      foot.append(link('Wiki recipe',wiki+'?'+args+'#recipe-finder'));
      if(!dynamic(row) && !returnsLadder(row)) {
        const qty=n*r.result[1];
        if (qty<=999) foot.append(link('Plan materials',wiki+'?'+new URLSearchParams({mc:f.mc,make:key+'~'+qty})+'#materials-list'));
      }
    }
    card.append(foot);
  }
  function sheet(f,row,side,n) {
    const card=el('section',undefined,'i-card');
    card.dataset.file=f.id;
    card.append(el('h3',side+' · '+keyOf(f),'i-cap'));
    if (!row) {
      card.classList.add('i-missing');
      card.append(el('p','Recipe absent','i-count'),el('p','This file has no recipe with that ID.'));
      if (focus.startsWith('ideas_glassworks:')||focus.startsWith('ideas_farmhand:')||focus.startsWith('ideas_trailcraft:')) {
        card.append(el('p','Only the Snapshot 6 builds include this add-on. Keep snapshot worlds separate.'));
      }
    } else {
      const r=row[1];
      card.append(el('p',station(r),'i-station'));
      const count=returnsLadder(row)?'No new ladders':dynamic(row)?'Variable output':number(n*r.result[1])+' × '+name(row,f);
      card.append(el('p',count,'i-count'));
      recipeDetails(card,row,f,n);
    }
    return card;
  }
  function otherFiles() {
    const box=get('where');box.replaceChildren();
    if (!focus) {
      const words=fold(find.value).split(' ');
      const inOther=new Set();
      if (filter==='all' && words[0]) {
        for (const row of catalog.rows) if (!left.has(row[0])&&!right.has(row[0])) {
          const text=describe(row,A);
          if (words.every(w=>text.includes(w))) inOther.add(row[0]);
        }
      }
      if (!inOther.size) {
        box.append(el('p',filter==='all'?'Try a shorter name or another ingredient.':'Try the All filter to search the whole list.'));
        return;
      }
      box.append(el('h3','Found in other files'));
      for (const id of [...inOther].slice(0,10)) {
        const f=info.files.find(r=>!r.blocked && select(catalog,r.id).has(id));
        if (f) {
          const row=select(catalog,f.id).get(id);
          box.append(link(name(row,f)+' · '+keyOf(f),recipeURL(f,id,!dynamic(row))));
        }
      }
      return;
    }
    const copper=painted.checked && paintedIds.includes(focus);
    const glass=glazing.checked && glazingIds.includes(focus);
    const got=info.files.filter(f=>glass ? f.glazingPack : copper ? f.paintedPack : select(catalog,f.id).has(focus));
    const details=el('details');
    details.open=!left.has(focus) && !right.has(focus);
    details.append(el('summary',glass?'Glass Turning supports '+got.length+' of '+info.files.length+' files':copper?'Painted Copper supports '+got.length+' of '+info.files.length+' files':
      'Recipe ID found in '+got.length+' of '+info.files.length+' files'));
    if (copper || glass) details.append(el('p','These recipes require the matching world data pack.'));
    else details.append(el('p','Includes previous files. Ingredients and requirements can differ.'));
    for (const f of got) {
      const url=recipeURL(f,focus,glass || copper || !dynamic(select(catalog,f.id).get(focus)));
      details.append(f.id===A.id || f.blocked ? el('span',display(f)) : link(display(f),url));
    }
    box.append(details);
  }
  function render() {
    const a=left.get(focus), b=right.get(focus), pair=[a,b].filter(Boolean);
    const absent=focus && !pair.length && catalog.rows.find(row=>row[0]===focus);
    const fixed=absent?!dynamic(absent):pair.some(row=>!dynamic(row));
    get('times').hidden=!fixed;
    get('cards').replaceChildren();
    const n=fixed?crafts.valueAsNumber:1;
    const valid=Number.isInteger(n) && n>=1 && n<=999;
    get('key').textContent=focus;
    get('title').textContent=absent?name(absent,A):pair.length?name(a||b,a?A:B):'No matches in this list';
    get('hint').textContent='';
    if(!valid) get('hint').textContent='Enter a whole number from 1 to 999.';
    else if (pair.length || absent) {
      if (absent) {
        get('hint').textContent='This recipe is missing from the selected files. See which files include it below.';
      } else if (B) {
        const s=status(a,b);
        let text=({same:'Same recipe in both files.',left:'Only in file A.',right:'Only in file B.',changed:'The recipe changed.'})[s];
        if (s==='changed') text=changeText(a,b,n);
        if (a&&b && a[2]!==b[2]) text+=' The supplying mod differs.';
        if (a&&b && JSON.stringify(a[1].also)!==JSON.stringify(b[1].also)) text+=' The matching outputs differ.';
        get('hint').textContent=text;
      }
      get('cards').append(sheet(A,a,'A',n));
      if (B) get('cards').append(sheet(B,b,'B',n));
    }
    for (const b of get('results').querySelectorAll('[data-id]')) b.setAttribute('aria-pressed',String(b.dataset.id===focus));
    get('copy').disabled=!focus||!valid;
    otherFiles();writeURL();
  }
  function start(book) {
    catalog=book;
    if (Object.keys(book.files).length!==info.files.length ||
        info.files.some(f=>book.files[f.id]?.sha256!==f.sha256)) throw Error('File mismatch');
    second.add(new Option('One file only',''));
    for (const [id,f] of files) {
      first.add(new Option(display(f),id));second.add(new Option(display(f),id));
    }
    const args=new URLSearchParams(location.search);
    if (args.has('distinct') && (args.get('distinct')!=='1' || args.getAll('distinct').length!==1)) {
      warn('Use distinct=1 to preview the optional pack or remove that option.');get('loading').hidden=true;return;
    }
    if (args.has('painted') && (args.get('painted')!=='1' || args.getAll('painted').length!==1)) {
      warn('Use painted=1 to preview Painted Copper or remove that option.');get('loading').hidden=true;return;
    }
    if (args.has('glazing') && (args.get('glazing')!=='1' || args.getAll('glazing').length!==1)) {
      warn('Use glazing=1 to preview Glass Turning or remove that option.');get('loading').hidden=true;return;
    }
    glazing.checked=args.has('glazing');
    painted.checked=args.has('painted');
    preview.checked=args.has('distinct');
    if (['file','with','recipe','crafts'].some(k=>args.getAll(k).length>1) ||
        ['file','with'].some(k=>args.has(k)&&!files.has(args.get(k)))) {
      warn('Choose one listed IDEAS file for each side.');get('loading').hidden=true;return;
    }
    first.value=args.get('file')||'9859202';
    const demo=!args.has('file')&&!args.has('with')&&!args.has('recipe');
    second.value=args.get('with') || (demo?'9858754':'');
    if(args.has('crafts')) crafts.value=args.get('crafts');
    function changeFiles() {
      find.value='';get('error').hidden=true;
      rebuild(focus || 'ideas:builders_wand');
    }
    get('swap').onclick=()=>{
      if(!B)return;
      for(const o of second.options)o.disabled=false;
      first.value=B.id; second.value=A.id; changeFiles();
    };
    glazing.onchange=()=>{
      if (!glazing.checked && glazingIds.includes(focus)) {
        const color=focus.split(':')[1].split('_')[0];
        focus='moredyes:'+color+'_stained_glass';
        if (!select(catalog,A.id).has(focus)) focus='ideas:builders_wand';
      }
      changeFiles();
    };
    painted.onchange=()=>{
      if (!painted.checked && paintedIds.includes(focus)) {
        const color=focus.split(':')[1].split('_')[0];
        focus='moredyes:'+color+'_dye';
        if (!select(catalog,A.id).has(focus)) focus='ideas:builders_wand';
      }
      changeFiles();
    };
    preview.onchange=first.onchange=second.onchange=changeFiles;
    find.oninput=()=>search();crafts.oninput=render;
    get('copy').onclick=async()=>{
      const text=share();
      try {await navigator.clipboard.writeText(text);get('feedback').textContent='Recipe link copied.';}
      catch {
        const field=get('link');field.value=text;field.hidden=false;field.select();
        get('feedback').textContent='Copy the selected link.';
      }
    };
    get('main').hidden=false;get('loading').hidden=true;
    if (paintedIds.includes(args.get('recipe')) && !painted.checked) {
      warn('This recipe needs the optional Painted Copper world pack. Turn on its preview to see the grid.');
    }
    if (glazingIds.includes(args.get('recipe'))) {
      if (!glazing.checked) warn('This recipe needs the optional Glass Turning world pack. Turn on its preview to see the grid.');
      else if (![files.get(first.value),files.get(second.value)].some(f=>f?.glazingPack)) warn('Glass Turning is unavailable on Snapshot 6. Choose a matching release.');
    }
    rebuild(args.get('recipe') || (demo?'ideas:dye_vial':'ideas:builders_wand'));
  }
  fetch(info.source).then(r=>{if(!r.ok)throw Error('Network response');return r.json();}).then(start)
    .catch(()=>{get('loading').hidden=true;get('main').hidden=true;warn('Recipe data could not be loaded.');});
})();
