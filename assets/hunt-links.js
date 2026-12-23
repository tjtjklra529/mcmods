// The project filter resolves both menu selections and typed platform names.
// Keep each plan attached to its own release, even when a file spans patches.
(() => {
  'use strict';
  const form = document.querySelector('[data-filters]');
  const action = document.querySelector('a[data-server-plan="hunt"]');
  if (!form || !action) return;
  const initial = action.getAttribute('href');
  const practice = document.querySelector('.project-head .action-set a[href^="/dodge/"]');
  const initialPractice = practice?.getAttribute('href');
  const plans = [...document.querySelectorAll('a[data-hunt]')].map(link => {
    const row = link.closest('[data-record]');
    const dodge = row.querySelector('a[data-dodge]');
    return {row, link, original:link.getAttribute('href'),
      drill:dodge?.dataset.dodge === link.dataset.hunt ? dodge : null};
  });

  function header(link, href) {
    if (!link) return;
    link.hidden = !href;
    if (!href) link.removeAttribute('href');
    else if (link.getAttribute('href') !== href) link.setAttribute('href',href);
  }

  function update() {
    // filter.js publishes the currently resolved selection on the form.
    if (!form.dataset.serverFilter) return;
    const {game, server: loader, conflict} = JSON.parse(form.dataset.serverFilter);
    const filtered = Boolean(game || loader);
    const anchor = /^#file-\d+$/.test(location.hash) ? location.hash.slice(1) : '';
    let first, stable, pinned, matches = 0;
    for (const plan of plans) {
      const {row, link, original, drill} = plan;
      const data = row.dataset;
      const match = !conflict && !row.hidden && data.role === 'Primary' &&
        row.id === 'file-' + link.dataset.hunt &&
        (!game || data.game.split('|').includes(game)) &&
        (!loader || data.loader.split('|').includes(loader)) &&
        (!data.pairs || !game || !loader || data.pairs.split('|').includes(game+'~'+loader));
      let href = original;
      if (match && filtered) {
        const params = new URLSearchParams({file: link.dataset.hunt});
        if (game) params.set('game',game);
        if (loader) params.set('loader',loader);
        href = '/hunt/?'+params;
      }
      if (link.getAttribute('href') !== href) link.setAttribute('href',href);
      if (drill) {
        const practiceURL = href.replace('/hunt/','/dodge/');
        if (drill.getAttribute('href') !== practiceURL) drill.setAttribute('href',practiceURL);
      }
      if (!match) continue;
      matches++;
      if (row.id === anchor) pinned = plan;
      // The project builder orders primary files by date, newest first.
      first ||= plan;
      if (data.channel === 'Release') stable ||= plan;
    }
    // A file link can arrive without any filters. Never substitute a newer
    // release for a selected file, source archive or optional client HUD.
    const generic = !anchor && !filtered && matches === plans.length && matches > 1;
    const chosen = anchor ? pinned : stable || first;
    header(action, generic ? initial : chosen?.link.getAttribute('href'));
    header(practice, generic ? initialPractice : chosen?.drill?.getAttribute('href'));
  }

  update();
  // Includes edits, reset, fragment changes, history and the back/forward cache.
  form.addEventListener('releasefilter',update);
})();
