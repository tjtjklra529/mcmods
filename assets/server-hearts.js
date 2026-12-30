(() => {
  const panel = document.getElementById('heart-odds');
  if (!panel) return;
  const start = panel.querySelector('#hearts-start');
  const end = panel.querySelector('#hearts-end');
  const keep = panel.querySelector('#hearts-keep');
  const title = panel.querySelector('[data-result]');
  const chance = panel.querySelector('[data-probability]');
  const plot = panel.querySelector('.odds-bars');
  const hint = panel.querySelector('[for="hearts-end"]');
  const percent = new Intl.NumberFormat('en', {style: 'percent', maximumFractionDigits: 2});

  function distribution(count, retainAll) {
    // At most 128 independent rolls. Compute both tails directly to avoid subtracting near-equal numbers.
    const probabilities = Array(count + 1).fill(0);
    if (retainAll) {
      probabilities[count] = 1;
    } else {
      probabilities[0] = 0.65 ** count;
      for (let k = 1; k <= count; k++) {
        probabilities[k] = probabilities[k - 1] * (count - k + 1) / k * (0.35 / 0.65);
      }
    }
    return probabilities;
  }

  function paint(reset) {
    const n = start.valueAsNumber;
    const odds = distribution(n, keep.checked);
    const highest = Math.max(...odds);
    end.max = n;
    if (reset || keep.checked) end.value = odds.indexOf(highest);
    const selected = end.valueAsNumber;
    const p = odds[selected];
    const label = p < 0.0001 ? 'Less than 0.01%' : percent.format(p);
    panel.querySelector('#hearts-total').textContent = n;
    panel.querySelector('[data-all]').textContent = 'Keep ' + n;
    end.disabled = keep.checked;
    end.hidden = hint.hidden = keep.checked;
    start.setAttribute('aria-valuetext', n + (n === 1 ? ' Heart' : ' Hearts'));
    title.textContent = selected + ' kept · ' + (n - selected) + ' removed from your row';
    chance.textContent = keep.checked ? 'All Hearts stay equipped' : label + ' chance';
    end.setAttribute('aria-valuetext', title.textContent + ', ' + chance.textContent);
    plot.replaceChildren(...odds.map((probability, k) => {
      const bar = document.createElement('span');
      bar.style.height = (100 * probability / highest) + '%';
      if (k === selected) bar.dataset.selected = '';
      return bar;
    }));
  }

  for (const event of ['input', 'change']) {
    start.addEventListener(event, () => paint(true));
    end.addEventListener(event, () => paint(false));
  }
  keep.addEventListener('change', () => paint(true));
  for (const button of panel.querySelectorAll('[data-trial]')) {
    button.addEventListener('click', () => {
      keep.checked = false;
      start.value = start.max;
      end.max = start.max;
      end.value = button.dataset.trial;
      paint(false);
      end.focus({preventScroll: true});
      panel.querySelector('.odds-calculator').scrollIntoView?.({block: 'nearest'});
    });
  }
  panel.querySelector('.odds-trials').hidden = false;
  panel.querySelector('.odds-calculator').hidden = false;
  function showLinked() {
    if (location.hash === '#heart-odds') panel.open = true;
  }
  window.addEventListener('hashchange', showLinked);
  window.addEventListener('pageshow', () => paint(false));
  showLinked();
  paint(false);

  const filters = document.querySelector('[data-filters]');
  const revival = filters.elements.namedItem('revival');
  const empty = document.querySelector('[data-empty]');
  const retry = document.createElement('button');
  retry.type = 'button';
  retry.className = 'odds-reset';
  retry.textContent = 'Clear the revival filter';
  retry.addEventListener('click', () => {
    revival.value = '';
    revival.dispatchEvent(new Event('change', {bubbles: true}));
    revival.focus();
  });
  empty.append(' ', retry);
  function reflect() { retry.hidden = !revival.value; }
  filters.addEventListener('input', reflect);
  filters.addEventListener('change', reflect);
  filters.addEventListener('reset', () => setTimeout(reflect));
  window.addEventListener('pageshow', reflect);
  reflect();
})();
