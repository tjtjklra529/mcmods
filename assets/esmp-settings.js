// Shared by the ESMP sites. Only the appearance choice is stored.
(() => {
  'use strict';
  const root = document.documentElement;
  const key = 'esmp_theme';
  const shared = /(^|\.)esmp\.app$/i.test(location.hostname) && location.protocol === 'https:';
  const read = () => {
    try {
      const value = shared
        ? document.cookie.split(/;\s*/).find(item => item.startsWith(key + '='))?.split('=')[1]
        : localStorage.getItem(key);
      return value === 'midnight' ? 'midnight' : 'milk';
    } catch { return root.dataset.esmpTheme || 'milk'; }
  };
  root.dataset.esmpTheme = read();

  function mount() {
    if (document.getElementById('esmp-appearance')) return;
    if (!document.querySelector('link[href*="Zen+Kaku+Gothic+Antique"],link[href*="Zen%20Kaku%20Gothic%20Antique"]') &&
        !Array.from(document.fonts || []).some(face => /Zen Kaku Gothic Antique/i.test(face.family))) {
      const font = document.createElement('link');
      font.rel = 'stylesheet';
      font.href = 'https://fonts.googleapis.com/css2?family=Zen+Kaku+Gothic+Antique:wght@400;500;700;900&display=swap';
      document.head.append(font);
    }

    const host = document.createElement('span');
    host.id = 'esmp-appearance';
    const slot = document.querySelector('[data-esmp-settings-host]');
    const footer = document.querySelector('body > footer,footer:not(article footer)');
    if (!slot && !footer) host.style.cssText = 'position:fixed;right:14px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:1000';
    (slot || footer || document.body).append(host);
    const ui = host.attachShadow({mode:'open'});
    ui.innerHTML = `
      <style>
        :host{display:inline-flex;vertical-align:middle;flex:0 0 auto;line-height:1;--paper:#fffdf7;--ink:#221f24;--line:#d6d1c9;--orange:#ff911e;--cyan:#007688;--muted:#615e66;--magenta:#b12074}
        :host([data-theme="midnight"]){--paper:#151827;--ink:#fffdf7;--line:#494e65;--muted:#c0c6d6;--cyan:#68dce9;--magenta:#ff89c0}
        *{box-sizing:border-box;font-family:"Zen Kaku Gothic Antique",system-ui,sans-serif;letter-spacing:normal;text-transform:none;text-align:left}
        button{display:inline-grid;place-items:center;cursor:pointer;width:40px;height:40px;padding:0;border:1px solid var(--line);border-radius:50%;color:var(--ink);background:var(--paper)}
        button:hover{color:#25190b;background:var(--orange);border-color:transparent}
        button:focus-visible,label:has(input:focus-visible){outline:3px solid var(--cyan);outline-offset:3px}
        svg{display:block;width:21px;height:21px;stroke:currentColor;stroke-width:1.75;stroke-linecap:round;stroke-linejoin:round;fill:none}
        dialog{color:var(--ink);background:var(--paper);width:min(380px,calc(100vw - 32px));max-width:none;max-height:calc(100dvh - 32px);border:1px solid var(--line);border-radius:22px;padding:22px;box-shadow:0 24px 80px #10121e35;line-height:1.45;margin:auto}
        dialog::backdrop{background:#12132280}
        header{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}
        h2{font-size:24px;font-weight:900;margin:0}
        fieldset{margin:0;padding:0;border:none;min-width:0}
        legend{font-weight:700;font-size:16px;padding:0}
        label{display:flex;align-items:center;gap:12px;padding:12px;margin:10px 0 0;border:1px solid var(--line);border-radius:13px;font-size:16px;font-weight:700;cursor:pointer}
        label:has(input:checked){box-shadow:inset 0 0 0 2px var(--orange);border-color:var(--orange)}
        label:hover{border-color:var(--cyan)}
        input{width:18px;height:18px;margin:0 0 0 auto;accent-color:var(--magenta);cursor:pointer}
        i{width:44px;height:32px;flex-shrink:0;border-radius:7px;border:1px solid #83808c66;background:linear-gradient(to right,#ff911e 55%,#22c7d7 55% 78%,#e54399 78%) bottom/100% 8px no-repeat,#fffdf7}
        i.night{background-color:#151827}
        p{font-size:14px;font-weight:500;line-height:1.5;color:var(--muted);margin:14px 0 0}
      </style>
      <button type="button" aria-label="Settings" title="Settings" aria-haspopup="dialog">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.34 9.23 19.65 10.23 22.02 10.73 22.02 13.27 19.65 13.77 19.15 15.23 18.66 16.15 19.98 18.19 18.19 19.98 16.15 18.66 14.77 19.34 13.77 19.65 13.27 22.02 10.73 22.02 10.23 19.65 8.77 19.15 7.85 18.66 5.81 19.98 4.02 18.19 5.34 16.15 4.66 14.77 4.35 13.77 1.98 13.27 1.98 10.73 4.35 10.23 4.85 8.77 5.34 7.85 4.02 5.81 5.81 4.02 7.85 5.34 9.23 4.66 10.23 4.35 10.73 1.98 13.27 1.98 13.77 4.35 15.23 4.85 16.15 5.34 18.19 4.02 19.98 5.81 18.66 7.85Z"/><circle cx="12" cy="12" r="3.6"/></svg>
      </button>
      <dialog aria-labelledby="prefs-title">
        <header><h2 id="prefs-title">Settings</h2><button type="button" aria-label="Close settings" autofocus><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6"/></svg></button></header>
        <fieldset><legend>Theme</legend>
          <label><i aria-hidden="true"></i>Milk<input type="radio" name="theme" value="milk"></label>
          <label><i class="night" aria-hidden="true"></i>Midnight<input type="radio" name="theme" value="midnight"></label>
        </fieldset>
        <p aria-live="polite">Applies across esmp.app in this browser.</p>
      </dialog>`;
    const dialog = ui.querySelector('dialog');
    const controls = Array.from(ui.querySelectorAll('input'));
    const message = ui.querySelector('p');
    function sync(theme = read()) {
      root.dataset.esmpTheme = host.dataset.theme = theme;
      for (const control of controls) control.checked = control.value === theme;
    }
    ui.querySelector('button').onclick = () => dialog.showModal();
    dialog.querySelector('button').onclick = () => dialog.close();
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
    for (const input of controls) input.onchange = () => {
      if (!input.checked) return;
      const theme = input.value;
      try {
        if (shared) document.cookie = key + '=' + theme + '; Domain=esmp.app; Path=/; Max-Age=31536000; SameSite=Lax; Secure';
        else localStorage.setItem(key,theme);
      } catch { /* Still allow changes in the current document. */ }
      message.textContent = read() === theme ? 'Applies across esmp.app in this browser.' : 'Your browser blocked saving this theme. It applies to this page only.';
      sync(theme);
    };
    const refresh = () => sync();
    window.addEventListener('focus',refresh);
    window.addEventListener('pageshow',refresh);
    document.addEventListener('visibilitychange',() => { if (!document.hidden) refresh(); });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',mount,{once:true});
  else mount();
})();
