(() => {
  const panel = document.getElementById('heart-row');
  if (!panel) return;
  const slider = panel.querySelector('#heart-count');
  const icons = panel.querySelectorAll('.heart-strip span');
  const badge = panel.querySelector('.heart-strip b');
  const label = panel.querySelector('label');
  const total = panel.querySelector('output');
  const count = panel.querySelector('[data-heart-count]');
  const health = panel.querySelector('[data-heart-health]');
  function paint() {
    const n = slider.valueAsNumber;
    icons.forEach((slot, i) => slot.toggleAttribute('data-vacant', i >= n));
    badge.textContent = n > 9 ? String(n - 8) : '';
    total.textContent = n;
    count.textContent = n > 9
      ? '8 single Hearts + ' + (n - 8) + ' on the last icon = ' + n + ' equipped.'
      : n === 0 ? 'The row disappears when no Hearts are equipped.'
      : n === 1 ? 'One icon represents one equipped Heart.'
      : n + ' icons represent ' + n + ' equipped Hearts.';
    health.textContent = '20 base HP + ' + 2 * n + ' bonus HP = ' + (20 + 2 * n) + ' max HP.';
    slider.setAttribute('aria-valuetext', count.textContent + ' ' + health.textContent);
  }
  slider.addEventListener('input', paint);
  slider.addEventListener('change', paint);
  window.addEventListener('pageshow', paint);
  paint();
  label.hidden = slider.hidden = false;
  if (location.hash === '#heart-row') panel.open = true;
  window.addEventListener('hashchange', () => {
    if (location.hash === '#heart-row') panel.open = true;
  });
})();

(() => {
  // Clear only the Heart choice, preserving the player's game, loader and exact file query.
  const form = document.querySelector('[data-filters]');
  const choice = form?.elements.namedItem('heart');
  const empty = document.querySelector('[data-empty]');
  if (!choice || !empty) return;
  const help = document.createElement('button');
  help.type = 'button';
  help.className = 'heart-clear';
  help.textContent = 'Clear Heart use only';
  help.hidden = true;
  empty.append(' ', help);
  function reflect() {
    help.hidden = !choice.value;
    const runtime = document.querySelector('[data-runtime-help]');
    if (runtime && choice.value === 'equip') runtime.hidden = true;
  }
  help.addEventListener('click', () => {
    choice.value = '';
    choice.dispatchEvent(new Event('input', {bubbles:true}));
    choice.focus();
  });
  form.addEventListener('input', reflect);
  form.addEventListener('change', reflect);
  form.addEventListener('reset', () => setTimeout(reflect, 0));
  reflect();
})();
