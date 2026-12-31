// Progressive enhancement. The searchable file library remains available without the picker.
(() => {
  'use strict';
  const form = document.querySelector('[data-filters]');
  const panel = document.querySelector('[data-server-plan]');
  if (!panel || !form || form.hidden) return;
  const {projects, jars, packs, plans, hudArtwork} = JSON.parse(document.querySelector('[data-server-data]').textContent);
  const el = key => panel.querySelector('[data-' + key + ']');
  const status = el('plan-status');
  const shortcuts = el('choices');
  const selection = el('selection');
  const rows = el('plan-rows');
  const copy = el('copy-plan');
  const field = el('plan-link');
  const result = el('copy-result');
  const controls = form.elements;
  const copyList = el('copy-list');
  const list = el('plan-list');
  let current;
  let revision = 0;
  let lastState, lastPair;

  function item(tag, text, cls) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  }

  function setupURL({game, server}, slugs, hud) {
    const url = new URL('/server-plugins/', location.origin);
    url.searchParams.set('game', game);
    url.searchParams.set('loader', server);
    if (slugs) url.searchParams.set('plugins', slugs.join(','));
    setClient(url, hud);
    url.hash = 'setup';
    return url.href;
  }

  function address(slugs, hud, keepClient = false) {
    // filter.js owns game, loader and q. The client loader is independent of the server.
    const url = new URL(location.href);
    if (slugs) url.searchParams.set('plugins', slugs.join(','));
    else url.searchParams.delete('plugins');
    if (!keepClient) setClient(url, hud);
    if (url.href !== location.href) history.replaceState(null, '', url.pathname + url.search + url.hash);
  }

  function shortcut(plan, title) {
    const a = item('a', title);
    const choices = plan.picks?.find(p => p.huds)?.huds;
    a.href = setupURL(plan, null, choices && requestedHud(choices));
    shortcuts.append(a);
  }

  function suggest(game, server, searching) {
    const sameGame = plans.filter(p => p.game === game);
    if (searching) {
      status.textContent = 'Browsing file history. The setup checklist uses the latest releases for this server.';
      const exact = sameGame.find(p => p.server === server);
      if (exact) {
        const clear = item('button', 'Show latest setup', 'button');
        clear.type = 'button';
        clear.addEventListener('click', () => {
          // Preserve a platform typed alongside a name when returning to the picker.
          controls.namedItem('game').value = game;
          controls.namedItem('loader').value = server;
          controls.namedItem('q').value = '';
          if (/^#file-\d+$/.test(location.hash)) history.replaceState(history.state, '', '#setup');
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

  function wiki(project, plan, anchor, picks) {
    const url = new URL(project.wiki);
    url.searchParams.set('mc', plan.game);
    url.searchParams.set('loader', plan.server === 'Bukkit' ? 'CraftBukkit' : plan.server);
    if (picks) {
      url.searchParams.set('jars', picks.map(p => p.jar).join(','));
      url.searchParams.set('art', picks.map(p => p.pack).join(','));
    }
    url.hash = anchor;
    return url.href;
  }

  // A shared link without a client preference defaults to Fabric. A stale or
  // ambiguous preference must still ask for a loader when the link is copied.
  const chooseHud = {loader: 'choose'};
  const noHud = {loader: 'none'};
  function requestedHud(choices) {
    const requested = new URLSearchParams(location.search).getAll('hud');
    if (!requested.length) return null;
    if (requested.length === 1 && requested[0] === 'none') return noHud;
    return (requested.length === 1 && choices.find(c => c.loader === requested[0])) || chooseHud;
  }

  function artworkLink(plan, jar) {
    const original = jar.relicArtworkRoutes[plan.game];
    if (!original) return null;
    // Keep the selected server separate from the optional player HUD loader.
    const target = new URL(original);
    target.searchParams.set('mc', plan.game);
    target.searchParams.set('loader', plan.server);
    target.searchParams.set('engine', plan.server);
    return target;
  }

  function clientDisplay(plan, choices, jar) {
    const box = item('details');
    box.dataset.clientHud = '';
    const summary = item('summary', 'Optional Cinder Heart HUD for players');
    const body = item('div', '', 'sp-client');
    const help = item('p', 'See equipped Hearts above your hotbar. Put the client files in your Minecraft profile’s mods folder. Keep them out of the server’s plugins folder.');
    body.append(help);
    const selected = requestedHud(choices);
    const toggle = item('input');
    toggle.type = 'checkbox';
    toggle.dataset.hudToggle = '';
    toggle.autocomplete = 'off';
    toggle.checked = selected !== noHud;
    const include = item('label', '', 'sp-include');
    include.append(toggle, 'Include client mods in the checklist');
    body.append(include);
    const runtime = item('p');
    runtime.dataset.hudRuntime = '';
    runtime.setAttribute('aria-live', 'polite');
    const actions = item('div', '', 'sp-client-files');
    const cosmetic = item('p');
    cosmetic.dataset.heartOutlines = '';
    let choice = selected && selected !== noHud ? selected : choices[0];
    let picker;
    function display() {
      cosmetic.replaceChildren();
      cosmetic.hidden = true;
      if (picker) {
        picker.hidden = !toggle.checked;
        picker.querySelector('select').disabled = !toggle.checked;
      }
      if (!toggle.checked) {
        actions.replaceChildren();
        runtime.textContent = 'Players can join without installing the HUD. The shared checklist leaves out the client files.';
        return;
      }
      if (choice === chooseHud) {
        actions.replaceChildren();
        runtime.textContent = 'This link needs one supported client loader for Minecraft ' + plan.game +
          '. Choose your loader or skip the HUD. The server plugin works either way.';
        return;
      }

      runtime.textContent = 'Minecraft ' + plan.game + ' · ' + choice.runtime;
      const link = item('a', 'Download ' + choice.loader + ' HUD', 'button');
      link.dataset.hudDownload = '';
      link.href = choice.url;
      link.title = choice.name;
      actions.replaceChildren(link);
      if (choice.api) {
        const dependency = item('a', 'Required · ' + choice.api.name);
        dependency.dataset.hudApi = '';
        dependency.href = choice.api.url;
        actions.append(dependency);
      }
      const guide = artworkLink(plan, jar);
      if (guide && hudArtwork.pairs[choice.id]?.some(([g,l]) => g === plan.game && l === choice.loader)) {
        const visit = new URL(hudArtwork.routes[choice.id]);
        visit.search = guide.search;
        visit.searchParams.set('heartHud', choice.id);
        const preview = item('a', 'Preview ' + choice.loader + ' icon');
        preview.href = visit.href;
        const pack = item('a', 'Heart Outlines ZIP');
        pack.href = hudArtwork.url;
        pack.title = hudArtwork.name;
        cosmetic.append('Optional player artwork · ', pack, ' · ', preview,
          '. Enable in Resource Packs above the HUD. Only the counter icon changes. Checked from files.');
        cosmetic.hidden = false;
      }
    }
    if (choices.length > 1 || selected === chooseHud) {
      const label = item('label', 'Client loader');
      const menu = item('select');
      menu.dataset.hudLoader = '';
      menu.autocomplete = 'off';
      if (selected === chooseHud) {
        const prompt = new Option('Choose a loader', chooseHud.loader);
        prompt.disabled = true;
        menu.add(prompt);
      }
      for (const choice of choices) menu.add(new Option(choice.loader, choice.loader));
      menu.value = choice.loader;
      menu.addEventListener('change', () => {
        choice = choices.find(c => c.loader === menu.value) || chooseHud;
        display();
      });
      picker = label;
      label.append(menu);
      body.append(label);
    }
    toggle.addEventListener('change', display);
    display();
    body.append(runtime, actions, cosmetic);
    box.append(summary, body);
    box.open = Boolean(selected);
    return box;
  }

  function selectedHud(picks) {
    const options = picks.find(p => p.huds)?.huds;
    if (!options) return null;
    if (rows.querySelector('[data-hud-toggle]')?.checked === false) return noHud;
    const loader = rows.querySelector('[data-hud-loader]')?.value;
    if (loader === undefined) return options[0];
    return options.find(h => h.loader === loader) || chooseHud;
  }

  function setClient(url, hud) {
    if (hud && hud.loader !== 'Fabric') url.searchParams.set('hud', hud.loader);
    else url.searchParams.delete('hud');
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
    if (boss && jar.relicArtworkRoutes[plan.game]) {
      const relics = item('a', 'Customize item outlines');
      relics.dataset.relics = pick.jar;
      relics.href = artworkLink(plan, jar).href;
      actions.append(relics);
    }
    if (jar.project === 1822067) {
      const gear = item('a', 'Plan gear and supplies');
      gear.dataset.outfit = pick.jar;
      gear.href = wiki(project, plan, 'gear-list');
      actions.append(gear);
    }
    if (jar.project === 1822031) {
      const harvest = item('a', 'Plan a harvest');
      harvest.dataset.harvest = pick.jar;
      harvest.href = wiki(project, plan, 'harvest-planner');
      actions.append(harvest);
    }
    li.append(label, actions);
    if (pick.note) li.append(item('p', pick.note, 'sp-note'));
    if (boss && pick.huds) li.append(clientDisplay(plan, pick.huds, jar));
    if (boss && !pick.huds && requestedHud([]) === chooseHud) {
      li.append(item('p', 'No Cinder Heart HUD is listed for Minecraft ' + plan.game +
        '. You can use the server plugin on its own.', 'sp-note'));
    }
    return li;
  }

  const configPanel = el('pack-setup');
  const config = el('config');
  const configStatus = el('config-status');
  const copyConfig = el('copy-config');

  function setOffer(picks) {
    configStatus.textContent = config.value = '';
    el('config-label').textContent = el('config-path').textContent = el('config-help').textContent = '';
    configPanel.hidden = copyConfig.disabled = true;
    configPanel.open = false;
    if (picks.length !== 1) return;
    const pick = picks[0], pack = packs[pick.pack];
    const project = jars[pick.jar].project;
    const folder = {1823067: 'CinderTyrant', 1822031: 'HeedlessHorticulture', 1822067: 'UsefulStuff'}[project];
    if (!folder || !pack.direct || !/^[a-f0-9]{40}$/.test(pack.sha1)) return;
    const url = JSON.stringify(pack.direct);
    const hash = JSON.stringify(pack.sha1);
    // Useful Stuff reads flat keys. The other two plugins use a nested resource-pack section.
    const lines = project === 1822067
      ? ['resource-pack-url: ' + url, 'resource-pack-sha1: ' + hash,
        'offer-pack-on-join: true', 'require-resource-pack: false']
      : ['resource-pack:', '  url: ' + url, '  sha1: ' + hash];
    if (project === 1823067) lines.push('  offer-on-join: true');
    config.value = lines.join('\n');
    el('config-path').textContent = 'plugins/' + folder + '/config.yml';
    el('config-label').textContent = 'ZIP #' + pick.pack;
    el('config-help').textContent = (project === 1822031
      ? 'Keep all 40 SHA-1 characters inside the quotes. A typo can skip the hash check. '
      : '') + 'Use one pack sender. Restart the server and rejoin to check the offer.';
    configPanel.hidden = copyConfig.disabled = false;
  }

  function combinedOffer(picks) {
    const ids = picks.map(p => jars[p.jar].project);
    const cinder = ids.includes(1823067);
    const steps = ['For a server offer, host the combined ZIP at a direct HTTPS address. Use its own SHA-1 and let ' +
      (cinder ? 'Cinder Tyrant' : 'Heedless Horticulture') + ' send it.'];
    if (cinder && ids.includes(1822031)) steps.push('Clear the pack URL and SHA-1 in Heedless Horticulture.');
    if (ids.includes(1822067)) {
      steps.push('In plugins/UsefulStuff/config.yml set offer-pack-on-join and require-resource-pack to false.');
      steps.push('Set resource-pack-url and resource-pack-sha1 to "" so /usefulstuff pack cannot replace the combined ZIP.');
    }
    return steps.join(' ');
  }

  function checklist(picks) {
    const software = current.server === 'Bukkit' ? 'CraftBukkit (Bukkit listing)' : current.server;
    const lines = [
      'Pixistone (TurtleThePro820) · Server setup',
      software + ' · Minecraft ' + current.game + ' · Java ' + current.java,
      '',
      el('install-note').textContent
    ];
    for (const pick of picks) {
      const jar = jars[pick.jar], pack = packs[pick.pack];
      const project = projects[jar.project];
      lines.push('', project.name + ' ' + jar.version,
        '[ ] Server JAR #' + pick.jar + ' · ' + jar.name, jar.url,
        '[ ] Optional artwork #' + pick.pack + ' · ' + pack.name, pack.url,
        'Setup guide', rows.querySelector('[data-jar="' + pick.jar + '"] [data-guide]').href);
      if (jar.project === 1822031) lines.push('Plan a harvest', wiki(project, current, 'harvest-planner'));
      if (jar.project === 1822067) lines.push('Plan gear and supplies', wiki(project, current, 'gear-list'));
      if (pick.note) lines.push(pick.note);
    }
    lines.push('', el('art-note').textContent);
    if (picks.length > 1) lines.push('Combine the artwork', el('combine').href);
    if (!configPanel.hidden) {
      lines.push('', 'Optional pack on join · ZIP #' + picks[0].pack, el('config-guide').textContent,
        el('config-path').textContent, '', config.value, '', el('config-help').textContent, '');
    }
    const hud = selectedHud(picks);
    if (hud === chooseHud) {
      lines.push('', 'Optional Cinder Heart HUD skipped. Choose a client loader on the setup page to include it.');
    } else if (hud && hud !== noHud) {
      lines.push('', 'Optional Cinder Heart HUD · client only · ' + hud.runtime,
        'Put these files in the player’s mods folder. Keep them out of the server’s plugins folder.',
        '[ ] HUD #' + hud.id + ' · ' + hud.name, hud.url);
      if (hud.api) lines.push('[ ] Required for this HUD · ' + hud.api.name + ' · #' + hud.api.id, hud.api.url);
    }
    lines.push('Check these exact files', el('check').href,
      '', 'Latest releases for these plugins', field.value);
    return lines.join('\n');
  }

  function sync(changed = false, clientOnly = false) {
    revision++;
    const slugs = [];
    for (const li of rows.children) {
      const box = li.querySelector('input');
      for (const node of li.querySelectorAll('.sp-actions, .sp-note, [data-client-hud]')) node.hidden = !box.checked;
      if (box.checked) slugs.push(box.value);
    }
    const picks = current.picks.filter(p => slugs.includes(projects[jars[p.jar].project].slug));
    const count = picks.length;
    const check = el('check'), combine = el('combine');
    panel.querySelector('.sp-install').hidden = !count;
    combine.hidden = count < 2;
    check.removeAttribute('href');
    combine.removeAttribute('href');
    if (count) {
      const first = projects[jars[picks[0].jar].project];
      check.href = wiki(first, current, 'server-files', picks);
      if (count > 1) combine.href = wiki(first, current, 'combine-packs', picks);
    }
    const sharedFood = [1822031, 1822067].every(id => picks.some(p => jars[p.jar].project === id));
    const hasBoss = picks.some(p => jars[p.jar].project === 1823067);
    const art = [];
    if (count === 1) {
      art.push(hasBoss
        ? 'To use the custom boss model, have Cinder Tyrant offer the ZIP on join. Everyone in the boss’s world must accept and load it.'
        : 'Artwork is optional. Players can enable the ZIP in resourcepacks, or you can offer it when they join.');
    } else if (count > 1) {
      if (sharedFood) art.push('Heedless Horticulture and Useful Stuff both change cooked chicken and golden apples.');
      art.push('Combine the artwork and turn off the original ZIPs. For local artwork, enable only the combined ZIP in resourcepacks.');
      art.push(combinedOffer(picks));
      if (hasBoss) art.push('For the custom boss model, everyone in the boss’s world must accept and load the server offer.');
    }
    el('art-note').textContent = art.join(' ');
    el('art-note').classList.toggle('sp-conflict', sharedFood);
    // Switching the player's loader leaves the pack settings panel intact.
    if (!clientOnly) setOffer(picks);
    copyList.disabled = copy.disabled = field.hidden = !count;
    const hud = selectedHud(picks);
    field.value = count ? setupURL(current, slugs, hud) : '';
    list.hidden = true;
    list.value = count ? checklist(picks) : '';
    result.textContent = count ? count + (count === 1 ? ' plugin' : ' plugins') : 'Choose a plugin to share.';
    if (changed) {
      status.textContent = '';
      address(slugs, hud);
    }
  }

  function refresh() {
    // filter.js runs first on load and on each form event. Fall back to the
    // menus if the browser still has the previous release of that script.
    const {game, server, searching, conflict} = form.dataset.serverFilter
      ? JSON.parse(form.dataset.serverFilter)
      : {game: controls.namedItem('game').value, server: controls.namedItem('loader').value,
         searching: Boolean(controls.namedItem('q').value.trim()), conflict: false};
    const target = location.hash.match(/^#file-(\d+)$/)?.[1];
    const previous = Boolean(target && document.getElementById('file-' + target) && !searching);
    const state = JSON.stringify([game, server, searching, conflict, previous, target]);
    if (state === lastState) return;
    lastState = state;
    revision++;
    // A temporary search hides the picker. Keep its subset for the same pair only.
    const pair = JSON.stringify([game, server]);
    if (!conflict) {
      if (lastPair !== undefined && lastPair !== pair) address(null, null, Boolean(game || server));
      lastPair = pair;
    }
    const initial = new URLSearchParams(location.search);
    current = plans.find(p => p.game === game && p.server === server);
    shortcuts.replaceChildren();
    rows.replaceChildren();
    status.textContent = '';
    field.value = list.value = '';
    list.hidden = true;
    selection.hidden = true;
    setOffer([]);
    result.textContent = '';
    panel.hidden = false;
    if (conflict) {
      status.textContent = document.querySelector('[data-choose-filter]')
        ? 'Choose a filter above to see the matching plugins.'
        : 'Match the Minecraft version and server in the search and menus to pick plugins.';
      return;
    }
    if (!current || searching || previous) {
      suggest(game, server, searching || previous);
      return;
    }
    const available = current.picks.map(p => projects[jars[p.jar].project].slug);
    let include = available;
    if (initial.has('plugins')) {
      const saved = initial.get('plugins');
      include = saved ? saved.split(',') : [];
      if (initial.getAll('plugins').length !== 1 || new Set(include).size !== include.length || include.some(slug => !available.includes(slug))) {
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

  rows.addEventListener('change', event => sync(true, event.target.matches('[data-hud-loader], [data-hud-toggle]')));
  for (const type of ['change', 'input']) form.addEventListener(type, () => refresh());
  form.addEventListener('reset', () => setTimeout(() => {
    address(null);
    lastState = lastPair = undefined;
    refresh();
  }, 0));
  // A hash navigation can retain an earlier checklist after a later filter
  // edit replaced the current history entry. Restore that entry's own subset.
  function restore() {
    const href = location.href;
    setTimeout(() => {
      if (location.href !== href) return;
      // The library owns parsing. Replaying only the first value would revive
      // a checklist that the recipient still needs to disambiguate.
      lastState = lastPair = undefined;
      form.dispatchEvent(new Event('restorefilters'));
      refresh();
    }, 0);
  }
  window.addEventListener('popstate', restore);
  window.addEventListener('hashchange', restore);
  window.addEventListener('pageshow', event => { if (event.persisted) restore(); });
  field.addEventListener('click', () => field.select());
  list.addEventListener('click', () => list.select());
  config.addEventListener('click', () => config.select());
  async function copyText(source, success) {
    if (!source.value) return;
    const version = ++revision;
    const message = source === config ? configStatus : result;
    configStatus.textContent = '';
    list.hidden = true;
    try {
      await navigator.clipboard.writeText(source.value);
      if (version === revision) message.textContent = success;
    } catch {
      if (version !== revision) return;
      source.hidden = false;
      source.focus();
      source.select();
      message.textContent = source === config ? 'Copy the selected settings' :
        source === field ? 'Copy the selected link' : 'Copy the selected checklist';
    }
  }
  copy.addEventListener('click', () => copyText(field, 'Link copied'));
  copyConfig.addEventListener('click', () => copyText(config, 'Settings copied'));
  copyList.addEventListener('click', () => copyText(list, 'Checklist copied'));
  refresh();
})();
