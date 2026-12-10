# Intergram: lasting decisions

Intergram is a parody photo-sharing app from another dimension: the visitor has tuned into the social feeds of a galaxy that isn't ours. It is a free comedy and art project. There are no logins, no accounts, no analytics and no tracking.

## Working with the project owner
- the owner is not a developer. Explain decisions in plain English. For anything he must do by hand, give exact steps one at a time.
- Ask before anything that costs money, publishes the site or deletes files.
- If part of the brief is a bad idea, say so before building it.
- Stop and show the owner after each build stage.
- Test what you build: run it, check phone and desktop widths, and say what you checked.

## Content rules
- Australian English in everything a visitor reads (colour, favourite, organise).
- Every character is an original alien or anthropomorphised animal parodying a type of account. No real people, brands, teams, company logos or trademarks.
- Nothing from Rick and Morty: no characters, names, jokes or art. Don't mention the show in anything visitors see.
- Don't copy a real app's look too closely. Intergram has its own logo, icons, colours and layout details.
- PG and tasteful. Glamour accounts are about vanity and style, never sexual.
- The About screen must say that Intergram is a parody, isn't affiliated with any real company or show, and that the artwork is AI-generated.
- Old captions in the PDFs and notes in manifests are background only. Write new ones in each account's voice.
- Every image needs a short plain description for screen readers.

## Tech
- Plain HTML, CSS and JavaScript (ES modules). No framework and no build step for the app.
- All content lives in plain data files in `data/`, separate from code.
- Themes are defined in `data/themes.json` as a few colours plus a logo in `assets/logos/`. Adding a theme means adding one block and one SVG.
- Settings and likes are saved on the device with localStorage, always wrapped in try/catch (see `js/store.js`).
- Phones get a bottom tab bar. Screens 900px and wider get a side rail.
- The Feed is a masonry grid. Phones use 1, 2 or 3 columns, chosen by the visitor (2 by default). Wider screens fit as many columns as are comfortable (about 260px each). Each item's shape is reserved with `aspect-ratio` before it loads.
- The Feed shuffles on every visit and reshuffles at the end instead of stopping.
- Respect `prefers-reduced-motion`.

## Media and hosting
- The source folders live on the owner's Mac at `~/Documents/Intergram/`: `source-art/`, `source-video/`, `design-refs/` and `drift-art/`. Never change anything inside them.
- Set metadata is JSON (`source-art/Production/manifests/*.json` and `Posts.json`), not `manifest.csv` as the brief says.
- Media and the source folders stay out of Git. Media is deployed to Cloudflare from the owner's computer. The media location is one setting, so it can move to Cloudflare R2 later.
- Hosting: Cloudflare Workers static assets. Check the current free-plan limits before relying on them.
- Remind the owner to keep a backup of the source folders.

## Themes chosen (3 December 2026)
- `tidal` (Tidal Compact): dark green-teal with the serpent-ring emblem. This is the default.
- `folded` (Folded Sun): dark blue with the folded-triangle emblem.
- The painted emblems in design-refs are for the splash and About screens. Header and icon logos are simplified flat SVGs.

## Look (the owner asked for "more dusty, retro", 3 December 2026)
- Sun-faded 1980s magazine: cream paper card stock with foxing and grain (`.paper`), fine dust and a soft vignette over the page, misregistered two-colour ink on headings.
- Tabs are cassette-deck keys; the active one is pressed in, with a small lamp.
- Feed posts are weathered 80s sci-fi console panels (cut corners, sun-bleached rainbow frame, scanlines, scratches, HUD corner marks, TX code), NOT paper polaroids. the owner disliked the polaroid look.
- A `.wash` layer (screen blend, warm grey) over the whole app lifts blacks for a faded-print look; the owner asked for "even more faded and dusty". It also fades the artwork: check with real art in stage 2.
- The marbled backdrop is sun-faded (low saturation, sepia, lifted blacks) with fold creases. the owner found the full-colour version too strong.
- Type: Fraunces (display, 700 and 900 italic) and Courier Prime (typewriter text), self-hosted in `assets/fonts/` under the SIL Open Font License. No font CDNs.
- Keep texture light on the artwork itself so the art still leads.
- the owner then asked for "even more retro and psychedelic": a marbled swirl backdrop drawn from the theme colours (js/theme.js), 80s sunset stripes (--stripes), stacked multi-colour drop shadows on headings.

