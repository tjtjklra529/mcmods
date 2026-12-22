// The project filter resolves both menu selections and typed platform names.
// Keep each plan attached to its own release, even when a file spans patches.
(() => {
  'use strict';
  const form = document.querySelector('[data-filters]');
  const action = document.querySelector('a[data-server-plan="hunt"]');
  if (!form || !action) return;
  const initial = action.getAttribute('href');
  const plans = [...document.querySelectorAll('a[data-hunt]')].map(link => ({
    row: link.closest('[data-record]'), link, original: link.getAttribute('href')
  }));

  function update() {
    // filter.js publishes the currently resolved selection on the form.
    if (!form.dataset.serverFilter) return;
    const {game, server: loader, conflict} = JSON.parse(form.dataset.serverFilter);
    const filtered = Boolean(game || loader);
    let first, stable, matches = 0;
    for (const {row, link, original} of plans) {
      const data = row.dataset;
      const match = !conflict && !row.hidden && data.role === 'Primary' &&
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
      if (!match) continue;
      matches++;
      // The project builder orders primary files by date, newest first.
      first ||= href;
      if (data.channel === 'Release') stable ||= href;
    }
    action.hidden = !matches;
    const href = matches && (filtered || matches === 1) ? stable || first : initial;
    if (action.getAttribute('href') !== href) action.setAttribute('href',href);
  }

  update();
  for (const event of ['input','change','submit']) form.addEventListener(event, update);
  // Follow the filter's own queued reset after the browser restores the menu defaults.
  form.addEventListener('reset', () => setTimeout(update,0));
})();
