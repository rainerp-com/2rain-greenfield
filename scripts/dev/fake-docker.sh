#!/usr/bin/env bash
# Local stand-in for the few `docker` calls test/helpers/postgres.ts makes, backed by
# an apt-installed PostgreSQL 16 (initdb as the `postgres` OS user). Dev only; CI uses Docker.
# Use: put this directory first on PATH as `docker` (see docs/execution/packets/LIST-SEARCH-1.md).
set -euo pipefail
BIN=/usr/lib/postgresql/16/bin
ROOT=${FAKE_PG_ROOT:-/tmp/fakepg}
cmd=${1:-}; shift || true
as_pg() { su postgres -c "$*"; }
case "$cmd" in
  run)
    name=""; extra=(); prepared=""
    args=("$@")
    for ((i=0;i<${#args[@]};i++)); do
      [[ ${args[i]} == --name ]] && name=${args[i+1]}
      # A server setting is `-c name=value`; `sh -c '<script>'` is not one.
      [[ ${args[i]} == -c && ${args[i+1]} =~ ^[a-z_.]+= ]] && extra+=("-c" "${args[i+1]}")
      [[ ${args[i]} == --volume && ${args[i+1]} == *:/prepared-cluster.tar:ro ]] && prepared=${args[i+1]%%:*}
    done
    dir=$ROOT/$name; mkdir -p "$dir"; chown postgres "$ROOT" "$dir"
    port=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
    echo "$port" > "$dir/port"
    if [[ -n $prepared ]]; then
      # CI-SPEED-5: a copy of a prepared cluster, as the container unpacks it.
      mkdir -m 700 "$dir/data"; tar -xf "$prepared" -C "$dir/data"; chown -R postgres "$dir/data"
    else
      as_pg "$BIN/initdb -D $dir/data -U postgres --auth=trust --no-sync -E UTF8 --locale=en_US.UTF-8" >/dev/null
    fi
    as_pg "$BIN/pg_ctl -D $dir/data -o '-p $port -c listen_addresses=127.0.0.1 -c fsync=off ${FAKE_PG_LOG:+-c log_statement=all} -c unix_socket_directories=$dir ${extra[*]:-}' -l $dir/log -w start" >/dev/null
    echo "$name" ;;
  port) echo "127.0.0.1:$(cat "$ROOT/$1/port")" ;;
  inspect)
    name=${@: -1}
    [[ -d $ROOT/$name ]] || { echo "Error: No such object: $name" >&2; exit 1; }
    echo running ;;
  exec)
    name=$1
    if [[ ${2:-} == pg_basebackup ]]; then
      exec "$BIN/pg_basebackup" -h 127.0.0.1 -p "$(cat "$ROOT/$name/port")" "${@:3}"
    fi
    "$BIN/pg_isready" -h 127.0.0.1 -p "$(cat "$ROOT/$name/port")" -U postgres ;;
  stop)
    name=${@: -1}
    as_pg "$BIN/pg_ctl -D $ROOT/$name/data -m fast stop" >/dev/null 2>&1 || true ;;
  rm)
    name=${@: -1}
    [[ -d $ROOT/$name ]] || { echo "Error: No such container: $name" >&2; exit 1; }
    as_pg "$BIN/pg_ctl -D $ROOT/$name/data -m immediate stop" >/dev/null 2>&1 || true
    [[ -n ${FAKE_PG_KEEP_LOG:-} ]] && cp "$ROOT/$name/log" "$FAKE_PG_KEEP_LOG" || true
    rm -rf "$ROOT/$name" ;;
  logs) [[ -f $ROOT/${1}/log ]] && cat "$ROOT/$1/log" || true ;;
  *) echo "fake-docker: unsupported: $cmd" >&2; exit 2 ;;
esac
