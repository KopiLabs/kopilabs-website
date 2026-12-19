# One website: landing page + dashboard

This repo is one Next.js app at its top level, deployed as one Vercel project.

| Address | What it is |
|---|---|
| `/` | The landing page: `public/index.html` (with `styles.css`, `app.js`, `assets/`). Edit it there; there is no second copy |
| `/login`, `/signup`, `/dashboard/...` | The staff dashboard (`src/`) |
| `/<handle>` | A business's public booking page |
| `/tutors` | Tutor directory |

The database (`supabase/`) and the bot (`bot/`) live here too.
