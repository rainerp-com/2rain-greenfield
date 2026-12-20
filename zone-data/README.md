# Vendored time-zone data (TIME-ZONE-DATA-1)

The pinned Node (22.22.2, `.node-version`) carries ICU zone data 2025c. That
data puts America/Edmonton at UTC-7 after 2026-11-01; IANA 2026c (Alberta
permanent UTC-6) and 2026b (British Columbia permanent UTC-7) say otherwise.

`icu/` holds the four ICU zone files from IANA **2026f**, copied unchanged from
`unicode-org/icu-data`, path `tzdata/icunew/2026f/44/le/`. Node reads them when
`ICU_TIMEZONE_FILES_DIR` names this directory before the process starts (CI
sets it for every job; `pnpm dev` and `pnpm start` set it). `process.versions.tz`
then reports `2026f`. `icu/SHA256SUMS` holds the files' hashes; the
zone-data guard test checks them.

The pinned PostgreSQL image (`test/helpers/postgres.ts`, `apps/api/src/main.ts`)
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

A demo database container created from an older image keeps that image (and
its zone data) when `pnpm dev` restarts it; the server then refuses to start
with the zone-data sentence. `pnpm --filter @north-star/api dev:reset`
recreates it from the pinned image.
