// The static project pages list every file. The homepage also indexes them for exact lookup.
(() => {
  const form = document.querySelector('[data-filters]');
  if (!form) return;
  const rows = [...document.querySelectorAll('[data-record]')];
  const controls = [...form.querySelectorAll('[name]')];
  const count = document.querySelector('[data-count]');
  const noun = count.dataset.count;
  const empty = document.querySelector('[data-empty]');
  const promotions = [...document.querySelectorAll('[data-promo]:not([data-complete-builds])')];
  const collections = document.querySelector('[data-complete-builds]');
  const collectionBuilds = collections ? JSON.parse(collections.dataset.completeBuilds) : [];
  const completeLink = document.querySelector('[data-complete-download]');
  const completeDownloads = completeLink ? JSON.parse(completeLink.dataset.completeDownload) : [];
  const packResults = document.querySelector('[data-pack-results]');
  const packRows = packResults ? [...packResults.querySelectorAll('[data-pack-match]')] : [];
  const fileResults = document.querySelector('[data-file-results]');
  const fileIndex = fileResults && JSON.parse(document.querySelector('[data-file-index]').textContent);
  const projectKind = document.querySelector('.project-head .kind')?.textContent.trim() ||
    (document.querySelector('[data-server-plan]') ? 'Server plugin' : '');
  // Match the same kind labels as the homepage cards, only for the main files.
  function primaryKind(kind, role) {
    return role === 'Primary' && kind ? ' ' + kind.toLowerCase() : '';
  }
  const filesByNumber = new Map();
  const releases = new Set();
  function releaseNumbers(title, games) {
    // A port suffix belongs to its release. In 0.0.1.4.8-port.1.21.5,
    // the final 5 is a build number for 1.21, not a Minecraft patch.
    const numbers = title.match(/\b[01]\.\d+\.\d+(?:\.\d+)*(?:-(?:dev|beta)\.\d+)?(?:-port\.\d+(?:\.\d+)+)?\b/g) || [];
    return numbers.flatMap(v => v.includes('-') ? [...new Set([v, v.split('-port.')[0], v.split('-')[0]])] : [v])
      .filter(v => !games.includes(v));
  }
  const filesByName = new Map();
  // A published title may name multiple games or loaders for just one file.
  // Retain every matching release when two uploads share a display title.
  const filesByTitle = new Map();
  const titleKey = title => title.trim().toLowerCase().replace(/\s+/g, ' ');
  function indexTitle(title, id) {
    const key = titleKey(title);
    if (!key) return;
    if (!filesByTitle.has(key)) filesByTitle.set(key, new Set());
    filesByTitle.get(key).add(String(id));
  }
  // The artwork list uses clearer labels for several older uploads.
  // Both those labels and their original titles lead to the same pack row.
  const packIds = new Set();
  for (const pack of packRows) {
    packIds.add(pack.dataset.id);
    indexTitle(pack.querySelector('h3').textContent, pack.dataset.id);
  }
  for (const project of fileIndex?.projects || []) {
    for (const file of project.files) {
      const [, filename, role, platforms, , title, editions = []] = file;
      const games = fileIndex.platforms[platforms].map(pair => pair.split('~')[0]);
      const versions = releaseNumbers(title, games);
      for (const version of versions) releases.add(version);
      const search = [project.name, title, filename, fileIndex.roles[role], ...editions].join(' ').toLowerCase() +
        primaryKind(project.kind, fileIndex.roles[role]) + (fileIndex.ashesFiles?.[file[0]] ? ' obsidian background' : '') +
        (file[0]===10741988 ? ' inventory icons missing models architectural panel corner' : '') +
        (fileIndex.discoveryFiles?.[file[0]] ? ' recipe book diamond sigil heart unlock' : '') +
        (fileIndex.trapFiles?.[file[0]] ? ' trapped chests tripwire hook mining drops ' + fileIndex.trapFiles[file[0]] : '') +
        (fileIndex.glazingFiles?.includes(file[0]) || fileIndex.glazingNamesFiles?.includes(file[0]) ?
          ' vertical horizontal slab slabs stained maroon navy beige mint peach lavender olive aconite' : '') +
        (fileIndex.glazingNamesFiles?.includes(file[0]) ? ' english labels' : '') +
        (fileIndex.paintedFiles?.includes(file[0]) ? ' architectural panels corners copper ingots dye maroon navy beige mint peach lavender olive aconite' : '') +
        (fileIndex.distinctFiles?.includes(file[0]) ? ' oak bookshelf bookshelves spruce barrel chiseled shelves' : '') +
        (fileIndex.inkFiles?.includes(file[0]) ? ' ink wool ink sacs chiseled wood' : '');
      const entry = {project, file, versions, search, editions};
      filesByNumber.set(String(file[0]), entry);
      indexTitle(title, file[0]);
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
  function carryPlatform(link, game, loader, edition) {
    const target = new URL(link.getAttribute('href'), location.origin);
    for (const [key, value] of [['game', game], ['loader', loader]]) {
      if (value) target.searchParams.set(key, value);
      else target.searchParams.delete(key);
    }
    if (target.pathname === '/projects/grand-workshop/') {
      if (edition) target.searchParams.set('edition', edition);
      else target.searchParams.delete('edition');
    }
    link.href = target.pathname + target.search + target.hash;
  }
  const serverProject = /^\/(?:projects|mods)\/(?:cinder-tyrant-server-(?:edition|hud-and-resources)|heedless-horticulture-server-edition|useful-stuff-server-(?:tools|resources))\/$/;
  // Keep the original chapter and any pinned game or platform when changing filters.
  const guides = [...document.querySelectorAll('.project-head a[href^="https://wiki.mcmods.esmp.app/mods/"], [data-record] a[href^="https://wiki.mcmods.esmp.app/mods/"]')]
    .filter(link => serverProject.test(link.pathname))
    .map(link => ({link, original: link.href, row: link.closest('[data-record]')}));
  // Guides for mods and packs have their own release pickers. Use only real
  // primary builds. A HUD or source ZIP isn't proof that the mod exists there.
  const guideHeader = document.querySelector('.project-head .action-set a[href^="https://wiki.mcmods.esmp.app/mods/"]');
  const projectGuide = guideHeader && !serverProject.test(guideHeader.pathname) &&
    !guideHeader.hash && !guideHeader.search ? guideHeader.href : '';
  function fileSetups({dataset}) {
    const pairs = dataset.pairs ? dataset.pairs.split('|') :
      dataset.game.split('|').flatMap(g => dataset.loader.split('|').map(l => g + '~' + l));
    return pairs.map(pair => [...pair.split('~'), (dataset.edition || '').split('|')]);
  }
  const published = projectGuide ? rows.filter(row => row.dataset.role === 'Primary').flatMap(fileSetups) : [];
  // A shared Workshop file can support both editions across its full range
  // even when one game and loader has only a Complete JAR.
  const workshop = fileIndex?.projects.find(p => p.id === 1700306);
  const builds = workshop ? workshop.files.filter(row => fileIndex.roles[row[2]] === 'Primary')
    .flatMap(row => fileIndex.platforms[row[3]].map(pair => [...pair.split('~'), row[6] || []])) : published;
  const supportsEdition = (game, loader, edition) => builds.some(([g,l,editions]) =>
    game === g && loader === l && editions.includes(edition));
  const projectGuideLabel = guideHeader?.textContent;
  function updateProjectGuide(game, loader, edition, conflict) {
    if (!projectGuide) return;
    guideHeader.href = projectGuide;
    guideHeader.textContent = projectGuideLabel;
    if (conflict || (!game && !loader)) return;
    const matches = published.filter(([g, l, editions]) =>
      (!game || g === game) && (!loader || l === loader) && (!edition || editions.includes(edition)));
    // A loader alone can span many versions. Never choose one arbitrarily.
    if (new Set(matches.map(([g]) => g)).size !== 1) return;
    const target = new URL(projectGuide);
    target.searchParams.set('mc', matches[0][0]);
    if (loader) target.searchParams.set('loader', loader);
    if (edition) target.searchParams.set('edition', edition);
    guideHeader.href = target.href;
  }
  // The standalone collections page lists historical builds as well as today's
  // picks. Its visible file rows determine which selections have a real build.
  const collectionPage = document.querySelector('.bundles:not([data-complete-builds])');
  const collectionGuides = [...((collections || collectionPage)?.querySelectorAll('li a[href^="https://wiki.mcmods.esmp.app/mods/"]') || [])]
    .map(link => ({link, original: link.href}));
  const collectionCrumbs = collectionPage ?
    [...document.querySelectorAll('.crumbs a[href="/#projects"], .crumbs a[href="/projects/grand-workshop/"]')]
      .map(link => ({link, original: link.getAttribute('href')})) : [];
  function updateCollectionGuides(games, game, loader) {
    const active = games.length && (game || loader);
    const singleGame = active && new Set(games).size === 1;
    for (const {link, original} of collectionGuides) {
      const target = new URL(original);
      if (singleGame) {
        target.searchParams.set('mc', games[0]);
        if (loader) target.searchParams.set('loader', loader);
        target.searchParams.set('edition', 'Complete');
      }
      link.href = target.href;
    }
    for (const {link, original} of collectionCrumbs) {
      link.href = original;
      if (active) carryPlatform(link, game, loader, 'Complete');
    }
  }
  const serverPairs = [...document.querySelectorAll('[data-companion]:not([data-source])')]
    .flatMap(el => el.dataset.companion.split('|'));
  const heartPreviews = [...document.querySelectorAll('[data-hud-previews]')];
  function updatePreviews(game, loader, conflict) {
    for (const choices of heartPreviews) {
      const row = choices.closest('[data-record]');
      const main = choices.previousElementSibling.querySelector('a');
      const available = [];
      for (const entry of choices.querySelectorAll('[data-hud-pair]')) {
        const [mc, client] = entry.dataset.hudPair.split('~');
        entry.hidden = conflict || row.hidden || (game && game !== mc) || (loader && loader !== client);
        if (!entry.hidden) available.push(entry.querySelector('a'));
      }
      choices.hidden = available.length < 2;
      main.hidden = available.length !== 1;
      if (available.length === 1) main.href = available[0].href;
    }
  }
  function updateGuides(game, loader, conflict) {
    for (const {link, original, row} of guides) {
      // HUD previews already carry their game and client file. Client loaders are not server filters.
      if (link.closest('[data-hud-previews]')) continue;
      link.href = original;
      if (conflict || row?.hidden || (!game && !loader)) continue;
      const target = new URL(original);
      const pinned = target.searchParams.get('mc');
      // One artwork link belongs to one game, even when only a server is selected.
      const relic = link.closest('.ct-relics[data-companion]');
      const version = game || pinned || relic?.dataset.companion.split('~')[0];
      // The wiki needs a version first. Avoid client HUD loaders and unsupported pairs.
      if (!version || (pinned && pinned !== version) || target.searchParams.has('loader')) continue;
      if (!serverPairs.some(pair => loader ? pair === version + '~' + loader : pair.startsWith(version + '~'))) continue;
      // A single Cinder JAR can link to separate chapters for two Minecraft versions.
      if (target.hash.startsWith('#install-on-minecraft-') &&
          target.hash !== '#install-on-minecraft-' + version.replaceAll('.', '-')) continue;
      target.searchParams.set('mc', version);
      if (loader) {
        const server = loader === 'Bukkit' ? 'CraftBukkit' : loader;
        target.searchParams.set('loader', server);
        if (relic && relic.dataset.companion.split('|').includes(version + '~' + loader)) {
          target.searchParams.set('engine', server);
        }
      }
      link.href = target.href;
    }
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
  function curseFileLink(query) {
    return query.match(/^https?:\/\/(?:www\.)?curseforge\.com(\/minecraft\/[a-z0-9-]+\/[a-z0-9-]+)\/(?:files|download)\/(\d+)\/?(?:[?#]\S*)?$/);
  }
  // A pasted project link must select its own card, even when two editions
  // share a name. Never use a pasted host, path or query as a download URL.
  const projectPaths = new Map((fileIndex?.projects || []).map(p => [new URL(p.url).pathname, p.local]));
  const projectLink = document.querySelector('.project-head a[href^="https://www.curseforge.com/"]');
  if (projectLink) projectPaths.set(projectLink.pathname, location.pathname);
  const cardRoutes = new Map(rows.map(row => [row, row.querySelector('[data-project-files]')?.pathname]));
  // Match a Forge CDN address only to a known release. The final numeric
  // segment is the remainder modulo 1000, even when it has just one digit.
  function cdnFile(value) {
    const m = value.match(/^https?:\/\/(?:edge|mediafilez)\.forgecdn\.net\/files\/([1-9]\d{0,7})\/(0|[1-9]\d{0,2})\/([^/?#\s]+)$/i);
    if (!m) return value;
    const id = m[1]+m[2].padStart(3,'0');
    const filename = fileIndex ? filesByNumber.get(id)?.file[1] :
      document.getElementById('file-'+id)?.dataset.filename;
    if (!filename) return value;
    try {
      return decodeURIComponent(m[3]).toLowerCase()===filename.toLowerCase() ? '#'+id : value;
    } catch { return value; }
  }
  const projectIDs = new Set(fileIndex ? fileIndex.projects.map(p=>String(p.id)) :
    rows.map(row=>row.dataset.owner).filter(Boolean));
  // A project label beside a file is a restriction on its owner. Keep the
  // same rule on the directory, project pages and the plugin and pack lists.
  const labelKey = label => label.toLowerCase().replace(/&/g, ' and ')
    .replace(/[\s:_–—-]+/g, ' ').trim();
  const labels = new Map(), modules = new Map(), localNames = new Map();
  const projectSlugs = new Map();
  // The combined plugin and artwork lists have no single project header.
  // Resolve a pasted project URL only through the catalog behind these rows.
  const projectOwners = new Map();
  if (!fileIndex && !projectLink) {
    for (const row of rows) {
      const link = row.querySelector('a.button[href*="/download/"]');
      if (!link || link.hostname !== 'www.curseforge.com' || !row.dataset.owner) continue;
      const project = link.pathname.match(/^(\/minecraft\/[a-z0-9-]+\/[a-z0-9-]+)\/download\/\d+\/?$/);
      if (project) projectOwners.set(project[1], row.dataset.owner);
    }
  }
  for (const [id, name, slug, aliases] of JSON.parse(form.dataset.projectLabels || '[]')) {
    if (!projectIDs.has(String(id))) continue;
    projectSlugs.set(slug, String(id));
    for (const key of [name, slug, ...aliases]) {
      const label = labelKey(key);
      if (!labels.has(label)) labels.set(label, new Set());
      labels.get(label).add(String(id));
    }
    for (const key of aliases) modules.set(key, labelKey(key));
  }
  if (!fileIndex) for (const row of rows) {
    const name = row.dataset.filename?.toLowerCase();
    if (!name || !row.id.startsWith('file-')) continue;
    if (!localNames.has(name)) localNames.set(name, new Set());
    localNames.get(name).add(row.id.slice(5));
  }
  function isIdentifier(word) {
    return /^#?\d{6,}$/.test(word) || curseFileLink(word) || filesByName.has(word) || localNames.has(word);
  }
  function labeledFile(words, terms) {
    const i = words.findIndex(isIdentifier);
    if (i < 0 || words.length < 2) return '';
    const id = words[i];
    const rest = words.filter((_, n) => n !== i);
    // Keep an explicit Workshop edition as a separate filter.
    const editions = rest.filter(w => w === 'complete' || w === 'core');
    if (editions.length > 1) return '';
    const [edition] = editions;
    const name = rest.filter(w => w !== edition).join(' ').replace(/(?:^|\s)file(?:\s+id)?:?$/, '');
    const owners = labels.get(labelKey(name));
    if (!owners || (edition && !owners.has('1700306'))) return '';
    // Resolve shared plugin and mod IDs against the exact entry. Use only
    // the local file index for destinations, never a pasted URL.
    const entry = fileIndex && exactFileMatches(id)[0];
    const row = fileIndex ? null : document.getElementById('file-' +
      (requestedFile(id) || localNames.get(id)?.values().next().value));
    const owner = entry ? String(entry.project.id) : row?.dataset.owner;
    if (!owners.has(owner)) return 'unmatched';
    if (name === 'cindertyrant_server_hud' &&
        (entry ? fileIndex.roles[entry.file[2]] : row.dataset.role) !== 'Optional client HUD') return 'unmatched';
    if (name === 'moreores_quilt') terms.push({key:'loader', value:'Quilt'});
    words.splice(0, words.length, ...(edition ? [edition] : []), id);
    return owner;
  }
  function projectNumber(word) {
    const id = word.replace(/^#/,'');
    if (!projectIDs.has(id)) return '';
    // A project and file may have the same number. Prefer a bare file number.
    if (filesByNumber.has(id) || document.getElementById('file-'+id)) return '';
    return id;
  }
  function projectRoute(word) {
    const link = word.match(/^https?:\/\/(?:www\.)?curseforge\.com(\/minecraft\/[a-z0-9-]+\/[a-z0-9-]+)(?:\/files(?:\/all)?)?\/?(?:[?#]\S*)?$/);
    return link && (projectPaths.get(link[1]) || projectOwners.get(link[1]));
  }
  function requestedFile(query) {
    const number = query.match(/^#?(\d{6,})$/);
    if (number) return number[1];
    const link = curseFileLink(query);
    if (!link) return '';
    // Match the row's own download. Dependency links and parent releases can mention other IDs.
    const [, project, id] = link;
    const row = document.getElementById('file-' + id);
    const download = row?.querySelector('a.button[href*="/download/"]');
    return download?.pathname === project + '/download/' + id ? id : 'unmatched';
  }
  function exactFileMatches(query) {
    const number = query.match(/^#?(\d+)$/);
    if (number) {
      const entry = filesByNumber.get(number[1]);
      return entry ? [entry] : [];
    }
    const link = curseFileLink(query);
    if (link) {
      const entry = filesByNumber.get(link[2]);
      return entry && new URL(entry.project.url).pathname === link[1] ? [entry] : [];
    }
    return filesByName.get(query) || [...(filesByTitle.get(titleKey(query)) || [])]
      .filter(id => !packIds.has(id)).map(id => filesByNumber.get(id));
  }
  // Edition links target other projects. Only carry a game/loader pair that
  // actually exists on that page, and never turn a mod loader into a server.
  const editionData = document.getElementById('edition-links');
  const siblings = editionData ? JSON.parse(editionData.textContent) : [];
  const editionLinks = [...document.querySelectorAll('[data-edition-target]')];
  function updateEditions(game, loader, conflict, lookup, requestedRows) {
    if (!editionLinks.length) return;
    const hint = document.querySelector('[data-edition-help]');
    if (hint) hint.remove();
    const curse = curseFileLink(lookup);
    const number = /^#?(\d{6,})$/.exec(lookup)?.[1];
    // An exact release on this page can pin one game. Multi-version files
    // must not silently choose their first patch.
    const pinned = requestedRows?.size === 1 ? document.getElementById('file-'+[...requestedRows][0])
      : !lookup && /^#file-\d+$/.test(location.hash) ? document.getElementById(location.hash.slice(1)) : null;
    const knownGames = pinned && !pinned.hidden ? pinned.dataset.game?.split('|') : null;
    if (!game && knownGames?.length === 1) game = knownGames[0];
    const server = ['Bukkit','CraftBukkit','Paper','Spigot'].includes(loader);
    for (const link of editionLinks) {
      const other = siblings[Number(link.dataset.editionTarget)];
      const url = new URL(other.path, location.origin);
      url.hash = 'files';
      let label = 'See files', offer = '';
      const named = lookup && !curse && !number ? Object.keys(other.files).filter(id => other.files[id][0] === lookup) : [];
      const id = curse ? (curse[1] === other.source ? curse[2] : null) : number || (named.length === 1 && named[0]);
      const exact = id && Object.hasOwn(other.files,id);
      const platform = loader && (other.mod ? !server : server) ? loader : '';
      const versions = Object.hasOwn(other.versions,game) ? other.versions[game] : null;
      const title = link.querySelector('strong').textContent;
      if (!conflict && exact) {
        url.searchParams.set('q',id);
        url.hash = 'file-'+id;
        label = 'File #'+id;
        offer = title+' · Open file #'+id;
        if (game && !other.files[id][1].includes(game)) {
          label += ' · Different version';
          offer += ' (different version)';
        }
      } else if (!conflict && game && !versions) {
        label = 'No '+game+' file · See all versions';
      } else if (!conflict) {
        if (game) url.searchParams.set('game',game);
        const supported = platform && (versions ? versions.includes(platform)
          : Object.values(other.versions).some(values => values.includes(platform)));
        if (supported) url.searchParams.set('loader',platform);
        if (other.primary) url.searchParams.set('role','Primary');
        if (platform && !supported) {
          label = 'No '+platform+' match · '+(game ? 'See '+game+' options' : 'See all platforms');
        } else if (game || supported) {
          const suffix = [game, supported && platform].filter(Boolean).join(' · ');
          label = 'See '+suffix;
          if (supported && !number && !curse && !/\.(?:jar|zip)$/.test(lookup)) offer = title+' · '+suffix;
        }
      }
      link.href = url.pathname + url.search + url.hash;
      link.querySelector('.edition-action').textContent = label;
      if (offer && !empty.hidden) {
        let line = document.querySelector('[data-edition-help]');
        if (!line) {
          line = document.createElement('p');
          line.dataset.editionHelp = '';
          line.className = 'edition-help';
          empty.after(line);
        }
        const take = document.createElement('a');
        take.href = link.href;
        take.textContent = offer;
        line.append(take);
      }
    }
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
  // Type words are whole tokens. "Source" must never select "resource" ZIPs.
  function fileRequest(words, explicitRelease, extras) {
    const source = words.some(w => w === 'source' || w === 'sources');
    const world = (words.includes('data') && words.includes('pack')) || words.includes('datapack') ||
      (fileIndex && (words.includes('ashes') || words.includes('obsidian') ||
        (words.includes('recipe') && words.includes('fixes')) || words.includes('ink') && words.includes('wool'))) ||
      (words.includes('rope') && words.includes('ladder') && words.includes('fix')) ||
      (words.includes('recipe') && words.includes('discovery')) ||
      (words.includes('glass') && words.includes('turning') &&
       !words.some(w=>['names','name','english','labels','resource','resourcepack'].includes(w))) ||
      (words.includes('painted') && words.includes('copper') &&
       !words.some(w=>['icons','icon','model','models','inventory','resource','resourcepack'].includes(w))) ||
      (words.includes('trapped') && (words.includes('chest') || words.includes('chests'))) ||
      (words.includes('distinct') && words.includes('recipes')) ||
      (words.includes('limestone') && words.includes('cuts')) ||
      (words.includes('glass') && words.includes('refining')) ||
      (words.includes('seed') && words.includes('nursery')) ||
      words.includes('nameplates') ||
      words.includes('offcuts') || words.includes('timber') ||
      (words.includes('mineral') && words.includes('packing')) ||
      (words.includes('quarry') && words.includes('recovery')) ||
      (words.includes('quarry') && words.includes('pigments')) ||
      (words.includes('limestone') && words.includes('restoration')) || words.includes('blueprints') ||
      (words.includes('lamp') && words.includes('plans'));
    const hud = words.includes('hud');
    const boss = words.includes('boss') && !hud;
    const version = explicitRelease || words.find(w => releases.has(w) &&
      (fileIndex || words.includes('cinder') || words.includes('boss') || w.includes('-port.')));
    const remaining = words.filter(w => !(source && ['source','sources','code'].includes(w)) && w !== version);
    const matches = (role, search) => {
      if (extras && role !== 'Optional client HUD' && role !== 'Resource pack') return false;
      if (source && role !== 'Source') return false;
      if (world && role !== 'Data pack') return false;
      // The data pack has its own release number. Do not substitute it for a requested mod version.
      if (version && role === 'Data pack' && !world && remaining.length &&
          form.elements.namedItem('role')?.value !== 'Data pack') return false;
      if (!source && hud && role !== 'Optional client HUD') return false;
      // The HUD can share a release number with the boss, but cannot spawn it.
      if (boss && (role === 'Optional client HUD' || (role === 'Source' && search.includes('hud')))) return false;
      return remaining.every(w => search.includes(world && w === 'datapack' ? 'data pack' : w));
    };
    return {source, hud, world, version, matches, extras};
  }
  function showFiles(query, kind, game, loader, matchesPlatform, request) {
    const shown = new Set();
    if (!fileResults) return shown;
    const list = fileResults.querySelector('ul');
    list.replaceChildren();
    if (request.blocked) {
      fileResults.hidden = true;
      return shown;
    }
    const exact = exactFileMatches(query);
    const lookup = !exact.length && (request.source || request.hud || request.world || request.version || request.extras);
    for (const {project, file, versions, search, editions} of lookup ? filesByNumber.values() : exact) {
      const [id, filename, roleIndex, platformIndex, alternativeUrl] = file;
      const role = fileIndex.roles[roleIndex];
      if (request.route && request.route !== project.local) continue;
      // Old Workshop JAR names often omit the edition. Two source archives cover both.
      if (request.edition && !editions.includes(request.edition)) continue;
      if (lookup) {
        if (request.version && !versions.includes(request.version)) continue;
        if (!request.source && role === 'Source') continue;
        // The pack section already shows the versioned artwork with its public title.
        if (!request.extras && (role === 'Resource pack' || project.kind === 'Resource pack')) continue;
        const cinder = project.local === '/projects/cinder-tyrant/' || project.local === '/projects/cinder-tyrant-server-edition/';
        if (!request.matches(role, cinder ? search + ' boss' : search)) continue;
      }
      const client = role === 'Optional client HUD' || (role === 'Source' && search.includes('hud'));
      if (kind && kind !== project.kind && !(kind === 'Resource pack' && role === kind) &&
          !(kind === 'Mod' && client)) continue;
      const platforms = fileIndex.platforms[platformIndex].map(pair => pair.split('~'))
        .filter(pair => matchesPlatform(...pair));
      if (!platforms.length && (game || loader)) continue;
      const available = editions.length > 1 && (game || loader)
        ? editions.filter(e => platforms.some(([g,l]) => supportsEdition(g,l,e))) : editions;
      if (editions.length > 1 && request.sharedEdition && !available.includes(request.sharedEdition)) continue;
      const row = document.createElement('li');
      row.className = 'file';
      row.dataset.fileMatch = id;
      row.dataset.owner = project.id;
      const description = document.createElement('div');
      const heading = document.createElement('h4');
      heading.textContent = lookup ? file[5] : filename;
      const meta = document.createElement('p');
      meta.className = 'meta';
      meta.textContent = project.name + ' · ' + role + ' · #' + id;
      const compatibility = document.createElement('p');
      compatibility.className = 'meta file-platforms';
      compatibility.textContent = filePlatformLabel(platforms);
      const details = document.createElement('a');
      details.href = project.local + '#file-' + id;
      carryPlatform(details, game, loader, request.edition);
      details.textContent = 'File details';
      const download = document.createElement('a');
      download.className = 'button';
      download.href = alternativeUrl || project.url + '/download/' + id;
      download.textContent = lookup && role === 'Source' ? 'Download source' : 'Download';
      download.setAttribute('aria-label', 'Download ' + filename);
      description.append(heading, meta);
      if (editions.length) {
        const label = document.createElement('p');
        label.className = 'meta file-editions';
        label.textContent = available.join(' and ');
        description.append(label);
      }
      if (lookup) {
        const name = document.createElement('p');
        name.className = 'meta';
        name.textContent = filename;
        description.append(name);
      }
      if (platforms.length) description.append(compatibility);
      if (role === 'Data pack') {
        const note = document.createElement('p');
        note.textContent = 'Only the world host puts one matching ZIP in the world’s datapacks/ folder. Joining players skip it.';
        if (fileIndex.discoveryFiles?.[id]) {
          const jars = fileIndex.discoveryFiles[id].filter(([g]) => platforms.some(([mc]) => mc === g));
          note.textContent += ' For early recipe unlocks on Cinder Tyrant ' +
            jars.map(([g, jar]) => g + ' #' + jar).join(', ') + '.';
        }
        if (fileIndex.ashesFiles?.[id]) {
          const jars = fileIndex.ashesFiles[id].filter(([g]) => platforms.some(([mc]) => mc === g));
          note.textContent += ' Obsidian background only. Use with Cinder Tyrant ' +
            jars.map(([g, jar]) => g + ' #' + jar).join(', ') + '.';
        }
        if (project.id === 1700306) note.textContent += /^grand-workshop-(?:timber|offcuts)-/.test(filename) && available.length > 1 ?
          ' Requires Grand Workshop. Works with Complete or Core.' : ' Requires Grand Workshop Complete.';
        if (project.id === 1700328) note.textContent += ' Requires standalone Signalworks and Core. Skip with Complete.';
        if (project.id === 1720494 && filename.startsWith('carry-quarry-limestone-restoration-') && platforms.some(([game]) => game === '26.3')) note.textContent += ' Skip mod file #9025143.';
        description.append(note);
      }
      description.append(details);
      if (project.id === 1699936 && fileIndex.waterRepairFiles) {
        const repair = fileIndex.waterRepairFiles[id];
        const older = Object.values(fileIndex.waterRepairFiles).some(ids => ids.includes(id));
        if (repair || older) {
          const note = document.createElement('p');
          const link = document.createElement('a');
          const chapter = 'https://wiki.mcmods.esmp.app/mods/ideas-workshop/';
          link.href = chapter + (older ? '?file=' + id : '') + '#bottle-and-dye-picker';
          link.textContent = older ? 'Water fixes for this JAR' : 'Check your JAR number';
          note.append(older ? 'Optional client repair available. ' : 'Only for 16 earlier IDEAS files. Skip on current builds. ',link);
          description.append(note);
        }
      }
      row.append(description, download);
      list.append(row);
      shown.add(String(id));
    }
    fileResults.hidden = !shown.size;
    return shown;
  }
  // Parse the same game and loader names on project pages and in the catalog.
  // Reserve every known loader even when it is absent from the current menu.
  // Otherwise "Forge" on a NeoForge-only page would match the name substring.
  const platformNames = new Map();
  for (const key of ['game', 'loader', 'edition']) {
    for (const {value} of form.elements.namedItem(key)?.options || []) {
      if (value) platformNames.set(value.toLowerCase(), {key, value});
    }
  }
  for (const value of ['Bukkit', 'CraftBukkit', 'Fabric', 'Forge', 'Legacy Fabric',
    'NeoForge', 'Ornithe Fabric', 'Paper', 'Quilt', 'Spigot']) {
    const name = value.toLowerCase();
    const spaced = name.replace(/^(neo|craft)(forge|bukkit)$/, '$1 $2');
    for (const alias of [spaced, spaced.replace(' ', '-'), spaced.replace(' ', '')]) {
      platformNames.set(alias, {key: 'loader', value});
    }
  }
  // Older game versions can also be mod release numbers.
  // Preserve free-text release lookup unless the player asks for a platform.
  if (!fileIndex) {
    for (const row of rows) {
      const title = row.querySelector('h3')?.textContent || '';
      if (row.id.startsWith('file-')) indexTitle(title, row.id.slice(5));
      const games = row.dataset.game.split('|');
      for (const version of releaseNumbers(title, games)) releases.add(version);
    }
  }
  // Launcher IDs and Fabric manifest IDs refer to the same preview. Match the
  // whole version so "26.4-snapshot-1" cannot select a Snapshot 10 filename.
  function previewGame(value) {
    const snapshot = /^(26\.[34])-(?:snapshot-|alpha\.)(10|[1-9])$/i.exec(value);
    if (snapshot) return snapshot[1] + ' Snapshot ' + snapshot[2];
    const late = /^26\.3-(pre|rc)[.-](10|[1-9])$/i.exec(value);
    if (late) return '26.3 ' + (late[1].toLowerCase() === 'pre' ? 'Pre-Release ' : 'Release Candidate ') + late[2];
    return '';
  }
  // Match a whole version and one known loader in either order. Never split
  // a URL, a filename, an exact file title or an arbitrary slash-separated list.
  const gamePart = '(?:mc|v)?(?:1|2[6-9])\\.\\d+(?:\\.\\d+)?' +
    '(?: (?:snapshot|release candidate|pre-release) \\d+|-(?:snapshot-|alpha\\.|(?:pre|rc)[.-])\\d+)?';
  const loaderPart = [...platformNames].filter(([,term]) => term.key === 'loader')
    .map(([alias]) => alias.replace(/[.*+?^$|[\]{}()\\]/g, '\\$&')).join('|');
  const pairPattern = (left, right) => new RegExp(
    '(^|\\s)([\\[(]?(?:' + left + '))\\s*[/|–—-]\\s*((?:' + right + ')[)\\],:]?)(?=\\s|$)', 'g'
  );
  const gameFirst = pairPattern(gamePart, loaderPart);
  const loaderFirst = pairPattern(loaderPart, gamePart);
  function parseSearch(query) {
    query = query.replace(gameFirst, '$1$2 $3').replace(loaderFirst, '$1$2 $3');
    // Keep an explicit game marker for numbers that are also mod releases.
    // Only collapse edition labels immediately before a whole game version.
    const gamePrefix = /(^|\s)(?:(?:minecraft|mc)(?::?\s+java(?:\s+edition)?)?|java\s+edition)(?:\s+version)?(?::\s*|\s+)(?=v?(?:1|2[6-9])\.\d+(?:\.\d+)?(?:-(?:snapshot-|alpha\.|(?:pre|rc)[.-])\d+)?[)\],:]*(?:\s|$))/g;
    const tokens = query.replace(gamePrefix, '$1minecraft ').split(/\s+/).filter(Boolean);
    const words = [];
    const typed = {};
    let conflict = false;
    let explicitRelease = '';
    const terms = [];
    for (let i = 0; i < tokens.length;) {
      const token = tokens[i].replace(/^[(\[]+|[)\],:]+$/g, '');
      // A category label can be singular or plural. Only expand whole search
      // terms so file names, URLs and version numbers keep their exact meaning.
      if (['mods','modpacks','plugins','datapacks'].includes(token) ||
          (token === 'packs' && ['resource','data'].includes(words.at(-1)))) tokens[i] = token.slice(0,-1);
      if (token === 'resourcepack' || token === 'resourcepacks') {
        words.push('resource');
        tokens[i] = 'pack';
      }
      // Use the edition on both "Grand Workshop: Core" and "Grand Workshop (Core)".
      // Keep the colon in standalone titles such as Grand Workshop: Hearthworks.
      if (fileIndex || form.elements.namedItem('edition')) {
        if (['core','complete'].includes(token)) {
          tokens[i] = token;
          if (['workshop:', 'grand-workshop:'].includes(words.at(-1))) words[words.length-1] = words.at(-1).slice(0,-1);
        }
      }
      // Some players use a colon before Server Edition instead of an en dash.
      if (tokens[i] === 'tyrant:' && words.at(-1) === 'cinder') tokens[i] = 'tyrant';
      // An explicit version prefix can disambiguate a release from an old game.
      // Keep "Minecraft v1.2.1" as a game and leave filenames and IDs intact.
      if (token.startsWith('v')) {
        const value = token.slice(1);
        if (['mc','minecraft'].includes(words.at(-1)) && (previewGame(value) || /^(?:1|2[6-9])\.\d+(?:\.\d+)?$/.test(value))) {
          tokens[i] = value;
        } else if (releases.has(value)) {
          if (explicitRelease && explicitRelease !== value) conflict = true;
          explicitRelease = value;
          words.push(value);
          i++;
          continue;
        }
      }
      // The Workshop edition picker already accounts for Core or Complete.
      // A server's full name can still contain the word "Edition".
      if (token === 'edition' && ['core', 'complete'].includes(tokens[i-1]) &&
          (fileIndex || form.elements.namedItem('edition'))) {
        i++;
        continue;
      }
      let found;
      // Try "26.4 Snapshot 10" and "Neo Forge" before shorter terms.
      for (let n = Math.min(4, tokens.length - i); n > 0; n--) {
        const phrase = tokens.slice(i, i + n).join(' ').replace(/^[(\[]+|[)\],:]+$/g, '');
        const name = phrase.replace(/^mc(?=\d+\.)/, '');
        const preview = previewGame(name);
        found = preview ? {key:'game', value:preview} : platformNames.get(name);
        if (!found && name === '1.5') found = platformNames.get('1.5.0');
        if (!found && /^(?:1|2[6-9])\.\d+(?:\.\d+)?(?: (?:snapshot|release candidate|pre-release) \d+)?$/.test(name)) {
          // A missing game must never prefix-match a different patch release.
          found = {key: 'game', value: name.replace('snapshot', 'Snapshot').replace('pre-release','Pre-Release').replace('release candidate','Release Candidate')};
        }
        if (found) {
          const marked = found.key === 'game' && ['mc', 'minecraft'].includes(words.at(-1));
          if (marked) words.pop();
          if (found.key === 'loader' && words.at(-1) === 'loader:') words.pop();
          // In "Complete for Fabric" the connector names no file. Otherwise
          // "for" accidentally matches Forge while hiding Fabric-only projects.
          if (['for', 'on'].includes(words.at(-1))) words.pop();
          terms.push({...found, explicit: marked || name !== phrase});
          i += n;
          if (found.key === 'loader' && /^loader[)\],:]*$/.test(tokens[i])) i++;
          break;
        }
      }
      if (!found) words.push(tokens[i++]);
    }
    let namedOwner = !explicitRelease && labeledFile(words, terms);
    // Plugin names can double as mod IDs. With no platform, show both
    // projects. With a platform, use only projects on that loader.
    let sharedProjects;
    if (!namedOwner && words.length === 1 && modules.has(words[0])) {
      const key = words[0];
      const owners = labels.get(modules.get(key));
      if (owners.size > 1 && fileIndex) {
        sharedProjects = new Set(fileIndex.projects.filter(p => owners.has(String(p.id))).map(p => p.local));
        words.length = 0;
      } else if (owners.size === 1 && !['ideas','praseodymium'].includes(key)) {
        namedOwner = [...owners][0];
        words.length = 0;
        if (key === 'cindertyrant_server_hud') words.push('hud');
        if (key === 'moreores_quilt') terms.push({key:'loader', value:'Quilt'});
      }
    }
    const loader = terms.find(term => term.key === 'loader')?.value;
    const namedMod = (words.includes('cinder') || words.includes('boss')) &&
      !['Ornithe Fabric','Legacy Fabric'].includes(loader);
    const exactGame = terms.some(term => term.key === 'game' && (term.explicit || !releases.has(term.value)));
    const identifier = words.length === 1 && isIdentifier(words[0]);
    for (const {key, value, explicit} of terms) {
      if (key === 'game' && !explicit && !identifier && releases.has(value) && (!loader || exactGame || namedMod)) {
        words.push(value);
        continue;
      }
      const previous = typed[key] || form.elements.namedItem(key)?.value;
      if (previous && previous !== value) conflict = true;
      typed[key] = value;
    }
    return {words, typed, conflict, explicitRelease, namedOwner, sharedProjects};
  }
  // Match a guide's file selectors against the public catalog. A saved build
  // can point into a collection guide while its download belongs to Complete
  // or Atelier. Never substitute the newest file on the guide's own project.
  const wikiBase = 'https://wiki.mcmods.esmp.app/mods/';
  const projectBase = 'https://mcmods.esmp.app/projects/';
  const toolOptions = {
    wcfile:'wcpiece wcview', grow:'field plots sow plant', hearth:'design look slots smelt',
    porter:'porterlist porterload', pack:'make units table step build',
    lampfile:'fixture frame facing power arrow lamplist lamproom makemason makesmith',
    gatefile:'finish piece facing open levers cut pass support swing gateplan gatecount tables',
    mining:'haul pick fortune look make crafts dim find level method page show use',
    oldpack:'entry gear item party stock view', file:'bindles'
  };
  const coreKeys = {grow:'core', hearth:'core', porter:'portercore', lampfile:'lampcore', gatefile:'gatecore'};
  function wikiSearch(word) {
    const guides = window.PixistoneGuides;
    const match = word.match(/^https:\/\/wiki\.mcmods\.esmp\.app\/mods\/([a-z0-9-]+)\/?(?:\?([^#]*))?(?:#([a-z0-9._-]*))?$/);
    if (!match || !guides) return null;
    const [, page, search, heading = ''] = match;
    if (!Object.hasOwn(guides.routes, page)) return null;
    const ids = new Set(), params = new Map(), filters = new URLSearchParams();
    const keys = guides.keys[page] || {};
    const bench = guides.benches.includes(page);
    // A guide can cover more than one project. Scope each saved selection
    // to the chapter and the exact releases that offer that optional pack.
    const tool = guides.tools?.[page]?.[heading];
    const supplied = new URLSearchParams(search);
    const planner = Array.isArray(tool) && (heading !== 'lamp-bench' || supplied.has('lampplans'));
    const selector = planner ? tool[0] : null;
    if (guides.fixed[page]) ids.add(String(guides.fixed[page]));
    const allowed = new Set(['mc', 'game', 'loader', 'edition']);
    let coreKey, invalid = false;
    const chapter = guides.anchors[page]?.[heading];
    if (typeof chapter === 'number') ids.add(String(chapter));
    else if (/-\d{6,}$/.test(heading)) invalid = true;
    for (const [raw, value] of supplied) {
      const key = raw.toLowerCase();
      if (!value || params.has(key)) invalid = true;
      params.set(key, value);
      const choices = key === selector ? guides.groups[tool[1]] :
        key === 'wcfile' && bench ? guides.keys['grand-workshop'].file : keys[key];
      if (!Array.isArray(choices)) continue;
      if (key === 'porter' && value === 'complete') {
        allowed.add('porter');
        allowed.add('porterlist');
        continue;
      }
      if (!/^[1-9]\d*$/.test(value) || !choices.includes(Number(value))) invalid = true;
      else ids.add(value);
      allowed.add(key);
      if (key === selector) {
        for (const setting of tool[2].split(' ')) if (setting) allowed.add(setting);
        if (key === 'appliancefile' || key === 'lampfile') {
          coreKey = key === 'lampfile' ? 'lampcore' : 'core';
          allowed.add(coreKey);
        }
        continue;
      }
      if (key === 'reward') allowed.add('platform');
      if (coreKeys[key]) {
        coreKey = coreKeys[key];
        allowed.add(coreKey);
      }
      for (const option of toolOptions[key]?.split(' ') || []) allowed.add(option);
    }
    const result = {ids:[...ids]};
    if (selector && params.has(selector)) {
      // Ignore only display controls emitted by this guide. A second file
      // selector must never override the selected mod, even across projects.
      if (params.has('file') && params.get('file') !== params.get(selector)) invalid = true;
      if (['grow','hearth','wcfile','porter','gatefile','lampfile'].some(k => k !== selector && params.has(k))) invalid = true;
      if (selector === 'lampfile' && params.get('lampplans') !== '1') invalid = true;
      if (selector === 'toolbox' && params.has('style')) {
        const style = params.get('style');
        if (style !== 'case' && !(style === 'toolbox' && guides.groups[tool[3]].includes(Number(params.get(selector))))) invalid = true;
      }
    }
    if (invalid || ids.size > 1 || [...params.keys()].some(k => !allowed.has(k))) return result;
    const id = result.ids[0];
    const record = id && directory.get(id);
    if (id && !record) return result;
    if (coreKey && params.has(coreKey)) {
      const core = params.get(coreKey);
      if (!/^[1-9]\d*$/.test(core) || !guides.pairs[id]?.includes(Number(core))) return result;
    }
    if (params.has('mc') && params.has('game')) return result;
    const game = params.get('mc') || params.get('game');
    if (game) filters.set('game', game === '1.5' ? '1.5.0' : game);
    if (params.has('platform') && params.has('loader') && params.get('platform') !== params.get('loader')) return result;
    let loader = params.get('loader') || params.get('platform');
    if (loader === 'bukkit' || loader === 'craftbukkit') {
      const legacy = game === '26.1.2' && ['useful-stuff-server-resources','useful-stuff-server-tools'].includes(page);
      loader = legacy ? 'bukkit' : 'craftbukkit';
    }
    if (loader) filters.set('loader', loader);
    let slug = record ? record.slug : guides.routes[page];
    let edition = params.get('edition');
    const collection = page !== 'grand-workshop' && guides.routes[page] === 'grand-workshop';
    const standalone = Object.keys(coreKeys).find(key => Object.hasOwn(keys, key));
    if (collection || params.get('porter') === 'complete') {
      if (edition && edition !== 'complete') return result;
      edition = 'complete';
    }
    if (!id && standalone) {
      // When a guide only offers its bundled build for this setup, a
      // standalone collection search would leave the player with no files.
      const offered = owner => keys[standalone].some(number => {
        const f = directory.get(String(number));
        return f?.slug === owner && (!game || f.gameVersions.some(g => g.toLowerCase() === game)) &&
          (!loader || f.loaders.some(l => l.toLowerCase() === loader));
      });
      if (edition === 'complete' || (!edition && !offered(slug) && offered('grand-workshop'))) {
        slug = 'grand-workshop';
        edition = 'complete';
      }
    }
    // Standalone is a guide distinction. Its own project has no edition menu.
    if (edition === 'standalone' && slug === page && selector === 'lampfile' && id) edition = '';
    if (edition) filters.set('edition', edition);
    if (id) filters.set('q', id);
    result.search = projectBase + slug + '/?' + filters;
    return result;
  }
  // Resolve a shared project or release through this page's catalog. The URL
  // is only a search term. Download links always come from the original rows.
  function sharedSearch(query) {
    const words = query.split(/\s+/);
    const index = words.findIndex(word => word.startsWith('https://mcmods.esmp.app/') || word.startsWith(wikiBase));
    if (index < 0) return query;
    if (words[index].startsWith(wikiBase)) {
      const guide = wikiSearch(words[index]);
      if (!guide?.search) return null;
      words[index] = guide.search;
    }
    const match = words[index].match(/^https:\/\/mcmods\.esmp\.app\/projects\/([a-z0-9-]+)\/?(?:\?([^#]*))?(?:#(?:files|file-(\d+)))?$/);
    if (!match) return null;
    const [, slug, search, anchor] = match;
    const owner = projectSlugs.get(slug);
    if (!owner) return null;
    const values = new Map();
    for (const [key, value] of new URLSearchParams(search)) {
      if (!value || values.has(key) || !['q','game','loader','edition'].includes(key)) return null;
      const resolved = key === 'game' && previewGame(value);
      values.set(key, (resolved || value).toLowerCase());
    }
    let id = values.has('q') ? values.get('q').replace(/^#/, '') : anchor;
    // The resource project itself has no loader label. Its individual
    // packs have reviewed game/server pairs, sometimes just one per patch.
    if (id === undefined && fileIndex && slug === 'useful-stuff-server-resources' &&
        values.has('game') && values.has('loader')) {
      const pair = values.get('game') + '~' + values.get('loader');
      const matches = fileIndex.projects.find(p => String(p.id) === owner).files.filter(f =>
        fileIndex.platforms[f[3]].some(key => key.toLowerCase() === pair));
      if (matches.length !== 1) return null;
      id = String(matches[0][0]);
    }
    if (id !== undefined) {
      if (!/^\d+$/.test(id) || (anchor && anchor !== id)) return null;
      const actual = fileIndex ? filesByNumber.get(id)?.project.id :
        document.getElementById('file-' + id)?.dataset.owner;
      if (String(actual) !== owner) return null;
    }
    const terms = [id ? '#' + id : 'project=' + owner];
    for (const key of ['game','loader']) {
      if (!values.has(key)) continue;
      const term = platformNames.get(values.get(key));
      if (term?.key !== key) return null;
      // An old game number like 1.2.1 can also be the mod version.
      if (key === 'game') terms.push('minecraft');
      terms.push(values.get(key));
    }
    if (values.has('edition')) {
      const edition = values.get('edition');
      if (slug !== 'grand-workshop' || !['core','complete'].includes(edition)) return null;
      terms.push(edition);
    }
    words.splice(index, 1, ...terms);
    return words.join(' ');
  }
  // A pasted title can itself contain a list of supported games. Parse
  // only the extra platform filters outside that title, longest match first.
  const publishedTitles = [...filesByTitle.keys()].sort((a, b) => b.length - a.length);
  function releaseQuery(query) {
    query = sharedSearch(query);
    if (query === null) return {...parseSearch(''), conflict:true};
    const key = titleKey(query);
    if (!filesByName.has(query)) {
      if (filesByTitle.has(key)) return {title:key, ...parseSearch('')};
      for (const title of publishedTitles) {
        if (key.length <= title.length) continue;
        const start = key.indexOf(title);
        if (start < 0 || (start && key[start - 1] !== ' ')) continue;
        const end = start + title.length;
        if (end < key.length && key[end] !== ' ') continue;
        const extra = parseSearch(key.slice(0, start) + ' ' + key.slice(end));
        if (fileIndex && extra.words.length === 1 && ['core', 'complete'].includes(extra.words[0])) {
          return {title, ...extra};
        }
        if (!extra.words.length && Object.keys(extra.typed).length) return {title, ...extra};
      }
    }
    return parseSearch(query);
  }
  // Only public catalog entries can produce a recovery link. A URL may
  // identify a file, but cannot supply the destination, label or download.
  const directory = new Map((window.PixistoneReleases || []).map(file => [String(file.id), file]));
  const emptyLabel = empty.firstChild;
  const originalEmpty = emptyLabel.textContent;
  const savedFields = new Set(controls.map(control => control.name));
  const facets = ['edition','role','channel','heart','revival'];
  const linkFields = ['q', 'game', 'loader', 'kind', ...facets];
  const numericId = value => value?.trim().match(/^#?(\d{6,})$/)?.[1];
  const anchorId = hash => hash.match(/^#file-(\d+)$/)?.[1];
  const cleanSearch = value => value?.replace(/(^|\s)(https?:\/\/(?:edge|mediafilez)\.forgecdn\.net\/[^\s?#]*)[?#]\S*/gi,'$1$2');
  // A filename can be surrounded by a mod name or platform. Keep this
  // separate from localNames so a sibling's file never becomes a local hit.
  const addressNames = new Map();
  for (const [id, file] of directory) {
    const name = file.filename?.toLowerCase();
    if (!name) continue;
    if (!addressNames.has(name)) addressNames.set(name, new Set());
    addressNames.get(name).add(id);
  }
  function mentionedFiles(text) {
    const key = titleKey(text);
    const named = addressNames.get(key) || localNames.get(key) || filesByTitle.get(key);
    if (named?.size === 1) return [...named];
    if (named?.size > 1) return []; // An intentionally shared title can have several matches.
    const ids = [];
    for (const word of key.split(/\s+/)) {
      const filename = addressNames.get(word) || localNames.get(word);
      if (filename?.size === 1) ids.push(...filename);
      if (word.startsWith(wikiBase)) {
        ids.push(...(wikiSearch(word)?.ids || []));
        continue;
      }
      const link = word.match(/^https:\/\/mcmods\.esmp\.app\/projects\/[a-z0-9-]+\/?(?:\?([^#]*))?(#.*)?$/i);
      if (link) {
        ids.push(...new URLSearchParams(link[1]).getAll('q').map(numericId), anchorId(link[2] || ''));
      } else {
        const id = numericId(word) || numericId(cdnFile(word)) || curseFileLink(word)?.[2];
        if (id && !projectNumber(id)) ids.push(id);
      }
    }
    return [...new Set(ids.filter(Boolean))];
  }
  function readAddress() {
    const params = new URLSearchParams(location.search);
    // Strip temporary CDN parameters before inspecting the requested files.
    // Keep repeated searches intact so a refresh cannot erase a conflict.
    const queries = params.getAll('q');
    const cleaned = queries.map(cleanSearch);
    const games = params.getAll('game');
    const aliases = games.some(previewGame);
    if (aliases) {
      // Preserve repeated filters so two different versions still need a choice.
      params.delete('game');
      for (const game of games) params.append('game', previewGame(game) || game);
    }
    if (aliases || cleaned.some((text, i) => queries[i] !== text)) {
      params.delete('q');
      for (const text of cleaned) params.append('q', text);
      const url = new URL(location.href);
      url.search = params;
      history.replaceState(history.state, '', url);
    }
    for (const control of controls) {
      const saved = params.get(control.name) || '';
      if (saved && control.tagName === 'SELECT' && ![...control.options].some(option => option.value === saved)) {
        const option = new Option(saved, saved);
        option.dataset.temporary = '';
        control.add(option);
      }
      control.value = saved;
    }
    const anchor = anchorId(location.hash);
    const ids = [...new Set([...cleaned.flatMap(text => {
      // Include a published title with an extra typed platform on either
      // side, including on a refresh after #file-N became #files.
      const key = titleKey(text);
      const named = key.includes(' ') && filesByTitle.get(releaseQuery(key).title);
      return named?.size === 1 ? [...named] : mentionedFiles(key);
    }), anchor].filter(Boolean))];
    if (!ids.length) {
      const repeated = linkFields.filter(key => params.getAll(key).length > 1);
      if (!repeated.length) return null;
      // Neither a browser history replay nor an unrelated edit should choose
      // the first game, server or search term on the recipient's behalf.
      for (const control of controls) if (repeated.includes(control.name)) control.value = '';
      return {ids, repeated};
    }
    const problem = reason => ({ids, reason, anchor});
    if (ids.length > 1) return problem('This link names more than one file.');
    if (linkFields.some(key => params.getAll(key).length > 1)) return problem('This link repeats a search or filter.');
    // A project with just one file type or channel can omit that menu.
    // Check the actual record below even when the menu isn't present.
    if (linkFields.some(key => params.has(key) && !savedFields.has(key) && (fileIndex || !facets.includes(key)))) {
      return problem('This link uses a filter unavailable here.');
    }
    if (fileIndex) return null;
    const row = document.getElementById('file-' + ids[0]);
    if (!row || !rows.includes(row)) return problem('This file belongs to a different project or list.');
    const game = params.get('game'), loader = params.get('loader');
    if ((game || loader) && !fileSetups(row).some(([g,l]) => (!game || game === g) && (!loader || loader === l))) {
      return problem('This file doesn’t match the selected game or platform.');
    }
    for (const key of facets) {
      if (params.get(key) && !(row.dataset[key] || '').split('|').includes(params.get(key))) {
        return problem('This file doesn’t match the selected filters.');
      }
    }
    return null;
  }
  let linkProblem = readAddress();
  let choices;
  function chooseFilter() {
    choices?.remove();
    choices = null;
    const key = linkProblem?.repeated?.[0];
    if (!key) return;
    const labels = {q:'search', game:'Minecraft version', loader:document.querySelector('[data-server-data]') ?
      'server' : 'platform', kind:'project type', edition:'edition', role:'file type', channel:'release channel',
      heart:'Heart setting', revival:'revival setting'};
    const label = labels[key];
    const menu = form.elements.namedItem(key);
    const params = new URLSearchParams(location.search);
    const values = [...new Set(params.getAll(key))];
    const panel = document.createElement('section');
    panel.className = 'empty';
    panel.dataset.chooseFilter = key;
    const body = document.createElement('div');
    body.dataset.releaseHelp = '';
    const heading = document.createElement('strong');
    heading.textContent = 'Which ' + label + ' should this link use?';
    panel.setAttribute('aria-label', heading.textContent);
    const hint = document.createElement('span');
    hint.textContent = 'The link lists this filter more than once. Choose one value or remove the filter.';
    body.append(heading, hint);
    const actions = document.createElement('div');
    actions.className = 'action-set';
    const section = form.closest('.library')?.id;
    function offer(value, text) {
      const target = new URL(location.href);
      if (value) target.searchParams.set(key, value);
      else target.searchParams.delete(key);
      if (section) target.hash = section;
      const link = document.createElement('a');
      link.textContent = text;
      link.href = target.href;
      actions.append(link);
    }
    // Unknown menu entries can be present as temporary options after replay.
    // Offer only the original choices and display free text as text.
    for (const value of values.slice(0, 8)) {
      if (!value.trim() || !menu) continue;
      const option = menu.options && [...menu.options].find(o => o.value === value && !o.hasAttribute('data-temporary'));
      if (menu.options && !option) continue;
      offer(value, option ? option.textContent : 'Search for “' + value + '”');
    }
    offer('', key === 'q' ? 'Clear search' : 'Any ' + label);
    body.append(actions);
    panel.append(body);
    form.after(panel);
    choices = panel;
  }
  function reviewFiles(query) {
    // Keep the Heart and revival retry buttons attached across changes.
    const previous = empty.querySelector('[data-release-help]');
    if (previous) {
      previous.remove();
      emptyLabel.textContent = originalEmpty;
    }
    if (linkProblem?.repeated) {
      empty.hidden = true;
      return;
    }
    if (empty.hidden) return;
    const ids = linkProblem?.ids || mentionedFiles(query);
    const known = ids.filter(id => directory.has(id)).slice(0, 4);
    if (!known.length && !linkProblem) return;
    const heading = document.createElement('strong');
    heading.textContent = !known.length ? 'This file number isn’t in the published list.' :
      ids.length > 1 ? 'This link names more than one file.' :
      linkProblem?.reason || (fileIndex || document.getElementById('file-' + known[0])
        ? 'This file doesn’t match your search and filters.' : 'This file belongs to another project.');
    const hint = document.createElement('span');
    hint.textContent = known.length ? 'Review the release details without the filters, or clear the search.' :
      'Check the number or clear the search to browse published files.';
    const panel = document.createElement('span');
    panel.dataset.releaseHelp = '';
    panel.append(heading, hint);
    emptyLabel.textContent = '';
    emptyLabel.after(panel);
    for (const id of known) {
      const {slug, name, role} = directory.get(id);
      const a = document.createElement('a');
      a.dataset.reviewFile = id;
      a.href = '/projects/' + slug + '/?q=' + id + '#file-' + id;
      a.textContent = 'Review #' + id + ' · ' + name + (role === 'Primary' ? '' : ' · ' + role);
      panel.append(a);
    }
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'reset';
    clear.textContent = 'Clear search and filters';
    clear.addEventListener('click', () => {
      form.reset();
      controls[0]?.focus({preventScroll:true});
    });
    panel.append(clear);
  }
  let lastQuery;
  // Horizon packages use a separate catalog. Never count them as Java projects or files.
  const nativeResult = document.querySelector('[data-native-result]');
  function matchesNative(query, kind, game, loader, conflict) {
    if (conflict || (kind && kind !== 'Mod') || loader || (game && game !== '26.3')) return false;
    if (['role','channel'].some(name => form.elements.namedItem(name)?.value)) return false;
    if (/^useful-stuff-horizon-0\.0\.1(?:-r2)?\.hmod$/.test(query) ||
        /^https:\/\/playhorizon\.dev\/mods\/useful_stuff\/?$/.test(query)) return true;
    const terms = query.replace(/useful[-_]stuff/g,'useful stuff').trim().split(/\s+/);
    const allowed = ['horizon','xhorizon','hmod','.hmod','native','useful','stuff','26.3','minecraft','for','on','0.0.1','revision','2','r2','preview','mod','mods','edition'];
    return terms.some(t => ['horizon','xhorizon','hmod','.hmod'].includes(t)) && terms.every(t => allowed.includes(t));
  }
  // A file search and a #file- link can select a release without setting either dropdown.
  const projectInstaller = document.querySelector('.project-head [data-installer]');
  const initialInstall = projectInstaller?.getAttribute('href');
  const pluginPlanner = document.querySelector('[data-plugin-planner]');
  const room = document.querySelector('[data-room-link]');
  const trip = document.querySelector('[data-packing-link]');
  const serverGuide = guideHeader && serverProject.test(guideHeader.pathname) &&
    guideHeader.pathname.replace('/mods/', '/projects/') === location.pathname ? guideHeader : null;
  let guideChoices = [];
  function serverFileGuide(row, game, loader) {
    for (const link of guideChoices) link.remove();
    guideChoices = [];
    serverGuide.hidden = false;
    serverGuide.textContent = projectGuideLabel;
    if (!row || !/^file-\d+$/.test(row.id)) return;
    const id = row.id.slice(5);
    const slug = serverGuide.pathname.split('/')[2];
    const role = row.dataset.role;
    const hud = role === 'Optional client HUD';
    const cinder = slug === 'cinder-tyrant-server-edition';
    if (cinder ? !hud && role !== 'Resource pack' :
        role !== 'Primary' && !(slug === 'heedless-horticulture-server-edition' && role === 'Resource pack')) return;

    // An obsolete artwork ZIP has its own format warning. Never describe it as the current pair.
    const warning = row.querySelector('a[data-outfit][href*="oldpack="]');
    if (warning && new URL(warning.href).searchParams.get('oldpack') === id) {
      serverGuide.href = warning.href;
      return;
    }
    const previews = cinder && row.querySelector('[data-hud-previews]');
    if (previews) {
      const links = previews.querySelectorAll('[data-hud-pair]:not([hidden]) a');
      if (links.length === 1) {
        serverGuide.href = links[0].href;
        serverGuide.textContent = 'Preview ' + links[0].textContent;
      } else if (links.length > 1) {
        serverGuide.href = '#' + row.id;
        serverGuide.textContent = 'Choose a Heart HUD';
      }
      return;
    }
    const check = cinder && row.querySelector('a[href*="ctFile=' + id + '"][href$="#check-your-pack"]');
    if (cinder && !check) return;
    const versions = new Map();
    for (const [mc,engine] of fileSetups(row)) {
      if ((game && mc !== game) || (loader && engine !== loader)) continue;
      if (!hud && !serverPairs.includes(mc + '~' + engine)) continue;
      if (!versions.has(mc)) versions.set(mc, new Set());
      versions.get(mc).add(engine);
    }
    for (const [mc,engines] of versions) {
      const target = new URL(serverGuide.pathname, serverGuide.origin);
      target.searchParams.set('mc', mc);
      // The client HUD loader is independent of the server platform.
      const platform = loader || (role === 'Primary' && pluginPlanner && engines.size === 1 ? [...engines][0] : '');
      if (!hud && platform) target.searchParams.set('loader', platform === 'Bukkit' ? 'CraftBukkit' : platform);
      if (check) {
        target.searchParams.set('ctFile', id);
        target.hash = 'check-your-pack';
      }
      if (versions.size === 1) {
        serverGuide.href = target.href;
        return;
      }
      // A shared file can need different artwork or libraries on each game.
      const link = document.createElement('a');
      link.className = serverGuide.className;
      link.textContent = 'Guide · ' + mc;
      link.href = target.href;
      link.dataset.serverGuideFile = id;
      guideChoices.push(link);
    }
    if (guideChoices.length) {
      serverGuide.hidden = true;
      serverGuide.after(...guideChoices);
    }
  }
  // An archived mod can have a valid guide even when it has no install checklist.
  // Leave ordinary game/loader searches on the general setup guide.
  function pinFileGuide(row, game, loader) {
    const slug = location.pathname.match(/^\/projects\/([a-z0-9-]+)\/$/)?.[1];
    if (!slug || !/^file-\d+$/.test(row.id)) return false;
    const server = slug === 'cinder-tyrant-server-edition' && serverGuide;
    if (!server && !(projectGuide && projectInstaller)) return false;
    const setups = fileSetups(row).filter(([g,l]) => (!game || g === game) && (!loader || l === loader));
    if (new Set(setups.map(([g]) => g)).size !== 1) return false;
    const target = new URL(guideHeader.href);
    const query = new URLSearchParams({mc: setups[0][0]});
    // A shared file can work on multiple loaders. Wait for a choice.
    if (new Set(setups.map(([,l]) => l)).size === 1) query.set('loader', setups[0][1]);
    const edition = slug === 'grand-workshop' && row.dataset.edition;
    if (edition === 'Complete' || edition === 'Core') query.set('edition', edition);
    const id = row.id.slice(5);
    if (server || slug === 'cinder-tyrant' || slug === 'carry-quarry' || edition === 'Complete') {
      query.set('file', id);
    } else if (slug === 'grand-workshop-hearthworks') {
      query.set('hearth', id);
      target.hash = 'installation-and-edition';
    } else {
      // These wiki tools accept an exact file, while their installation tables
      // show the current downloads for that game. Keep any paired Core choice.
      for (const link of row.querySelectorAll('a[href]')) {
        if (link.origin !== target.origin || link.pathname !== target.pathname) continue;
        const params = new URL(link.href).searchParams;
        const key = ['porter', 'grow', 'lampFile', 'gateFile', 'mining'].find(k => params.get(k) === id);
        if (!key) continue;
        query.set(key, id);
        if (key === 'grow' && params.has('core')) query.set('core', params.get('core'));
        break;
      }
      if (!row.querySelector('[data-file-plan]')) guideHeader.textContent = 'Version guide · ' + setups[0][0];
    }
    target.search = query;
    guideHeader.href = target.href;
    return true;
  }
  function fileActions(game, loader, edition, conflict, fileSearch) {
    if (!projectInstaller && !pluginPlanner && !serverGuide) return;
    const matches = rows.filter(row => !row.hidden);
    const visible = matches.filter(row => row.dataset.role === 'Primary');
    const anchor = /^#file-\d+$/.test(location.hash) && document.getElementById(location.hash.slice(1));
    const pinned = anchor && !anchor.hidden && rows.includes(anchor);
    if (serverGuide) {
      const exact = pinned ? anchor : fileSearch && matches.length === 1 ? matches[0] : null;
      serverFileGuide(conflict ? null : exact, game, loader);
    }
    const chosen = pinned ? anchor : visible.length === 1 ? visible[0] : null;
    const player = chosen?.dataset.role === 'Primary' && !conflict;
    const exactGuide = player && (pinned || fileSearch) && pinFileGuide(chosen, game, loader);
    if (!projectInstaller) return;
    if (room) {
      // Only a Complete JAR has a reviewed set of models and recipes.
      const link = player && chosen.querySelector('[data-workshop-room]');
      const filtered = controls.some(control => control.value);
      room.hidden = Boolean(conflict || (chosen ? !link : !visible.some(row => row.querySelector('[data-workshop-room]'))));
      room.textContent = link ? 'Plan a room · #' + link.dataset.workshopRoom :
        filtered ? 'Choose a Complete file to plan a room' : 'Plan a room in Complete';
      if (room.hidden) room.removeAttribute('href');
      else room.href = link ? link.href : filtered ? '#files' : '/workshop/room/';
    }
    if (trip) {
      const packing = player && chosen.querySelector('[data-quarry-trip]');
      const filtered = controls.some(control => control.value);
      trip.hidden = Boolean(conflict || !visible.length || (chosen && !packing));
      trip.textContent = packing ? 'Packing list · #' + packing.dataset.quarryTrip :
        filtered ? 'Choose a file for a packing list' : 'Plan a packing list';
      if (trip.hidden) trip.removeAttribute('href');
      else trip.href = packing ? packing.href : filtered ? '#files' : '/quarry/trip/';
    }
    if (conflict || !visible.length) projectInstaller.hidden = true;
    if (projectInstaller.hidden) {
      projectInstaller.removeAttribute('href');
      return;
    }
    if (!chosen) return;
    // A previous file can have different requirements from today's pick for the same pair.
    const options = player ? [...chosen.querySelectorAll('[data-file-plan]')].filter(link => {
      const query = new URL(link.href).searchParams;
      return (!game || query.get('game') === game) && (!loader || query.get('loader') === loader) &&
        (!edition || query.get('mods') === 'grand-workshop-' + edition.toLowerCase());
    }) : [];
    projectInstaller.hidden = !options.length;
    if (!options.length) projectInstaller.removeAttribute('href');
    if (options.length === 1) {
      const target = new URL(options[0].href);
      projectInstaller.href = target.href;
      const mod = target.searchParams.get('mods');
      const pick = mod === 'grand-workshop-core' ? 'Core' : mod === 'grand-workshop-complete' ? 'Complete' : edition;
      if (!exactGuide) updateProjectGuide(target.searchParams.get('game'), target.searchParams.get('loader'), pick, false);
    } else if (options.length > 1) {
      projectInstaller.href = '#' + chosen.id;
      projectInstaller.textContent = 'Choose an install checklist';
    }
  }
  function filter(updateUrl, opening = false) {
    const input = form.elements.namedItem('q');
    // Keep temporary CDN parameters out of the search field and shared page URL.
    const before = input?.value;
    const clean = cleanSearch(before);
    if (before !== clean) { input.value = clean; updateUrl = true; }
    lastQuery = input?.value;
    let visible = 0;
    const raw = (lastQuery || '').trim().toLowerCase();
    // Drop the standalone action word before exact file lookup too. Leave
    // filenames, /download/ links and the original shared query intact.
    const query = filesByName.has(raw) ? raw : raw.replace(/(^|\s)downloads?(?=\s|$)/g, ' ')
      .replace(/(^|\s)https?:\/\/(?:edge|mediafilez)\.forgecdn\.net\/\S+/gi, s=>s.replace(/\S+/,cdnFile))
      .replace(/(^|\s)project(?:\s+id)?(?:\s*:\s*|\s+)#?(\d{6,})(?=\s|$)/g,'$1project=$2').trim();
    // Keep an exact title intact. Otherwise remove only recognized platform
    // terms before trying an ID, filename or full CurseForge file URL.
    const {title, words, typed, conflict:disagree, explicitRelease, namedOwner, sharedProjects} = releaseQuery(query);
    const conflict = disagree || Boolean(linkProblem);
    const pastedTitle = title && filesByTitle.get(title);
    const ownerAt = words.findIndex(w=>/^project=\d+$/.test(w) || projectNumber(w));
    const owner = namedOwner || (ownerAt < 0 ? '' : words.splice(ownerAt,1)[0].replace(/^(?:project=|#)/,''));
    const ownerRoute = owner && fileIndex?.projects.find(p=>String(p.id)===owner)?.local;
    const projectAt = words.findIndex(word => projectRoute(word));
    const namedRoute = projectAt < 0 ? null : projectRoute(words.splice(projectAt, 1)[0]);
    const route = owner && fileIndex ? (!ownerRoute || (namedRoute && namedRoute !== ownerRoute) ? 'unmatched' : ownerRoute) : namedRoute;
    // The homepage has no edition menu. Bind an edition next to a file
    // identifier to that exact Workshop file, never to the latest build.
    let fileEdition;
    if (fileIndex && words.length === (pastedTitle ? 1 : 2)) {
      const i = words.findIndex(w => w === 'core' || w === 'complete');
      const other = words[1 - i];
      if (i >= 0 && (pastedTitle || isIdentifier(other))) {
        fileEdition = words.splice(i, 1)[0] === 'core' ? 'Core' : 'Complete';
      }
    }
    const lookup = title || (words.length === 1 && !explicitRelease ? words[0] : query);
    const fileNumber = !fileIndex && (!owner || words.length) && requestedFile(lookup);
    const requestedRows = !fileIndex && (pastedTitle || (namedOwner && localNames.get(lookup)) || (fileNumber && new Set([fileNumber])));
    if (requestedRows) words.length = 0;
    const selectedKind = form.elements.namedItem('kind')?.value;
    const selectedGame = typed.game || form.elements.namedItem('game')?.value;
    const selectedLoader = typed.loader || form.elements.namedItem('loader')?.value;
    // The server picker uses the same typed platform and conflict rules as the release list.
    if (document.querySelector('[data-server-plan], [data-plugin-planner]')) {
      form.dataset.serverFilter = JSON.stringify({game: selectedGame, server: selectedLoader,
        searching: Boolean(requestedRows || words.length || owner || namedRoute || explicitRelease), conflict});
    }
    const matchesPlatform = (game, loader) => !conflict && (!selectedGame || selectedGame === game) && (!selectedLoader || selectedLoader === loader);
    const coreOnly = words.includes('core') && !words.includes('complete');
    const completeOnly = words.includes('complete') && !words.includes('core');
    // "Hearthworks" also mentions Core, and Atelier includes Complete. Only treat a
    // request for the edition itself as a filter on the main Workshop downloads.
    const workshopEdition = fileIndex && (coreOnly || completeOnly) ? (coreOnly ? 'Core' : 'Complete') : '';
    const editionSearch = workshopEdition && words.every(word =>
      ['grand', 'workshop', 'grand-workshop', 'mod', 'core', 'complete', 'edition'].includes(word));
    const edition = editionSearch ? workshopEdition : '';
    if (edition) {
      const index = words.indexOf('edition');
      if (index >= 0) words.splice(index, 1);
    }
    const boss = words.includes('boss');
    const extras = query.split(/\s+/).some(word => /^https:\/\/wiki\.mcmods\.esmp\.app\/mods\/cinder-tyrant-server-hud-and-resources(?:[/?#]|$)/.test(word));
    const request = {...fileRequest(words, explicitRelease, extras), route, edition:fileEdition, blocked:conflict};
    request.sharedEdition = fileEdition || (coreOnly ? 'Core' : completeOnly ? 'Complete' : '');
    const selectedEdition = typed.edition || form.elements.namedItem('edition')?.value || edition;
    const filesOnly = fileIndex && (pastedTitle || fileEdition || request.version || request.source || request.hud || request.world || extras);
    const exactFiles = showFiles(lookup, selectedKind, selectedGame, selectedLoader, matchesPlatform, request);
    const matchesFilters = (facets, searchable) => !conflict && !filesOnly && request.matches(facets.role, searchable) && controls.every(control => {
      const value = typed[control.name] || control.value;
      return control.name === 'q' || !value || (facets[control.name] || '').split('|').includes(value);
    });
    let matchedWorkshopEdition = '';
    for (const row of rows) {
      const downloads = cardDownloads.get(row);
      // A mixed search like "Core add-ons" can also find standalone projects.
      // On the main Workshop card, still require a real JAR of that edition.
      const workshop = downloads?.some(({link}) => link.hasAttribute('data-core-download'));
      const rowEdition = workshop ? workshopEdition : edition;
      const hasEdition = !rowEdition || (workshop &&
        downloads.some(({link, choices}) => link.hasAttribute('data-core-download') === coreOnly &&
          choices.some(pair => matchesPlatform(...pair))));
      const shared = selectedEdition && row.dataset.edition?.includes('|');
      const sharedMatch = !shared || fileSetups(row).some(([g,l]) =>
        matchesPlatform(g,l) && supportsEdition(g,l,selectedEdition));
      const correctPair = !row.hasAttribute('data-pairs') || !selectedGame || !selectedLoader ||
        row.dataset.pairs.split('|').includes(selectedGame + '~' + selectedLoader);
      const bundles = [...row.querySelectorAll('[data-collections]')];
      for (const bundle of bundles) {
        bundle.hidden = Boolean(route) || rowEdition === 'Core' || !bundle.dataset.builds.split('|').some(pair => matchesPlatform(...pair.split('~')));
        showRequirements(bundle, selectedGame, selectedLoader);
      }
      const compatibleBundle = bundles.find(bundle => !bundle.hidden);
      const description = row.dataset.search || '';
      const bossRelease = boss && description.includes('cinder tyrant') && (fileIndex ?
        downloads?.some(({choices}) => choices.some(pair => matchesPlatform(...pair))) :
        row.dataset.role === 'Primary' || request.source || request.hud);
      const searchable = description + primaryKind(projectKind, row.dataset.role) + (bossRelease ? ' boss' : '') +
        (compatibleBundle ? ' ' + compatibleBundle.dataset.collections : '');
      const matches = (!owner || fileIndex || row.dataset.owner === owner) &&
        (!namedRoute || !projectOwners.size || row.dataset.owner === namedRoute) &&
        (!sharedProjects || sharedProjects.has(cardRoutes.get(row))) &&
        (!route || !fileIndex || cardRoutes.get(row) === route) &&
        hasEdition && (!requestedRows || requestedRows.has(row.id.slice(5))) &&
        sharedMatch && correctPair && (fileIndex || !request.version ||
          releaseNumbers(row.querySelector('h3')?.textContent || '', row.dataset.game.split('|')).includes(request.version)) &&
        matchesFilters(row.dataset, searchable);
      row.hidden = !matches;
      if (matches && workshop) matchedWorkshopEdition = rowEdition;
      for (const companion of row.querySelectorAll('[data-companion]')) {
        companion.hidden = !companion.dataset.companion.split('|').some(pair => matchesPlatform(...pair.split('~')));
        for (const link of companion.querySelectorAll('a[href^="/projects/"][href*="#file-"]')) {
          const active = matches && !companion.hidden;
          carryPlatform(link, active && selectedGame, active && selectedLoader);
        }
      }
      if (downloads) {
        const collectionSearch = compatibleBundle && words.some(word => !description.includes(word));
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
        // Bundles can also be the primary file. Keep one visible button for a file.
        for (const link of bundles) {
          if (!link.hidden && link.closest('.included-actions') &&
              downloads.some(({link: primary}) => !primary.hidden && primary.href === link.href)) {
            link.hidden = true;
            showRequirements(link, selectedGame, selectedLoader);
          }
        }
        for (const link of row.querySelectorAll('a[href^="/projects/"], a[href^="/collections/"]')) {
          carryPlatform(link, selectedGame, selectedLoader, rowEdition);
          if (link.dataset.projectFiles) {
            const filtered = selectedGame || selectedLoader || rowEdition;
            const label = filtered ? 'matching files' : 'all ' + link.dataset.projectFiles;
            link.textContent = filtered ? 'Matching files' : 'All ' + link.dataset.projectFiles;
            link.setAttribute('aria-label', 'Browse ' + label + ' for ' + row.querySelector('h3').textContent);
          }
        }
      }
      if (matches) visible++;
    }
    updateGuides(selectedGame, selectedLoader, conflict);
    updatePreviews(selectedGame, selectedLoader, conflict);
    updateProjectGuide(selectedGame, selectedLoader, typed.edition || form.elements.namedItem('edition')?.value, conflict);
    for (const link of document.querySelectorAll('[data-library]')) {
      carryPlatform(link, selectedGame, selectedLoader);
    }
    for (const link of document.querySelectorAll('[data-installer]')) {
      if (link === projectInstaller) {
        link.setAttribute('href', initialInstall);
        link.textContent = 'Plan a mod install';
      }
      const isPlugin = selectedLoader && ['Paper', 'Bukkit', 'CraftBukkit', 'Spigot'].includes(selectedLoader);
      link.hidden = Boolean(conflict || isPlugin || (selectedKind && selectedKind !== 'Mod'));
      carryPlatform(link, selectedGame, selectedLoader);
      if (fileIndex || location.pathname === '/projects/grand-workshop/') {
        const choice = edition || typed.edition || form.elements.namedItem('edition')?.value || matchedWorkshopEdition;
        const dest = new URL(link.href);
        if (choice === 'Core' || choice === 'Complete') dest.searchParams.set('mods', 'grand-workshop-' + choice.toLowerCase());
        else dest.searchParams.delete('mods');
        link.href = dest.pathname + dest.search;
      }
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
      promo.hidden = Boolean(owner || sharedProjects || route || edition) || !matchesFilters(promo.dataset, promo.dataset.search);
      for (const action of promo.querySelectorAll('[data-included-loader]')) {
        action.hidden = Boolean(selectedLoader && !action.dataset.includedLoader.split('|').includes(selectedLoader));
        showRequirements(action.querySelector('a'), selectedGame, selectedLoader);
      }
    }
    let matchingBuildCount = 0;
    if (collections) {
      // Exact release searches already list the matching rows. The
      // collection shortcut only knows the latest file for each pair.
      const builds = owner || sharedProjects || requestedRows || request.version || route || edition ? [] : collectionBuilds.filter(([game, loader, , channel, name, filename]) =>
        matchesFilters({ game, loader, kind: 'Mod', role: 'Primary', edition: 'Complete', channel },
          [collections.dataset.search, game, loader, name, filename].join(' ').toLowerCase()));
      matchingBuildCount = builds.length;
      collections.hidden = !matchingBuildCount;
      updateCollectionGuides(builds.map(([game]) => game), selectedGame, selectedLoader);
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
    if (collectionPage) {
      const games = rows.filter(row => !row.hidden).map(row => row.dataset.game);
      updateCollectionGuides(games, selectedGame, selectedLoader);
    }
    for (const section of document.querySelectorAll('[data-promo-group]')) {
      section.hidden = !section.querySelector('[data-promo]:not([hidden])');
    }
    const included = document.querySelectorAll('[data-included]:not([hidden])').length;
    let packCount = 0;
    if (packResults) {
      for (const pack of packRows) {
        const searchPacks = !edition && !fileEdition && !request.source && !request.hud && (selectedKind === 'Resource pack' ||
          ((pastedTitle || words.length) && (!selectedKind || selectedKind === pack.dataset.kind)));
        const match = pastedTitle ? pastedTitle.has(pack.dataset.id) : words.every(word => pack.dataset.search.includes(word));
        pack.hidden = Boolean(sharedProjects) || !searchPacks || exactFiles.has(pack.dataset.id) || !match ||
          Boolean(route && filesByNumber.get(pack.dataset.id)?.project.local !== route) ||
          !pack.dataset.pairs.split('|').some(pair => matchesPlatform(...pair.split('~')));
        if (!pack.hidden) {
          const file = filesByNumber.get(pack.dataset.id);
          if (file && serverProject.test(file.project.local)) {
            carryPlatform(pack.querySelector('a[href^="/resource-packs/"]'), selectedGame, selectedLoader);
          }
          packCount++;
        }
      }
      packResults.hidden = packCount === 0;
    }
    // On navigation, the search and #file target describe the same request.
    // Reuse the actual row match so typed games, editions, titles and roles
    // obey the same rules as the menus. A subsequent edit can move on freely.
    const anchor = opening && !linkProblem && anchorId(location.hash);
    if (anchor && (fileIndex ? !exactFiles.has(anchor) && !packRows.some(row => row.dataset.id === anchor && !row.hidden)
                              : document.getElementById('file-' + anchor)?.hidden)) {
      linkProblem = {ids:[anchor], anchor, reason:'This file doesn’t match the search in the link.'};
      return filter(updateUrl);
    }
    const countLabel = (n, label) => n + ' ' + label + (n === 1 ? '' : 's');
    const totals = [[exactFiles.size, 'file'], [visible, noun], [packCount, 'pack']];
    count.textContent = totals.filter(([n]) => n).map(([n, label]) => countLabel(n, label)).join(' · ') ||
      (included ? countLabel(included, 'included download') :
        matchingBuildCount ? countLabel(matchingBuildCount, 'Complete build') : countLabel(0, noun));
    const inferred = [typed.edition, typed.loader, typed.game].filter(Boolean).join(' ');
    if (linkProblem?.repeated) count.textContent = 'Choose a filter below';
    else if (conflict) count.textContent = 'Search and filters disagree';
    else if (inferred) count.textContent += ' · ' + inferred;
    empty.hidden = visible !== 0 || included !== 0 || matchingBuildCount !== 0 || packCount !== 0 || exactFiles.size !== 0;
    if (nativeResult) {
      nativeResult.hidden = !matchesNative(query, selectedKind, selectedGame, selectedLoader, conflict);
      if (!nativeResult.hidden) {
        count.textContent = empty.hidden ? count.textContent + ' · 1 Horizon edition' : '1 Horizon edition';
        empty.hidden = true;
      }
    }
    reviewFiles(query);
    updateEditions(selectedGame, selectedLoader, conflict, lookup, requestedRows);
    let guide = document.querySelector('[data-runtime-help]');
    if (guide) guide.remove();
    if (!empty.hidden && !conflict && selectedGame && selectedLoader === 'Fabric' &&
        (!selectedKind || selectedKind === 'Mod') && (fileIndex || location.pathname === '/projects/cinder-tyrant/')) {
      const other = rows.find(row => row.dataset.pairs?.split('|').some(pair =>
        pair.startsWith(selectedGame + '~') && /~(?:Legacy|Ornithe) Fabric$/.test(pair)) &&
        words.every(word => (row.dataset.search || '').includes(word) ||
          (word === 'boss' && row.dataset.search?.includes('cinder tyrant'))));
      if (other) {
        const runtime = other.dataset.pairs.split('|').find(pair =>
          pair.startsWith(selectedGame + '~') && /~(?:Legacy|Ornithe) Fabric$/.test(pair)).split('~')[1];
        guide = document.createElement('p');
        guide.dataset.runtimeHelp = '';
        guide.className = 'text-link';
        const link = document.createElement('a');
        const target = new URL('/projects/cinder-tyrant/', location.origin);
        target.searchParams.set('game', selectedGame);
        target.searchParams.set('loader', runtime);
        link.href = target.pathname + target.search + '#files';
        link.textContent = 'See Cinder Tyrant for ' + runtime + ' ' + selectedGame;
        guide.append(link);
        empty.after(guide);
      }
    }
    // A copied file link can point at a row the new filters hide. Keep
    // unrelated fragments, the current history entry and its state intact.
    const file = /^#file-\d+$/.test(location.hash) && document.getElementById(location.hash.slice(1));
    const stale = file && file.matches('[data-record][hidden]');
    if (updateUrl || stale) {
      const url = new URL(location.href);
      const section = form.closest('.library')?.id || '';
      if (stale) {
        // Keep both numbers across refresh when the hidden fragment becomes
        // #files. A deliberate edit below replaces the conflicting search.
        if (linkProblem) {
          if (linkProblem.anchor && savedFields.has('q') &&
              !url.searchParams.getAll('q').flatMap(mentionedFiles).includes(linkProblem.anchor)) {
            url.searchParams.append('q',linkProblem.anchor);
          }
        } else filteredFile = file;
        url.hash = section;
      } else if (filteredFile && !filteredFile.hidden && location.hash.slice(1) === section) {
        // Clearing a filter brings back the original link along with its file.
        url.hash = filteredFile.id;
        filteredFile = null;
      }
      if (updateUrl) {
        if (!file && anchorId(location.hash) && !fileIndex) url.hash = section;
        for (const field of linkFields) if (!savedFields.has(field) && !linkProblem?.repeated?.includes(field)) url.searchParams.delete(field);
        for (const {name, value} of controls) {
          if (linkProblem?.repeated?.includes(name)) continue;
          if (value) url.searchParams.set(name, value);
          else url.searchParams.delete(name);
        }
      }
      if (url.href !== location.href) history.replaceState(history.state, '', url);
    }
    chooseFilter();
    // Normal browsing still offers a version slider. Only constrain Quick
    // download when the search resolves to specific files or excludes them.
    let quickFiles;
    if (fileIndex && (conflict || filesOnly || exactFiles.size || isIdentifier(lookup) ||
        (!visible && (query || packCount || selectedKind)))) {
      const ids = [...exactFiles, ...packRows.filter(row => !row.hidden).map(row => row.dataset.id)];
      quickFiles = ids.map(id => [id, filesByNumber.get(id)?.project.id]);
    } else if (!fileIndex && document.querySelector('.quick-pick') &&
               (conflict || requestedRows || words.length || owner || namedRoute || explicitRelease || anchor)) {
      quickFiles = rows.filter(row => !row.hidden && (!anchor || row.id === 'file-' + anchor))
        .map(row => [row.id.slice(5), row.dataset.owner]);
    }
    // A project or type search can hide the selected project while leaving
    // other results. Only those projects should still offer their mod picker.
    let quickProjects, quickPacks;
    if (fileIndex && !quickFiles && (query || selectedKind || selectedGame || selectedLoader)) {
      quickProjects = rows.filter(row => !row.hidden).map(row => cardRoutes.get(row));
      quickPacks = packRows.filter(row => !row.hidden).map(row =>
        [row.dataset.id, filesByNumber.get(row.dataset.id)?.project.id]);
    }
    form.dispatchEvent(new CustomEvent('releasefilter', {detail: {
      game: selectedGame, loader: selectedLoader, edition: selectedEdition || request.edition || matchedWorkshopEdition || undefined,
      conflict, quickFiles, quickProjects, quickPacks
    }}));
    fileActions(selectedGame, selectedLoader, selectedEdition, conflict,
      Boolean(requestedRows || words.length));
    if (pluginPlanner) form.dispatchEvent(new Event('pluginfilter'));
  }
  let filteredFile;
  function restoreAddress() {
    filteredFile = null;
    linkProblem = readAddress();
    filter(false, true);
  }
  window.addEventListener('popstate', restoreAddress);
  window.addEventListener('hashchange', restoreAddress);
  form.addEventListener('restorefilters', restoreAddress);
  window.addEventListener('pageshow', event => { if (event.persisted) restoreAddress(); });
  function editFilters(event) {
    // The server planner replays its saved menus with a form-level input.
    // Keep an invalid link blocked until a person edits a field or resets it.
    if (linkProblem && event?.target === form && document.querySelector('[data-server-plan]')) return;
    if (linkProblem?.repeated && event?.target?.name) {
      linkProblem.repeated = linkProblem.repeated.filter(key => key !== event.target.name);
      if (!linkProblem.repeated.length) linkProblem = null;
    } else linkProblem = null;
    filter(true);
  }
  form.hidden = false;
  filter(false, true);
  if (linkProblem && (!location.hash || location.hash.startsWith('#file-') || location.hash === '#files')) {
    // The target may be hidden or belong to a different project.
    window.addEventListener('load', () => {
      if (linkProblem) (choices || empty.querySelector('[data-release-help]'))?.scrollIntoView?.({block:'center'});
    }, {once:true});
  }
  form.addEventListener('input', editFilters);
  form.addEventListener('change', event => {
    // Blurring a search after typing can fire change between pointerdown and
    // click. Keep the actual link under the pointer if input already ran.
    if (event.target.name === 'q' && event.target.value === lastQuery) return;
    editFilters();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    filter(!linkProblem);
    // Leave typing and menu changes alone. On Enter, take the player to
    // the match without starting a download or skipping a list of choices.
    const results = [...document.querySelectorAll('[data-file-match], [data-record], [data-pack-match], [data-included], [data-complete-builds]')]
      .filter(row => !row.closest('[hidden]'));
    const first = results[0];
    const single = results.length === 1 && first.classList.contains('file');
    const download = single && first.querySelector('a.button[href]:not([hidden])');
    const target = choices?.querySelector('a') || (!empty.hidden ? empty : download || first?.querySelector('h3 a[href], h4 a[href]') ||
      first?.querySelector('h2, h3, h4') || count);
    if (single && /^file-\d+$/.test(first.id) && /^(?:#files|#file-\d+)?$/.test(location.hash)) {
      filteredFile = null;
      history.replaceState(history.state, '', '#' + first.id);
    }
    if (!target.matches('a[href]')) target.tabIndex = -1;
    target.focus({preventScroll: true});
    const block = single && first.getBoundingClientRect().height <= innerHeight ? first : target;
    block.scrollIntoView?.({block: 'center', inline: 'nearest'});
  });
  // Firefox can flush microtasks before the form's reset action updates its fields.
  form.addEventListener('reset', () => setTimeout(editFilters, 0));
})();
