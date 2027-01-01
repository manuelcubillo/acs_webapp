#!/usr/bin/env bash
# docs-check.sh — drift checker for the context documentation in docs/context/.
#
# Exact conditions FAIL, heuristics WARN. A hook that fails on false positives
# gets bypassed with --no-verify, and then nothing is checked — so a check is a
# FAIL only when the condition it tests cannot be a false positive.
#
# Usage: scripts/docs-check.sh [--root DIR] [--base REF] [--since | --update-baseline | --self-test]
#
#   (default)          run checks C1–C13; exit 1 when any FAIL, else 0
#   --since            list key files changed since each doc's `**Last verified**` stamp; exit 0
#   --update-baseline  lower size-ratchet entries that the docs now undercut; exit 0
#   --self-test        run the checker against a generated fixture tree
#   --root DIR         tree to check (default: the enclosing git work tree)
#   --base REF         base for C11 (default: @{upstream} when it resolves, else C11 is skipped)
#
# Exit 2 on a usage error or when <root>/docs/context is missing.
#
# Data files, read from <root>/scripts/ (a missing file counts as empty):
#   docs-check.baseline        <path><TAB><max bytes>   size ratchet for C3 / C4
#   docs-check.runtime-values  one fixed string per line  C10
#   docs-check.ignore          <module><TAB><ident><TAB><reason>  C2 exceptions
#
# Portable to macOS /bin/bash 3.2 and Linux bash 5: no associative arrays, no
# mapfile/readarray, no ${v,,}, no grep -P, no sed -i.

set -u

# ADRs dated before this are immutable history; C9 never checks them.
ADR_ENFORCE_FROM="2026-09-19"
# Byte cap for a module that has no baseline entry (C3).
MODULE_SIZE_CAP=14288
# Byte cap for the body of an ADR's Decision section (C9).
ADR_DECISION_MAX=1024

# Byte semantics everywhere: awk length(), grep and bash patterns work on bytes.
LC_ALL=C
export LC_ALL

TAB=$(printf '\t')
FOUNDATION_KEY="docs/context/foundation/*"
INDEX="docs/context/INDEX.md"
OPEN="docs/context/OPEN.md"

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)
SCRIPT="$SCRIPT_DIR/$(basename "$0")"

usage() {
  echo "usage: docs-check.sh [--root DIR] [--base REF] [--since | --update-baseline | --self-test]" >&2
  exit 2
}

# ---------------------------------------------------------------------------
# Arguments
# ---------------------------------------------------------------------------

ROOT=""
BASE=""
MODE="check"

set_mode() {
  if [ "$MODE" != "check" ]; then
    echo "docs-check: --since, --update-baseline and --self-test are mutually exclusive" >&2
    usage
  fi
  MODE=$1
}

while [ $# -gt 0 ]; do
  case $1 in
    --root) [ $# -ge 2 ] || usage; ROOT=$2; shift 2 ;;
    --root=*) ROOT=${1#--root=}; shift ;;
    --base) [ $# -ge 2 ] || usage; BASE=$2; shift 2 ;;
    --base=*) BASE=${1#--base=}; shift ;;
    --since) set_mode since; shift ;;
    --update-baseline) set_mode update; shift ;;
    --self-test) set_mode selftest; shift ;;
    -h|--help)
      echo "usage: docs-check.sh [--root DIR] [--base REF] [--since | --update-baseline | --self-test]"
      exit 0 ;;
    *) echo "docs-check: unknown argument: $1" >&2; usage ;;
  esac
done

WORK=$(mktemp -d 2>/dev/null || mktemp -d -t docs-check) || {
  echo "docs-check: cannot create a temporary directory" >&2
  exit 2
}
trap 'rm -rf "$WORK"' EXIT
trap 'exit 130' INT TERM

# ---------------------------------------------------------------------------
# Output
# ---------------------------------------------------------------------------

NFAIL=0
NWARN=0

# emit LEVEL CHECK LOCATION MESSAGE
emit() {
  printf '%s %s %s %s\n' "$1" "$2" "$3" "$4"
  case $1 in
    FAIL) NFAIL=$((NFAIL + 1)) ;;
    WARN) NWARN=$((NWARN + 1)) ;;
  esac
}

summary() {
  printf 'docs-check: %d fail, %d warn\n' "$NFAIL" "$NWARN"
}

