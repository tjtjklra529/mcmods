"""Separate, opt-in test kitchen. Never add this build to normal profile recommendations."""
from pathlib import Path
from hashlib import sha256
import json

SLUG = "make-n-partake"
NAME = "Make 'n Partake"
ROUTE = "/projects/" + SLUG + "/"
WIKI = "https://wiki.mcmods.esmp.app/mods/" + SLUG + "/"
PROJECT = "https://www.curseforge.com/minecraft/mc-mods/" + SLUG
FILE_ID = 10574673
FILENAME = "MakeNPartake-alpha000001-fabric-26.3.jar"
FILE_PAGE = PROJECT + "/files/" + str(FILE_ID)
# Approved CurseForge bytes. A development build has the same filename.
IDENTITY = dict(id=FILE_ID, slug=SLUG, name="Make ’n Partake · Alpha 000001",
                role="Primary", kind="Test-world Alpha", gameVersions=["26.3"], loaders=["Fabric"],
                filename=FILENAME, bytes=816058,
                sha256="51f3490f2837f4631c6fa8954ddf686f1b0c4b9c8b4b0ce8702ac3198067a927")
ISSUES = "https://legacy.curseforge.com/minecraft/mc-mods/" + SLUG + "/issues"
API = "https://www.curseforge.com/minecraft/mc-mods/fabric-api/files/all"
ICON = "/assets/covers/" + SLUG + ".png"
SUMMARY = "Try five dishes with a cookbook and hand grinder. This Fabric 26.3 Alpha replaces the vanilla bread recipe. Use a separate test world."


def assets(env):
    def asset(name):
        rev = sha256((env["ROOT"] / "assets" / name).read_bytes()).hexdigest()[:12]
        return "/assets/" + name + "?v=" + rev
    tags = '<link rel="stylesheet" href="' + asset("test-kitchen.css") + '">'
    tags += '<script defer src="' + asset("test-kitchen.js") + '"></script>'
    return tags


def home(env):
    # This fingerprint only identifies a file the player already has.
    return f'''<script id="preview-identity" type="application/json">{json.dumps(IDENTITY)}</script>
<aside id="make-n-partake" data-alpha-preview aria-labelledby="test-kitchen-name" class="test-preview">
<img src="{ICON}" alt="" width="96" height="96" loading="lazy">
<div><p class="kind">Test-world Alpha · Fabric 26.3</p>
<h3 id="test-kitchen-name"><a href="{ROUTE}">Make ’n Partake</a></h3>
<p>Try five dishes in a separate world. This untested build replaces the bread recipe. Play only with people you trust.</p></div>
<a class="text-link" href="{ROUTE}">See Alpha details <span aria-hidden="true">→</span></a></aside>'''


def build(env):
    project = dict(name=NAME, kind="Test-world Alpha", route=ROUTE, image=ICON,
                   choices=[["26.3", "Fabric", "", FILE_ID, None]],
                   files={FILE_ID: dict(url=FILE_PAGE, name=FILENAME, channel="Alpha", needs=True)})
    body = f'''<div class="test-kitchen">
<a href="/#projects" class="text-link">← All downloads</a>
<section class="project-head" aria-labelledby="test-kitchen-title">
<img src="{ICON}" alt="" width="144" height="144">
<div><p class="kind">Test-world Alpha 000001 · Fabric 26.3</p>
<h1 id="test-kitchen-title">Make ’n Partake</h1>
<p class="intro">Craft a hand grinder with six granite blocks and an iron ingot, then try five dishes from the cookbook.</p>
<p class="test-note"><strong>Start in a separate test world.</strong> This Alpha replaces the vanilla bread recipe. Nearby players can pick up your stations, so only invite people you trust. Loading and multiplayer are untested.</p>
<p class="test-note" role="status" id="test-conflict" hidden><strong>This link doesn’t match the Alpha.</strong> Only file #{FILE_ID} for Fabric 26.3 is available here. <a href="{ROUTE}">Review this Alpha without filters</a> or <a href="/#projects">find a different project</a>.</p>
<div class="action-set"><a class="button" data-card-download href="{FILE_PAGE}">View Alpha on CurseForge</a>
<a class="text-link" href="{WIKI}">Open the cooking guide</a></div></div></section>
<div class="test-columns" id="files">
<section aria-labelledby="test-needs" id="file-{FILE_ID}">
<h2 id="test-needs">Before you play</h2>
<dl>
<dt>Minecraft</dt><dd>Java Edition 26.3</dd>
<dt>Loader</dt><dd>Fabric Loader 0.19.5 or later</dd>
<dt>Runtime</dt><dd>Java 25 or later</dd>
<dt>Also needed</dt><dd><a href="{API}">Fabric API</a> for 26.3</dd>
</dl>
<p>These requirements come from the mod’s manifest. No particular Fabric API build has been tested.</p>
<p class="test-file"><a href="{FILE_PAGE}">CurseForge file #{FILE_ID}</a> · 24 December 2026<code>{FILENAME}</code></p>
<details><summary>Check your Alpha file</summary>
<p>Compare a saved JAR with the approved file, even if it was renamed. The check runs on this device.</p>
{env["release_check"](IDENTITY)}</details>
</section>
<section aria-labelledby="test-first">
<h2 id="test-first">Your first loaf</h2>
<p>Open the cookbook with <code>/trigger chef set 1</code>. For bread, set a Kiln above a lit campfire and bake proofed sourdough.</p>
<p>Trying the hot dog recipe? Seven loaves make eight buns. The test kit gives you six loaves, so bake one more.</p>
<p>Keep peels off paths. They can cause nausea or poison.</p>
<p><a href="{ISSUES}">Report a problem</a> with your game version, loader and steps to reproduce it.</p>
</section></div></div>'''
    slots = env["PICKER_PROJECTS"]
    if SLUG in slots:
        raise ValueError("This Alpha now conflicts with a regular project")
    slots[SLUG] = project
    try:
        page = env["page"](NAME + " · Test-world Alpha", SUMMARY, ROUTE, body,
                           preview=(ICON, "Make 'n Partake test kitchen artwork"), extra_head=assets(env))
    finally:
        del slots[SLUG]
    if page.count("Download on CurseForge</a>") != 1:
        raise ValueError("Review picker file destination")
    page = page.replace("Download on CurseForge</a>", "View Alpha on CurseForge</a>")
    out = env["ROOT"] / ROUTE.strip("/")
    out.mkdir(parents=True, exist_ok=True)
    (out / "index.html").write_bytes(page.encode())
