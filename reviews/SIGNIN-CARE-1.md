Verdict: REVISE
809413fc81055737c44b4d9d763e72307ca7cd78

Round 1, by reading only (base 088454c48, packet/BATCH-263). No wrong, double, early or foreign posting was
found, and nothing beyond answers 8 and 9 can run with nobody present. Two things must change first; both are small.

## Blocking

**B1. The control for "one company's worker never touches another" fails for the wrong reason.**
`test/evidence/SIGNIN-CARE-1.expected-red.json`, `care-sweep-own-environment`; `test/postgres/staff-housekeeping-work.test.ts:195-204`.
With the environment filter removed (0272:207) the pass sweeps two diaries, this company's and the other's, so the worker
writes `STAFF_HOUSEKEEPING {"bookings":2}`. The unnamed `assert.match(..., /"bookings":1/)` at :195-198 throws first. The
declared text "the sweep did not end exactly this environment's hold" (:203) is never reached, and
`test/helpers/expected-red.mjs:712-716` refuses a kill that "failed for a different reason".
So the claim that matters most for a shared database has no working control. The filter itself is right by reading.
Fix: assert `states(old, theirs)` before the log line (or give the log assertion the same words), then run the control.
Also close the worker in a `finally`: when that assertion throws, `accepted.keeping.close()` is skipped and its pool stays open.

**B2. When a reversal cannot be posted, no person is told so, or why (answer 9 lets it run with nobody present).**
`apps/api/src/staff-housekeeping.ts:124-133`; `packages/postgres-provider/src/journal-reversals.ts:25`; `apps/web/src/journal-reversal.ts:46-50`.
A held or deferred reversal is only a line in the worker's log. The page read for it, `platform.ledger_read_reversal_obligations`,
has no caller in `apps` or `packages`. 0272:112 does send `heldReason`, but the TypeScript type leaves it out and no page shows
it; `last_error` (the deferred case) is not sent at all.
Scenario: journal of 10 January, Dr 1500 equipment 3,500.00 / Cr 1000 bank, Reverse on 31 January. On 15 January that line is
registered as an asset (`fixed_asset_register` accepts it: 0191 asks only whether the entry was mirrored, not whether it will be).
On 31 January the mirror is refused, `fixedAsset.sourceCapitalized`. That name does not begin with `ledger.`, so the worker keeps
it "due" and retries for ever. January stays 3,500.00 wrong. The journal's own page says only "not in the books yet", the press by
hand ends in the general "could not" page (no sentence exists for it), and the company learns of it only if it closes the month.
The close does refuse, so no closed month can be wrong; that limits the harm but does not tell anybody.
Fix, no new right needed: return the reason (`held_reason`, else `last_error`) in the review; say on the journal panel and in the
refused close that it was tried and why it was refused, in plain words; and say it somewhere a person looks without opening that
one journal (the books page, or the inbox of who may post journals).
Test: with `reversals` named, make the mirror refuse; the reason is on the page, and after the cause is gone it posts once.
Same subject, same fix: the card the person approves says "reversing automatically on <date>"
(`ledger-capability-executor.ts:704`). With the setting off, which is how this ships, that is untrue. Say "to be reversed on
<date>"; `test/postgres/ledger-cost-objects.test.ts:223` holds the old words. The text is older than this packet, but this
packet makes "off" the documented normal state.

## The questions asked, and what I found

- **What can run:** three named pieces, fixed SQL calls, no workflow, no scheduler, no decision. Unknown, repeated or empty names
  stop the worker. `activations` (one pass) returns before housekeeping is opened.
- **Off when absent:** yes. No connection is opened; no migration, starter, script or release sets the name.
- **"Only an installer command turns it on":** it is a deployment setting read once at start, as design section 2 decided, not a
  command. It records neither who opened it nor the ruling. See N1.
- **Another company:** the scope is the worker's own realm (tenant and environment), set for each transaction. 0272's sweep and
  count filter on it, reversals and notices already did. The older all-company sweep is not called.
