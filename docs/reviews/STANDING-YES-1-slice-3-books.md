# STANDING-YES-1, slice 3: books, figures and words

ACCEPT WITH MUSTS. Read: 1cff157c74 (slice 3, `dcf3602ac..1cff157c74`). Everything below comes from reading code; nothing was run.

## Findings

**1. MUST. What a person reads before goods move is silently skipped.**
`packages/postgres-provider/src/standing-yes.ts:227`; `document-stock-executor.ts:731, 781, 849-853, 951`.
The robot waits only if the review has a `warnings` field. The goods review never sets one: it returns `input, summary, columns, rows`, and its cautions stand only in `summary`. So this check can never fire for goods. `review-warnings.ts` itself says "never into its text alone".
- *Later count.* Books say 3. Five pieces arrive at 09:00 and are not written down. A count at 10:00 finds 8 and is posted. At noon the program posts the arrival (without a price), dated 09:00 the same day, so no days back are needed. Books say 13, the shelf holds 8. A person would have read "Counted later than the moment of this document … the stock there will differ from what was counted." The code calls this no refusal, so nothing else stops it.
- *Held stock.* The program sends 4 pieces back to the supplier. They were held for a line of another record, and that hold is reduced. A person reads "Free stock that is held for lines that wait gives way …". The signing page does not say so, and in slice 2 every act that frees a hold was a person's.
- *Marked place.* Goods leave a place that is not marked as usable. `held-stock.ts` says this "refuses nothing, so whoever takes from one is told". Nobody is told.

Certain: traced to the end.
Cure: put these three (and `dueWords` and the pieces ahead, gateway 4511) into `warnings`, or refuse them when nobody is present. One test each.

**2. MUST. History tells the amount of a bill draft to somebody who may not read bills.**
`record-changes-read.ts:1208`.
`measure_field === null` is taken as "may read". For a draft (`total`) that field is always null. Rosa's role reads jobs but no bills. A program drafts 80.00 for a job. In the job's history she reads "CAD 100.00 each … This one: CAD 80.00. That day so far: CAD 80.00". This reopens S6 of slice 2.
Certain: traced.
Cure: let `standing_yes_told` name the line type and amount field for `total` (and the quantity for goods), and ask for that read.

**3. MUST. "Undo" tells the owner something untrue for goods and drafts.**
`program-app-did.ts:179-180` (unchanged, but slice 3 makes it false).
For every `registeredCapabilityEffect` it says "A button of your design made this record. Put it away on its own page."
- For a draft, the row names the *job* that was billed, since the change is written there. An owner who follows the sentence puts away the job, and the draft stays.
- For goods, no record was made. They have left the shelf, and only a return brings them back.

Certain for the sentence and the record it names; not clicked.
Cure: one sentence for each kind (goods: make a return; draft: remove the lines on the draft). Say on the signing page that "Undo" does not bring goods back.

**4. MUST, small. Finished goods are not excluded: the key is misspelt.**
`db/migrations/0499_standing_yes_stock.sql:36`; `standing-acts.ts:108`.
Both ask for `gathered`. The design's key is `gathers` (`document-posting-schema.ts:228`; 0288 reads `documentPosting,gathers`). `gathered` exists only in the review and in the books. A finish has effect `receive`, and its other keys are all on the harmless list. The judge therefore offers "finish into stock" as ordinary goods, and so also its undo (`sendBack`). The record, the comment and the owner's text say it stays a person's.
What happens today: the owner signs it, and every attempt waits. Only a missing right stops it: `stock_finish_may` also asks for "Add cost to stock", which is not in the signed list. If that list is ever widened, a finish books a job's gathered cost under a yes that speaks of ordinary goods.
Certain for the judge and that right; the form was not run.
Cure: `gathers` in both places; exclude a `sendBack` whose issue operation gathers; one judge test on a design with a finish.

**5. SHOULD. The waiting list never names figure or unit for goods and drafts.**
`workflow-answers.ts:1836`.
`counted_by` is null for both, so everybody, the owner included, reads "It is above the most for one that was signed." instead of "6 EA is above 5, the most for one." The record promises figures. The tests check only the stored `why`, never what the page shows.
Certain. Cure: as in 2.

