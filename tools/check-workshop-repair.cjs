// No uploaded logs. Compare exact synthetic launcher diagnostics to the live installer choices.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.MCMODS_HOME_SNAPSHOT || path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
const scan=require('./launch-scan.js'),{explain}=require('./launch-advice.js');
const html=read('launch/index.html');
const data=JSON.parse(html.split('id="example-data">')[1].split('</script>')[0]);
const plan=JSON.parse(read('install/index.html').split('id="plan-data">')[1].split('</script>')[0]);
assert(html.includes(read('tools/launch-advice.js')));
const parser=input=>{const env=scan(input,data.keys);return explain(data,env,env.issues[0]);};
const missing="- Mod 'Grand Workshop: Hearthworks' (gw_hearthworks) 0.1.2 requires version 0.9.0-dev.1 or later of grandworkshop, which is missing!";
const lighting="Loading Minecraft 1.21.1 with Quilt Loader 0.30.2\n- Mod 'Grand Workshop Complete' (grandworkshop) 0.0.3 requires version 0.2.0 of mod 'Grand Workshop Lighting' (gw_lighting), which is missing!";
const nested=parser(lighting);
assert.match(nested.title,/Lighting/);
assert.match(nested.body,/Core alone cannot supply/);
assert.deepEqual(nested.links.map(l=>l.files),[[10268003]]);
assert.deepEqual(parser("Loading Minecraft 1.21.8 with Fabric Loader 0.19.5\n"+missing).links.map(l=>l.files),[[10253738]]);
assert.deepEqual(parser("Loading Minecraft 26.3 with Fabric Loader 0.19.5\n"+missing).links.map(l=>l.files),[[9861917,9967047]]);
const ids=Object.keys(data.keys.bundled).filter(k=>data.keys.bundled[k]===1700306);
assert.equal(ids.length,19);
const counts={setups:0,standalone:0,complete:0,nested:0};
for (const [key,row] of Object.entries(plan.rows)){
  const [game,loader]=key.split('|'), full=row['grand-workshop-complete'];
  if(!full)continue;
  counts.setups++;
  for (const child of ids)for(const kind of ['missing','version'])for(const dedicated of [false,true]){
    const mod='grand-workshop-'+child.slice(3);
    const env={game,loader,dedicated};
    for (const bundled of [false,true]){
      const issue={kind,line:2,mod:bundled?'grandworkshop':child,dep:bundled?child:'grandworkshop'};
      const advice=explain(data,env,issue);
      assert.equal(advice.links.length,1);
      const link=advice.links[0], dest=new URL(link.url);
      const separate=!bundled && !!row[mod];
      assert.deepEqual(link.files,separate?[row['grand-workshop-core'],row[mod]]:[full]);
      assert.equal(dest.pathname,'/install/');
      assert.equal(dest.searchParams.get('game'),game);
      assert.equal(dest.searchParams.get('loader'),loader);
      assert.equal(dest.searchParams.get('side'),dedicated?'server':null);
      assert.equal(dest.searchParams.get('mods'),separate?mod:'grand-workshop-complete');
      if(!separate)assert.match(advice.body,/one matching Complete JAR/);
      assert.equal(explain(data,{...env,mixed:true},issue).links.length,0);
      if(bundled)counts.nested++;else if(separate)counts.standalone++;else counts.complete++;
    }
  }
}
assert.equal(counts.setups,24);
assert.equal(counts.standalone,93*4);
assert.equal(counts.complete+counts.standalone,24*19*4);
assert.equal(counts.nested,24*19*4);
console.log(JSON.stringify(counts));

