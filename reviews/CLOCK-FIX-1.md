Verdict: ACCEPT
adbd9d84df11dea9479c1c36134466755025724e

# Round 2, at "code final, round 2" (adbd9d84d)
By reading only; nothing was run. The diff from 01a20259f was read. One later commit, 721f17ab3, changes the record only and was not reviewed.
**No blocking point is left.** B1, B2 and B3 are done, each with a test and a control that removes it.

## The three blocking points
- **B1 done.** `timeChains` groups live issued lines by the line that billed the time first; `settleTime` (time-corrected.ts) gives due = cost now - live lines + the button's live credits. My sums, 2:30 = 160.00: A voided, B 32.00 stands: 128.00. B voided: 32.00. Both: no chain, 160.00 as new time. A voided beside a draft: `linesOfMovedTime` compares `stands` (128.00 then, none now), so the draft is refused, and the next press bills 160.00. If a void and an Issue cross, the next press still finds the rest due.
- **B2 done.** `takes` goes newest line first, up to cents - back - by hand. 2:00, back 32.00, then 16.00, removed: stands 128 + 16 - 32 = 112.00; B 16.00, A 96.00, which is what is left on A. The test issues both, then nothing is due. By hand 10.00 on B (128.00 + 64.00): 54.00 + 128.00 = 182.00 = 192.00 - 10.00. Issue in either order asks the same amounts.
- **B3 done, in words.** docgen-time.ts: `chain.partyId === party && chain.currency === currency`, else no line, and a sentence with days, customer and "CAD 32.00". The customer's name is shown only to who may read customers. An older draft for the first customer is taken off and cannot be issued.

