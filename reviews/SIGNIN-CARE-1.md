Verdict: ACCEPT
d179300d8ec14b2b6f4d1d029358b4a6109acf6a

Round 2, by reading only what changed since 809413fc8 (code at a6d7ed509; the two commits after it touch two test
inventories and one line of the record). Both blockers of round 1 are closed at the cause. No new silent defect found.
Round 1's text is in this branch's history.

## The two blockers

**B1, the control for "one company's worker never touches another": closed.** `staff-housekeeping-work.test.ts` now keeps the
second pass's log, closes the worker, and compares both companies' holds first, with the declared words; the log line is
checked after it. Without the filter both holds end, so the named assertion is the one that throws. Every worker is closed in
the `finally`. The record says it ran red for that reason; by reading it must.

**B2, a refused reversal is told to people: closed.** The reason (`held_reason`, else `last_error`) and the time of the try
reach the journal, the refused close, Today and the company's page, in plain words, until the reversal is posted. The rule is
"who may post journals", asked in SQL for each company; the refused close asks the journal read, as before. The raw reason
never reaches a page. My asset example has its own sentence, on the page and on the press by hand. The posting card says
"automatically" only when the worker ran that job in the last ten minutes, else "to be reversed by hand on". Control:
`care-refusal-is-told`, genuine.
The ruling said "inbox". No page shows an inbox today, so the notice is on Today and the company's page instead, read live.
The record says so. I agree with the choice; the orchestrator should know of it.

## The rest of the ruling

- **The setting names its ruling:** `reversals@2026-12-23/9`. Without it, or with the wrong answer number, that job does not
  start, says so in the log, and go-live and the other jobs run. Control `care-needs-its-ruling`, genuine. The row that says
  which ruling opened a job is written before the job works; if it cannot be written, the job does not run.
- **Count before opening:** `staff housekeeping` reads in a read-only transaction and prints number, earliest day and total per
  currency; Go-live settings shows the same for who may post journals; the worker writes it before the first posting.
- **No-show** is said in the operations page and on Go-live settings. **Who confirmed a reversal** is on the journal's page: by
  hand from the consumed grant that carries the reversal's digest, else "by the system, approved by" the original's confirmer.
- **The last press:** controls for the right and for the digest call the apply directly as the runtime role. Both genuine.
- **Rights:** one new table, forced row security, no grant to any login; only the worker's function writes it, and it opens
  nothing. New functions: two reads for the runtime role, one read and that write for the worker. No role or permission added.
- All 14 controls: each mutated text occurs once and each kill is named.

## Not blocking

- N1. Any real date is accepted as the ruling's (`reversals@1999-01-01/9` starts the job). Only the answer number is checked.
  It is the operator's own statement, and pages show it; refuse a future date at least.
- N2. The local demo posts reversals by its own scheduler, but its card and journal page now say "by hand". The record admits
  it. Untrue there, harmless to the books; let the demo's host report the job, or fix it at the join.
- N3. `ledger.originClaimRequired` has no words of its own in `reversal-words.ts`: the notice sends people to the worker's log,
  and the press by hand says "Choose another account", which nobody can do on a posted journal. Add a sentence.
- N4. `staff_housekeeping_open()` asks no permission: any signed-in session could learn which jobs run. No business data in it.
- N5. The test makes the refusal with a planted trigger, not with a registered asset. The name it raises is the ledger's own.

## Join notes

Migration 0272 stays; the join renumbers, and the manifests name the file. Take the schema snapshot again (the two
`attest_booking_approval` overloads are still swapped). CLASSIFIED is 1824, tenant tables 331. REVERSE-1's control
`reverse-review-names-date` was re-pointed and still removes the same thing, the date in the card.

## Not verified

Nothing was run by me. The record says the older staff-*, owner-clicks-*, unit, compiler and architecture suites were still
running at its commit: their result must be in before the join.
