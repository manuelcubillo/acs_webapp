# Commercial site

Public site that explains the product and receives demo requests. It is a separate Next.js application: it shares nothing with the SaaS application in the repository root (see `docs/context/decisions/2027-01-01-commercial-site-separate-app.md`).

## Commands

Run them inside `marketing/`. They never touch a database.

| Command | What it does |
| --- | --- |
| `pnpm install` | Installs this application only |
| `pnpm dev` | Development server at http://localhost:3100 |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` / `pnpm build` | The checks CI runs |

## Where to change things

| To change | Edit |
| --- | --- |
| Commercial name, email, phone, legal owner | `src/config/site.ts` |
| Any text of the home page | `src/content/home.ts` |
| Legal pages (drafts) | `src/content/legal.ts` |
| Colours and type | `src/app/globals.css` |
| Steps and timing of the animation | `src/components/hero/timeline.ts` |
| Movement of the animation | `src/components/hero/PoolScene.module.css` |
| Fields and limits of the forms | `src/lib/leads/schema.ts` |
| Illustrations | `src/components/illustrations/` (drawn in code; the site uses no screenshots of the product, so it does not age when the product changes) |

`src/app/opengraph-image.png` is a static capture of the cover. Take it again if the headline changes; it does not show the name.

## Contact forms

Both forms use the same server action (`src/lib/leads/action.ts`): hidden trap field, validation, a limit per address and an email through Resend. Nothing is stored. Without the mail settings of `.env.example`, local and preview builds only log that a request arrived; production tells the visitor that it could not be sent.

## Before publishing

1. Create a Vercel project with `marketing` as its root directory and the variables of `.env.example`.
2. Fill in `src/config/site.ts` and have the legal texts reviewed.
3. Check that the `noindex` tag is gone. It disappears once the domain, the email and the owner are set.