# ---------------------------------------------------------------------------
# Shared helpers
# ---------------------------------------------------------------------------

# Backticked-token extraction, prepended to the awk programs that need it.
# toks(s) fills T[1..n] with the non-empty `…` spans of s and returns n.
AWK_TOKENS='
function toks(s,    n, i, j) {
  n = 0
  while ((i = index(s, "`")) > 0) {
    s = substr(s, i + 1)
    j = index(s, "`")
    if (j == 0) break
    if (j > 1) { n++; T[n] = substr(s, 1, j - 1) }
    s = substr(s, j + 1)
  }
  return n
}
'

# Byte size of a root-relative file.
fsize() {
  wc -c < "$ROOT/$1" | tr -d ' '
}

# Sum of the FOUNDATION file sizes.
foundation_total() {
  _total=0
  while read -r _f <&5; do
    _s=$(fsize "$_f")
    _total=$((_total + _s))
  done 5< "$WORK/foundation"
  echo "$_total"
}

# Limit recorded in the baseline for a path; prints nothing when absent or malformed.
baseline_get() {
  awk -F "$TAB" -v p="$1" '
    $1 == p { v = $2; gsub(/[[:space:]]/, "", v) }
    END { if (v ~ /^[0-9]+$/) print v }
  ' "$WORK/baseline"
}

# True when a token holds a character that marks it as a pattern, not a path.
has_forbidden() {
  case $1 in
    *'<'*|*'>'*|*'*'*|*'…'*|*'{'*|*'}'*|*'|'*|*'('*|*' '*) return 0 ;;
  esac
  return 1
}

