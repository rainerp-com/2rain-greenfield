Verdict: ACCEPT
4254e4f3629889fd990a24d48d6267d58c4d5c23

Fifth round. Read: the packet's own commits after e15724004 (b7c525a61 to 4254e4f36) and its three merges by meaning, against packet/BATCH-260 b98c2059f. Run with node: my port by hand of the new count and the new write check, histories with a truth of their own that do what the page and the refusal say, and a small model of the merge. No database, no test run, no browser.

No blocking defect. B1 and B2 of round 4 are cured at the cause.

## The questions
1. **B1, B2: cured.** 500 on day 1, plan line "day 10, at 3": not known, by field, figure and day. The 200 of day 40 is refused, with New meter ticked too, and names the way out: a Reading of day 10 at 3, marked new. Then 197, and 437 at 440. Rows stored before the block: 237. A 200 marked before the plan line was typed: the way out ends in two marks, the page names both days, and the mark off the later one gives 197. The 505 on the day of the service: moved a day back, then right.
   - With one change of the meter and one reading a day, rows partly stored before the block, every word of page and refusal followed: 290,526 figures shown, **all right** (145,607 with a first figure on the plan line, 144,919 with a job).
   - With two changes, several readings a day and used meters that start higher (360,000 more histories): no figure shown as known had an unexplained drop between readings on or since that day. What is wrong there is what round 4 left out: a change nothing lower shows, or several readings on one day. Mostly too early.
2. **Merge of duplicates: refused in words, and nothing is lost silently.** Of 58,910 merges my model lets through, 130 change a figure. All are two services of one day, and none makes it lower. The way out is real (service on the one that stays, then the merge goes through). Two machines without readings, jobs or first dates merge. It refuses more than it needs to: see the first note.
3. **Automation: right.** It asks in the write's own transaction, on the same key as the button, at READ COMMITTED, so the second one sees the first. After a crash the stored receipt answers before the question is asked, so a run never meets its own job as "already open". A crash after the skip asks again, and makes one only if none is open then. A person without the right is refused before all this, as before (run suspended). The skip is an answer the workflow's own types already have ("unsupported", nothing made).
4. **Approved step:** the refusal comes in the write, so neither record moves and the approval is not used up. The test holds both stages, the approval and the words. By reading only.
5. **Join:** nothing of BATCH-260 is lost: in the shared files every changed line of its side is the packet's own small edit or a new indentation. `renderDeclaredList` keeps `totalled.list`, `.records`, `.missing`, `.note` and asks `charged.refusal` first. Every line of the packet's own part 1 is there or reworked. The 22 block pairs are true where I compared them with the code; the counts in BLOCK-GAPS.md follow. Reader: see below.
6. **GENERAL RULE: kept.** Every new compile check looks only at the two new blocks. A design without them is not asked anything new.
7. **Controls:** 42, each original once, each named test exists. The seven new ones remove what they claim. The control for the merge switches the whole question off, so the comparison itself is held by the tests, not by a control: enough.

## Not blocking
- **The merge refuses too often on a machine with several plan lines.** Kept machine: Oil done yesterday at 510, Belt done 300 days ago; duplicate: one closed return at 500, 20 days ago. Refused for Belt until Belt is done too, though the kept machine's own 510 is newer and nothing would be lost. The sentence "would read as not due" is then not true. In my model 4 of 10 refusals lose nothing. Fix when convenient: compare the duplicate's READINGS with the newest reading of the one that stays, and only its finished work with "last done". Also name the simplest way out, where the record can still be edited: link it to the one that stays.
- A first figure of the OLD meter with no reading before it (plan line 375, then 8 from a new meter): the page says 375 "is higher than a later reading. Correct it there", but 375 is right. It is "not known", never wrong. Marking the 8 new and telling the 375 as a reading gives the right figure (52 at 60); the sentence could say so.
- `lowerUnexplained` still says "Say there that the meter is new"; use the refusal's new words, "that this is the first reading of a new meter".

## Join notes
- **READER 179 IS TAKEN TWICE.** INVOICE-WORDS-1 (24c500730) has `DOCGEN_WORDS_SURFACE_READER = 179`. It merges without a conflict in the rungs. **Advised order: RETURN-CREDIT-1 (176 to 178), then SERVICE-DUE-1 with 179 as it is, then INVOICE-WORDS-1 with 180.** Nothing of this packet changes then. If SERVICE-DUE-1 is ready first, do not wait: RETURN-CREDIT-1 takes 180 to 182 and INVOICE-WORDS-1 183. List all numbers once after each join.
- **FREIGHT-COST-1:** its operation reader 174 is PART-FOR-JOB-1's already; the next free one above all joined. Conflicts in the lists of change kinds (keep both sides), `surface-runtime.ts`, `AI-COVERAGE.md`. A kind it adds needs its block, and any new block an answer for "Due again and meters".
- **INVOICE-WORDS-1, RETURN-CREDIT-1:** by hand only `learn-tour.test.ts` (count the buttons again) and the shared lists. Their docgen buttons are not a due rule's button: the wait stays as it is.
- **READ-RIGHT-1:** no conflict. This packet asks list queries, not the first plain get, and does not use `readBackQueryId`. Its approver in `due-again-joins` holds both reads. Run that file once after the join.
- **261, GREEN-TAG-1, silent:** `openFollowUpOfNew` is asked only when `request.channel === 'WORKFLOW'`. A record that a move opens by itself comes on the person's channel, so a second follow-up would be made while one is open. Ask there too, as a skip in words, with a test. The record lists only the lower reading in a Return.
- **261, STEPS-1:** conflicts in `docgen-capability-executor.ts` (keep the wait under the per-record key, before the once-store), `block-pairs.ts`, `BLOCK-GAPS.md`, `render.ts`, `surface-runtime.ts`. A step that makes a follow-up meets the same wait: test it.
- **261, BOOKING-EDGES-1:** `record-merge-references.ts`: keep `eachOnce` telling every due rule apart (`w.say`); `apps/web/src/record-merge.ts`: keep kind `due`. The note beside a booking needs `resourceId`, `agreed.end`, `titles` and `slotBinding`.
- **261, readers:** BOOKING-EDGES-1's 176 to 178, FACTS-1's 174 and 183 to 185 and STEPS-1's 186 all go above the last one of 260.
- `LINKED_STEP` words: `MODULE_METER_READING_REFUSED` stays in `refusalForMoveCode` beside whatever others add.

## Not verified
Nothing was run on PostgreSQL or in a browser: the new tests, the red controls, the timings, two people at one moment. The ports of the SQL are by hand. The joins were tried only as text merges. No full CI, no `check:reachability`.
