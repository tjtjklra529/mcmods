(() => {
  'use strict';
  const dialog = document.getElementById('download-picker');
  if (!dialog || typeof dialog.showModal !== 'function') return;
  const projects = JSON.parse(document.getElementById('download-options').textContent);
  const el = key => dialog.querySelector('#pick-' + key);
  const slider = el('game'), platform = el('loader'), edition = el('edition'), snapshots = el('snap');
  const files = dialog.querySelector('.pick-files'), tip = dialog.querySelector('.pick-tip');
  const one = el('one'), both = el('both');
  const defaultLabel = one.textContent;
  const unique = values => [...new Set(values)];
  const stable = game => /^\d+(\.\d+)+$/.test(game);
  function compare(a, b) {
    const stage = value => {
      const m = /^([0-9.]+) (Snapshot|Pre-Release|Release Candidate) ([0-9]+)$/.exec(value);
      return m ? [m[1], {'Snapshot':0, 'Pre-Release':1, 'Release Candidate':2}[m[2]], Number(m[3])] : [value,3,0];
    };
    const x = stage(a), y = stage(b);
    return x[0].localeCompare(y[0], 'en', {numeric:true}) || x[1] - y[1] || x[2] - y[2];
  }
  let project, versions, choices, filters = {}, pack, preferred = '';
  const row = () => choices.find(([g, l]) => g === versions[slider.value] && l === platform.value);
  const plugin = () => project.kind === 'Server plugin';
  const opt = (value, label = value) => new Option(label, value);
  // Enhance the existing picker. With scripting off the file lists still work.
  const body = dialog.querySelector('.pick-body');
  const versionLine = dialog.querySelector('.pick-version');
  const versionLabel = versionLine.querySelector('label');
  const platformLine = platform.closest('label');
  const exact = document.createElement('select');
  exact.id = 'pick-exact';
  exact.setAttribute('aria-label', 'Exact Minecraft version');
  versionLine.append(exact);
  const order = document.createElement('button');
  order.type = 'button';
  order.id = 'pick-order';
  order.setAttribute('aria-pressed', 'false');
  const fieldHead = document.createElement('div');
  fieldHead.className = 'pick-field-head';
  versionLine.before(fieldHead);
  const afterTrack = document.createComment('loader position');
  platformLine.before(afterTrack);
  const extras = document.createElement('div');
  extras.className = 'pick-additions';
  tip.after(extras);
  // Announce the selected build or the issue once, without reading out every pack.
  files.removeAttribute('aria-live');
  files.removeAttribute('aria-atomic');
  const status = document.createElement('div');
  status.className = 'pick-status';
  status.setAttribute('role','status');
  status.setAttribute('aria-atomic','true');
  body.append(status);
  let byLoader = false;
  let unavailable = '';
  let conflict = false;
  let availableLoaders;
  const shown = () => versions[slider.valueAsNumber];
  const wantedGame = () => unavailable || shown();
  function setOrder(active, canChange) {
    byLoader = active && canChange;
    order.hidden = !canChange;
    order.setAttribute('aria-pressed', String(byLoader));
    order.textContent = plugin() ? 'Server first' : 'Loader first';
    if (order.isConnected && (fieldHead.nextElementSibling === platformLine) === byLoader) return;
    if (byLoader) {
      fieldHead.after(platformLine);
      versionLine.prepend(versionLabel);
      fieldHead.replaceChildren(el('platform'), order);
      platform.setAttribute('aria-label',plugin() ? 'Server software' : 'Loader');
    } else {
      afterTrack.after(platformLine);
      platformLine.prepend(el('platform'));
      fieldHead.replaceChildren(versionLabel, order);
      platform.removeAttribute('aria-label');
    }
  }
  function note(text, className) {
    const p = document.createElement('p');
    p.className = className;
    p.textContent = text;
    files.append(p);
    if (className === 'pick-warning' || className === 'pick-hint') status.textContent = text;
    return p;
  }
  function fileLink(label, file) {
    const p = note('', 'pick-link');
    const link = document.createElement('a');
    link.href = file.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = label;
    p.append(link, document.createTextNode(file.name));
  }
  function linkList(rows, className) {
    const list = document.createElement('ul');
    list.className = className;
    for (const [label, url] of rows) {
      const item = document.createElement('li');
      const link = document.createElement('a');
      link.href = url;
      link.textContent = label;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      item.append(link);
      list.append(item);
    }
    return list;
  }
  function showRequirements(file) {
    if (!file.requires?.length) {
      if (file.needs) tip.textContent = 'Check install requirements for dependencies.';
      return;
    }
    note('Also required', 'pick-required-title');
    files.append(linkList(file.requires, 'pick-required'));
    tip.textContent = file.addon
      ? 'Install one copy of Core with this add-on. If you have Grand Workshop Complete, skip both.'
      : 'Open the links above for any required files you still need.';
  }
  function showBottlePack(file) {
    const row = document.createElement('section');
    row.className = 'pick-art';
    row.setAttribute('aria-label', 'Optional IDEAS artwork');
    const [title, url] = file.bottlePack;
    const links = linkList([[title,url]], 'pick-extras');
    const choice = links.querySelector('a');
    choice.title = title;
    choice.textContent = 'Vanilla bottles and dyes · ZIP';
    const guide = linkList([['Setup & colors',file.bottleGuide]], 'pick-bottles');
    const info = document.createElement('p');
    info.textContent = 'Optional. Enable the ZIP above IDEAS in Options → Resource Packs.';
    const scope = document.createElement('p');
    scope.textContent = file.bottleNote;
    row.append(links, info, scope, guide);
    extras.append(row);
  }


  function showExtras(file) {
    if (file.server) {
      one.textContent = 'Download client ZIP';
      const server = one.cloneNode(false);
      server.id = 'pick-server';
      server.textContent = 'Download dedicated server ZIP';
      server.href = project.files[file.server].url;
      one.after(server);
      tip.textContent = 'Choose the client ZIP to import in CurseForge or the server ZIP to host a game.';
    }
    if (file.bottlePack) showBottlePack(file);
    for (const info of file.dataPacks || []) {
      const details = document.createElement('details'), summary = document.createElement('summary');
      const help = document.createElement('p');
      details.className = 'pick-world';
      summary.textContent = 'Optional world data pack · ' + info.title;
      help.textContent = info.hint;
      const links = [[info.name, info.url]];
      if (info.setup) links.push(['Host setup for this file', info.setup]);
      details.append(summary, help, linkList(links, 'pick-world-links'));
      extras.append(details);
    }
    const remaining = file.bottlePack
      ? file.optional.filter(([,url]) => url !== file.bottlePack[1])
      : file.optional;
    if (remaining?.length) {
      const details = document.createElement('details');
      details.className = 'pick-optional';
      const summary = document.createElement('summary');
      summary.textContent = remaining.length === 1 ? 'Optional resource pack' :
        'Optional resource packs (' + remaining.length + ')';
      const help = document.createElement('p');
      help.textContent = 'Put the ZIP in your client’s resourcepacks folder and enable it in Options.';
      if (file.optionalHint) help.textContent += ' ' + file.optionalHint;
      const packs=linkList(remaining, 'pick-extras');
      details.append(summary, packs, help);
      if (file.porterGuide) {
        const compare=linkList([['Compare Porter kit artwork',file.porterGuide]],'pick-porter');
        const status=document.createElement('p');
        status.textContent=file.porterHint;
        if(file.porterAlternative){
          const label=document.createElement('label');
          label.textContent='Porter kit artwork · Choose one ';
          const choice=document.createElement('select');
          choice.id='pick-porter-style';
          choice.add(new Option('3D field case','case'));
          choice.add(new Option('Flat toolbox','toolbox'));
          const link=[...packs.querySelectorAll('a')].find(a=>a.href===file.porterPack[1]);
          choice.addEventListener('change',()=>{
            const alt=choice.value==='toolbox' && file.porterAlternative;
            const [name,url]=alt?alt.pack:file.porterPack;
            link.href=url;
            link.textContent=name;
            compare.querySelector('a').href=alt?alt.guide:file.porterGuide;
            status.textContent=alt?alt.hint:file.porterHint;
          });
          label.append(choice);
          details.insertBefore(label,packs);
        }
        details.append(status,compare);
      }
      if (file.shapesGuide) {
        details.append(linkList([['Compare Material Shapes for this file',file.shapesGuide]], 'pick-shapes'));
      }
      if (file.storageGuide) {
        details.append(linkList([['See the blocks and count materials',file.storageGuide]], 'pick-storage'));
      }
      if (file.toolMarksGuide) {
        details.append(linkList([['Compare tool icons and mining requirements',file.toolMarksGuide]], 'pick-tool-marks'));
      }
      if (file.clusterGuide) {
        details.append(linkList([['Compare Nether and End ores',file.clusterGuide]], 'pick-clusters'));
      }
      if (file.lensReadingsGuide) {
        details.append(linkList([['Plot a Lens signal',file.lensReadingsGuide]], 'pick-lens-readings'));
      }
      if (file.fireboxGuide) {
        details.append(linkList([['Firebox Doors setup for this file',file.fireboxGuide]], 'pick-firebox'));
      }
      if (file.applianceGuide) {
        details.append(linkList([['See Appliance Icons for this file',file.applianceGuide]], 'pick-appliance'));
      }
      if (file.grainGuide) {
        details.append(linkList([['Compare 16 Grain & Glaze finishes',file.grainGuide]], 'pick-grain'));
      }
      if (file.toolGuides) details.append(linkList(file.toolGuides,'pick-tools'));
      if (file.germanGuide) {
        details.append(linkList([['German names for this file',file.germanGuide]], 'pick-german'));
      }
      if (file.arrowsGuide) {
        details.append(linkList([['Floor marker directions and setup',file.arrowsGuide]], 'pick-arrows'));
      }
      if (file.callsGuide) {
        details.append(linkList([['See Cinder Calls for this file',file.callsGuide]], 'pick-calls'));
      }
      if (file.outlineGuide) {
        details.append(linkList([['Check Relic Outlines for this file',file.outlineGuide]], 'pick-outlines'));
      }
      if (file.relicGuide) {
        details.append(linkList([['Cinder Relics setup',file.relicGuide]], 'pick-relic'));
      }
      if (file.loftGuide) {
        details.append(linkList([['Climbworks Joinery setup',file.loftGuide]], 'pick-loft'));
      }
      if (file.glazingGuide) {
        details.append(linkList([['Glass Turning Names setup for this file',file.glazingGuide]], 'pick-glazing'));
      }
      if (file.chimneyGuide) {
        details.append(linkList([['Chimney Caps setup for this file',file.chimneyGuide]], 'pick-chimney'));
      }
      if (file.labelGuide) {
        details.append(linkList([['Workshop Labels setup for this file',file.labelGuide]], 'pick-labels'));
      }
      extras.append(details);
    }
  }
  function showCinder(game, server, jar, file, pack) {
    const site = 'https://wiki.mcmods.esmp.app/mods/';
    const guide = site + 'cinder-tyrant-server-edition/';
    const support = site + 'cinder-tyrant-server-hud-and-resources/?mc=' + game;
    const plan = '/server-plugins/?' + new URLSearchParams({game,loader:server,plugins:'cinder-tyrant-server-edition'}) + '#setup';
    const huds = project.heartClients[game];
    const intro = note('', 'pick-ct-pack');
    if (pack.sharedName && pack.sharedName !== game) {
      intro.textContent = 'The ZIP marked ' + pack.sharedName + ' also covers ' + game + '. ';
    }
    const a = (label,url) => {
      const link = document.createElement('a');
      link.textContent=label; link.href=url; link.target='_blank'; link.rel='noopener noreferrer';
      return link;
    };
    if (file.blankPack) {
      intro.append('New server? Set the pack URL and SHA-1 in config.yml before using /cindertyrant pack. ',
        a('Set up the pack', support + '#troubleshoot-the-server-pack'));
    } else {
      intro.append('Use /cindertyrant pack in game. ',
        a('Check the pack offer', support + '#troubleshoot-the-server-pack'));
    }
    const actions = note('', 'pick-ct-links');
    actions.append(a('Server checklist', plan), a('Check your summon site', guide+'?ctFile='+jar+'#summon-site'));
    const artwork = file.relicArtworkRoutes[game], outline = project.hudArtwork;
    const relics = artwork && new URL(artwork);
    if (relics) {
      // The guide filters releases by loader and artwork by engine.
      relics.searchParams.set('mc', game);
      relics.searchParams.set('loader', server);
      relics.searchParams.set('engine', server);
      note('', 'pick-ct-relics').append(a('Customize server item outlines', relics.href));
    }
    const panel=document.createElement('details'), summary=document.createElement('summary');
    panel.className='pick-ct-players';
    summary.textContent=huds.length ? 'Players · Optional Heart HUD' : 'Players · Vanilla client';
    panel.append(summary);
    const line = text => {
      const p=document.createElement('p'); p.textContent=text; panel.append(p); return p;
    };
    line('For the custom boss model, everyone in the world needs to accept the server’s pack and let it load.');
    if (huds.length) {
      line('Vanilla players can skip this. For a Heart counter, put one HUD and its dependencies in your client’s mods folder.');
      for (const hud of huds) {
        const option = line('');
        option.className='pick-ct-client';
        option.append(a(hud.loader+' HUD',hud.url));
        if (hud.api) option.append(' + ',a(hud.api.name,hud.api.url));
        const runtime=document.createElement('span');
        runtime.textContent=hud.runtime;
        option.append(runtime);
      }
      const matched = huds.filter(hud => outline.pairs[hud.id]?.some(([g,l]) => g === game && l === hud.loader));
      if (relics && matched.length) {
        const extra = line('For the counter icon only. ');
        extra.className = 'pick-ct-outlines';
        extra.append(a('Heart Outlines ZIP', outline.url), ' · Optional. Enable in Resource Packs above the HUD. Checked from files.');
        for (const hud of matched) {
          const preview = new URL(outline.routes[hud.id]);
          preview.search = relics.search;
          preview.searchParams.set('heartHud', hud.id);
          extra.append(' ', a('Preview on ' + hud.loader, preview.href));
        }
      }
      if (huds.some(h=>[9979170,9979172].includes(h.id))) line('Remove the earlier 0.0.1 HUD before installing 0.0.2.');
    } else line('No matching Heart HUD is published for '+game+'. You can still equip Hearts.');
    files.append(panel);
    note('After respawning, wait for your health bar to settle before equipping a Heart or you could lose the item.', 'pick-ct-heart');
    tip.textContent='Opens the plugin and artwork on CurseForge. Put only the plugin JAR in the server’s plugins folder.';
  }

  function clearFile() {
    files.replaceChildren();
    extras.replaceChildren();
    status.textContent = '';
    pack = null;
    both.hidden = true;
    el('server')?.remove();
    one.textContent = defaultLabel;
    one.hidden = true;
    one.removeAttribute('href');
    el('details').hidden = true;
    el('details').removeAttribute('href');
    tip.textContent = '';
  }
  function renderFile() {
    const match = row();
    clearFile();
    if (unavailable || conflict) {
      const current = shown();
      const reason = unavailable
        ? 'Minecraft ' + unavailable + ' is unavailable with these settings.'
        : 'Those filters have no matching download.';
      const pick = !platform.value && !platform.disabled;
      const instruction = pick ? (plugin() ? ' Choose server software for ' : ' Choose a loader for ') + current + '.' : ' Check the version before continuing.';
      note(reason + instruction, 'pick-warning');
      status.textContent = reason + instruction;
      if (match) {
        const accept = document.createElement('button');
        accept.type = 'button';
        accept.className = 'pick-use';
        accept.textContent = 'Use ' + [current, platform.value, edition.value].filter(Boolean).join(' · ');
        accept.onclick = () => {
          confirmGame();
          (both.hidden ? one : both).focus({preventScroll:true});
        };
        files.append(accept);
      }
      return;
    }
    if (!match) {
      if (preferred) {
        const action = plugin() ? 'Choose different server software' : 'Choose another loader';
        note(preferred + ' is unavailable for Minecraft ' + versions[slider.value] + '. ' +
          action + ' or change the version.', 'pick-warning');
        return;
      }
      note(plugin() ? 'Choose your server software to see the plugin and resource pack.' :
        'Choose a loader to see the matching file.', 'pick-hint');
      return;
    }
    const [game, loader, kind, id, pair] = match;
    status.textContent = [game, loader, kind, pair ? 'Plugin and resource pack' : 'File ready'].filter(Boolean).join(' · ');
    const file = project.files[id];
    pack = pair && project.files[pair];
    const query = new URLSearchParams({game});
    if (loader) query.set('loader', loader);
    if (kind) query.set('edition', kind);
    const details = el('details');
    details.hidden = false;
    details.href = project.route + '?' + query + '#file-' + id;
    details.textContent = file.needs ? 'Install requirements' : 'File details';
    if (file.channel !== 'Release') note(file.channel + ' build', 'pick-warning');
    if (!stable(game)) note(game.includes(' Snapshot ') ? 'Minecraft snapshot' : 'Minecraft preview', 'pick-warning');
    const profile = project.profiles?.[[id, game, loader].join('|')];
    if (profile) {
      note(profile, 'pick-profile');
      if (project.route === '/projects/praseodymium/' &&
          ['1.19.2','1.20.1','1.20.3','1.20.4'].includes(game) && profile.endsWith('Java 21')) {
        note('If your launcher uses Java 17, choose Java 21 for this instance.', 'pick-warning');
      }
    }
    if (pack) {
      fileLink('Plugin', file);
      fileLink('Resource pack', pack);
      both.hidden = false;
      tip.textContent = 'Opens two CurseForge downloads. The JAR goes on the server. Players can use the optional ZIP.';
      if (project.heartClients) showCinder(game, loader, id, file, pack);
    } else {
      note(file.name, 'pick-name');
      one.href = file.url;
      one.hidden = false;
      for (const [title,warning,href,label] of file.inventoryNotices || []) {
        const p = note('', 'pick-warning');
        p.dataset.inventoryNotice = title;
        const strong = document.createElement('strong');
        strong.textContent = title+' ';
        const a = document.createElement('a');
        a.href=href; a.target='_blank'; a.rel='noopener noreferrer'; a.textContent=label;
        p.append(strong,warning+' ',a);
      }
      showRequirements(file);
      // Reuse the exact file card. The homepage has no project file cards.
      if (location.pathname === project.route) {
        const shared = document.querySelector('#file-' + id + ' [data-shared-fabric="' + id + '"]');
        if (shared) {
          const hint = shared.cloneNode(true);
          hint.className = 'pick-tip';
          files.append(hint);
          tip.textContent = file.addon ? 'Use Core with this add-on. Skip both if you have Complete.' : '';
        }
      }
      showExtras(file);
    }
  }
  function updateGame() {
    const game = shown();
    exact.value = game;
    el('version').textContent = game;
    slider.setAttribute('aria-valuetext', game);
    const hasRange = versions.length > 1;
    slider.disabled = !hasRange;
    exact.hidden = !hasRange;
    el('version').hidden = hasRange;
    versionLabel.htmlFor = hasRange ? exact.id : slider.id;
    slider.setAttribute('aria-label','Minecraft version');
    el('back').disabled = +slider.value === 0;
    el('next').disabled = +slider.value === versions.length - 1;
    slider.style.setProperty('--pos', (hasRange ? 100 * slider.valueAsNumber / (versions.length - 1) : 100) + '%');
    const labels = dialog.querySelector('.pick-ends');
    labels.firstElementChild.textContent = hasRange ? versions[0] : 'Only supported version';
    labels.lastElementChild.textContent = hasRange ? versions.at(-1) : '';
    // A loader suggested by a single-file release is temporary. Only an explicit
    // loader preference can narrow the set of Minecraft versions.
    const options = byLoader ? availableLoaders : choices.filter(([v]) => v === game).map(([,l]) => l).sort();
    const optional = options.length === 1 && options[0] === '';
    platform.replaceChildren(...options.map(v => opt(v, v || 'No loader required')));
    const missing = preferred && !optional && !options.includes(preferred);
    if (options.length > 1 || missing) platform.prepend(opt('', plugin() ? 'Choose server software' : 'Choose a loader'));
    platform.disabled = optional;
    platform.value = options.includes(preferred) ? preferred : platform.options[0].value;
    renderFile();
  }
  function updateList(wanted) {
    const editionRows = project.choices.filter(([, ,e]) => e === edition.value);
    const games = unique(editionRows.map(([g]) => g));
    snapshots.closest('label').hidden = games.every(stable) || !games.some(stable);
    if (!games.some(stable)) snapshots.checked = true;
    const visible = editionRows.filter(([g]) => snapshots.checked || stable(g));
    availableLoaders = unique(visible.map(([,l]) => l)).sort();
    setOrder(byLoader, availableLoaders.length > 1 && unique(visible.map(([g]) => g)).length > 1);
    choices = byLoader && availableLoaders.includes(preferred)
      ? visible.filter(([,l]) => l === preferred) : visible;
    versions = unique(choices.map(([g]) => g)).sort(compare);
    unavailable = wanted && !versions.includes(wanted) ? wanted : '';
    const channel = ([,,,id]) => project.files[id].channel;
    const eligible = v => choices.filter(([g]) => g === v);
    const matches = versions.filter(v => eligible(v).some(([,l]) => !preferred || l === preferred));
    const pool = matches.length ? matches : versions;
    // Prefer a published Release when no version was requested. A requested
    // game is always authoritative, even on an older Beta or snapshot.
    const recommended = pool.filter(v => stable(v) && eligible(v).some(row =>
      (!matches.length || !preferred || row[1] === preferred) && channel(row) === 'Release')).at(-1);
    const game = versions.includes(wanted) ? wanted : recommended || pool.at(-1);
    exact.replaceChildren(...versions.slice().reverse().map(v => {
      const channels = unique(eligible(v).map(channel));
      return opt(v, channels.length === 1 && channels[0] !== 'Release' ? v + ' · ' + channels[0] : v);
    }));
    slider.max = String(versions.length - 1);
    slider.value = String(versions.indexOf(game));
    updateGame();
  }
  function confirmGame() {
    unavailable = '';
    conflict = false;
    updateGame();
  }
  function open(slug, preset = '', selection) {
    project = projects[slug];
    if (selection) project = {...project, choices:selection};
    const {game, loader, edition: selected} = filters.conflict ? {} : filters;
    preferred = loader || '';
    const editions = unique(project.choices.map(([, ,e]) => e));
    edition.replaceChildren(...editions.map(v => opt(v)));
    edition.closest('label').hidden = editions.length === 1;
    const compatible = project.choices.find(([g,l]) => (!game || g === game) && (!loader || l === loader));
    edition.value = preset || (editions.includes(selected) && selected) || compatible?.[2] || editions[0];
    snapshots.checked = Boolean(game && !stable(game));
    el('all').href = project.route + '#files';
    el('title').textContent = project.name;
    dialog.querySelector('.kind').textContent = project.kind;
    dialog.querySelector('img').src = project.image;
    el('platform').textContent = plugin() ? 'Server software' : 'Loader';
    conflict = Boolean(filters.conflict);
    byLoader = false;
    updateList(game);
    dialog.showModal();
    dialog.scrollTop = 0;
    (slider.disabled ? platform.disabled ? dialog.querySelector('.pick-close') : platform : slider).focus({preventScroll:true});
  }
  slider.oninput = confirmGame;
  exact.onchange = () => {
    const index = versions.indexOf(exact.value);
    if (index < 0) { exact.value = shown(); return; }
    slider.value = String(index);
    confirmGame();
  };
  el('back').onclick = () => { slider.stepDown(); confirmGame(); };
  el('next').onclick = () => { slider.stepUp(); confirmGame(); };
  snapshots.onchange = edition.onchange = () => updateList(wantedGame());
  order.onclick = () => {
    byLoader = !byLoader;
    updateList(wantedGame());
    order.focus({preventScroll:true});
  };
  platform.onchange = () => {
    preferred = platform.value;
    if (byLoader) {
      updateList(wantedGame());
    } else {
      if (preferred && !unavailable) conflict = false;
      renderFile();
    }
  };
  dialog.querySelector('.pick-close').onclick = () => dialog.close();
  for (const link of dialog.querySelectorAll('.pick-foot a')) {
    link.addEventListener('click', () => dialog.close());
  }
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
  both.onclick = () => {
    if (!pack || !row() || both.hidden) return;
    // One explicit gesture, one new tab and the current tab. Leave both individual
    // links in view if the browser blocks opening another tab.
    const extra = window.open('about:blank', '_blank');
    if (!extra) {
      tip.textContent = 'The second tab was blocked. Use the Plugin and Resource pack links above.';
      return;
    }
    extra.opener = null;
    extra.location.replace(pack.url);
    window.location.assign(project.files[row()[3]].url);
  };
  const form = document.querySelector('[data-filters]');
  form?.addEventListener('releasefilter', e => { filters = e.detail; });
  const quick = document.querySelector('.quick-pick');
  if (quick) {
    const projectList = quick.querySelector('select'), trigger = quick.querySelector('button');
    const owner = new Map(JSON.parse(form?.dataset.projectLabels || '[]')
      .map(([id,,slug]) => [String(id), slug]));
    const pluginRows = document.querySelector('[data-server-plan]')
      ? document.querySelectorAll('li.file[data-owner]') : [];
    const view = document.createElement('a');
    view.className = 'button';
    view.hidden = true;
    const hint = document.createElement('p');
    hint.className = 'quick-note';
    hint.setAttribute('role','status');
    hint.hidden = true;
    trigger.after(view, hint);
    let selection;
    function refresh() {
      if (dialog.open) dialog.close();
      clearFile();
      const slug = projectList.value;
      selection = undefined;
      trigger.disabled = !slug;
      trigger.hidden = false;
      trigger.textContent = 'Download';
      view.hidden = hint.hidden = true;
      view.removeAttribute('href');
      hint.textContent = '';
      // Project choices and matched pack results can coexist. For a pack-only
      // match, keep its install notes instead of falling back to the mod JAR.
      const {quickProjects, quickPacks, game, loader, edition} = filters;
      // The server page has a file list instead of project cards. Plain version
      // and server menus must exclude projects whose plugin rows are all hidden.
      const plugins = pluginRows.length && !filters.quickFiles && (game || loader)
        ? new Set(Array.from(pluginRows).filter(r => !r.hidden).map(r => owner.get(r.dataset.owner))) : null;
      const matching = key => quickProjects && !quickProjects.includes(projects[key].route)
        ? quickPacks : plugins && !plugins.has(key) ? [] : filters.quickFiles;
      for (const option of projectList.options) {
        if (!option.value) continue;
        const hits = matching(option.value);
        option.disabled = !!hits && !hits.some(([,id]) => owner.get(String(id)) === option.value);
      }
      if (!slug) return;
      const source = projects[slug];
      if (!matching(slug)) {
        // A visible card can match only through a resource pack. Keep the
        // requested platform on the project page where included builds and
        // optional files are explained, without suggesting a different JAR.
        if (quickProjects && (game || loader) && !source.choices.some(([g,l]) =>
            (!game || game === g) && (!loader || loader === l))) {
          const params = new URLSearchParams();
          if (game) params.set('game',game);
          if (loader) params.set('loader',loader);
          trigger.hidden = trigger.disabled = true;
          view.href = source.route + '?' + params;
          view.textContent = 'View matching files';
          view.hidden = false;
        }
        return;
      }

      // Keep the search result and the Quick download button on the same
      // published file, including shared links and older server releases.
      const ids = new Set(matching(slug).filter(([,id]) => owner.get(String(id)) === slug)
        .map(([file]) => Number(file)));
      const available = source.choices.filter(([g,l,e,id]) => ids.has(id) &&
        (!game || game === g) && (!loader || loader === l) && (!edition || edition === e));
      if (!ids.size) {
        trigger.disabled = true;
        trigger.textContent = 'No matching file';
        hint.textContent = 'Choose a project from the results or clear the search below.';
        hint.hidden = false;
        return;
      }
      const [id] = ids;
      if (available.length) {
        selection = available;
        if (ids.size === 1) trigger.textContent = 'Download #' + id;
        return;
      }
      // Archive, source, resource, HUD and data files have their own
      // installation notes. Opening the parent mod would replace the request.
      trigger.hidden = trigger.disabled = true;
      view.hidden = false;
      if (ids.size === 1) {
        const params = new URLSearchParams({q: String(id)});
        if (game) params.set('game',game);
        if (loader) params.set('loader',loader);
        if (edition && slug === 'grand-workshop') params.set('edition',edition);
        view.href = source.route + '?' + params + '#file-' + id;
        view.textContent = 'View file #' + id;
      } else {
        const results = document.querySelector('[data-file-results]:not([hidden]),[data-pack-results]:not([hidden])') ||
          form.closest('.library');
        if (results && !results.id) results.id = 'quick-results';
        view.href = '#' + results.id;
        view.textContent = 'View matching files';
      }
    }
    form?.addEventListener('releasefilter',refresh);
    projectList.onchange = refresh;
    trigger.onclick = () => {
      if (!trigger.disabled && projectList.value) open(projectList.value, '', selection);
    };
    refresh();
    quick.hidden = false;
  }
  function trigger(slug, variant = '') {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button pick-open';
    button.textContent = variant ? 'Download ' + variant : 'Download';
    button.setAttribute('aria-label', button.textContent + ' · ' + projects[slug].name);
    button.setAttribute('aria-haspopup', 'dialog');
    button.onclick = () => open(slug, variant);
    return button;
  }
  for (const card of document.querySelectorAll('.project[data-record]')) {
    const route = card.querySelector('h3 a').pathname;
    const slug = Object.keys(projects).find(key => projects[key].route === route);
    if (!slug) continue;
    const links = card.querySelectorAll('[data-card-download],[data-core-download]');
    for (const link of links) {
      const tag = link.hasAttribute('data-core-download') ? 'Core' : links.length > 1 ? 'Complete' : '';
      link.before(trigger(slug, tag));
    }
  }
  // The file list resolves pasted names, URLs, historical IDs and conflicts.
  // Use its actual matches so the header cannot substitute a newer release.
  function projectHeader(actions, slug) {
    const button = trigger(slug);
    actions.prepend(button);
    if (!form) return;
    const rows = [...document.querySelectorAll('li.file[data-record]')];
    const jump = document.createElement('a');
    jump.className = 'button pick-result';
    jump.hidden = true;
    button.before(jump);
    const label = button.getAttribute('aria-label');
    let selection;
    button.onclick = () => open(slug, '', selection);
    form.addEventListener('releasefilter', ({detail}) => {
      // History and restored tabs can change the file while the dialog is open.
      if (dialog.open) dialog.close();
      clearFile();
      const {game, loader, edition, conflict} = detail;
      const matches = rows.filter(row => !row.hidden);
      const pinned = matches.find(row => '#' + row.id === location.hash);
      const search = ['q','channel','role','heart','revival'].some(key => form.elements.namedItem(key)?.value.trim());
      const target = pinned || (matches.length === 1 && matches[0]);
      const ids = new Set((target ? [target] : matches).map(row => Number(row.id.slice(5))));
      const allowed = projects[slug].choices.filter(([g,l,e,id]) =>
        ids.has(id) && (!game || game === g) && (!loader || loader === l) && (!edition || edition === e));
      const blocked = conflict || !matches.length;
      const exact = !!target && !blocked && (pinned || search || !allowed.length);
      // Keep ordinary version browsing unrestricted. File searches and file
      // type, channel, Heart use or revival filters must stay within the matching rows.
      selection = exact || search ? allowed : undefined;
      jump.hidden = blocked || !!allowed.length;
      button.hidden = !jump.hidden;
      button.disabled = blocked || button.hidden;
      button.textContent = blocked ? 'No matching files' : exact && jump.hidden ? 'Download #' + target.id.slice(5) : 'Download';
      button.setAttribute('aria-label', blocked || exact ? button.textContent + ' · ' + projects[slug].name : label);
      jump.removeAttribute('href');
      if (jump.hidden) return;
      // Archived releases, sources, server ZIPs, HUDs and extra packs have
      // their own warnings and download links. Never offer their parent JAR.
      jump.href = exact ? '#' + target.id : '#files';
      const role = target?.dataset?.role;
      const name = role === 'Primary' ? 'file' : role === 'Optional client HUD' ? 'client HUD' : role?.toLowerCase();
      jump.textContent = exact ? 'View ' + name + ' #' + target.id.slice(5) : 'View matching files';
    });
  }
  const actions = document.querySelector('.project-head .action-set');
  if (actions && Object.keys(projects).length === 1) projectHeader(actions, Object.keys(projects)[0]);
})();
