#!/usr/bin/env bash
# Disposable CI runner only. Never run against a linked/hosted project.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
test "${GITHUB_REF:-}" = refs/heads/sector6-app-dev
ROOT="$GITHUB_WORKSPACE"
TMP="$(mktemp -d)"
PREFIX="s6-auth-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
DB="$PREFIX-db"; AUTH="$PREFIX-auth"; REST="$PREFIX-rest"; MAIL="$PREFIX-mail"; NET="$PREFIX-net"
trap 'docker rm -f -v "$MAIL" "$REST" "$AUTH" "$DB" >/dev/null 2>&1 || true; docker network rm "$NET" >/dev/null 2>&1 || true; rm -rf "$TMP"' EXIT
umask 077
# Official self-hosted release image versions, from upstream docker/docker-compose.yml
# at d417257154f57d6d78e86ee82af69e7cdc805803. No production configuration is used.
DB_IMAGE=supabase/postgres:17.6.1.136
AUTH_IMAGE=supabase/gotrue:v2.199.0
REST_IMAGE=postgrest/postgrest:v14.18
MAIL_IMAGE=axllent/mailpit:v1.35.0@sha256:e8e223dffcee725fc0e54371980e4c640a8994bcc38426a381f71988ef0749ec
for IMAGE in "$DB_IMAGE" "$AUTH_IMAGE" "$REST_IMAGE" "$MAIL_IMAGE"; do
  echo "Pulling $IMAGE"
  docker pull "$IMAGE" > "$TMP/pull.log" 2>&1 || { echo "Image download failed: $IMAGE"; exit 1; }
done
DB_PASSWORD="$(openssl rand -hex 24)"
PILOT_PASSWORD="$(openssl rand -hex 24)"
JWT_SECRET="$(openssl rand -hex 32)"
echo "::add-mask::$DB_PASSWORD"
echo "::add-mask::$PILOT_PASSWORD"
echo "::add-mask::$JWT_SECRET"
export DB_PASSWORD JWT_SECRET
docker network create "$NET" >/dev/null
docker run -d --name "$MAIL" --network "$NET" --network-alias mail -p 127.0.0.1:54325:8025 \
  -e MP_DISABLE_VERSION_CHECK=true "$MAIL_IMAGE" >/dev/null
docker run -d --name "$DB" --network "$NET" --network-alias db -p 127.0.0.1:54322:5432 \
  -e POSTGRES_PASSWORD="$DB_PASSWORD" -e POSTGRES_DB=postgres -e JWT_EXP=300 \
  "$DB_IMAGE" >/dev/null
wait_db() {
  for n in $(seq 1 90); do
    if docker exec "$DB" pg_isready -h 127.0.0.1 -U supabase_admin -d postgres >/dev/null 2>&1; then return 0; fi
    sleep 2
  done
  echo 'Database readiness failed'; docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' "$DB"; return 1
}
wait_db
# The official image initializes reserved roles and auth schema. Configure only this ephemeral instance.
docker exec -i -u postgres -e PGPASSWORD="$DB_PASSWORD" "$DB" psql -X -q -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -v pgpass="$DB_PASSWORD" <<'SQL'
alter role supabase_admin password :'pgpass';
alter role authenticator password :'pgpass';
alter role supabase_auth_admin password :'pgpass';
grant anon, authenticated to authenticator;
SQL
export PGPASSWORD="$DB_PASSWORD"
DB_URL="postgresql://supabase_admin:$DB_PASSWORD@127.0.0.1:54322/postgres"
export DB_URL
psql "$DB_URL" -X -qAt -v ON_ERROR_STOP=1 -c 'select 1' >/dev/null
echo 'PASS: PostgreSQL available'
# Real Auth service, local email confirmation only, no mail delivery or signup for outsiders.
docker run -d --name "$AUTH" --network "$NET" -p 127.0.0.1:54321:9999 \
  -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 \
  -e API_EXTERNAL_URL=http://127.0.0.1:54321 \
  -e GOTRUE_DB_DRIVER=postgres \
  -e GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:$DB_PASSWORD@db:5432/postgres" \
  -e GOTRUE_SITE_URL=https://recovery.example.invalid/return \
  -e GOTRUE_URI_ALLOW_LIST=https://recovery.example.invalid/return \
  -e GOTRUE_JWT_ADMIN_ROLES=service_role -e GOTRUE_JWT_AUD=authenticated \
  -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated -e GOTRUE_JWT_EXP=300 \
  -e GOTRUE_JWT_SECRET="$JWT_SECRET" -e GOTRUE_JWT_ISSUER=http://127.0.0.1:54321 \
  -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true -e GOTRUE_EXTERNAL_ANONYMOUS_USERS_ENABLED=false \
  -e GOTRUE_EXTERNAL_PHONE_ENABLED=false -e GOTRUE_DISABLE_SIGNUP=true \
  -e GOTRUE_SMTP_HOST=mail -e GOTRUE_SMTP_PORT=1025 \
  -e GOTRUE_SMTP_ADMIN_EMAIL=lab@example.invalid -e GOTRUE_SMTP_SENDER_NAME=Sector6Lab \
  -e GOTRUE_MAILER_AUTOCONFIRM=true "$AUTH_IMAGE" >/dev/null
