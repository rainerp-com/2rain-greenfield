Verdict: ACCEPT
00d52543403baf9243c4e675c53990780eb03722

# Round 2 (37348577c to 1e743abc1, and 00d525434 on top of it: two Customize sentences only; by reading only, nothing was run)
Both blocking points are repaired, and no repair bills a section twice or leaves one out. Nothing blocking is left.

## B1, a customer's credit: repaired
- `record-invoiced-read.ts` finds the issued credit lines that name an invoice line of this record (draft, void and archived ones left out). The page takes them off once.
- Cost 212.50, invoice 600.00: credit 100.00 gives 500.00 / 287.50; that credit voided 600.00 / 387.50; credited in full 0.00 / -212.50. Tested on PostgreSQL through the page for an invoice not posted to the job; the posted cases in the unit test, because no form makes them today.
- It goes by invoice line, so a credit of one section's line lowers that section only, and a credit of the job's own line the job. A void invoice stays 0.00. A credit that names no line is not counted, and the note says so.
- Who may not read credit notes gets no margin and the reason, also when there is no credit, so nothing is told.
- The old "larger of two" sum is gone. Round 1 point 3 is right now: 600.00 raised + 100.00 typed by hand = 700.00.

## B2, a cost known to be missing: repaired
- `record-invoiced.ts:188`: a part line without a cost leaves no table at all, so "All cost" is not there; the sentence says how many part lines have no cost here. A put back that waits is named in the margin's own note.
- The page is the only door that works out this margin (`marginWords` has one caller). The table with linked records says "posted cost" and names the missing lines itself.

## Locks
- A press by hand and a list take the key of the shared draft before any row. Two people on two sections of one job: the second waits, then finds the first one's draft. The test now holds the key and sees all three presses wait.
- A list now also locks the shared draft it may join, then the records of its lines. ADR-0094 point 9: a join only adds new lines under that draft and touches no line of another section, so this round adds no "header, then an existing line". For a record's own stale lines a list still goes draft first, then line, as before this lane.
- A section moved to another job meanwhile: the list compares revisions after its locks and refuses. A press by hand reads the job as it is; a draft with a share of another job is no longer joined (30.00 stays 30.00, job B gets its own 5.00). The other sections of job A then share one new draft; none is lost or billed twice.
- No deadlock found between press and press, press and list, or list and list.

## The 15 lines that left `bill-stages.ts`
Right. `leavesCancelled` judged by today's marks. The question now stands in `assertRecordStateMove`, which every writer of a stage goes through, and the store answers. Without a released claim it answers yes and locks nothing. All callers run in the role that may ask it. The test takes the mark off first. RULE J holds: the refusal rests on a stored fact, not on a guess.

## Copying tasks
Never wider than the section's own button now: right (read from the policy as it is at the press) and stage are both asked, in the preview and in the press. Who is left out is named with the reason.

## Smaller points of round 1
Done: 1 (all shares must match), 2, 3, 4 (no amount in the name), 5 (the list says "CAD 1500.00 of that bills other records" before the yes), 6, 8, and of 9 the draft order and the other currency. Open and acceptable: 7, 10, 12. Not done: 11.

## New smaller points (none blocking)
1. `record-invoiced.ts:158-163`: when invoice lines are posted to the record, other revenue below zero is cut to 0. Invoice 600.00 posted, a journal moves 50.00 of revenue away: billed shows 600.00, right 550.00. It cannot happen today, since no button writes the job on a bill line and Issue refuses a line whose job was typed in. It becomes real money the day one does. Repair: count journal revenue apart and never cut it, or show no margin then.
2. `ordered-for.ts:106-134`: an order whose bill is in another currency shows a dash, but the sum below stands without a word about it. Say "one order has no amount here", or give no sum.
3. `docgen-per-linked.ts:319`: when nothing is made and one section is hidden from the person, the reasons for the others are not said.
4. The packet record is untouched: still IN PROGRESS (design), no gates, no evidence; (b) and (d) describe round 1. Needed before the join.
5. No test clicks a missing part cost on a page (unit only), a credit on a record with several sections, or a refused stage in the preview.

## Controls and pins
- 22 controls: each original matches exactly once, and the wanted messages fit the mutations. Older controls on the changed files also match once.
- The changed pin of company B is the Customize sentence of a button that makes a record once ("once that is archived, or cancelled for good, it makes another"). It is true; its release pins are unchanged.

