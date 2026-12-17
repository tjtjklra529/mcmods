// Apply the saved typeface before the first paint. Only a fixed font key is stored.
(() => {
  'use strict';
  const root = document.documentElement;
  const allowed = new Set(['zen', 'orbitron', 'dm', 'system', 'serif', 'mono']);
  const key = 'pixistone_font_v1';
  const shared = ['mcmods.esmp.app', 'wiki.mcmods.esmp.app'].includes(location.hostname);

  function read() {
    try {
      const value = shared
        ? document.cookie.split(';').map(part => part.trim()).find(part => part.startsWith(key + '='))?.slice(key.length + 1)
        : localStorage.getItem(key);
      return allowed.has(value) ? value : '';
    } catch { return ''; }
  }

  function save(value) {
    try {
      if (shared) {
        const age = value ? 31536000 : 0;
        document.cookie = key + '=' + value + '; Path=/; Domain=mcmods.esmp.app; Max-Age=' + age + '; SameSite=Lax; Secure';
      } else if (value) localStorage.setItem(key, value);
      else localStorage.removeItem(key);
      return read() === value;
    } catch { return false; }
  }

  function apply(value) {
    if (value) root.dataset.font = value;
    else delete root.dataset.font;
  }

  let active = read();
  apply(active);
  document.addEventListener('DOMContentLoaded', () => {
    const panel = document.querySelector('[data-font-panel]');
    if (!panel) return;
    const select = panel.querySelector('[data-font-select]');
    const reset = panel.querySelector('[data-font-reset]');
    const status = panel.querySelector('[data-font-status]');
    const names = new Map([...select.options].map(o => [o.value, o.textContent]));
    let saved = true;
    let pending = false;

    function show() {
      if (!pending) select.value = active || 'zen';
      panel.dataset.lit = active ? 'on' : 'off';
      reset.hidden = !active;
      const label = active ? 'On · ' + names.get(active) : 'Site default';
      status.textContent = saved ? label : label + ' · This page only';
    }

    // Changing the typeface can rewrap the whole guide above this footer.
    // Keep the control visible through the font swap on an explicit press only.
    let followUp;
    function keepInView(value) {
      followUp?.abort();
      const keep = () => {
        const target = panel.getBoundingClientRect().height <= window.innerHeight
          ? panel : value ? panel.querySelector('.font-switch') : select;
        target.scrollIntoView({block:'nearest', inline:'nearest', behavior:'instant'});
      };
      keep();
      if (document.fonts?.status !== 'loading') return;
      const task = followUp = new AbortController();
      // Leave the reader where they choose if they move on before the font arrives.
      const stop = () => task.abort();
      for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'pagehide', 'blur']) {
        window.addEventListener(type, stop, {signal:task.signal, passive:true});
      }
      document.fonts.ready.then(() => requestAnimationFrame(() => {
        if (!task.signal.aborted && !document.hidden) keep();
        stop();
      }));
    }

    function commit(value) {
      if (value && !allowed.has(value)) return;
      cancelRestore();
      pending = false;
      active = value;
      saved = save(value);
      apply(value);
      show();
      keepInView(value);
    }

    panel.querySelector('[data-font-apply]').addEventListener('click', () => commit(select.value));
    reset.addEventListener('click', () => {
      commit('');
      select.focus({preventScroll: true});
    });
    function sync() {
      if (!saved) return;
      const next = read();
      if (next === active) return;
      active = next;
      apply(next);
      show();
    }
    // History navigation can restore an old form value after pageshow.
    // Keep the saved choice in charge until the visitor picks a new one.
    select.autocomplete = 'off';
    let restoreTimer;
    function cancelRestore() { clearTimeout(restoreTimer); }
    // A choice stays pending even if it matches the last saved value.
    function pick() {
      cancelRestore();
      pending = true;
    }
    select.addEventListener('input', pick);
    select.addEventListener('change', pick);
    window.addEventListener('pageshow', event => {
      cancelRestore();
      // A slow first load can finish after the visitor has picked a font.
      if (pending && !event.persisted) return sync();
      pending = false;
      sync();
      select.value = active || 'zen';
      restoreTimer = setTimeout(() => { select.value = active || 'zen'; }, 0);
    });
    window.addEventListener('focus', sync);
    window.addEventListener('storage', sync);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
    show();
    panel.hidden = false;
  }, {once: true});
})();
