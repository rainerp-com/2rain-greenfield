Verdict: REVISE
2d55460efb8711cd79faec5167d9df578d25989a

Read: what the join did on top of d42f5db7b68ffa864aafdc933319c35742e8bee2 (batch 273), and `still-to-come.ts`. By reading and by small scripts over git output only; no test was run and the lock circle below was not made to happen. One point, one small repair. It moves no wrong amount; it is here because a lock against the order counts as blocking.

## Blocking points

1. **Taking a unit's line off a record with a follower locks the draft invoice before the company** (`module-runtime-interpreter.ts` 2524-2542, from merge 79e9b5f871; `billed-line-removal.ts` 80-126; `record-follows-host.ts` 507 and 566).
   - ADR-0094 point 9: existing line, then company, then header. `lockFollows` now calls `lockFirst` (507), and `holdBilledLine` in it takes the coverage row and then the draft invoice's row `FOR SHARE` (122). Only after that comes the company, `FOR NO KEY UPDATE` (566).
   - Only the join has it. The ordinary archive of SEVERAL-UNITS-1 (4486-4505) takes no company; RECORD-FOLLOWS-1 alone took the company before any row.
   - Example. One draft holds unit 1 for 270.00 and unit 2 for 450.00. Unit 1 has a planned collection that follows it. Ann takes unit 1 off: she holds the draft and waits for the company. At the same moment Ben adds "Care plan" 90.00 to that draft by hand: he holds the company (`requireActiveCreateLegalEntity`, 23626) and waits for the draft (`lockTotalledParents`, 9627). Neither can go on.
   - When: the invoice has a total over its lines that the owner declared; or Ben uses a line fill on it, which takes company, then draft `FOR UPDATE` (2108-2130). With the plain ready-made invoice the hand-typed line takes the draft only `FOR SHARE`, and there is no circle.
   - Effect: PostgreSQL ends one of the two after about a second. That one is rolled back whole and tried again by itself, so 270.00 is neither lost nor billed twice; if it happens twice, a person sees an error.
   - Repair: in the follower path take the coverage row and the bookings first, then the company, then the draft's row (split `holdBilledLine`, second half after `lockCompany`). One test on two connections: such a removal beside a hand-typed line on a draft with a total, or beside a line fill. The test in `batch-274-line-leaves` holds only the coverage row.

## What was checked

1. Sum of both sides. The six merges were read against what git would have made; every added line of each piece was looked for in the result by script. Nothing is lost: what differs is renumbered, joined with the other side's condition, or reworded. All 25 functions of 0325 and 0326 are in the schema picture word for word, and each restated one is its last earlier text plus only the piece's lines. Readers 236 to 239 are each taken once in their family. Shards 1 to 594 are complete in `package.json`, the matrix script and CI. All 7,758 control texts are found exactly once, no name twice.
2. Meeting places. Worked out by hand and the same in the tests: 270.00 + 450.00 = 720.00; 45 days from 3 June is 18 July, 14 days is 17 June; both on one draft is refused and names both days, and a typed 1 July holds. 90.00 over 61 days is 44.26 in June and 45.74 in July, so the books read 764.26 and 45.74. A removed line takes its 270.00 off the draft and calls its collection off with one yes; if the collection has left, line and charge both stay.
3. Money. No crossing found that bills twice or bills nothing. A unit's own days to pay come before its order's, the customer's and the company's; Issue works the date out again and refuses if it moved. A share joins only drafts of shares, not a unit's draft. A shop mark comes from the line, else the paper, and is copied to the months and to the reversal once.
4. Permissions. `declareResultMark` is never opened, and `within` is closed, in TypeScript and in SQL; the other new kinds are not in what the installer may open. No new table. The only new grant is EXECUTE on `billing_used_units`, which asks company and price rights itself.
5. Other locks. No path found, new through the join, that takes a header before its existing line, or two lines unordered.
6. `still-to-come.ts` is sound. It acts only when the person chose "off", only for lines the page showed as still to come, only with the line's own Update (down to what was received) or Remove (nothing ever came). It asks the right for each line and company, binds the yes to that operation, input and revision, and runs only after the move succeeded.
7. Late work. Both points of RECORD-FOLLOWS-1 are done: the same sentence whether or not a hidden record exists, and "what is left to do" is shown on the saved page and on the withheld one. The owed test of SEVERAL-UNITS-1 is there. The deleted control is not yet named in the record.

## Owed by the lane

1. `ci9-shard-estimate-table-drift` was deleted from `CI-9.expected-red.json`; the batch record must name it and say why. The other five that went are named in PLAN-DATES-1 and SEVERAL-UNITS-1.
2. The batch record still speaks of PLAN-DATES-1 only: the five other pieces, the eight answers, 0325 and 0326, readers 237 to 239, 594 shards, customer B's comparison for the later pieces, the counts.
3. In that record, under the limits: the shop on an invoice drafted for several units stays empty, so its income is "Not marked" until somebody fills it in.
4. The full run, and the older controls that moved to 0325 and 0326.

## Filed

1. Of SEVERAL-UNITS-1 itself, not of the join: the removal holds the draft's row and later archives lines of that draft, while an edit of such a line on an invoice with a total takes the line and then the draft. The same kind of circle, and it heals the same way. Worth curing in the same repair if it is cheap.
2. A shop chosen by hand on a line the button drafted looks like a change of what was billed (`supplied-line-words.ts`, `editsSinceClaim`: only words and tax codes are let through), so Issue should refuse that invoice; the shop on the invoice itself works. No amount is wrong. Read, not tried.
3. `still-to-come.ts` remembers the amount still to come, not ordered and received apart. If both moved by the same number since the page was shown, the same amount is still taken off. Harmless.
4. If a follower hangs on an order line, taking off what is still to come is refused in words and the line stays; the person does it on the line.

Not checked: whether `lockFirst` before the keys and turns in `lockFollows` can cross with Generate's own turns; the hashes in the pins and the pairs list; the test data in the re-pointed controls beyond their text being found once.
