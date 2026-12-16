// Public, offline fixtures. Run with Node 24 from any working directory.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {crc32, deflateRawSync} = require('node:zlib');

const src = path.resolve(__dirname, path.basename(__dirname) === 'tools'
  ? '../assets/profile-archive.js' : 'profile-archive.js');
function reader(inflate) {
  const window = {};
  vm.runInNewContext(fs.readFileSync(src, 'utf8'), {window, TextDecoder, DecompressionStream:inflate});
  assert.deepEqual(Object.keys(window), ['readPackManifest']);
  return window.readPackManifest;
}
const read = reader(DecompressionStream);
const root = 'manifest.json';
const text = '{"name":"Café ☕","files":[]}';
const file = (data, name = 'private-example.zip') => new File([data], name);
const u16 = n => Buffer.from([n, n >>> 8]);
const u32 = n => Buffer.concat([u16(n), u16(n >>> 16)]);
const join = (...args) => Buffer.concat(args);
const extra = (tag, b) => join(u16(tag), u16(b.length), b);

// Classic ZIP with optional data descriptors, central comments and independently
// adjustable local fields. Bad records are generated in memory only.
function zip(records, options = {}) {
  const data = [], directory = [];
  let pos = 0;
  for (const r of records) {
    const name = Buffer.from(r.name ?? root), local = Buffer.from(r.localName ?? name);
    const plain = Buffer.from(r.data ?? text), method = r.method ?? 8;
    const packed = r.packed ?? (method === 8 ? deflateRawSync(plain) : plain);
    const flags = r.flags ?? (0x800 | (r.descriptor ? 8 : 0));
    const sizes = join(u32(r.crc ?? crc32(plain)), u32(r.packedSize ?? packed.length),
      u32(r.plainSize ?? plain.length));
    const ext = r.extra || Buffer.alloc(0), c = Buffer.from(r.comment || '');
    const h = join(u32(0x04034b50), u16(20), u16(r.localFlags ?? flags),
      u16(r.localMethod ?? method), u32(0), r.descriptor ? Buffer.alloc(12) : sizes,
      u16(local.length), u16(ext.length), local, ext);
    const d = !r.descriptor ? Buffer.alloc(0) : join(r.descriptor === 'signed'
      ? u32(0x08074b50) : Buffer.alloc(0), r.badDescriptor ? Buffer.alloc(12) : sizes);
    data.push(h, packed, d);
    directory.push(join(u32(0x02014b50), u16(20), u16(20), u16(flags), u16(method),
      u32(0), sizes, u16(name.length), u16(ext.length), u16(c.length), u16(r.disk || 0),
      u16(0), u32(r.attr || 0), u32(r.offset ?? pos), name, ext, c));
    pos += h.length + packed.length + d.length;
  }
  if (options.reverse) directory.reverse();
  const index = Buffer.concat(directory), count = options.count ?? records.length;
  const comment = Buffer.from(options.comment || '');
  const end = join(u32(0x06054b50), u16(options.disk || 0), u16(0), u16(count),
    u16(count), u32(options.size ?? index.length), u32(options.offset ?? pos), u16(comment.length));
  return join(...data, index, end, comment);
}

async function main() {
  let accepted = 0, rejected = 0;
  async function good(input, output = text, fn = read) {
    assert.equal(await fn(input), output);
    ++accepted;
  }
  async function bad(input, fn = read) {
    await assert.rejects(() => fn(input), err => {
      assert.match(err.message, /ZIP|manifest|UTF-8|CurseForge/);
      assert.doesNotMatch(err.message, /private-example|secret|[A-Z]:\\/);
      return true;
    });
    ++rejected;
  }
  await good(file('\ufeff'+text, 'manifest.JSON'));
  await good(file(zip([{}]), 'PACK.ZIP'));
  await good(file(zip([{method:0, flags:0}])), text, reader(undefined));
  await good(file(zip([{descriptor:'signed', comment:'entry', flags:0x80a}])));
  await good(file(zip([{descriptor:'unsigned', method:0}])));
  await good(file(zip([{name:'overrides/'}, {name:'mods/manifest.json', data:'other'},
    {extra:extra(0x5455, Buffer.alloc(5))}, {name:'overrides/ß.json', data:'other'}],
    {reverse:true, comment:Buffer.alloc(65535, 42)})));
  await good(file(zip([{extra:extra(0x7075, join(Buffer.alloc(5), Buffer.from(root)))}])));
  await good(file(zip([{data:'a'.repeat(2097152)}])), 'a'.repeat(2097152));

  // The unselected bytes are large, intentionally invalid deflate data.
  const huge = file(zip([{descriptor:'signed'}, {name:'overrides/large.bin',packed:Buffer.alloc(5000000)}]));
  let sliced = 0;
  const limited = {size:huge.size, name:huge.name, slice(a,b) {
    sliced += b-a;
    assert.ok(a >= 0 && b <= huge.size && a <= b && sliced < 70000);
    return huge.slice(a,b);
  }};
  await good(limited);

  for (const name of [root, './manifest.json', 'MANIFEST.JSON', '/manifest.json',
      'overrides/../manifest.json', '.\\manifest.json', 'manifest.json.']) {
    await bad(file(zip([{}, {name}])));
  }
  for (const mutation of [
    {flags:1}, {flags:64}, {flags:0x2000}, {flags:32}, {disk:1}, {method:12},
    {localName:'secret__.json'}, {localMethod:0}, {localFlags:0}, {attr:0xa0000000},
    {data:Buffer.from([0xc3,0x28])}, {descriptor:'signed', badDescriptor:true},
    {descriptor:'unsigned', badDescriptor:true}, {crc:0}, {method:0, plainSize:1},
    {plainSize:40}, {plainSize:0xffffffff}, {packedSize:0xffffffff}, {offset:0xffffffff},
    {plainSize:2097153}, {packed:Buffer.alloc(2200000)}, {packed:Buffer.from([7])},
    {extra:extra(1, Buffer.alloc(8))}, {extra:Buffer.from([3])},
    {extra:extra(0x7075, join(Buffer.alloc(5), Buffer.from('secret.json')))},
    {data:'a'.repeat(3000000),plainSize:8}
  ]) await bad(file(zip([mutation])));
  for (const options of [{disk:1},{count:65535},{count:0},{count:2},{size:0xffffffff},{offset:0}]) {
    await bad(file(zip([{}], options)));
  }
  for (const blob of [zip([]), zip([{name:'mods/manifest.json'}]), zip([{}, {name:'other',offset:0}]),
      zip([{}]).subarray(0,-1), Buffer.alloc(22), Buffer.alloc(3)]) await bad(file(blob));
  await bad(file('secret.jar', 'secret.jar'));
  await bad(file(Buffer.alloc(2097153), root));
  await bad(file(Buffer.from([255]), root));
  await bad(file(zip([{}])), reader(undefined));
  await bad({name:'secret.zip',size:120,slice() {throw Error('secret location');}});
  assert.equal(accepted, 9);
  console.log(JSON.stringify({accepted, rejected, slicedBytes:sliced, archiveBytes:huge.size}));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
