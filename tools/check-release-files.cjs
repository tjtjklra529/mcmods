// From the site root run node tools/check-release-files.cjs with jsdom available.
// Optional second argument points to an independent local file inventory, outside the site.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {webcrypto,createHash} = require('node:crypto');
const {JSDOM, VirtualConsole} = require(process.env.MCMODS_JSDOM || 'jsdom');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const read = f => fs.readFileSync(path.join(root,f),'utf8');
const inventory = process.argv[3] && JSON.parse(fs.readFileSync(process.argv[3],'utf8')).files;
const {projects} = JSON.parse(read('catalog.json'));
const releases = new Map(projects.flatMap(p => p.files.map(f => [String(f.id),f])));
const hashes = JSON.parse(read('tools/release-digests.json'));
const code = read('assets/release-check.js');
const seen = new Set(), errors = [];
let entries = 0, matched = 0, pages = 0, rejected = 0, actual = 0;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const wait = () => new Promise(resolve => setImmediate(resolve));
async function run(file) {
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', e => errors.push(e.message));
  const {window:w} = new JSDOM(read(file),{runScripts:'outside-only',virtualConsole});
  const d = w.document;
  try {
    let copied = '';
    Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async text=>{copied=text;}}});
    Object.defineProperty(w.crypto,'subtle',{value:webcrypto.subtle});
    w.File.prototype.arrayBuffer = async function(){throw Error('Missing fixture');};
    w.eval(code);
    const all = d.querySelectorAll('.file details:has(.release-check)');
    assert(all.length);
    assert.equal(d.querySelectorAll('.release-check').length,all.length);
    assert.equal(d.querySelectorAll('script[src^="/assets/release-check.js?v="]').length,1);
    for(const details of all) {
      const row = details.closest('.file');
      const id = row.id.replace(/^file-/,'');
      const f = releases.get(id);
      assert(f, row.id);
      const box = details.querySelector('.release-check');
      const digest = box.querySelector('code').textContent;
      assert.equal(digest,hashes[id]);
      assert.equal(+box.dataset.bytes,f.bytes);
      assert(details.textContent.includes(f.filename));
      assert(Array.from(row.querySelectorAll('a')).some(a=>a.getAttribute('href')===f.downloadUrl),id);
      details.open = true;
      details.dispatchEvent(new w.Event('toggle'));
      details.dispatchEvent(new w.Event('toggle'));
      const [select,copy] = box.querySelectorAll('button');
      assert.equal(box.querySelectorAll('button').length,2);
      copied = '';
      copy.click();
      assert.equal(copied,digest);
      const input=box.querySelector('input');
      const status=box.querySelector('p[role="status"]');
      const feed = async fixture => {
        Object.defineProperty(input,'files',{value:[fixture],configurable:true});
        input.dispatchEvent(new w.Event('change'));
        while(select.disabled) await wait();
        return status.dataset.outcome;
      };
      let touched=false;
      assert.equal(await feed({size:f.bytes+1,arrayBuffer:()=>{touched=true;}}),'different');
      assert(!touched);
      rejected++;
      if(inventory && !seen.has(id)) {
        const original = fs.readFileSync(inventory[id].local);
        assert.equal(original.length,f.bytes);
        assert.equal(digest,sha(original));
        const send=bytes=>feed({size:bytes.length,arrayBuffer:async()=>bytes});
        assert.equal(await send(original),'match');
        matched++;
        actual+=original.length;
        original[0]^=1;
        assert.equal(await send(original),'different');
        rejected++;
        if (matched===1) {
          assert.equal(await feed({size:f.bytes,arrayBuffer:async()=>{throw Error('unreadable');}}),'different');
          assert(status.textContent.includes('Could not read'));
          w.navigator.clipboard.writeText=async()=>{throw Error('unavailable');};
          copy.click();
          await wait();
          assert(box.textContent.includes('manually'));
          w.navigator.clipboard.writeText=async text=>{copied=text;};
        }
      }
      seen.add(id);
      entries++;
    }
    pages++;
  } finally {w.close();}
}
async function main(){
  for(const p of projects) await run('projects/'+p.slug+'/index.html');
  for(const folder of ['server-plugins','resource-packs','collections']) await run(folder+'/index.html');
  assert.equal(releases.size,seen.size);
  assert.deepEqual(errors,[]);
  if(inventory) assert.equal(matched,releases.size);
  console.log(JSON.stringify({pages,entries,distinct:seen.size,matched,rejected,actual,errors}));
}
main().catch(e=>{console.error(e);process.exitCode=1;});
