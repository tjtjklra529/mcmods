// Only the five stand-alone Workshop projects can have a matching collection in Complete.
(() => {
  const form = document.querySelector('form[data-filters]');
  const note = document.querySelector('[data-addon-builds]');
  const actions = document.querySelector('.project-head .action-set');
  if (!form || !note || !actions) return;
  const builds = JSON.parse(note.dataset.addonBuilds);
  const link = note.querySelector('a');
  const guide = actions.querySelector('a[href^="https://wiki.mcmods.esmp.app/mods/"]');
  const shortcut = document.createElement('a');
  shortcut.className = 'button';
  shortcut.hidden = true;
  actions.prepend(shortcut);
  const value = name => form.elements.namedItem(name)?.value.trim() || '';

  form.addEventListener('releasefilter', ({detail: {game, loader, conflict}}) => {
    // filter.js and the project picker restore their own results on every change.
    note.hidden = shortcut.hidden = true;
    for (const a of [link, shortcut]) a.removeAttribute('href');
    const url = new URL(location.href);
    if (conflict || !game || url.hash.startsWith('#file-') || url.searchParams.has('edition') ||
        (value('role') && value('role') !== 'Primary') ||
        (value('channel') && value('channel') !== 'Release')) return;
    // Allow a typed version and loader. Never replace a file, source or pack search.
    const platform = new Set([game, loader?.toLowerCase(), 'mc', 'minecraft']);
    if (value('q') && !value('q').toLowerCase().split(/\s+/).every(term => platform.has(term))) return;
    const matches = builds.filter(([g, l, , onlyComplete]) =>
      game === g && (loader ? l === loader : onlyComplete));
    if (matches.length !== 1) return;
    const [, exact, id] = matches[0];
    const params = new URLSearchParams({game, loader:exact, edition:'Complete', q:id});
    link.href = shortcut.href = '/projects/grand-workshop/?' + params + '#file-' + id;
    link.textContent = 'View Complete #' + id + ' and its requirements';
    note.querySelector('span').textContent = exact + ' ' + game;
    note.hidden = false;
    shortcut.textContent = 'View Complete #' + id;
    shortcut.hidden = false;
    if (guide) {
      const target = new URL(guide.href);
      target.search = new URLSearchParams({mc:game, loader:exact, edition:'Complete'});
      guide.href = target.href;
    }
    // Keep the local ZIP links and counts. Only suppress a redundant empty state.
    const empty = document.querySelector('[data-empty]');
    if (empty) empty.hidden = true;
    const button = actions.querySelector('.pick-open');
    if (button?.disabled) button.hidden = true;
  });
})();