## For the join
As in round 1, plus shards 498 and 499. `record-state-move.ts` is now touched too. BILLED-STANDS-1 changes `docgen-bill.ts` and the interpreter: keep the question in `assertRecordStateMove`, and do not bring `leavesCancelled` back.

# Round 1 (REVISE at 37348577cb4e7ab3b4741deb5ade4c7c8a0cbade), kept as it was

Read by reading only; nothing was run. Lane diff: fba7fbc28 (PROOF-2 merged onto 50bda0f31) to the tip. PROOF-2 left out.
The billing, the copying of tasks and the migration hold up. The one margin figure does not: it is wrong as soon as a customer gets a credit.

## Blocking

### B1. The one margin never takes a customer's credit off (high)
`apps/web/src/record-invoiced.ts:145-177` (`billedIn`), used by `marginWords` at 184-239.

"Billed" = the larger of (issued invoices from the record, invoice lines posted to the record) + revenue - invoice lines posted.
The issued figure never goes down when a credit is given (`record-invoiced-read.ts` reads no credit), and it wins by being the larger.

Example: cost 127.00 parts + 85.50 labour = 212.50. Invoice 600.00, then a credit note of 100.00.
- Lines posted to the record: revenue 500.00, invoice postings net 500.00, issued 600.00. Billed = 600 + 500 - 500 = 600.00.
  Shown: margin 387.50. Right: 287.50.
- Lines not posted to the record: issued 600.00, revenue 0. Shown: 387.50. Right: 287.50.
- Credited in full (600.00): still shown 387.50. Right: -212.50, a loss shown as a profit.

It is also a step back: the posted "Margin" that stood here before (revenue less cost) was right with a posted credit, and this lane removes it.
And it is silent: the old note "credits given later are not taken off" stands with the invoiced table; the margin's own note (line 230) says only "what was invoiced from this record, and other revenue posted to it".

Repair:
1. Let the read of the record's invoices also return, per currency, what live credit notes took back of those same lines (the stored credited amount that `billedSoFar` already uses), withheld when the person may not read the credits. Take it off once.
2. For posted lines compare the issued figure with the GROSS invoice postings (credit side only), not the net: larger(600, 600) + 500 - 600 = 500.00. A posted credit must then not be taken off a second time by step 1.
3. A voided invoice must stay 0.00: a void posts the opposite entry, so gross 600, revenue 0, issued 0 gives 0. Keep the void test.
Least acceptable repair: no margin, with one sentence, on a record whose invoice has a credit.

Test: invoice 600, credit 100: 500.00 and 287.50; void the credit: 600.00 and 387.50; credit in full: 0.00 and -212.50. Each once with the lines posted to the record and once without. Plus a control that removes the credit from the sum.

### B2. "All cost" is shown when cost is known to be missing (medium)
`apps/web/src/record-invoiced.ts:184-239`: `marginWords` does not look at `posted.partsNotIncluded` or `posted.putBacksWaiting`.

Example: a part worth 29.00 is taken for the job while its cost is not in the books. The page shows All cost 183.50 and Margin 416.50; right is 212.50 and 387.50.
The lane's own rule, one line above, is that an hour without a pay rate gives NO margin, because "a figure without it would be wrong". A part without a cost is the same case.
It is not fully silent: "What is posted here" says further up that one part line has no cost here. But the table under it says "All cost" and "billed less all cost", which is untrue.
Repair: with `partsNotIncluded > 0` no margin, with the reason ("1 part line taken for it has no cost here"). With a put back that waits to post, say in the margin's own note that the cost still counts it.
Test: one part line without a cost gives no margin and the sentence; a control on that guard.

