# Team notes

Things the team needs to decide or connect before the site goes live. Tick them off in a pull request when done.

## Needs a decision

- [ ] **Pricing (Rif).** The page shows Kopi-O S$79, Kopi S$149, Kopi Gao S$249 a month, and setup S$300 to S$800. The older blueprint used Starter / Growth / Pro at the same prices. Which names are final?
- [ ] **Yearly option (Rif).** The page offers yearly billing at 20% off. That discount is a placeholder. Keep it, change it, or remove the switch?
- [ ] **Landing page sign-off (Rif).** The founder signed off the earlier landing page. This version changes the look, so it needs a fresh OK.

## Placeholders to connect

- [ ] **"Book a demo" buttons** open Jun Hong's personal Telegram for now. Swap for a company account. Idea: a real demo bot ("Try the demo bot") for a made-up centre, so owners can book a fake trial themselves (needs Rif, `bot/`).
- [x] **"Log in"** works on the live site: Rif's copy turns `#login` into `/login`.
- [x] **"Get notified when it opens"** card removed until the provider product exists.
- [ ] **Privacy and Terms pages** (`privacy.html`, `terms.html`) don't exist yet. Footer links removed until they do (needed under PDPA).
- [ ] **"Still brewing"** lists WhatsApp, Payments, AI replies and Provider matching. Rif to confirm these can be shown.
- [ ] **"Where is my data stored?"** FAQ still says Asia-Pacific. Update once Rif okays the Singapore wording.
- [ ] **Share image** (`og:image`) needs the full `https://` address once the domain is final.

## Lining up with the back end

Questions for whoever compares this repo with `KopiLabs/KopiLabs`:

- Does the dashboard login live on the same domain as this site, or a separate one?
- Should the booking page and this site share the same colours and logo? The tokens are at the top of `public/styles.css`.
- Where will this site be hosted? The dashboard is on Vercel, so this site could go there too (it needs no build step; the output folder is `public/`).
- Should this repo stay separate, or move into `KopiLabs/KopiLabs` as a folder?
