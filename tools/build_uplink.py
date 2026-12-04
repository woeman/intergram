#!/usr/bin/env python3
"""
Turns data/uplink.txt (Uplink, the business network) into data/uplink.json.

    python3 tools/build_uplink.py

The format is explained at the top of data/uplink.txt. Lines starting with "#" are notes.
It warns about handles that have no profile and pictures that don't exist.
"""
import json
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
DATA = APP / "data"
problems = []

KINDS = {"text", "pic", "selfie", "video", "chart", "quote", "milestone", "cert", "poll", "doc", "meme", "job", "promo"}
REACTS = {"endorse", "applaud", "insight", "synergy", "ascend", "love", "celebrate"}
LIST_KEYS = {"say", "option", "slide", "panel"}


def split_bar(s):
    return [p.strip() for p in s.split("|")]


def parse_look(s):
    out = {}
    for part in s.split():
        if "=" in part:
            k, v = part.split("=", 1)
            out[k] = v
    return out


def to_int(s, where):
    try:
        return int(s.replace(",", ""))
    except ValueError:
        problems.append(f"{where}: '{s}' is not a number")
        return 0


def main():
    raw = (DATA / "uplink.txt").read_text(encoding="utf-8").splitlines()
    lines = [l.rstrip() for l in raw if not l.lstrip().startswith("#")]

    blocks, cur = [], None
    for l in lines:
        if l.startswith("=== "):
            cur = (l[4:].strip(), [])
            blocks.append(cur)
        elif cur is not None:
            cur[1].append(l)

    profiles, posts, news = {}, [], []
    for head, body in blocks:
        if head.startswith("profile "):
            handle = head.split()[1]
            p = {}
            for l in body:
                m = re.match(r"^(\w+):\s*(.*)$", l)
                if not m:
                    continue
                k, v = m.groups()
                if k == "look":
                    p["look"] = parse_look(v)
                elif k == "services":
                    p["services"] = [dict(zip(("name", "price"), split_bar(s))) for s in v.split(";") if s.strip()]
                else:
                    p[k] = v
            profiles[handle] = p
        elif head.startswith("post "):
            handle = head.split()[1]
            n = len(posts) + 1
            post = {"id": f"u{n:03d}", "by": handle, "comments": []}
            text, in_comments = [], False
            for l in body:
                if l.strip() == "--- comments":
                    in_comments = True
                    continue
                if l.strip() == "--- locked":
                    post["locked"] = True
                    continue
                if in_comments:
                    m = re.match(r"^(\s*)(@[\w.]+)(?:\s+x([\d,]+))?:\s*(.*)$", l)
                    if m:
                        indent, who, times, said = m.groups()
                        c = {"by": who, "text": said}
                        if said.startswith("!"):
                            c["removed"] = True
                            c["text"] = said[1:].strip()
                        if times:
                            c["times"] = to_int(times, post["id"])
                        if indent and post["comments"]:
                            post["comments"][-1].setdefault("replies", []).append(c)
                        else:
                            post["comments"].append(c)
                    elif l.strip():
                        problems.append(f"{post['id']}: comment line without a handle: {l[:40]}")
                    continue
                m = re.match(r"^(age|kind|stats|reacts|tags|pic|img|alt|backdrop|say|chart|quote|title|at|option|slide|panel|job|cta):\s*(.*)$", l)
                if m and not text:
                    k, v = m.groups()
                    if k in LIST_KEYS:
                        post.setdefault(k + "s", []).append(split_bar(v))
                    elif k == "stats":
                        nums = [to_int(x, post["id"]) for x in v.split()]
                        post["stats"] = (nums + [0, 0, 0])[:3]
                    elif k in ("reacts", "tags"):
                        post[k] = v.split()
                    elif k in ("chart", "job", "cta"):
                        post[k] = split_bar(v)
                    else:
                        post[k] = v
                else:
                    text.append(l)
            post["text"] = re.sub(r"\n{3,}", "\n\n", "\n".join(text).strip())
            kind = post.get("kind", "text")
            if kind not in KINDS:
                problems.append(f"{post['id']}: unknown kind '{kind}'")
            for r in post.get("reacts", []):
                if r not in REACTS:
                    problems.append(f"{post['id']}: unknown reaction '{r}'")
            posts.append(post)
        elif head == "news":
            for l in body:
                if l.strip():
                    parts = split_bar(l)
                    news.append(dict(zip(("title", "age", "readers"), parts)))

    # checks
    accounts = set(json.loads((DATA / "accounts.json").read_text())["accounts"])
    signal = {p["id"]: p for p in json.loads((DATA / "posts.json").read_text())["posts"]}
    def all_comments(p):
        for c in p["comments"]:
            yield c
            yield from c.get("replies", [])
    used = {p["by"] for p in posts} | {c["by"] for p in posts for c in all_comments(p)}
    missing = sorted(h for h in used if h not in profiles)
    if missing:
        problems.append("handles with no profile block: " + ", ".join(missing))
    for h, p in profiles.items():
        if "name" not in p and h not in accounts:
            problems.append(f"{h}: no name, and not in data/accounts.json")
    media = APP / "media"
    for p in posts:
        if "img" in p:
            if not (media / p["img"]).exists():
                problems.append(f"{p['id']}: picture media/{p['img']} not found (fine if media lives elsewhere)")
            if "alt" not in p and p.get("kind") != "video":
                problems.append(f"{p['id']}: img has no alt: line (a short description for screen readers)")
        if "pic" in p:
            pid, _, i = p["pic"].partition(":")
            if pid not in signal or int(i or 0) >= len(signal[pid]["items"]):
                problems.append(f"{p['id']}: picture {p['pic']} doesn't exist")

    out = {"_note": "Built from data/uplink.txt by tools/build_uplink.py. Edit the .txt file, not this one.",
           "profiles": profiles, "posts": posts, "news": news}
    (DATA / "uplink.json").write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"uplink.json: {len(profiles)} profiles, {len(posts)} posts, {len(news)} headlines")
    for pr in problems:
        print("  ! " + pr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
