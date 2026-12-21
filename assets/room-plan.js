/* Version 1 uses the same fixed pieces.json order as /workshop/ materials lists.
   Each layer stores 36 cells in row order, starting at the back left before rotation.
   00 is empty. 01 through 28 (base 36) are designs 1 through 80. */
window.workshopRoomPlan = function (data) {
  'use strict';
  const {files, pieces} = data;
  const base = new URL('/workshop/room/', window.location.origin);
  const releases = new Map(files.map(f => [String(f.id), f]));
  const designs = new Map(pieces.map(p => [p.id, p]));
  const numbers = new Map(pieces.map((p, i) => [p.id, i]));
  const size = 36;
  const validMethod = (file, method) => method === 'table' || (method === 'grid' && file.grid === true);

  const empty = () => Array(size).fill(null);
  const occupied = id => id !== null;

  function valid(file, piece, cells, method, upper) {
    if (!file || !piece || releases.get(String(file.id)) !== file || designs.get(piece.id) !== piece ||
        !validMethod(file, method)) return false;
    for (const layer of [cells, upper]) {
      if (!Array.isArray(layer) || layer.length !== size) return false;
      for (const id of layer) if (occupied(id) && !numbers.has(id)) return false;
    }
    return true;
  }

  function link(path, file, piece) {
    const url = new URL(path, base);
    url.searchParams.set('file', file.id);
    url.searchParams.set('piece', piece.id);
    return url;
  }

  function pack(layer) {
    return 'v1.' + layer.map(id => id === null ? '00' : (numbers.get(id) + 1).toString(36).padStart(2, '0')).join('');
  }

  function unpack(raw) {
    if (!/^v1\.[0-9a-z]{72}$/.test(raw)) return null;
    const layer = [];
    for (let i = 3; i < raw.length; i += 2) {
      const code = parseInt(raw.slice(i, i + 2), 36);
      if (code > pieces.length) return null;
      layer.push(code ? pieces[code - 1].id : null);
    }
    return layer;
  }

  function encode(file, piece, cells, view, method, upper = empty(), lit = true) {
    if (!valid(file, piece, cells, method, upper) || !Number.isInteger(view) || view < 0 || view > 3 ||
        typeof lit !== 'boolean') return null;
    const url = link('/workshop/room/', file, piece);
    url.searchParams.set('layout', pack(cells));
    if (upper.some(occupied)) url.searchParams.set('upper', pack(upper));
    url.searchParams.set('view', view);
    url.searchParams.set('method', method);
    if (!lit) url.searchParams.set('lit', '0');
    return url;
  }

  function decode(input) {
    const raw = typeof input === 'string' ? input : input?.href;
    if (typeof raw !== 'string' || raw.length > 1024 || /[\s#\\]/.test(raw)) return null;
    let url;
    try { url = new URL(raw, base); } catch { return null; }
    if (url.origin !== base.origin || url.pathname !== base.pathname || url.username || url.password) return null;
    const q = url.searchParams;
    const keys = [...q.keys()];
    if (url.search.slice(1).split('&').length !== keys.length || new Set(keys).size !== keys.length) return null;
    const file = releases.get(q.get('file'));
    const piece = designs.get(q.get('piece'));
    if (!file || !piece) return null;
    if (keys.length === 2) return {file, piece, cells: empty(), upper: empty(), view: 0, method: 'table', lit: true};
    const view = q.get('view'), method = q.get('method');
    const hasUpper = q.has('upper');
    const lit = !q.has('lit');
    if (!lit && q.get('lit') !== '0') return null;
    if (keys.length !== 5 + Number(hasUpper) + Number(!lit) ||
        !/^[0-3]$/.test(view) || !validMethod(file, method)) return null;
    const cells = unpack(q.get('layout'));
    const upper = hasUpper ? unpack(q.get('upper')) : empty();
    if (!cells || !upper || (hasUpper && !upper.some(occupied))) return null;
    return {file, piece, cells, upper, view: Number(view), method, lit};
  }

  function materials(file, piece, cells, method, upper = empty()) {
    if (!valid(file, piece, cells, method, upper)) return null;
    const counts = new Map();
    for (const layer of [cells, upper]) {
      for (const id of layer) if (occupied(id)) counts.set(id, (counts.get(id) || 0) + 1);
    }
    if (!counts.size) return null;
    const url = link('/workshop/', file, piece);
    const entries = [...counts].map(([id, n]) => numbers.get(id) + 'x' + n);
    url.searchParams.set('list', 'v1.' + entries.join('.'));
    url.searchParams.set('method', method);
    url.hash = 'materials';
    return url;
  }

  return {encode, decode, materials};
};
