#!/usr/bin/env python3
"""
Builds data/posts.json for the Signal feed from the prepared media and the sets.

    python3 tools/build_posts.py

Reads:
  data/media.json          made by prepare_media.py
  data/sets.json           the approved grouping of pictures into posts (approved 4 December 2026)
  data/exclude.json        artwork left out on purpose
  data/captions.json       titles, captions, accounts and comments per set (stage 3; optional)

Until the real captions are written, each post shows a temporary title so you can
see the art in place. Nothing here touches the source folders.
"""
import json
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
DATA = APP / "data"


def load(name, default):
    p = DATA / name
    return json.loads(p.read_text()) if p.exists() else default


def main():
    media = {i["id"]: i for i in load("media.json", {"items": []})["items"]}
    sets_file = "sets.json" if (DATA / "sets.json").exists() else "sets.proposed.json"
    sets = load(sets_file, {"sets": []})["sets"]
    excluded_src = {e["id"] for e in load("exclude.json", {"exclude": []})["exclude"]}
    flagged = {f["id"] for f in load(sets_file, {}).get("flagged", [])}
    captions = load("captions.json", {}).get("posts", {})

    def item(m, alt=None):
        out = {"type": m["type"], "w": m["w"], "h": m["h"], "src": m["src"],
               "alt": alt or m.get("alt") or m["notes"].get("alt") or ""}
        if m.get("thumb"):
            out["thumb"] = m["thumb"]
            out["thumbW"] = m.get("thumbW")
        if m.get("poster"):
            out["poster"] = m["poster"]
        return out

    posts, used = [], set()
    for n, s in enumerate(sets):
        ms = [media[i] for i in s["items"] if i in media and i not in flagged
              and media[i]["notes"].get("id") not in excluded_src]
        if not ms:
            continue
        used.update(m["id"] for m in ms)
        key = f"s{n + 1:03}"
        c = captions.get(key, {})
        alts = c.get("alts") or []
        first = ms[0]["notes"]
        posts.append({
            "id": key,
            "set": s["label"],
            "account": c.get("account") or first.get("handle") or "@unassigned",
            "title": c.get("title", first.get("title") or s["label"].split(": ", 1)[-1]),
            "caption": c.get("caption", ""),
            "sponsored": c.get("sponsored", False),
            "comments": c.get("comments", []),
            "placeholder": "account" not in c,
            "items": [item(m, alts[i] if i < len(alts) else None) for i, m in enumerate(ms)],
        })

    for m in media.values():
        if m["kind"] == "clip" and m["id"] not in used:
            key = f"v-{m['id'][:6]}"
            c = captions.get(key, {})
            posts.append({"id": key, "set": "video", "account": c.get("account", "@channel.static"),
                          "title": c.get("title", "Signal test"), "caption": c.get("caption", ""),
                          "sponsored": False, "comments": c.get("comments", []), "placeholder": "account" not in c,
                          "items": [item(m, (c.get("alts") or [None])[0])]})

    # Posts with pictures made for them (Gemini, December 2026) aren't in the sets: their captions entry
    # lists its own items (files already in media/), keyed g-<name>.
    for key, c in captions.items():
        if c.get("items") and key not in {p["id"] for p in posts}:
            alts = c.get("alts") or []
            posts.append({"id": key, "set": "made for Intergram", "account": c["account"], "title": c.get("title", ""),
                          "caption": c.get("caption", ""), "sponsored": c.get("sponsored", False),
                          "comments": c.get("comments", []), "placeholder": False,
                          "items": [{**it, "alt": alts[i] if i < len(alts) else ""} for i, it in enumerate(c["items"])]})

    accounts = load("accounts.json", {"accounts": {}})["accounts"]
    # An avatar is a crop of one of the account's own pictures: turn post + item into that picture's file.
    by_id = {p["id"]: p for p in posts}
    for h, a in accounts.items():
        av = a.get("avatar")
        if not av or "post" not in av:
            continue
        it = by_id.get(av["post"], {}).get("items", [])
        if av.get("item", 0) < len(it):
            pic = it[av.get("item", 0)]
            a["avatar"] = {"src": pic.get("thumb") or pic.get("poster") or pic["src"],
                           "x": av.get("x", 50), "y": av.get("y", 50), "zoom": av.get("zoom", 2),
                           "ar": round(pic["w"] / pic["h"], 4)}
        else:
            print(f"warning: avatar for {h} points at a missing picture")
            del a["avatar"]
    def who(cs):
        for c in cs:
            yield c["account"]
            yield from who(c.get("replies", []))
    unknown = sorted({h for p in posts for h in [p["account"]] + list(who(p["comments"]))} - set(accounts))
    if unknown:
        print("warning: accounts not in accounts.json:", ", ".join(unknown))
    out = {"_note": "Made by tools/build_posts.py from the sets and captions. Edit captions in data/captions.json, "
                    "then re-run the script.", "accounts": accounts, "posts": posts}
    (DATA / "posts.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))
    print(f"{len(posts)} posts, {sum(len(p['items']) for p in posts)} pictures and clips (from {sets_file})")


if __name__ == "__main__":
    main()
