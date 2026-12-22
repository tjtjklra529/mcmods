// The server picker installs the current JAR for a particular game and server.
// An older JAR for that same pair must never send players to its replacement.
(() => {
  'use strict';
  const form = document.querySelector('[data-filters]');
  const planner = document.querySelector('[data-plugin-planner]');
  if (!form || !planner) return;
  const rows = [...document.querySelectorAll('[data-record]')];
  const options = [...document.querySelectorAll('[data-plugin-options]')].map(box => ({
    box, row: box.closest('[data-record]'), choices: [...box.querySelectorAll('[data-plugin-choice]')]
  }));
  const parents = [];
  for (const link of document.querySelectorAll('[data-record] details a[href*="#file-"]')) {
    if (link.pathname !== location.pathname || link.search) continue;
    const target = document.getElementById(link.hash.slice(1));
    if (!target?.matches('[data-record]')) continue;
    const {pairs, game, loader} = target.dataset;
    const valid = pairs ? pairs.split('|') : game.split('|').flatMap(g => loader.split('|').map(s => g+'~'+s));
    parents.push({link, valid, row: link.closest('[data-record]'), original: link.getAttribute('href')});
  }

  function update() {
    if (!form.dataset.serverFilter) return;
    const {game, server, conflict} = JSON.parse(form.dataset.serverFilter);
    // Sources, HUDs and packs can belong to a parent with different platforms.
    // Carry only filters that the linked file can actually satisfy together.
    for (const {link, valid, row, original} of parents) {
      const url = new URL(original, location.origin);
      if (!row.hidden && !conflict) {
        const keepGame = game && valid.some(pair => pair.startsWith(game+'~'));
        if (keepGame) url.searchParams.set('game',game);
        if (server && valid.some(pair => keepGame ? pair === game+'~'+server : pair.endsWith('~'+server))) {
          url.searchParams.set('loader',server);
        }
      }
      const href = url.pathname + url.search + url.hash;
      if (link.getAttribute('href') !== href) link.setAttribute('href',href);
    }
    const anchor = /^#file-\d+$/.test(location.hash) && document.getElementById(location.hash.slice(1));
    const pinned = anchor && rows.includes(anchor) && !anchor.hidden;
    const available = [];
    for (const {box, row, choices} of options) {
      let count = 0;
      for (const link of choices) {
        const [version, software] = link.dataset.pluginChoice.split('~');
        link.hidden = conflict || (game && version !== game) || (server && software !== server);
        if (link.hidden) continue;
        count++;
        if (!row.hidden && (!pinned || row === anchor)) available.push({link, row});
      }
      box.hidden = !count;
    }
    planner.hidden = !available.length;
    if (planner.hidden) {
      planner.removeAttribute('href');
      return;
    }
    const first = available[0];
    if (available.length === 1) {
      planner.href = first.link.href;
      planner.textContent = 'Server checklist · ' + first.link.textContent;
    } else {
      planner.href = available.every(o => o.row === first.row) ? '#' + first.row.id : '#files';
      planner.textContent = 'Choose a server checklist';
    }
  }

  form.addEventListener('pluginfilter', update);
  update();
})();
