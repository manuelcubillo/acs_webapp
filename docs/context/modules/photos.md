# Module: photos

**Last feature**: daily cleanup of unused photos

## Responsibility

The photo pipeline above the storage driver: capture (file or webcam), crop, client-side optimisation, presigned upload and confirmation, the stable holder photo route and its version token, rendering (`PhotoRenderer`), download naming, and redaction of object keys from holder payloads, and the cleanup of stored photos nothing uses. Drivers, object keys and bucket configuration stay in `infrastructure`; the `photo` field type itself stays in `fields`.

## Key files

- `src/components/shared/PhotoUploader.tsx` — Universal upload widget (optimize → presign → PUT → confirm). Opt-in `enableWebcam` / `enableCrop` add a camera source + crop step (holder photos only; see "Photo upload" below).
- `src/components/shared/WebcamCaptureDialog.tsx` + `src/hooks/useWebcamCapture.ts` — webcam capture in a shadcn `Dialog` (getUserMedia lifecycle, rear-camera preference, multi-camera switch, guaranteed track release; captures a PNG `File`).
- `src/components/shared/ImageCropDialog.tsx` — `react-easy-crop` crop step (Free / 1:1 / 3:4 presets + zoom); returns a source-pixel `cropRect`. Used by both sources.
- `src/components/ui/slider.tsx` — shadcn `Slider` primitive (unified `radix-ui` import), used by the crop zoom control.
- `src/lib/images/profiles.ts` — `CARD_PHOTO_PROFILE`, `MEMBER_AVATAR_PROFILE`, `TENANT_LOGO_PROFILE`, `CARD_DESIGN_IMAGE_PROFILE`. Tweaks here re-tune storage for that kind.
- `src/lib/images/optimize.ts` — Browser-side resize + recompress pipeline (canvas, retry-on-too-large). Optional source-pixel `cropRect` overrides the profile centre-crop — fed by the interactive cropper.
- `src/lib/actions/uploads.ts` — `requestPhotoUploadUrlAction`, `confirmPhotoUploadAction`.
- `src/lib/storage/photo-routes.ts` — `holderPhotoRoute(code, { fieldDefinitionId?, download?, updatedAt? })`, the single builder for the photo route's URL and query. `updatedAt` (the **holder's**, not the field's) serialises to `?v=<epoch seconds>` and is what busts the browser cache when a photo is replaced — see ADR `2026-09-08-photo-cache-version-token.md`. Dependency-free on purpose: imported by both the DAL and client components (`PhotoRenderer` builds its `<img src>` and download href with it).
- `src/app/api/photos/holders/[code]/route.ts` — Session-authed (OPERATOR+) holder photo: 302 → signed URL minted per request. Stable per holder, so it neither expires client-side nor busts the browser cache. Signs with a **7-day** TTL (`READ_URL_TTL_SECONDS`, the SigV4 ceiling — `@smithy/signature-v4` rejects anything above it), caches the redirect **6 days** (`REDIRECT_MAX_AGE_SECONDS`, which MUST stay below the signature TTL or a replayed redirect 403s), and asks the store for `private, max-age=604800, immutable` on the bytes (inline reads only, never the download). Both constants move together. Optional `?field=<fieldDefinitionId>` picks a specific photo field; `?download` returns an attachment named `<code>_<fieldName>_<random>.<ext>` (default: primary photo, inline). `?v=` is deliberately **not read** — the route always resolves the live key. ADRs `2026-07-17-stable-photo-routes.md`, `2026-07-19-webcam-capture-and-crop.md`, `2026-09-08-photo-cache-version-token.md`.
- `src/components/shared/PhotoRenderer.tsx` — Photo thumbnail; given the holder `code` + `fieldDefinitionId` it derives its own `src` from the stable route, and unless `enlargeable={false}` a click opens a lightbox with a **Descargar** button. In `shared/` since ADR `2026-08-25-active-card-zone-stable-photo-route.md`.
- `src/lib/dal/photo-urls.ts` — Server-only helpers. `stripHolderPhotoKeys` (single holder) / `stripHolderListPhotoKeys` (a map over it) replace a photo key — in both `value` and `raw.value_text` — with a boolean presence flag; this is what **every** action returning a holder to a client component applies. `signHolderPhotos` / `buildPhotoReadUrlMap` do the opposite, and survive only for the two server-side consumers that need a real URL: the card-design preview renderer and the external API. ADR `2026-09-08-card-payload-photo-key-redaction.md`.
- `src/lib/server/photo-cleanup/` — `plan.ts` (pure rules: `planPhotoCleanup`, `PHOTO_CLEANUP_GRACE_DAYS`, `PHOTO_CLEANUP_MAX_DELETIONS`), `references.ts` (`loadReferencedPhotoKeys`, every key the database uses), `sweep.ts` (`sweepUnusedPhotos`, `runScheduledPhotoCleanup`).
- `scripts/photos-cleanup.ts` — `pnpm photos:cleanup[:prod]`: counts unused photos; deletes only with `--delete=<n>`.

