**MERGE** — no production defect found. Six nits (N1–N3 are the ones worth fixing) and one integration list follow. Everything below is a static read of `origin/main` 4588d4711 against tip 4000a9163 (the tip commit is record-only, CI was green at 981de2559); nothing was executed.

## Silent-harm doors

| Door | Result | Evidence |
| --- | --- | --- |
| Down named unit: hold, confirm, hand-over, swap, import, kit | Refused | Every write passes `booking_guard_fixed_unit`; its body differs from 0090 only by the company argument (0131:122). |
| Down class member: explicit assign, swap, auto-pick, class hold | Refused or omitted | The operand now matches `memberBlocks` (0131:23-27). The place-row insert hits the guard, and every solver caller goes through `booking_blocked_members`, signature unchanged. |
| Ready unit still blocked | Not found | No counter or stored mark; status is read live. The tests cover down-twice/ready-once and a replayed move. |
| Status read from another company's record | Closed for the status read | 0131:48-51 reads by (tenant, environment, record ID, company). The old ID-only evaluator and both wrappers are dropped, and I found no remaining caller of the old signatures in migrations, packages, apps or scripts. |
| NULL-company row | Fails closed | A company-owned table has the company in its primary key, so a NULL diary company finds no row, returns NULL, and reads as blocked. |
| Existing hold on a unit that goes down | Kept, not dropped | Named unit: availability reports `blocked` + `conflict` and Confirm is refused (tested). Class member: see N1. |
| Blocking-value domain on upgrade | Unchanged | The operand gains only `companyOwned`. Old block patches replay byte-identically because `growAvailability` is a no-op when the field is already selected. |
| Dynamic SQL | Safe | Column and relation go through `%I`, schema is fixed, values are bound. New functions are revoked from PUBLIC; the replaced ones keep their ACLs. |
| `booking_apply` for unrelated bookings | Unchanged | The 0126 writer is not replaced. With no block declared the operand is NULL and the evaluator returns false, as before. |

The five re-shipped bodies (guard, `booking_apply_class`, availability, activation reader, window read) were diffed line by line against 0090/0091/0110: only the company argument and the `memberBlocks` gate changed.

## Checklist

- **Company filter on record-ID lookups:** the status reads filter by the stored company. Three identity lookups are still by ID alone and are inherited, not added: `booking_endpoint` (0050:219-221, takes the first row), `booking_register_resource` (0059:560), and the diary lookup at 0131:455 (copied from 0090, guarded at 0131:446 so it refuses). See N2.
- **Pooled connections:** no production TypeScript on a database path changed. The new Postgres test checks out three clients up front, the same pattern as existing tests.
- **Migration:** 0131 is contiguous on 0130.
- **Shard wiring:** postgres-66 is present in `ci.yml` (matrix and step), `package.json` (`test`, `test:postgres`, `test:postgres:66`), `run-matrix.sh`, repository-hygiene, test-lock-observability and reachability-producers. Shard 65 is reserved.
- **`test:unit` order:** equals `reachability-producers.ts` (107 = 107, same order).
- **"CI tier: pending quick|full":** no such line in any record.
- **Test UUIDs:** fixture-style (md5 labels, one low-entropy literal).
- **Controls:**
  - `unit-down-member-operand` kills at the explicit-assign assertion, for the stated reason.
  - `unit-down-company-read` kills deterministically: the test indexes on (record ID, company) and turns seqscan off so an ID-only read sees the other company's row first.
  - `unit-down-member-read-grant` kills because the hidden field passes every other clause.
  - The 15 retargeted controls each match exactly once in 0131, and none still aims at a superseded body.
  - The X17 replacement (`operand-'companyOwned'`) still models "read by ID alone", so it does not certify a removed refusal.

## Nits (none is a production defect)

- **N1 — member that goes down after it was assigned (test and record).** Both member scenarios mark the member down before any place exists.
  - The pin is kept, and Confirm or hand-over of that place should be refused by the guard. I infer this from 0131:109-122 and the G19 "confirm through outage" test; no test covers it for `memberBlocks`.
  - For a Customize-built class nothing displays the conflict in slice 1, because no class availability query is minted. The first sign is the refused Confirm or hand-over.
  - This matches the design's accepted worst case under "flag" (§8.5, §8.6, D2), but the record's Owed section does not name it.
  - Suggested: one Postgres case (assign, mark down, Confirm refused, pin intact, ready, Confirm succeeds) and one Owed line.
- **N2 — claim 8 is wider than what is proven.** It holds once a diary exists. Which company's record "ID X" is, for a never-registered unit, is still decided by `booking_endpoint` by ID alone; 0131:457-458 feeds that into the status read.
  - Scenario: two companies hold the same record ID and neither is registered. The availability answer can be for either row; it is permission-checked in that same company, and the later hold refuses on a company mismatch.
  - So it is display-only and inherited. The record should say so, and the fix belongs to a packet on `booking_endpoint`.
- **N3 — compiler invariant not extended.** `packages/compiler/src/compiler.ts:2864` checks "blocking field is a stored enum column" for `resourceBlocks` only. I found no way for a member block to compile without a column, and if it happened every member would read blocked (fail closed), so this is hardening for W2/C13.
- **N4 — test names.**
  - "Disagrees with the unit block" (`test/unit/unit-down.test.ts:395-411`) actually tests two class carriers and asserts only that some problem is returned.
  - Claim 5 says "class or role"; only class removal is tested. The guard keys on the anchor operation, so role removal should hit it.
- **N5 — grown selection stays after retire.** Retiring a unit block leaves the availability selection that G2 added, under the availability grant.
- **N6 — record.** `docs/design-notes/UNIT-DOWN.md` and its reads are on `packet/UNIT-DOWN-DESIGN`, not on this branch; the cited path will not resolve on main until that branch lands.

## What the renumber must touch

1. The file name `db/migrations/0131_booking_member_blocks.sql`.
2. The `"file"` path of 17 control entries: BOOKING-2 ×6, G19-CLASS-RESERVATION ×3, X20-RESOURCE-BLOCKED ×5, X17-DISPATCH-S1 ×1, UNIT-DOWN-1 ×2.
3. `docs/execution/packets/UNIT-DOWN-1.md`: four text mentions and the record-claim `changedPaths`.
4. `CLASSIFIED = 612` in `test/architecture/expected-red-live-target.test.ts`: a count, so recompute it after sibling packets land rather than merging the number.
5. **Not just a number:** 0131 carries full copies of the guard, `booking_apply_class`, `booking_availability`, `booking_activation_reader`, `booking_block_operand`, `booking_blocked_members` and `booking_window_blocked`, and drops three signatures.
   - A sibling that replaces any of these needs a textual merge in the later file plus a regenerated `db/schema.snapshot.json`.
   - A sibling that still calls the old five-argument `booking_require_unblocked` or `booking_resource_blocked`, or the four-argument `booking_eval_block`, migrates cleanly and then fails at the first hold.
6. `.gitleaksignore` pins commit 4ce7e841a. A merge or squash is fine; a rebase changes the SHA and gitleaks will flag the old UUID again.
7. Shard lists (66 added, 65 reserved) in `ci.yml`, `package.json`, `run-matrix.sh` and the three architecture tests will conflict with sibling packets. Drop the 65 reservation when BILLING-BINDINGS-1B2 lands.
