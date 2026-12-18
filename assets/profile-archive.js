// Read the root manifest and, on request, identify direct mod overrides in memory.
(() => {
  'use strict';
  const limit = 2 * 1024 * 1024;
  const root = 'manifest.json';
  const fallback = ' Choose the extracted manifest.json instead.';
  class PackError extends Error {}
  function check(ok, message = 'This ZIP is damaged or unsupported.' + fallback) {
    if (!ok) throw new PackError(message);
  }
  const u16 = (v, i) => v.getUint16(i, true);
  const u32 = (v, i) => v.getUint32(i, true);
  const bytes = (v, i, n) => new Uint8Array(v.buffer, v.byteOffset + i, n);

  async function part(file, start, n) {
    check(start >= 0 && n >= 0 && start + n <= file.size);
    const v = new DataView(await file.slice(start, start + n).arrayBuffer());
    check(v.byteLength === n);
    return v;
  }

  const table = Uint32Array.from({length: 256}, (_, x) => {
    for (let k = 0; k < 8; ++k) x = (x >>> 1) ^ ((x & 1) ? 0xedb88320 : 0);
    return x;
  });
  function crc32(data) {
    let c = -1;
    for (const b of data) c = (c >>> 8) ^ table[(c ^ b) & 255];
    return (c ^ -1) >>> 0;
  }

  function stripSuffix(part) {
    let n = part.length;
    while (n && (part[n-1] === '.' || part[n-1] === ' ')) --n;
    return part.slice(0, n);
  }

  // Reject root aliases. A normal nested manifest belongs to another component.
  function looksLikeRoot(path) {
    const stack = [];
    for (const item of path.replace(/\\/g, '/').split('/')) {
      if (item === '..') stack.pop();
      else if (item && item !== '.') stack.push(item);
    }
    return stack.length === 1 && stripSuffix(stack[0]).toLowerCase() === root;
  }
  function extras(v, start, length, path, decoder, aliases) {
    const end = start + length;
    while (start < end) {
      check(start + 4 <= end);
      const id = u16(v, start), n = u16(v, start + 2);
      start += 4;
      check(start + n <= end && id !== 1); // ZIP64
      if (id === 0x7075) { // Info-ZIP Unicode path
        check(n >= 5);
        const alt = decoder.decode(bytes(v, start + 5, n - 5));
        check((path !== root && !looksLikeRoot(alt)) || path === alt);
        if (aliases && path !== alt) aliases.push(alt);
      }
      start += n;
    }
  }

  async function directory(file, decoder, index) {
    check(file.size >= 22 && file.size < 0xffffffff);
    const length = Math.min(file.size, 65535 + 22);
    const tail = await part(file, file.size - length, length);
    let at = -1;
    for (let p = length - 22; p >= 0; --p) {
      if (u32(tail, p) === 0x06054b50 && p + 22 + u16(tail, p + 20) === length) {
        check(at === -1);
        at = p;
      }
    }
    check(at >= 0);
    const count = u16(tail, at + 10), size = u32(tail, at + 12), offset = u32(tail, at + 16);
    check(!u32(tail, at + 4) && u16(tail, at + 8) === count && count < 0xffff);
    check(size <= 8 * 1024 * 1024 && offset + size === file.size - length + at);
    const dir = await part(file, offset, size);
    const offsets = new Set();
    let entry, p = 0;
    for (let i = 0; i < count; ++i) {
      check(p + 46 <= size && u32(dir, p) === 0x02014b50);
      const flags = u16(dir, p + 8), method = u16(dir, p + 10);
      const packed = u32(dir, p + 20), plain = u32(dir, p + 24);
      const n = u16(dir, p + 28), extra = u16(dir, p + 30);
      const next = p + 46 + n + extra + u16(dir, p + 32);
      const local = u32(dir, p + 42);
      check(next <= size && n && !u16(dir, p + 34) && !(flags & 0x2041));
      check(plain !== 0xffffffff && local + 30 + n + packed <= offset && !offsets.has(local));
      offsets.add(local);
      const name = decoder.decode(bytes(dir, p + 46, n));
      check(!name.includes('\0'));
      extras(dir, p + 46 + n, extra, name, decoder);
      if (looksLikeRoot(name)) {
        check(name === root && !entry, 'Use a ZIP with exactly one manifest.json at the top level.' + fallback);
        const attributes = u32(dir, p + 38);
        check(!(attributes & 16) && ![4, 10].includes(attributes >>> 28));
        check((method === 0 || method === 8) && !(flags & ~(method === 8 ? 0x80e : 0x808)));
        check(plain <= limit && packed <= limit + 65536, 'The manifest is too large. Choose a manifest.json up to 2 MiB.');
        entry = {flags, method, packed, plain, local, crc: u32(dir, p + 16)};
      }
      p = next;
    }
    check(p === size);
    check(entry, 'No manifest.json was found at the top level. Choose a CurseForge client export or manifest.json.');
    let boundary = offset;
    for (const local of offsets) if (local > entry.local) boundary = Math.min(boundary, local);
    if (index) Object.assign(index, {dir, offsets, offset});
    return {...entry, boundary};
  }

  async function inflate(blob, size, current) {
    let stream;
    try {
      stream = new DecompressionStream('deflate-raw');
    } catch {
      throw new PackError('This browser cannot decompress this ZIP.' + fallback);
    }
    // Limit the input given to a native decompressor between output checks.
    // Blob stream chunk sizes differ across browsers.
    let input = blob.stream();
    if (typeof TransformStream === 'function') {
      input = input.pipeThrough(new TransformStream({
        transform(chunk, controller) {
          const step = 16384;
          for (let i = 0; i < chunk.length; i += step) controller.enqueue(chunk.subarray(i, i + step));
        }
      }));
    }
    const reader = input.pipeThrough(stream).getReader();
    const data = new Uint8Array(size);
    let written = 0;
    try {
      while (true) {
        const {value, done} = await reader.read();
        if (current) active(current);
        if (done) break;
        check(written + value.length <= size);
        data.set(value, written);
        written += value.length;
      }
      check(written === size);
      return data;
    } catch (error) {
      await reader.cancel().catch(() => {});
      throw error;
    } finally {
      reader.releaseLock();
    }
  }

  async function member(file, entry, decoder, expected, current, headerOnly) {
    const {flags, method, packed, plain, local, crc, boundary} = entry;
    const h = await part(file, local, 30);
    check(u32(h, 0) === 0x04034b50 && u16(h, 6) === flags && u16(h, 8) === method);
    const n = u16(h, 26), extra = u16(h, 28);
    const start = local + 30 + n + extra, end = start + packed;
    check(n === (expected ? expected.length : root.length) && end <= boundary);
    const names = await part(file, local + 30, n + extra);
    const path = decoder.decode(bytes(names, 0, n));
    check(expected ? expected.every((b, i) => names.getUint8(i) === b) : path === root);
    const aliases = [];
    extras(names, n, extra, path, decoder, aliases);
    check(!aliases.length);
    const fields = [crc, packed, plain];
    const matches = (v, p) => fields.every((x, i) => u32(v, p + i * 4) === x);
    if (flags & 8) {
      check(fields.every((x, i) => [0, x].includes(u32(h, 14 + i * 4))));
      const desc = await part(file, end, Math.min(16, boundary - end));
      check(desc.byteLength >= 12 && (matches(desc, 0) ||
        (desc.byteLength === 16 && u32(desc, 0) === 0x08074b50 && matches(desc, 4))));
    } else check(matches(h, 14));
    check(method === 8 || packed === plain);
    if (headerOnly) return;
    if (current) active(current);
    const data = method === 8 ? await inflate(file.slice(start, end), plain, current) :
      bytes(await part(file, start, packed), 0, plain);
    check(crc32(data) === crc);
    return data;
  }

  async function read(file, index) {
    try {
      const ext = typeof file?.name === 'string' && /\.(zip|json)$/i.exec(file.name);
      check(ext, 'Choose a CurseForge ZIP or a manifest.json file.');
      let data;
      if (ext[1].toLowerCase() === 'json') {
        check(file.size <= limit, 'Choose a manifest.json up to 2 MiB.');
        data = bytes(await part(file, 0, file.size), 0, file.size);
      } else {
        const decoder = new TextDecoder('windows-1252');
        data = await member(file, await directory(file, decoder, index), decoder);
      }
      try {
        return new TextDecoder('utf-8', {fatal:true}).decode(data);
      } catch {
        throw new PackError('The manifest must be saved as UTF-8 JSON.');
      }
    } catch (error) {
      if (error instanceof PackError) throw error;
      throw new PackError('Could not read the file. Try a fresh CurseForge export or use manifest.json.');
    }
  }

  const MiB = 1024 * 1024;
  const maxJars = 64, maxJar = 16 * MiB, maxTotal = 64 * MiB;
  function active(current) {
    check(current(), 'This selection changed. Choose the export again.');
  }

  // Reject ambiguous folders. The manifest may name a custom relative directory.
  function overrideFolder(text) {
    let pack;
    try { pack = JSON.parse(text); } catch { return; }
    if (!pack || typeof pack !== 'object' || Array.isArray(pack)) return;
    const value = Object.hasOwn(pack, 'overrides') ? pack.overrides : 'overrides';
    if (typeof value !== 'string' || value.length > 255 ||
        !value.split('/').every(part => /^[a-zA-Z0-9._ -]+$/.test(part) && !/[. ]$/.test(part))) return;
    return value + '/mods/';
  }

  // Normalize only to catch aliases. Positive matches require the exact folder.
  function jarKey(path, folder) {
    const stack = [];
    for (const part of path.replace(/\\/g, '/').split('/')) {
      if (part === '..') stack.pop();
      else if (part && part !== '.') stack.push(stripSuffix(part));
    }
    const leaf = stack.pop();
    if (stack.join('/').toLowerCase() + '/' !== folder || !/\.jar$/i.test(leaf)) return;
    return leaf.normalize('NFC').toLowerCase();
  }

  function candidates(index, folder, decoder, result) {
    const {dir, offsets, offset} = index;
    const order = [...offsets].sort((a,b) => a-b);
    const boundary = new Map(order.map((pos,i) => [pos,order[i+1] ?? offset]));
    const utf8 = new TextDecoder('utf-8', {fatal:true, ignoreBOM:true});
    const rows = [], seen = new Map(), lower = folder.toLowerCase();
    // directory() already validated the central records. Keep only offsets
    // and collision keys until selection, never include names in the result.
    for (let p = 0; p < dir.byteLength;) {
      const n = u16(dir,p+28), extra = u16(dir,p+30);
      const next = p + 46 + n + extra + u16(dir,p+32);
      const flags = u16(dir,p+8), local = u32(dir,p+42);
      const expected = bytes(dir,p+46,n), raw = decoder.decode(expected);
      let path = raw, valid = true;
      if (flags & 0x800) {
        try { path = utf8.decode(expected); } catch { valid = false; }
      }
      const aliases = [];
      extras(dir,p+46+n,extra,raw,decoder,aliases);
      const keys = new Set([path, ...aliases].map(s => jarKey(s,lower)).filter(Boolean));
      if (keys.size) {
        const method = u16(dir,p+10), attr = u32(dir,p+38);
        const leaf = path.slice(folder.length);
        // Matching bytes alone do not ensure loader discovery. Carry only
        // portable name flags out of this scope, never any path from a pack.
        const hidden = leaf.startsWith('.') || !!(attr & 2);
        const suffix = !leaf.endsWith('.jar');
        const row = {local, boundary:boundary.get(local), flags, method, expected,
          nameIssue:hidden && suffix ? 'both' : hidden ? 'hidden' : suffix ? 'suffix' : null,
          crc:u32(dir,p+16), packed:u32(dir,p+20), plain:u32(dir,p+24),
          valid:valid && !aliases.length && path.startsWith(folder) &&
            /^[^\\/<>:"|?*\x00-\x1f]+\.jar$/i.test(leaf) &&
            !(attr & 16) && [0,8].includes(attr >>> 28) &&
            (method === 0 || method === 8) && !(flags & ~(method === 8 ? 0x80e : 0x808))};
        for (const key of keys) {
          if (seen.has(key)) {
            seen.get(key).valid = false;
            row.valid = false;
          } else if (rows.length < maxJars) seen.set(key,row);
        }
        if (rows.length < maxJars) rows.push(row);
        else ++result.skipped;
      }
      p = next;
    }
    return rows;
  }

  // A size miss rules out every pinned JAR without opening its payload. Hash
  // only bounded candidates. Never try to unpack an embedded JAR itself.
  async function inspect(file, pins = {}, current = () => true) {
    active(current);
    const index = {};
    const text = await read(file,index);
    active(current);
    const result = {text, zip:!!index.dir, inspected:false, included:[], skipped:0};
    const folder = index.dir && overrideFolder(text);
    if (!folder) return result;
    const sizes = new Map();
    for (const [id,[size,hash]] of Object.entries(pins)) {
      if (!sizes.has(size)) sizes.set(size,new Map());
      const hits = sizes.get(size);
      hits.set(hash,hits.has(hash) ? null : Number(id));
    }
    const decoder = new TextDecoder('windows-1252');
    let plain = 0, packed = 0;
    for (const row of candidates(index,folder,decoder,result)) {
      active(current);
      try {
        check(row.valid && row.plain <= maxJar && row.packed <= maxJar + 65536);
        const possible = sizes.get(row.plain);
        if (possible) {
          check(plain + row.plain <= maxTotal && packed + row.packed <= maxTotal);
          plain += row.plain;
          packed += row.packed;
        }
        const data = await member(file,row,decoder,row.expected,current,!possible);
        active(current);
        let id = null;
        if (possible) {
          const hash = new Uint8Array(await window.crypto.subtle.digest('SHA-256',data));
          const hex = Array.from(hash,b => b.toString(16).padStart(2,'0')).join('');
          if (possible.has(hex)) {
            id = possible.get(hex);
            check(Number.isSafeInteger(id) && id > 0);
          }
        }
        result.included.push(id && row.nameIssue ? {id, nameIssue:row.nameIssue} : {id});
      } catch {
        ++result.skipped;
      }
    }
    active(current);
    result.inspected = true;
    return result;
  }

  window.readPackManifest = file => read(file);
  window.readPackManifest.inspect = inspect;
})();
