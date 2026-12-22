"""Direct links to the server picker for the exact JAR and platform it will select."""
from collections import defaultdict
from hashlib import sha256
from pathlib import Path
import runpy
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]


def paths(project, index, env):
    picker = runpy.run_path(str(ROOT / "tools/server_plan.py"))
    data = picker["selections"](project["files"], index, env)
    escape = env["h"]
    choices = defaultdict(list)
    for plan in data["plans"]:
        pick, = plan["picks"]
        jar = pick["jar"]
        if data["jars"][jar]["project"] != project["id"]:
            raise ValueError(f"Unexpected project in plugin selection {jar}")
        game, server = plan["game"], plan["server"]
        query = urlencode({"game": game, "loader": server, "plugins": project["slug"]})
        title = f"{server} {game}"
        label = f"{project['name']} checklist for {title}"
        choices[jar].append(
            f'<a data-plugin-choice="{escape(game)}~{escape(server)}" class="text-link" '
            f'href="/server-plugins/?{escape(query)}#setup" aria-label="{escape(label)}">{escape(title)}</a>')
    rows = {jar: '<p class="requirements action-set" data-plugin-options><strong>Server checklist</strong>'
            + "".join(links) + "</p>" for jar, links in choices.items()}
    head = '<a class="text-link" href="#files" data-plugin-planner>Choose a server checklist</a>'
    revision = sha256((ROOT / "assets/plugin-paths.js").read_text(encoding="utf-8").encode()).hexdigest()[:12]
    return head, f'<script defer src="/assets/plugin-paths.js?v={revision}"></script>', rows
