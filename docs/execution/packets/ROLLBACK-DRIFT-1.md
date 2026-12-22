# ROLLBACK-DRIFT-1 — after Roll back, the next change goes live

Status: PARTIAL (built; last gates still running)
CI tier: pending full
Critical path touched: `module-storage-materializer.ts`. No migration, no permission, role or grant. Design: `designs/NEXT-GAPS-1.md` on `claude/design-NEXT-GAPS-1`, both slices.

## Start (what exists, what is missing, the slice)
- Base: `packet/STORAGE-ON-1` `23234a6b0`, then `packet/BATCH-251L` `cacd284d7` merged; STORAGE-ON-1's migration 0220 became 0223 (provisional).
- Exists: refused, lapsed and failed designs explain what they left (`loadRetiredStorage`, `buildInertCatalog`); a migration (0218) already lists every release that was ever live.
- Missing: a release that WAS live and was rolled back explained nothing, so its field, search segment or optional column refused every later storage change, of every company (measured: "another company's rolled back field" was refused too). Steps inside a go-live waited for a busy table without limit.
- Slice 1: one loader for once-live plans and one rule for what they may explain. Slice 2: one time limit and a small retry for every step of a go-live. Any record type; no new Customize change, no AI exception.
- Left: see Follow-ups.

## Claims
1. After Roll back the next change goes live, in the same company and in every other: both BATCH-251 cases (text field; rate plan that drafts invoices) through the Customize service, and each kind of leftover on the tables themselves. The new tests are red on the base's materializer.
2. A once-live plan explains (`onceLiveMayExplain`): a record type no live design has; on a live table an optional or generated column with its grants, an index that is not unique, and a rule that admits an empty value because of such a column; extra search-key segments; a live required column it had made optional.
3. It never explains a missing object, a required column on a live table, a rule on a field that is live, a widened choice list of a live field, or a live search field missing from the key. Those stay refused; the message names the company's own release, another company's only as "a release of another company that was live before".
4. A new design that gives a leftover name another shape (type, options, uniqueness, a record type with other fields) is refused `INERT_STORAGE_CONFLICT`, "give ... another label". The same shape is taken over. Nothing is dropped or converged over; old values stay.
5. Slice 2: every lock wait inside a go-live, default-writing included, ends after 5 s. The step lets go of the storage lock, pauses 1 s and is tried 4 times; then the attempt is RECONCILING as before, and the same approval finishes it later.

## Cost (sandbox PostgreSQL 16, small fixture module, ms; prepare with the storage lock held / live check, medians of 5)
0 past go-lives 125 / 113; 1 past, rolled back 157 / 132; 10 past 110 / 104, latest rolled back 141 / 132; 100 past 168 / 168, latest rolled back 178 / 165. Plans are read only for releases that left a name no live design has; all are read when something is still unexplained (100 past: 889 cold, 369 warm).

## Decisions
- The rate plan makes two required invoice columns optional, and Roll back leaves them so. The design says both "both cases must pass" and "never a changed live column"; I accept that one change (required to optional, nothing else) because it refuses no live save. The live design still requires the value when it writes.
- Whole record types no live design has are explained too (required columns included): nothing live reads or writes that table.
- STORAGE-ON-1 warned that a lock limit alone would let three busy moments end an approved change; hence the four tries inside a step.
- Five older controls re-pointed or kept by text: BATCH-250C convergence-lock-bounded (text kept), not-converged-refuses-plainly; STORAGE-ON-1 search-key-union-read-again, go-live-keeps-refused-options; STORAGE-RETIRE-1 retired-collision-never-accepted (text kept).
- Shard tags of `staff-upgrade-settles` and `unit-stock-costs` moved by `pack-postgres-shards` (budget).

## Owner may change
None from the rulings.

## Found, not fixed
**In a staff deployment nobody can roll back.** `customize rollback` is refused there: the runtime login lost the release writes (0207) and every approval must be a staff decision (0055). Roll back works only where the application runs without staff sign-in. Making it work is an access question for the owner, so nothing was changed.

## Controls (test/evidence/ROLLBACK-DRIFT-1.expected-red.json, 7)
CONTROLS-PLACEHOLDER

## Gates (sandbox PostgreSQL 16, en_US.UTF-8, Node 22.22.2)
GATES-PLACEHOLDER

## Not verified
NOTVERIFIED-PLACEHOLDER

## Follow-ups
1. A choice list widened, then rolled back, still refuses later storage changes (claim 3): the design excludes it, but the leftover only admits more. 2. A record type rolled back and drafted again with other fields needs another label. 3. The wait for a second worker on the SAME go-live (`acquireGenerationSessionLock`) has no limit. 4. Row 3 of the design (failed go-live that wrote defaults) is unchanged.

## Test it yourself
PostgreSQL via Docker, `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu`, then `node --import tsx --test <file>`:
- `test/postgres/module-storage-after-roll-back.test.ts` (about 1 min): every rule above on two companies.
- `test/postgres/module-storage-go-live-lock-wait.test.ts` (about 1 min): a busy table.
- `test/postgres/customize-after-roll-back.test.ts` (about 6 min): field, Roll back, field; rate plan, Roll back, field.
By hand (without staff sign-in): on Customize add a text field and make it live, press "Roll back the latest change", add a text field with another label: it goes live.
