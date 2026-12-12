// The static project pages list every file. The homepage also indexes them for exact lookup.
(() => {
  const form = document.querySelector('[data-filters]');
  if (!form) return;
  const rows = [...document.querySelectorAll('[data-record]')];
  const controls = [...form.querySelectorAll('[name]')];
  const count = document.querySelector('[data-count]');
  const noun = count.dataset.count;
  const empty = document.querySelector('[data-empty]');
  const params = new URLSearchParams(location.search);
  const promotions = [...document.querySelectorAll('[data-promo]:not([data-complete-builds])')];
  const collections = document.querySelector('[data-complete-builds]');
  const collectionBuilds = collections ? JSON.parse(collections.dataset.completeBuilds) : [];
  const completeLink = document.querySelector('[data-complete-download]');
  const completeDownloads = completeLink ? JSON.parse(completeLink.dataset.completeDownload) : [];
  const packResults = document.querySelector('[data-pack-results]');
  const packRows = packResults ? [...packResults.querySelectorAll('[data-pack-match]')] : [];
  const fileResults = document.querySelector('[data-file-results]');
  const fileIndex = fileResults && JSON.parse(document.querySelector('[data-file-index]').textContent);
  const filesByNumber = new Map();
  const filesByName = new Map();
  for (const project of fileIndex?.projects || []) {
    for (const file of project.files) {
      const entry = {project, file};
      filesByNumber.set(String(file[0]), entry);
      const name = file[1].toLowerCase();
      if (!filesByName.has(name)) filesByName.set(name, []);
      filesByName.get(name).push(entry);
    }
  }
  const cardDownloads = new Map();
  for (const link of document.querySelectorAll('[data-card-download], [data-core-download]')) {
    const card = link.closest('[data-record]');
    if (!cardDownloads.has(card)) cardDownloads.set(card, []);
    cardDownloads.get(card).push({link, choices: JSON.parse(link.dataset.cardDownload || link.dataset.coreDownload)});
  }
  for (const control of controls) {
    const saved = params.get(control.name) || '';
    if (saved && control.tagName === 'SELECT' && ![...control.options].some(option => option.value === saved)) {
      control.add(new Option(saved, saved));
    }
    control.value = saved;
  }
  function carryPlatform(link, game, loader) {
    const target = new URL(link.getAttribute('href'), location.origin);
    for (const [key, value] of [['game', game], ['loader', loader]]) {
      if (value) target.searchParams.set(key, value);
      else target.searchParams.delete(key);
    }
    link.href = target.pathname + target.search + target.hash;
  }
  function showRequirements(download, game, loader) {
    const link = download.nextElementSibling;
    if (!link?.hasAttribute('data-required-files')) return;
    const file = download.getAttribute('href')?.match(/\/download\/(\d+)\/?$/)?.[1];
    link.hidden = download.hidden || !file || !link.dataset.requiredFiles.split(' ').includes(file);
    if (link.hidden) {
      link.removeAttribute('href');
      link.removeAttribute('aria-label');
      return;
    }
    link.href = link.dataset.installProject + '#file-' + file;
    carryPlatform(link, game, loader);
    const title = download.title || download.textContent.replace(/^Download\s+/i, '');
    link.setAttribute('aria-label', 'Install requirements for ' + title);
  }
  function exactFileMatches(query) {
    const number = query.match(/^#?(\d+)$/);
    if (number) {
      const entry = filesByNumber.get(number[1]);
      return entry ? [entry] : [];
    }
    const link = query.match(/^https?:\/\/(?:www\.)?curseforge\.com(\/minecraft\/[a-z0-9-]+\/[a-z0-9-]+)\/(?:files|download)\/(\d+)\/?(?:[?#]\S*)?$/);
    if (link) {
      const entry = filesByNumber.get(link[2]);
      return entry && new URL(entry.project.url).pathname === link[1] ? [entry] : [];
    }
    return filesByName.get(query) || [];
  }
  function filePlatformLabel(pairs) {
    const loadersByGame = new Map();
    for (const [game, loader] of pairs) {
      if (!loadersByGame.has(game)) loadersByGame.set(game, []);
      if (loader) loadersByGame.get(game).push(loader);
    }
    const gamesByLoaders = new Map();
    for (const [game, loaders] of loadersByGame) {
      const platforms = loaders.join(' / ');
      if (!gamesByLoaders.has(platforms)) gamesByLoaders.set(platforms, []);
      gamesByLoaders.get(platforms).push(game);
    }
    return [...gamesByLoaders].map(([platforms, games]) => {
      games.sort((a, b) => a.localeCompare(b, 'en', {numeric: true}));
      return 'Minecraft ' + games.join(', ') + (platforms ? ' · ' + platforms : '');
    }).join('  |  ');
  }
  function showExactFiles(query, kind, game, loader, matchesPlatform) {
    const shown = new Set();
    if (!fileResults) return shown;
    const list = fileResults.querySelector('ul');
    list.replaceChildren();
    for (const {project, file} of exactFileMatches(query)) {
      const [id, filename, roleIndex, platformIndex, alternativeUrl] = file;
      const role = fileIndex.roles[roleIndex];
      if (kind && kind !== project.kind && !(kind === 'Resource pack' && role === kind)) continue;
      const platforms = fileIndex.platforms[platformIndex].map(pair => pair.split('~'))
        .filter(pair => matchesPlatform(...pair));
      if (!platforms.length && (game || loader)) continue;
      const row = document.createElement('li');
      row.className = 'file';
      row.dataset.fileMatch = id;
      const description = document.createElement('div');
      const heading = document.createElement('h4');
      heading.textContent = filename;
      const meta = document.createElement('p');
      meta.className = 'meta';
      meta.textContent = project.name + ' · ' + role + ' · #' + id;
      const compatibility = document.createElement('p');
      compatibility.className = 'meta file-platforms';
      compatibility.textContent = filePlatformLabel(platforms);
      const details = document.createElement('a');
      details.href = project.local + '#file-' + id;
      details.textContent = 'File details';
      const download = document.createElement('a');
      download.className = 'button';
      download.href = alternativeUrl || project.url + '/download/' + id;
      download.textContent = 'Download';
      download.setAttribute('aria-label', 'Download ' + filename);
      description.append(heading, meta);
      if (platforms.length) description.append(compatibility);
      description.append(details);
      row.append(description, download);
      list.append(row);
      shown.add(String(id));
    }
    fileResults.hidden = !shown.size;
    return shown;
  }
  // Interpret whole platform names on the homepage only. On a project page
  // a dotted number might be a mod release, so keep its filename search literal.
  const platformNames = new Map();
  if (fileIndex) {
    for (const key of ['game', 'loader']) {
      for (const {value} of form.elements.namedItem(key).options) {
        if (value) platformNames.set(value.toLowerCase(), {key, value});
      }
    }
  }
  function parseSearch(query) {
    const tokens = query.split(/\s+/).filter(Boolean);
    const words = [];
    const typed = {};
    let conflict = false;
    for (let i = 0; i < tokens.length;) {
      let found;
      // Try "26.4 Snapshot 10" and "Legacy Fabric" before shorter terms.
      for (let n = Math.min(3, tokens.length - i); n > 0; n--) {
        const phrase = tokens.slice(i, i + n).join(' ').replace(/^mc(?=\d+\.)/, '');
        found = platformNames.get(phrase);
        if (found) {
          i += n;
          break;
        }
      }
      if (!found) {
        words.push(tokens[i++]);
        continue;
      }
      const {key, value} = found;
      if (key === 'game' && ['mc', 'minecraft'].includes(words.at(-1))) words.pop();
      const previous = typed[key] || form.elements.namedItem(key).value;
      if (previous && previous !== value) conflict = true;
      typed[key] = value;
    }
    return {words, typed, conflict};
  }
  function filter(updateUrl) {
    let visible = 0;
    const query = (form.elements.namedItem('q')?.value || '').trim().toLowerCase();
    const {words, typed, conflict} = parseSearch(query);
    const selectedKind = form.elements.namedItem('kind')?.value;
    const selectedGame = typed.game || form.elements.namedItem('game')?.value;
    const selectedLoader = typed.loader || form.elements.namedItem('loader')?.value;
    const matchesPlatform = (game, loader) => !conflict && (!selectedGame || selectedGame === game) && (!selectedLoader || selectedLoader === loader);
    const coreOnly = words.includes('core') && !words.includes('complete');
    const completeOnly = words.includes('complete') && !words.includes('core');
    const exactFiles = showExactFiles(query, selectedKind, selectedGame, selectedLoader, matchesPlatform);
    const matchesFilters = (facets, searchable) => !conflict && words.every(word => searchable.includes(word)) && controls.every(control => {
      const value = typed[control.name] || control.value;
      return control.name === 'q' || !value || (facets[control.name] || '').split('|').includes(value);
    });
    for (const row of rows) {
      const correctPair = !row.hasAttribute('data-pairs') || !selectedGame || !selectedLoader ||
        row.dataset.pairs.split('|').includes(selectedGame + '~' + selectedLoader);
      const bundles = [...row.querySelectorAll('[data-collections]')];
      for (const bundle of bundles) {
        bundle.hidden = !bundle.dataset.builds.split('|').some(pair => matchesPlatform(...pair.split('~')));
        showRequirements(bundle, selectedGame, selectedLoader);
      }
      const compatibleBundle = bundles.find(bundle => !bundle.hidden);
      const searchable = (row.dataset.search || '') + (compatibleBundle ? ' ' + compatibleBundle.dataset.collections : '');
      const matches = correctPair && matchesFilters(row.dataset, searchable);
      row.hidden = !matches;
      for (const companion of row.querySelectorAll('[data-companion]')) {
        companion.hidden = !companion.dataset.companion.split('|').some(pair => matchesPlatform(...pair.split('~')));
      }
      const downloads = cardDownloads.get(row);
      if (downloads) {
        const collectionSearch = compatibleBundle && words.some(word => !row.dataset.search.includes(word));
        for (const {link, choices} of downloads) {
          const choice = choices.find(([game, loader]) => matchesPlatform(game, loader));
          const otherEdition = downloads.length > 1 && (link.hasAttribute('data-core-download') ? completeOnly : coreOnly);
          link.hidden = !choice || collectionSearch || otherEdition;
          if (link.hidden) {
            link.removeAttribute('href');
          } else {
            link.href = choice[2];
            link.textContent = choice[3];
            link.setAttribute('aria-label', choice[3] + ' · ' + row.querySelector('h3').textContent);
            link.title = choice[4];
          }
          showRequirements(link, selectedGame, selectedLoader);
          if (link.hasAttribute('data-core-download')) {
            for (const note of row.querySelectorAll('[data-core-compat]')) {
              note.hidden = link.hidden || note.dataset.coreCompat !== link.href;
            }
          }
        }
        for (const link of row.querySelectorAll('a[href^="/projects/"], a[href^="/collections/"]')) {
          carryPlatform(link, selectedGame, selectedLoader);
          if (link.dataset.projectFiles) {
            const filtered = selectedGame || selectedLoader;
            const label = filtered ? 'matching files' : 'all ' + link.dataset.projectFiles;
            link.textContent = filtered ? 'Matching files' : 'All ' + link.dataset.projectFiles;
            link.setAttribute('aria-label', 'Browse ' + label + ' for ' + row.querySelector('h3').textContent);
          }
        }
      }
      if (matches) visible++;
    }
    for (const link of document.querySelectorAll('[data-library]')) {
      carryPlatform(link, selectedGame, selectedLoader);
    }
    if (completeLink) {
      const choices = completeDownloads.filter(([game,loader]) => matchesPlatform(game,loader));
      const card = completeLink.closest('[data-record]');
      completeLink.hidden = choices.length !== 1 || card.hidden || coreOnly || cardDownloads.get(card).some(({link}) => !link.hidden);
      if (!completeLink.hidden) {
        const [game, loader, href] = choices[0];
        completeLink.href = href;
        completeLink.textContent = 'Download Complete for ' + loader + ' ' + game;
      } else {
        completeLink.removeAttribute('href');
      }
      showRequirements(completeLink, selectedGame, selectedLoader);
    }
    for (const promo of promotions) {
      promo.hidden = !matchesFilters(promo.dataset, promo.dataset.search);
      for (const action of promo.querySelectorAll('[data-included-loader]')) {
        action.hidden = Boolean(selectedLoader && !action.dataset.includedLoader.split('|').includes(selectedLoader));
        showRequirements(action.querySelector('a'), selectedGame, selectedLoader);
      }
    }
    let matchingBuildCount = 0;
    if (collections) {
      const builds = collectionBuilds.filter(([game, loader, , channel, name, filename]) =>
        matchesFilters({ game, loader, kind: 'Mod', role: 'Primary', channel },
          [collections.dataset.search, game, loader, name, filename].join(' ').toLowerCase()));
      matchingBuildCount = builds.length;
      collections.hidden = !matchingBuildCount;
      if (matchingBuildCount) {
        const direct = collections.querySelector('a.button');
        const selector = collections.querySelector('a.text-link');
        carryPlatform(selector, selectedGame, selectedLoader);
        const chooseLoader = matchingBuildCount > 1 && (selectedGame || selectedLoader || words.length);
        selector.hidden = Boolean(chooseLoader);
        if (chooseLoader) {
          direct.href = selector.href;
          direct.textContent = 'Choose a Complete build';
        } else {
          const [game, loader, href] = builds[0];
          direct.href = href;
          direct.textContent = 'Download Complete for ' + loader + ' ' + game;
        }
        showRequirements(direct, selectedGame, selectedLoader);
      }
    }
    for (const section of document.querySelectorAll('[data-promo-group]')) {
      section.hidden = !section.querySelector('[data-promo]:not([hidden])');
    }
    const included = document.querySelectorAll('[data-included]:not([hidden])').length;
    let packCount = 0;
    if (packResults) {
      for (const pack of packRows) {
        const searchPacks = selectedKind === 'Resource pack' || (words.length && (!selectedKind || selectedKind === pack.dataset.kind));
        pack.hidden = !searchPacks || exactFiles.has(pack.dataset.id) || !words.every(word => pack.dataset.search.includes(word)) ||
          !pack.dataset.pairs.split('|').some(pair => matchesPlatform(...pair.split('~')));
        if (!pack.hidden) packCount++;
      }
      packResults.hidden = packCount === 0;
    }
    const countLabel = (n, label) => n + ' ' + label + (n === 1 ? '' : 's');
    const totals = [[exactFiles.size, 'file'], [visible, noun], [packCount, 'pack']];
    count.textContent = totals.filter(([n]) => n).map(([n, label]) => countLabel(n, label)).join(' · ') ||
      (included ? countLabel(included, 'included download') :
        matchingBuildCount ? countLabel(matchingBuildCount, 'Complete build') : countLabel(0, noun));
    const inferred = [typed.loader, typed.game].filter(Boolean).join(' ');
    if (conflict) count.textContent = 'Search and filters disagree';
    else if (inferred) count.textContent += ' · ' + inferred;
    empty.hidden = visible !== 0 || included !== 0 || matchingBuildCount !== 0 || packCount !== 0 || exactFiles.size !== 0;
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
  // Firefox can flush microtasks before the form's reset action updates its fields.
  form.addEventListener('reset', () => setTimeout(() => filter(true), 0));
})();
