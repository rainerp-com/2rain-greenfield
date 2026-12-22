Verdict: REVISE
cacd284d75e0714d6a2b90c84a9d6dff62f288b3

BATCH-251L: the join of six accepted packets. I compared each accepted head with the join and read what the join
changed. The mechanical join is sound. One silent double charge remains, next to condition N4. N4 is met as it was
worded, but not in what it was meant to achieve.

How sure and how bad: the billing functions at this commit gave the figures below in a small script; the full path
through PostgreSQL is traced by reading. It needs a rollback and a re-used plan ID, so it is unlikely. I block because
it is a wrong amount without a word, and the orchestrator ruled the same kind of route (N4) must close before landing.
If the orchestrator accepts it as a filed follow-up instead, I found nothing else that blocks.

## Blocking defects

**B1 (money, silent). A plan ID re-used for a fee that DOES draft still hides its old days, and they are billed twice.**
Where: `packages/postgres-provider/src/billing-generate.ts:435-440` and `:549-553`; `packages/domain/src/billing/arrears.ts:204`.

The join now counts old coverage as known for every plan this Generate drafts, "whose charges are quoted against it
below" (the new comment). That reason is false when the drafted plan has no closed cycle. `reviewArrearsCharges` then
returns `notDue` at line 204 BEFORE it looks at the old allocations. The check that would refuse them
(`issuedChargesUnmatched`, `quote.ts:1050`) never runs. Lines 208-212 have the same gap by reading: with only an
advance fee due, allocations of other components are dropped.

Failing scenario (CAD):
1. Plan A v1: time, 30.00 a day, billed every 7 days. An order starts 1 December with no end. Generate and issue: 210.00
   for 1 to 8 December.
2. Roll back the change that bound A.
3. In one change: add A version 2, same ID, with only a one-off fee, schedule `onServiceEnd` (the schedule in
   `service-billing.json`) or `calendarMonth`; bind it under a name WITH the invoice; bind time plan B (weekly, 30.00).
   `billedTwiceProblem` compares A v2 (no time) with B, so it accepts. Publish both prices.
4. 11 December, Generate. A is in the group, so its old days count as known. A's review: `notDue`, nothing refused.
   B's own coverage is empty: it drafts 1 to 8 December again, 210.00.

Output of the functions at this commit (`reviewArrearsCharges`, `chargeSetOf`, `unknownCoveragePlans`):
- unknown plans with group {A, B}: none; with group {B}, the tested case: A
- A v2 `onServiceEnd` against the issued week: `notDue`, `nothingDue`; `calendarMonth`: the same
- A v2 weekly: throws, so it is refused aloud. The hole needs a fee schedule that has not closed yet.
- B: `draft`, time, 1 to 8 December, 21000 cents

The accepted BILLING-MANY-1 head has this too; the join did not add it. But the join wrote the line meant to close it,
and its comment, record (`BILLING-MANY-1.md` B1) and control claims say it is closed.

Fix expected: before any "nothing due" exit, refuse `billing.coverageUnknown` when a drafted plan holds a live line that
the version now bound cannot account for. Without a migration: refuse when a live line's `componentId` is not a
component of the drafted plan. That misses a component ID re-used for another kind of charge; comparing the stored
`plan_version` closes that too, but `billing_coverage_state` does not return it (0082), so it needs a migration.
Correct the comment at 435-439 and the record sentence.

Test that catches it: in `test/postgres/billing-binding-rollback.test.ts`, repeat the N4 case with the "cleaning"
binding carrying `drafts`, a weekly time plan and an order still running. Expect the refusal to name the old plan and
the client's lines to stay `['210.00']`. Add a control that removes the new check. The present N4 case cannot see this:
its cleaning binding is for quotes only.

## Join conditions
- **J1: met.** Both read-backs and all four parts of the opening write (record, selected, selections, rows) are
  stripped. `prepared`, inputs, labels and row names in the journal hold no whole record. Finish does not compare the
  stored record with a fresh one, so stripping cannot raise a false "changed".
- **N4: met to the letter, not in effect** (B1). Its case and control `bm1-quote-only-plan-known` are present.
- N1 and N5 sentences, the by-name case with a second binding, the dropped time-zone rule: done.
- LABOUR-COST-2 AI tests: done (see note 1). UNIT-STOCK-1 lock sentence, `infinity` and `epoch`: done.
- BATCH-250C: 0219 follows 0218; the "Ready to switch on" list and `staff-signin.md` are corrected; storage reviews are
  still off by default (`staff-main.ts:498`). CONTROLS-249-REPAIR has line 4.
