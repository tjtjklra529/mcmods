// Every file link is rendered on the server. Filtering only changes which rows are visible.
(() => {
  const form = document.querySelector('[data-filters]');
  if (!form) return;
  const rows = [...document.querySelectorAll('[data-record]')];
  const controls = [...form.querySelectorAll('[name]')];
  const count = document.querySelector('[data-count]');
  const noun = count.dataset.count;
  const empty = document.querySelector('[data-empty]');
  const params = new URLSearchParams(location.search);
  const promotions = [...document.querySelectorAll('[data-promo]')];
  const completeLink = document.querySelector('[data-complete-download]');
  const completeDownloads = completeLink ? JSON.parse(completeLink.dataset.completeDownload) : [];
  for (const control of controls) {
    const saved = params.get(control.name) || '';
    if (control.tagName !== 'SELECT' || [...control.options].some(option => option.value === saved)) {
      control.value = saved;
    }
  }
  function filter(updateUrl) {
    let visible = 0;
    const words = (form.elements.namedItem('q')?.value || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const selectedGame = form.elements.namedItem('game')?.value;
    const selectedLoader = form.elements.namedItem('loader')?.value;
    const matchesPlatform = (game, loader) => (!selectedGame || selectedGame === game) && (!selectedLoader || selectedLoader === loader);
    const matchesFilters = (row, searchable) => words.every(word => searchable.includes(word)) && controls.every(control =>
      control.name === 'q' || !control.value || (row.dataset[control.name] || '').split('|').includes(control.value));
    for (const row of rows) {
      const correctPair = !row.hasAttribute('data-pairs') || !selectedGame || !selectedLoader ||
        row.dataset.pairs.split('|').includes(selectedGame + '~' + selectedLoader);
      const bundle = row.querySelector('[data-collections]');
      const compatibleBundle = bundle && bundle.dataset.builds.split('|').some(pair => matchesPlatform(...pair.split('~')));
      if (bundle) bundle.hidden = !compatibleBundle;
      const searchable = (row.dataset.search || '') + (compatibleBundle ? ' ' + bundle.dataset.collections : '');
      const matches = correctPair && matchesFilters(row, searchable);
      row.hidden = !matches;
      if (row.hasAttribute('data-pairs')) {
        for (const link of row.querySelectorAll('a[href^="/projects/"], a[href^="/collections/"]')) {
          const target = new URL(link.getAttribute('href'), location.origin);
          for (const key of ['game', 'loader']) {
            const value = form.elements.namedItem(key)?.value;
            if (value) target.searchParams.set(key, value);
            else target.searchParams.delete(key);
          }
          link.href = target.pathname + target.search;
        }
      }
      if (matches) visible++;
    }
    if (completeLink) {
      const choices = completeDownloads.filter(([game,loader]) => matchesPlatform(game,loader));
      completeLink.hidden = choices.length !== 1 || completeLink.closest('[data-record]').hidden;
      if (!completeLink.hidden) {
        const [game, loader, href] = choices[0];
        completeLink.href = href;
        completeLink.textContent = 'Download Complete for ' + loader + ' ' + game;
      } else {
        completeLink.removeAttribute('href');
      }
    }
    for (const promo of promotions) promo.hidden = !matchesFilters(promo, promo.dataset.search);
    for (const section of document.querySelectorAll('[data-promo-group]')) {
      section.hidden = !section.querySelector('[data-promo]:not([hidden])');
    }
    count.textContent = visible + ' ' + noun + (visible === 1 ? '' : 's');
    empty.hidden = visible !== 0;
    if (updateUrl) {
      const url = new URL(location.href);
      for (const {name, value} of controls) {
        if (value) url.searchParams.set(name, value);
        else url.searchParams.delete(name);
      }
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }
  form.hidden = false;
  filter(false);
  form.addEventListener('input', () => filter(true));
  form.addEventListener('change', () => filter(true));
  form.addEventListener('submit', event => { event.preventDefault(); filter(true); });
  form.addEventListener('reset', () => queueMicrotask(() => filter(true)));
})();
