# 00 · Project Overview

**Last verified**: 2026-09-22 @ dbc2269

## What this is

Web-based, multi-tenant access-control system. Each tenant defines its own holder types (templates) with fields, actions and scan validations; forms, views and actions are rendered from that data. A new holder type, field or action rule is data, not code.

## Scope

In: holder-type wizard and holder CRUD; QR/barcode scanning by camera and USB/Bluetooth HID readers; per-tenant roles (`operator` / `admin` / `master`); dashboard with activity feed, last-scanned-holder panel and presence view; history with CSV export; operational scans vs informational consultations.

Out (by design): hardware beyond HID-class readers; billing, subscriptions or tenant-provisioning UI; native mobile apps (responsive web only).

## Stack

| Layer | Choice |
| --- | --- |
| Framework / UI | Next.js 16 App Router, React 19, TypeScript |
| Styling | Tailwind CSS 4, CSS-first (no `tailwind.config.*`); three-layer OKLCH tokens in `src/app/globals.css`; brand via `data-brand` (indigo / cobalt / violet); dark mode via `.dark` |
| Primitives | shadcn/ui copied into `src/components/ui/`; `cn()` in `src/lib/utils.ts` (`clsx` + `tailwind-merge`); `cva` for variants |
| Auth | Better Auth (email + password, `username` plugin) |
| Data | Drizzle ORM on PostgreSQL. Neon HTTP driver in production (no interactive transactions); node-postgres against Docker locally, chosen by `DB_DRIVER` |
| Validation | Zod at the Server Action boundary; custom TS engines in `src/lib/validation/` |
| Scanning | `html5-qrcode` (camera); keystroke timing (HID reader) |
| Photos | S3-compatible object storage behind `CardPhotoStorage` (`s3` / `r2` / `minio` drivers); MinIO locally |
| Other | `@dnd-kit` (reordering), Konva (card designs), Resend (email), pnpm, Vercel + Vercel Cron, Vitest |

Which database, bucket and mail provider a command reaches is defined in `docs/ENVIRONMENTS.md`, never here.

## Runtime

Node ≥ 24 (`package.json` `engines`). Runtimes and secrets: `04-constraints.md` #28–29 and `docs/ENVIRONMENTS.md`.

## Audience

Read by Claude Code first, by the maintainer at session start. Dense, actionable, no storytelling.
