# FX-RATES — a dated exchange-rate table whose lookup refuses a stale or missing rate; it converts nothing

Status: BUILT (Critical review owed; ADR amendment for D1 owed before merge; full CI rides a train)
CI tier: full (pending)
Authority: GL-CLOSE-FX design read (origin/packet/GL-CLOSE-FX-DESIGN) amendments 1-3, 12, 13, control 29; owner D1 signed 2026-12-11 (addendum there).
Critical paths: `db/migrations/0141_dated_factors.sql` (new). No ledger table, writer, trigger, poster, release, rung or mount file touched. Stops: none.

## Claims
1. `platform.dated_factors` is a generic dated factor table (unit kind `currency` first): tenant/environment keyed, company or environment-wide, factor `numeric(24,12) > 0`, source, source ref, recorder, revision; RLS forced, no policy, no runtime grant.
2. A recorded row never changes: UPDATE/DELETE/TRUNCATE refuse `ledger.appendOnly`; a correction is the next revision of the same key (revision is in the unique key), and the corrected row stays readable by its ID (`dated_factor_by_id`) for ME-8 / FX-1 pinning.
3. Lookup (`dated_factor_on`) answers the greatest factor_date on or before the day, the company's row before the environment-wide row on that date, then the latest revision.
4. A stale rate (older than 5 days before the day) refuses `ledger.rateStale`; no row refuses `ledger.rateMissing`; a later rate never answers an earlier day; there is no implicit 1, no same-unit answer (`ledger.rateInvalid`) and no implied inverse (control 29).
5. A company never reads another company's rows; nothing crosses environments (lookup and by-ID).
6. Recording refuses a factor finer than 12 places, zero, negative, a unit outside `ledger_currencies`, or from = to, instead of rounding.
7. The TypeScript oracle (`test/helpers/dated-factor-oracle.ts`, BigInt at scale 12, written from the rules) equals the SQL lookup on every day 2025-12-28..2026-01-25 for USD and EUR over the Bank of Canada Valet-shaped fixture (weekend and holiday gaps, a stale tail).
8. It converts nothing and does not depend on a company home currency: no caller exists until FX-1.

## Decisions (one line each)
- Generic name (`dated_factors`, `dated_factor_*`), per design-read Q1 ("dated rate table" was Books-only as designed); refusal names stay `ledger.rate*` as amendment 13 writes them.
- Age limit 5 days is fixed (amendment 3: Recommended value until `ai_settings` exists; no second settings table). Filed below.
- "Unless hand-typed" (amendment 13) is read as: a person-typed document rate never goes through this lookup (FX-3a); the lookup exempts no source, so a hand-typed table row also goes stale. Safer reading; FX-3a can revisit.
- Same date, company row precedes the environment-wide row; across dates the later date wins whatever its scope. Stated in the migration header and the oracle.
- Lookup takes the source explicitly; choosing the company's default source is D2 / FX-2.
- Recording serializes per key with a transaction advisory lock, so two corrections cannot take one revision.
- The fixture is in Valet's response shape with test values, labelled as such in the file: no live network, and no recording of real publications was available offline.
- Pre-tenant (ADR-0066): new table, no transition; schema snapshot re-baselined (additions only).

## Slices
1. Table, record, lookup, by-ID, fixture, oracle, tests, controls — Test it yourself below.

## Controls (test/evidence/FX-RATES.expected-red.json; `check-expected-red.sh --run`: 8/8 reproduced and restored)
- fx-rates-stale-refused -> claim 4 (control 29): oracle + "a stale rate is refused, never converted".
- fx-rates-no-future-rate -> claim 4: oracle, weekend, missing, correction, boundary subtests (5 kills).
- fx-rates-missing-refused -> claim 4: oracle, missing, company boundary (3 kills).
- fx-rates-latest-revision -> claim 2/3: "the lookup kept answering the uncorrected rate".
- fx-rates-frozen-rows -> claim 2: "a recorded factor changed: UPDATE".
- fx-rates-company-boundary -> claim 5: "company B read company A's rate".
- fx-rates-environment-boundary -> claim 5: "another environment's rate answered the lookup".
- fx-rates-record-exact -> claim 6: "recorded USD/CAD 1.3741000000001".

## Gates (local, PostgreSQL 16 via the sandbox recipe, Node 22)
- typecheck green; eslint (changed files) green; `prettier --check .` green; `regen-shared --check` current.
- test:unit 1463 tests: 1442 pass, 21 red only from the shallow clone (`git show <sha>:apps/web/release/app.authored.json`); after fetching those commits the ten affected files ran 208/208 green.
- `rental-customize-discovery` alone 52/52 in 98 s (TRAIN-3: 96 s), its 90 s compile limit unchanged.
- `test/postgres/dated-factors.test.ts` 9/9 (about 2 s locally; tagged postgres-64, estimate 20 s, shard 270 -> 290 of 480).
- Architecture: tenant-completeness, repository-hygiene, test-reachability, expected-red-live-target green.
- Schema snapshot: set-equal to a local capture; locally `check:schema` differs only in the order of two pre-existing `attest_booking_approval` overloads (local collation), committed order kept. Fresh-tenant replay snapshot unchanged (module schema only).
- Full CI: not run (rides a train).

## Test it yourself
```bash
mkdir -p /tmp/fakebin && ln -sf $PWD/scripts/dev/fake-docker.sh /tmp/fakebin/docker
PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/dated-factors.test.ts   # 9 pass
node --import tsx --test test/unit/dated-factor-oracle.test.ts                          # 5 pass
PATH=/tmp/fakebin:$PATH bash scripts/check-expected-red.sh --run fx-rates-stale-refused # MUTATION_RED, restored
```
Expected: Saturday 2026-01-03 answers Friday's 1.3741; 2026-01-21 answers 01-16; 2026-01-22 refuses `ledger.rateStale`; 2026-01-01 refuses `ledger.rateMissing`.

## Filed
- Age limit 5 days becomes an owner setting in AI-EMPLOYEE `ai_settings` when it exists (amendment 3).
- ADR-0093 amendment for D1 (docs lane) is owed before any FX merge, including this one.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"FX-RATES","base":"5ea65f0fd7e49eeb23b5e5fc263450df9d069964","head":"df58bebed7745e79a634b511509940917b8fa10b","changedPaths":["db/migrations/0141_dated_factors.sql","db/schema.snapshot.json","package.json","test/architecture/expected-red-live-target.test.ts","test/architecture/repository-hygiene.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/FX-RATES.expected-red.json","test/fixtures/bank-of-canada/valet-fx-2026-01.json","test/helpers/dated-factor-oracle.ts","test/helpers/reachability-producers.ts","test/postgres/dated-factors.test.ts","test/unit/dated-factor-oracle.test.ts"],"symbols":[{"path":"test/helpers/dated-factor-oracle.ts","name":"lookupFactor"},{"path":"test/helpers/dated-factor-oracle.ts","name":"readValetObservations"},{"path":"test/helpers/dated-factor-oracle.ts","name":"canonicalFactor"}]}
```