## Artwork left out
The first edition (O1) has many caricatures of real celebrities and parodies of named franchises. The owner chose to leave all of those out (85 pictures, listed in `data/exclude.json`). Apply the same rule to new batches: flag any picture whose notes name a real person, show, channel, brand or team.

## Feed names (chosen 4 December 2026)
Signal (photo feed), Crosstalk (forum), Swap Orbit (marketplace), Drift (space scroll). Code and URLs keep the plain ids feed, forum, market and drift. Uplink (business network, added 3 December 2026) has the id work.

## Media pipeline
- `tools/prepare_media.py` makes WebP grid (480 px) and large (1,600 px) versions plus 720p MP4s into `media/` (gitignored) and writes `data/media.json` (gitignored; it holds old notes that name real people). Set `INTERGRAM_CACHE` to put the PDF/zip extraction cache elsewhere.
- `tools/build_posts.py` turns `data/sets.json` (the owner approved the grouping on 4 December 2026), `data/exclude.json`, `data/captions.json` and `data/accounts.json` into `data/posts.json`.
- `data/config.json` holds `mediaBase`, the one setting to change if media moves to R2.
- When writing files to the owner's Mac through the project files folder, wait about 15 seconds after copying before committing, or the old version gets copied.

## Cast and world (approved 4 December 2026)
- The cast lives in `data/accounts.json`: 43 recurring accounts plus a few neighbourhood extras, each with name, species and bio. An avatar is a crop of one of the account's own pictures (post id, item, centre x/y in percent, zoom); accounts without one get a painted initial badge.
- Captions, picture descriptions (`alts`, one per picture; null means use the art notes' description) and comments live in `data/captions.json`, keyed by post id (s001 to s084, plus v-xxxxxx for videos). A comment can have `replies` (same shape, any depth). Without `data/media.json` in the container, copy edited comments into `data/posts.json` directly instead of running `build_posts.py`.
- World: the city is Gorrowmere; the Sump is its punk district under the monorail. Football clubs: Gorrow Dynamo FC ("the Tide", sponsor Brine-O) and Crater Vale United ("the Dust"). Elders type in capitals and sign every message with their full name.
- Voices to keep distinct: finance gurus sound like confident slop; brain-rot accounts (@flonkworld, @gloop.gloop) barely use words; @vesper speaks in the third person; @kickflip.kreel asks "is this still available" on everything.
- The full cast list and voice notes are in the owner's Claude Doc "Intergram cast and sample captions".

## Crosstalk, Swap Orbit, ads and Drift (stages 4 and 5, built overnight 4 December 2026)
- Forum, market and ad writing lives in plain text: `data/forum.txt`, `data/market.txt`, `data/ads.txt`. `tools/build_text.py` turns them into JSON and warns about unknown handles. The owner may edit the .txt files by hand.
- A Crosstalk thread can end with a `--- locked` line after its comments; it shows a "Locked by the moderators" notice, but visitors can still comment (as on Uplink).
- Routes: `#/forum`, `#/forum/c/<name>`, `#/forum/t/<id>`, `#/market`, `#/market/m/<id>`. Votes, joined communities and saved listings are kept with localStorage.
- Market prices are galaxy credits ("cr"), or a word: free, swap, wanted, taken, not for sale. A listing's picture (`pic: s035:2`) must be one of the seller's own posted pictures.
- "Message the seller" never sends anything; it explains that messages can't cross dimensions.
- Ads are drawn in CSS (six styles) until ad art exists. They never link anywhere. Card ads sit in the grid; banner ads run between feed batches.
- The Signal feed is built in batches of 24 posts. Each batch is its own block of columns with `content-visibility: auto`, gets two forum teasers, two listings and one card ad woven in, and is levelled by measuring after it renders. Every second batch has a "Signal lost" card that turns into a post when tapped.
- Drift (`js/drift.js`) is a canvas: seeded cells, parallax layers, set pieces (fleet, asteroids that part around the centre, station, comet, whale, postcards that open their post, black hole, wormhole, twin koi, the sleeping giant, the caged sun, a cassette, a floating diner). The owner dropped the billboard (no ads in Drift) and the jellyfish ("lame", 4 December 2026): don't bring either back. It stops when the tab is hidden or another tab is open, caps pixel density, and turns off motion for reduced-motion visitors. The page-wide `.wash` is hidden on Drift and drawn into the canvas instead, because full-screen blend layers over a moving canvas were slow.
- Each Drift sight has several caption lines in `label()` in `js/drift.js`; a place always gets the same one.
- Drift look (December 2026, "extremely aesthetic" pass): a marbled noise-painted nebula sky (repainted a few rows per frame in the background), far galaxies, a striped 80s sunset sun behind home, planets painted pixel by pixel (one light from the upper left, warm dusk band, cool rim, halftone shadows), clouds at two depths, lens bokeh, star streaks at speed, a slight bank and pull-back when moving, a TV-style "tuning in" on open, and a caption card naming each set piece. The vignette, light leaks and scanlines are plain CSS on `.drift-view` (normal blending, never a blend mode). A quality governor drops the near clouds, bokeh and retina sharpness, then mid clouds and galaxies, if frames run slow. Optional generated soundtrack in `js/drift-sound.js`, off until the visitor presses Sound.
- Drift artwork (4 December 2026): the owner's painted pictures from `drift-art/` are turned into `media/drift/*.webp` by `python3 tools/prepare_drift_art.py ~/Documents/Intergram/drift-art` (green backgrounds cut out, black ones faded at the edges, the black hole film made silent and loop-friendly). Pictures on black are drawn with a screen blend over a soft dark patch; cut-outs are drawn normally. The drawn versions stay as a fallback until a picture loads. The black hole film plays only while on screen and never for reduced-motion visitors. The cells around home are laid out by hand (FIXED) to show off the best pieces first.

## Build stages
1. Skeleton (approved by the owner 3 December 2026)
2. Media: preparation script, run on the real artwork (done 4 December 2026)
3. Cast and captions: cast list and ten samples approved 4 December 2026; all 86 posts written
4. Forum, Marketplace and ads (built 4 December 2026, waiting for the owner's review)
5. Drift (built 4 December 2026, waiting for the owner's review)
6. Polish and publish

## Installing on phones (added 3 December 2026)
- Intergram is an installable web app: `manifest.webmanifest`, icons in `assets/icons/` (the owner's painted planet camera, `icon-source.jpg`, chosen 7 December 2026, shrunk by `python3 tools/make_icons.py`, which also makes the padded maskable version and the browser tab icons; the one-colour `icon-mono.svg`, used by phones that theme their icons, is drawn by `node tools/make_icons.js`; the tab icon no longer changes with the theme), and `sw.js`, registered from `js/app.js`. All paths are relative so it works under `/intergram/` on GitHub Pages and at the root on Cloudflare.
- `sw.js` fetches app files fresh when online and keeps a copy for offline; pictures and fonts are kept on the device (up to 300 pictures). Videos are left to the browser. Bump `VERSION` in `sw.js` when its file list or behaviour changes, and add new JS or data files to `SHELL_FILES`.
- iPhone and iPad have no install button: Safari's Share, then Add to Home Screen, is the install.

## Joining in on Crosstalk (added 3 December 2026)
- Visitors can comment, reply to any comment and start threads. Everything they write stays in localStorage (`intergram:crosstalk`); nothing is sent anywhere. The About screen says so.
- Replies are written ahead of time, not generated by an AI: `data/replies.txt` (built to `data/replies.json` by `tools/build_text.py`) holds each character's lines by mood (reply, back, argue, ask, bye, thread), `sign:` for elders, `call:` for what others call them, `rival:` for who they pick fights with, keyword topics that pull characters in, and awards. The owner can edit it by hand.
- `js/chatter.js` plans everything at the moment of posting (who answers, what they say, when it arrives, vote curves, likes, awards, arguments between rivals) and stores it with time stamps; the page shows only what's due, so replies trickle in over seconds, minutes and hours, and keep coming while the visitor is away. Replying to a character usually gets them back, less each round, until they say goodbye.
- `js/inbox.js` is the Transmissions bell (topbar on phones, Inbox on the rail): unread count, a list of replies, likes (grouped), points milestones, awards and arguments, a pop-up slip when something lands, and a "While you were away" summary.
- Routes: `#/forum/t/<thread>/<comment>` opens at a comment; `#/forum/me` is "Your posts" (name, stats, awards, threads, comments, forget everything).
- Visitor handles are random (`@quiet.tern`) until they pick one. A handle that matches a cast member gets a number added.
- An AI writer for replies was considered and not used: it would need a paid API key and a small server, and would send visitors' words off the device.
- Pile-ons (the owner asked for "slightly unhinged", 3 December 2026): on the visitor's first comment, and on about half after that, three or four haters arrive (@that.never.happened gaslights, @well.actually.vorn disagrees, @grudge.moss is hostile, @ratio.kreb mocks), a defender steps in because the visitor has a Human tag and humans are "less developed" (@prof.ostrander or @human.welfare), they argue for a while, then a moderator (@the.hive.mods or @orbitbot) posts a notice and every comment in the fight shows as removed. The visitor's own comments are never removed. These accounts never appear as ordinary replies. Lines live in `data/replies.txt` (role:, attack:, defend:, remove:). Keep the hostility PG and silly.

## Uplink, the business feed (added 3 December 2026)
- A fifth tab parodying a professional network: private-equity squid, bossgirl mantises, sycophants of Halcyon-Vex Multigalactic, and the five-billion-strong hivemind at the audit firm Countless & Co. Route `#/work`; code in `js/uplink.js`, styles in `css/uplink.css` (all classes start `up-`).
- Writing lives in `data/uplink.txt` (profiles, posts, comments, news headlines), built to `data/uplink.json` by `python3 tools/build_uplink.py`, which warns about missing profiles and pictures. The format is explained at the top of the .txt. Post ids (u001...) come from the order in the file, so add new posts at the end.
- No drawn characters on Uplink (the owner asked to remove "absolutely all" of them, 4 December 2026). Uplink-only characters need a real headshot picture (`photo:`); anyone without one is kept off Uplink, with their posts, comments and replies, until a photo is added. Signal cast members keep their Signal avatars (painted art) or initial badges, company accounts keep their letter badges (`logo=`), and the visitor gets a plain signal badge. Selfies without their own picture show the author's large headshot; meme posts with drawn panels are not shown. `js/headshot.js` is now only used for company badges. Posts can have their own picture (`img:` plus an `alt:` description) in `media/uplink/posts/`; on a selfie it replaces the drawn scene, on a video it is the still. Pictures with human figures in them are left out (the owner's rule: only aliens and animals). Videos are talking headshots with burnt-in subtitles (`say:` lines), not real video files. A `pic:` borrowed from someone else's Signal post shows "Borrowed from Signal".
- One column, shuffled and endless; never the same author twice in a row. A right-hand news column from 1120px, the visitor's guest card from 1400px; on narrower screens the news is woven into the feed.
- Endorse, repost, connect and poll votes are kept with localStorage (`upReacts`, `upReposts`, `upConnects`, `upVotes`). Send, Apply, Learn more and Request a proposal never go anywhere; they explain why in a toast.
- Comment fights (the owner asked for comments that "balloon into intergalactic arguments", with plans to meet up and fight, then moderator bots stepping in, 4 December 2026): scripted comments can have indented replies, `!` marks a comment removed by the moderators (visitors can tap "Read it anyway"), `x4999` adds "and 4,999 others said the same", and `--- locked` closes the post. Profiles with `mod: yes` (@conduct.unit, @synergy.bot, plus cameos from @orbitbot and @the.hive.mods) show as official notices. In the feed the first comment shows and the rest sit behind "Load more"; the Comment button opens the shared comment sheet (space `w:<postId>`), which gets the same comments, replies included.
- Uplink opens fresh on every visit: the posts a visitor has seen are remembered (`upSeen`, most recent first), and a new visit starts with posts not on that list. In the comment sheet, everyone who commented on a post (replies included) can answer, plus about a quarter of the Uplink regulars (`UPLINK_REGULARS` in `js/uplink.js`). Add new Uplink characters to that list and give them `role: uplink` lines in `data/replies.txt`.
## Comments everywhere (added 3 December 2026)
- The owner asked to "comment on anything in the app". `js/talk.js` draws a comment section for any "space": Crosstalk threads (`t001`, local `u...`), Signal posts (`p:<postId>`, in the post viewer) and Swap Orbit listings (`m:<listingId>`). Each module registers its space with `registerSpace(match, get)`; a new place to comment means one more registration. Links: `#/feed/p/<post>/<comment>`, `#/market/m/<id>/<comment>`.
- Haters are sarcastic (the owner asked for "really sarcastic"). In Crosstalk, pile-ons are long, heated arguments (the owner asked for "a lot of replies" and "really heated"): about 20 to 30 rounds that heat up in stages (`heated:` lines, capitals at the peak, a `seethe` style on the comments), a second defender, onlookers (`gawk:` lines), then the moderators remove the lot. Elsewhere fights are shorter (3 to 6 rounds) and happen less often.
- Uplink posts have comments too (space `w:<postId>`): Comment opens a dark sheet with the post and a comment section. Uplink's corporate characters are in `data/replies.txt` with `role: uplink`, so they only speak on Uplink. Their painted headshots appear in comment sections through `setFaceMaker` in `js/talk.js`.
- Fights go intergalactic (the owner asked for them to "balloon into intergalactic arguments", with people arranging to meet in person and fight, then the moderator bots stepping in, 4 December 2026). Stages: argue, heated, galaxy (the Sector Nine Newswire picks it up, and each side's relatives and home worlds arrive: `role: ally` with `ally: @handle`), then a `dare:` to meet in the car park behind the Gorrowmere monorail on Thursday at eight, `meet:` plans, and onlookers' `hype:` (tickets, bets, snacks, chairs). A moderator bot's `warn:` partway through is ignored. At the end three bots `lock:`, `ban:` ({them} is who's banned) and `remove:`, and hours later one posts an `after:` update from the car park, which never goes well. Crosstalk fights run 34 to 44 rounds; Signal, Swap Orbit and Uplink run 9 to 13. Moderator bots: @the.hive.mods, @orbitbot, @peacekeeper.unit9, @automod.clerk.
- Signal is the friendly feed (the owner asked for replies there to be "really friendly, with heaps of emojis", alien emoji and GIFs, 4 December 2026): on Signal posts, characters answer with `cheer:` lines first, more of them turn up (up to six), topics and rival arguments are rare, and pile-ons are rare (12%) and never on a visitor's first comment there.
- Alien emoji (`:blorp:`, `:glorb:`, `:zorp:`, `:tentahug:`, `:saucerlove:`, `:sporkle:`, `:wobble:`, `:ringsmile:`, `:eyestalk:`, `:antenna:`) and GIFs (`[gif:party]`, `saucer`, `council`, `jellyclap`, `planetlove`, `iconic`, `sobbing`, `vibing`) are drawn in SVG and CSS in `js/stickers.js`. The GIFs are little looping animations, not files, and they stop for reduced-motion visitors. Any written line can use them, and visitors get a row of them under every comment box. Translations must keep the codes unchanged.
- The hate bank is bigger and harsher (the owner asked for "genuinely quite hostile", made-up alien swears and harsh Gen Z humour like "smoothbrain", 4 December 2026). There are six haters now: @krrt.nullvoid (a chronically online void larva) and @hexa.sneer (a six-armed wasp who swears in alien) have joined. Alien swears include frunk, zhark, skrell off, glorb, blarged and void-wart. Keep it PG: no real swear words, slurs or anything about self-harm.
- Lines recently seen anywhere on the device wait their turn (`recent` in the saved state, the last 700), so the same lines don't keep coming back across threads.
- Crosstalk feels fresh on every visit (the owner asked that it "never starts with the same post twice", 4 December 2026): each visit gets a random luck factor per thread in the Hot sort, the opening thread for each community is one not shown in the last 12 visits (`forumOpeners` in localStorage), and about one thread in seven is held back and "arrives" while the visitor reads (a "↑ n new transmissions" pill, every 25 to 75 seconds). ↻ Refresh starts a new visit. Threads are numbered by their order in `data/forum.txt`, so add new ones at the end.
- New text fields in `data/replies.txt` must be added to TEXT_KEYS in `js/i18n.js` and `tools/i18n_check.py` so they can be translated.
- Interface wording in `js/talk.js` and `js/inbox.js` goes through `t()` from `js/i18n.js`, like the rest of the app.

## Seen posts go to the back (added 7 December 2026)
- The owner asked that visitors be "very unlikely to see posts they've already seen", shuffled up majorly. `js/seen.js` keeps a seen list per feed in localStorage (`seen:signal`, `seen:forum`, `seen:market`, `seen:ads`, `seen:news`; Uplink keeps its old `upSeen`), up to 2,000 ids each, most recent first.
- Something counts as seen only once at least half of it has been on screen (or it fills a good part of a tall screen), or when it's opened. Being built off screen doesn't count.
- Every feed deals unseen things first in a random order, then seen ones, longest ago first with a little jitter; anything already dealt this visit goes last, so nothing repeats until the whole lot has been dealt. Signal teasers share the Crosstalk and Swap Orbit lists.
- Crosstalk applies it to Hot only (New and Top keep their strict order), and held-back "arriving" threads are picked from unseen ones. Swap Orbit's order is dealt once per visit so Back keeps your place. Drift is unchanged: each place keeps its fixed caption.

## Languages (added 4 December 2026)
- English, Simplified Chinese, Japanese and Vietnamese. The switcher is on the About screen; the choice is saved as `intergram:lang` and the page reloads.
- `js/i18n.js`: `t('English text', {vars})` for interface wording, `tn()` for counts, and `translateData(name, data)` swaps text fields in data files (the `TEXT_KEYS` list, kept the same in `tools/i18n_check.py`).
- Tables live in `data/i18n/<lang>/`: `ui.json` plus one per data file (posts, forum, market, ads, replies, uplink, themes), keyed by the English. A blank entry shows the English, so new English writing never breaks a language; it just shows in English until translated.
- After changing any English text, run `python3 tools/i18n_check.py --update` to add blank entries, then translate them. Without `--update` it reports what's missing.
- Voices carry over: elders write stiff formal Chinese, katakana telegram Japanese and capitals in Vietnamese, and sign in Latin letters; Dennis shouts with ！！ in Chinese and Japanese; Vesper stays third person; Kreel asks 还在吗 / まだありますか / còn không ạ; Pinch says 速报…（大概） / 速報…（たぶん） / TIN NÓNG… (chắc vậy).
- Handles, names, hashtags and "cr" stay in Latin letters. Feed names: Signal 信号 / シグナル / Tín Hiệu, Crosstalk 串台 / クロストーク / Nhiễu Sóng, Swap Orbit 换物轨道 / スワップ軌道 / Chợ Quỹ Đạo, Uplink 高升 / アップリンク / Thăng Tiến, Drift 漂流 / ドリフト / Trôi Dạt.
- Topic words in `replies` tables can list alternatives with `|` (keep the English first); Chinese and Japanese alternatives match anywhere in the visitor's text.
- Vietnamese uses the Vietnamese subsets of Fraunces and Space Mono; Chinese and Japanese use the system fonts.

## Gemini pictures (added 10 December 2026)
- Pictures made for Intergram (Gemini, from the prompt lists in the project's art-prompts folder) are processed to WebP in `media/`: `avatars/` (288px squares), `signal/` (1,600px plus `-480`), `swap/` (1,200px plus `-480`), `crosstalk/` (1,400px banners) and `ads/` (1,000px). Leave out any picture with a human figure or readable text.
- A cast member can have `photo` in `data/accounts.json` (copy it into `data/posts.json` too): a painted portrait used instead of the crop or the letter badge.
- New Signal posts made for these pictures are keyed `g-<name>` in `data/captions.json` and carry their own `items`; `build_posts.py` adds them after the sets.
- Swap Orbit listings can have any number of `img: swap/<file>.webp | description` lines. The first is the card photo; the rest (and any borrowed `pic:`) show under it on the listing page.
- Ads can have `img: ads/<file>.webp`; the words sit on a dark band over the picture.
- A Crosstalk community can have a banner: a fourth `| crosstalk/<file>.webp` on its `@community` line.