## Smaller points
1. `docgen-open-drafts.ts:535-562`: a draft is joined when ANY of its shares belongs to the same job. Section 2 (1,500.00) is drafted under job A, then moved to job B; section 3 of job B then joins A's draft, so two jobs share one. Require that EVERY live share on the draft has the same record above. It is a draft and shows its lines, so not blocking.
2. `module-runtime-interpreter.ts:13415`: the second-one check runs only when TODAY's design calls the stage left "cancelled". WO-1 is cancelled, WO-2 made in its place, the owner takes the mark off, WO-1 comes back: two live ones. Ask `docgen_restore_raised` on every move of a type that buttons make; it answers true when nothing was released.
3. `billedIn`: a line typed by hand on another invoice and posted to the record is swallowed: raised 600.00 not posted + typed 100.00 posted shows 600.00, right 700.00. Revenue from a posting rule goes the same way (50.00 lost), as both read as "document". With more than 200 postings too. Match by the invoice lines instead of by the larger sum when B1 is repaired.
4. The draft's name keeps the first section's amount ("... CAD 2,400.00 ...") when it grows to 4,600.00 (`supplied-line-words.ts:530`). Leave the amount out of a shared draft's name or write it again.
5. "Bill, then Issue" as a list on one section now issues the shared draft with the other sections' shares. The figures are shown before the yes; say in Customize and in the review that other sections are on it.
6. Such a list locks only drafts holding this record's own lines (`entry-plan.ts:286`), not the shared one it may join. Two at once: the database may end one of them; nothing wrong is written.
7. A section that already has a draft of its own keeps it: the order of presses decides between one bill and two for one job. Nothing is billed twice.
8. Making one for each section copies the section's own button's lines without that button's permission or stages. The form and Customize say so; confirm that this is meant. Companies that already have both buttons get the new behaviour without changing their design.
9. Amount on order: a draft order shows an amount under "Still to deliver or bill" but is not in the sum; one order line named by two lines of a record could be summed twice; a bill line by amount in another currency lowers the figure.
10. Renamed columns ("Posted cost", "Invoiced less posted cost") reach companies without billing or pay rates too, so "unchanged to the byte" is not true for that table.
11. The packet record still says IN PROGRESS (design): no gates, no evidence.
12. `test/helpers/billed-shares-world.ts` now gives each record its own customer. That came from the earlier "same customer" rule and hides the case that matters; take it back.

## Looked at and right (by reading)
- Joining: same company, customer, currency, type, still a draft; a second job of the same customer keeps its own (tested, 11.00 beside 3,900.00). A hand-typed draft is never joined.
- Two at once: bill, draft, then shares key; lists sort to the same order, so a press and a list do not block each other for good. The draft is checked again under a lock before writing; issued meanwhile gives a refusal.
- Void of a shared bill makes all three sections due again, once (4,600.00). Shares and deposits are stored per line, so they do not mix. Taking a line off by hand leaves the others.
- Copies: hours, person and note in one transaction, once per section; a failure undoes all; a section without tasks is named.
- Migration 0304: both restated functions compared line by line with 0160 and 0274. No guard lost, rights kept. The new helper is not open to the public role.
- Raised twice: a finished one still stands; only an archived one or a cancelled end makes room, checked in the database.
- Amount on order: part billed, void bill, closed order, over-delivery and goods sent back are right; a hidden price, order or bill gives "Not shown to you".
- Margin without credits: 600 - (127 + 85.50) = 387.50; no billing -212.50; void 0.00; an invoice posted to the record is counted once; hidden cost, labour or invoices give no margin; currencies stay apart.

## Controls and tests
- 14 new controls: each looks genuine and matches once. `sob-another-customers-draft` goes red through a second guard (`supplyTargetChanged`), acceptable.
- No control for the shares key inside a list of steps, nor for a closed or part-billed order.
- No test for: a credit after the bill (B1), a part without cost (B2), an order part billed (4 of 10), part received or closed, two currencies on order, a CAD and a USD section, copies failing half way, a share inside a list.

## For the join
- 0304 is also taken by MONEY-ASKS-1, HIRE-FAULTS-2 and LOOSE-ENDS-271: renumber, and re-point the controls that name the file (X5-DOCGEN-3, MANY-MAKERS-1 and this lane's).
- Same files: `docgen-bill.ts` and `module-runtime-interpreter.ts` (BILLED-STANDS-1; the interpreter also TAKEN-LINE-1 and WAITING-STOCK-1), `ordered-for.ts`, `ordered-for-read.ts`, `component-registry.ts` (TAKEN-LINE-1, WAITING-STOCK-1).
- BILLED-STANDS-1 finds what belongs to a record by its own walk; it and `record-above.ts` must agree.
- Shards 487-497, CLASSIFIED count, schema snapshot, package.json lists. Captions "Margin" and "Posted to this record" are read by click tests of other lanes.

## Not verified
Nothing run. The new click test and the Customize preview were not read in detail. Whether a credit note's posting names the record was not proven; B1 is wrong in both cases.
