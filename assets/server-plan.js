// Progressive enhancement. The searchable file library remains available without the picker.
(() => {
  'use strict';
  const form = document.querySelector('[data-filters]');
  const panel = document.querySelector('[data-server-plan]');
  if (!panel || !form || form.hidden) return;
  const {projects, jars, packs, plans} = JSON.parse(document.querySelector('[data-server-data]').textContent);
  const el = key => panel.querySelector('[data-' + key + ']');
  const status = el('plan-status');
  const shortcuts = el('choices');
  const selection = el('selection');
  const rows = el('plan-rows');
  const copy = el('copy-plan');
  const field = el('plan-link');
  const result = el('copy-result');
  const controls = form.elements;
  let current;
  let revision = 0;
  let lastState, lastPair;

  function item(tag, text, cls) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  function setupURL({game, server}, slugs) {
    const url = new URL('/server-plugins/', location.origin);
    url.searchParams.set('game', game);
    url.searchParams.set('loader', server);
    if (slugs) url.searchParams.set('plugins', slugs.join(','));
    url.hash = 'setup';
    return url.href;
  }

  function address(slugs) {
    // filter.js owns game, loader and q. Only update the plugin subset here.
    const url = new URL(location.href);
    if (slugs) url.searchParams.set('plugins', slugs.join(','));
    else url.searchParams.delete('plugins');
    if (url.href !== location.href) history.replaceState(null, '', url.pathname + url.search + url.hash);
  }

  function shortcut(plan, title) {
    const a = item('a', title);
    a.href = setupURL(plan);
    shortcuts.append(a);
  }

  function suggest(game, server, searching) {
    const sameGame = plans.filter(p => p.game === game);
    if (searching) {
      status.textContent = 'Browsing file history. Clear the search to pick the latest plugins.';
      const exact = sameGame.find(p => p.server === server);
      if (exact) {
        const clear = item('button', 'Show latest', 'button');
        clear.type = 'button';
        clear.addEventListener('click', () => {
          controls.namedItem('q').value = '';
          controls.namedItem('q').dispatchEvent(new Event('input', {bubbles: true}));
          rows.querySelector('input')?.focus();
        });
        shortcuts.append(clear);
      }
    } else if (game && server) {
      if (game === '26.1.2' && server === 'CraftBukkit') {
        status.textContent = 'The CraftBukkit file for 26.1.2 is listed under Bukkit.';
        shortcut({game, server: 'Bukkit'}, 'See the Bukkit listing');
      } else {
        status.textContent = sameGame.length ? 'No matching release. Available server software for this version' :
          'No published plugin matches this version. Choose another Minecraft version.';
        for (const plan of sameGame) shortcut(plan, plan.server);
      }
    } else if (game) {
      status.textContent = sameGame.length ? 'Available for this version' : 'Choose a listed Minecraft version.';
      for (const plan of sameGame) shortcut(plan, plan.server + ' · ' + plan.picks.length);
    } else if (server) {
      const matches = plans.filter(p => p.server === server);
      status.textContent = matches.length ? 'Choose a Minecraft version' : 'Choose a listed server.';
      for (const plan of matches) shortcut(plan, plan.game);
    } else {
      status.textContent = 'Pick a version and server above or try a setup';
      for (const plan of plans.filter(p => p.server === 'Paper' && p.picks.length === 3)) {
        shortcut(plan, plan.server + ' ' + plan.game + ' · 3 plugins');
      }
    }
  }

  function wiki(project, plan, anchor) {
    const url = new URL(project.wiki);
    url.searchParams.set('mc', plan.game);
    url.searchParams.set('loader', plan.server === 'Bukkit' ? 'CraftBukkit' : plan.server);
    url.hash = anchor;
    return url.href;
  }

  function row(plan, pick, selected) {
    const jar = jars[pick.jar];
    const project = projects[jar.project];
    const pack = packs[pick.pack];
    const li = item('li');
    li.dataset.jar = pick.jar;
    const label = item('label');
    const box = item('input');
    box.type = 'checkbox';
    box.value = project.slug;
    box.checked = selected;
    box.dataset.pick = '';
    const image = item('img');
    image.src = project.image;
    image.alt = '';
    image.width = image.height = 54;
    const name = item('span');
    name.append(item('strong', project.name), item('small', 'Release ' + jar.version + ' · #' + pick.jar));
    label.append(box, image, name);
    const actions = item('div', '', 'sp-actions');
    const files = item('a', 'Download JAR', 'button');
    files.dataset.plugin = '';
    files.href = jar.url;
    files.title = jar.name;
    files.setAttribute('aria-label', 'Download JAR for ' + project.name + ' · ' + jar.name);
    const art = item('a', 'Optional ZIP');
    art.dataset.art = '';
    art.href = pack.url;
    art.title = pack.name;
    art.setAttribute('aria-label', 'Optional ZIP for ' + project.name + ' · ' + pack.name);
    const guide = item('a', 'Setup guide');
    guide.dataset.guide = '';
    const boss = jar.project === 1823067;
    guide.href = wiki(project, plan, boss ? 'cinder-server-' + plan.game.replaceAll('.', '-') : 'choose-your-files');
    guide.setAttribute('aria-label', 'Setup guide for ' + project.name);
    actions.append(files, art, guide);
    li.append(label, actions);
    if (pick.note) li.append(item('p', pick.note, 'sp-note'));
    return li;
  }

  function sync(changed = false) {
    revision++;
    const slugs = [];
    let first;
    for (const li of rows.children) {
      const box = li.querySelector('input');
      for (const node of li.querySelectorAll('.sp-actions, .sp-note')) node.hidden = !box.checked;
      if (!box.checked) continue;
      slugs.push(box.value);
      first ||= projects[jars[li.dataset.jar].project];
    }
    const count = slugs.length;
    panel.querySelector('.sp-install').hidden = !count;
    if (first) {
      el('check').href = wiki(first, current, 'server-files');
      el('combine').href = wiki(first, current, 'combine-packs');
    }
    copy.disabled = field.hidden = !count;
    field.value = count ? setupURL(current, slugs) : '';
    result.textContent = count ? count + (count === 1 ? ' plugin' : ' plugins') : 'Choose a plugin to share.';
    if (changed) {
      status.textContent = '';
      address(slugs);
    }
  }

  function refresh() {
    const game = controls.namedItem('game').value;
    const server = controls.namedItem('loader').value;
    const searching = Boolean(controls.namedItem('q').value.trim());
    const state = JSON.stringify([game, server, searching]);
    if (state === lastState) return;
    lastState = state;
    revision++;
    // A temporary search hides the picker. Keep its subset for the same pair only.
    const pair = JSON.stringify([game, server]);
    if (lastPair !== undefined && lastPair !== pair) address(null);
    lastPair = pair;
    const initial = new URLSearchParams(location.search);
    current = plans.find(p => p.game === game && p.server === server);
    shortcuts.replaceChildren();
    rows.replaceChildren();
    status.textContent = '';
    field.value = '';
    selection.hidden = true;
    panel.hidden = false;
    if (!current || searching) {
      suggest(game, server, searching);
      return;
    }
    const available = current.picks.map(p => projects[jars[p.jar].project].slug);
    let include = available;
    if (initial.has('plugins')) {
      const saved = initial.get('plugins');
      include = saved ? saved.split(',') : [];
      if (initial.getAll('plugins').length !== 1 || include.some(slug => !available.includes(slug))) {
        include = [];
        status.textContent = 'This link includes an unavailable plugin. Choose from the matching releases below.';
      }
    }
    el('plan-title').textContent = server + ' · Minecraft ' + game;
    el('java').textContent = 'Java ' + current.java;
    for (const [i, pick] of current.picks.entries()) rows.append(row(current, pick, include.includes(available[i])));
    selection.hidden = false;
    sync();
  }

  rows.addEventListener('change', () => sync(true));
  for (const type of ['change', 'input']) form.addEventListener(type, () => refresh());
  form.addEventListener('reset', () => setTimeout(() => refresh(), 0));
  field.addEventListener('click', () => field.select());
  copy.addEventListener('click', async () => {
    if (!field.value) return;
    const version = revision;
    try {
      await navigator.clipboard.writeText(field.value);
      if (version === revision) result.textContent = 'Link copied';
    } catch {
      if (version !== revision) return;
      field.focus();
      field.select();
      result.textContent = 'Copy the selected link';
    }
  });
  refresh();
})();
