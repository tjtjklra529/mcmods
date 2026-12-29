// An opt-in Alpha is searchable without joining the normal project and installation lists.
(() => {
  'use strict';
  const normalized=value=>value.toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9.×]+/g,' ').trim();
  const tokens=new Set(normalized(
    'Make n Partake MakeNPartake MakeNPartake-alpha000001-fabric-26.3.jar 10574673 1899955 mod project minecraft file id alpha alpha000001 000001 0.1.0 '+
    'test preview kitchen testworld world cook cooking cookbook hand grinder flour bread granite iron ingot sourdough Fabric loader 26.3 java 25 for on download '+
    'food recipes recipe meal meals dishes dish sausage bratwurst mustard ketchup hot dog hotdog hamburger burger fries french potato potatoes spaghetti bolognese pasta kiln stove pickles'
  ).split(' '));
  function terms(text) {
    const value=normalized(text);
    // The historical upload title is a lookup alias, not a recipe instruction.
    if (/^make n partake alpha 000001 2[×x]2 grinder$/.test(value)) return true;
    if (/\bproject (?:id )?10574673\b|\bfile (?:id )?1899955\b/.test(value)) return false;
    return !!value && value.split(' ').every(term=>tokens.has(term));
  }
  const fields=new Map(Object.entries({
    game:'26.3',mc:'26.3',mcversion:'26.3',loader:'fabric',platform:'fabric',role:'primary',channel:'alpha',kind:'mod',edition:'',
    file:'10574673',fileid:'10574673',project:'1899955'
  }));
  function compatible(url,allowLink) {
    if (/^#file-/i.test(url.hash) && url.hash!=='#file-10574673') return false;
    const seen=new Set();
    for (const [name,text] of url.searchParams) {
      const key=name.toLowerCase();
      if (key!=='q' && key!=='version' && !fields.has(key)) continue;
      if (seen.has(key)) return false;
      seen.add(key);
      const value=text.toLowerCase().trim();
      if (!value) continue;
      if (key==='q') {
        if (!terms(value) && !(allowLink && direct(value))) return false;
      } else if (key==='version') {
        if (!['26.3','0.1.0-alpha000001'].includes(value)) return false;
      } else if (fields.get(key)!==value) return false;
    }
    return true;
  }
  function direct(text) {
    let url;
    try { url=new URL(/^https?:\/\//i.test(text)?text:'https://'+text); } catch { return false; }
    if (url.username || url.password || !compatible(url,false)) return false;
    const key=(url.host+url.pathname).toLowerCase().replace(/\/$/,'');
    return /^(?:www\.)?curseforge\.com\/minecraft\/mc-mods\/make-n-partake(?:\/(?:files|download)\/10574673)?$/.test(key) ||
      key==='wiki.mcmods.esmp.app/mods/make-n-partake' || key==='mcmods.esmp.app/projects/make-n-partake' ||
      /^(?:edge|mediafilez)\.forgecdn\.net\/files\/10574\/673\/makenpartake-alpha000001-fabric-26\.3\.jar$/.test(key);
  }
  // This preview has one real choice. Keep its range control available to
  // keyboard and pointer users without changing any shared picker behavior.
  const button=document.querySelector('.test-kitchen .pick-open');
  const warning=document.getElementById('test-conflict');
  if (warning) {
    const slider=document.getElementById('pick-game');
    const one=document.getElementById('pick-one');
    const file=document.querySelector('[data-card-download]').href;
    const links=[...document.querySelectorAll('.test-kitchen a')].filter(a=>a.href===file);
    function checkAddress() {
      const blocked=!compatible(new URL(location.href),true);
      warning.hidden=!blocked;
      if (button) button.disabled=button.hidden=blocked;
      for (const link of links) {
        if (blocked) link.removeAttribute('href');
        else link.href=file;
        if (link.hasAttribute('data-card-download')) link.hidden=blocked;
      }
      if (blocked) {
        const dialog=one.closest('dialog');
        if (dialog.open) dialog.close();
        for (const link of dialog.querySelectorAll('a')) link.removeAttribute('href');
        dialog.querySelector('.pick-files').replaceChildren();
        one.hidden=true;
      }
    }
    for (const name of ['popstate','hashchange','pageshow']) window.addEventListener(name,checkAddress);
    checkAddress();
    if (!button) return;
    const pin=()=>{
      if (slider.min==='0' && slider.max==='0' && slider.getAttribute('aria-valuetext')==='26.3') {
        slider.disabled=false;
      }
    };
    slider.addEventListener('input',pin);
    button.addEventListener('click',()=>{
      pin();
      if (one.closest('dialog').open && !one.hidden && one.hasAttribute('href')) one.focus();
    });
    return;
  }
  const form=document.querySelector('[data-filters]');
  const row=document.querySelector('[data-alpha-preview]');
  const empty=document.querySelector('[data-empty]');
  const total=document.querySelector('[data-count]');
  if (!form || !row || !empty || !total) return;
  form.addEventListener('releasefilter',event=>{
    const {game,loader,edition,conflict}=event.detail;
    const field=name=>form.elements.namedItem(name)?.value.trim() || '';
    const query=field('q');
    const link=!!query && direct(query);
    const pinned=location.hash==='#file-10574673';
    const supports=(!game||game==='26.3') && (!loader||loader==='Fabric') &&
      (!field('kind')||field('kind')==='Mod') && !edition && (!conflict || link || pinned);
    row.hidden=!supports || (!!query && !link && !terms(query)) || !compatible(new URL(location.href),true);
    if (!row.hidden) {
      total.textContent=(empty.hidden ? total.textContent+' · ' : '')+'1 test-world Alpha';
      empty.hidden=true;
    }
  });
  form.addEventListener('submit',()=>{
    if (row.hidden || total.textContent!=='1 test-world Alpha') return;
    queueMicrotask(()=>{
      const link=row.querySelector('h3 a');
      link.focus({preventScroll:true});
      link.scrollIntoView?.({block:'center'});
    });
  });
})();
