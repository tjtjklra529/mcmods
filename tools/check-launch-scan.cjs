// Synthetic English Fabric Loader messages using published mod IDs and versions.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const scan=require('./launch-scan.js');
const html=fs.readFileSync(path.resolve(__dirname,'../launch/index.html'),'utf8');
const {keys}=JSON.parse(html.split('id="example-data">')[1].split('</script>')[0]);
const banner='Loading Minecraft 1.21.1 with Fabric Loader 0.19.5\n';
const inspect=(line,head=banner)=>scan(head+line,keys);
const carry=" - Mod 'Carry & Quarry' (carryandquarry) 0.3.63-port.1.21.1 requires version 0.116.17+1.21.1 or later of ";
const missing=', which is missing!';
const wrong=', but only the wrong version is present: 0.116.6+1.21.1!';
const named="mod 'Fabric API' (fabric-api)";
const issue=(kind='missing',dep='fabric-api',mod='carryandquarry',line=2)=>({kind,mod,dep,line});
let cases=0;
function expect(line,wanted,head) {
  const result=inspect(line,head);
  assert.deepEqual(result.issues,wanted,line);
  assert(!JSON.stringify(result).includes('PRIVATE_LOG_VALUE'));
  cases++;
  return result;
}
for(const form of ['fabric-api',"'fabric-api'",'mod "fabric-api"',named,"library 'Fabric API' (fabric-api)"]) {
  expect(carry+form+missing,[issue()]);
  expect(carry+form+wrong,[issue('version')]);
  expect(carry+form+', but only the wrong versions are present: 0.116.5, 0.116.6!',[issue('version')]);
}
const game=" - Mod 'Carry & Quarry' (carryandquarry) 0.3.63-port.1.21.1 requires version 1.21.1 of ";
expect(game+"'Minecraft' (minecraft), but only the wrong version is present: 1.21.4!",[issue('version','minecraft')]);
expect(game.replace('1.21.1 of ','21 or later of ')+"'OpenJDK 64-Bit Server VM' (java), but only the wrong version is present: 17!",[issue('version','java')]);
expect(game.replace('1.21.1 of ','0.19.5 or later of ')+"mod 'Fabric Loader' (fabricloader), but only the wrong version is present: 0.18.6!",[issue('version','fabricloader')]);
const hearth="- Mod 'Grand Workshop: Hearthworks' (gw_hearthworks) 0.1.2 requires version 0.9.0-dev.1 or later of grandworkshop, which is missing!";
expect(hearth,[issue('missing','grandworkshop','gw_hearthworks')]);
const hud="- Mod 'Cinder Tyrant Server HUD' (cindertyrant_server_hud) 0.0.1 requires version 0.129.0 or later of fabric-api, which is missing!";
for(const game of ['1.21.7','1.21.8']) {
  const result=expect(hud,[issue('missing','fabric-api','cindertyrant_server_hud')],banner.replace('1.21.1',game));
  assert.equal(result.game,game);
}
const old="- Mod 'Cinder Tyrant' (cindertyrant) 1.1.0 requires any version of legacy-fabric-api, which is missing!";
expect(old,[issue('missing','legacy-fabric-api','cindertyrant')],banner.replace('1.21.1','1.12.2'));
expect(carry+'fabric-api'+missing+'\r\n'+carry+named+missing+'\r\n'+hearth,
  [issue(),issue('missing','grandworkshop','gw_hearthworks',4)]);
expect(carry.replace('Carry & Quarry','PRIVATE_LOG_VALUE')+"mod 'PRIVATE_LOG_VALUE' (fabric-api), but only the wrong version is present: PRIVATE_LOG_VALUE!",[issue('version')]);
expect(carry+"mod 'PRIVATE_LOG_VALUE' (unknown_private_id)"+missing,[issue('missing','')]);
for(const prefix of ['[CHAT] ','[Server thread/INFO]: <Alex> ','[Not Secure] ','Alex issued server command: '])
  expect(prefix+carry+'fabric-api'+missing,[]);
for(const line of [
  carry.replace('requires','recommends')+'fabric-api'+missing,
  carry.replace('requires','conflicts with')+named+wrong,
  carry+'fabric-api, which is disabled for this environment (client/server only)!',
  carry+named+", which can't be loaded due to other constraints!",
  carry+'fabric-api, which is not missing!',
  carry+'fabric-api-extra'+missing,
  carry+'PRIVATE_LOG_VALUE'+missing,
  carry.replace('carryandquarry','unknown_private_id')+'fabric-api'+missing,
  carry.replace('carryandquarry','unknown_private_id')+named+wrong,
  'You need to install version 0.116.17 or later of fabric-api.',
])expect(line,[]);
assert(inspect(carry+'fabric-api'+missing,banner+banner).mixed);
assert(inspect(hud+'\n at net.fabricmc.loader.impl.launch.knot.KnotServer.main(KnotServer.java:40)').dedicated);
console.log(JSON.stringify({fabricDependencyCases:cases,mixed:true,dedicated:true}));
