# Module: scanning

**Last feature**: administrators add, block, reactivate and replace a holder's cards

## Responsibility

Everything about getting a `code` from a physical device into the app: camera QR scanning, USB/Bluetooth HID reader detection, scan mode configuration, and the distinction between operational scans and informational consultations.

Also owns **credentials**: what was read is looked up in `credentials`, never in `holders.code`, and their management from the holder page.

Does not own action execution (see `actions`).

## Key files

### Operational scan surfaces (dashboard)

- `src/components/dashboard/DashboardView.tsx` — **Primary operational scan surface.** On code received from `DashboardSearchBar`, calls `executeScanWithAutoActionsAction(code)`. Displays result in `ActiveHolderZone`. ⚠️ It does **not** mount `useExternalScanner` — the dashboard has no global HID listener.
- `src/components/dashboard/DashboardSearchBar.tsx` — Manual code input + external reader. Calls `onScan(code)`. **Its focus IS the dashboard's reader support**: an HID reader types wherever focus is, and nothing else on this route listens. So the field is never `disabled` and never `readOnly` — it stays writable and focused throughout — and one `useEffect` keyed on `isScanning || isBlocked` both refocuses (after React commits, which is why it cannot live in `handleSubmit`'s continuation) and drains the scan queue.
  **Owns the scan queue**: a code read while the dashboard is busy is pushed to `queueRef` instead of being dropped, and drained one at a time as each scan completes. `isBlocked` (from `DashboardView`) holds the drain while a confirmation modal, a resume, or a manual action is pending.
- `src/lib/actions/holders.ts` — `executeScanWithAutoActionsAction` (log + auto-actions), `resumeAutoActionsAction` (override continuation). See `modules/actions.md` for full pipeline.

### Credentials

- `src/lib/dal/credentials.ts` — `resolveCredential` (door lookup, blocked and archived included), `getHolderByCredential` (+ values), `getScanCredentialStatus` (re-check on resume), `getPrintableCredential` (newest active physical one).
- `src/lib/server/credentials/credential-gate.ts` — `resolveCredentialGate`: `allowed` | `denied_blocked`. Pure.
- `src/lib/server/credentials/manage.ts` — `addCredential`, `blockCredential`, `reactivateCredential`, `replaceCredential`. One SQL statement each, audit row included.
- `src/lib/actions/credentials.ts` — The four Server Actions over them (ADMIN+). Cards are addressed by `identifier`, never by UUID.
- `src/lib/credentials/audit.ts` — Pure. `CredentialAuditMeta` (metadata of a `credential` log row) and its Spanish label and detail.
- `src/components/holders/credentials/HolderCredentials.tsx` — The list on the holder page; `CredentialDialog`, in the same folder, is the form for every change.

### Informational scan page (/holders/scan)

- `src/app/(dashboard)/holders/scan/page.tsx` — Reads tenant `scan_mode`. OPERATOR+. Entry navigates to `/holders/[code]` (informational — no log, no auto-actions).
- `src/app/(dashboard)/holders/scan/ScanClient.tsx` — `QRScanner` + `useExternalScanner`. On scan: `resolveScanCodeAction`, then the holder page, or a denial in place when the credential is blocked.
- `src/components/holders/scanner/QRScanner.tsx` — `html5-qrcode` wrapper. Loaded with `dynamic(..., { ssr: false })`.
- `src/components/holders/scanner/ScannerOverlay.tsx` — Viewfinder UI.

### Hooks

- `src/hooks/useQRScanner.ts` — html5-qrcode lifecycle: dynamic import, `facingMode: "environment"`, `fps: 10`, `qrbox: 250×250`.
- `src/hooks/useExternalScanner.ts` — HID barcode reader via `keydown` timing. `THRESHOLD_MS = 50ms` between chars (scanner); `MIN_LENGTH = 4`. Enter flushes buffer. Human input resets buffer.
- `src/hooks/useScanMode.ts` — Derives `showCamera` / `showExternalReader` from `ScanMode`.

### Settings

- `src/app/(dashboard)/settings/reader/page.tsx` — Scanner device mode selector (OPERATOR+ to read, MASTER to change).
- `src/components/settings/reader/ReaderSettings.tsx` — UI for scan mode selection.

## Data model (relevant subset)

