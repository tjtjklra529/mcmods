/* Read-only Java Edition NBT and Anvil reader for the Carry & Quarry upgrade check. */
;(() => {
  'use strict';
  const MiB = 1024 * 1024;
  const SECTOR = 4096;
  // Keep the distinction between an empty list of compounds and a numeric
  // array, even when both decode to []. Weak sets live only in this worker.
  const nonStackLists = new WeakSet(), unusualStackFields = new WeakSet();
  const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  class Invalid extends Error {}
  function check(condition, message = 'Malformed or truncated NBT.') {
    if (!condition) throw new Invalid(message);
  }
  function issue(error) {
    return error instanceof Invalid ? error.message : 'Could not read the selected data.';
  }

  // Java writeUTF encodes NUL as two bytes, and non-BMP characters as two
  // three-byte surrogate code units. Fast-path ordinary names through UTF-8.
  function string(bytes) {
    try {
      return utf8.decode(bytes);
    } catch {
      const units = [];
      let i = 0;
      function tail() {
        const part = bytes[i++];
        check((part & 0xc0) === 0x80);
        return part & 63;
      }
      while (i < bytes.length) {
        const a = bytes[i++];
        if (a < 0x80) units.push(a);
        else if ((a & 0xe0) === 0xc0) {
          const u = ((a & 31) << 6) | tail();
          check(u === 0 || u >= 128);
          units.push(u);
        } else {
          check((a & 0xf0) === 0xe0);
          const u = ((a & 15) << 12) | (tail() << 6) | tail();
          check(u >= 2048);
          units.push(u);
        }
      }
      let value = '';
      for (let j = 0; j < units.length; j += 4096) {
        value += String.fromCharCode(...units.slice(j, j + 4096));
      }
      return value;
    }
  }

  function parse(bytes, budget) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    let at = 0;
    let left = 500000;
    function take(n) {
      check(n >= 0 && n <= bytes.length - at);
      const start = at;
      at += n;
      return start;
    }
    function text() {
      const n = view.getUint16(take(2));
      return string(bytes.subarray(take(n), at));
    }
    function read(type, depth) {
      check(depth <= 128, 'NBT depth limit reached.');
      check(--left >= 0 && --budget.tags >= 0, 'NBT tag limit reached.');
      switch (type) {
        case 1: return view.getInt8(take(1));
        case 2: return view.getInt16(take(2));
        case 3: return view.getInt32(take(4));
        case 4: return Number(view.getBigInt64(take(8)));
        case 5: return view.getFloat32(take(4));
        case 6: return view.getFloat64(take(8));
        case 8: return text();
        case 9: {
          const inner = view.getUint8(take(1));
          const n = view.getInt32(take(4));
          check(n >= 0 && inner <= 12 && (inner || !n));
          check(n <= left && n <= budget.tags, 'NBT list limit reached.');
          const list = [];
          if (inner !== 10 && inner !== 0) nonStackLists.add(list);
          for (let i = 0; i < n; i++) list.push(read(inner, depth + 1));
          return list;
        }
        case 10: {
          const obj = Object.create(null);
          for (;;) {
            const inner = view.getUint8(take(1));
            if (!inner) return obj;
            const key = text();
            check(!Object.hasOwn(obj, key), 'Duplicate NBT field.');
            if ((key === 'Slot' || key === 'Count') && inner !== 1) unusualStackFields.add(obj);
            obj[key] = read(inner, depth + 1);
          }
        }
        case 7:
        case 11:
        case 12: {
          // Typed arrays contain no child tags. Preserve short position and
          // ID vectors, but avoid materializing large block and light arrays.
          const n = view.getInt32(take(4));
          check(n >= 0);
          if (n > 256) {
            take(n * (type === 7 ? 1 : type === 11 ? 4 : 8));
            return null;
          }
          const array = [];
          nonStackLists.add(array);
          const inner = type === 7 ? 1 : type === 11 ? 3 : 4;
          for (let i = 0; i < n; i++) array.push(read(inner, depth + 1));
          return array;
        }
        default: throw new Invalid('Unsupported NBT tag.');
      }
    }
    check(view.getUint8(take(1)) === 10, 'Expected an NBT compound.');
    text(); // root name
    const root = read(10, 0);
    check(at === bytes.length, 'Unexpected bytes after the NBT root.');
    return root;
  }

  async function load(blob, budget) {
    check(blob && blob.size > 0 && blob.size <= 16 * MiB, 'Empty or oversized record.');
    check((budget.input -= blob.size) >= 0, 'Input limit reached.');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    check(bytes.length === blob.size, 'Incomplete file read.');
    return bytes;
  }

  async function decode(data, type, budget) {
    check(type >= 1 && type <= 3, 'Unsupported compression.');
    if (type === 3) {
      check((budget.output -= data.length) >= 0, 'Output limit reached.');
      return parse(data, budget);
    }
    check(typeof DecompressionStream === 'function', 'This browser cannot unpack compressed saves.');
    // Feed small blocks to limit work performed before each output size check.
    let at = 0;
    const source = new ReadableStream({
      pull(controller) {
        if (at >= data.length) return controller.close();
        controller.enqueue(data.subarray(at, at + 8192));
        at += 8192;
      }
    });
    let total = 0;
    const parts = [];
    let reader;
    try {
      reader = source.pipeThrough(new DecompressionStream(type === 1 ? 'gzip' : 'deflate')).getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        total += value.length;
        budget.output -= value.length;
        check(total <= 32 * MiB && budget.output >= 0, 'Output limit reached.');
        parts.push(value);
      }
    } catch (error) {
      if (reader) await reader.cancel().catch(() => {});
      if (error instanceof Invalid) throw error;
      throw new Invalid('Could not decompress the save data.');
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
      bytes.set(part, offset);
      offset += part.length;
    }
    return parse(bytes, budget);
  }

  async function directory(file, budget) {
    const match = /^r\.(-?\d{1,8})\.(-?\d{1,8})\.mca$/i.exec(file.name);
    check(match, 'Expected r.x.z.mca or a .dat file.');
    const x0 = Number(match[1]) * 32;
    const z0 = Number(match[2]) * 32;
    check((x0 | 0) === x0 && (z0 | 0) === z0, 'Region coordinates out of range.');
    check(file.size >= 2 * SECTOR, 'Truncated region header.');
    const header = new DataView((await load(file.slice(0, SECTOR), budget)).buffer);
    const entries = [];
    for (let index = 0; index < 1024; index++) {
      const location = header.getUint32(4 * index);
      if (!location) continue;
      const start = (location >>> 8) * SECTOR;
      const end = start + (location & 255) * SECTOR;
      const coords = { x: x0 + index % 32, z: z0 + Math.floor(index / 32) };
      const invalid = start < 2 * SECTOR || start === end || end > file.size;
      entries.push({ start, end, coords, invalid });
    }
    entries.sort((a, b) => a.start - b.start);
    let last;
    for (const entry of entries) {
      if (last && entry.start < last.end) last.invalid = entry.invalid = true;
      if (!last || last.end < entry.end) last = entry;
    }
    return entries;
  }

  async function chunk(file, entry, budget, getExternal) {
    check(!entry.invalid, 'Invalid or overlapping sector allocation.');
    const record = await load(file.slice(entry.start, entry.end), budget);
    const length = new DataView(record.buffer).getUint32(0);
    const mode = record[4];
    check(length >= 1 && length + 4 <= record.length, 'Invalid chunk length.');
    if (mode & 128) {
      check(length === 1, 'Invalid external chunk marker.');
      const { x, z } = entry.coords;
      const name = 'c.' + x + '.' + z + '.mcc';
      const external = await getExternal(name);
      check(external, 'Missing ' + name + '.');
      return decode(await load(external, budget), mode & 127, budget);
    }
    return decode(record.subarray(5, 4 + length), mode, budget);
  }

  async function readFile(file, onRoot, onIssue, getExternal = () => null) {
    const budget = { input: 512 * MiB, output: 512 * MiB, tags: 32000000 };
    let entries;
    let root;
    try {
      if (/\.dat$/i.test(file.name)) {
        const bytes = await load(file, budget);
        root = await decode(bytes, bytes[0] === 31 && bytes[1] === 139 ? 1 : 3, budget);
      } else {
        entries = await directory(file, budget);
      }
    } catch (error) {
      await onIssue(issue(error));
      return 0;
    }
    // Keep callbacks outside decoder catch blocks so the caller can cancel.
    if (root) {
      await onRoot(root, {});
      return 1;
    }
    if (file.size % SECTOR) await onIssue('Incomplete final region sector.');
    let count = 0;
    for (const entry of entries) {
      if (budget.tags <= 0 || budget.output <= 0 || budget.input <= 0) {
        await onIssue('Region read limit reached. Remaining chunks skipped.');
        break;
      }
      try {
        root = await chunk(file, entry, budget, getExternal);
      } catch (error) {
        const { x, z } = entry.coords;
        await onIssue('Chunk ' + x + ', ' + z + ' — ' + issue(error));
        continue;
      }
      await onRoot(root, entry.coords);
      count++;
    }
    return count;
  }

  globalThis.CarryNBT = Object.freeze({
    readFile,
    isStackList: value => Array.isArray(value) && !nonStackLists.has(value),
    unusualStackFields: value => unusualStackFields.has(value)
  });
})();