## The smaller points
1. Self-naming: done, nothing built. Record, approver's text and test steps say it. The owner is still to answer.
2. Number of the next difference: done, highest live + 1. 0 and 1 issued, 0 voided: 2.
3. Zone: done for a correction (0294 reads the entry's own calendar version; 09:00 to 10:30 Denver is stored as 15:00Z to 16:30Z). For added time the confirm asks again; built, not tested, and the record says so.
4. to 6. The tenant sentence, the hand credit under Limits, the running clock in a closed month: done.
- Missing controls: done for all four claims (`right-taken-away`, `corrected-waits-for-approval`, `hour-that-is-none` and `hour-that-comes-twice`, `stale-credit`), and seven for B1 to B3.

## New, not blocking
- N1. A yes/no mark "billed" is left outside this packet: `require_record_archivable` (0290, "stays open until an issued line holds it") lets a duplicate customer be merged when any live line names the entry. With 32.00 due after a correction, or 128.00 after A was voided, the merge is not stopped. The button still says or bills the amount. Before this packet corrections did not exist. Put it under Limits, or on the list for later.
- N2. If the button is moved to another type of invoice while a difference waits on a draft of the old type, `more` does not leave it out, the key is the same, and the press ends in `openItem.supplyDuplicate`. Loud, nothing is billed twice; issue or remove the old draft first. Ordinary hours are skipped with a sentence there; do the same.
- N3. What was billed by hand after the B3 sentence is not known to the button: the sentence comes back at each press, and if the record gets its first customer back, 32.00 is drafted once more. Name it under Limits.

## For the join
- BATCH-270, after 269. 269 holds 0294 to 0296, so `0294_clock_fix.sql` takes the next number from 0297. Follow it in this packet's controls, the 28 re-pointed ones, the pins and the schema snapshot.
- `staff_part_waits`: start from the text in `0295_link_days.sql`, never from 0293, and add this packet's own row. 0294 here does not restate it. The three kinds are closed by name in staff-review-kinds.ts; `correctedTime` can be written only by `declareTimeCorrections`, never by `declareDocumentGeneration`. Keep the TypeScript list and the SQL alike.
- 269 does not restate `time_apply`, `time_entries_for_record` or `time_my_open_entries` (last 0271 and 0228). If another row of 270 does, join the texts.
- Reader 209: operation and surface. No use of it was found in packages of 269.
- Shared: ci.yml, package.json, run-matrix.sh, CLASSIFIED (2013 here; count again), new-change-kind.mjs anchors, learn-tour, part-pairs, company-rule-pins.
- GitHub must run all 37 controls and the 28 re-pointed ones: only 9 went through the repository's own runner. Six ran only before round 2; `htb-hours-billed-twice` was not run.

## Not verified in round 2
No test, control or compile was run; the results are the record's. ci.yml was not read line by line.

# Round 1, at 01a20259f (kept as it was; settled above)
CLOCK-FIX-1, first round, at "code final", against main 28e63b0b0. By reading only; nothing was run.
The right, the migration, the history and the stages hold. Three defects are in the money that follows a correction of INVOICED time.

#### Blocking

#### B1. Voiding the first invoice after a difference was issued loses the hours, silently
packages/postgres-provider/src/docgen-time.ts, loop over `supplied`: `for (const [entryId] of billedBy(row)) covered.add(entryId);` runs before `if (terms?.corrects !== undefined) continue;`.
- 2:00 at 64.00: invoice A issued, 128.00. Corrected to 2:30: 32.00 on invoice B, issued. A is then voided, to be made again. Nothing stops that void: only a payment or a credit does.
- The void releases A's line. B's line stands and names the same entry, so the entry counts as covered, and its own line is skipped without a sentence.
- The billing button answers "No new time to bill". The customer was billed 32.00 for 160.00 of work; 128.00 is gone and no page says so. `planCorrectedTime` finds no base line either.
- The same happens when A is voided while B is still a draft and B is issued without pressing the button first: B's Issue does not ask whether the line it corrects still stands.
- test/postgres/time-billing.test.ts voids A only while the difference is a DRAFT (172.50); that path is right.
Expected: a difference line whose base line is released must not cover its entries alone. Either the press bills what is owed less such lines (160.00 - 32.00 = 128.00), or voiding A is refused in words until B is voided. Issue of a difference must refuse when its base line is gone.
Test: issue 128.00, correct to 2:30, issue 32.00, void A, press: 128.00 more is offered (or the void is refused by name). Second: void A with B a draft, issue B: refused. One control for each.

#### B2. The 112.00 of the record is drafted and can never be issued
packages/postgres-provider/src/corrected-time-plan.ts puts the whole `toBack` on the FIRST invoice's line, also the part billed later on another invoice. The database refuses more than is left of a line (0241, `openItemPost.creditOverLine`: taken + prior > billed).
- The record's own example: A 128.00, credit 32.00, difference 16.00 on invoice B, entry removed. The button drafts 112.00 against A's line, where 128.00 - 32.00 = 96.00 is left. Issue: "Only CAD 96.00 of an invoice line is left to credit, and this credit takes 112.00 of it."
- Simpler: 2:00 to 3:00 (128.00 and 64.00 issued), then removed: 192.00 is drafted on a line of 128.00.
- The advice "Lower the amount" does not help: an edited supplied line is refused at Issue. Pressing again drafts the same 112.00.
- By hand it does not settle either: 96.00 on A and 16.00 on B. `lineCredits` is asked for base lines only, so the 16.00 on B is not counted, the plan still says 16.00 is due, and drafts it on A, where nothing is left.
- clock-corrections.test.ts reads the draft line '112.00' and never issues it, so "Then removed: 112.00 back" is not proven, and is not true.
Expected: share `toBack` over the base line and its difference lines, each up to what is left on it, one draft per invoice (96.00 on A, 16.00 on B), and count hand credits on the difference lines too.
Test: issue those credits, then the button says there is nothing to credit; and the hand-credited variant.

#### B3. A difference is billed to whoever the record names now, in the currency it has now
docgen-time.ts, `moreNow`: the cents are worked out at the rate of the ISSUED line, but the draft uses the record's present customer and currency. `SuppliedRow` does not even read the issued line's `counterparty_id` and `currency`, which the database function returns.
- A job is invoiced to customer X, 128.00. The job then gets customer Y (nothing locks that field after an issue). A correction to 2:30 puts X's 32.00 on Y's next bill, worded "less what was invoiced", though Y was never invoiced for it.
- With the job's currency changed from CAD to USD, the line reads "at USD 64.00 an hour" and bills USD 32.00 for a CAD rate.
- The credit direction is right: it takes the customer and currency from the invoice.
Expected: when customer or currency differ from the issued line's, draft nothing for it and name it ("... was invoiced to another customer; bill the difference by hand").
Test: change the customer, then the currency, after the issue; no difference line is drafted and the sentence is there.

### Not blocking
1. FOR THE OWNER. His answer says he may name himself, and the record says so twice ("The owner names themselves by a role that names it", "(or yourself)" under Test it yourself). `staff_membership_authority` (0118, line 70: `IF p=ids[1] THEN RETURN false`; 0192 says it again) lets nobody give a role to themselves, owners included. A sole owner can therefore never correct time; with two owners each must name the other. No test shows it: the helper `named` inserts the rows. Correct the sentences now; allowing self-assignment is a wider access rule, so ask the owner before this part is opened. Do not build it.
2. Two differences on one line, the older invoice voided: the number in the key is a COUNT of issued ones (docgen-time.ts, `correctedTimeKey`), so 0 and 1 issued, 0 voided, gives 1 again and the press ends in `openItem.supplyDuplicate`. Loud, but 32.00 cannot be billed by the button. The credit side uses highest + 1; do the same.
3. The correction page fills in and reviews times in the ENTRY's zone; `time_correct` reads them in the zone of the calendar in force NOW. After a company changes its zone (Denver to Chicago), changing only To of 09:00-11:00 to 10:30 stores 08:00-09:30 in Denver. The length and the bill are right; the hours are not those the person confirmed, and the work day can move. Read them in the entry's own calendar version, or refuse.
4. `time_entries_moved` answers for the whole tenant; the record says "entries of the caller's company". It tells only whether an entry ID is at a revision, so the sentence is what to correct.
5. A credit given by hand because the note said "Credit it by hand" is never billed again if the time is later put back (128.00, 32.00 by hand, back to 2:00: 0.00 more). It follows the stated rule; name it under Limits.
6. A correction may end a running clock on a day whose books are closed only through its person's own clock-out; the refusal could say that.

### Claims without a control of their own
- "Taken away, it stops at the next press": tested (gateway and open page), no control.
- "Corrected hours wait for a new approval": tested, no control on `statedAt` in docgen-time.ts; without it unapproved hours are billed.
- An hour that comes twice or does not exist: tested, no control.
- "A credit whose time changed again cannot be issued": tested; the control `clock-fix-issue-compares-time` runs only the invoice test.
- B1, B2 and B3 have neither test nor control.
The other controls I read remove what they name. The re-pointed older ones keep their mutation.

### What I checked and found right
- The right: `byNameOnly` keeps it out of "all" roles, and 0217 narrows holders at go-live; the owner's seat is left out through `excludedRoleKeys` in gateway and SQL; the compiler refuses a design without either mark, and any other operation under the same permission. Company, record type and block are compared in SQL. The receipt is looked up after the rights, so a retry after revocation is refused. An assistant's channel and any principal that is not a person are refused. Ending one's own clock without the right does not exist.
- `time_apply` against 0271, `time_entries_for_record` and `time_my_open_entries` against 0228, by diff: no guard is lost. The added lines are the branch to `time_correct`, the stage question, `is_day`, named insert columns and `worker.notLinkedAt`.
- New functions: search_path set, REVOKE from PUBLIC, only two granted to the runtime, both SECURITY DEFINER on the trusted tenant. Lock order is clock in's (record, epoch, person), then the books, then the entry.
- History: rows are only added; the 0133 triggers against update and delete stand; reason, person and every version are read under the Time list's own gate.
- Closed books on the day left and the day reached; overlap with running clocks and across companies; the day apart from jobs.
- Stages: read under the record's lock, after the receipt; clock out never reaches the question; a stage of the line's record too.
- Hours, labour cost and totals leave out removed entries (0161/0285 and 0220 already did). A day cannot be billed, costed or totalled. "On no job" is withheld when an entry is hidden or too old.
- 128.00, 96.00, 32.00 once and 16.00 once are right, with rounding per entry at the billed rate, and a hand credit on the FIRST line counted.
- Closed in the real sign-in: the three kinds are on the closed list, and the SQL list is empty by default. Reader 209 stops an older runtime. In the Company B pins only targets, schema and words move; prompt and diff do not.

### Join notes
Migration 0294 is renumbered at the join (0296 reserved): the controls of TIME-CLOCK-1, TIME-NOTES-1, HAPPENED-1, BATCH-263 and this packet name the file. Shared: ci.yml, package.json, run-matrix.sh (suites 356 to 358), CLASSIFIED 2009, part-pairs.json, schema.snapshot.json, company-rule-pins.json.

### Not verified
Nothing was run: no test, control, compile or digest. Byte equality of the shipped app and the Company B texts is taken from the record and the pins. The record's Controls, Gates and Not verified sections were still empty at this commit. Browser layout, and the speed of the extra entry check at Issue, were not looked at.
