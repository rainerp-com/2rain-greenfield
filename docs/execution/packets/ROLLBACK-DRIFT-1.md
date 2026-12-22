# ROLLBACK-DRIFT-1 — after Roll back, the next change goes live

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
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
Final code: 0 past go-lives 175 / 130; 1 past, rolled back 173 / 129; 10 past 155 / 168, latest rolled back 205 / 189; 100 past 191 / 172, latest rolled back 235 / 210. Plans are read only for releases that left a name no live design has; all are read when something is still unexplained (100 past: 1314 cold, 448 warm).

## Decisions
- The rate plan makes two required invoice columns optional, and Roll back leaves them so. The design says both "both cases must pass" and "never a changed live column"; I accept that one change (required to optional, nothing else) because it refuses no live save. The live design still requires the value when it writes.
- Whole record types no live design has are explained too (required columns included): nothing live reads or writes that table.
- STORAGE-ON-1 warned that a lock limit alone would let three busy moments end an approved change; hence the four tries inside a step.
- Five older controls re-pointed or kept by text: BATCH-250C convergence-lock-bounded (text kept), not-converged-refuses-plainly; STORAGE-ON-1 search-key-union-read-again, go-live-keeps-refused-options; STORAGE-RETIRE-1 retired-collision-never-accepted (text kept).
- Two older tests in `module-storage-revise-after-refusal` asserted that a rolled back optional column refuses. The design reverses that, so they are restated, not dropped: the same releases also widen a choice list, and that must still be refused.
- Shard tags of `staff-upgrade-settles` and `unit-stock-costs` moved by `pack-postgres-shards` (budget).

## Owner may change
None from the rulings.

## Found, not fixed
**In a staff deployment nobody can roll back.** `customize rollback` is refused there: the runtime login lost the release writes (0207) and every approval must be a staff decision (0055). Roll back works only where the application runs without staff sign-in. Making it work is an access question for the owner, so nothing was changed. When it is, a second stop appears: the rolled back change still counts as a waiting review (`staff_storage_plan_waits`, 0223), so that company's next storage review is refused ANOTHER_REVIEW_PENDING (seen in a trial with the store mode switched; another company's field went live there). It needs one clause in a migration.

## Controls (test/evidence/ROLLBACK-DRIFT-1.expected-red.json, 7)
once-live-never-explains-a-live-rule, once-live-required-column-refused, once-live-rule-on-a-live-field-refused, once-live-live-segment-never-missing, once-live-other-company-never-named -> 2, 3; go-live-lock-wait-bounded, go-live-busy-step-tried-again -> 5. Each red and restored here; so were the five older ones named above and STORAGE-RETIRE-1 retired-never-was-live. No control for a tightened live column (tested, but two guards each refuse it alone), nor for the limit on writing defaults (tested).

## Gates (sandbox PostgreSQL 16, en_US.UTF-8, Node 22.22.2)
- New PostgreSQL files, tests passed: module-storage-after-roll-back 11, module-storage-go-live-lock-wait 3, customize-after-roll-back 1. Touched: module-storage-revise-after-refusal 8, module-storage-past-go-lives-cost 1.
- Read by the change: module-storage-undecided-review 7, -failed-leftovers 5, -in-flight-guard 16, -retired-generation 4, -retired-cost-first-party 1, field-id-choice-shared 3, label-key-catalog-type 1, billing-binding-rollback 10, staff-settle-failed-go-live 1, -two-companies 1, -upgrade-settles 1, -closed-go-live-notice 1, -storage-refusal 2, -review-recovery 1, composed-application-relation-install 2, -rollback-edges 2, date-time-field-window-index 1, -preceding-and-ceiling 2, customization-label-upgrade 1, signature-slot-rollback 1, write-fence-swap 1, inventory-storage 6, storage-payload-family 1, unit-stock-costs 10.
- RED HERE, sandbox only: release-activation 13 of 15 (`docker pause`, as STORAGE-ON-1 recorded); module-storage-transition 23 of 25 and `check:schema`: this sandbox sorts two overloads of `attest_booking_approval` the other way round (content identical); with the snapshot in this order the file is 25 of 25.
- First-party application, old and new code run side by side: prepare warm 469 / 411, live check 374 / 342 ms.
- tsc exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `pack-postgres-shards --check` no moves; `expected-red validate` OK (4901 entries); expected-red-live-target and repository-hygiene 25 of 26 (one needs a real `docker ps`). No unit test touched.

## Not verified
Full CI; `test:unit`, `test:compiler`, `test:integration`, `test:agent`, `test:performance`; the other PostgreSQL files. The signed-in click of the design (step 9): a staff database refuses Roll back (above). A rolled back date-time field or link: by reading (same rule as the tested kinds).

## Follow-ups
1. A choice list widened, then rolled back, still refuses later storage changes (claim 3): the design excludes it, but the leftover only admits more. 2. A record type rolled back and drafted again with other fields needs another label. 3. The wait for a second worker on the SAME go-live (`acquireGenerationSessionLock`) has no limit. 4. Row 3 of the design (failed go-live that wrote defaults) is unchanged.

## Test it yourself
PostgreSQL via Docker, `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu`, then `node --import tsx --test <file>`:
- `test/postgres/module-storage-after-roll-back.test.ts` (about 1 min): every rule above on two companies.
- `test/postgres/module-storage-go-live-lock-wait.test.ts` (about 1 min): a busy table.
- `test/postgres/customize-after-roll-back.test.ts` (about 6 min): field, Roll back, field; rate plan, Roll back, field.
By hand (without staff sign-in): on Customize add a text field and make it live, press "Roll back the latest change", add a text field with another label: it goes live.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"ROLLBACK-DRIFT-1","base":"de75ead0fa40c28442282f478157bbe8f317eace","head":"3f202531137048a8deefaa4eb77c557a07a7a6fa","changedPaths":[".github/workflows/ci.yml","docs/decisions/ADR-0011-compiled-module-storage-transitions.md","docs/execution/packets/BATCH-251L.md","docs/execution/packets/ROLLBACK-DRIFT-1.md","docs/execution/packets/STORAGE-ON-1.md","package.json","packages/postgres-provider/src/module-storage-materializer.ts","scripts/run-matrix.sh","test/evidence/BATCH-250C.expected-red.json","test/evidence/ROLLBACK-DRIFT-1.expected-red.json","test/evidence/STORAGE-ON-1.expected-red.json","test/helpers/module-storage-retire-harness.ts","test/postgres/customize-after-roll-back.test.ts","test/postgres/module-storage-after-roll-back.test.ts","test/postgres/module-storage-go-live-lock-wait.test.ts","test/postgres/module-storage-in-flight-guard.test.ts","test/postgres/module-storage-past-go-lives-cost.test.ts","test/postgres/module-storage-revise-after-refusal.test.ts","test/postgres/module-storage-undecided-review.test.ts","test/postgres/staff-upgrade-settles.test.ts","test/postgres/unit-stock-costs.test.ts"],"symbols":[]}
```
