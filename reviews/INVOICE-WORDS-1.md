Verdict: REVISE
85f3ad750b6d8ae76d7da4da14c8f59f67606900

Independent review, round 2 (round 1 is kept as `INVOICE-WORDS-1.r1.md`). Range: the packet's own commits after cf3daa0d2, and what it did by hand when it joined BATCH-258 and RETURN-CREDIT-1. The branch moved to ebf4a4cc4 while I read: tests, controls and the record only, so both defects stand there too. RETURN-CREDIT-1's own two defects are not repeated here.

The money holds. I found no way for an amount, quantity, price, account, tax, link, day or copied value to be changed by hand and still be issued. Both defects are about words: one goes out wrong, one is lost without a word.

## Blocking

**1. A button that writes no words keeps a person's words beside other goods, and says nothing.** `open-item-capability-executor.ts`, `keepTypedWords`; `supplied-line-words.ts`, `saysAnother`.
- The rule "keep while the button would still say the same" compares what the button writes now with what it wrote then. A button that writes nothing says "nothing" both times, so the answer is always "the same". Only the numbers of the billed line are looked at besides.
- Who has such a button: every billing button that was live before this packet, every one whose owner chose none, a line for which no name was found or that the presser may not read (there the press itself says "Type the words on the draft before you issue it"), a price rule with one price, Collect without words.
- Scenario, all by ordinary pages: order line "Oak door", 40.00, on "Old order". Bill lines drafts a blank line. A person types "Oak door, left hinge". The order line's description becomes "Pine door", still 40.00. Issue refuses and says "Use “Bill lines” again to draft it as it is now, then issue the invoice". Bill lines drafts the line again with "Oak door, left hinge" and no note. Issue succeeds. Invoice, PDF and the customer's link name the wrong door.
- Run: the real `writeSuppliedDraft` of this SHA with a stand-in for the database, on the lane's own fixture. Button with words (control): stored "Pine door", typed words quoted. Button without words: stored "Oak door, left hinge", dropped none. Button with words that found no name: the same. 2 x 20 to 4 x 10 without words: quoted, right.
- This is round 1's B1 for the other half of the buttons. On main it cannot happen: typed words were refused at Issue. The ruling's sentence is met to the letter, its first case (Oak door to Pine door) is not.
- By reading, the same in Generate: `replacedCharge` compares the period and the quantity only, so under a one-price rule words that name a machine stay after the record names another one.
- Fix: where the button wrote no words on that line, then or now, typed words stay only while the billed record itself did not change in a text, a link or a number (its change history tells it, as `numbersMoved` does); else blank, and quoted. A line on which the button does write words keeps today's rule.
- Tests: `old_order` with its description changed at the same amount; a name the presser may not read; Collect without words and another name; a one-price rule and another linked record. Today's test of the old button types words but never changes the order line. One control that removes the new comparison.

**2. "Ready to bill" throws typed words away without saying it.** `surface-runtime.ts:4895-5015` (`submitReadyToBill`), reached through `billing-page-facts.ts`.
- Before, a draft with corrected words was "touched" and the list refused it. Now it goes on (ruling 4, right). But when that press has to draft the line again and cannot keep the words, Generate puts the quote into `capabilityResult`, and the list page never reads it: it uses only `pressed.done.outcome` and shows "draft invoice of CAD … made." The page of the record does show it.
- Scenario: four weeks at 1,000.00 on a draft, corrected to "Hire of the first four weeks, tower 3". The quantity on the record goes from 1 to 2 and the next period falls due. Tick it on the list and bill: the first line is drafted again at 2,000.00 with the button's words. The person's words are gone and no page says so. Ruling 1 asks that the press quotes them; claim 5 says that Generate does.
- By reading, not run. The new test in `ready-to-bill.test.ts` covers only a line that stays.
- Fix: `PressOutcome` carries the press's notes (through `pressNotes`, so only for a person who may read the lines) and the list shows them beside the amount. Test: this scenario on the page. One control that drops the notes.

## Round 1 and the ruling, point by point
1. Words stay only while the button says the same: **cured for buttons that write words**: Oak to Pine, 2 x 20 to 4 x 10, Collect, time on another day, a changed copy, words corrected twice, a second and third press (the digest in `sources[0].said`), words taken off or added by the design. Open for the others (defect 1).
2. The draft's name: **cured**. One field, the type's own naming field, written by the compiler, an authored one refused, another button that fills it named. It never names the billed record. The three unit tests I ran are green.
3. Only words are words: **cured**. `copy.to` is off the list, so what any button copies is a claim for every line of that type; a unit, serial or PO number typed over is refused. Also refused: a text in a check, a tax code, a filter of a total, a formula, a key, a code field, a link, a date, a choice, any place not listed. A text nothing copies and nothing reads stays free, as ruled.
4. Corrected words do not hold a record on Ready to bill: right, line and header; defect 2 is its other side.
5. The join: a taken line finds its old row by the slip line, so two slips of one order line never swap; its words hold quantity, unit and slip; goods that came back or another price give fresh words. `takenDescription` alone fills it. `claims`, `replaces` and `said` are required, and no call passes an empty stand-in: all four suppliers and the other types' tables give the stored rows. `billed quantities` on the order page passes real claims too.
6. Reader 169: right here, too low for the next batch (below).

