// Read only the ZIP index and the root manifest. No paths are extracted to disk.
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

  // Reject root aliases. A normal nested manifest belongs to another component.
  function looksLikeRoot(path) {
    const stack = [];
    for (const item of path.replace(/\\/g, '/').split('/')) {
      if (item === '..') stack.pop();
      else if (item && item !== '.') stack.push(item);
    }
    return stack.length === 1 && stack[0].toLowerCase().replace(/[. ]+$/, '') === root;
  }
  function extras(v, start, length, path, decoder) {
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
      }
      start += n;
    }
  }

  async function directory(file, decoder) {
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
    return {...entry, boundary};
  }

  async function inflate(blob, size) {
    let stream;
    try {
      stream = new DecompressionStream('deflate-raw');
    } catch {
      throw new PackError('This browser cannot decompress this ZIP.' + fallback);
    }
    const reader = blob.stream().pipeThrough(stream).getReader();
    const data = new Uint8Array(size);
    let written = 0;
    try {
      while (true) {
        const {value, done} = await reader.read();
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

  async function manifest(file) {
    // The target name is ASCII. Unrelated names can use legacy ZIP encodings.
    const decoder = new TextDecoder('windows-1252');
    const {flags, method, packed, plain, local, crc, boundary} = await directory(file, decoder);
    const h = await part(file, local, 30);
    check(u32(h, 0) === 0x04034b50 && u16(h, 6) === flags && u16(h, 8) === method);
    const n = u16(h, 26), extra = u16(h, 28);
    const start = local + 30 + n + extra, end = start + packed;
    check(n === root.length && end <= boundary);
    const names = await part(file, local + 30, n + extra);
    check(decoder.decode(bytes(names, 0, n)) === root);
    extras(names, n, extra, root, decoder);
    const fields = [crc, packed, plain];
    const matches = (v, p) => fields.every((x, i) => u32(v, p + i * 4) === x);
    if (flags & 8) {
      check(fields.every((x, i) => [0, x].includes(u32(h, 14 + i * 4))));
      const desc = await part(file, end, Math.min(16, boundary - end));
      check(desc.byteLength >= 12 && (matches(desc, 0) ||
        (desc.byteLength === 16 && u32(desc, 0) === 0x08074b50 && matches(desc, 4))));
    } else check(matches(h, 14));
    check(method === 8 || packed === plain);
    const data = method === 8 ? await inflate(file.slice(start, end), plain) :
      bytes(await part(file, start, packed), 0, plain);
    check(crc32(data) === crc);
    return data;
  }

  window.readPackManifest = async file => {
    try {
      const ext = typeof file?.name === 'string' && /\.(zip|json)$/i.exec(file.name);
      check(ext, 'Choose a CurseForge ZIP or a manifest.json file.');
      let data;
      if (ext[1].toLowerCase() === 'json') {
        check(file.size <= limit, 'Choose a manifest.json up to 2 MiB.');
        data = bytes(await part(file, 0, file.size), 0, file.size);
      } else data = await manifest(file);
      try {
        return new TextDecoder('utf-8', {fatal:true}).decode(data);
      } catch {
        throw new PackError('The manifest must be saved as UTF-8 JSON.');
      }
    } catch (error) {
      if (error instanceof PackError) throw error;
      throw new PackError('Could not read the file. Try a fresh CurseForge export or use manifest.json.');
    }
  };
})();
