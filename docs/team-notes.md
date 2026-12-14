# Team notes

Things the team needs to decide or connect before the site goes live. Tick them off in a pull request when done.

## Needs a decision

- [ ] **Pricing (Rif).** The page shows Kopi-O S$79, Kopi S$149, Kopi Gao S$249 a month, and setup S$300 to S$800. The older blueprint used Starter / Growth / Pro at the same prices. Which names are final?
- [ ] **Yearly option (Rif).** The page offers yearly billing at 20% off. That discount is a placeholder. Keep it, change it, or remove the switch?
- [ ] **Landing page sign-off (Rif).** The founder signed off the earlier landing page. This version changes the look, so it needs a fresh OK.

## Placeholders to connect

- [ ] **"Try the demo bot" buttons** jump to the bottom of the page. They should open the real demo bot on Telegram (`t.me/...`).
- [ ] **"Log in"** goes nowhere. It should open the Kopi Hub dashboard login (from `KopiLabs/KopiLabs`).
- [ ] **"Get notified when it opens"** (tutors and providers card) has no form or link yet.
- [ ] **Privacy and Terms pages** (`privacy.html`, `terms.html`) don't exist yet.

## Lining up with the back end

Questions for whoever compares this repo with `KopiLabs/KopiLabs`:

- Does the dashboard login live on the same domain as this site, or a separate one?
- Should the booking page and this site share the same colours and logo? The tokens are at the top of `public/styles.css`.
- Where will this site be hosted? The dashboard is on Vercel, so this site could go there too (it needs no build step; the output folder is `public/`).
- Should this repo stay separate, or move into `KopiLabs/KopiLabs` as a folder?
