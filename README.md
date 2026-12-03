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

- `data/` holds all the content (themes, posts). Edit these to change words without touching code.
- `assets/logos/` holds one logo per theme.
- `js/` and `css/` hold the code.
