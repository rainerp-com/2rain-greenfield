VERDICT: FIX
Second confirming review of origin/packet/ME-1a @ ebb7d898f (fix round 2: 75100084e..7eae32a6b) vs fc64e264e, by git archive only. Reviewer: Fable 5.2.
Run: expected-red-live-target.test.ts on the archive (node + tsx, no pnpm): 13/13. All else traced by hand; no PostgreSQL.
The money harm is gone and nothing silent is left. One ruling sentence was not built; the lane waived it itself.
BLOCKING (one item; a ruling plus a filed follow-up can close it without code)
1. [RULING 1, not built] The form never shows the stored currency and never requires one; the lane waived both.
   Ruling: "It shows the stored currency when there is one; otherwise it is empty and required."
   Where: packages/domain/src/bookkeeping/workspace.ts:83-97 (required: false, no default, no stored-value prefill);
   apps/web/src/surface-composition.ts:2355-2371 (choiceDefault can only read the page record, which has no ledger
   value); docs/execution/packets/ME-1a.md Decisions "Round 2: the form cannot prefill the stored currency" (the
   lane's own decision; no orchestrator acceptance after fc64e264e; nothing under Filed).
   Example: company on USD, no entry yet. The owner opens Set books start and sees Home currency "Not set". Reading
   that as "nothing is stored", they pick CAD. It is saved as CAD, source 'owner', and freezes at the first entry.
   Not silent (the owner chose it, the review shows CAD), but the screen said something false. A new company gets
   no "required" mark: it is refused only after confirm (ledger.homeCurrencyRequired).
   Fix (either): (a) show the stored currency on the form (a page read of ledger_report_home_currency, or a
   read-only line beside the choice) and mark it required when none is stored; or (b) the orchestrator rules the
   description text + trial-balance note accepted for v1 and the gap is filed by name. Also correct 0141:148, which
   still says the company page shows this read; it does not.

FIXED AND SOUND (round-2 ruling)
- 1 (the harm): an untouched form sends homeCurrency null, key present (surface-composition.ts:799-805, :3668-3700;
  only optional relations are dropped). 0141:135-138: stored value kept with its source; none stored -> refused. The
  gateway test (ledger-books-by-hand.test.ts:1290-1326) commits it: USD/backfill stays USD/backfill, one fact only.
  'default' is reachable only by a field-less call.
- 2: re-naming after postings: 0141:63 no-op keeps the source; 0141:143 writes the fact (CAD -> CAD). Test :1327-1369.
- 3: any-case kills only the SQL subtest (executor test names upper case, :1181-1185). 4: claim 4 reworded.
- Controls: the four new ones match once each (0141:63, :135, :143; workspace.ts) and by trace kill exactly their
  declared subtests for the declared reason. The five changed kill lists are right under their mutations.
- Round 1 stayed fixed: s1a-ii controls on 0141, pins (CLASSIFIED 702 = 699 + 3 SQL controls), blank keeps stored
  (now also null), owed path, case/typed refusal, executor control, source column. Frozen check and grants untouched.
- No new harm: no wider grant, no signature change, tenant/company predicates unchanged, no amount or quantity
  touched. Authored release diff: one description, the removed default. Nothing else drives this form.
RECORD NOTES (not blocking)
2. Ruling 3's pattern is back twice (different mutations, same assertion): blank-keeps-stored and
   untouched-keeps-source; owed-set-through-books-start and through-executor ("renaming ... was refused").
3. The SQL-level re-name check was loosened to "is an array" (ledger-books-by-hand.test.ts:906-914); exact facts
   are now asserted only by the gateway test.
4. ledger.homeCurrencyRequired is asserted only by direct SQL (:737-744, :1237-1241), never through the gateway,
   though "Test it yourself" step 2 promises it on the page. Frozen surfaces by the same path (:1276-1283).
5. For FX-1: there is no way to mark an unchanged backfilled or default currency as owner-chosen (ruling 2 said
   "unless a person confirms it"). A deliberate pick of the stored value leaves 'backfill'/'default' forever once
   entries exist. Safe direction; FX-1 must not wait for 'owner'.

COULD NOT VERIFY
- The 17 controls red-and-restored, every PostgreSQL count (no database run; deltas fit: 55 -> 57, 1542 -> 1543).
- The new unit test would not load in the archive (zod version); traced. app.compiled.json, the two re-pinned
  release digests, check:app-release and snapshots were not checked.
- Full test:architecture was not re-run by the lane this round (the record says so); full CI rides a train.

## Orchestrator ruling (2026-12-11)
FIX round 3, small. The money harm is gone. The waiver of ruling 1's second sentence is NOT accepted: the lane may not waive a ruling on its own authority.
(1) The company form shows the stored home currency, read-only once postings exist, and marks it required when none is stored. "Not set" never appears for a company that has a stored currency. Correct the comment at 0141:148. Add a test and a control.
(2) Each control declares a distinct assertion.
(3) Restore the exact SQL re-name assertion.
(4) Assert ledger.homeCurrencyRequired through the gateway.
(5) Already bound to FX-2: the confirm-home-currency action.
