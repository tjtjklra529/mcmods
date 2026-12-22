// Compare edition choices with the primary file rows that players will actually see.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require('jsdom');
const root=path.resolve(__dirname,'..'),origin='https://mcmods.esmp.app';
const read=n=>fs.readFileSync(path.join(root,n),'utf8');
const catalog=JSON.parse(read('catalog.json')).projects;
const families=[[1762839,1823067],[1821928,1822031],[1821831,1822067,1822077]];
const file=read('assets/filter.js');
const pages=new Map();
const page=p=>'/projects/'+p.slug+'/';
const make=p=>{
  const dom=new JSDOM(read(page(p).slice(1)+'index.html'),{url:origin+page(p),runScripts:'outside-only'});
  const w=dom.window,d=w.document,links=[...d.querySelectorAll('[data-edition-target]')];
  const targets=links.map(a=>[a.pathname,a]);
  for(const a of links)assert.equal(a.hash,'#files');
  assert.equal(d.querySelectorAll('.edition-paths [aria-current=page]').length,1);
  w.eval(file);
  const form=d.querySelector('[data-filters]');
  function search(q='',game='',loader=''){
    const get=n=>form.elements.namedItem(n);
    get('q').value=q;
    if(get('game'))get('game').value=game;
    if(get('loader'))get('loader').value=loader;
    form.dispatchEvent(new w.Event('input',{bubbles:true}));
  }
  return {dom,w,d,search,links:new Map(targets)};
};
const totals={pages:0,links:0,gameMatches:0,missing:0,moves:0,lookups:0};
for(const family of families){
  const projects=family.map(id=>catalog.find(p=>p.id===id));
  for (const p of projects)pages.set(p.id,make(p));
  for (const p of projects){
    const src=pages.get(p.id);
    assert.equal(src.links.size,projects.length-1);
    totals.pages++;
    for (const other of projects)if(other!==p){
      const link=src.links.get(page(other)),dst=pages.get(other.id);
      assert(link);
      totals.links++;
      const main=other.files.filter(f=>f.role==='Primary');
      const available=new Set(main.flatMap(f=>f.gameVersions));
      const games=new Set([...p.files.flatMap(f=>f.gameVersions),...available,'26.99']);
      for(const game of games){
        const valid=available.has(game);
        src.search('Minecraft '+game);
        const u=new URL(link.href);
        assert.equal(u.pathname,page(other));
        assert.equal(u.searchParams.get('game'),valid?game:null,p.slug+' to '+other.slug+' '+game+' '+link.href);
        if(valid){
          assert.equal(u.searchParams.has('loader'),false);
          assert.equal(u.searchParams.has('role'),other.files.length!==main.length);
          totals.gameMatches++;
        }else{
          assert(link.textContent.includes('No '+game+' file'),link.textContent);
          totals.missing++;
        }
      }
      for(const f of other.files){
        // A pasted file URL or ID must stay attached to its own release, including a companion.
        for(const query of [String(f.id),f.filename,f.downloadUrl]){
          src.search(query);
          const u=new URL(link.href);
          assert.equal(u.hash,'#file-'+f.id,query);
          assert.equal(u.searchParams.get('q'),''+f.id);
          assert.equal(u.searchParams.size,1);
          assert(dst.d.getElementById('file-'+f.id));
          assert.equal(link.origin,origin);
          totals.lookups++;
        }
        src.search(p.projectUrl+'/download/'+f.id);
        assert.equal(link.hash,'#files');
      }
      for(const row of dst.d.querySelectorAll('[data-record][data-role=Primary]')){
        const pairs=row.dataset.pairs?row.dataset.pairs.split('|').map(v=>v.split('~')):
          row.dataset.game.split('|').flatMap(g=>row.dataset.loader.split('|').filter(Boolean).map(l=>[g,l]));
        for(const [g,l] of pairs){
          src.search(l+' Minecraft '+g);
          const u=new URL(link.href);
          assert.equal(u.searchParams.get('game'),g,[g,l,u.pathname]);
          assert.equal(u.searchParams.get('loader'),l,[g,l,u.pathname]);
          dst.search('',g,l);
          assert.equal(row.hidden,false,[p.id,other.id,g,l,row.id]);
          totals.moves++;
        }
      }
      src.search('Fabric Forge 1.21');
      assert(!link.search && link.hash==='#files');
      src.search();
      assert(!new URL(link.href).searchParams.has('game'));
    }
  }
  for(const p of projects)pages.get(p.id).dom.window.close();
  pages.clear();
}
assert.equal(totals.pages,7);assert.equal(totals.links,10);
console.log(JSON.stringify(totals));
