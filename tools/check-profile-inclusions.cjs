// Public, in-memory fixtures. Run from any working directory using Node 24.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const {crc32,deflateRawSync} = require('node:zlib');
const source = fs.readFileSync(path.resolve(__dirname,
  path.basename(__dirname) === 'tools' ? '../assets/profile-archive.js' : 'profile-archive.js'),'utf8');
function reader(webcrypto = crypto.webcrypto, inflate = DecompressionStream) {
  const window = Object.defineProperty({},'crypto',{value:webcrypto});
  vm.runInNewContext(source,{window,TextDecoder,TransformStream,DecompressionStream:inflate});
  assert.deepEqual(Object.keys(window), ['readPackManifest']);
  return window.readPackManifest;
}
const root = 'manifest.json';
const text = '{"name":"Café ☕","files":[],"overrides":"overrides"}';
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

const jar = 'overrides/mods/private.jar';
const binary = Buffer.from('sample binary fixture');
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
const pins = {123:[binary.length,digest(binary)]};
const body = {name:jar,data:binary};
const app = reader();
const n = 1024*1024;
const simple = records => file(zip([{}, ...records]));
const folder = overrides => JSON.stringify({files:[],overrides});
const object = value => JSON.parse(JSON.stringify(value));
let count = 0;
async function expect(input, ids = [], skipped = 0, options = {}) {
  const {zip:trueZip=true,inspected=true,manifest=text,read=app,lookup=pins} = options;
  assert.equal(await read(input),manifest);
  const result = await read.inspect(input, lookup);
  assert.deepEqual(object(result), {
    text:manifest,zip:trueZip,inspected,included:ids.map(id => id === 123 && options.suffix ? {id, nameIssue:'suffix'} : {id}),skipped
  });
  assert.doesNotMatch(JSON.stringify(result),/private\.jar|private-example|sample binary fixture/);
  ++count;
}
// Check the ZIP and installer together. Test bytes stand in for the
// catalog release to exercise the exact digest and manifest paths.
async function names() {
  const site = path.resolve(__dirname, '..');
  const {analyzeProfile} = require(path.join(site, 'assets/install.js'));
  const html = fs.readFileSync(path.join(site, 'install/index.html'), 'utf8');
  const data = JSON.parse(html.split('id="plan-data">')[1].split('</script>')[0]);
  const api = 8786256, hearth = 9972681, core = 9854564, hud = 9861382;
  const entry = (fileID, required = true) => ({
    fileID, required, projectID:data.ownerByFile[fileID] || data.libraries[fileID].project
  });
  const overrides = 'Test 3.2/files';
  let cases = 0;
  async function inspect(rows, more = [], id = api) {
    const manifest = JSON.stringify({manifestVersion:1, manifestType:'minecraftModpack', overrides,
      minecraft:{version:'1.21.1',modLoaders:[{id:'fabric-0.19.5',primary:true}]},
      files:[entry(hearth), entry(core), ...more]});
    const members = rows.map(([name, attr, data = binary]) => ({name:overrides+'/mods/'+name, attr, data}));
    const input = file(zip([{data:manifest}, ...members]));
    const scan = await app.inspect(input, {[id]:pins[123]});
    assert.doesNotMatch(JSON.stringify(scan),/private|\.jar|sample binary fixture/i);
    assert.equal(scan.skipped,0);
    const result = analyzeProfile(scan.text, data, scan);
    assert.doesNotMatch(JSON.stringify(result.issues),/private|sample binary fixture/i);
    ++cases;
    return result;
  }
  for (const [name, attr, reason] of [['.private.jar',0,/hidden/], ['private.JAR',0,/lowercase/],
      ['private.jar',2,/hidden/], ['.private.jAr',0,/hidden.*lowercase/]]) {
    const result = await inspect([[name,attr]]);
    assert.ok(result.plan);
    assert.ok(!result.bundled.has(api));
    assert.deepEqual(result.dependencyIssues.map(w=>w.id),[api]);
    assert.match(result.issues.find(s=>s.includes('Fabric API') && s.includes('File #'+api)),reason);
    assert.ok(result.dependencyIssues[0].text.includes('usable bundled'));
  }
  const visible = ['private.jar'], hidden = ['.private.jar'];
  const good = await inspect([visible]);
  assert.ok(good.bundled.has(api));
  assert.deepEqual(good.issues, []);
  for (const rows of [[visible,hidden],[hidden,visible]]) {
    const r = await inspect(rows);
    assert.ok(r.plan && r.bundled.has(api));
    assert.deepEqual(r.dependencyIssues, []);
    assert.match(r.issues.join(' '),/Keep just the active copy/);
  }
  const optional = await inspect([hidden], [entry(api,false)]);
  assert.ok(!optional.found.find(f=>f.id===api).required);
  assert.match(optional.dependencyIssues[0].text,/optional/);
  const declared = await inspect([hidden],[entry(api)]);
  assert.ok(declared.plan && !declared.dependencyIssues.length);
  assert.match(declared.issues.join(' '),/Keep just the active copy/);
  const other = await inspect([['.private.jar',0,'unknown']]);
  assert.equal(other.unknown,1);
  assert.deepEqual(other.dependencyIssues,[]);
  const disabled = await inspect([['private.jar.disabled']]);
  assert.deepEqual(disabled.dependencyIssues.map(w=>w.id),[api]);
  const client = await inspect([hidden],[entry(api)],hud);
  assert.equal(client.extra.length,0);
  assert.ok(client.issues.some(s=>s.includes('File #'+hud)));
  return cases;
}
async function main() {
  await expect(file('\uFEFF'+text,'client.json'),[],0,{zip:false,inspected:false});
  await expect(simple([]));
  for (const method of [0,8]) for (const descriptor of [null,'signed','unsigned'])
    await expect(file(zip([{...body,method,descriptor},{descriptor:'signed'}],{reverse:true})),[123]);
  for (const name of [jar,jar.replace('.jar','.JAR'),jar.replace('private','Café')])
    await expect(simple([{...body,name}]),[123],0,{suffix:name.endsWith('.JAR')});
  const overrides = 'Test 3.2/files';
  const manifest = folder(overrides);
  await expect(file(zip([{data:manifest},body,{...body,name:overrides+'/mods/test.jar'}])),[123],0,{manifest});
  await expect(file(zip([{data:'{}'},body])),[123],0,{manifest:'{}'});
  for (const value of ['','.',null,'..','/root','a//b','./folder','folder/../folder','a\\b','.. ','C:','xx.'])
    await expect(file(zip([{data:folder(value)},body])),[],0,{inspected:false,manifest:folder(value)});
  await expect(simple(['mods/foo.jar','overrides/mods/subdir/hidden.jar','other/mods/hidden.jar',
      'overrides/mods/b.jar.disabled','overrides/config/unrelated.jar','overrides/mods/not-a-jar.zip',
      'overrides/mods/1.21/inner.jar'].map(name=>({...body,name}))));
  await expect(simple([body,{...body,name:'overrides/mods/renamed.jar'}]),[123,123]);
  await expect(simple([{...body,data:Buffer.alloc(binary.length)}]),[null]);
  await expect(simple([body]),[],1,{lookup:{...pins,234:pins[123]}});
  await expect(simple([body]),[],1,{read:reader(null)});
  await expect(file(zip([{method:0},body])),[],1,{read:reader(crypto.webcrypto,null)});
  for (const fields of [
      {method:12},{attr:0xa0000000},{attr:0x40000000},{attr:0x10},{localFlags:0},
      {flags:32},{localName:'overrides/mods/unknown.jar'},{crc:0},{method:0,plainSize:20},
      {localMethod:0},{descriptor:'unsigned',badDescriptor:true},{packed:Buffer.from([7])},
      {extra:extra(0x7075,join(Buffer.alloc(5),Buffer.from('other')))},
      {data:Buffer.alloc(80000),plainSize:binary.length}])
    await expect(simple([{...body,...fields}]),[],1);
  // Treat ambiguous paths as skipped even if the other central entry is canonical.
  for (const name of [jar,'OVERRIDES/mods/private.jar','./'+jar,'/'+jar,jar.replaceAll('/','\\'),
      'overrides/mods/temp/../private.jar','overrides//mods/private.jar',jar+'.',jar+' '])
    await expect(simple([body,{...body,name}]),[],2);
  await expect(simple([body,{...body,name:'extra',extra:extra(0x7075,join(Buffer.alloc(5),Buffer.from(jar)))}]),[],2);
  // No digest or inflation for a size miss, or for a nested unrelated ZIP.
  const calls = [];
  const webcrypto = {subtle:{async digest(...args){
    calls.push(args[1].byteLength);
    return crypto.webcrypto.subtle.digest(...args);
  }}};
  const guarded = reader(webcrypto);
  await expect(simple([{...body,data:'small',packed:Buffer.from([7])},
    {name:'other/nested.zip',data:zip([{},body])}]),[null],0,{read:guarded});
  assert.deepEqual(calls,[]);
  await expect(simple(Array.from({length:65},(_,i)=>({...body,name:'overrides/mods/'+i+'.jar'}))),
    Array(64).fill(123),1,{read:guarded});
  assert.equal(calls.length,64);
  // Count failed attempts against the budgets as well. Bad deflate data keeps
  // this control cheap. The last, valid small JAR otherwise matches exactly.
  const entry = i=>({...body,name:'overrides/mods/big'+i+'.jar',packed:Buffer.from([7]),plainSize:16*n});
  const lookup = {...pins,222:[16*n,'00'.repeat(32)]};
  await expect(simple([{...entry(1),plainSize:16*n+1}]),[],1);
  await expect(simple([entry(1),entry(2),entry(3),entry(4),body]),[],5,{lookup,read:guarded});
  assert.equal(calls.length,64);
  // Four malformed streams reserve the entire compressed budget.
  // The final valid JAR must be skipped when no budget remains.
  const packed = Buffer.alloc(16*n,7);
  const big = i=>({...body,name:'overrides/mods/big'+i+'.jar',packed});
  await expect(simple([big(1),big(2),big(3),big(4),body]),[],5,{read:guarded});
  assert.equal(calls.length,64);
  // A raw DEFLATE stream can span several input chunks.
  const large = Buffer.alloc(250000, 99);
  const chunks = [];
  class MeasuringInflater {
    constructor(format) {
      const probe = new TransformStream({transform(chunk, controller) {
        chunks.push(chunk.length);
        controller.enqueue(chunk);
      }});
      this.writable = probe.writable;
      this.readable = probe.readable.pipeThrough(new DecompressionStream(format));
    }
  }
  await expect(simple([{...body,data:large,packed:deflateRawSync(large,{level:0})}]),[55],0,
    {read:reader(crypto.webcrypto, MeasuringInflater),lookup:{55:[large.length,digest(large)]}});
  assert(chunks.length > 10 && chunks.every(size=>size<=16384));
  const mixed = simple([body,{...body,name:'overrides/mods/other.jar',crc:15}]);
  await expect(mixed,[123],1,{read:guarded});
  assert.equal(calls.length,65);
  let current = true;
  const cancel = reader({subtle:{async digest(...args){
    current = false;
    return crypto.webcrypto.subtle.digest(...args);
  }}});
  await assert.rejects(() => cancel.inspect(mixed,pins,()=>current),/selection changed/);
  await assert.rejects(() => app.inspect(mixed,pins,()=>false),/selection changed/);
  for (const input of [file(zip([{crc:0},body])),file(zip([body])),file(zip([{},{}])),file('secret','secret.jar')])
    await assert.rejects(() => app.inspect(input,pins),err =>{
      assert.doesNotMatch(err.message,/private|secret/);
      return true;
    });
  console.log(JSON.stringify({scans:count,cancellations:2,invalid:4,names:await names()}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
