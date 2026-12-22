Verdict: REVISE
7215c02102dee64e68f043f7838f18bd719569da

Base read: `af1d70005` (OWNER-REPAIR-1). Seven commits, no merges. By reading only; no test was run.
In short: the product code is safe. Nothing in it can store, post, grant or show something wrong.
The one blocking item is an older safety control that this packet edited and that can no longer go red. It is a two-character fix in a JSON file.
It needs no new design and no second look at the product code.

## Blocking

**B1. The control for "an unapproved record cannot take stock" no longer proves anything.**
`test/evidence/APPROVAL-COMPOSES-1.expected-red.json`, lines 18 and 33, entry `approval-composes-unapproved-take`.
- The new sentence ends in a full stop, so the test's pattern now ends `Done\./u`. When the test fails, Node prints that pattern with its backslash: `... Parts used or Done\./u. Input:`.
- Both changed `expected` values are written `Done\\./u` in JSON. As a pattern that means "Done", a full stop, "/u". The backslash is not allowed for, so it can never match.
- The third changed value (line 229, `approval-composes-put-back-waits`) is written `Done\\\\\\./u` and is right.
- I checked this with a small script on Node 22.22.2. It made the real `assert.match` message and tried all three patterns: lines 18 and 33 do not match, line 229 does.
- What happens: with the server's step check removed, the runner says "failed for a different reason than the one declared". CI does not notice, because it only runs `validate`, which reads the source text and not the reds.
- The record lists only the four new controls and says APPROVAL-COMPOSES-1's own controls were not run, so nobody would be told.
- Fix: on lines 18 and 33 write `Done\\\\\\./u`, as on line 229.
- Proof: run `approval-composes-unapproved-take` and `approval-composes-put-back-waits` red and restored, and name both in the record.

## The four questions asked

1. **Does it offer something the person may not do, or the stock cannot give?** It never offers more than before.
   - Both new checks are extra conditions beside the unchanged permission check (`surface-composition.ts:780-799`). Put back's reads run only after that check says yes.
   - It still offers Take when nothing is left to take, a slip is waiting or the shelf is empty, and Prepare return on a slip already put back. The server refuses each. All are older than this packet, and the design asked only for steps.
2. **Can the offer be stale when pressed?** Yes, and it is safe. The server reads the step again under the record's row lock, for Take (`line-stock-draft.ts:276`) and Put back (`:665`). Both checks are unchanged. Nothing is written.
3. **Does it hide a refusal that used to be loud?** Nothing fails silently, but the promised sentence does not reach the person (N1).
4. **TAKE-QUANTITY-1.** `surface-composition.ts` and `line-stock-draft.ts` merge without conflict, and I read the merged code. The step check runs before the typed quantities, so a wrong step is refused first. Each control's target text still occurs exactly once after the merge.

## Not blocking

- **N1. Claim 4 of the record is not true on this branch.** It says a stale page's press "is refused with the sentence above". No page prints that sentence.
  - Pressing Take or Prepare return on an old page gives "Task unavailable" (`surface-composition.ts:4058-4064`).
  - If the step changes between Review and Confirm, the page says "Nothing was taken from stock", then lists four possible reasons. The step is not one of them (`message-catalog.ts:429`).
  - `plain-refusals.ts` does not let this refusal's own words through. Only direct callers and the tests read "only while the Job is Open".
  - Correct the claim, or let the sentence through. TAKE-QUANTITY-1 shows it for a Take with quantity boxes, but not for Put back or for a Take whose quantities are withheld.
- N2. When Take is missing, the page does not say why. After the join a record at the wrong step reads "Still owed 3" with no button. A line such as "Can be taken while the Job is Open" would help. Follow-up.
- N3. No test presses a stale page. One case would settle N1: load the page, move the record, press.
- N4. The record type's word comes from the page title without " detail". If an owner renames the page, the sentence uses the new title. Wording only.
- N5. The offer is kept when the step cannot be read. That follows the design, and the server still decides. The record says the Put back case has no test.

## Controls

- The four new ones are genuine by reading: each removes the check it names, its target text occurs once, and its failure words are the test's own.
- The three edited APPROVAL-COMPOSES-1 values keep the same mutations. Two of them are broken (B1).
- `owner-clicks-repair` no longer presses Take on the draft job. The direct refusal is still tested in `line-stock-offer` and `approval-composes`, so no protection is lost.
- All 37 controls that target the four files I checked (two product files, two tests) still find their text exactly once.

## Join notes

- Shard 196 is taken on `packet/BATCH-253` by `staff-closed-go-live-notice.test.ts`; that branch uses numbers up to 198. Take the next free one.
- With BATCH-252 and BATCH-253 only `ci.yml`, `package.json` and `run-matrix.sh` conflict. Regenerate them.
- With TAKE-QUANTITY-1 also `expected-red-live-target.test.ts`, `owner-clicks-designs.ts` and `reachability-producers.ts`. These come from the different bases, not from this packet's lines.
- BATCH-252 and BATCH-253 still hold the old sentences in `approval-composes` and its manifest. Keep this packet's side, with B1 fixed.
- No clicked journey I searched on BATCH-253, TAKE-QUANTITY-1 or BILL-TAKEN-1 expects a refusal for a wrong step, apart from the repair one changed here.
- No migration, grant, permission or industry word in runtime code. No owner ruling was taken.

## Not verified

- No PostgreSQL test, control, type check or lint was run by me. The lane's counts are its own.
- The lane's `dependency-boundaries` run did not finish. This packet adds one file and one import across packages, so CI must settle it.
- The merge with TAKE-QUANTITY-1 was read, not run.
