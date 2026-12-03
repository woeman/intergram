#!/usr/bin/env python3
"""
Intergram media preparation. Safe to re-run whenever you add files.

    python3 tools/prepare_media.py

What it does:
  * Finds artwork in source-art/: loose images, images inside PDFs, and zip batches
    (with their manifest.csv). Finds clips in source-video/ and panoramas in drift-art/.
  * Makes a small grid version (about 480 px wide) and a large version (up to 1,600 px on
    the long side) of every image, both WebP, and records each one's width and height.
  * Makes a web-friendly MP4 (H.264 + AAC, 720p, original shape, aiming for under 4 MB)
    and a poster image for every video.
  * Skips anything already done, flags likely duplicates instead of deleting them, and
    warns about very large files or too many files.
  * Writes data/media.json (what the app reads) and media-report.md (what you read).

It never changes anything inside source-art/, source-video/, design-refs/ or drift-art/.
Needs: Python 3.9+, Pillow (pip3 install pillow), and the ffmpeg and poppler tools
(brew install ffmpeg poppler on a Mac).
"""
import csv
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError:
    sys.exit("Pillow is missing. Install it with:  pip3 install pillow")

Image.MAX_IMAGE_PIXELS = 200_000_000

APP = Path(__file__).resolve().parent.parent
CONFIG = json.loads((APP / "tools" / "media.config.json").read_text())
ROOT = (APP / CONFIG["sourceRoot"]).resolve()
SOURCE_ART = ROOT / "source-art"
SOURCE_VIDEO = ROOT / "source-video"
DRIFT_ART = ROOT / "drift-art"
DESIGN_REFS = ROOT / "design-refs"
OUT = APP / CONFIG["outputDir"]          # processed media, never committed to Git
CACHE = Path(os.environ.get("INTERGRAM_CACHE", APP / ".media-cache"))   # images pulled out of PDFs and zips
DATA = APP / "data" / "media.json"
REPORT = APP / "media-report.md"

THUMB_W = 480
LARGE_MAX = 1600
WEBP_Q = 82
VIDEO_TARGET = 4 * 1024 * 1024
WARN_FILE = 20 * 1024 * 1024
WARN_COUNT = 15000
IMAGE_EXT = {".png", ".jpg", ".jpeg", ".webp"}
VIDEO_EXT = {".mp4", ".mov", ".m4v", ".webm", ".mkv"}
SKIP_DIRS = {"Production", "__MACOSX"}


def log(*a):
    print(*a, flush=True)


def need(tool, hint):
    if not shutil.which(tool):
        sys.exit(f"'{tool}' is missing. {hint}")


def sha256_file(p):
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def dhash(im, size=8):
    """A fingerprint of what the picture looks like, so re-saved copies still match."""
    g = im.convert("L").resize((size + 1, size), Image.LANCZOS)
    px = list(g.getdata())
    bits = 0
    for y in range(size):
        for x in range(size):
            bits = (bits << 1) | (px[y * (size + 1) + x] > px[y * (size + 1) + x + 1])
    return bits


def hamming(a, b):
    return bin(a ^ b).count("1")


def rel(p):
    try:
        return str(Path(p).resolve().relative_to(ROOT))
    except ValueError:
        return str(p)


# ---------------------------------------------------------------- sources

def walk(folder, exts):
    if not folder.exists():
        return []
    found = []
    for dirpath, dirnames, filenames in os.walk(folder):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS and not d.startswith("."))
        for f in sorted(filenames):
            if Path(f).suffix.lower() in exts and not f.startswith("."):
                found.append(Path(dirpath) / f)
    return found


