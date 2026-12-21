(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const {files,pieces} = JSON.parse($('piece-data').textContent);
  const release = $('release'), finish = $('finish'), pick = $('piece');
  const query = new URLSearchParams(location.search);
  const families = {gw_storage:'Cabinetry',gw_gallery:'Gallery',gw_signalworks:'Signalworks'};
  const byId = key => pieces.find(row => row.id === key);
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
  finish.add(new Option('Choose material',''));
  for (const name of new Set(pieces.map(p => p.material))) finish.add(new Option(name,name));
  const options = () => pieces.filter(p => p.material === finish.value);
  function chooseDesign(keep) {
    pick.replaceChildren(new Option('Choose piece',''));
    const rows = options();
    for (const p of rows) pick.add(new Option(p.design,p.id));
    pick.value = (rows.find(p => p.design === keep) || rows[0])?.id || '';
    pick.disabled = !rows.length;
  }
  const list = window.installPieceList?.({
    pieces, fileLabel, recipeUrl:url, query,
    choose(p) {
      finish.value = p.material;
      chooseDesign(p.design);
      render(true);
      pick.focus({preventScroll:true});
      $('recipe-app').scrollIntoView?.({block:'start'});
    }
  });
  let revision = 0;
  async function draw(canvas,p,large) {
    const stamp = revision;
    let ok = false;
    try { ok = await window.drawWorkshopPiece(canvas,p.id); } catch {}
    if (stamp !== revision) return;
    canvas.hidden = !ok;
    if (large) $('model-note').textContent = ok ? 'Model preview' : 'Preview unavailable';
  }
  function related(p) {
    const tray = $('tray');
    if (tray.dataset.finish !== p.material) {
      tray.replaceChildren();
      tray.dataset.finish = p.material;
      for (const option of options()) {
        const button = make(tray,'button');
        button.type = 'button';
        button.value = option.id;
        const canvas = make(button,'canvas');
        canvas.width = canvas.height = 156;
        canvas.setAttribute('aria-hidden','true');
        make(button,'span',option.design);
        draw(canvas,option,false);
        button.addEventListener('click',() => {
          pick.value = button.value;
          render(true);
          if ($('piece-name').getBoundingClientRect().top < 0) $('recipe').scrollIntoView({block:'start'});
        });
      }
    }
    $('other-title').textContent = p.material+' designs';
    for (const button of tray.children) button.setAttribute('aria-pressed',String(button.value === p.id));
  }
  function diagram(p) {
    const symbols = {M:p.material+' Block',C:'Chest',G:'Glowstone Dust',R:'Redstone Dust'};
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
    const valid = file && p && p.material === finish.value;
    $('bad-choice').hidden = Boolean(valid);
    $('recipe').hidden = !valid;
    const room = new URL('/workshop/room/',location.origin);
    if (valid) {
      room.searchParams.set('file',file.id);
      room.searchParams.set('piece',p.id);
    }
    $('open-room').href = room;
    if (!valid) {
      if (list) list(null,null,null,false);
      return;
    }
    const name = p.material+' '+p.design;
    const wood = p.grid.includes('C');
    const material = p.base.endsWith(' Planks') ? p.base.slice(0,-1) : p.base;
    const extra = wood ? ['Chest'] : ['Glowstone Dust','Redstone Dust'];
    const extras = wood ? 'a plain chest' : 'one glowstone dust and one redstone dust';
    const similar = options().filter(o => o.grid.includes('C') === wood);
    $('family').textContent = families[p.id.split(':')[0]];
    $('piece-name').textContent = name;
    $('model').setAttribute('aria-label',name+' model');
    draw($('model'),p,true);
    related(p);
    $('exact').hidden = !file.grid;
    $('shared').hidden = file.grid;
    if (file.grid) diagram(p);
    else {
      $('squares').replaceChildren();
      $('legend').replaceChildren();
      $('squares').removeAttribute('aria-label');
    }
    $('station').textContent = p.table;
    $('problem').textContent = 'On this file, '+similar.length+' pieces share the same crafting ingredients. Moving the '+p.material+
      ' Block and '+(wood ? 'chest' : 'dusts')+' around the grid won’t pick the result. Use the worktable to make the '+name+'.';
    $('how').textContent = file.grid ? 'Or use the '+p.table : 'For one '+name;
    $('ingredients').replaceChildren();
    for (const ingredient of [material,...extra]) make($('ingredients'),'li','1 × '+ingredient);
    $('shape').textContent = p.design.charAt(0)+p.design.slice(1).toLowerCase();
    $('craft').textContent = 'Keep '+extras+' in your inventory. Hold one '+material+' in your main hand and use the worktable while standing. Leave space for the result.';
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
    $('announcement').textContent = name+'. '+fileLabel(file)+'. '+(file.grid ? 'Crafting table or ' : '')+p.table+'.';
    if (list) list(file,p,newer,change);
    else if (change) history.replaceState(null,'',url(file,p));
  }
  const exact = query.getAll('file').length <= 1 && query.getAll('piece').length <= 1;
  release.value = exact ? query.get('file') ?? '9967528' : '';
  const initial = byId(exact ? query.get('piece') ?? 'gw_storage:walnut_cabinet' : '');
  finish.value = initial?.material || '';
  chooseDesign(initial?.design);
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
  render(false);
  $('recipe-app').hidden = false;
})();
