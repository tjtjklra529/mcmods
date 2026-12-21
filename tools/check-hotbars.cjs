// Static site, synthetic grids and exact JSON comparisons. No user data.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {parse,compare,limit}=require('./hotbars-core.js');
const text=n=>fs.readFileSync(path.resolve(__dirname,'..',n),'utf8').replace(/\r\n/g,'\n');
const html=text('hotbars/index.html');
assert.match(html,/default-src 'none'/);
assert.match(html,/connect-src 'none'/);
assert.doesNotMatch(html,/<script[^>]+src=|<link rel="stylesheet"/);
assert.equal(text('projects/praseodymium/index.html').split('href="/hotbars/"').length,2);
assert.match(text('assets/install.js'),/Compare saved hotbars/);
for(const name of ['core','worker','ui']){
  const src=text('tools/hotbars-'+name+'.js');
  assert(html.includes(src));
  assert.doesNotMatch(src,/\b(fetch|sendBeacon|XMLHttpRequest|WebSocket|localStorage|sessionStorage|indexedDB|innerHTML|outerHTML|insertAdjacentHTML|eval|postForm)\b/);
}
const pins=JSON.parse(text('tools/hotbars.json')), files=JSON.parse(text('catalog.json')).projects.find(x=>x.id===1702292).files;
const hashes=JSON.parse(text('tools/release-digests.json'));
assert.equal(Object.keys(pins).length,14);
for(const f of files) {
  if(f.role==='Primary'){
    assert.deepEqual(pins[f.id],[f.gameVersions[0],hashes[f.id]]);
    assert(html.includes(f.gameVersions[0]));
  } else assert(!pins[f.id]);
}
let checks=0,rejections=0;
const read=x=>parse(Buffer.from(JSON.stringify(x)));
const grid=(air={})=>Array.from({length:9},()=>Array(9).fill(air));
function pair(one,two,expected,i=0){
  const a=grid(),b=grid();
  a[Math.floor(i/9)][i%9]=one;
  b[Math.floor(i/9)][i%9]=two;
  const report=compare(read(a),read(b));
  assert.deepEqual(report.slots.flatMap((s,j)=>s.kind==='same'?[]:[[j,s.kind]]),expected==='same'?[]:[[i,expected]]);
  checks++;
  return report.slots[i];
}
const id='minecraft:stone';
for(const legacy of [true,false]){
  const n=legacy?'Count':'count', data=legacy?'tag':'components';
  const base={id,[n]:11}, empty=legacy?{id:'minecraft:air',Count:0}:{};
  const all=read(grid(empty));
  assert.equal(all.occupied,0);
  assert.equal(compare(all).slots.filter(s=>s.kind==='single' && !s.b).length,81);
  for(let i=0;i<81;i++) {
    pair(base,empty,'lost',i);
    pair(empty,base,'added',i);
    pair(base,{id:'workshop:bricks', [n]:11},'replaced',i);
    pair(base,{...base,[n]:99},'count',i);
    pair(base,{...base,[data]:{foo:[{},'a',null,true]}},'components',i);
    pair({...base,[data]:{a:3,b:4}},{[data]:{b:4,a:3},[n]:11,id},'same',i);
    pair({...base,[data]:{a:[1,2]}},{...base,[data]:{a:[2,1]}},'components',i);
  }
  pair({...base,[data]:{a:[1]}},{...base,[n]:2,[data]:{a:[2]}},'fields');
  const many=Object.fromEntries(Array.from({length:13},(_,i)=>[i,false]));
  const several=pair({id,[data]:{x:many},[n]:2},{id,[data]:{x:{}},[n]:1},'fields');
  assert.equal(several.paths.length,8);
  assert(several.keys.includes(n));
}
pair({id},{id,count:1},'fields');
pair({id},{id},'same');
pair({id:'minecraft:air',Count:0},{},'fields');
assert.equal(pair({id,components:{'x:y':{a:null}}},{id,components:{'x:y':{}}},'components').paths[0],'/components/x:y/a');
function reject(s){
  assert.throws(()=>parse(Buffer.from(s)));
  rejections++;
}
for(const v of [null,1,false,'dirt',[],{id:'bad id'},{id,count:100},{id,count:0},{id,Count:100},{id,count:-1},{id,count:null},
  {id,Count:2,count:2},{id,components:[]},{id,Count:2,components:{}},{id,tag:{}},{id,count:'2'},{id,count:2.5}]){
  const g=grid(); g[1][8]=v; reject(JSON.stringify(g));
}
const empty=JSON.stringify(grid()),stack=JSON.stringify(grid({id,count:1}));
for(const v of ['','[[',empty+' extra',empty.replace('{}','{"a":1,"\\u0061":2}'),stack.replace('1','1e9999'),
  '{"__proto__":{}}',empty.replace('{}','[1,]'),empty.replace('{}','{"id":}'),Buffer.from([0xc3,0x28]),
  ' '.repeat(limit+1),'['.repeat(101)+']'.repeat(101),'['+'1,'.repeat(320001)+'1]']) reject(v);
const large=Buffer.from(empty.padEnd(limit));
assert.equal(parse(large).slots.length,81);
const input=n=>parse(Buffer.from(empty.replace('{}','{"id":"test:a","components":{"x":{"long":'+n+'}}}')));
assert.equal(compare(input('9007199254740992'),input('9007199254740993')).slots[0].kind,'components');
const trick=parse(Buffer.from(empty.replace('{}','{"id":"test:a","components":{"__proto__":{"bad":true}}}')));
assert.equal({}.bad,undefined);
assert(compare(trick).slots[0].a.text.includes('__proto__'));
assert.equal(read(grid({id})).occupied,81);
assert.equal(read(grid({id})).slots[0].count,1);
console.log(JSON.stringify({pins:Object.keys(pins).length,checks,rejections,limit}));