# c1_candidate POSITION TOKEN — the C1 path-candidate rule.
c1_candidate() {
  if [ "$1" != 1 ]; then
    case $2 in
      src/*|scripts/*|infra/*|drizzle/*|docs/*|public/*) ;;
      *) return 1 ;;
    esac
  fi
  case $2 in */*|*.*) ;; *) return 1 ;; esac
  has_forbidden "$2" && return 1
  case $2 in @*|-*|/*) return 1 ;; esac
  return 0
}

# c2_ident WORD — identifier-shaped, >= 4 chars, not a plain lowercase word.
c2_ident() {
  case $1 in ''|[!A-Za-z_]*|*[!A-Za-z0-9_]*) return 1 ;; esac
  [ ${#1} -ge 4 ] || return 1
  case $1 in *[A-Z0-9_]*) return 0 ;; esac
  return 1
}

# Tokens on the `- ` bullets of a module's `## Key files` section:
# <line><TAB><position on the line><TAB><token>.
keyfile_tokens() {
  awk "$AWK_TOKENS"'
    /^## Key files/ { kf = 1; next }
    /^## / { kf = 0 }
    kf && /^- / { n = toks($0); for (k = 1; k <= n; k++) print NR "\t" k "\t" T[k] }
  ' "$ROOT/$1"
}

# Decision sections of an ADR. Per body line: B<TAB><line><TAB><text>; per
# section: S<TAB><heading line><TAB><body bytes>. A section runs from a
# `## Decision` / `### Decision` heading to the next h1–h3 heading; trailing
# blank lines are dropped before counting.
decision_sections() {
  awk '
    function flush(    i, bytes) {
      if (!ins) return
      while (nb > 0 && L[nb] ~ /^[[:space:]]*$/) nb--
      bytes = 0
      for (i = 1; i <= nb; i++) { bytes += length(L[i]) + 1; print "B\t" LN[i] "\t" L[i] }
      print "S\t" hl "\t" bytes
      ins = 0; nb = 0
    }
    /^(#|##|###) / {
      flush()
      if ($0 ~ /^(##|###) Decision[[:space:]]*$/) { ins = 1; hl = NR; nb = 0 }
      next
    }
    ins { nb++; L[nb] = $0; LN[nb] = NR }
    END { flush() }
  ' "$ROOT/$1"
}

# Non-comment, non-blank lines of a data file in <root>/scripts/.
data_lines() {
  [ -f "$ROOT/scripts/$1" ] || return 0
  awk '
    { sub(/\r$/, "") }
    /^[[:space:]]*#/ { next }
    /^[[:space:]]*$/ { next }
    { print }
  ' "$ROOT/scripts/$1"
}

# ---------------------------------------------------------------------------
# Self-test (runs before any root is resolved: it builds its own)
# ---------------------------------------------------------------------------

ST_OUT=""
ST_CODE=0

st_fail() {
  echo "self-test: FAILED — $1"
  printf '%s\n' "$ST_OUT" | sed 's/^/  | /'
  exit 1
}

# st_expect NAME FIXTURE EXIT_CODE ERE — run the checker on FIXTURE and assert
# its exit code and that one output line matches ERE.
st_expect() {
  ST_OUT=$("$BASH" "$SCRIPT" --root "$2" 2>&1)
  ST_CODE=$?
  [ "$ST_CODE" = "$3" ] || st_fail "$1: exit $ST_CODE, expected $3"
  printf '%s\n' "$ST_OUT" | grep -qE "$4" || st_fail "$1: no output line matching /$4/"
}

# A fixture that passes every check with no warnings.
st_make_clean() {
  _d=$1
  mkdir -p "$_d/docs/context/foundation" "$_d/docs/context/modules" \
    "$_d/docs/context/decisions" "$_d/scripts" "$_d/src/lib"

  printf '%s\n' \
    '# Context Index' '' \
    '| Task keyword | Modules to read |' \
    '| --- | --- |' \
    '| Alpha work | `alpha` (primary) |' \
    '| Beta work | `alpha`, `docs/ENVIRONMENTS.md` |' \
    > "$_d/docs/context/INDEX.md"
  printf '# Environments\n' > "$_d/docs/ENVIRONMENTS.md"

  printf '%s\n' \
    '# 00 · Overview' '' \
    '**Last verified**: 2026-09-19 @ 0000000' '' \
    'The entry point is `src/alpha.ts`.' \
    > "$_d/docs/context/foundation/00-overview.md"

  printf '%s\n' \
    '# Module: alpha' '' \
    '## Responsibility' '' \
    'Alpha things. See `src/lib/`.' '' \
    '## Key files' '' \
    '- `src/alpha.ts` — `alphaThing`, `ALPHA_LIMIT`, `buildAlpha()`, plain words like `select`.' \
    '- `src/lib/` — helpers; `betaHelper` lives here.' \
    '' '## Recent changes' '' \
    '- 2026-09-19 — created.' \
    > "$_d/docs/context/modules/alpha.md"

  printf '%s\n' \
    'export const alphaThing = 1;' \
    'export const ALPHA_LIMIT = 2;' \
    'export function buildAlpha() { return alphaThing; }' \
    > "$_d/src/alpha.ts"
  printf 'export const betaHelper = 3;\n' > "$_d/src/lib/beta.ts"

  printf '%s\n' \
    '# ADR: ok' '' '## Decision' '' 'A short decision.' '' \
    '## Consequences' '' '- None.' \
    > "$_d/docs/context/decisions/2026-09-20-ok.md"
  # Before ADR_ENFORCE_FROM: an oversized Decision is history, never checked.
  { printf '# ADR: old\n\n## Decision\n\n'; st_filler $((ADR_DECISION_MAX + 1)); } \
    > "$_d/docs/context/decisions/2026-01-01-old.md"

  printf '%s\n' '# Open items' '' '- [ ] 2026-09-19 · tooling · a dated item' \
    > "$_d/docs/context/OPEN.md"

  printf '# fixture baseline\n%s\t%s\n' "$FOUNDATION_KEY" 100000 \
    > "$_d/scripts/docs-check.baseline"
  printf '# fixture runtime values\nacs-img\n' > "$_d/scripts/docs-check.runtime-values"
  printf '# fixture ignore list\n' > "$_d/scripts/docs-check.ignore"
}

# st_filler BYTES — exactly BYTES bytes of `x` lines, 100 bytes per line.
st_filler() {
  awk -v n="$1" 'BEGIN {
    while (n > 0) {
      w = (n > 100) ? 100 : n
      s = ""
      while (length(s) < w - 1) s = s "x"
      print s
      n -= w
    }
  }'
}

# st_variant NAME — a copy of the clean fixture; prints its path.
st_variant() {
  cp -R "$WORK/fx/clean" "$WORK/fx/$1"
  echo "$WORK/fx/$1"
}

run_selftest() {
  mkdir -p "$WORK/fx"
  st_make_clean "$WORK/fx/clean"

  _v=$(st_variant c1)
  printf '%s\n' '# Module: beta' '' '## Key files' '' '- `src/missing.ts` — gone.' \
    > "$_v/docs/context/modules/beta.md"
  st_expect "C1 missing key-file path" "$_v" 1 '^FAIL C1 docs/context/modules/beta\.md:5 '

  _v=$(st_variant c3)
  # One byte over the cap, derived from it: the fixture follows MODULE_SIZE_CAP
  # instead of restating it. The header '# Module: big\n\n' is 15 bytes.
  _c3=$((MODULE_SIZE_CAP + 1))
  { printf '# Module: big\n\n'; st_filler $((_c3 - 15)); } > "$_v/docs/context/modules/big.md"
  [ "$(wc -c < "$_v/docs/context/modules/big.md" | tr -d ' ')" = "$_c3" ] \
    || st_fail "C3 fixture is not $_c3 bytes"
  st_expect "C3 oversized module" "$_v" 1 \
    "^FAIL C3 docs/context/modules/big\.md size $_c3 > limit $MODULE_SIZE_CAP\$"

  _v=$(st_variant c5)
  printf '| ADR routing | `alpha`, `decisions/x.md` |\n' >> "$_v/docs/context/INDEX.md"
  st_expect "C5 INDEX routes to an ADR" "$_v" 1 '^FAIL C5 docs/context/INDEX\.md:7 '

  _v=$(st_variant c6)
  printf '| Missing | `nosuchmodule` |\n' >> "$_v/docs/context/INDEX.md"
  st_expect "C6 INDEX names a missing module" "$_v" 1 '^FAIL C6 docs/context/INDEX\.md:7 .*nosuchmodule'

  _v=$(st_variant c7)
  printf '%s\n' '# Module: todo' '' '## Open TODOs' '' 'Nothing yet.' \
    > "$_v/docs/context/modules/todo.md"
  st_expect "C7 open-items section in a module" "$_v" 1 '^FAIL C7 docs/context/modules/todo\.md:3 '

  _v=$(st_variant c8)
  printf -- '- [ ] no date\n' >> "$_v/docs/context/OPEN.md"
  st_expect "C8 undated OPEN.md item" "$_v" 1 '^FAIL C8 docs/context/OPEN\.md:4 '

  _v=$(st_variant c9)
  _c9=$((ADR_DECISION_MAX + 1))
  { printf '# ADR: x\n\n## Decision\n'; st_filler "$_c9"; printf '\n## Consequences\n\n- None.\n'; } \
    > "$_v/docs/context/decisions/2026-09-20-x.md"
  st_expect "C9 oversized Decision section" "$_v" 1 \
    "^FAIL C9 docs/context/decisions/2026-09-20-x\.md:3 .*$_c9"

  _v=$(st_variant c10)
  printf '%s\n' '# Module: region' '' 'The bucket lives in eu-west-1.' \
    > "$_v/docs/context/modules/region.md"
  st_expect "C10 runtime value in a module" "$_v" 0 '^WARN C10 docs/context/modules/region\.md:3 '

  st_expect "clean fixture" "$WORK/fx/clean" 0 '^docs-check: 0 fail, 0 warn$'

  echo "self-test: ok"
  exit 0
}

if [ "$MODE" = "selftest" ]; then
  run_selftest
fi

# ---------------------------------------------------------------------------
# Root and file sets
# ---------------------------------------------------------------------------

if [ -z "$ROOT" ]; then
  ROOT=$(git rev-parse --show-toplevel 2>/dev/null) || ROOT=""
fi
if [ -z "$ROOT" ] || [ ! -d "$ROOT/docs/context" ]; then
  echo "docs-check: ${ROOT:-<no git work tree>}/docs/context not found" >&2
  exit 2
fi
ROOT=$(cd "$ROOT" && pwd -P)

if [ -n "$BASE" ] && ! git -C "$ROOT" rev-parse -q --verify "$BASE^{commit}" > /dev/null 2>&1; then
  echo "docs-check: --base $BASE is not a commit" >&2
  exit 2
fi

# list_glob 'PATTERN' — root-relative paths of the existing files matching a
# root-relative glob, sorted. The pattern is expanded inside the root.
list_glob() {
  (
    cd "$ROOT" || exit 0
    for _g in $1; do
      [ -f "$_g" ] && echo "$_g"
    done
  )
}

list_glob 'docs/context/modules/*.md' > "$WORK/modules"
list_glob 'docs/context/foundation/*.md' > "$WORK/foundation"
list_glob 'docs/context/decisions/[0-9]*.md' > "$WORK/adrs"
{
  list_glob CLAUDE.md
  list_glob "$INDEX"
  cat "$WORK/foundation" "$WORK/modules"
  list_glob "$OPEN"
  list_glob docs/context/UPDATE-PROTOCOL.md
} > "$WORK/prose"

data_lines docs-check.baseline > "$WORK/baseline"
data_lines docs-check.runtime-values \
  | sed -E 's/[[:space:]]+#.*$//; s/[[:space:]]+$//' \
  | grep -v '^$' > "$WORK/runtime-values"
data_lines docs-check.ignore \
  | awk -F "$TAB" 'NF >= 2 { print $1 "\t" $2 }' > "$WORK/ignore"

printf '%s\n' \
  '[a-z0-9-]+\.neon\.tech' \
  '[a-z0-9-]+\.r2\.cloudflarestorage\.com' \
  '[a-z0-9.-]*\.amazonaws\.com' \
  'STORAGE_DRIVER=[a-z0-9]+' \
  '(us|eu|ap|sa|ca|me|af|il)-(north|south|east|west|central|northeast|northwest|southeast|southwest)-[0-9]' \
  > "$WORK/runtime-regexes"

# ---------------------------------------------------------------------------
# --since
# ---------------------------------------------------------------------------

# Paths --since watches for a doc: a module's existing C1 candidates, or a
# foundation file's existing backticked src/… and scripts/… tokens.
since_paths() {
  case $1 in
    docs/context/modules/*)
      keyfile_tokens "$1" > "$WORK/since-tokens"
      while IFS="$TAB" read -r _ln _k _tok <&5; do
        c1_candidate "$_k" "$_tok" || continue
        _p=${_tok%/}
        [ -e "$ROOT/$_p" ] && echo "$_p"
      done 5< "$WORK/since-tokens"
      ;;
    *)
      awk "$AWK_TOKENS"'{ n = toks($0); for (k = 1; k <= n; k++) print T[k] }' "$ROOT/$1" \
        > "$WORK/since-tokens"
      while IFS= read -r _tok <&5; do
        case $_tok in src/*|scripts/*) ;; *) continue ;; esac
        _p=${_tok%/}
        [ -e "$ROOT/$_p" ] && echo "$_p"
      done 5< "$WORK/since-tokens"
      ;;
  esac | sort -u
}

run_since() {
  cat "$WORK/modules" "$WORK/foundation" > "$WORK/since-files"
  while read -r f <&3; do
    stamp=$(awk 'NR <= 5' "$ROOT/$f" \
      | sed -nE 's/.*\*\*Last verified\*\*: ([0-9]{4}-[0-9]{2}-[0-9]{2}) @ ([0-9a-f]{7,40})([^0-9a-f].*)?$/\1 \2/p' \
      | sed -n '1p')
    if [ -z "$stamp" ]; then
      echo "INFO since $f: unverified"
    else
      date=${stamp% *}
      sha=${stamp#* }
      if git -C "$ROOT" cat-file -e "$sha^{commit}" 2>/dev/null; then
        since_paths "$f" > "$WORK/since-paths"
        : > "$WORK/since-changed"
        if [ -s "$WORK/since-paths" ]; then
          # One argument per path; literal pathspecs so `[code]` is not a glob.
          set --
          while IFS= read -r _p <&5; do set -- "$@" "$_p"; done 5< "$WORK/since-paths"
          git --literal-pathspecs -C "$ROOT" log --format= --name-only "$sha..HEAD" -- "$@" \
            | grep -v '^$' | sort -u > "$WORK/since-changed"
        fi
        n=$(wc -l < "$WORK/since-changed" | tr -d ' ')
        echo "INFO since $f: $n key files changed since $date ($sha)"
        sed 's/^/  /' "$WORK/since-changed"
      else
        echo "INFO since $f: stamp sha not found"
      fi
    fi
    last=$(git -C "$ROOT" log -1 --format=%ad --date=short -- "$f" 2>/dev/null)
    echo "INFO last-commit $f ${last:-none}"
  done 3< "$WORK/since-files"
}

if [ "$MODE" = "since" ]; then
  run_since
  summary
  exit 0
fi

# ---------------------------------------------------------------------------
# --update-baseline
# ---------------------------------------------------------------------------

run_update_baseline() {
  file="$ROOT/scripts/docs-check.baseline"
  [ -f "$file" ] || return 0
  new="$WORK/baseline.new"
  : > "$new"
  changed=0
  while IFS= read -r line || [ -n "$line" ]; do
    trimmed=${line#"${line%%[![:space:]]*}"}
    path=${line%%"$TAB"*}
    old=${line#*"$TAB"}
    old=${old//[[:space:]]/}
    cur=""
    case $trimmed in
      ''|'#'*) ;;
      *)
        if [ "$path" != "$line" ] && [ -n "$old" ] && [ -z "${old//[0-9]/}" ]; then
          if [ "$path" = "$FOUNDATION_KEY" ]; then
            cur=$(foundation_total)
          elif [ -f "$ROOT/$path" ]; then
            cur=$(fsize "$path")
          fi
        fi
        ;;
    esac
    if [ -n "$cur" ] && [ "$cur" -lt "$old" ]; then
      printf '%s\t%s\n' "$path" "$cur" >> "$new"
      echo "INFO baseline $path $old -> $cur"
      changed=1
    else
      printf '%s\n' "$line" >> "$new"
    fi
  done < "$file"
  if [ "$changed" = 1 ]; then
    mv "$new" "$file" && chmod 644 "$file"
  fi
}

if [ "$MODE" = "update" ]; then
  run_update_baseline
  summary
  exit 0
fi

# ---------------------------------------------------------------------------
# Checks
# ---------------------------------------------------------------------------

# C1 KEYFILE_PATH (FAIL): a Key-files path candidate must exist.
check_c1() {
  while read -r mod <&3; do
    keyfile_tokens "$mod" > "$WORK/kt"
    while IFS="$TAB" read -r ln k tok <&4; do
      c1_candidate "$k" "$tok" || continue
      [ -e "$ROOT/${tok%/}" ] || emit FAIL C1 "$mod:$ln" "path not found: $tok"
    done 4< "$WORK/kt"
  done 3< "$WORK/modules"
}

# C2 KEYFILE_IDENT (WARN): identifiers on a Key-files line should occur in the
# file or directory its first token names.
check_c2() {
  while read -r mod <&3; do
    keyfile_tokens "$mod" > "$WORK/kt"
    target=""
    seen=""
    while IFS="$TAB" read -r ln k tok <&4; do
      if [ "$k" = 1 ]; then
        target=${tok%/}
        seen=""
        case $target in ''|.|..) target="" ;; esac
        [ -n "$target" ] && [ -e "$ROOT/$target" ] || target=""
        continue
      fi
      [ -n "$target" ] || continue
      id=${tok%%"("*}
      c2_ident "$id" || continue
      case " $seen " in *" $id "*) continue ;; esac
      seen="$seen $id"
      if [ -d "$ROOT/$target" ]; then
        grep -rqF -- "$id" "$ROOT/$target" && continue
      else
        grep -qF -- "$id" "$ROOT/$target" && continue
      fi
      grep -qxF -- "$mod$TAB$id" "$WORK/ignore" && continue
      emit WARN C2 "$mod:$ln" "$id not found in $target"
    done 4< "$WORK/kt"
  done 3< "$WORK/modules"
}

# C3 MODULE_SIZE (FAIL): module bytes <= baseline entry, else MODULE_SIZE_CAP.
check_c3() {
  while read -r mod <&3; do
    size=$(fsize "$mod")
    limit=$(baseline_get "$mod")
    [ -n "$limit" ] || limit=$MODULE_SIZE_CAP
    [ "$size" -le "$limit" ] || emit FAIL C3 "$mod" "size $size > limit $limit"
  done 3< "$WORK/modules"
}

# C4 FOUNDATION_SIZE (FAIL): total foundation bytes <= its baseline entry.
check_c4() {
  total=$(foundation_total)
  limit=$(baseline_get "$FOUNDATION_KEY")
  if [ -z "$limit" ]; then
    emit WARN C4 "$FOUNDATION_KEY" "no baseline entry (size $total)"
  elif [ "$total" -gt "$limit" ]; then
    emit FAIL C4 "$FOUNDATION_KEY" "size $total > limit $limit"
  fi
}

# C5 INDEX_ROUTES_TO_ADR (FAIL): the INDEX routes to modules, never to ADRs.
check_c5() {
  [ -f "$ROOT/$INDEX" ] || return 0
  awk 'index($0, "decisions/") { print NR }' "$ROOT/$INDEX" > "$WORK/c5"
  while read -r ln <&3; do
    emit FAIL C5 "$INDEX:$ln" "routes to an ADR"
  done 3< "$WORK/c5"
}

# C6 INDEX_TARGET_EXISTS (FAIL): every target named in a routing cell exists.
check_c6() {
  [ -f "$ROOT/$INDEX" ] || return 0
  awk "$AWK_TOKENS"'
    { sub(/\r$/, "") }
    !/^\|/ { intable = 0; next }
    !intable { intable = 1; next }
    /^\|[-:| \t]*$/ { next }
    {
      n = split($0, C, "|")
      cell = ""
      for (i = n; i >= 1; i--) {
        c = C[i]
        gsub(/^[ \t]+|[ \t]+$/, "", c)
        if (c != "") { cell = c; break }
      }
      gsub(/\([^)]*\)/, "", cell)
      m = toks(cell)
      for (k = 1; k <= m; k++) if (index(T[k], "<") == 0) print NR "\t" T[k]
    }
  ' "$ROOT/$INDEX" > "$WORK/c6"
  while IFS="$TAB" read -r ln tok <&3; do
    case $tok in
      docs/*) p=$tok ;;
      */*) p="docs/context/$tok" ;;
      *) p="docs/context/modules/$tok.md" ;;
    esac
    [ -e "$ROOT/$p" ] || emit FAIL C6 "$INDEX:$ln" "target not found: $p"
  done 3< "$WORK/c6"
}

