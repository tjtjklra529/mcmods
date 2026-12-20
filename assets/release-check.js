// Compare just one owner-selected file at a time. Nothing is uploaded or persisted.
(() => {
  const boxClass = '.release-check';
  const canCheck = typeof window.crypto?.subtle?.digest === 'function' &&
    typeof window.File?.prototype?.arrayBuffer === 'function';
  const canCopy = typeof navigator.clipboard?.writeText === 'function';

  function setup(box) {
    if (box.dataset.ready || (!canCheck && !canCopy)) return;
    const hash = box.querySelector('code').textContent.trim();
    const length = Number(box.dataset.bytes);
    if (!/^[0-9a-f]{64}$/.test(hash) || !Number.isSafeInteger(length) || length < 1) return;
    box.dataset.ready = 'true';
    const actions = document.createElement('div');
    actions.className = 'release-actions';
    box.append(actions);
    const addButton = (text, run) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = text;
      button.addEventListener('click', run);
      actions.append(button);
      return button;
    };
    const status = document.createElement('p');
    status.setAttribute('role','status');
    status.setAttribute('aria-atomic','true');
    const report = (message, kind = '') => {
      status.dataset.outcome = kind;
      status.textContent = message;
    };
    if (canCheck) {
      const input = document.createElement('input');
      input.type = 'file';
      input.hidden = true;
      input.setAttribute('aria-label','Downloaded file to check');
      const check = addButton('Check a download', () => input.click());
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file || check.disabled) return;
        // Reject unrelated large files before reading their contents.
        if (file.size !== length) {
          report('Different size. This release is ' + length.toLocaleString('en-US') +
            ' bytes. Check the version and whether your download finished.', 'different');
          return;
        }
        check.disabled = true;
        report('Comparing files…');
        try {
          const value = await window.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
          const actual = Array.from(new Uint8Array(value), x => x.toString(16).padStart(2, '0')).join('');
          if (hash === actual) report('Match. Your file is identical to this release.', 'match');
          else report('Different contents. Check the Minecraft version and loader, or download this release again.', 'different');
        } catch {
          report('Could not read the file. Choose a local copy or compare the SHA-256 value manually.', 'different');
        } finally {
          check.disabled = false;
        }
      });
      const note = document.createElement('p');
      note.className = 'release-note';
      note.textContent = 'Choose a saved file to compare it on this device. Nothing is uploaded.';
      box.append(input, note, status);
    }
    if (canCopy) {
      addButton('Copy SHA-256', async () => {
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
