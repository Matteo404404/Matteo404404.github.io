#!/usr/bin/env python3
"""Keep GitHub and LinkedIn in step with projects.json, the one source of facts.

    python3 tools/sync.py check      # validate projects.json, figures and the public repositories
    python3 tools/sync.py readme     # print the GitHub profile README built from projects.json
    python3 tools/sync.py readme --push   # write it to Matteo404404/Matteo404404 if it changed
    python3 tools/sync.py linkedin   # print title and description for each LinkedIn project entry

Needs the gh CLI, logged in, for check and --push.
"""
import base64
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = json.loads((ROOT / "projects.json").read_text())
OWNER = "Matteo404404"
SITE = "https://matteo404404.github.io"


def gh(*args, stdin=None):
    out = subprocess.run(["gh", *args], input=stdin, capture_output=True, text=True)
    if out.returncode:
        sys.exit(f"gh {' '.join(args[:3])}: {out.stderr.strip()}")
    return out.stdout


def slug(repo_url):
    return repo_url.rstrip("/").split("github.com/")[1]


def readme():
    person, projects = DATA["person"], DATA["projects"]
    role = person["role"].replace("TS Housing", "[TS Housing](https://github.com/TSHousing)")
    intro = person["intro"][0].lower() + person["intro"][1:]
    tools = []
    for p in (p for p in projects if p["kind"] == "tool"):
        line = f"- [{p['id']}]({p['repo']}). {p['summary']}"
        if p.get("live"):
            line += f" [Live site]({p['live']})."
        tools.append(line)
    rows = [f"| [{p['id'].replace('-', chr(0x2011))}]({p['repo']}) | {p['question']} | {p['result']} |"
            for p in projects if p["kind"] == "research"]  # non-breaking hyphens keep names on one line
    courses = [f"- **[{c['title']}]({c['repo']})** ({c['context']}, {c['period']}). {c['summary']}" for c in DATA["coursework"]]
    return f"""<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/network-dark.png">
  <img align="right" width="360" src="assets/network-light.png" alt="Network of political Reddit users: the 800 best-connected accounts, coloured by detected community">
</picture>

# {person['name']}

{role}

Below are {intro} The same projects, with a figure drawn from each one's data, are on [my portfolio]({SITE}).

<sub>Pictured: political users on Reddit, coloured by community, from <a href="https://github.com/{OWNER}/reddit-polarization-lab">reddit-polarization-lab</a>.</sub>

<br clear="right">

## Tools

{chr(10).join(tools)}

## Research projects

| Project | Question | What came out |
|---|---|---|
{chr(10).join(rows)}

## At TU/e

Group projects from my degree.

{chr(10).join(courses)}
"""


def push_readme():
    new = readme()
    api = f"repos/{OWNER}/{OWNER}/contents/README.md"
    cur = json.loads(gh("api", api))
    if base64.b64decode(cur["content"]).decode() == new:
        print("profile README already up to date")
        return
    body = {"message": "Update profile from projects.json", "sha": cur["sha"],
            "content": base64.b64encode(new.encode()).decode()}
    gh("api", "-X", "PUT", api, "--input", "-", stdin=json.dumps(body))
    print("profile README updated")


def linkedin():
    for p in (p for p in DATA["projects"] if p.get("linkedin")):
        text = p.get("summary") or f"{p['question']} {p['result']}"
        print(f"TITLE: {p.get('title') or p['id']}\nDESCRIPTION: {text} {p.get('live') or p['repo']}\n")
    for c in DATA["coursework"]:
        print(f"TITLE: {c['title']} (TU/e {c['context']})\nDESCRIPTION: {c['summary']}\n")


def check():
    problems = []
    figures = json.loads((ROOT / "figures/index.json").read_text())["figures"]
    seen = set()
    for p in DATA["projects"]:
        pid = p.get("id", "?")
        if pid in seen:
            problems.append(f"{pid}: listed twice")
        seen.add(pid)
        need = ["id", "kind", "repo", "figure"] + (["title", "summary"] if p.get("kind") == "tool" else ["question", "result"])
        problems += [f"{pid}: missing {k}" for k in need if not p.get(k)]
        fig = (p.get("figure") or {}).get("id")
        if fig and (fig not in figures or not (ROOT / f"figures/{fig}.bin").exists()):
            problems.append(f"{pid}: figure '{fig}' is not built (tools/build_figures.py {fig})")
        if p.get("figure") and not p["figure"].get("caption"):
            problems.append(f"{pid}: figure has no caption")
        if p.get("repo"):
            info = json.loads(gh("repo", "view", slug(p["repo"]), "--json", "visibility,isArchived,description"))
            if info["visibility"] != "PUBLIC":
                problems.append(f"{pid}: repository is not public")
            if info["isArchived"]:
                problems.append(f"{pid}: repository is archived")
            if not info["description"]:
                problems.append(f"{pid}: repository has no description on GitHub")
    for c in DATA["coursework"]:
        cid = c.get("id", "?")
        problems += [f"{cid}: missing {k}" for k in ("id", "title", "repo", "context", "period", "summary", "figure") if not c.get(k)]
        fig = (c.get("figure") or {}).get("id")
        if fig and (fig not in figures or not (ROOT / f"figures/{fig}.bin").exists()):
            problems.append(f"{cid}: figure '{fig}' is not built (tools/build_figures.py {fig})")
        if c.get("repo"):  # shared group repositories: only visibility is ours to check
            info = json.loads(gh("repo", "view", slug(c["repo"]), "--json", "visibility,isArchived"))
            if info["visibility"] != "PUBLIC":
                problems.append(f"{cid}: repository is not public")
            if info["isArchived"]:
                problems.append(f"{cid}: repository is archived")
        if cid in seen:
            problems.append(f"{cid}: listed twice")
        seen.add(cid)
    pins = json.loads(gh("api", "graphql", "-f",
                         "query={user(login:\"%s\"){pinnedItems(first:6){nodes{... on Repository{name}}}}}" % OWNER))
    pinned = {n["name"] for n in pins["data"]["user"]["pinnedItems"]["nodes"]}
    wanted = {p["id"] for p in DATA["projects"] if p.get("pinned")}
    if pinned != wanted:
        problems.append(f"pins differ: on GitHub {sorted(pinned)}, in projects.json {sorted(wanted)} (pins are changed in the browser)")
    cur = base64.b64decode(json.loads(gh("api", f"repos/{OWNER}/{OWNER}/contents/README.md"))["content"]).decode()
    if cur != readme():
        problems.append("profile README differs from projects.json (tools/sync.py readme --push)")
    print("\n".join(problems) if problems else f"ok: {len(DATA['projects'])} projects, figures built, repositories public, pins and profile README match")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "readme":
        push_readme() if "--push" in sys.argv else print(readme(), end="")
    elif cmd == "linkedin":
        linkedin()
    elif cmd == "check":
        check()
    else:
        sys.exit(__doc__)
