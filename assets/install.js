// Client-side planner. The static catalog is the only source of links and file IDs.
(() => {
  'use strict';
  const core = 'grand-workshop-core';
  const complete = 'grand-workshop-complete';
  const isAddon = key => key.startsWith('grand-workshop-') && key !== complete && key !== core;

  function resolve(data, pair, selection) {
    const options = data.rows[pair] || {};
    const keys = [...new Set(selection)];
    const missing = keys.filter(key => !Object.hasOwn(options, key));
    const requested = new Set(keys);
    const autoCore = keys.some(isAddon) && !requested.has(core);
    if (autoCore) requested.add(core);
    if (missing.length) return {missing};
    if (requested.has(complete) && requested.has(core)) return {overlap: true};
    if (requested.has(core) && !options[core]) return {missing: [core]};
    const required = new Map(), optional = new Set(), mods = [];
    let unified = false, english = false;
    const ordered = [...requested].sort((a,b) => Number(b === core) - Number(a === core));
    for (const key of ordered) {
      const id = options[key], file = data.builds[id];
      if (file.core && file.core !== options[core]) {
        if (pair !== '1.21.1|Forge' || file.core !== 9858219 || options[core] !== 10018941) return {conflict: true};
        english = true;
      }
      for (const n of file.required) {
        const lib = data.libraries[n], earlier = required.get(lib.project);
        if (!earlier || earlier === n) required.set(lib.project, n);
        else if (lib.project === 306612 && [earlier, n].includes(data.shared[pair])) {
          required.set(lib.project, data.shared[pair]);
          unified = true;
        } else return {conflict: true};
      }
      for (const n of file.optional) optional.add(n);
      mods.push({id,key});
    }
    return {libraries: [...required.values()], mods, optional: [...optional], autoCore, unified, english};
  }

  function identify(pins, expected, size, hash) {
    return expected.filter(n => pins[n]?.[0] === size && pins[n][1] === hash);
  }
  if (typeof document === 'undefined') {
    module.exports = {resolve, identify};
    return;
  }
  const $ = id => document.getElementById(id);
  const data = JSON.parse($('plan-data').textContent);
  const projects = data.projects;
  const keys = Object.keys(projects);
  const query = new URLSearchParams(location.search);
  const game = $('game'), loader = $('loader');
  const raw = (query.get('mods') || '').split(',').filter(Boolean);
  let invalid = raw.some(key => !Object.hasOwn(projects,key));
  const selected = new Set(raw.filter(key => Object.hasOwn(projects,key)));
  const plans = Object.entries(data.rows);
  const pair = () => game.value + '|' + loader.value;
  const message = (parent, text) => node(parent, 'p', text);
  let expected = [], lines = [], revision = 0;
  function node(parent, tag, text, cls) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (cls) el.className = cls;
    parent.append(el);
    return el;
  }
  function link(parent, text, href, cls) {
    const a = node(parent, 'a', text, cls);
    a.href = href;
    return a;
  }
  function button(parent, text, act) {
    const b = node(parent, 'button', text, 'plain');
    b.type = 'button';
    b.addEventListener('click', () => { act(); render(true); $('downloads').focus({preventScroll: true}); });
    return b;
  }
  function setup() {
    let v = query.get('game') || '', l = query.get('loader') || '';
    if (v === '1.5') v = '1.5.0';
    // Unrecognized links stay unresolved. Never replace a specified target with a different one.
    if (v && !data.games.includes(v)) v = '?';
    if (l && !data.platforms.includes(l)) l = '?';
    const eligible = ([name, options]) => {
      const [version, platform] = name.split('|');
      return (!v || v === version) && (!l || l === platform) && [...selected].every(k => options[k]);
    };
    const preferred = ['1.21.1|Fabric', data.rows['1.21.1|Fabric']];
    const choice = (preferred[1] && eligible(preferred) ? preferred : plans.find(eligible))?.[0]?.split('|');
    for (const [control, names, current, other] of [[game, data.games, v, choice?.[0]], [loader, data.platforms, l, choice?.[1]]]) {
      control.add(new Option('Choose ' + (control === game ? 'version' : 'loader'), ''));
      for (const name of names) control.add(new Option(name,name));
      control.value = current === '?' ? '' : current || other || '';
    }
  }
  function planURL() {
    const url = new URL('/install/', location.origin);
    if (game.value) url.searchParams.set('game',game.value);
    if (loader.value) url.searchParams.set('loader',loader.value);
    const chosen = keys.filter(k => selected.has(k));
    if (chosen.length) url.searchParams.set('mods',chosen.join(','));
    return url;
  }
  function choices() {
    const host = $('options'), options = data.rows[pair()] || {};
    const list = keys.filter(k => options[k]);
    const singles = list.filter(k => !k.startsWith('grand-workshop-'));
    const editions = list.filter(k => k === core || k === complete);
    const addons = list.filter(isAddon);
    host.replaceChildren();
    function pick(key) {
      const project = projects[key], file = data.builds[options[key]];
      const label = node(host,'label','','pick');
      const img = node(label,'img');
      img.alt = '';
      img.src = project.art;
      img.width = img.height = 56;
      const copy = node(label,'span');
      const title = node(copy,'strong',project.name);
      if (file.hint.includes('Beta')) node(title,'span','Beta','beta');
      const hint = key === core && !addons.length ? 'Five worktables and the base set of building pieces.' : project.caption;
      node(copy,'small',hint);
      const check = node(label,'input');
      check.type = 'checkbox';
      check.value = key;
      check.checked = selected.has(key);
      check.autocomplete = 'off';
      check.setAttribute('aria-label',project.name);
      check.addEventListener('change', () => {
        if (check.checked) selected.add(key);
        else selected.delete(key);
        render(false);
      });
    }
    singles.forEach(pick);
    if (editions.length) node(host,'h3','Grand Workshop');
    editions.forEach(pick);
    if (addons.length) {
      node(host,'h3','Individual Workshop add-ons');
      message(host,'Choose any of these to include Core automatically. Complete already includes all of them.');
      addons.forEach(pick);
    }
    $('available').textContent = list.length ? list.length + (list.length === 1 ? ' choice' : ' choices') + ' for ' + loader.value + ' ' + game.value : 'No files selected for this platform.';
    const help = $('pair-help');
    help.hidden = Boolean(list.length);
    help.replaceChildren();
    if (!list.length) {
      const alternatives = data.platforms.filter(l => data.rows[game.value+'|'+l]);
      help.append(game.value && loader.value ? 'No mod files for '+loader.value+' on '+game.value+'. ' : 'Choose a Minecraft version and loader. ');
      for (const name of alternatives) {
        button(help,'Use '+name, () => {loader.value = name;});
        help.append('  ');
      }
    }
    const back = planURL();
    back.pathname = '/';
    back.searchParams.delete('mods');
    back.hash = 'projects';
    $('browse').href = back;
  }
  function row(id, name, url, hint, details, guide, optional = false) {
    const li = node($(optional ? 'extra-list' : 'required'),'li','','planned-file');
    li.dataset.file = id;
    const copy = node(li,'div');
    node(copy,'h3',name);
    if (hint) message(copy,hint);
    const links = node(copy,'div','','links');
    link(links,'File #'+id,details);
    if (guide) link(links,'Guide',guide);
    const a = link(li,'Download',url,'button');
    a.setAttribute('aria-label','Download '+name);
    expected.push(id);
    lines.push([name+' · #'+id,data.builds[id]?.filename,hint,url].filter(Boolean).join('\n'));
  }
  function showPlan(notice, result) {
    const {libraries,mods,optional,autoCore,unified,english} = result;
    message(notice,'Put these JARs in the mods folder of your '+loader.value+' profile. Keep one copy of each file.');
    if (autoCore) message(notice,'Core is included for your Workshop add-ons.');
    if (english) message(notice,'This list uses the English Core. If you have Core #9858219, it also works with these add-ons. Keep just one.');
    if (unified) message(notice,'These mods name different Fabric API versions. The single version below meets their declared requirements. Use Fabric Loader 0.19.5.');
    if (loader.value === 'Quilt' && libraries.includes(5955603)) message(notice,'QFAPI and QSL come together in one file.');
    if (loader.value === 'Quilt' && mods.some(m => [9751439,9740320].includes(m.id))) message(notice,'This selection uses a Fabric-format file on Quilt.');
    if (mods.some(m => m.id === 9146023)) message(notice,'Use Java 21 for this profile. Praseodymium needs it even if another mod lists Java 17.');
    lines.push('Minecraft '+game.value+' · '+loader.value, ...Array.from(notice.children, el => el.textContent), '\nRequired downloads');
    for (const n of libraries) {
      const lib = data.libraries[n];
      row(n,lib.name,lib.url,'Required library',lib.details);
    }
    for (const {id,key} of mods) {
      const file = data.builds[id], project = projects[key];
      row(id,project.name,file.url,file.hint,project.path+'#file-'+id,project.guide);
    }
    const total = libraries.length + mods.length;
    $('file-count').textContent = total + (total === 1 ? ' file' : ' files');
    $('extras').hidden = !optional.length;
    if (optional.length) lines.push('\nOptional resource packs');
    for (const n of optional) {
      const extra = data.extras[n];
      row(n,extra.name,extra.url,'',extra.details,null,true);
    }
    $('utils').hidden = false;
    $('plan-status').textContent = total+' required, '+optional.length+' optional.';
    $('jump').textContent = 'Your downloads ('+total+') ↓';
  }
  function render(rebuild, update = true) {
    revision++;
    $('files').value = $('progress').textContent = '';
    $('results').replaceChildren();
    $('verify').open = false;
    $('setup').textContent = game.value && loader.value ? loader.value+' · '+game.value : '';
    if (rebuild) choices();
    expected = [];
    lines = [];
    const notice = $('notice');
    notice.replaceChildren();
    $('required').replaceChildren();
    $('extra-list').replaceChildren();
    $('extras').hidden = $('utils').hidden = $('copy-fallback').hidden = true;
    $('extras').open = false;
    $('copy-fallback').value = $('copy-result').textContent = $('file-count').textContent = '';
    $('clear').disabled = !invalid && !selected.size;
    $('jump').textContent = 'Your downloads ↓';
    const result = resolve(data,pair(),keys.filter(k => selected.has(k)));
    if (invalid) {
      node(notice,'h3','An item in this link is unavailable');
      message(notice,'Check the remaining choices before downloading.');
      button(notice,'Keep recognized choices',() => {invalid = false;});
    } else if (!data.rows[pair()]) {
      node(notice,'h3','Choose a supported setup');
      message(notice,'Use the version and loader menus above to find the available files.');
    } else if (result.missing) {
      node(notice,'h3','No matching file for part of this list');
      message(notice,'Switch version or loader, or remove the unavailable choices.');
      for (const key of result.missing) button(notice,'Remove '+projects[key].name,() => selected.delete(key));
    } else if (result.overlap) {
      node(notice,'h3','Choose one Workshop edition');
      message(notice,'Complete already includes Core and all 19 collections. Installing both would load the same content twice.');
      button(notice,'Keep Complete', () => { for (const key of selected) if (key === core || isAddon(key)) selected.delete(key); });
      button(notice,'Keep Core and selected add-ons', () => {selected.delete(complete); selected.add(core);});
    } else if (result.conflict) {
      node(notice,'h3','These files need different dependencies');
      message(notice,'Use separate profiles or remove a mod.');
    } else if (!selected.size) {
      node(notice,'h3','Start with a mod');
      message(notice,'Choose a mod to see its CurseForge files, required libraries and any optional resource packs.');
      if (pair() === '1.21.1|Fabric') {
        message(notice,'Try a combination');
        const list = node(notice,'ul');
        for (const [title,values] of [['Cinder Tyrant + Carry & Quarry',['cinder-tyrant','carry-quarry']],['Hearthworks + Cultivation',['grand-workshop-hearthworks','grand-workshop-cultivation']]]) {
          button(node(list,'li'),title,() => values.forEach(k => selected.add(k)));
        }
      }
    } else showPlan(notice,result);
    if ($('utils').hidden) $('plan-status').textContent = notice.querySelector('h3').textContent;
    if (update && !invalid) history.replaceState(null,'',planURL());
  }
  $('files').addEventListener('change', async event => {
    const current = ++revision;
    const files = Array.from(event.target.files);
    const progress = $('progress'), results = $('results');
    progress.textContent = '';
    results.replaceChildren();
    if (!files.length) return;
    if (!window.crypto?.subtle) {
      progress.textContent = 'File checks need a secure connection and a browser with Web Crypto.';
      return;
    }
    const required = Array.from($('required').children, el => Number(el.dataset.file));
    const sizes = new Set(expected.map(n => data.pins[n][0]));
    const found = new Set();
    for (const [index,file] of files.entries()) {
      progress.textContent = 'Checking file '+(index+1)+' of '+files.length+'…';
      let matches = [];
      let note = 'No match in this plan';
      try {
        if (sizes.has(file.size)) {
          const bytes = await file.arrayBuffer();
          if (current !== revision) return;
          const digest = new Uint8Array(await window.crypto.subtle.digest('SHA-256',bytes));
          const hex = Array.from(digest,byte => byte.toString(16).padStart(2,'0')).join('');
          matches = identify(data.pins,expected,file.size,hex);
        }
      } catch {
        note = 'Unable to read or check this file';
      }
      if (current !== revision) return;
      if (matches.length) {
        const duplicate = matches.every(n => found.has(n));
        note = (duplicate ? 'Duplicate of ' : 'Matches ') + matches.map(n => '#'+n).join(', ');
        if (duplicate) note += '. Keep only one copy';
        for (const n of matches) found.add(n);
      }
      node(results,'li',file.name+' — '+note,matches.length ? '' : 'unmatched');
    }
    const matched = required.filter(n => found.has(n)).length;
    progress.textContent = matched+' of '+required.length+' required files matched. '+(found.size-matched)+' optional.';
  });
  async function copy(text, label) {
    const current = revision;
    $('copy-fallback').hidden = true;
    try {
      await navigator.clipboard.writeText(text);
      if (current === revision) $('copy-result').textContent = label;
    } catch {
      if (current !== revision) return;
      $('copy-result').textContent = 'Select and copy the text below.';
      const manual = $('copy-fallback');
      manual.value = text;
      manual.hidden = false;
      manual.focus();
      manual.select();
    }
  }
  $('share').addEventListener('click',() => copy(planURL().href,'Link copied. It opens these choices with the current files.'));
  $('copy-list').addEventListener('click',() => copy(lines.join('\n'),'File names, IDs and download links copied.'));
  $('clear').addEventListener('click',() => {selected.clear();invalid=false;render(true);game.focus({preventScroll:true});});
  game.addEventListener('change',() => render(true));
  loader.addEventListener('change',() => render(true));
  setup();
  render(true,false);
  $('planner').hidden = false;
})();
