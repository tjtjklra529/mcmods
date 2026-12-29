// An opt-in Alpha is searchable without joining the normal project and installation lists.
(() => {
  'use strict';
  // This preview has one real choice. Keep its range control available to
  // keyboard and pointer users without changing any shared picker behavior.
  const button=document.querySelector('.test-kitchen .pick-open');
  if (button) {
    const slider=document.getElementById('pick-game');
    const one=document.getElementById('pick-one');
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
  const normalized=value=>value.toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9.×]+/g,' ').trim();
  const exact=/^(?:https?:\/\/)?(?:(?:www\.)?curseforge\.com\/minecraft\/mc-mods\/make-n-partake(?:\/(?:files|download)\/10574673)?|wiki\.mcmods\.esmp\.app\/mods\/make-n-partake|mcmods\.esmp\.app\/projects\/make-n-partake)\/?(?:[?#].*)?$/i;
  const tokens=new Set(normalized("Make n Partake MakeNPartake MakeNPartake-alpha000001-fabric-26.3.jar 10574673 1899955 mod project minecraft file alpha alpha000001 000001 test preview kitchen testworld world cooking cookbook hand grinder flour bread granite iron ingot sourdough Fabric loader 26.3 java 25 for on download").split(' '));
  form.addEventListener('releasefilter',event=>{
    const {game,loader,edition,conflict}=event.detail;
    const field=name=>form.elements.namedItem(name)?.value.trim() || '';
    const query=field('q');
    const words=normalized(query).split(' ').filter(Boolean);
    const direct=exact.test(query);
    const lookup=direct || (words.length>0 && words.every(term=>tokens.has(term)));
    const supports=(!game||game==='26.3') && (!loader||loader==='Fabric') &&
      (!field('kind')||field('kind')==='Mod') && !edition && (!conflict || direct);
    row.hidden=!supports || (!!query&&!lookup);
    if (!row.hidden && empty.hidden===false) {
      total.textContent='1 test-world Alpha';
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
