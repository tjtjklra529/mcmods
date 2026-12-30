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
  function section(group, title, rows, host = el("rows")) {
    if (!rows.length) return;
    const block = append(host, "section", "", "pair-group " + group);
    append(block, "h3", title + " (" + rows.length + ")");
    for (const row of rows) {
      const item = append(block, "article");
      const summary = append(item, "div");
      append(summary, "h4", row.title);
      append(summary, "p", row.advice);
      const fix = data.files[row.repair];
      if (fix?.role === "Library") {
        const a = append(summary, "a", "View " + fix.name + " on CurseForge", "pair-fix");
        a.href = fix.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
      }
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
  const packs = el("pack"), guide = "https://wiki.mcmods.esmp.app/mods/grand-workshop-atelier/";
  const initial = M.packFor(data, new URLSearchParams(location.search));
  const packLabel = p => p.game + " · " + p.loader + " · " + p.version + " · #" + p.client +
    (p.server ? "" : " · earlier client" + (p.channel === "Beta" ? " · Beta" : ""));
  for (const p of data.atelier) packs.add(new Option(packLabel(p), String(p.client)));
  packs.value = initial ? String(initial.client) : "";
  el("target").hidden = false;
  el("error").hidden = initial !== false;
  packs.addEventListener("change", () => {
    el("error").hidden = true;
    const url = new URL(location.href);
    if (packs.value) url.searchParams.set("atelier", packs.value);
    else url.searchParams.delete("atelier");
    history.replaceState(null, "", url);
    render();
  });
  function renderPack() {
    const p = data.atelier.find(r => String(r.client) === packs.value);
    const plan = el("plan"), cards = el("exact"), nav = el("guides");
    cards.replaceChildren(); nav.replaceChildren();
    cards.hidden = plan.hidden = !p;
    if (!p) return;
    el("build").textContent = "Minecraft " + p.game + " · " + p.loader + " " + p.loaderVersion +
      " · Java " + p.java + (p.server ? " · Server #" + p.server : " · No published server pack");
    el("required").textContent = "Look for Complete " + p.completeVersion + " (#" + p.complete + ")" +
      (p.api ? " and Fabric API " + p.apiVersion + " (#" + p.api + ")" : "") + " in mods.";
    append(nav, "a", "Install this client").href = guide + "?pack=" + p.client + "#atelier-profile-" + p.client;
    if (p.server) append(nav, "a", "Get the matching server").href = guide + "?pack=" + p.client + "#match-your-pack";
    append(nav, "a", "Worktable guide").href = guide + "?pack=" + p.client + "#pick-a-piece";
    append(nav, "a", "Link to this check").href = "?atelier=" + p.client;
    for (const side of M.sides) {
      const row = append(cards, "article"), name = side === "player" ? "Player" : "Server";
      const r = M.checkPack(data, p, side, selections[side]);
      const state = active[side] ? "busy" : r.state;
      row.dataset.state = state;
      const title = { exact: "Selected JARs match", review: "Review the extras", different: "Different from pack",
        example: "Sample only", busy: "Reading files…", waiting: "Waiting for files", unpublished: "No server pack" };
      append(row, "h3", name + " · " + title[state]);
      const explain = text => append(row, "p", text);
      if (state === "busy") continue;
      if (state === "example") { explain("Choose your own files for this check."); continue; }
      if (state === "unpublished") { explain("This earlier client has no server attachment. Choose a paired release before hosting."); continue; }
      if (state === "waiting") { explain("Choose installed JARs or paste the " + side + " list."); continue; }
      if (state === "exact") {
        explain("All expected files are present in this selection. Check the game, loader and Java separately.");
        continue;
      }
      const labels = ids => ids.map(id => (id === p.complete ? "Complete" : "Fabric API") + " #" + id).join(", ");
      if (r.missing.length) explain("Missing from selection · " + labels(r.missing));
      if (r.duplicates.length) explain("Repeated · " + labels(r.duplicates));
      if (r.other.length) explain("Additional files · " + r.other.slice(0, 5).map(id => data.files[id].name + " #" + id).join(", ") +
        (r.other.length > 5 ? " and " + (r.other.length - 5) + " more." : "."));
      if (r.unknown) explain("Unchecked files · " + r.unknown + ". Review these separately.");
      if (r.alternative) {
        const a = data.atelier.find(x => x.client === r.alternative);
        const b = append(row, "button", "Compare with " + packLabel(a), "under");
        b.type = "button";
        b.addEventListener("click", () => {
          packs.value = String(a.client); packs.dispatchEvent(new Event("change")); packs.focus();
        });
      }
      if (state === "different") {
        explain("Check the pack with the host. Back up your world before changing editions.");
        append(row, "a", "Find " + (side === "player" ? "client" : "server") + " #" + p[side === "player" ? "client" : "server"]).href =
          data.files[p[side === "player" ? "client" : "server"]].url;
      }
    }
  }
  function showRequirements({setup, startup, unconfirmed, targets}) {
    const host = el("requirements");
    const safety = data.inventory;
    if (safety) {
      const groups=M.sides.map(side=>new Set(selections[side]?.ids || []));
      const ids=new Set(groups.flatMap(group=>[...group]));
      const add=(text,label,href)=>{
        const row=append(host,'p',text+' ','pair-caution');
        row.dataset.inventoryNotice='';
        append(row,'a',label).href=href;
      };
      if ([...ids].some(n=>data.files[n]?.project===1720494 && data.files[n].targets))
        add(safety.upgrade,'Check a legacy backup','/cargo/');
      if (groups.some(group=>Object.values(safety.shulker.versions).some(pair=>pair.every(files=>files.some(n=>group.has(n))))))
        add(safety.shulker.pair,'Dye guide','https://wiki.mcmods.esmp.app/mods/carry-quarry/#shulker-boxes-and-dyes');
      else if (groups.some(group => Object.entries(safety.shulker.crossLoader).some(([game,carry]) =>
        carry.some(n => group.has(n)) && safety.shulker.versions[game][1].some(n => group.has(n)))))
        add(safety.shulker.unsupported,'Dye guide','https://wiki.mcmods.esmp.app/mods/carry-quarry/#shulker-boxes-and-dyes');
      if (ids.has(9030711))
        add(safety.shulker.snapshot,'Dye guide','https://wiki.mcmods.esmp.app/mods/ideas-workshop/#shulker-boxes-and-dyes');
      for(const rule of safety.items)
        if(rule.files.some(n=>ids.has(n))) add(rule.text,rule.label,rule.url);
    }
    if (startup.length) {
      const notice = append(host, "p", "", "pair-caution");
      append(notice, "strong", "Startup failure · ");
      notice.append("IDEAS Workshop " + startup.map(id => "#" + id).join(" and ") +
        " can’t start on the client or server. ");
      const fixed = data.files[startup[0]].startupFix;
      append(notice, "a", "Use Snapshot 6 Beta 4 (#" + fixed + ")").href = data.files[fixed].url;
    }
    if (unconfirmed.length) {
      const names = unconfirmed.map(t => t.split("|").reverse().join(" ")).join(" or ");
      append(host, "p", "These libraries haven’t been verified together for " + names + ".", "pair-caution");
    }
    if (!setup.length) return;
    const region = append(host, "section", "", "pair-runtime");
    append(region, "h2", "Java and loader versions");
    for (const target of targets) {
      const selected = setup.filter(r => r.target === target);
      if (!selected.length) continue;
      const same = selected.length === 2 && selected[0].java === selected[1].java &&
        selected[0].label === selected[1].label;
      for (const row of same ? selected.slice(0, 1) : selected) {
        const line = append(region, "div", "", "pair-rule");
        const side = same ? "Player and server" : row.side === "player" ? "Player" : "Server";
        const [game, loader] = target.split("|");
        append(line, "strong", side + (targets.length > 1 ? " · " + loader : ""));
        append(line, "span", "Java " + row.java);
        append(line, "span", row.label);
        append(line, "a", "Plan " + game + (targets.length > 1 ? " on " + loader : "")).href =
          "/install/?" + new URLSearchParams({game, loader}) + "#check";
      }
    }
    append(region, "p", "Based on the selected files. Check the actual versions in your launcher and server settings.");
  }
  function render() {
    renderPack();
    el("requirements").replaceChildren();
    el("results").hidden = true;
    el("rows").replaceChildren();
    const preview = el("preview");
    preview.hidden = true;
    preview.replaceChildren();
    const filled = M.sides.filter(s => selections[s]);
    const busy = M.sides.some(s => active[s]);
    demo.hidden = reset.hidden = true;
    if (busy || filled.length) reset.hidden = false;
    else demo.hidden = false;
    if (busy || !filled.length) { status.textContent = ""; return; }
    if (filled.length === 1) {
      // Check the available files right away. Missing peers are expected here.
      const empty = {ids: [], unknown: 0};
      const partial = M.compare(data, {player: selections.player || empty, server: selections.server || empty});
      showRequirements(partial);
      const issues = partial.rows.review.filter(row => row.reason || row.localIssue);
      const notice = issues.length ? issues.length + " to review · " : "";
      status.textContent = notice + "Add the " + (selections.player ? "server" : "player") + " files or paste a list to compare.";
      if (issues.length) {
        section("review", "Check this selection", issues, preview);
        preview.hidden = false;
      }
      return;
    }
    const result = M.compare(data, selections);
    showRequirements(result);
    const { rows, targets } = result;
    const example = selections.player.example || selections.server.example;
    const intro = example ? "Example · " : "";
    const count = rows.matched.length;
    const parts = [count ? count + " matching mod" + (count === 1 ? "" : "s") : "No shared mod matches"];
    if (rows.review.length) {
      const review = rows.review.length + " to review";
      if (rows.review.some(row => row.reason)) parts.unshift(review);
      else parts.push(review);
    }
    if (rows.local.length) parts.push(rows.local.length + " player only");
    status.textContent = intro + parts.join(" · ");
    if (result.startup.length) status.textContent = "Startup failure · " + status.textContent;
    if (packs.value && !example) {
      status.textContent += " between player and server";
      if (el("exact").querySelector('[data-state="different"]'))
        status.textContent += " · The selection differs from the Atelier pack.";
      else if (el("exact").querySelector('[data-state="review"]'))
        status.textContent += " · Review the extra files against the pack.";
    }
    el("platform").textContent = targets.map(x => x.split("|").join(" · ")).join(" / ");
    const planner = el("scope").querySelector("a");
    const [game, loader] = targets.length === 1 ? targets[0].split("|") : [];
    planner.href = game && loader ?
      "/install/?" + new URLSearchParams({game, loader}) + "#check" : "/install/#check";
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