def extract_pdfs():
    """Pull every embedded image out of each PDF at full quality, plus each page's text."""
    pdfs = walk(SOURCE_ART, {".pdf"})
    results = []
    for pdf in pdfs:
        key = hashlib.sha1(f"{rel(pdf)}:{pdf.stat().st_size}:{int(pdf.stat().st_mtime)}".encode()).hexdigest()[:12]
        dest = CACHE / "pdf" / key
        done = dest / ".done"
        if not done.exists():
            log(f"  pulling images out of {rel(pdf)}")
            dest.mkdir(parents=True, exist_ok=True)
            subprocess.run(["pdfimages", "-png", "-p", str(pdf), str(dest / "img")], check=True)
            text = subprocess.run(["pdftotext", "-layout", str(pdf), "-"], capture_output=True, text=True).stdout
            (dest / "pages.json").write_text(json.dumps(text.split("\f")))
            (dest / "source.txt").write_text(rel(pdf))
            done.write_text("ok")
        pages = json.loads((dest / "pages.json").read_text())
        for img in sorted(dest.glob("img-*.png")):
            m = re.match(r"img-(\d+)-(\d+)", img.stem)
            page = int(m.group(1)) if m else 0
            results.append({"path": img, "from": f"{rel(pdf)} page {page}", "pdf": rel(pdf),
                            "pageText": pages[page - 1].strip() if 0 < page <= len(pages) else ""})
    return results


def extract_zips():
    """Unpack each zip batch once and read its manifest.csv."""
    results = []
    for z in walk(SOURCE_ART, {".zip"}):
        key = hashlib.sha1(f"{rel(z)}:{z.stat().st_size}:{int(z.stat().st_mtime)}".encode()).hexdigest()[:12]
        dest = CACHE / "zip" / key
        if not (dest / ".done").exists():
            log(f"  unpacking {rel(z)}")
            dest.mkdir(parents=True, exist_ok=True)
            with zipfile.ZipFile(z) as zf:
                for info in zf.infolist():
                    name = Path(info.filename)
                    if info.is_dir() or name.name.startswith(".") or "__MACOSX" in name.parts:
                        continue
                    target = (dest / name).resolve()
                    if not str(target).startswith(str(dest.resolve())):
                        continue   # ignore paths that try to escape the folder
                    target.parent.mkdir(parents=True, exist_ok=True)
                    with zf.open(info) as src, open(target, "wb") as out:
                        shutil.copyfileobj(src, out)
            (dest / ".done").write_text("ok")
        manifest = {}
        for csv_path in dest.rglob("manifest.csv"):
            with open(csv_path, newline="", encoding="utf-8-sig") as f:
                for row in csv.DictReader(f):
                    row = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
                    fname = row.get("file") or row.get("filename") or row.get("image") or ""
                    if fname:
                        manifest[Path(fname).name] = row
        for img in walk(dest, IMAGE_EXT):
            results.append({"path": img, "from": f"{rel(z)} / {img.relative_to(dest)}", "zip": rel(z),
                            "manifest": manifest.get(img.name)})
    return results


def load_catalogues():
    """Old set notes (Posts.json and manifests): background only, keyed by file name and hash."""
    by_hash, by_name = {}, {}
    files = list(SOURCE_ART.rglob("Posts.json")) + list((SOURCE_ART / "Production" / "manifests").glob("*.json"))
    for f in files:
        try:
            rows = json.loads(f.read_text())
        except Exception:
            continue
        for r in rows if isinstance(rows, list) else []:
            if r.get("sha256"):
                by_hash[r["sha256"]] = r
            if r.get("image"):
                by_name.setdefault(Path(r["image"]).name, r)
    return by_hash, by_name


def album_notes(entries):
    """Album PDFs print the handle, caption and an id like 01-01 on each page."""
    notes = {}
    for e in entries:
        t = e.get("pageText", "")
        m = re.search(r"\b(\d{2}-\d{2})\b", t)
        if not m or "INTERGRAM" not in t:
            continue
        lines = [re.sub(r"\s{2,}.*$", "", l.strip()) if l.strip().startswith("INTERGRAM") else l.strip()
                 for l in t.splitlines() if l.strip()]
        handle = next((l for l in lines if l.startswith("@") and ":" not in l), "")
        reply = next((l for l in lines if l.startswith("@") and ":" in l), "")
        body = [l for l in lines if not l.startswith("@") and not l.startswith("INTERGRAM") and l != m.group(1)]
        body = [re.sub(r"\s{3,}", " ", l) for l in body]
        notes[m.group(1)] = {"handle": handle, "caption": " ".join(body), "reply": reply,
                             "series_title": lines[0].split("/", 1)[-1].strip().title() if lines else ""}
    return notes