## Main flows

### Unused photo cleanup

Deleting a row or replacing a photo never deletes the object. `/api/cron/purge-archived` runs `runScheduledPhotoCleanup()` right after the retention purge: list the bucket, read every referenced key, delete the unreferenced objects older than `PHOTO_CLEANUP_GRACE_DAYS`. ADR `2027-01-01-unused-photo-cleanup.md`.

- ⚠️ A new column that stores an object key MUST be added to `loadReferencedPhotoKeys`, or the cleanup deletes its photos.
- ⚠️ The bucket is listed before the references are read; swapping them can delete a photo saved meanwhile.
- `holder_snapshots` does not count as a use: no surface serves a historical photo. One that did would have to change this first.
- It runs only with `VERCEL_ENV=production`, and deletes nothing when more than `PHOTO_CLEANUP_MAX_DELETIONS` objects qualify or when no object in the bucket is in use. Above the limit a person confirms with `pnpm photos:cleanup:prod --delete=<n>`.

### Photo upload

Holder photos support two capture sources and an interactive crop, in both edit + create, via the same shared `PhotoUploader` (`PhotoInput` passes `enableWebcam` + `enableCrop`; other photo kinds keep plain file upload).

1. `PhotoInput` mounts `PhotoUploader` (kind: `card-photo`, owner: holder UUID for edit mode, draft UUID for create).
2. Source is a file pick **or** a webcam still (`WebcamCaptureDialog` / `useWebcamCapture` → a PNG `File`, then the camera stream is released).
3. Either source routes through `ImageCropDialog` (`react-easy-crop`), which returns a source-pixel `cropRect`.
4. `PhotoUploader` runs `optimizeImage(file, CARD_PHOTO_PROFILE, { cropRect })` (canvas resize → max 3000×4000px, WebP @ 0.82, ≤ 2.5 MB, EXIF stripped; an explicit `cropRect` overrides the profile's centre-crop). Profile in `src/lib/images/profiles.ts`.
5. `requestPhotoUploadUrlAction` returns a 60-second presigned PUT and a `<tenantId>/cards/<owner>/<random>.webp` key.
6. Browser PUTs the optimized blob directly to the bucket (driver chosen by `STORAGE_DRIVER`; which one each environment uses is in `docs/ENVIRONMENTS.md`).
7. `confirmPhotoUploadAction` HEADs the object, validates size + content-type, and returns the signed read URL.
8. `PhotoInput` stores the **object key** in form state; the parent persists it via the standard holder update.
9. On the holder edit page only, `buildPhotoReadUrlMap` mints a 15-minute signed URL for `PhotoInput`'s preview (`initialReadUrl`). Every renderer uses the stable route instead (see "Photo display").

### Photo display

`PhotoRenderer` has **two addressing modes**. Given `holderCode` +
`fieldDefinitionId` it builds the `<img src>` itself from
`holderPhotoRoute(code, { fieldDefinitionId, updatedAt })` — a stable,
session-authed route that mints the signature per request, so the image cannot
expire in place, the browser can cache it, and it survives a client-side refetch
that carries no URL. Without those props it falls back to treating `value` as a
ready-made URL. In both modes `value` is the presence signal (empty → dash).

Every card surface now uses the route — lists, holder detail and `ActiveHolderZone`
alike; only the external API and the holder-detail server page (for the design
preview) still consume signed URLs, and neither goes through this component.

`updatedAt` is the **holder's**, threaded from each view through
`DynamicFieldRenderer`, and serialises to `?v=`. It is what keeps a replaced
photo from being served out of the browser's cache, which matters because the
route now caches for days. See ADRs `2026-08-02-card-list-photos-stable-route.md`
and `2026-09-08-photo-cache-version-token.md`.

The thumbnail's longer side is capped at `--photo-thumbnail-size` (Layer-3 layout-chrome var in `globals.css`, currently `6rem`/96px), consumed as `max-h-[var(--photo-thumbnail-size)] max-w-[var(--photo-thumbnail-size)]`. Aspect ratio is always preserved (no crop, no stretch); `self-start` + `shrink-0` cancel the flex-stretch imposed by the parent `flex flex-col` wrapper in `HolderDetailClient.tsx`. Both variants share a `THUMBNAIL_CLASS` constant so they cannot drift.

**The lightbox is opt-out.** By default (`enlargeable`, defaulting to `true`) clicking the thumbnail opens a shadcn `Dialog` with the full-size image (`max-h-[90vh] w-auto object-contain`); the `DialogContent` uses `w-fit` so the surface hugs the image (no black gutter for portrait photos). With `enlargeable={false}` the component renders a bare `<img>` — no handler, no `cursor-pointer`, no `aria-label` — so the click reaches whatever ancestor owns it. Both holder list views pass `false`, because their row already navigates to the holder detail; holder detail keeps the default. See `modules/holders.md` → "Photo rendering in lists".

Thumbnails are `loading="lazy"` + `decoding="async"`. Each one costs a round trip to the photo route (session check + `getHolderByCode` + a signature), so a 50-row list would otherwise spend 50 of them to paint the handful of rows on screen. This mitigates rather than removes the N+1 — the browser's prefetch margin is generous — and the batch endpoint noted in ADR `2026-08-02-card-list-photos-stable-route.md` remains the real fix if it ever matters.

`ActiveHolderZone` renders its `photo` summary cell through `PhotoRenderer` in route mode, with a `className` override for the panel's two-row sizing — it stopped hand-rolling an `<img>` over a signed URL in ADR `2026-08-25-active-card-zone-stable-photo-route.md`. `ActivityFeedEntryRow` (36px `object-cover` avatar on scan rows) and `HistoryTableRow` (the Resumen column) still build a bare `<img>` from `holderPhotoRoute` rather than mounting `PhotoRenderer`, because the 6rem thumbnail and its lightbox are too heavy for a feed or audit row. All three pass the holder's `updatedAt`. See `modules/dashboard.md` and `modules/history.md`.

### Photo download (named by holder code)

The `PhotoRenderer` lightbox shows a **Descargar** button when the holder `code` + `fieldDefinitionId` are supplied (threaded via `DynamicFieldRenderer`). In practice that means **the holder detail page only**: the button lives inside the lightbox, and both list views disable it with `enlargeable={false}`. The href comes from `holderPhotoRoute(code, { fieldDefinitionId, updatedAt, download: true })`, which 302s to a signed URL whose `Content-Disposition` names the file `<code>_<fieldName>_<random>.<ext>`. The **stored object key is unchanged** (still random UUID); the `<random>` in the filename is that key's final segment, so a downloaded file is traceable back to its bucket object, and `<fieldName>` disambiguates multi-photo holders. Route + storage plumbing live in `infrastructure`. ADR `2026-07-19-webcam-capture-and-crop.md`.

## Module interactions

- Used by: `fields` (`PhotoInput` in the holder form; `PhotoRenderer` through `DynamicFieldRenderer`), the holder list and detail in `holders`, and the dashboard and history rows named under "Photo display".
- Depends on: `infrastructure` (`CardPhotoStorage`, drivers, object keys, signed reads).

## Recent changes

- 2027-01-01 — Daily cleanup of unused photos (`src/lib/server/photo-cleanup/`), run by the purge endpoint; `list` and `deleteMany` added to `CardPhotoStorage`. ADR `2027-01-01-unused-photo-cleanup.md`.
- 2026-09-19 — Split out of `modules/fields.md` and `modules/infrastructure.md`; earlier entries remain there.
