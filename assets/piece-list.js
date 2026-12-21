/* A list belongs to one Complete file. V1 indices are bound to the reviewed pieces.json order in pieces.py. */
window.installPieceList = function (options) {
  'use strict';
  const {pieces, fileLabel, recipeUrl, query, choose} = options;
  const $ = id => document.getElementById(id);
  const title = p => p.material+' '+p.design;
  const amount = $('list-amount'), method = $('list-method'), status = $('list-status');
  const empty = $('list-empty'), body = $('list-body'), totals = $('list-totals');
  const undo = $('list-undo'), warn = $('list-warn'), manual = $('list-fallback');
  const valid = value => /^[1-9]\d{0,2}$/.test(value);
  let entries = new Map(), previous, file, current, version = 0, first = true;
  let latest;
  const gathered = new Map();
  const tops = {
    'Carpenter’s Worktable':'3 Oak Planks',
    'Mason’s Worktable':'3 Stone',
    'Metalsmith’s Worktable':'3 Iron Ingots'
  };
  const top = name => name+' + '+tops[name];

  function decode() {
    if (!query.has('list') && !query.has('method')) return;
    if (!file || !current || ['file','piece','list','method'].some(k => query.getAll(k).length !== 1)) return false;
    const how = query.get('method'), raw = query.get('list');
    if (how !== 'table' && !(how === 'grid' && file.grid)) return false;
    if (raw.length > 562 || !raw.startsWith('v1.')) return false;
    const order = new Map();
    for (const token of raw.slice(3).split('.')) {
      const match = /^(0|[1-9]\d?)x([1-9]\d{0,2})$/.exec(token);
      if (!match) return false;
      const p = pieces[Number(match[1])];
      if (!p || order.has(p)) return false;
      order.set(p,Number(match[2]));
    }
    entries = order;
    method.value = how;
    return true;
  }

  function link(f=file, p=current) {
    const url = recipeUrl(f,p);
    if (entries.size) {
      url.searchParams.set('list','v1.'+[...entries].map(([piece,q]) => pieces.indexOf(piece)+'x'+q).join('.'));
      url.searchParams.set('method',f.grid ? method.value : 'table');
    }
    return url;
  }
  function bill() {
    const items = new Map(), stations = new Set();
    const add = (name,n) => items.set(name,(items.get(name) || 0)+n);
    const grid = method.value === 'grid';
    let count = 0;
    for (const [p,q] of entries) {
      count += q;
      if (!grid) stations.add(p.table);
      add(grid ? p.material+' Block' : p.base,q);
      if (p.grid.includes('C')) add('Chest',q);
      else {
        add('Redstone Dust',q);
        add('Glowstone Dust',q);
      }
    }
    return {items,stations:[...stations],count,grid};
  }

  function note({grid}) {
    return grid ? 'Use the crafting table layouts for this file. Start with finished Workshop blocks.'
      : 'Use paper to pick each shape. Set the batch to 1 and repeat for each piece. Bring plain ingredients.';
  }
  function lines() {
    const b = bill();
    return ['Grand Workshop Complete · '+fileLabel(file)+(file.current ? '' : ' · Earlier file'),
      b.grid ? 'Crafting table' : b.stations.join(' / '),note(b),
      ...(!b.grid && file.legacyCost ? [$('list-old').textContent] : []),'',
      'Pieces',...[...entries].map(([p,q]) => q+' × '+title(p)+(b.grid ? '' : ' · '+p.table)),
      '','Gather',...[...b.items].map(([name,n]) => n+' × '+name),
      ...(b.grid ? [] : ['','One-time setup if needed','Bring one sheet of paper. For each station use one crafting table and four planks, plus the top row shown.',...b.stations.map(top)]),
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
  // Reuse the same 3D block preview through edits. Quantity changes keep the focused input.
  const icons = new Map();
  function preview(p) {
    if (!icons.has(p)) {
      const canvas = create('canvas');
      canvas.width = canvas.height = 104;
      canvas.setAttribute('aria-hidden','true');
      canvas.hidden = true;
      if (window.drawWorkshopPiece) {
        Promise.resolve().then(() => window.drawWorkshopPiece(canvas,p.id))
          .then(ok => {canvas.hidden = !ok;}).catch(() => {});
      }
      icons.set(p,canvas);
    }
    return icons.get(p);
  }
  function drawRows() {
    body.replaceChildren();
    for (const [p,q] of entries) {
      const row = create('li');
      row.dataset.piece = p.id;
      const open = action('','list-open',() => choose(p));
      const info = create('span');
      info.append(create('strong',title(p)));
      info.append(create('small',method.value === 'grid' ? 'Crafting table' : p.table));
      open.append(preview(p),info);
      open.setAttribute('aria-label','Show recipe for '+title(p));
      const remove = action('Remove','list-remove',() => {
        const pos = [...entries.keys()].indexOf(p);
        previous = new Map(entries);
        entries.delete(p);
        update(title(p)+' removed.');
        (body.children[Math.min(pos,entries.size-1)]?.querySelector('.list-remove') || undo).focus({preventScroll:true});
      });
      remove.setAttribute('aria-label','Remove '+title(p));
      row.append(open,step(q,p),remove);
      body.append(row);
    }
  }
  function drawItems(items) {
    for (const [name,n] of gathered) if (items.get(name) !== n) gathered.delete(name);
    totals.replaceChildren();
    const progress = () => {
      $('list-progress').textContent = gathered.size === items.size ? 'All gathered' : gathered.size+' of '+items.size+' gathered';
    };
    for (const [name,q] of items) {
      const row = create('li'), label = create('label'), box = create('input');
      row.dataset.name = name;
      row.dataset.qty = String(q);
      box.type = 'checkbox';
      box.checked = gathered.has(name);
      box.addEventListener('change',() => {
        if (box.checked) gathered.set(name,q);
        else gathered.delete(name);
        progress();
      });
      label.append(box,create('strong',q+' ×'),create('span',name));
      row.append(label);
      totals.append(row);
    }
    progress();
  }
  function resetCopy() {
    version++;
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
    const b = bill();
    $('list-count').textContent = b.count ? b.count+' piece'+(b.count===1?'':'s') : '';
    $('list-file').textContent = fileLabel(file)+(file.current ? '' : ' · Earlier file');
    $('list-stations').textContent = b.grid ? 'Crafting table' : b.stations.join(' · ');
    $('list-note').textContent = note(b);
    $('list-limit').hidden = file.grid;
    $('list-old').hidden = !file.legacyCost;
    $('list-setup').hidden = b.grid;
    $('list-tools').replaceChildren(...b.stations.map(name => create('li',top(name))));
    if (redraw) drawRows();
    drawItems(b.items);
    const newer = $('newer');
    if (!newer.hidden && latest) newer.href = link(latest,current);
    if (write) history.replaceState(null,'',link());
    status.textContent = message;
  }
  async function copy(text,ok) {
    resetCopy();
    const stamp = version;
    try {
      await navigator.clipboard.writeText(text);
      if (version === stamp) status.textContent = ok;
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
    entries = new Map([[pieces[68],2],[pieces[70],1],[pieces[8],4]]);
    update('Display wall added. Pick any name to see its recipe.');
    body.querySelector('button').focus({preventScroll:true});
  });
  $('list-clear').addEventListener('click',() => {
    previous = new Map(entries);
    entries.clear();
    update('List cleared.');
    undo.focus({preventScroll:true});
  });
  undo.addEventListener('click',() => {
    if (!previous) return;
    entries = previous;
    previous = null;
    update('Previous list restored.');
    body.querySelector('button')?.focus({preventScroll:true});
  });
  method.addEventListener('change',() => {
    if (!file.grid || method.value !== 'grid') method.value = 'table';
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
    const fallback = method.value === 'grid' && !file?.grid;
    method.options[1].disabled = !file?.grid;
    method.disabled = !file?.grid;
    if (fallback) method.value = 'table';
    if (first) {
      first = false;
      warn.hidden = decode() !== false;
    }
    if (!file || !piece) return;
    latest = newer;
    update(fallback ? 'This file needs worktables. The list now shows their ingredients.' : '',true,change);
    $('list-start').hidden = $('materials').hidden = false;
  };
};
