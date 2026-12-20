"""The native download is intentionally separate from Java loaders, manifests and CurseForge counts."""
import hashlib

# Compare the two public 0.0.1 packages recorded by the publisher. Keep the preview for identification only.
CATALOG = "https://playhorizon.dev/mods/useful_stuff"
GUIDE = "https://wiki.mcmods.esmp.app/mods/useful-stuff-horizon/"
MIGRATION = GUIDE + "#identify-your-0-0-1-world-before-upgrading"
PACKAGES = (
    ("r2", "Revision 2", "useful_stuff:", "useful-stuff-horizon-0.0.1-r2.hmod", 89865,
     "69f9a2087f3cc9ac28d4bf038048f84d310fb2fb5eb0cc2cb8a147a5bba93981"),
    ("preview", "Original preview", "things:", "useful-stuff-horizon-0.0.1.hmod", 87918,
     "38d9aaf81466139493c73fa0f4efc939191415e0ba04d7a7881e35d1ee143449"),
)


def build(project, site):
    root = site["ROOT"]
    def asset(ext):
        name = "assets/horizon." + ext
        stamp = hashlib.sha256((root / name).read_text(encoding="utf-8").encode()).hexdigest()[:12]
        return "/" + name + "?v=" + stamp
    head = f'<link rel="stylesheet" href="{asset("css")}"><script defer src="{asset("js")}"></script>'
    listings = "".join(
        f'<li data-build="{key}" data-length="{length}"><h3>{label} · <code>{namespace}</code></h3>'
        f'<p><code>{filename}</code> · {length:,} bytes</p><code class="digest">{digest}</code></li>'
        for key, label, namespace, filename, length, digest in PACKAGES
    )
    body = f'''<p class="crumbs"><a href="/#projects">Downloads</a> / Horizon</p>
<header class="project-head">{site["cover"](project, True)}<div>
<p class="kind">Minecraft 26.3 · Client and server · Experimental</p>
<h1>Useful Stuff for Horizon</h1>
<p class="intro">Mine a 3 × 3 face with the obsidian hammer, choose flint from a nine-slot quiver and carry four stacks of torches in one pouch.</p>
<div class="action-set"><a class="button" href="{CATALOG}">Open Horizon catalog</a><a class="text-link" href="{GUIDE}">Recipes and controls</a><a class="text-link" href="{site["local_route"](project)}">Java downloads</a></div>
</div></header>
<div class="native-grid">
<section class="native-check" id="identify" aria-labelledby="check-title">
<p class="kind">Already have a file?</p><h2 id="check-title">Which 0.0.1 do I have?</h2>
<p>The preview and revision 2 use different names for saved items. Pick your original <code>.hmod</code> to identify it by its contents. Your file stays on this device.</p>
<input hidden type="file" id="native-file" accept=".hmod" aria-label="Useful Stuff package">
<button class="button" type="button" id="identify-package" hidden>Identify my file</button>
<p role="status" aria-atomic="true" id="package-result">You can also compare the SHA-256 values below.</p>
<a class="text-link" href="{MIGRATION}">Read the world upgrade guide</a>
<details><summary>Filenames and SHA-256 values</summary><ul class="native-files">{listings}</ul></details>
</section>
<section class="native-steps" aria-labelledby="start-title">
<p class="kind">First install</p><h2 id="start-title">Start a new world</h2>
<ol><li>Use a Horizon Nightly with native mod support for 26.3. In the launcher, open <strong>Mods → Horizon → Useful Stuff</strong>.</li>
<li>Choose <strong>0.0.1 revision 2</strong> on both sides. The catalog package ends in <code>-r2.hmod</code>. Native packages run with your permissions.</li>
<li>Start a separate Horizon world. Keep your Java worlds and mod folders separate. For an existing Horizon world, back it up and identify the original package first.</li></ol>
<p><strong>Using a bow?</strong> The quiver feeds the slingshot. Bow and crossbow feeding, brewing integration and the hammer’s extra block outlines are unavailable in this edition.</p>
</section></div>
<p class="native-foot">This experimental adaptation was developed with AI assistance. Protection support and in-game visuals still need testing.
<a href="https://github.com/tjtjklra529/Useful-Stuff-Horizon/releases/tag/0.0.1-horizon-r2">Revision notes</a> · <a href="https://github.com/tjtjklra529/Useful-Stuff-Horizon/tree/7195b669b2ba342e61f8d01ce80b94977959836b/horizon">Source</a></p>'''
    target = root / "horizon"
    target.mkdir(exist_ok=True)
    (target / "index.html").write_text(site["page"]("Useful Stuff for Horizon", "Find the native 26.3 release and identify your Useful Stuff package before opening a saved world.", "/horizon/", body, preview=site["cover_preview"](project), extra_head=head), encoding="utf-8")