## The proof from the change history
- An ordinary edit writes exactly the columns its document lists, under the row lock. A redacted value now counts as changed. Words and an amount in one document: the amount is named, refused. A revision without a document: refused. An unknown field name: refused.
- `said` holds digests, never text. The checks in 0255 and its readers look at `entityId` and `recordId` only, so the extra key does no harm.
- An issued row is never drafted again. PDF and link read the stored line.

## What the joins changed by hand
Read whole. Words come after the total in `draftLineBilling` and its callers agree. A `taken` button takes no `words`. The guidance, the schema, the upgrade replay and the digest of a button without words are right. Migration 0255 has the lines of RETURN-CREDIT-1's own. No shard is taken twice. All 18 controls find their text once, name a test that exists, and remove what they say.

## Not blocking
1. A naming field that must be unique still gets a name (run: `draftNameField` gives it for `everywhere` and `company`). Two orders of one customer with one total on one day: the second press runs into the unique key and drafts nothing (by reading; I found no sentence for it). Give no name there.
2. "…because their lines were drafted anew from what is billed now" is untrue when the line was only taken off (goods back, line removed, stage left), and when the new words are the typed ones (run). Two sentences, and no note for equal words.
3. A line with corrected words that was taken off by hand comes back with the button's words, and nothing says that the correction is gone (run).
4. `keepTypedWords` compares copied text as numbers: a serial "007" that becomes "7" counts as the same, so words that say "007" stay. `editsSinceClaim` does it right; use its rule.
5. Time: the text names the first and last day only. A middle day that moves keeps "3, 5 and 7 December".
6. Where the button does write words, a typed addition that only the record's other texts would contradict stays. Say it in the record.
7. "What … was billed from changed" is also said when the record only left the stage it is billed in. Keep the two apart (`hold`), the next join needs it.

## What the record must say
Both defects' cures and their controls; claim 5 as it is then, for buttons with and without words and for the list; the notes above that stay; the join as done (round 2 of RETURN-CREDIT-1, its migration number); all control names and which ran red after the last join; each PostgreSQL file with real counts on the final commit: invoice-words, -charges, -link, time-billing, bill-taken-credits and BILL-TAKEN-1's other files, builder-line-billing, ready-to-bill, owner-clicks-sale, -repair, -distribution, three-in-one; typecheck, production build, architecture; peak database size of the new files; what did not run.

## Join notes for BATCH-260
- **Numbers.** BATCH-259 already holds reader 172 and migrations up to 0258. 169 (and 166 to 168 of RETURN-CREDIT-1) must go above 259's highest: git merges it without a word and the table of rungs alone does not tell. 0255 clashes with `0255_daily_items` by name only: next free is 0259 today; also in the control file, two comments and the kernel note.
- **BATCH-259, trial merge.** `billing-generate.ts`: keep `replacedCharge` AND `chargesFromHandOver`. `plain-refusals.ts`: both comments, both sentences. `surface-composition.ts`: RETURN-CREDIT-1's `cautions` and `earlyNotice`. `billingPageFacts` takes the view as its second argument.
- **MERGE-RECORDS-1.** Its `requireLiveNames` lands after `keepTypedWords` and sees the final lines: right. An open draft blocks a merge, so no draft changes its customer. A record linked under another name afterwards gives fresh words and the quote. The press now locks old invoice lines before the customer; I read only parts of the merge, so race one merge against one press.
- **BILL-LINES-STAGE-1.** Its page catches `openItem.lineSourceChanged` before the sentence of this packet is asked. An amount changed by hand on a draft of a cancelled order would then read as "cancelled". Take the reason from the refusal: `edited`, `removed` and `header` speak first and alone, the stage's words are added; only for the stage itself they replace "Use Bill lines again", which leads nowhere there. `docgen-bill.ts`, `stop?.ended`: `covered.add(lineId)` merges silently and must be `unitId`. A line withdrawn there quotes its words.
- **RETURN-CREDIT-1 round 2** (676f06a0e): conflicts only in ci.yml, package.json and the kernel note. Then: a refused press takes a line off because its goods came back. The words are quoted by the code as it stands (note 2 is about the sentence); add the test the ruling asks for, to the line drafted again.
- **GREEN-TAG-1.** Conflicts in many page files, none in this packet's rules. Any new place where it names a text of an invoice line makes that text a claim by itself; add the place to the short list only when it merely shows it.
- **ONE-DOOR-1.** Refreshing stored totals after a write must leave a change document or not raise a line's revision; else corrected words are refused at Issue. Loud, never wrong. `render.ts` by hand.

## Not verified
Nothing ran on PostgreSQL or in a browser. Run: three unit tests, the real `keepTypedWords` with a stand-in, `draftNameField`, a text check of the controls. Defect 2, the timing of two people, the PDF, the link and the query plans on a large history are read only. The controls were not run red.
