"""Generate per-file Heart guidance only for the reviewed Server Edition releases."""
from pathlib import Path
import hashlib
import json

ROOT = Path(__file__).resolve().parents[1]
RULES = json.loads((ROOT / "tools/server-hearts.json").read_bytes())
FIRE = {
    "basic": "This build checks only those four sources.",
    "projectile": "It also checks direct hits from small and large fireball projectiles.",
    "fireball": "It also checks both fireball damage types, with or without a credited attacker.",
    "campfire-fireball": "It also checks campfires and both fireball damage types.",
    "campfire-tag": "It also checks campfires and the server’s fire damage tag.",
}
RECOVERY = "After dying, let your health bar settle before equipping another Heart. Using one too soon can spend it before the server restores your count."


def panel():
    def asset(suffix):
        key = "assets/server-hearts." + suffix
        text = (ROOT / key).read_text("utf-8")
        return "/" + key + "?v=" + hashlib.sha256(text.encode()).hexdigest()[:12]

    markup = (ROOT / "tools/server-hearts.html").read_text("utf-8")
    head = (f'<link rel="stylesheet" href="{asset("css")}">'
            f'<script defer src="{asset("js")}"></script>')
    return markup, head


def details(file, digest):
    rule = RULES[str(file["id"])]
    if not digest or digest != rule["sha256"]:
        raise ValueError(f'Recheck Cinder Heart behavior for file {file["id"]}')
    guards = rule["paper"]
    if guards:
        if file["loaders"] != ["Paper"] or set(guards) != set(file["gameVersions"]):
            raise ValueError("Check the Paper test versions for this plugin")
        versions = " and ".join(f'{v} (Paper #{int(n)})' for v, n in guards.items())
        revival = ("On " + versions + ", players kept all 64 equipped Hearts in tests where "
                   "a plugin cancelled death early or late in the event.")
    elif rule["cancelCheck"]:
        revival = "On Spigot and CraftBukkit 1.20.3, a Totem saved all 128 equipped Hearts in testing."
    else:
        revival = ("A plugin that cancels a death on Paper can leave your Heart count changed."
                   if "Paper" in file["loaders"] else "")
    fire = FIRE[rule["fire"]]
    message = ("<p><strong>Cinder Hearts.</strong> " + RECOVERY + "</p>"
               "<p>One equipped Heart halves damage from fire, burning, lava and hot floors. " + fire + "</p>")
    message += ('<p><strong>Kiln Shard.</strong> The group gets one per kill. Use it to put out the flames. '
                'If your Fire Resistance still has 20 seconds left, save it. '
                '<a href="https://wiki.mcmods.esmp.app/mods/cinder-tyrant-server-edition/#use-a-kiln-shard">Compare the timers</a></p>')
    if revival:
        message += "<p>" + revival + "</p>"
    return message, bool(guards)
