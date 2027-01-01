#!/usr/bin/env bash
# One-time setup of the nightly backup. Run it yourself, in your own terminal:
#
#   ./infra/backup/setup.sh
#
# It creates, in this order:
#   1. the encryption key pair      → a file on this computer
#   2. the read-only database role  → production (Neon)
#   3. the private bucket and role  → AWS, from backup-bucket.yaml
#   4. the environment and secrets  → GitHub
#
# Safe to run again: it keeps the existing key, stack and environment, and only
# replaces the database password and the secrets that depend on it.
# It does not merge anything and does not switch the nightly schedule on.
#
# Secrets go from one command to the next through stdin or the environment.
# They are never printed.
#
# Requires: docker (running), gh and aws (both signed in), age, openssl and
# .env.prod. AWS_PROFILE selects the AWS profile, which needs permission to
# create CloudFormation stacks, buckets and IAM roles.
set -euo pipefail

cd "$(dirname "$0")/../.."

REPO="manuelcubillo/acs_webapp"
ENVIRONMENT="production-backup" # also named in backup-bucket.yaml
STACK="acs-nightly-backup"
ENV_FILE="${BACKUP_ENV_FILE:-.env.prod}"
KEY_FILE="${BACKUP_KEY_FILE:-$HOME/acs-backup-key.txt}"
PG_IMAGE="${PG_IMAGE:-postgres:15-alpine}"

umask 077

fail() {
  echo "Error: $*" >&2
  exit 1
}

# Reads one key from the env file without sourcing it, trimming quotes and
# blanks (same approach as scripts/push-photos-to-bucket.sh).
envget() {
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1 | tr -d '"'"'"'\r' \
    | sed 's/^[[:space:]]*//; s/[[:space:]]*$//'
}

# Runs psql in a container against the URL given as the first argument.
run_psql() {
  local url="$1"
  shift
  TARGET_URL="$url" docker run --rm -i -e TARGET_URL "$PG_IMAGE" \
    sh -c 'exec psql "$TARGET_URL" -v ON_ERROR_STOP=1 -q "$@"' psql "$@"
}

# ── Checks: nothing is created until all of them pass ────────────────────────
for tool in docker gh aws age age-keygen openssl; do
  command -v "$tool" >/dev/null || fail "$tool is not installed (age: brew install age)."
done
docker info >/dev/null 2>&1 || fail "Docker is not running."
gh auth status >/dev/null 2>&1 || fail "gh is not signed in. Run: gh auth login"
[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE not found."

OWNER_URL="$(envget DATABASE_URL_UNPOOLED)"
REGION="${BACKUP_AWS_REGION:-$(envget S3_REGION)}"
[[ -n "$OWNER_URL" ]] || fail "DATABASE_URL_UNPOOLED is empty in $ENV_FILE."
[[ -n "$REGION" ]] || fail "S3_REGION is empty in $ENV_FILE. Set BACKUP_AWS_REGION."
AWS_IDENTITY="$(aws sts get-caller-identity --query Arn --output text)" \
  || fail "aws is not signed in. Choose a profile with AWS_PROFILE=<name>."

cat <<SUMMARY

  Encryption key   $KEY_FILE
  Database         creates the read-only role backup_reader in PRODUCTION
  AWS              stack $STACK in $REGION
                   as $AWS_IDENTITY
  GitHub           environment $ENVIRONMENT and 5 secrets in $REPO

SUMMARY
read -r -p "Type 'yes' to continue: " reply
[[ "$reply" == "yes" ]] || fail "cancelled, nothing was created."

# ── 1. Encryption key ────────────────────────────────────────────────────────
# An existing key is always kept: replacing it would strand older backups.
if [[ ! -f "$KEY_FILE" ]]; then
  age-keygen -o "$KEY_FILE" 2>/dev/null
fi
RECIPIENT="$(age-keygen -y "$KEY_FILE")"
echo "✓ Encryption key"

# ── 2. Database role ─────────────────────────────────────────────────────────
# Neon rejects weak passwords; skip the rare random value that repeats a
# character three times in a row.
while :; do
  PASSWORD="$(openssl rand -hex 24)"
  grep -q '\(.\)\1\1' <<<"$PASSWORD" || break
done
{
  printf "\\\\set password '%s'\n" "$PASSWORD"
  cat infra/backup/create-backup-role.sql
} | run_psql "$OWNER_URL"

READER_URL="$(printf '%s' "$OWNER_URL" | sed "s|//[^@]*@|//backup_reader:$PASSWORD@|")"
[[ "$(run_psql "$READER_URL" -tAc 'SELECT EXISTS (SELECT 1 FROM tenants)' </dev/null)" == "t" ]] \
  || fail "the new role cannot read production."
echo "✓ Read-only database role"

# ── 3. AWS ───────────────────────────────────────────────────────────────────
PARAMETERS=()
if ! aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" >/dev/null 2>&1; then
  # First run only. An account can hold a single GitHub identity provider, so
  # reuse one that is already there. Later runs keep the stack's own answer.
  CREATE_PROVIDER=true
  PROVIDERS="$(aws iam list-open-id-connect-providers --output text)"
  if grep -q 'token.actions.githubusercontent.com' <<<"$PROVIDERS"; then
    CREATE_PROVIDER=false
  fi
  PARAMETERS=(--parameter-overrides "CreateGitHubOidcProvider=$CREATE_PROVIDER")
fi
# The ${a[@]+...} form keeps macOS's bash 3.2 from failing on an empty array.
aws cloudformation deploy --region "$REGION" --stack-name "$STACK" \
  --template-file infra/backup/backup-bucket.yaml \
  --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset \
  ${PARAMETERS[@]+"${PARAMETERS[@]}"} >/dev/null

# Prints one output of the stack.
stack_output() {
  aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK" \
    --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text
}
BUCKET="$(stack_output BucketName)"
ROLE_ARN="$(stack_output RoleArn)"
[[ -n "$BUCKET" && -n "$ROLE_ARN" ]] || fail "the AWS stack returned no outputs."
echo "✓ Private bucket and write-only role"

# ── 4. GitHub ────────────────────────────────────────────────────────────────
# Only runs on `main` may read the secrets.
echo '{"deployment_branch_policy":{"protected_branches":false,"custom_branch_policies":true}}' \
  | gh api -X PUT "repos/$REPO/environments/$ENVIRONMENT" --input - >/dev/null
POLICIES="$(gh api "repos/$REPO/environments/$ENVIRONMENT/deployment-branch-policies" \
  --jq '.branch_policies[].name')"
if ! grep -qx main <<<"$POLICIES"; then
  gh api -X POST "repos/$REPO/environments/$ENVIRONMENT/deployment-branch-policies" \
    -f name=main >/dev/null
fi

# gh reads the value from stdin when --body is absent.
put_secret() {
  printf '%s' "$2" | gh secret set "$1" --env "$ENVIRONMENT" --repo "$REPO" >/dev/null
}
put_secret BACKUP_DATABASE_URL "$READER_URL"
put_secret BACKUP_AGE_RECIPIENT "$RECIPIENT"
put_secret BACKUP_S3_BUCKET "$BUCKET"
put_secret BACKUP_AWS_ROLE_ARN "$ROLE_ARN"
put_secret BACKUP_AWS_REGION "$REGION"
echo "✓ GitHub environment and secrets"

cat <<DONE

Done. Now save the whole content of this file in your password manager and then
delete it. Without it, no backup can ever be opened:

  $KEY_FILE

DONE