- `tenants.scan_mode` — `camera | external_reader | both`.
- `action_logs` with `log_type='scan'` — only written on **operational** scans. `credential_id` names what was read (NULL before 2027-01-01); `metadata.credentialBlocked = true` when it was refused for being blocked.
- `credentials(tenant_id, holder_id, type, identifier, status, blocked_at, blocked_by, block_reason)` — one or more per holder. `identifier` is unique per tenant **whatever the type**, because a USB reader does not say what it read. The composite FK `(holder_id, tenant_id)` makes a cross-tenant credential impossible; it cascades on the holder's hard delete. Only `physical_card` is offered today.
- ⚠️ `holders.code` addresses the record and opens nothing. Looking it up at the door would let a replaced card keep working.

## Main flows

### Operational scan flow (dashboard)

Entry: `DashboardSearchBar` only — manual input or external reader keystrokes, both captured by its focused input. There is no `useExternalScanner` on this route.

1. Code received → `DashboardView.onScan(code)` → `executeScanWithAutoActionsAction(code)`.
2. Full pipeline in `src/lib/actions/holders.ts`: resolve the credential, log scan entry (always, even for a blocked credential or an archived holder), evaluate the credential gate and the **lifecycle gate** (phase 2, see `modules/lifecycle.md`) and scan validations, run auto-actions sequentially, re-validate after each (see `modules/actions.md`).
3. A code read while a scan is in flight is QUEUED, not dropped — see "Scan queue" below. Result (`ScanWithAutoActionsResult`, now carrying `lifecycleGate`) displayed in `ActiveHolderZone`: holder details, auto-action feedback, manual action buttons. Off-state → orange (`--state-override`) surface; blocked credential or archived → red denial, no actions.
4. If `pausedForConfirmation=true` (blocking scan validations **or** an inactive/expired holder with override allowed), the override modal appears → operator confirms → `resumeAutoActionsAction`. A blocked credential or an archived holder never opens the modal, and `resumeAutoActionsAction` re-checks both: the credential is read from the scan's log row, not from the client.
5. Entry visible in the activity feed.

**The `/holders/scan` page is NOT the operational path.** See below.

### Scan queue (dashboard)

Scans are sequential — one `activeHolder`, one in-flight request — but a reader is
not: at a busy door the next holder is read before the previous round trip lands.
Those reads used to hit an `isScanning` guard and vanish, which at a door means a
person walked through unlogged.

`DashboardSearchBar` therefore pushes a code onto `queueRef` whenever it is busy,
and its idle effect drains exactly ONE per transition back to idle. Each drained
scan flips `isScanning` true → false again, which re-runs the effect and takes
the next — so a burst executes in order, never concurrently. The queue is FIFO
and uncollapsed on purpose: dropping the middle of a burst is the same silent
loss the queue exists to fix. Depth is shown in the hint bar (`aria-live`).

⚠️ **The drain is gated on `isBlocked`, and that gate is not cosmetic.**
`DashboardView` sets it while a confirmation modal is open, a resume is running,
or a manual action is executing. All of those flows read `activeHolder`, and
`handleAutoActionResume` is the sharp case: it resumes the PAUSED scan's
`pendingAutoActionIds` against `activeHolder.code`, so a queued scan firing between
the modal opening and the operator confirming would run holder A's pending actions
on holder B.

Implementation notes: the queue is a **ref** (state only mirrors its depth for
display) so it stays out of the drain effect's dependencies — an effect re-running
on every queue mutation could drain twice for one completed scan and put two scans
in flight. `onScan` is held in a ref for the same reason. And `handleSubmit`
clears the input BEFORE awaiting, never after: a post-await clear wipes the next
burst mid-code and submits a truncated one.

### Informational scan page (/holders/scan)

1. Operator opens `/holders/scan`. Camera or external reader captures a code.
2. `ScanClient` resolves it with `resolveScanCodeAction` and opens `/holders/<holder code>`. A blocked credential shows a denial and a link instead. An unknown code still navigates, and the holder page sends it to the list.
3. Holder detail page (`/holders/[code]`) loads — **always informational** (no log, no auto-actions).
4. Scan validations shown (read-only advisory).
5. Entry does **not** appear in the activity feed.

This may seem counterintuitive — a page called "scan" that is informational. The choice is intentional: the dedicated scan page is a convenience for looking up a holder by scanning its code, not a checkpoint that should trigger real-world effects. See `decisions/2026-03-20-operational-vs-informational.md` for rationale.

### Managing a holder's cards (holder page, ADMIN+)