- **Twice:** the obligation row is locked (worker SKIP LOCKED, person waits, then reads `posted`), and the unique index
  `ledger_entries_reversal_key` stands behind it. Two workers, a restart or a person beside the worker give one entry.
- **Date, closed period, exact opposite:** the current writer (0210) takes the lines from the stored original, swaps the sides,
  keeps the dimension sets, requires the exact scheduled day and refuses a closed day. Neither path passes an account, an amount
  or a date. The close counts every unposted reversal through its day, under the company lock.
- **Never approved or voided:** the obligation row is written only inside the confirmed Post of the original (0154); no role may
  write the table. There is no void of a manual journal. A posted journal's archive is barred by its draft guard.
- **Identity and rights:** `north_star_workflow_worker`, exact login checked. New grants: `booking_due_count` and
  `booking_sweep_environment` to it (narrower than the sweep it had), three functions to the runtime role. The person's path asks
  `journal_post`, the operation's right and a single-use grant in the apply. No role, permission or table row is added.
- **What the ledger says about who posted:** nothing, on either path. A `reversal` entry may hold no receipt (0154 constraint).
  By hand, the person is in the trust record of the press, which names the entry number. See N2.
- **Secrets:** no key is read or logged; error text goes through `workerLogDetail`. A provider key in the supervisor's
  environment still reaches every service, this one included (older; slice A0).
- **Demo:** its own scheduler is unchanged. A journal with a Reverse on date gains the new panel there; nothing else changes.
- **Older code after a rollback:** it ignores the setting without a word, so reversals stop; the close still refuses. Write that
  in the operations page. The migration only adds functions.

## Controls

Every `original` occurs once in its file, every kill is named, every expected text exists once (counted by script).
Nine of ten should red for the declared reason by reading; `care-sweep-own-environment` will not (B1). None was run here.
`care-exact-opposite` proves what the person READS; the posted mirror rests on REVERSE-1's older controls. Say so in the claim.
Missing: the right in the press itself (0272:146) and the digest check (`ledger.previewChanged`) have no control. The review's
right has one, but the press is the wall.

## Not blocking

- N1. Let the record say that a setting, not a command, opens this, and have the worker print once at start which pieces are on.
- N2. Say in the record how an auditor tells a reversal by hand from one by the worker.
- N3. Bookings: a confirmed booking past its end that needs a hand-over becomes a **no-show**, not "finished"
  (`booking_finalize_due`, 0059). `docs/operations/staff-signin.md:44` says "is finished". The same change already happens at the
  next touch of that unit, so nothing new is decided, but the sentence and the owner's report should say it.
- N4. Bookings without `bookingBacklog`: a restart that finds one due booking stops the piece until somebody reads the log. Documented.
- N5. Reversals have no first count. Naming the piece posts every overdue one at once, dated back. That is what was approved, but
  print the number first, as for bookings.
- N6. `staff-housekeeping.ts:65` says each piece stops between two items; reversals do not (up to 100 in a pass). A stop waits.
- N7. The person's path was proved only through the Post operation; the unit test shows no page offers Reverse on yet, so today
  only a direct request can make such a journal.

## Join notes

- The migration is 0272, not the reserved 0283; BATCH-263 ends at 0271, so any other row that takes 0272 clashes. The number is
  also in the manifest, `journal-reversals.ts` and the SQL header.
- `db/schema.snapshot.json` also swaps the order of the two `platform.attest_booking_approval` overloads, which this packet does
  not touch: take the snapshot again at the join. The `ci.yml` change only moves group numbers (none lost, counted).
- `staff-main.ts`, `pilot-composition-root.ts`, `composition-root.ts`: one small block each. CLASSIFIED is 1821.

## Not verified

Nothing was run: no test, control, migration or build. B1 follows from reading the sweep, the log line and the runner.
No packet record exists at this commit, so its claims could not be compared.
