/* Both layers use the same pinned order as /workshop/ materials lists.
   Each layer stores 36 cells in row order, starting at the back left before rotation.
   00 is empty. The other pairs are one-based base-36 codes. Keep v1 for the
   original 80 designs. Use v2 for both layers if either contains a newer design. */
window.workshopRoomPlan = function (data) {
  'use strict';
  const {files, pieces} = data;
  const base = new URL('/workshop/room/', window.location.origin);
  const releases = new Map(files.map(f => [String(f.id), f]));
  const designs = new Map(pieces.map(p => [p.id, p]));
  const numbers = new Map(pieces.map((p, i) => [p.id, i]));
  const size = 36;
  const empty = () => Array(size).fill(null);
  const occupied = id => id !== null;

  // Match optionsFor in piece-list.js. The active brush never changes a bill.
  // Empty rooms retain the original release's grid preference until placement.
  function profile(file, cells, upper, wanted) {
    if (!file || releases.get(String(file.id)) !== file ||
        !['table', 'grid', 'direct'].includes(wanted)) return null;
    let extended = false, available = false, placed = false;
    for (const layer of [cells, upper]) {
      if (!Array.isArray(layer) || layer.length !== size) return null;
      for (const id of layer) {
        if (!occupied(id)) continue;
        const i = numbers.get(id);
        if (i === undefined) return null;
        placed = true;
        if (i >= 80) extended = true;
        const route = pieces[i].method;
        if (route === 'stonecutter' || (route === 'grid' && file.grid) ||
            (route === 'hearth' && file.hearth)) available = true;
      }
    }
    if (!placed) available = file.grid;
    return {
      prefix: extended ? 'v2.' : 'v1.',
      method: wanted === 'table' || !available ? 'table' : (extended ? 'direct' : 'grid')
    };
  }

  function method(file, cells, upper, wanted) {
    return profile(file, cells, upper, wanted)?.method ?? null;
  }

  function link(path, file, piece) {
    const url = new URL(path, base);
    url.searchParams.set('file', file.id);
    url.searchParams.set('piece', piece.id);
    return url;
  }

  function pack(layer, prefix) {
    return prefix + layer.map(id => id === null ? '00' : (numbers.get(id) + 1).toString(36).padStart(2, '0')).join('');
  }

  function unpack(raw) {
    if (!/^v[12]\.[0-9a-z]{72}$/.test(raw)) return null;
    const layer = [];
    for (let i = 3; i < raw.length; i += 2) {
      const code = parseInt(raw.slice(i, i + 2), 36);
      if (code > pieces.length) return null;
      layer.push(code ? pieces[code - 1].id : null);
    }
    return layer;
  }

  function encode(file, piece, cells, view, method, upper = empty(), lit = true, open = false) {
    const route = profile(file, cells, upper, method);
    if (!route || route.method !== method || !piece || designs.get(piece.id) !== piece ||
        !Number.isInteger(view) || view < 0 || view > 3 ||
        typeof lit !== 'boolean' || typeof open !== 'boolean') return null;
    const url = link('/workshop/room/', file, piece);
    url.searchParams.set('layout', pack(cells, route.prefix));
    if (upper.some(occupied)) url.searchParams.set('upper', pack(upper, route.prefix));
    url.searchParams.set('view', view);
    url.searchParams.set('method', method);
    if (!lit) url.searchParams.set('lit', '0');
    if (open) url.searchParams.set('open', '1');
    return url;
  }

  function decode(input) {
    const raw = typeof input === 'string' ? input : input?.href;
    if (typeof raw !== 'string' || raw.length > 1024 || /[\s#\\\x00-\x1f\x7f]/.test(raw)) return null;
    let url;
    try { url = new URL(raw, base); } catch { return null; }
    if (url.origin !== base.origin || url.pathname !== base.pathname || url.username || url.password) return null;
    const q = url.searchParams;
    const keys = [...q.keys()];
    if (url.search.slice(1).split('&').length !== keys.length || new Set(keys).size !== keys.length) return null;
    const file = releases.get(q.get('file'));
    const piece = designs.get(q.get('piece'));
    if (!file || !piece) return null;
    if (keys.length === 2) return {file, piece, cells: empty(), upper: empty(), view: 0, method: 'table', lit: true, open: false};
    const view = q.get('view'), method = q.get('method');
    const hasUpper = q.has('upper'), lit = !q.has('lit'), open = q.has('open');
    if ((!lit && q.get('lit') !== '0') || (open && q.get('open') !== '1')) return null;
    if (keys.length !== 5 + Number(hasUpper) + Number(!lit) + Number(open) || !/^[0-3]$/.test(view)) return null;
    const layout = q.get('layout'), overhead = q.get('upper');
    const cells = unpack(layout), upper = hasUpper ? unpack(overhead) : empty();
    if (!cells || !upper || (hasUpper && !upper.some(occupied))) return null;
    const route = profile(file, cells, upper, method);
    if (!route || route.method !== method || !layout.startsWith(route.prefix) ||
        (hasUpper && !overhead.startsWith(route.prefix))) return null;
    return {file, piece, cells, upper, view: Number(view), method, lit, open};
  }

  function materials(file, piece, cells, method, upper = empty()) {
    const route = profile(file, cells, upper, method);
    if (!route || route.method !== method || !piece || designs.get(piece.id) !== piece) return null;
    const counts = new Map();
    for (const layer of [cells, upper]) {
      for (const id of layer) if (occupied(id)) counts.set(id, (counts.get(id) || 0) + 1);
    }
    if (!counts.size) return null;
    const url = link('/workshop/', file, piece);
    const entries = [...counts].map(([id, n]) => numbers.get(id) + 'x' + n);
    url.searchParams.set('list', route.prefix + entries.join('.'));
    url.searchParams.set('method', method);
    url.hash = 'materials';
    return url;
  }

  return {encode, decode, materials, method};
};