1. The page passes `listHolderCredentials` to `HolderCredentials`; an operator never receives the list.
2. Each change is one statement that also writes an `action_logs` row with `log_type = 'credential'`. A replacement blocks the old card and creates the new one together, or does neither; a lost race changes nothing and says so.
3. A credential is never deleted: a blocked one keeps its identifier, so nobody else can be given it.
4. The new code is read or typed, or generated by the server when asked. It may not be another credential nor another holder's `code`.
5. An archived holder's cards cannot be changed until it is restored.

⚠️ Renaming a holder's code moves the credential carrying the old one only while that credential is active.

### Informational consultation flow (any other path)

Any navigation to `/holders/[code]` that is not from an operational scan: direct URL, holder list click, search result. Same behavior as the scan page: no log, no auto-actions, scan validations shown.

### Scan mode resolution

- `useScanMode(scanMode)` returns `{ showCamera, showExternalReader }`.
- `camera` → camera only.
- `external_reader` → external reader only (no camera button).
- `both` → both simultaneously. The external reader detection is always listening globally while the scan page is active.

### External reader detection heuristic

Keystrokes arriving faster than `THRESHOLD_MS` (50ms) between characters are classified as scanner input. Slower sequences are human typing and are ignored for scan purposes. An `Enter` keystroke flushes the buffer to `onScan(code)`. If `MIN_LENGTH` (4) is not met when `Enter` arrives, the buffer is discarded.

## Extension points

- **New scanner type** → add a hook, wire into both `ScanClient` (informational) and `DashboardView` (operational), add mode enum value, update settings UI.
- **New operational post-scan behavior** → extend `executeScanWithAutoActionsAction` in `src/lib/actions/holders.ts`. Do not touch the `/holders/scan` page.
- **Global reader listening on more pages** → mount `useExternalScanner` at the dashboard shell level only after explicit design review; current decision keeps listening scoped to scan-enabled pages.

## Module interactions

- This module describes the **input surfaces** (hooks, scanner UI, scan page, dashboard bar).
- Operational pipeline owned by `holders` (`executeScanWithAutoActionsAction`, `resumeAutoActionsAction`) → triggers `actions` (auto-action execution).
- Reads: `holders` (resolve code → holder), `auth-tenants` (scan mode setting).
- Writes to: `action_logs` — only on the operational path, via `logScanEntry` inside `executeScanWithAutoActionsAction`.
- Feeds: `dashboard` (activity feed) — operational scans only.

## Recent changes

- 2027-01-01 — **Credential management.** Service, actions and page section to add, block, reactivate and replace cards, audited with the new `credential` log type (migration 0025). ADR `2027-01-01-credentials.md`, phase 2.
- 2027-01-01 — **Scans resolve credentials.** New `credentials` table, DAL and gate; dashboard, scan page and external API use them, and a blocked credential is logged and denied with no override. ADR `2027-01-01-credentials.md`.
- 2026-08-30 — **Codes read during a scan are queued, not dropped.** The `isScanning` early-return in `handleSubmit` discarded them; at a door that is an unlogged entry. `DashboardSearchBar` now holds a FIFO `queueRef`, drains one code per return to idle, and shows the depth in the hint bar. The input lost its `readOnly` too — it was swallowing the very characters the queue needs. New `isBlocked` prop from `DashboardView` (`showAutoActionModal || isResumingAutoActions || showManualActionModal || isConfirmingManualAction || isExecutingActionId !== null`) holds the drain while those flows own `activeHolder`; without it a queued scan could land between an override modal opening and the operator confirming, and the resume would run the paused holder's actions against the new one.
- 2026-08-30 — Fixed: the dashboard code field lost focus after every barcode read, so the next scan was silently dropped. Root cause: the input was `disabled={isScanning}`; a disabled control cannot hold focus, so the browser blurred it the moment `setIsScanning(true)` committed inside the keydown event. The existing `inputRef.current?.focus()` in `handleSubmit` never helped — it runs in the promise-resolution microtask, before React's normal-lane commit of `isScanning: false` re-enables the input. Now `readOnly` + `aria-busy` (focusable, still receives keydown, reader chars stay out of the value), the re-entrant submit blocked by the `isScanning` guard already in `handleSubmit`, and the refocus moved to a `useEffect` keyed on `isScanning`.
- 2026-07-17 — Phase-2 scan behaviour by status: the operational scan now evaluates `resolveLifecycleGate` after logging. Archived → hard denial (no auto-actions, scan still logged); inactive/expired → override pause / block via a synthetic scan check. ADR `2026-07-17-card-lifecycle-scan-behaviour.md`.
