// Identify an original native package without opening its archive or reading a save.
(() => {
  const button = document.getElementById('identify-package');
  const picker = document.getElementById('native-file');
  const result = document.getElementById('package-result');
  const packages = [...document.querySelectorAll('.native-files [data-build]')];
  if (!button || !window.crypto?.subtle?.digest || !window.File?.prototype?.arrayBuffer) return;

  const messages = {
    r2: 'Revision 2 matches. Its item IDs start with useful_stuff:. Keep a backup. This file alone cannot identify which package created your world.',
    preview: 'Original preview matches. Its item IDs start with things:. Keep your original package and world. Check the upgrade guide before switching, especially if you also used Things.',
    different: 'Unknown package. It matches neither public 0.0.1 file. Keep your original world closed until you can confirm its version.',
    error: 'Could not read the file. Try a local copy or compare the SHA-256 manually.'
  };
  function report(kind) {
    result.dataset.outcome = kind;
    result.textContent = messages[kind];
  }
  button.hidden = false;
  button.addEventListener('click', () => picker.click());
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file || button.disabled) return;
    const possible = packages.filter(row => Number(row.dataset.length) === file.size);
    if (!possible.length) return report('different');
    button.disabled = true;
    try {
      const digest = await window.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
      const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
      const found = possible.find(row => row.querySelector('.digest').textContent === hex);
      report(found ? found.dataset.build : 'different');
    } catch {
      report('error');
    } finally {
      button.disabled = false;
    }
  });
})();