# C7 MODULE_OPEN_ITEMS (FAIL): open items live in OPEN.md, not in modules.
check_c7() {
  while read -r mod <&3; do
    awk '
      /^## Open TODOs/ || /^## Future considerations/ || /^[[:space:]]*- \[[ xX]\]/ {
        sub(/^[[:space:]]+/, "")
        print NR "\t" $0
      }
    ' "$ROOT/$mod" > "$WORK/c7"
    while IFS="$TAB" read -r ln text <&4; do
      emit FAIL C7 "$mod:$ln" "open item in a module (belongs in OPEN.md): $text"
    done 4< "$WORK/c7"
  done 3< "$WORK/modules"
}

# C8 OPEN_DATED (FAIL): every OPEN.md item is `- [ ] YYYY-MM-DD · …`.
check_c8() {
  [ -f "$ROOT/$OPEN" ] || return 0
  awk '
    /^- \[/ && !/^- \[[ x]\] [0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] · / { print NR "\t" $0 }
  ' "$ROOT/$OPEN" > "$WORK/c8"
  while IFS="$TAB" read -r ln text <&3; do
    emit FAIL C8 "$OPEN:$ln" "item is not '- [ ] YYYY-MM-DD · …': $text"
  done 3< "$WORK/c8"
}

# C9 ADR_DECISION_SIZE (FAIL): Decision sections of ADRs dated on or after
# ADR_ENFORCE_FROM stay within ADR_DECISION_MAX bytes.
check_c9() {
  while read -r adr <&3; do
    name=${adr##*/}
    d=${name:0:10}
    [[ "$d" < "$ADR_ENFORCE_FROM" ]] && continue
    decision_sections "$adr" | awk -F "$TAB" '$1 == "S" { print $2 "\t" $3 }' > "$WORK/c9"
    while IFS="$TAB" read -r ln bytes <&4; do
      [ "$bytes" -le "$ADR_DECISION_MAX" ] \
        || emit FAIL C9 "$adr:$ln" "Decision section $bytes bytes > $ADR_DECISION_MAX"
    done 4< "$WORK/c9"
  done 3< "$WORK/adrs"
}

# C10 RUNTIME_VALUE (WARN): runtime values belong in docs/ENVIRONMENTS.md only.
check_c10() {
  while read -r f <&3; do
    {
      [ -s "$WORK/runtime-values" ] && grep -noF -f "$WORK/runtime-values" "$ROOT/$f"
      grep -noE -f "$WORK/runtime-regexes" "$ROOT/$f"
    } | awk '{ i = index($0, ":"); print substr($0, 1, i - 1) "\t" substr($0, i + 1) }' \
      | sort -t "$TAB" -k1,1n -k2,2 -u \
      | awk -F "$TAB" '
          $1 != cur { if (cur != "") print cur "\t" vals; cur = $1; vals = $2; next }
          { vals = vals ", " $2 }
          END { if (cur != "") print cur "\t" vals }
        ' > "$WORK/c10"
    while IFS="$TAB" read -r ln vals <&4; do
      emit WARN C10 "$f:$ln" "runtime value (belongs in docs/ENVIRONMENTS.md): $vals"
    done 4< "$WORK/c10"
  done 3< "$WORK/prose"
}

# C11 ADR_NEGATIVE_SCOPE (WARN): negative claims in the Decision of an ADR
# changed on this branch get re-verified against the commit.
check_c11() {
  base=$BASE
  if [ -z "$base" ]; then
    git -C "$ROOT" rev-parse -q --verify '@{upstream}' > /dev/null 2>&1 || return 0
    base='@{upstream}'
  fi
  top=$(git -C "$ROOT" rev-parse --show-toplevel 2>/dev/null) || return 0
  [ "$(cd "$top" && pwd -P)" = "$ROOT" ] || return 0
  git -C "$ROOT" diff --name-only "$base...HEAD" -- docs/context/decisions/ \
    > "$WORK/c11-files" 2>/dev/null || return 0
  while read -r adr <&3; do
    case ${adr##*/} in [0-9]*.md) ;; *) continue ;; esac
    [ -f "$ROOT/$adr" ] || continue
    decision_sections "$adr" \
      | awk -F "$TAB" '$1 == "B" { print $2 "\t" $3 }' \
      | grep -iE "does not|doesn't|do not|stays|not a|no longer|never" > "$WORK/c11"
    while IFS="$TAB" read -r ln text <&4; do
      emit WARN C11 "$adr:$ln" "re-verify against the commit: $text"
    done 4< "$WORK/c11"
  done 3< "$WORK/c11-files"
}

# C12 HEADER (WARN): modules carry no hand-written date; foundation files
# carry a `**Last verified**` stamp.
check_c12() {
  while read -r mod <&3; do
    ln=$(awk 'NR <= 5 && index($0, "**Last updated**") { print NR; exit }' "$ROOT/$mod")
    [ -z "$ln" ] || emit WARN C12 "$mod:$ln" "**Last updated** header: the date comes from git (--since)"
  done 3< "$WORK/modules"
  while read -r f <&3; do
    awk 'NR <= 5 && index($0, "**Last verified**") { found = 1; exit } END { exit !found }' "$ROOT/$f" \
      || emit WARN C12 "$f" "no **Last verified** stamp in the first 5 lines"
  done 3< "$WORK/foundation"
}

# C13 PROSE_PATH (WARN): src/, scripts/ and infra/ paths named in prose exist.
check_c13() {
  while read -r f <&3; do
    case $f in docs/context/modules/*) ismod=1 ;; *) ismod=0 ;; esac
    awk -v ismod="$ismod" "$AWK_TOKENS"'
      ismod && /^## Key files/ { kf = 1; next }
      /^## / { kf = 0 }
      kf { next }
      { n = toks($0); for (k = 1; k <= n; k++) print NR "\t" T[k] }
    ' "$ROOT/$f" > "$WORK/c13"
    while IFS="$TAB" read -r ln tok <&4; do
      case $tok in src/*|scripts/*|infra/*) ;; *) continue ;; esac
      has_forbidden "$tok" && continue
      [ -e "$ROOT/${tok%/}" ] || emit WARN C13 "$f:$ln" "path not found: $tok"
    done 4< "$WORK/c13"
  done 3< "$WORK/prose"
}

check_c1
check_c2
check_c3
check_c4
check_c5
check_c6
check_c7
check_c8
check_c9
check_c10
check_c11
check_c12
check_c13

summary
[ "$NFAIL" -eq 0 ] || exit 1
exit 0
