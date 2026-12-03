# Intergram

A parody social app from another dimension.

## Run it on your Mac

1. Open Terminal.
2. Type `cd ~/Documents/Intergram/intergram-app` and press Return.
3. Type `python3 -m http.server 8000` and press Return.
4. Open http://localhost:8000 in your browser.

Press Control-C in Terminal to stop it.

## Open it on your phone

Your phone must be on the same Wi-Fi as your Mac.

1. On your Mac, open System Settings, then Wi-Fi, then Details next to your network, and note the IP address (something like 192.168.1.23).
2. On your phone, open http://THAT-ADDRESS:8000 (for example http://192.168.1.23:8000).

If it doesn't load, your Mac may ask whether to allow incoming connections for Python. Choose Allow.

## Where things live

- `data/` holds all the content. Edit these to change words without touching code:
  - `captions.json`: each post's title, caption, picture descriptions and comments.
  - `accounts.json`: the cast (name, species, bio and avatar crop).
  - `sets.json`: which pictures make up each post.
  After editing, run `python3 tools/build_posts.py` to rebuild `posts.json`.
  - `forum.txt`: every Crosstalk community, thread and comment.
  - `market.txt`: every Swap Orbit listing and the haggling that goes with it.
  - `ads.txt`: the pretend ads that turn up in the Signal feed.
  These three are plain text, written to be easy to edit. The format is explained at the top of each file.
  After editing any of them, run `python3 tools/build_text.py`. It rebuilds `forum.json`, `market.json` and `ads.json`, and warns you about anything it can't read.
  - `drift.json`: optional painted layers for Drift (pictures on black). The note inside explains how.
- `assets/logos/` holds one logo per theme.
- `js/` and `css/` hold the code.

## Adding new artwork

1. Drop new files into `source-art/` (zips with a manifest.csv, PDFs or loose images), `source-video/` or `drift-art/`.
2. In Terminal, from this folder, run `python3 tools/prepare_media.py`. It only processes new files.
3. Then run `python3 tools/build_posts.py` to rebuild the feed.
4. Read `media-report.md` for duplicates and warnings.

One-time setup on a Mac: `pip3 install pillow`, and `brew install ffmpeg poppler` (needs Homebrew).