wait_http() {
  local url="$1" label="$2" name="$3"
  for n in $(seq 1 60); do
    if curl -fsS --max-time 3 "$url" >/dev/null 2>&1; then echo "PASS: $label available"; return 0; fi
    sleep 2
  done
  echo "$label readiness failed"; docker inspect -f '{{.State.Status}} {{.State.ExitCode}}' "$name"; return 1
}
wait_http http://127.0.0.1:54321/health Auth "$AUTH"
wait_http http://127.0.0.1:54325/ Mailpit "$MAIL"
# Apply application schemas AFTER real Auth migrations and BEFORE PostgREST starts.
for SQL in 001_resident_schema.sql 002_import_batches.sql 003_initial_import_v2.sql 006_resident_read_model.sql 007_resident_details.sql 008_import_identity_guard_lab.sql local-auth-fixture.sql portal-bridge-lab.sql pilot-publication-lab.sql session-check-lab.sql pilot-multi-scope-lab.sql; do
  echo "Applying synthetic fixture $SQL"
  psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -f "$ROOT/mobile/backend/$SQL"
done
# TLS and a dedicated non-privileged login exist only in this disposable Docker
# database. The one-day certificate never leaves the local runner.
openssl req -x509 -newkey rsa:2048 -nodes -keyout "$TMP/server.key" -out "$TMP/server.crt" -days 1 \
  -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost' > /dev/null 2>&1
docker cp "$TMP/server.key" "$DB:/tmp/s6-server.key"
docker cp "$TMP/server.crt" "$DB:/tmp/s6-server.crt"
docker exec -u root "$DB" chown postgres:postgres /tmp/s6-server.key /tmp/s6-server.crt
docker exec -u root "$DB" chmod 600 /tmp/s6-server.key
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c "alter system set ssl_cert_file='/tmp/s6-server.crt'"
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c "alter system set ssl_key_file='/tmp/s6-server.key'"
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c "alter system set ssl='on'"
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -c 'select pg_reload_conf()' >/dev/null
psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -v pgpass="$PILOT_PASSWORD" <<'SQL'
create role s6_ci_runtime login inherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication password :'pgpass';
grant sector6_pilot_server to s6_ci_runtime;
SQL
export S6_LAB_CA="$TMP/server.crt" S6_LAB_PASSWORD="$PILOT_PASSWORD"
docker run -d --name "$REST" --network "$NET" -p 127.0.0.1:54323:3000 -p 127.0.0.1:54324:3001 \
  -e PGRST_DB_URI="postgres://authenticator:$DB_PASSWORD@db:5432/postgres" \
  -e PGRST_DB_SCHEMAS=sector6 -e PGRST_DB_ANON_ROLE=anon \
  -e PGRST_DB_EXTRA_SEARCH_PATH=public -e PGRST_DB_MAX_ROWS=1000 \
  -e PGRST_JWT_SECRET="$JWT_SECRET" -e PGRST_JWT_AUD=authenticated \
  -e PGRST_ADMIN_SERVER_HOST=0.0.0.0 -e PGRST_ADMIN_SERVER_PORT=3001 \
  "$REST_IMAGE" >/dev/null
wait_http http://127.0.0.1:54324/ready PostgREST "$REST"
# A random local service_role token is used only to provision the synthetic accounts.
# Direct Auth/PostgREST do not use Kong's publishable API key translation. The placeholder
# key satisfies the unchanged gateway interface; end-user JWTs are real GoTrue-issued JWTs.
node --input-type=module - "$TMP/local.json" <<'JS'
import {createHmac,randomBytes} from 'node:crypto';
import {writeFileSync} from 'node:fs';
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const now=Math.floor(Date.now()/1000);
const unsigned=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'service_role',aud:'authenticated',iss:'http://127.0.0.1:54321',iat:now,exp:now+600});
const admin=unsigned+'.'+createHmac('sha256',process.env.JWT_SECRET).update(unsigned).digest('base64url');
console.log('::add-mask::'+admin);
writeFileSync(process.argv[2],JSON.stringify({API_URL:'http://127.0.0.1:54321',AUTH_URL:'http://127.0.0.1:54321',REST_URL:'http://127.0.0.1:54323',DIRECT_LOCAL_SERVICES:true,DB_URL:process.env.DB_URL,PUBLISHABLE_KEY:'sb_publishable_'+randomBytes(24).toString('hex'),SERVICE_ROLE_KEY:admin}),{mode:0o600});
JS
node "$ROOT/mobile/tests/local-auth-integration.mjs" "$TMP/local.json"
node "$ROOT/mobile/tests/recovery-real-auth-integration.mjs" "$TMP/local.json"