- OWNER-APPROVER-1: 316 tables counted, 316 distinct; migration 0222; 23 controls re-pointed.

## What I checked in the join
- Migrations 0219 to 0222 are byte-equal to the accepted files; no number is used twice.
- 16 existing functions are replaced; each by ONE packet only, so no packet undoes another's rules.
- Every line the six packets added is in the join, except renumbering, shard tags, counts, and the lines J1 and N4 replace.
- Schema snapshot against main: 33 entries changed, 126 added, 1 removed. Every one comes from an accepted piece. The
  `attest_booking_approval` pair keeps main's order.
- Controls: 4875 entries in 436 manifests. Every `original` occurs exactly once in its file, none is a no-op, none was
  lost. Re-pointed older controls keep the same mutation. The entries that differ by more than a file number are
  `bm1-rolled-back-plan-known`, `bm1-binding-name-not-in-ids` (one more declared kill) and `stock-setup-release-key`
  (number in the claim); two are new.
- Rungs: operation 142 labour, 143 stock transfer; surface 119 billing. No clash.
- `posted-amounts.ts`: three keys keep the class they had by default; `slotId`, `out`, `back` become structural. They
  hold a slot and operation IDs, never a record field, so no posted value becomes editable.
- Heaviest PostgreSQL shard: 946 s estimated, limit 30 minutes. No test file deleted, none newly skipped.
- GitHub run 50964737678: success on 7ab86966f, 99 jobs passed and 1 skipped, as the record says. After that commit
  only one manifest entry and records changed.
- No industry word in new runtime code. No owner ruling (tax, variance role, currency) taken by the join.

## Non-blocking notes
1. `labour-cost.test.ts:630`: a person's assistant is stopped from adding a pay rate only by accident: its plan fails on
   "Child read coverage is not declared", and the direct command fails because it carries `expectedRevision`. The
   database's `humanOnly` looks at who acts, and an assistant acts as the person. Nothing refuses channel `AGENT` by
   rule. If someone later declares child reads for this operation, one of the two stops goes. Add a rule and a control.
2. `lc2-journal-opening-labour` removes the strip from `record` only; `selected`, `selections` and `rows` have no control.
3. The rollback finding in BATCH-251.md (an ordinary storage change refused after Roll back) is loud, and rightly filed.
4. LABOUR-COST-2's record claim names 0220 at a frozen head where the file was 0218. OWNER-APPROVER-1's claim was put back
   for this reason; this one was not.

## Controls that are not genuine
None found. The claims of `bm1-rolled-back-plan-known` and `bm1-quote-only-plan-known` say more than the code does (B1).

## Join notes for the other rows (trial merges against this tip)
- Migrations: STORAGE-ON-1 takes 0220 and UNIT-STOCK-2 takes 0222, both used here. Next free is 0223; git reports nothing.
- `CLASSIFIED` is 1541 here; STORAGE-ON-1 has 1516, UNIT-STOCK-2 1535, OWNER-REPAIR-1 1503, RENTAL-FORMS-1 1530,
  OWNER-DISTRIBUTION-1, DEPOSIT-HOLD-1 and GO-LIVE-WAIT-1 1502. Recount, do not pick a side.
- Shards run to 188 here; the other rows re-use numbers from 180 to 186. Re-tag from 189 or where there is room.
- Tenant tables: 316 here, 314 or 315 there. A silent merge can keep the wrong number.
- Text conflicts beyond the lists: `staff-signin.md` (STORAGE-ON-1, GO-LIVE-WAIT-1), `change-title.ts` (RENTAL-FORMS-1).
- RENTAL-FORMS-1 also changes `billing-generate.ts` (about 140 lines): the B1 fix must be joined there by meaning.

## Not verified
- B1 through PostgreSQL and the Customize service. The script used the real billing functions with Node 22.24.0 and the
  zod 4.6.7 already on this machine (the repository pins Node 22.22.2); nothing was installed.
- Any test or control run by me. "117 of 118 controls passed" is the record's statement; I checked only the full run.
- The 684 older controls whose mutated file changed, `test:performance`, and browser specs beyond what that run holds.
- The CLASSIFIED recount: I checked the sum, not the classifier. The six packets themselves were not reviewed again.
