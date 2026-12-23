/* A list belongs to one Complete file. The v1 and v2 indices are pinned by the site build. */
window.installPieceList = function (options) {
  'use strict';
  const {pieces, fileLabel, recipeUrl, query, choose, caption:title, ambiguous} = options;
  const $ = id => document.getElementById(id);
  const amount = $('list-amount'), method = $('list-method'), status = $('list-status');
  const empty = $('list-empty'), body = $('list-body'), totals = $('list-totals');
  const undo = $('list-undo'), warn = $('list-warn'), manual = $('list-fallback');
  const valid = value => /^[1-9]\d{0,2}$/.test(value);
  let entries = new Map(), previous, file, current, version = 0, first = true;
  let latest;
  const gathered = new Map();
  const tops = {
    'Carpenter’s Worktable':'3 Oak Planks',
    'Ceramicist’s Worktable':'3 Terracotta',
    'Mason’s Worktable':'3 Stone',
    'Metalsmith’s Worktable':'3 Iron Ingots'
  };
  const top = name => name+' + '+tops[name];

  // The original 80 indices are permanent. Extended lists use v2 and may mix
  // grid, stonecutter and worktable steps, each decided by this exact release.
  const numbers = new Map(pieces.map((p,i) => [p,i]));
  function hasGrid(p,f) {
    return p.method === 'grid' ? f.grid : p.method === 'hearth' && f.hearth;
  }
  function optionsFor(f,preferred,rows=entries) {
    let extended = false, available = false;
    for (const p of rows.keys()) {
      if (numbers.get(p) >= 80) extended = true;
      if (p.method === 'stonecutter' || hasGrid(p,f)) available = true;
    }
    const alt = extended ? 'direct' : 'grid';
    const value = preferred === 'table' || !available ? 'table' : alt;
    return {extended, available, value};
  }
  function decode() {
    if (!query.has('list') && !query.has('method')) return;
    if (!file || !current || ['file','piece','list','method'].some(k => query.getAll(k).length !== 1)) return false;
    const how = query.get('method'), raw = query.get('list');
    const v1 = raw.startsWith('v1.');
    if (!v1 && !raw.startsWith('v2.')) return false;
    if (raw.length > (v1 ? 562 : 4226)) return false;
    const order = new Map();
    for (const token of raw.slice(3).split('.')) {
      const match = /^(0|[1-9]\d{0,2})x([1-9]\d{0,2})$/.exec(token);
      if (!match) return false;
      const i = Number(match[1]), p = pieces[i];
      if (!p || (v1 && i >= 80) || order.has(p)) return false;
      order.set(p,Number(match[2]));
    }
    const profile = optionsFor(file,how,order);
    if (profile.extended === v1 || profile.value !== how) return false;
    entries = order;
    method.value = how;
    return true;
  }
  function link(f=file, p=current) {
    const url = recipeUrl(f,p);
    if (entries.size) {
      const route = optionsFor(f,method.value);
      const code = [...entries].map(([piece,q]) => numbers.get(piece)+'x'+q).join('.');
      url.searchParams.set('list',(route.extended ? 'v2.' : 'v1.')+code);
      url.searchParams.set('method',route.value);
    }
    return url;
  }
  function bill() {
    const items = new Map(), stations = new Set(), worktables = new Set(), routes = new Map(), blocks = new Set();
    const add = (name,n) => items.set(name,(items.get(name) || 0)+n);
    let count = 0, shared = false;
    for (const [p,q] of entries) {
      count += q;
      const saw = p.method === 'stonecutter', shaped = hasGrid(p,file);
      if ((p.method === 'grid' || p.method === 'hearth') && !shaped) shared = true;
      const usesBlock = method.value !== 'table' && (saw || shaped);
      const station = usesBlock ? (saw ? 'Stonecutter' : 'Crafting table') : p.table;
      routes.set(p,station);
      stations.add(station);
      if (usesBlock) blocks.add(p.blockLabel);
      else worktables.add(p.table);
      add(usesBlock ? p.blockLabel : p.base,q);
      for (const extra of p.extras) add(extra,q);
    }
    return {items,stations:[...stations],worktables:[...worktables],count,routes,blocks,shared};
  }
  function note(b) {
    const lines = [];
    if (b.stations.includes('Stonecutter')) {
      const shared = [...b.routes].some(([p,station])=>station==='Stonecutter' && ambiguous(p));
      lines.push(shared ? 'Some stonecutter results share a name. Open the recipe or copy this list for the item ID, then match it with advanced tooltips on.' : 'At the stonecutter, select the named design.');
    }
    if (b.stations.includes('Crafting table')) lines.push('Use the crafting layouts for this file.');
    if (b.blocks.size) lines.push('Start with finished Grand Workshop blocks for these steps.');
    if (b.worktables.length) lines.push('At each worktable, use paper to select the shape. Set the batch to one and bring plain ingredients.');
    return lines.join(' ');
  }
  const itemName = (name,blocks) => name+(blocks.has(name) ? ' (Workshop)' : '');
  function lines() {
    const b = bill();
    const pieceLine = ([p,q]) => {
      const station = b.routes.get(p);
      const line = q+' × '+title(p)+' · '+station;
      if (!ambiguous(p)) return line;
      return line+'\n  '+(station === p.table ? '/workshop shape '+p.shape : p.id);
    };
    return ['Grand Workshop Complete · '+fileLabel(file)+(file.current ? '' : ' · Earlier file'),
      b.stations.join(' / '),note(b),
      ...(b.shared ? [$('list-limit').textContent] : []),
      ...(b.worktables.length && file.legacyCost ? [$('list-old').textContent] : []),'',
      'Pieces',...[...entries].map(pieceLine),
      '','Gather',...[...b.items].map(([name,n]) => n+' × '+itemName(name,b.blocks)),
      ...(b.worktables.length ? ['','One-time setup if needed','Bring one sheet of paper. For each worktable use one crafting table and four planks, plus the top row shown.',...b.worktables.map(top)] : []),
      '',link().href].join('\n');
  }
  function create(tag,text,cls) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    return el;
  }
  function action(text,cls,click) {
    const button = create('button',text,cls);
    button.type = 'button';
    button.addEventListener('click',click);
    return button;
  }
  function step(q,p) {
    const input = create('input');
    input.type = 'number';
    input.min = input.step = '1';
    input.max = '999';
    input.inputMode = 'numeric';
    input.setAttribute('aria-label','How many '+title(p));
    input.value = String(q);
    input.addEventListener('change',() => {
      if (!valid(input.value)) {
        input.value = String(entries.get(p));
        status.textContent = 'Enter a whole number from 1 to 999. The previous count is still in the list.';
        return;
      }
      entries.set(p,Number(input.value));
      previous = null;
      update('Quantity saved.',false);
    });
    return input;
  }
  // Large lists should only draw thumbnails as they approach the viewport.
  const icons = new Map();
  function paint(canvas) {
    const p = pieces[Number(canvas.dataset.index)];
    const fileId = file.id;
    const state = p.method === 'grid' && p.id.startsWith('gw_signalworks:') ? 'lit' : 'base';
    Promise.resolve().then(() => window.drawWorkshopPiece(canvas,p.id,{file:fileId,state}))
      .then(ok => {canvas.hidden = !ok;}).catch(() => {});
  }
  const observer = window.IntersectionObserver ? new IntersectionObserver(rows => {
    for (const row of rows) if (row.isIntersecting) {
      observer.unobserve(row.target);
      const canvas = row.target.querySelector('canvas');
      if (canvas && row.target.isConnected) paint(canvas);
    }
  },{rootMargin:'320px'}) : null;
  let iconFile;
  function preview(p,li) {
    if (!icons.has(p)) {
      const canvas = create('canvas');
      canvas.width = canvas.height = 104;
      canvas.dataset.index = String(numbers.get(p));
      canvas.setAttribute('aria-hidden','true');
      canvas.hidden = true;
      icons.set(p,canvas);
    }
    const canvas = icons.get(p);
    if (window.drawWorkshopPiece && canvas.hidden) {
      if (observer && entries.size > 24) observer.observe(li);
      else paint(canvas);
    }
    return canvas;
  }
  function drawRows(routes) {
    observer?.disconnect();
    if (file.id !== iconFile) {
      icons.clear();
      iconFile = file.id;
    }
    for (const p of icons.keys()) if (!entries.has(p)) icons.delete(p);
    body.replaceChildren();
    for (const [p,q] of entries) {
      const row = create('li');
      row.dataset.piece = p.id;
      const open = action('','list-open',() => choose(p));
      const info = create('span');
      info.append(create('strong',title(p)));
      info.append(create('small',routes.get(p)));
      open.append(preview(p,row),info);
      open.setAttribute('aria-label','Show recipe for '+title(p)+' at the '+routes.get(p));
      const remove = action('Remove','list-remove',() => {
        const pos = [...entries.keys()].indexOf(p);
        previous = {rows:new Map(entries),method:method.value};
        entries.delete(p);
        update(title(p)+' removed.');
        (body.children[Math.min(pos,entries.size-1)]?.querySelector('.list-remove') || undo).focus({preventScroll:true});
      });
      remove.setAttribute('aria-label','Remove '+title(p));
      row.append(open,step(q,p),remove);
      body.append(row);
    }
  }
  // Track actual amounts even when a design changes or the player tries another
  // method. Raw materials and completed Workshop blocks are different supplies.
  const missingButton = $('list-missing');
  const missingStatus = $('list-missing-status');
  function shortages(b) {
    const rows = [];
    for (const [name,n] of b.items) {
      const left = n - (gathered.get(name) || 0);
      if (left > 0) rows.push(left+' × '+itemName(name,b.blocks));
    }
    return rows;
  }
  missingButton.addEventListener('click',() => {
    const rows = shortages(bill());
    if (!missingButton.disabled && rows.length) {
      copy(['Still needed · Grand Workshop Complete · '+fileLabel(file),...rows].join('\n'),'Missing items copied.',missingStatus);
    }
  });
  function drawItems(items,blocks) {
    totals.replaceChildren();
    const progress = () => {
      const invalid = totals.querySelector('[aria-invalid="true"]');
      const done = [...items].filter(([name,n]) => gathered.get(name) >= n).length;
      missingButton.disabled = !!invalid || done === items.size;
      $('list-progress').textContent = invalid ? 'Check the highlighted counts.' :
        done === items.size ? 'All gathered' : done+' of '+items.size+' gathered';
    };
    for (const [name,q] of items) {
      const row = create('li'), label = create('label'), box = create('input');
      const text = itemName(name,blocks);
      row.dataset.name = name;
      row.dataset.qty = String(q);
      box.type = 'checkbox';
      label.append(box,create('strong',q+' ×'),create('span',text));
      const have = create('input','','list-have');
      have.type = 'text';
      have.inputMode = 'numeric';
      have.autocomplete = 'off';
      have.placeholder = '0';
      have.value = String(gathered.get(name) || '');
      have.setAttribute('aria-label','Have '+text+' out of '+q);
      const field = create('label','Have','list-counted');
      field.append(have);
      const result = create('span','','list-left');
      result.id = 'list-left-'+totals.children.length;
      have.setAttribute('aria-describedby',result.id);
      row.append(label,field,result);
      totals.append(row);
      const refresh = () => {
        if (!/^[0-9]{0,6}$/.test(have.value)) {
          have.setAttribute('aria-invalid','true');
          delete row.dataset.missing;
          result.textContent = 'Use 0 to 999999';
          box.checked = false;
          return;
        }
        have.removeAttribute('aria-invalid');
        const count = Number(have.value);
        if (count) gathered.set(name,count);
        else gathered.delete(name);
        const left = Math.max(0,q-count);
        row.dataset.missing = String(left);
        box.checked = left === 0;
        result.textContent = left ? left+' left' : 'Ready';
      };
      const edit = () => {
        resetCopy();
        refresh();
        progress();
      };
      box.addEventListener('change',() => {
        have.value = box.checked ? String(q) : '';
        edit();
      });
      have.addEventListener('input',edit);
      have.addEventListener('change',edit);
      refresh();
    }
    progress();
  }
  function resetCopy() {
    version++;
    missingStatus.textContent = '';
    manual.hidden = true;
    manual.value = '';
    status.textContent = '';
  }
  function update(message='',redraw=true,write=true) {
    resetCopy();
    if (write) warn.hidden = true;
    $('list-feedback').textContent = '';
    empty.hidden = Boolean(entries.size);
    $('list-plan').hidden = !entries.size;
    undo.hidden = !previous;
    const route = optionsFor(file,method.value);
    const before = method.value;
    // Set the value before disabling any option, so selection is consistent
    // across browsers during a transition between old and extended lists.
    method.value = route.value;
    const gridOption = method.querySelector('[value="grid"]'), directOption = method.querySelector('[value="direct"]');
    gridOption.hidden = route.extended;
    gridOption.disabled = route.extended || !route.available;
    directOption.hidden = !route.extended;
    directOption.disabled = !route.extended || !route.available;
    method.disabled = !route.available;
    if (entries.size && before !== route.value) {
      const tip = route.value === 'direct' ? 'Existing crafting layouts stay in use. Check the station beside each new piece.'
        : route.value === 'grid' ? 'All pieces now use the crafting table.'
        : 'These designs need worktables on this file. The list now shows their ingredients.';
      message = (message ? message+' ' : '')+tip;
    }
    const b = bill();
    $('list-count').textContent = b.count ? b.count+' piece'+(b.count===1?'':'s') : '';
    $('list-file').textContent = fileLabel(file)+(file.current ? '' : ' · Earlier file');
    $('list-stations').textContent = b.stations.join(' · ');
    $('list-note').textContent = note(b);
    $('list-limit').hidden = !b.shared;
    $('list-old').hidden = !file.legacyCost;
    $('list-setup').hidden = !b.worktables.length;
    $('list-tools').replaceChildren(...b.worktables.map(name => create('li',top(name))));
    if (redraw) drawRows(b.routes);
    drawItems(b.items,b.blocks);
    const newer = $('newer');
    if (!newer.hidden && latest) newer.href = link(latest,current);
    if (write) history.replaceState(null,'',link());
    status.textContent = message;
  }
  async function copy(text,ok,feedback=status) {
    resetCopy();
    const stamp = version;
    try {
      await navigator.clipboard.writeText(text);
      if (version === stamp) feedback.textContent = ok;
    } catch {
      if (version !== stamp) return;
      manual.value = text;
      manual.hidden = false;
      manual.focus();
      manual.select();
      status.textContent = 'Copy the selected text.';
    }
  }

  $('list-add').addEventListener('click',() => {
    const q = Number(amount.value), before = entries.get(current) || 0;
    if (!valid(amount.value) || before+q>999) {
      $('list-feedback').textContent = 'Use 1 to 999 per design. You already have '+before+' on the list.';
      amount.select();
      return;
    }
    entries.set(current,before+q);
    previous = null;
    update();
    amount.value = '1';
    $('list-feedback').textContent = 'Added '+q+' × '+title(current)+'.';
  });
  amount.addEventListener('keydown',e => {
    if (e.key==='Enter') {e.preventDefault();$('list-add').click();}
  });
  $('list-example').addEventListener('click',() => {
    if (entries.size) return;
    previous = null;
    gathered.clear();
    entries = new Map([[pieces[68],2],[pieces[70],1],[pieces[8],4]]);
    update('Display wall added. Pick any name to see its recipe.');
    body.querySelector('button').focus({preventScroll:true});
  });
  $('list-courtyard').addEventListener('click',() => {
    if (entries.size) return;
    previous = null;
    gathered.clear();
    const byId = id => pieces.find(p => p.id===id);
    entries = new Map([
      [byId('gw_passageways:honey_oak_arched_gate'),1],
      [byId('gw_passageways:honey_oak_entrance_post'),2],
      [byId('gw_lighting:brass_courtyard_lantern'),2],
      [byId('gw_hearthworks:fired_brick_compact_furnace'),1],
      [byId('gw_storage:walnut_cabinet'),1]
    ]);
    update('Courtyard added. Pick a name to see its recipe or compare methods above the list.');
    body.querySelector('button').focus({preventScroll:true});
  });
  $('list-clear').addEventListener('click',() => {
    previous = {rows:new Map(entries),method:method.value,supplies:new Map(gathered)};
    gathered.clear();
    entries.clear();
    update('List cleared.');
    undo.focus({preventScroll:true});
  });
  undo.addEventListener('click',() => {
    if (!previous) return;
    entries = previous.rows;
    method.value = previous.method;
    if (previous.supplies) {
      for (const [name,n] of previous.supplies) gathered.set(name,n);
    }
    previous = null;
    update('Previous list restored.');
    body.querySelector('button')?.focus({preventScroll:true});
  });
  method.addEventListener('change',() => {
    if (!['table','grid','direct'].includes(method.value)) method.value = 'table';
    update('Materials updated.');
  });
  $('list-copy').addEventListener('click',() => copy(lines(),'Materials and recipes copied.'));
  $('list-share').addEventListener('click',() => copy(link().href,'List link copied.'));

  return (selected, piece, newer, change) => {
    $('list-feedback').textContent = '';
    amount.value = '1';
    resetCopy();
    file = selected;
    current = piece;

    if (first) {
      first = false;
      warn.hidden = decode() !== false;
    }
    if (!file || !piece) return;
    latest = newer;
    update('',true,change);
    $('list-start').hidden = $('materials').hidden = false;
  };
};