# ---------------------------------------------------------------- processing

def process_image(src, item_id, force=False):
    thumb = OUT / "img" / f"{item_id}-480.webp"
    large = OUT / "img" / f"{item_id}-1600.webp"
    with Image.open(src) as im:
        im = ImageOps.exif_transpose(im)
        if im.mode not in ("RGB", "RGBA"):
            im = im.convert("RGBA" if "A" in im.getbands() else "RGB")
        w, h = im.size
        if force or not large.exists():
            big = im.copy()
            big.thumbnail((LARGE_MAX, LARGE_MAX), Image.LANCZOS)
            big.save(large, "WEBP", quality=WEBP_Q, method=5)
        if force or not thumb.exists():
            tw = min(THUMB_W, w)
            small = im.resize((tw, max(1, round(h * tw / w))), Image.LANCZOS)
            small.save(thumb, "WEBP", quality=WEBP_Q - 4, method=5)
    with Image.open(large) as lg:
        lw, lh = lg.size
    with Image.open(thumb) as th:
        tw, thh = th.size
    return {"w": lw, "h": lh, "thumb": f"img/{thumb.name}", "src": f"img/{large.name}", "thumbW": tw, "thumbH": thh,
            "originalW": w, "originalH": h}


def probe(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height",
                          "-of", "json", str(path)], capture_output=True, text=True)
    info = json.loads(out.stdout or "{}")
    v = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), {})
    a = any(s.get("codec_type") == "audio" for s in info.get("streams", []))
    return float(info.get("format", {}).get("duration", 0) or 0), v.get("width", 0), v.get("height", 0), a


def process_video(src, item_id):
    mp4 = OUT / "video" / f"{item_id}.mp4"
    poster = OUT / "video" / f"{item_id}-poster.webp"
    dur, w, h, has_audio = probe(src)
    if not mp4.exists():
        # 720p on the short side, never upscaled, original shape kept
        short = min(w, h) or 720
        scale = "scale=-2:720" if h <= w else "scale=720:-2"
        vf = (scale if short > 720 else "scale=trunc(iw/2)*2:trunc(ih/2)*2") + ",format=yuv420p"
        base = ["ffmpeg", "-y", "-v", "error", "-i", str(src), "-vf", vf, "-c:v", "libx264", "-preset", "slow",
                "-profile:v", "high", "-movflags", "+faststart"]
        audio = ["-c:a", "aac", "-b:a", "96k", "-ac", "2"] if has_audio else ["-an"]
        tmp = mp4.with_suffix(".tmp.mp4")
        subprocess.run(base + ["-crf", "24"] + audio + [str(tmp)], check=True)
        if tmp.stat().st_size > VIDEO_TARGET and dur > 0:
            # too big: aim for the size limit with a fixed bitrate instead
            kbps = int((VIDEO_TARGET * 8 * 0.92) / dur / 1000) - (96 if has_audio else 0)
            subprocess.run(base + ["-b:v", f"{max(kbps, 300)}k", "-maxrate", f"{int(kbps * 1.3)}k",
                                   "-bufsize", f"{kbps * 2}k"] + audio + [str(tmp)], check=True)
        tmp.replace(mp4)
    if not poster.exists():
        at = "0.5" if dur > 1 else "0"
        png = subprocess.run(["ffmpeg", "-v", "error", "-ss", at, "-i", str(mp4), "-frames:v", "1",
                              "-f", "image2pipe", "-vcodec", "png", "-"], capture_output=True, check=True).stdout
        with Image.open(io.BytesIO(png)) as im:
            im.thumbnail((LARGE_MAX, LARGE_MAX), Image.LANCZOS)
            im.save(poster, "WEBP", quality=WEBP_Q)
    _, ow, oh, _ = probe(mp4)
    return {"w": ow, "h": oh, "src": f"video/{mp4.name}", "poster": f"video/{poster.name}",
            "duration": round(dur, 2), "sound": has_audio, "bytes": mp4.stat().st_size}


# ---------------------------------------------------------------- main

