"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {JSDOM,VirtualConsole}=require("jsdom");
const read=n=>fs.readFileSync(path.resolve(__dirname,"..",n),"utf8");
const html=read("pair/index.html");
const data=JSON.parse(html.split('<script id="pair-data" type="application/json">')[1].split('</script>')[0]);
const M=require('../assets/pair-core.js');
const pick=q=>M.packFor(data,new URLSearchParams(q));
const pins=JSON.parse(read("tools/atelier-pins.json"));
assert.deepEqual(pins,data.atelier);
assert.equal(pick(""),null);
for(const value of ["","0","8910639&atelier=8910639","09974900","bad","9980000","9967528","NaN","9971294.0","1e7","9978345%20"])assert.equal(pick("atelier="+value),false);
const selected=(ids,unknown=0)=>({ids,unknown});
let exact=0,mutations=0,alternatives=0,held=0;
for(const p of pins){
  const wanted=[p.complete,p.api].filter(Boolean);
  for(const id of [p.client,p.server].filter(Boolean))assert.deepEqual(pick("atelier="+id),p);
  for(const side of M.sides){
    const test=ids=>M.checkPack(data,p,side,selected(ids));
    if(side==="server"&&!p.server){
      for(const q of pins){assert.equal(test([q.complete]).state,"unpublished");held++;}
      continue;
    }
    assert.equal(M.checkPack(data,p,side,null).state,"waiting");
    assert.equal(M.checkPack(data,p,side,{ids:wanted,example:true}).state,"example");
    assert.equal(test(wanted).state,"exact");
    assert.equal(test(wanted.slice().reverse()).state,"exact");exact++;
    assert.equal(M.checkPack(data,p,side,selected(wanted,1)).state,"review");
    for(const id of wanted){
      assert.deepEqual(test([...wanted,id]).duplicates,[id]);
      assert.deepEqual(test(wanted.filter(x=>x!==id)).missing,[id]);
    }
    for(const id of Object.keys(data.files).map(Number)){
      assert.notEqual(test([...wanted,id]).state,"exact");
      for(const i of wanted){
        if(i===id)continue;
        const x=test(wanted.map(n=>n===i?id:n));
        assert.equal(x.state,"different");assert.deepEqual(x.missing,[i]);mutations++;
      }
    }
    for(const q of pins){
      const o=test([q.complete,q.api].filter(Boolean));
      if(p.client!==q.client){
        assert.notEqual(o.state,"exact");
        assert.equal(o.alternative,side==="player"||q.server?q.client:null);
        alternatives++;
      }
    }
  }
}
const errors=[];
const v=new VirtualConsole().on("jsdomError",e=>errors.push(String(e)));
const w=new JSDOM(html,{url:"https://mcmods.esmp.app/pair/?atelier=9974942",runScripts:"outside-only",virtualConsole:v}).window;
const doc=w.document,$=s=>doc.querySelector(s),all=s=>[...doc.querySelectorAll(s)];
for(const name of ["pair-core","pair"])w.eval(read("assets/"+name+".js"));
function input(side,ids){
  const p="#pair-"+side+" ";
  $(p+".paste").click();
  $(p+".pair-paste textarea").value=M.encode(side,selected(ids));
  $(p+".apply").click();
}
assert.equal($("#pair-pack").value,"9974898");
for(const side of M.sides)input(side,[10268495,8786256]);
assert.equal(all('#pair-exact [data-state="different"]').length,2);
assert.match($("#pair-status").textContent,/1 matching mod/);
assert.match($("#pair-status").textContent,/differs from the Atelier pack/);
assert.match($("#pair-exact").textContent,/9969015/);
assert.equal($("#pair-exact a").getAttribute("href"),data.files[9974898].url);
for(const side of M.sides)input(side,[9969015,8786256]);
assert.equal(all('#pair-exact [data-state="exact"]').length,2);
const choose=$("#pair-pack");
choose.value="9974900";choose.dispatchEvent(new w.Event('change'));
assert.equal(all('#pair-exact [data-state="different"]').length,2);
$('#pair-exact button').click();
assert.equal(w.location.search,'?atelier=9974898');
assert.equal(all('#pair-exact [data-state="exact"]').length,2);
$('#pair-reset').click();assert.equal(all('#pair-exact [data-state="waiting"]').length,2);
$('#pair-demo').click();assert.equal(all('#pair-exact [data-state="example"]').length,2);
assert.deepEqual(errors,[]);
console.log(JSON.stringify({profiles:pins.length,exact,mutations,alternatives,held}));
w.close();
