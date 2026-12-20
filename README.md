# Kopi Labs website

The public marketing site for Kopi Labs: the landing page that explains the booking assistant in Telegram and the Kopi Hub dashboard to Singapore businesses that sell time.

This repo is the **front end only**. The database, dashboard and booking page live in [`KopiLabs/KopiLabs`](https://github.com/KopiLabs/KopiLabs). The bot lives in Winston's repo for now.

## What's in here

```
public/                 the website itself (this folder is what gets hosted)
  index.html            page content, top to bottom
  styles.css            look and layout; colours are set once at the top
  app.js                everything that moves: hero demo, calculator, pricing switch
  kopitiam/             the 3D shop at the top: start.js plays it, scene.js is the scene and its story
  favicon.svg           browser-tab icon (Kopi bubble logo)
  assets/logo/          logo files: PNG (light and dark backgrounds), app icon, SVG master
  assets/og-image.png   picture shown when the link is shared in Telegram or WhatsApp
docs/
  team-notes.md         open questions, placeholders and how this lines up with the back end
CHANGELOG.md            what changed and when, in plain words
```

There is no build step, no framework and nothing to install.

## See it on your computer

Open `public/index.html` in a browser, or serve the folder (smooth scroll and fonts behave better this way):

```
python -m http.server 8765 --directory public
```

Then go to http://localhost:8765.

## How it reaches the live site

Rif copies `public/index.html` into his repo as `web/public/landing.html` (see `docs/LANDING.md` there). His copy step turns every `href="#login"` into `/login`, so keep the "Log in" links exactly `href="#login"`.

## How to make a change

1. Make a new branch. **Never push to `main`.**
2. Make the change. If you add something, add a short comment saying what it is for.
3. Add a line to `CHANGELOG.md` saying what changed.
4. Open a pull request and ask someone to look at it before it is merged.

Search the code for `TODO(team)` to find placeholders that still need a real link or a decision.

## Content rules (from the founders)

- No fake logos, reviews or customer counts.
- Only sell features that are live. Everything else goes under "Still brewing".
- Always show the setup fee. Never hide pricing.
- Do not say "data stored in Singapore" until Rif okays it.
- Don't claim customers, results, testimonials, prices, free months or a start date. Rif decides what's under "Still brewing".
- January pilot: trial lessons for tuition, music, dance and enrichment only.
- Pricing on the page is a **draft** until Rif confirms it.
- No real customer names or phone numbers anywhere, including the demo.

## Brand

- Logo: the "Kopi bubble", a kopi cup seen from above that is also a chat bubble.
- Font: Geist (Google Fonts).
- Colours, one job each:

| Colour | Hex | Used for |
|---|---|---|
| Espresso | `#2A1A12` | Text, dark buttons, dark sections |
| Condensed milk | `#FBF5EA` / `#F4E6CC` | Page background, panels |
| Kopi | `#C08A5B` | Small warm details, the coffee in the logo |
| Teal | `#2F8F8A` | Anything you can click, and "done" states |
