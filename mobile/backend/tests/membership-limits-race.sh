#!/usr/bin/env bash
# Only for the ephemeral CI database initialized by membership-limits.sql.
set -euo pipefail
[[ "$PGDATABASE" == sector6_test && "$PGHOST" == localhost ]] || exit 2
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
race() {
 local label=$1 first=$2 second=$3 index=$4 a b p1 p2
 psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "begin; set local statement_timeout='10s'; $first; select pg_sleep(0.5); commit;" >"$tmp/$label-1" 2>&1 & p1=$!
 psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -c "begin; set local statement_timeout='10s'; $second; select pg_sleep(0.5); commit;" >"$tmp/$label-2" 2>&1 & p2=$!
 a=0; wait "$p1" || a=$?
 b=0; wait "$p2" || b=$?
 if [[ $a -eq 0 && $b -ne 0 ]]; then
  grep -q '23505' "$tmp/$label-2" && grep -q "$index" "$tmp/$label-2" || { cat "$tmp/$label-2"; return 1; }
 elif [[ $b -eq 0 && $a -ne 0 ]]; then
  grep -q '23505' "$tmp/$label-1" && grep -q "$index" "$tmp/$label-1" || { cat "$tmp/$label-1"; return 1; }
 else
  cat "$tmp/$label-1" "$tmp/$label-2"; return 1
 fi
}
prefix='insert into sector6.memberships(home_id,user_id,active,home_slot,user_slot) values'
race home \
 "$prefix ('10000000-0000-4000-8000-000000009104','00000000-0000-4000-8000-000000009105',true,2,1)" \
 "$prefix ('10000000-0000-4000-8000-000000009104','00000000-0000-4000-8000-000000009106',true,2,1)" \
 membership_active_home_slot_unique
race user \
 "$prefix ('10000000-0000-4000-8000-000000009106','00000000-0000-4000-8000-000000009107',true,1,2)" \
 "$prefix ('10000000-0000-4000-8000-000000009107','00000000-0000-4000-8000-000000009107',true,1,2)" \
 membership_active_user_slot_unique
[[ $(psql -XAt -v ON_ERROR_STOP=1 -c "select count(*) from sector6.memberships where active and home_id='10000000-0000-4000-8000-000000009104'") == 2 ]]
[[ $(psql -XAt -v ON_ERROR_STOP=1 -c "select count(*) from sector6.memberships where active and user_id='00000000-0000-4000-8000-000000009107'") == 2 ]]
echo 'PASS: concurrent membership slot conflicts'