def main():
    need("pdfimages", "Install poppler (on a Mac: brew install poppler).")
    need("pdftotext", "Install poppler (on a Mac: brew install poppler).")
    need("ffmpeg", "Install ffmpeg (on a Mac: brew install ffmpeg).")
    need("ffprobe", "Install ffmpeg (on a Mac: brew install ffmpeg).")
    for d in (OUT / "img", OUT / "video", CACHE):
        d.mkdir(parents=True, exist_ok=True)

    previous = {}
    if DATA.exists():
        try:
            previous = {i["id"]: i for i in json.loads(DATA.read_text()).get("items", [])}
        except Exception:
            previous = {}

    log("Looking for artwork...")
    loose = [{"path": p, "from": rel(p)} for p in walk(SOURCE_ART, IMAGE_EXT)]
    zipped = extract_zips()
    from_pdf = extract_pdfs()
    by_hash, by_name = load_catalogues()
    albums = album_notes(from_pdf)
    design_hashes = {sha256_file(p) for p in walk(DESIGN_REFS, IMAGE_EXT)}
    log(f"  {len(loose)} loose images, {len(zipped)} from zips, {len(from_pdf)} inside PDFs")

    # Loose and zipped files come first, so a PDF copy of the same picture is the one set aside.
    candidates = [dict(c, origin="loose") for c in loose] + [dict(c, origin="zip") for c in zipped] + \
                 [dict(c, origin="pdf") for c in from_pdf]

    def fingerprint(c):
        c["sha256"] = sha256_file(c["path"])
        with Image.open(c["path"]) as im:
            c["size"] = im.size
            c["dhash"] = dhash(im)
        return c

    log("Fingerprinting...")
    with ThreadPoolExecutor(max_workers=os.cpu_count() or 4) as pool:
        candidates = list(pool.map(fingerprint, candidates))

    kept, pdf_copies, flagged, pdf_thumbs = [], 0, [], 0
    for c in candidates:
        if c["size"][0] < 120 or c["size"][1] < 120:
            continue   # tiny PDF ornaments, not artwork
        if c["origin"] == "pdf" and max(c["size"]) < 600:
            pdf_thumbs += 1
            continue   # contact-sheet thumbnails inside a PDF: too small to use
        match = None
        for k in kept:
            if k["sha256"] == c["sha256"] or (hamming(k["dhash"], c["dhash"]) <= 3 and
                                              abs(k["size"][0] / k["size"][1] - c["size"][0] / c["size"][1]) < 0.03):
                match = k
                break
        if match is None:
            kept.append(c)
            continue
        if c["origin"] == "pdf" or match["sha256"] == c["sha256"]:
            if c["origin"] == "pdf":
                pdf_copies += 1
                # a PDF copy can still carry the caption page text for an album image
                match.setdefault("pageText", c.get("pageText", ""))
            else:
                flagged.append((match["from"], c["from"], "identical files"))
            continue
        flagged.append((match["from"], c["from"], "look the same"))
        kept.append(c)   # different files that look alike: keep both, but tell Will

    log(f"  {len(kept)} unique pictures ({pdf_copies} PDF copies of loose files set aside, {len(flagged)} flagged)")

    items = []

    def make(c):
        item_id = c["sha256"][:12]
        meta = by_hash.get(c["sha256"]) or by_name.get(Path(c["path"]).name) or {}
        notes = {}
        for k in ("id", "title", "handle", "caption", "reply", "replies", "feed", "series", "series_title",
                  "studio_reference", "visual_brief", "alt", "medium"):
            if meta.get(k):
                notes[k] = meta[k]
        album_key = Path(c["path"]).stem
        if not notes and album_key in albums:
            notes = dict(albums[album_key])
        if c.get("manifest"):
            notes.update({k: v for k, v in c["manifest"].items() if v})
        group = Path(c["from"]).parent.name if c["origin"] == "loose" else (c.get("zip") or c.get("pdf") or "")
        old = previous.get(item_id)
        if old and (OUT / old["src"]).exists() and (OUT / old["thumb"]).exists():
            dims = {k: old[k] for k in ("w", "h", "thumb", "src", "thumbW", "thumbH", "originalW", "originalH") if k in old}
        else:
            dims = process_image(c["path"], item_id)
        return {"id": item_id, "type": "image", "kind": "art", "source": c["from"], "group": group, **dims,
                "notes": notes}

    log("Making grid and large versions (already-done pictures are skipped)...")
    with ThreadPoolExecutor(max_workers=os.cpu_count() or 4) as pool:
        items = list(pool.map(make, kept))

    # Drift panoramas: same treatment, kept separate. Copies of the mock-ups are skipped.
    drift_skipped = []
    for p in walk(DRIFT_ART, IMAGE_EXT):
        h = sha256_file(p)
        if h in design_hashes:
            drift_skipped.append(rel(p))
            continue
        item_id = h[:12]
        items.append({"id": item_id, "type": "image", "kind": "drift", "source": rel(p), "group": "drift-art",
                      **process_image(p, item_id), "notes": {}})

    log("Preparing videos...")
    for p in walk(SOURCE_VIDEO, VIDEO_EXT):
        item_id = sha256_file(p)[:12]
        log(f"  {rel(p)}")
        items.append({"id": item_id, "type": "video", "kind": "clip", "source": rel(p), "group": "source-video",
                      **process_video(p, item_id), "notes": {}})

    items.sort(key=lambda i: (i["kind"], i["group"], i["source"]))
    DATA.write_text(json.dumps({
        "_note": "Made by tools/prepare_media.py. Don't edit by hand: re-run the script instead. "
                 "'notes' hold the old captions and set notes, as background only.",
        "items": items}, indent=1, ensure_ascii=False))

    # ---- warnings and report
    out_files = [p for p in OUT.rglob("*") if p.is_file()]
    big_out = [(p, p.stat().st_size) for p in out_files if p.stat().st_size > WARN_FILE]
    big_src = [(p, p.stat().st_size) for p in walk(ROOT, IMAGE_EXT | VIDEO_EXT | {".pdf", ".zip"})
               if p.stat().st_size > WARN_FILE]
    app_files = sum(1 for p in APP.rglob("*") if p.is_file() and ".git" not in p.parts and ".media-cache" not in p.parts)
    kinds = {}
    for i in items:
        kinds[i["kind"]] = kinds.get(i["kind"], 0) + 1
    total_mb = sum(p.stat().st_size for p in out_files) / 1e6

    lines = ["# Media report", "",
             f"- Pictures ready: {kinds.get('art', 0)} artworks, {kinds.get('drift', 0)} Drift panoramas, "
             f"{kinds.get('clip', 0)} videos",
             f"- Processed media: {len(out_files)} files, {total_mb:.0f} MB, in `{CONFIG['outputDir']}/`",
             f"- Files the site would deploy (app plus media): about {app_files}",
             f"- PDF copies of pictures that are already loose files, set aside: {pdf_copies}",
             f"- Small contact-sheet thumbnails inside PDFs, skipped: {pdf_thumbs}", ""]
    if app_files > WARN_COUNT:
        lines += [f"**Warning:** more than {WARN_COUNT:,} files. Time to think about moving media to R2.", ""]
    if big_out:
        lines += ["## Warning: processed files over 20 MB", ""] + [f"- {rel(p)} ({s / 1e6:.0f} MB)" for p, s in big_out] + [""]
    if flagged:
        lines += ["## Likely duplicates (nothing deleted)", "",
                  "Both are kept for now. Tell me which to drop.", ""]
        lines += [f"- {a}  and  {b}  ({why})" for a, b, why in flagged] + [""]
    if drift_skipped:
        lines += ["## Skipped in drift-art", "",
                  f"{len(drift_skipped)} files in drift-art are identical to mock-ups in design-refs, so they aren't "
                  "treated as Drift panoramas.", ""]
    if big_src:
        lines += ["## Source files over 20 MB (for information)", "",
                  "These stay on your computer and aren't uploaded, so they're fine.", ""]
        lines += [f"- {rel(p)} ({s / 1e6:.0f} MB)" for p, s in big_src] + [""]
    lines += ["Reminder: keep a backup of source-art, source-video, design-refs and drift-art. "
              "They aren't in GitHub.", ""]
    REPORT.write_text("\n".join(lines))
    log("")
    log("\n".join(lines[:7]))
    log(f"Full report: {REPORT.name}")


if __name__ == "__main__":
    main()
