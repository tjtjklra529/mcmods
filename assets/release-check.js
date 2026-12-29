// Compare just one owner-selected file at a time. Nothing is uploaded or persisted.
(() => {
  const boxClass = '.release-check';
  const canCheck = typeof window.crypto?.subtle?.digest === 'function' &&
    typeof window.File?.prototype?.arrayBuffer === 'function';
  const canCopy = typeof navigator.clipboard?.writeText === 'function';

  // Size can exclude an unrelated file. Only a digest identifies a release.
  const bySize = new Map(), byId = new Map();
  if (canCheck && Array.isArray(window.PixistoneReleases)) {
    // The homepage can identify the opt-in Alpha without advertising it as
    // a regular release to the installer, project filters or quick picker.
    const preview = document.getElementById('preview-identity');
    const entries = preview ? window.PixistoneReleases.concat(JSON.parse(preview.textContent)) : window.PixistoneReleases;
    for (const file of entries) {
      if (!Number.isSafeInteger(file.id) || !/^[a-z0-9-]+$/.test(file.slug) ||
          !Number.isSafeInteger(file.bytes) || file.bytes < 1 || !/^[0-9a-f]{64}$/.test(file.sha256)) continue;
      if (!bySize.has(file.bytes)) bySize.set(file.bytes, []);
      bySize.get(file.bytes).push(file);
      byId.set(file.id, file);
    }
  }

  function link(file, label) {
    const a = document.createElement('a');
    // A previous game filter can hide the right release, even on this same project.
    a.href = '/projects/' + file.slug + '/?q=' + file.id + '#file-' + file.id;
    a.textContent = label;
    return a;
  }

  function describe(status, file) {
    const kind = file.role === 'Primary' ? file.kind : file.role;
    const match = document.createElement('span');
    match.className = 'release-result';
    const title = document.createElement('b');
    title.textContent = file.name;
    const info = document.createElement('span');
    info.textContent = kind === 'Data pack'
      ? 'Data pack · World host only. See File details for exact game and loader combinations. Joining players skip this ZIP.'
      : [kind, file.gameVersions.length && 'Minecraft ' + file.gameVersions.join(', '),
      file.loaders.join(' / ')].filter(Boolean).join(' · ');
    const published = document.createElement('bdi');
    published.textContent = file.filename;
    match.append(title, info, published);
    if (kind === 'Source' || kind === 'Optional client HUD') {
      const note = document.createElement('span');
      note.textContent = kind === 'Source' ? 'Editable code only. Keep this file out of your game folders.'
        : 'Optional HUD for players joining Server Edition. Install it only on the client.';
      match.append(note);
    }
    const actions = document.createElement('span');
    actions.className = 'release-links';
    actions.append(link(file, 'File details #' + file.id));
    const parent = byId.get(file.parentId);
    if (parent && parent.slug === file.slug && parent.role === 'Primary') {
      const relation = kind === 'Data pack' ? 'CurseForge attachment parent' : 'Related ' + parent.kind.toLowerCase();
      actions.append(link(parent, relation + ' #' + parent.id));
    }
    match.append(actions);
    status.append(match);
  }

  function addButton(host, text, run) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.addEventListener('click', run);
    host.append(button);
    return button;
  }

  // The homepage and file details use the same local-only picker.
  function picker(box, actions, expected) {
    const input = document.createElement('input');
    input.type = 'file';
    input.hidden = true;
    input.setAttribute('aria-label','Downloaded file to check');
    const check = addButton(actions, expected ? 'Check a download' : 'Choose file', () => input.click());
    const status = document.createElement('p');
    status.setAttribute('role','status');
    status.setAttribute('aria-atomic','true');
    const report = (message, kind = '') => {
      status.dataset.outcome = kind;
      status.textContent = message;
    };
    const lookup = async (file, candidates) => {
      check.disabled = true;
      report('Comparing files…');
      try {
        const value = await window.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        const digest = Array.from(new Uint8Array(value), x => x.toString(16).padStart(2, '0')).join('');
        if (expected?.hash === digest && expected.length === file.size) {
          report('Match. Your file is identical to this release.', 'match');
          return;
        }
        const matches = candidates.filter(f => f.sha256 === digest);
        if (matches.length === 1) {
          if (expected) report('Different release. Your file matches the one below.', 'different');
          else report('Exact match', 'match');
          describe(status, matches[0]);
        } else {
          report(expected ? 'Different contents. Check the Minecraft version and loader, or download this release again.'
            : 'No exact match in these downloads. Check the project and whether the download finished.', 'different');
        }
      } catch {
        report(expected ? 'Could not read the file. Choose a local copy or compare the SHA-256 value manually.'
          : 'Could not read the file. Choose a saved copy on this device.', 'different');
      } finally {
        check.disabled = false;
      }
    };
    const recover = expected && bySize.size ? addButton(actions, 'Identify this file', () => {
      const file = pending;
      clear();
      check.focus({preventScroll:true});
      if (file) lookup(file, bySize.get(file.size));
    }) : null;
    let pending;
    function clear() {
      pending = null;
      if (recover) recover.hidden = true;
    }
    clear();
    // Discard the pending handle as soon as the player leaves this comparison.
    box.closest('details')?.addEventListener('toggle', e => {
      if (!e.currentTarget.open) clear();
    });
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file || check.disabled) return;
      clear();
      const candidates = bySize.get(file.size) || [];
      if (expected && file.size !== expected.length) {
        report('Different size. This release is ' + expected.length.toLocaleString('en-US') + ' bytes.', 'different');
        if (recover && candidates.length) {
          pending = file;
          recover.hidden = false;
        }
        return;
      }
      if (!expected && !candidates.length) {
        report('No file of this size in these downloads. Check whether the download finished.', 'different');
        return;
      }
      lookup(file, candidates);
    });
    if (expected) {
      const note = document.createElement('p');
      note.className = 'release-note';
      note.textContent = 'Choose a saved file to compare it on this device. Nothing is uploaded.';
      box.append(note);
    } else {
      check.setAttribute('aria-describedby', 'identify-help');
    }
    box.append(input, status);
  }

  const finder = document.getElementById('identify');
  if (finder && bySize.size) {
    const label = document.createElement('div');
    const heading = document.createElement('h3');
    heading.textContent = 'Identify a download';
    const note = document.createElement('p');
    note.id = 'identify-help';
    note.textContent = 'Find the exact release of a JAR or ZIP, even if renamed. Your file stays on this device.';
    label.append(heading, note);
    const actions = document.createElement('div');
    actions.className = 'release-actions';
    finder.replaceChildren(label, actions);
    picker(finder, actions);
    finder.hidden = false;
  }

  function setup(box) {
    if (box.dataset.ready || (!canCheck && !canCopy)) return;
    const hash = box.querySelector('code').textContent.trim();
    const length = Number(box.dataset.bytes);
    if (!/^[0-9a-f]{64}$/.test(hash) || !Number.isSafeInteger(length) || length < 1) return;
    box.dataset.ready = 'true';
    const actions = document.createElement('div');
    actions.className = 'release-actions';
    box.append(actions);
    if (canCheck) picker(box, actions, {hash, length});
    if (canCopy) {
      addButton(actions, 'Copy SHA-256', async () => {
        try {
          await navigator.clipboard.writeText(hash);
          copied.textContent = 'Copied';
        } catch {
          copied.textContent = 'Select the value above to copy it manually.';
        }
      });
      const copied = document.createElement('span');
      copied.setAttribute('role','status');
      actions.append(copied);
    }
  }
  function show(details) {
    if (!details.open) return;
    const box = details.querySelector(boxClass);
    if (box) setup(box);
  }
  document.addEventListener('toggle', e => {
    if (e.target.matches('details')) show(e.target);
  }, true);
  document.querySelectorAll('details[open]').forEach(show);
})();
