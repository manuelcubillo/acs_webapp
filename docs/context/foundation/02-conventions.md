# 02 · Conventions

**Last verified**: 2026-09-22 @ dbc2269

## Code style

- Comments and JSDoc in English. One component / one significant function per file. When logic is non-obvious, a short JSDoc says **why**.
- `@/` → `src/`. Barrel exports in `src/lib/api/index.ts` and `src/lib/dal/index.ts`; a new public DAL / API helper is re-exported there.
- Shared components (2+ domains) in `src/components/shared/`; shadcn primitives in `src/components/ui/`; theme and brand providers in `src/components/providers/`.

## Server / client boundary

`page.tsx`: async server component, guard + data fetch, `export const dynamic = "force-dynamic"`. `<Name>Client.tsx`: client component, UI state. Auth checks and DB access never reach the client.

List pages keep their whole view (filters, mode, page) in the URL; the server renders that result set and the client publishes changes with `history.replaceState`. Scroll offsets are the exception (`sessionStorage`, through `src/lib/navigation/return-scroll.ts`, because `DashboardShell` scrolls an inner `<main data-slot="page-scroll">`). Codec: `src/lib/navigation/query-codec.ts`. Details in `modules/holders.md`, `modules/history.md`, ADR `2026-08-02-card-list-url-state-and-return.md`.

## Server Actions

Every browser-facing mutation is a Server Action wrapped by `actionHandler<T>` (`src/lib/api/response.ts`). Zod parses at the boundary, before the DAL. Result: `{ success, data?, error?, code?, fieldErrors? }`.

| Thrown | `code` |
| --- | --- |
| `ZodError` | `VALIDATION_ERROR` + `fieldErrors: Record<path, string[]>` |
| `NotFoundError` | `NOT_FOUND` |
| `DuplicateCodeError` | `DUPLICATE_CODE` |
| `ValidationError` | `VALIDATION_ERROR` |
| `ForbiddenOperationError` | `FORBIDDEN_OPERATION` |
| any `AppError` (`src/lib/api/errors.ts`) | its own `code`: `UNAUTHENTICATED`, `UNAUTHORIZED`, `UNPROCESSABLE`, `HOLDER_ARCHIVED`, `LIFECYCLE_BLOCKED`, `OVERRIDE_REQUIRED` |
| anything else | `INTERNAL_ERROR`, message `"An unexpected error occurred"` |

## DAL

- Every DAL function accepts `tenantId` explicitly. Never from a global.
- Typed errors from `src/lib/dal/errors.ts` (`NotFoundError`, `ValidationError`, `ForbiddenOperationError`, `DuplicateCodeError`); never `null` for an error condition.
- Soft-delete filters (`is_active = true`, `notArchived`) apply by default; include-inactive variants are opt-in.

## Auth invariants

- `tenantId` comes from the guard's `AuthContext` (`requireOperator` / `requireAdmin` / `requireMaster`), which reads the Better Auth session and re-checks membership. Never from client input, URL or headers, except the external API (`getTenantFromHeader`, `TODO: API_AUTH`), which is refused outright in production. The claim itself is server-only (#1).
- Guards throw; call sites do not check a return value.
- Holder UUIDs are never exposed to the client; the public identifier is `code`, unique per `(tenant_id, code)`.

## Field value storage

| Field type | Column |
| --- | --- |
| `text` | `value_text` |
| `number` | `value_number` |
| `boolean` | `value_boolean` |
| `date` | `value_date` |
| `photo` | `value_text`: the storage **object key**, never a URL |
| `select` | `value_text` for one option, `value_json` (`string[]`) for several |

Write with `mapValueToColumn(fieldType, value)`, read with `extractValue(row, fieldType)`. Never touch the typed columns directly.

`useHolderForm` validates when `validate()` is called: on submit, not on blur; a field's error clears on `setValue`. The holder-type wizard's edit mode maps DB ids onto `tempId` (`modules/holder-types.md`).

## Texts

User-facing strings live in constants or message objects (`TEXT.X`), never inline in JSX. i18n itself is not implemented.

## UI primitives and colour

Rules are constraints #16–#20. How to apply them:

- Primitives from `@/components/ui/*`; add with `pnpm dlx shadcn@latest add <name>`.
- Class strings via `cn()` from `@/lib/utils`; `clsx` / `tailwind-merge` are imported nowhere else. `cva` for variants.
- Colour: Tailwind utilities (`bg-primary`, `text-muted-foreground`, `border-state-warning-border`) or `var(--state-denied-icon)`, `var(--surface-2)`. Missing token → add it to Layer 2 in `src/app/globals.css` first. Every state = colour + icon + label.
- `.dark` overrides the semantic layer; `[data-brand]` rewrites `--brand-*`, which `--primary`, `--accent` and `--ring` follow. Components never branch on theme or brand.
- Inline `style={{…}}` only for dynamic values with no token (Konva positions, computed transforms).

## Forbidden

Hard-deleting `field_definitions`; changing `field_type` with values present; reading `tenantId` from headers or body outside the external API; a new auth flow bypassing the Better Auth session; giving `src/proxy.ts` any authorisation role without an ADR; re-implementing a shadcn primitive; `#hex` / `oklch()` in components; `--state-*` used decoratively; `--color-*` in new code.
