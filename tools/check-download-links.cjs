// Rely only on the built catalog. Never fetch the URL a player pasted.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM}=require(process.env.MCMODS_JSDOM||'jsdom');
const root=process.argv[2]||path.join(__dirname,'..');
const read=n=>fs.readFileSync(path.join(root,n),'utf8');
const code=read('assets/filter.js');
const {projects}=JSON.parse(read('catalog.json'));
const files=new Map(projects.flatMap(p=>p.files.map(f=>[String(f.id),f])));
const report={projects:0,files:0,rows:0,crossListed:0,explicit:0,rejected:0,escaped:0,shortTail:0};
function page(prefix){
  const window=new JSDOM(read(prefix+'index.html'),{url:'https://mcmods.esmp.app/'+prefix,runScripts:'outside-only'}).window;
  const d=window.document;
  window.addEventListener('error',e=>assert.fail(e.message));
  window.eval(code);
  const form=d.querySelector('form[data-filters]');
  const search=value=>{
    form.elements.q.value=value;
    form.dispatchEvent(new window.Event('input',{bubbles:true}));
  };
  return {d,window,form,search};
}
const {d,window:w,search}=page('');
const matches=()=>[...d.querySelectorAll('[data-file-match]')];
const projectsShown=()=>[...d.querySelectorAll('[data-record]:not([hidden]) [data-project-files]')].map(a=>a.pathname);
function reject(value){
  search(value);
  assert.equal(matches().length,0,value);
  assert.deepEqual(projectsShown(),[],value);
  assert(!d.querySelector('[data-empty]').hidden,value);
  report.rejected++;
}
for(const p of projects){
  for(const term of [p.id,'#'+p.id,'Project ID: '+p.id,'project #'+p.id]){
    search(String(term));
    assert.deepEqual(projectsShown(),['/projects/'+p.slug+'/'],String(term));
    assert.equal(matches().length,0);
    report.explicit++;
  }
  report.projects++;
  for(const f of p.files){
    const link=new URL(f.cdnUrl);
    const parts=link.pathname.split('/');
    assert.equal(parts[2],String(Math.floor(f.id/1000)));
    assert.equal(parts[3],String(f.id%1000));
    if(parts[3].length<3)report.shortTail++;
    assert.equal(decodeURIComponent(parts[4]),f.filename);
    const value=f.cdnUrl+'?source=clipboard#details';
    search(value);
    const out=matches();
    assert.equal(out.length,1,value);
    assert.equal(out[0].dataset.fileMatch,String(f.id));
    assert.equal(out[0].querySelector('a.button').href,f.downloadUrl);
    assert.equal(out[0].querySelector('a:not(.button)').hash,'#file-'+f.id);
    assert.equal(new URL(w.location.href).searchParams.get('q'),f.cdnUrl);
    assert.deepEqual(projectsShown(),[]);
    if(parts[4].includes('%')){
      search(link.origin+parts.slice(0,4).join('/')+'/'+f.filename);
      assert.equal(matches()[0].dataset.fileMatch,String(f.id));
      report.escaped++;
    }
    report.files++;
  }
  const sample=p.files[0].cdnUrl;
  for(const q of [sample+'-other',sample.replace('.net/','.net.invalid/'),sample.replace('/files/','/files/0'),
                 sample.replace(/\/[^/]+$/,'/%zz'),sample.replace(/\/[^/]+$/,'/%2Fwrong.jar')])reject(q);
}
reject('Project ID: '+projects[0].files[0].id);
reject('Project ID: 999999999');
w.close();
for(const prefix of [...projects.map(p=>'projects/'+p.slug+'/'),'resource-packs/','server-plugins/']){
  const {window,d,search}=page(prefix);
  const rows=[...d.querySelectorAll('[data-record]')];
  const visible=()=>rows.filter(r=>!r.hidden);
  for(const id of new Set(rows.map(r=>r.dataset.owner))){
    const p=projects.find(p=>String(p.id)===id);
    assert(p);
    for(const term of [id,'Project ID: '+id]){
      search(term);
      assert.deepEqual(visible().map(r=>r.id),rows.filter(r=>r.dataset.owner===id).map(r=>r.id));
    }
  }
  for(const r of rows){
    const file=files.get(r.id.slice(5));
    assert(file && file.filename===r.dataset.filename);
    search(file.cdnUrl);
    assert.deepEqual(visible().map(n=>n.id),[r.id],file.cdnUrl);
    assert.equal(r.querySelector('a.button').href,file.downloadUrl);
    if(!prefix.startsWith('projects/'))report.crossListed++;
    report.rows++;
  }
  window.close();
}
assert.deepEqual([report.projects,report.files,report.rows,report.crossListed],[18,950,1095,145]);
console.log(JSON.stringify(report));
