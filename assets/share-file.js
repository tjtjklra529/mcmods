// Keep a release and the selected setup together. Never copy free text, unrelated
// URL parameters or a download action into the link sent to another player.
(() => {
  const form = document.querySelector('[data-filters]');
  if (!form) return;
  const projects = new Map(JSON.parse(form.dataset.projectLabels || '[]')
    .map(([id, , slug]) => [String(id), slug]));
  let selection = null;
  let active;
  function clear() {
    if (!active) return;
    clearTimeout(active.timer);
    active.button.classList.remove('link-saved');
    active.label.textContent = 'Copy file link';
    active.panel?.remove();
    active = null;
  }

  function manual(task, address) {
    if (task !== active) return;
    const label = document.createElement('label');
    label.className = 'share-manual';
    label.textContent = 'Copy this link to share the file and its details.';
    const field = document.createElement('input');
    field.readOnly = true;
    field.value = address;
    field.addEventListener('focus', () => field.select());
    label.append(field);
    task.panel = label;
    task.button.closest('.share-line').after(label);
    if (document.activeElement === task.button) {
      field.focus();
      field.select();
    }
  }

  async function copy(task, row, slug, id) {
    if (!selection || row.hidden || selection.conflict) return;
    clear();
    active = task;
    const url = new URL('/projects/' + slug + '/', 'https://mcmods.esmp.app');
    url.searchParams.set('q', id);
    const {game, loader, edition} = selection;
    if (game) url.searchParams.set('game', game);
    if (loader) url.searchParams.set('loader', loader);
    if (edition && slug === 'grand-workshop') url.searchParams.set('edition', edition);
    url.hash = 'file-' + id;
    try {
      await navigator.clipboard.writeText(url.href);
    } catch {
      manual(task, url.href);
      return;
    }
    if (task !== active) return;
    task.label.textContent = 'Link copied';
    task.button.classList.add('link-saved');
    task.timer = setTimeout(clear, 2600);
  }

  form.addEventListener('releasefilter', event => {
    const next = event.detail;
    if (active && (!active.button.isConnected || active.button.closest('li.file').hidden ||
        ['game', 'loader', 'edition', 'conflict'].some(k => selection[k] !== next[k]))) clear();
    selection = next;
    for (const row of document.querySelectorAll('li.file[data-file-match]')) {
      decorate(row, row.dataset.fileMatch);
    }
  });

  function decorate(row, id) {
    const slug = projects.get(row.dataset.owner);
    const meta = row.querySelector(':scope > div > .meta');
    if (!meta || !/^[a-z0-9-]+$/.test(slug || '') || !/^\d+$/.test(id)) return;
    const line = document.createElement('div');
    line.className = 'share-line';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'share-release';
    button.title = 'Share file #' + id + ' and its details';
    const label = document.createElement('span');
    label.textContent = 'Copy file link';
    label.setAttribute('role', 'status');
    const number = document.createElement('span');
    number.className = 'share-number';
    number.textContent = ' for #' + id;
    button.append(label, number);
    button.addEventListener('click', () => copy({button, label}, row, slug, id));
    meta.before(line);
    line.append(meta, button);
  }

  for (const row of document.querySelectorAll('li.file[data-record][data-owner]')) {
    decorate(row, row.id.slice(5));
  }
})();
