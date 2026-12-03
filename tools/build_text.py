#!/usr/bin/env python3
"""
Turns the plain-text writing files into the data the app reads.

    python3 tools/build_text.py

  data/forum.txt   ->  data/forum.json    (Crosstalk: communities, threads, nested comments)
  data/market.txt  ->  data/market.json   (Swap Orbit: listings and their message threads)
  data/ads.txt     ->  data/ads.json      (ads in the Signal feed)

The text files are meant to be edited by hand. The format is explained at the top of each one.
Lines starting with "#" are notes and are ignored.
"""
import json
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
DATA = APP / "data"
problems = []


def lines_of(name):
    p = DATA / name
    if not p.exists():
        return []
    return [l.rstrip("\n") for l in p.read_text(encoding="utf-8").splitlines() if not l.lstrip().startswith("#")]


def blocks(lines, marker="==="):
    """Split into blocks that start with a marker line. Returns (header, body lines)."""
    out, cur = [], None
    for l in lines:
        if l.startswith(marker + " ") or l == marker:
            cur = (l[len(marker):].strip(), [])
            out.append(cur)
        elif cur is not None:
            cur[1].append(l)
    return out


def paragraphs(body):
    text = "\n".join(body).strip()
    return re.sub(r"\n{3,}", "\n\n", text)


def to_int(s, where):
    s = s.strip().replace(",", "")
    try:
        return int(float(s))
    except ValueError:
        problems.append(f"{where}: '{s}' should be a number")
        return 0


# ---------- forum ----------
COMMENT = re.compile(r"^( *)- (@[\w.]+)(?: +(-?[\d,]+))? *\| *(.*)$")


def build_forum():
    lines = lines_of("forum.txt")
    communities = []
    for l in lines:
        if l.startswith("@community "):
            parts = [x.strip() for x in l[len("@community "):].split("|")]
            communities.append({"id": parts[0], "name": parts[1] if len(parts) > 1 else parts[0],
                                "blurb": parts[2] if len(parts) > 2 else ""})
    known = {c["id"] for c in communities}
    threads = []
    for n, (head, body) in enumerate(blocks(lines), 1):
        h = [x.strip() for x in head.split("|")]
        where = f"forum.txt thread {n} ({head[:40]})"
        if len(h) < 4:
            problems.append(f"{where}: header needs community | author | votes | age")
            continue
        comm, by, votes, age = h[:4]
        if comm not in known:
            problems.append(f"{where}: unknown community {comm}")
        body = [l for l in body]
        while body and not body[0].strip():
            body.pop(0)
        if not body:
            problems.append(f"{where}: missing title")
            continue
        title = body.pop(0).strip()
        text, rest = [], []
        for i, l in enumerate(body):
            if COMMENT.match(l):
                rest = body[i:]
                break
            text.append(l)
        roots, stack = [], []   # stack of (indent, comment)
        for l in rest:
            if not l.strip():
                continue
            m = COMMENT.match(l)
            if not m:
                # a continuation line belongs to the comment above
                if stack:
                    stack[-1][1]["text"] += "\n" + l.strip()
                else:
                    problems.append(f"{where}: can't read line '{l[:50]}'")
                continue
            ind = len(m.group(1)) // 2
            c = {"by": m.group(2), "votes": to_int(m.group(3) or "1", where), "text": m.group(4).strip(), "replies": []}
            while stack and stack[-1][0] >= ind:
                stack.pop()
            (stack[-1][1]["replies"] if stack else roots).append(c)
            stack.append((ind, c))
        threads.append({"id": f"t{n:03}", "c": comm, "by": by, "votes": to_int(votes, where), "age": age,
                        "title": title, "body": paragraphs(text), "comments": roots})
    return {"_note": "Made by tools/build_text.py from data/forum.txt. Edit the .txt file, then re-run the script.",
            "communities": communities, "threads": threads}


