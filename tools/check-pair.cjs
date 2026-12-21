// Compare every catalog entry and exercise the real page with an offline browser fixture.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");
const M = require("../assets/pair-core.js");
const read = file => fs.readFileSync(path.resolve(__dirname, "..", file), "utf8");
const html = read("pair/index.html");
const data = JSON.parse(html.split('<script id="pair-data" type="application/json">')[1].split("</script>")[0]);
const make = (...ids) => ({ ids, unknown: 0 });
const compare = (p, s) => M.compare(data, { player:make(...p), server:make(...s) });
const checks = (p,s) => compare(p,s).rows.review.map(line => line.title).join("|");
let mods=0, client=0, libs=0, other=0;
for (const [key, file] of Object.entries(data.files)) {
  const id = Number(key);
  assert.deepEqual(M.decode(data, "server", M.encode("server", make(id,id))), make(id,id));
  const result = compare([id],[id]).rows;
  if (file.role === "Mod") {
    assert.equal(result.matched.length, 1);
    assert.match(checks([id,id],[id]),/duplicate/);
    assert.match(checks([id],[9130501]),/only on player/);
    assert.match(checks([9130501],[id]),/only on server/);
    mods++;
  } else if (file.role === "Player mod" || file.role === "Optional client HUD") {
    assert.match(checks([id],[id]), /remove from server/);
    assert.equal(compare([id],[9982079]).rows.local.length, 1);
    client++;
  } else if (file.role === "Library") {
    assert.equal(result.libraries.length, 1);
    assert(data.families[file.project]);
    libs++;
  } else {
    assert.equal(result.review.length,2);
    assert.equal(result.matched.length,0);
    other++;
  }
}
assert.deepEqual([mods,client,libs,other],[507,27,58,250]);
assert.match(checks([10226494],[10226483]), /different editions/);
assert.match(checks([9854564,9126878],[10268495]), /different editions/);
assert.match(checks([10268495,9126878],[10268495]), /already included/);
assert.match(checks([9126878],[9126878]), /Check Grand Workshop Core/);
assert.equal(checks([9854564,9126878,8786256],[9854564,9126878,8786256]),"");
assert.match(checks([8907285,9861917],[9861917]), /duplicate/);
assert.match(checks([9854564],[9861917]), /different releases/);
assert.match(checks([10226483],[9854564]), /Different Minecraft/);
assert.equal(compare([9751439],[9751439]).targets.length,2);
assert.match(checks([9030711,8527200],[9030711,8527200]), /required libraries/);
assert.equal(checks([9030711,8527200,8528275],[9030711,8527200,8528275]),"");
assert.match(compare([8786256],[6941910]).rows.libraries[0].title,/check versions/);
assert.equal(compare([9126904],[9126904]).rows.matched.length,1);
assert.equal(compare([9127858],[9127858]).rows.matched.length,1);
for (const value of ["","<img>","Pixistone/1 player 0 -","Pixistone/1 player 0 0","Pixistone/1 player 0 1",
  "Pixistone/1 player 512 9126904","Pixistone/1 server 0 9126904"," ".repeat(6300),
  "Pixistone/1 player 0 9126904,","Pixistone/1 player -1 9126904","Pixistone/1 player 0 9126904\n9127858"])
  assert.throws(()=>M.decode(data, "player", value));
const full=make(...Array(512).fill(9126904));
assert.deepEqual(M.decode(data,"server",M.encode("server",full)),full);
const errors=[], network=[], clipboard=[];
const w=new JSDOM(html,{url:"https://mcmods.esmp.app/pair/",runScripts:"outside-only",
  virtualConsole:new VirtualConsole().on("jsdomError",e=>errors.push(e.message))}).window;
const doc=w.document, $=q=>doc.querySelector(q), click=q=>$(q).click();
w.fetch=url=>network.push(url);
w.XMLHttpRequest=class { constructor(){network.push("xhr");} };
w.navigator.clipboard={writeText(text){clipboard.push(text);}};
Object.defineProperty(w.crypto,"subtle",{value:{digest:async (alg, bytes)=>{
  assert.equal(alg,"SHA-256");
  return Buffer.from(data.files[bytes].sha,"hex");
}}});
for(const asset of ["pair-core","pair"]) w.eval(read("assets/"+asset+".js"));
function paste(side, text) {
  const p="#pair-"+side+" ";
  if($(p+".pair-paste").hidden) click(p+".paste");
  $(p+".pair-paste textarea").value=text;
  click(p+".apply");
}
function upload(files) {
  const input=$("#pair-player input");
  Object.defineProperty(input,"files",{value:files,configurable:true});
  input.dispatchEvent(new w.Event("change"));
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
(async()=>{
  click("#pair-demo");
  assert.match($("#pair-status").textContent,/Example · 1 matching mod · 2 to review · 1 player only/);
  assert($("#pair-player .copy").hidden);
  assert($(".review a").href.endsWith("/projects/grand-workshop/#file-9854564"));
  const value="Pixistone/1 server 0 10226483";
  paste("server",value);
  assert($("#pair-results").hidden);
  paste("player",value);
  assert.match($("#pair-player .notice").textContent,/server panel/);
  paste("player","Pixistone/1 player 0 10226483");
  assert.equal($("#pair-status").textContent,"1 matching mod");
  const file={size:data.files[10226483].size,name:"sensitive.jar",arrayBuffer:async()=>10226483};
  upload([file,{size:1,name:"<b>private</b>"},{...file,arrayBuffer:async()=>{throw Error("read");}}]);
  await tick();
  assert.match($("#pair-player .notice").textContent,/read 1/);
  assert.equal($("#pair-player .unchecked li").textContent,"<b>private</b>");
  assert.equal($("#pair-player .unchecked b"),null);
  assert.match($("#pair-status").textContent,/1 to review/);
  assert.equal(clipboard.length,0);
  click("#pair-player .copy");
  await tick();
  assert.deepEqual(clipboard,["Pixistone/1 player 2 10226483"]);
  w.navigator.clipboard=null;
  click("#pair-player .copy");
  await tick();
  assert.equal($("#pair-player .manual textarea").value,clipboard[0]);
  let finish;
  upload([{...file,arrayBuffer:()=>new Promise(resolve=>{finish=resolve;})}]);
  assert($("#pair-results").hidden);
  paste("player","Pixistone/1 player 0 10226494");
  finish(10226483);
  await tick();
  assert.match($(".review h4").textContent,/different editions/);
  upload(Array(513).fill(file));
  assert.match($("#pair-player .notice").textContent,/512/);
  click("#pair-reset");
  assert($("#pair-results").hidden);
  assert.equal($("#pair-rows").textContent,"");
  assert.equal($("#pair-player .manual textarea").value,"");
  assert.equal($("#pair-player .unchecked ul").textContent,"");
  assert.equal(w.localStorage.length+w.sessionStorage.length,0);
  assert.equal(w.location.href,"https://mcmods.esmp.app/pair/");
  assert.deepEqual(network,[]);
  assert.deepEqual(errors,[]);
  console.log({mods,client,libs,other,shared:clipboard.length,network:network.length});
  w.close();
})().catch(err=>{console.error(err);process.exitCode=1;});
