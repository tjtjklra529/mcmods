(() => {
  "use strict";
  const M = window.PixistonePair;
  const data = JSON.parse(document.getElementById("pair-data").textContent);
  const lookup = M.index(data);
  const el = key => document.getElementById("pair-" + key);
  const status = el("status"), demo = el("demo"), reset = el("reset");
  const selections = {}, controls = {}, active = {};
  function append(parent, type, text, cls) {
    const node = document.createElement(type);
    if (text) node.textContent = text;
    if (cls) node.className = cls;
    parent.append(node);
    return node;
  }
  function section(group, title, rows) {
    if (!rows.length) return;
    const block = append(el("rows"), "section", "", "pair-group " + group);
    append(block, "h3", title + " (" + rows.length + ")");
    for (const row of rows) {
      const item = append(block, "article");
      const summary = append(item, "div");
      append(summary, "h4", row.title);
      append(summary, "p", row.advice);
      for (const side of M.sides) {
        if (!row[side].length) continue;
        const column = append(item, "div", "", "column-" + side);
        append(column, "strong", side === "server" ? "Server" : "Player");
        for (const id of row[side]) {
          const f = data.files[id];
          const a = append(column, "a", f.file || f.name);
          a.href = f.url;
          a.target = "_blank";
          a.rel = "noopener noreferrer";
        }
      }
    }
  }
  function render() {
    el("results").hidden = true;
    el("rows").replaceChildren();
    const filled = M.sides.filter(s => selections[s]);
    const busy = M.sides.some(s => active[s]);
    demo.hidden = reset.hidden = true;
    if (busy || filled.length) reset.hidden = false;
    else demo.hidden = false;
    if (busy || !filled.length) { status.textContent = ""; return; }
    if (filled.length === 1) {
      status.textContent = "Add the " + (selections.player ? "server" : "player") + " files or paste a list to compare.";
      return;
    }
    const { rows, targets } = M.compare(data, selections);
    const example = selections.player.example || selections.server.example;
    const intro = example ? "Example · " : "";
    const count = rows.matched.length;
    status.textContent = intro + (count ? count + " matching mod" + (count === 1 ? "" : "s") : "No shared mod matches") +
      (rows.review.length ? " · " + rows.review.length + " to review" : "") + (rows.local.length ? " · " + rows.local.length + " player only" : "");
    el("platform").textContent = targets.map(x => x.split("|").join(" · ")).join(" / ");
    section("review", "Review first", rows.review);
    section("matched", "Matching mods", rows.matched);
    section("local", "Player only", rows.local);
    section("libraries", "Library versions", rows.libraries);
    el("results").hidden = false;
  }
  for (const side of M.sides) {
    const box = el(side), find = selector => box.querySelector(selector);
    const file = find("input"), list = find(".pair-paste"), input = list.querySelector("textarea");
    const paste = find(".paste"), clear = find(".clear"), copy = find(".copy");
    const fallback = find(".manual"), note = find(".notice"), progress = find(".progress");
    const unchecked = find(".unchecked"), names = unchecked.querySelector("ul");
    const empty = progress.textContent;
    let generation = 0;
    function open(value) {
      list.hidden = !value;
      paste.setAttribute("aria-expanded", String(value));
      paste.textContent = value ? "Cancel" : "Paste list";
      if (value) input.focus();
      else input.value = "";
    }
    function begin(busy = false) {
      ++generation;
      active[side] = busy;
      selections[side] = null;
      note.textContent = "";
      progress.textContent = empty;
      open(false);
      fallback.hidden = copy.hidden = unchecked.hidden = true;
      fallback.querySelector("textarea").value = "";
      names.replaceChildren();
      clear.hidden = !busy;
      file.value = "";
      render();
      return generation;
    }
    function finish(value, source, extras = []) {
      active[side] = false;
      selections[side] = value;
      clear.hidden = false;
      copy.hidden = !!value.example;
      progress.textContent = source + " · " + value.ids.length + " recognized" + (value.unknown ? " · " + value.unknown + " unchecked" : "");
      unchecked.hidden = !extras.length;
      for (const name of extras) append(names, "li", name);
      render();
    }
    function clearExample() {
      if (M.sides.some(s => selections[s]?.example)) {
        for (const s of M.sides) controls[s].begin();
      }
    }
    controls[side] = { begin, finish };
    const choose = find(".choose");
    choose.addEventListener("click", () => file.click());
    clear.addEventListener("click", () => { begin(); choose.focus(); });
    paste.addEventListener("click", () => { note.textContent = ""; open(list.hidden); });
    find(".apply").addEventListener("click", () => {
      let value;
      try { value = M.decode(data, side, input.value); }
      catch (error) { note.textContent = error.message + (selections[side] ? " Previous selection kept." : ""); return; }
      clearExample();
      begin();
      finish(value, "Shared list");
      copy.focus();
    });
    copy.addEventListener("click", async () => {
      const token = generation, value = selections[side];
      if (!value || value.example) return;
      const text = M.encode(side, value);
      try {
        await navigator.clipboard.writeText(text);
        if (token === generation) note.textContent = "Copied. Send the list to the other person.";
      } catch {
        if (token !== generation) return;
        fallback.hidden = false;
        const manual = fallback.querySelector("textarea");
        manual.value = text;
        manual.focus();
        manual.select();
      }
    });
    file.addEventListener("change", async () => {
      const files = Array.from(file.files);
      if (!files.length) return;
      clearExample();
      const token = begin(true);
      const current = () => token === generation;
      if (files.length > M.limit || !globalThis.crypto?.subtle) {
        begin();
        note.textContent = files.length > M.limit ? "Choose 512 files or fewer." : "Use a secure browser connection to read files.";
        return;
      }
      const ids = [], extras = [];
      let errors = 0;
      for (const [i, f] of files.entries()) {
        progress.textContent = "Checking " + (i + 1) + " of " + files.length;
        let id = null;
        try { id = await M.identify(lookup, f, current); }
        catch { errors++; }
        if (!current()) return;
        if (id) ids.push(id);
        else extras.push(f.name);
      }
      if (errors) note.textContent = "Couldn’t read " + errors + " of these files. They count as unchecked.";
      finish({ ids, unknown: extras.length }, "Local files", extras);
    });
    begin();
  }
  demo.addEventListener("click", () => {
    for (const side of M.sides) {
      controls[side].begin();
      const ids = side === "player" ? [9854564, 9126878, 9130501, 9982079, 8786256] : [10268495, 9982079, 8786256];
      controls[side].finish({ ids, unknown: 0, example: true }, "Example");
    }
    reset.focus();
  });
  reset.addEventListener("click", () => {
    for (const side of M.sides) controls[side].begin();
    demo.focus();
  });
})();