# ---------- marketplace ----------
def build_market():
    lines = lines_of("market.txt")
    listings = []
    for n, (title, body) in enumerate(blocks(lines), 1):
        where = f"market.txt listing {n} ({title[:40]})"
        item = {"id": f"m{n:03}", "title": title, "price": 0, "condition": "", "seller": "", "where": "",
                "posted": "", "pic": None, "body": "", "chats": []}
        desc, chat = [], None
        for l in body:
            if l.startswith("--- chat"):
                chat = {"with": l[len("--- chat"):].strip(), "messages": []}
                item["chats"].append(chat)
                continue
            if chat is not None:
                if not l.strip():
                    continue
                m = re.match(r"^(@[\w.]+): ?(.*)$", l)
                if m:
                    chat["messages"].append({"by": m.group(1), "text": m.group(2)})
                elif chat["messages"]:
                    chat["messages"][-1]["text"] += "\n" + l.strip()
                continue
            m = re.match(r"^(price|condition|seller|where|posted|pic|was): *(.*)$", l)
            if m and not desc:
                k, v = m.groups()
                if k == "price" and not re.match(r"^[\d,.]+$", v.strip()):
                    item["price"], item["label"] = 0, v.strip().lower()   # free, swap, wanted, taken...
                else:
                    item[k] = to_int(v, where) if k in ("price", "was") else v.strip()
            else:
                desc.append(l)
        item["body"] = paragraphs(desc)
        if not item["seller"]:
            problems.append(f"{where}: missing seller")
        listings.append(item)
    return {"_note": "Made by tools/build_text.py from data/market.txt. Edit the .txt file, then re-run the script.",
            "listings": listings}


# ---------- ads ----------
def build_ads():
    lines = lines_of("ads.txt")
    ads = []
    for n, (head, body) in enumerate(blocks(lines), 1):
        h = [x.strip() for x in head.split("|")]
        ad = {"id": f"a{n:03}", "brand": h[0], "kind": (h[1] if len(h) > 1 else "banner").lower(),
              "tagline": "", "offer": "", "small": "", "style": n % 6, "pic": None}
        desc = []
        for l in body:
            m = re.match(r"^(tagline|offer|small|style|pic|by): *(.*)$", l)
            if m:
                k, v = m.groups()
                ad[k] = to_int(v, f"ads.txt ad {n}") if k == "style" else v.strip()
            else:
                desc.append(l)
        ad["body"] = paragraphs(desc)
        ads.append(ad)
    return {"_note": "Made by tools/build_text.py from data/ads.txt.", "ads": ads}


def main():
    accounts = set(json.loads((DATA / "accounts.json").read_text())["accounts"]) if (DATA / "accounts.json").exists() else set()
    forum, market, ads = build_forum(), build_market(), build_ads()

    def walk(cs):
        for c in cs:
            yield c["by"]
            yield from walk(c["replies"])
    used = {t["by"] for t in forum["threads"]} | {h for t in forum["threads"] for h in walk(t["comments"])}
    used |= {a["by"] for a in ads["ads"] if a.get("by")}
    used |= {l["seller"] for l in market["listings"]} | {m["by"] for l in market["listings"] for c in l["chats"] for m in c["messages"]}
    unknown = sorted(h for h in used - accounts if h)
    if unknown:
        problems.append("handles not in data/accounts.json: " + ", ".join(unknown))

    for name, d in (("forum.json", forum), ("market.json", market), ("ads.json", ads)):
        (DATA / name).write_text(json.dumps(d, indent=1, ensure_ascii=False), encoding="utf-8")
    depth = lambda cs: 1 + max((depth(c["replies"]) for c in cs), default=0) if cs else 0
    ncom = lambda cs: sum(1 + ncom(c["replies"]) for c in cs)
    print(f"Crosstalk: {len(forum['communities'])} communities, {len(forum['threads'])} threads, "
          f"{sum(ncom(t['comments']) for t in forum['threads'])} comments, deepest {max((depth(t['comments']) for t in forum['threads']), default=0)} levels")
    print(f"Swap Orbit: {len(market['listings'])} listings, {sum(len(l['chats']) for l in market['listings'])} chats, "
          f"{sum(len(c['messages']) for l in market['listings'] for c in l['chats'])} messages")
    print(f"Ads: {len(ads['ads'])}")
    for p in problems:
        print("warning:", p)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