**6. SHOULD. The signing page leaves out two limits.**
0499:181; `standing-yes-engines.ts:547, 579`.
- If days back is empty, neither the form nor the signature page says that only today is allowed. An owner whose slips are written the next morning signs, and everything waits. Cure: always show "Today only".
- For drafts it does not say that the figure is before tax. 100.00 with 13% tax becomes a bill of 113.00.

Certain.

**7. SHOULD. The unit is free text that nothing checks.**
`step-catalog.ts`, field `unit`.
The owner types "each" and the item is counted in "EA". It is signed, and every act waits with "It moves goods that are counted in another unit.", which names neither unit.
Certain. Cure: a choice from the units in use, and both units in the reason.

**8. SHOULD. What the bill engine says in its result is lost.**
`standing-yes.ts:267` looks only at `outcome`. A blank or 0.00 line is skipped with "was not billed" (`docgen-bill.ts:2361`), and nobody is told. The program's own list shows "done" while a line is unbilled until somebody notices.
Traced for the robot. Whether a person pressing from the list sees it I did not trace.
Cure: keep these words with the use and show them in history.

**9. NOTE.** Goods of another company are reported as "dated on another day" (0499:124). An unreadable amount is reported as "below nothing". An arrival gives its goods at once to the lines that wait longest, as for a person, and the signing page does not say so. A surcharge worked out anew counts in full, which is on the safe side.

## Tests: what they prove, and what is missing
`standing-yes-stock` compares stock with books and the quantity on hand. That difference would also be zero with a wrong cost, account or date. No act is compared with the same act done by a person, and the days-back test does not check the day of the movement.

There is no test for:
- goods sent back or taken back, although the record names them as let through;
- lots or serials, and several lines in one document;
- a closed period, or not enough on hand;
- the cases of finding 1, and a finish;
- a draft in another currency, with a negative line, or with a line that is priced anew or withdrawn;
- a reader of history without the right.

"The robot reads the very review that the owner reads" is true, but it compares the text, not what the robot does with it.

## Traced and found sound
- **Same posting.** Goods go through the one posting engine with the same command, date, cost digest and links as a person's. Closed periods, negative stock, cost order and numbers are refused inside that transaction, whoever acts. A refusal becomes a wait and nothing stays.
- **Older callers.** Followed: a person's press on a stock document, the confirmed list, unit hand-over and exchange, company moves, counts, receipts, shipments, scheduled billing runs, apps, and slices 1 and 2. Persons keep the 15-argument grant and the same reads. The new argument, proof and right apply only under a leased use. The receipt check gives the same answer as before for persons.
- **Figure for goods.** Every movement of the transaction, in or out, by size, in the item's base unit, all lines together. It is read after the act and asked again at the commit. Another unit, day or company refuses. This is the worst case of the quantity.
- **Figure for drafts.** All lines that the act itself supplied, hours and lines and worked-out ones, also on a draft that existed. It is read from the stored lines after the act, so a change between reading and doing is caught. Other currencies, negative and empty amounts refuse. Lines made in the transaction and not supplied by the act refuse.
- **Slip.** Counted by number only; it neither posts nor bills.
- **Rental price-rule billing, counts, corrections, and acts that open another record** are not let through.
- **Closed list.** Unknown keys on an operation, move or button, and any other part of the design naming the act, close it. The gap is *inside* `documentPosting` and the bill's `target`, where new keys are not looked at (finding 4 is one case).
- **Changes.** A changed design, program or right ends or suspends the yes; the word is asked at preparing, signing, claiming and leasing. A changed base unit makes acts wait.
- **Words.** "Only the quantity is counted", with the cost booked, is said in both places. History names program, yes and holder, and that nobody read it.
- **RULE ZERO.** No named page, type or trade in the new code. The rule for goods stands twice (SQL and `standing-acts.ts`), and both copies carry the same misspelling.

## Not read, or not traced to the end
Approval and custody paths beyond their guards; the paired drop-ship press (it looks as if it is offered and then always refused); the inner keys of a bill target (`share`, `eachCustomer`, `rules`), which no list holds; whether the 64-entry limit on signed rights can be reached; most of the kernel guarantees note; the CI file; and the snapshot beyond the functions named here.
