# Vendored time-zone data (TIME-ZONE-DATA-1)

The pinned Node (22.22.2, `.node-version`) carries ICU zone data 2025c. That
data puts America/Edmonton at UTC-7 after 2026-11-01; IANA 2026c (Alberta
permanent UTC-6) and 2026b (British Columbia permanent UTC-7) say otherwise.

`icu/` holds the four ICU zone files from IANA **2026f**, copied unchanged from
`unicode-org/icu-data`, path `tzdata/icunew/2026f/44/le/`. Node reads them when
`ICU_TIMEZONE_FILES_DIR` names this directory when the process starts; setting
it later inside the process is ignored (measured on 22.22.2). CI sets it in the
workflow `env` of ci.yml, evidence.yml and main-evidence.yml (analysis-fixture.yml
runs two architecture tests that convert no time and does not); every package
script that starts a product process sets it unless it is already set
(`${ICU_TIMEZONE_FILES_DIR:-…}`), and `scripts/run-suite.sh` does the same for
local suites. `process.versions.tz` then reports `2026f`.

Every product entry file (the list is pinned by `test/unit/zone-data-guard.test.ts`)
first checks its own Node data and refuses with one sentence; one that opens the
product database checks the database once at start too. A value already set to
something else is kept, and the check decides. The guard proves the probe zones
below (Edmonton, Vancouver, Asuncion, Toronto), not every zone: PostgreSQL has
no release label. The readiness host (`apps/web/observability/server.ts`) is a
process of its own: its `/readyz` reports its own Node data and the database's,
not the ERP's Node; the ERP's own start check covers that. `icu/SHA256SUMS` holds the files' hashes; the
zone-data guard test checks them.

The pinned PostgreSQL image (`test/helpers/postgres-container.ts`, `apps/api/src/main.ts`)
reads the Alpine `tzdata` package (2026f in `postgres:16.15-alpine3.24`).

## When a government changes a zone

1. Copy the four files of the new IANA release into `icu/`, then regenerate
   `icu/SHA256SUMS` with `sha256sum *.res > SHA256SUMS`.
2. Move the PostgreSQL digest, everywhere it is pinned, to an image whose
   `tzdata` package carries the same release or a newer one.
3. In `packages/postgres-provider/src/zone-data-guard.ts`, set
   `ZONE_DATA_RELEASE` to the vendored release and `ZONE_DATA_FLOOR` to the
   release that made the change, and add the changed zone's instants to
   `ZONE_DATA_PROBES`, at dates where the old and new data differ, with the
   offsets the new release gives.
4. Run `test/unit/zone-data-guard.test.ts` and
   `test/postgres/zone-data-agreement.test.ts`.

When a newer government change reaches a server before this repository
records it, the guard still refuses, with a sentence that says the server's and
the recorded rules _differ_ (not _out of date_): follow the steps above.

## A database on an older image (keeps the data)

A demo database container created from an older image keeps that image (and
its zone data) when `pnpm dev` restarts it; the server then refuses to start
with the zone-data sentence. Keep the data:

1. Start the container again: `docker start <container>`. The refused
   `pnpm dev` stopped it on the way out, so `docker exec` would fail with
   "is not running".
2. Back up first:
   `docker exec <container> pg_dumpall -U postgres > zone-data-backup.sql`.
3. Stop it: `pnpm --filter @north-star/api dev:stop`. Never do this to a demo
   someone is using.
4. Remove the container only, not its volume: `docker rm <container>`. The
   data stays in the volume `<container>-data`.
5. `pnpm dev` creates a new container from the pinned image on that same
   volume. 16.14 to 16.15 is a minor update in place: the data files are read
   unchanged, with no dump and restore. The guard then passes.

A PostgreSQL installed on the host (not in a container) is fixed by updating
the OS `tzdata` package and restarting PostgreSQL.

`<container>` is the dev container's name: `NORTH_STAR_DEV_DATABASE_CONTAINER`,
or `dev-composed-app-postgres` when that is unset.

`pnpm --filter @north-star/api dev:reset` also recreates the container from
the pinned image, but it throws the demo's data away: use it only when the
data does not matter. The data-keeping route above was not run by
TIME-ZONE-DATA-1 (no Docker in its sandbox); the new image itself was pulled
and measured (record).
