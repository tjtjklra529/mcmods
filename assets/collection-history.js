// Keep the full Complete history on the same Minecraft version and loader.
(() => {
  const link = document.querySelector('[data-complete-history]');
  const form = document.querySelector('[data-filters]');
  if (!link || !form || form.hidden) return;
  const original = link.href;
  const label = link.textContent;
  const pairs = JSON.parse(link.dataset.completeHistory);
  function refresh() {
    const {game, loader} = form.elements;
    const url = new URL(original);
    if (game.value) url.searchParams.set('game', game.value);
    if (loader.value) url.searchParams.set('loader', loader.value);
    const count = pairs.reduce((sum, [g, l, n]) =>
      (!game.value || game.value === g) && (!loader.value || loader.value === l) ? sum + n : sum, 0);
    const platform = [loader.value, game.value].filter(Boolean).join(' ');
    link.href = url.href;
    link.hidden = !count;
    link.textContent = platform
      ? 'Search Complete history for ' + platform + ' · ' + count + (count === 1 ? ' JAR' : ' JARs')
      : label;
  }
  refresh();
  form.addEventListener('input', refresh);
  form.addEventListener('change', refresh);
  form.addEventListener('reset', () => setTimeout(refresh, 0));
})();
