Verdict: ACCEPT
2022dd7b203dedfb8b44293994c4a9c4d4899f3a

Read: the difference 94fede22f7..2022dd7b20 (28 files, +1,051), with git only. Nothing was executed; what is said of tests and controls comes from reading them, and which runs were green comes from the packet's record.

The one must and the six shoulds of the last read are cured. The code may be joined. **It cannot be joined as it stands, though: section "For the joiner", points 1 to 3, names three places where newer bank and currency work has changed what this packet rests on. Point 1 shows itself only when somebody takes balances back.**

## Musts

None in this commit.

**M1 of the last read (old months out of order) is cured by its cause, in the ledger itself:**
- *Coming in:* `ledger_opening_plan` refuses a month while a later one of the same currency stands (`laterStands`). It is worked out again at the press, after the company's books are locked.
- *Going back:* `ledger_opening_back_plan` refuses a month while a later one stands, on the same path.
- *The order of the job:* each month has a place of its own (`inOrder`, `wave`). In: first month first. Back: last month first. One after another, also where two servers work on the job. Where one stays, the ledger keeps all before it.
- *Said before the yes:* `turnedMonths` refuses the whole list, so there is no "New 5 records" any more. Before taking back, the page names the months of another list that stand on this one.
- *The figures of the last read:* June to December first, then January to December. Now nothing of the second list comes in, 30 June stays at 900.00. After the first list is taken back, the whole year comes in and each month end is as listed.
- *Test:* `moving-over-order`, with every month end by plain sums: half a year then the whole; a list looked at before and pressed after; April stays, so January to March stay too and 31 May and 30 June say what stood in April; months of another list on top.
- *Controls:* `moving-over-month-under-later` takes the first refusal away and turns red because three months are saved ("Saved: 3. Not saved: 3"). `moving-over-month-back-last-first` takes the second away and turns red because five go back over the one that stays ("Taken back: 5. Stay: 1."). Each falls for its own reason. The other cases they name fall because they start from books that are then different; the manifest says so.

**The shoulds:**

| | Cured? | Proven by |
|---|---|---|
| S1 the balances are bound to the yes | Yes. The mark of day C goes with each month and the ledger compares it under the lock. The two marks come together or not at all | `moving-over-order`: balances taken back and corrected in between, 0 of 6 come in |
| S2 "Go on with the rest" | Yes, for months, accounts and papers | `moving-over-order`, 6 months and twice 90 records; each paper once (180.00) |
| S3 the list before a month is closed | Yes, one phrase | `moving-over-read` |
| S4 the sum by side | Yes: 500.00 and 200.00 read "together 300.00 debit" | unit `file-rows`, both ways and 0.00 |
| S5 a list that begins in the middle of the year | Yes, said | unit and `moving-over-order` |
| S6 a journal type of the test | Yes, with other words for its sides and kinds | `moving-over-own-type` |

**The clean branch:** the tree of 94fede22f7 is exactly the tree of c9aab3bebf that I read. The old branch has only two notes for the builder since. None of the ten commits after it holds a compiled file.

**No new fault in money found:**
- *Balances twice:* the ledger still refuses a second list of one currency; not touched.
- *A closed month:* asked first, in and back. A closed month in the middle stays, and so do all before it.
- *Another currency:* later months and the mark are asked for one currency alone; the unit test has US dollars beside Canadian.
- *Taken back:* two entries or none. Day C and every day after stay the same in every case of the new test.
- *A stop:* done months keep, the rest go on in order; what was sent and has no answer lets no later one pass.

## Shoulds

1. **A control for the mark of the balances (S1).** It guards money and has a test, but no control that takes `ledger.openingRefused: held` away. Cheap to add at the join.
2. **The last kill of `moving-over-month-back-last-first`** expects "type uuid". That is only an accident of the case before it. Leave that one out or let the case start from its own books.

## What must be true before its `step` opens

`step` is closed today, and stays so by itself: in the program, and in the database at BATCH-294 (`0432`, the member `step` of the three kinds). Before it opens:
1. Points 1 to 3 below are done, and taking back is tested with the new matching of bank lines, also for a line that is on no reconciliation yet.
2. **Money in another currency is answered.** After CURRENCY-1 the ledger takes balances and old months in the company's home currency only (`currency_may_enter` knows `openItem.carryIn` alone among the openings). A company with a US dollar account or US dollar papers cannot bring its balances in: the account takes no Canadian amount, and the papers in dollars are missing from what customers owe in Canadian. It is refused, nothing is booked wrongly. But it must be said at the look in plain words with what to do, or be built.
3. The owner has said yes to the list in the record, above all to the ledger taking entries from before the books start.
4. It is tried once by a person of the real sign-in who has just the rights it asks (Post of the journal, post, read the books), and by one who lacks one of them.
5. `fixed` and `makeMissing` are looked at again, as said in the first read: a value nobody sees in the file, and records of another type.
6. BOOKS-START-1 carries this version of the months, not its older one (point 6).

## For the joiner

Compared by reading: BATCH-294 at e57bcda86d (migrations to 0433), BATCH-295 as it stands at ea877db0c4 (0426 to 0429, still its own numbers), CURRENCY-1 at efe190b0f1 (0416 to 0420), BOOKS-START-1 at 40939b114e. There is no branch BATCH-296 yet to read.

**Must be changed by hand:**

1. **Taking back would break, and only when pressed.** `ledger_opening_back_plan` (`0413:270-274`) finds matched bank lines through `bank_reconciliation_matches.reconciliation_id`. BATCH-294's `0427` drops that column. The migration still installs, since the body is not checked then; each review or press of taking back balances or a month ends in a fault. Cure: from the match by its `line_id` to `bank_statement_lines` (held) and the reconciliation, all as LEFT JOIN, and the account from `bank_match_sets`. **A match on no reconciliation counts too**, else balances are said to be free that are not (the guard of 0427 would then stop the press with other words). `moving-over-edges.test.ts:126` writes the old columns and must be written anew. The control "balances under a bank match" goes with it.
2. **`bank_open_lines`: the phrase is not in the text of `0427`,** so the migration stops there, loudly. New place: beside `AND j.entry_id NOT IN (SELECT north_star_internal.bank_netted(r.company_id, r.period_end))`. From day C on `bank_netted` already leaves a month and its opposite out, by the link between them; for a statement that ends before day C it does not, so the phrase is still needed. Ask `moving-over-read` also for `bank_match_lookup`, `bank_match_review` and the proposals of `bank_reconciliation_review`, which are new or said anew there. The phrase for `bank_source_not_matched` fits both `0427` and CURRENCY-1's `0419`.
3. **`ledger_write_entry` after CURRENCY-1 (`0419`): six of the eight phrases fit, two do not.** The first (the line `reverses uuid; planned boolean; BEGIN`: more variables follow there now) and the seventh (the accounts of papers: a further exception stands behind it now). Both stop loudly. Put `OR old` into the same exception, so that it holds for old months alone. The phrases of all other functions fit BATCH-294 and CURRENCY-1 by their text.
4. **`entry-take-back-reasons.test.ts` (BATCH-294) asks for every reason of an entry.** Six are new: `opening.balances` and `opening.history` stand; `opening.balancesBack`, `opening.historyOut`, `opening.historyBackOut` take back and are known by `reverses_entry_id`; `opening.historyBack` takes back **without** that link. It nets all the same, because each of the two pairs nets by itself. Say that there.
5. **What CURRENCY-1 then does with the two kinds of entry** (point 2 of the section above): decide it before the join, so that the refusal stands with its words. Tests that bring a list in a second currency need the answer.

**Order and numbers:**

6. BOOKS-START-1 was built on 94fede22f7 and holds the older `0413` without the refusals of M1. Join this packet first and take its `0413` whole; `file-import-jobs.ts`, `opening-balances-step.ts` and `old-books-step.ts` are merged from the common base 94fede22f7, not taken from one side.
7. The branch's `0408` to `0411` are BATCH-294's `0421`, `0422`, `0424`, `0425`; take those of the batch. This packet's own are `0412_books_in` and `0413_moving_over`. The record's "provisional 0433" is taken. They go behind the last of 295, 296 and CURRENCY-1, in this order, with nothing between them that says `bulk_job_undo`, `bulk_job_mark`, `bulk_job_rows`, `bulk_job_kept` or `record_file_import` anew. I found none in the branches read; look again in 296.
8. The file numbers stand in `BOOKS-IN-1.expected-red.json` (12), in the lists of `EXCEL-IN-1` (5), `BULK-1` and `IMPORT-FILE-1`, in `record-state-writers.test.ts` (3), in `books-in-design.test.ts` and in the record.
9. After the join compare the texts of all functions named in 0412 and 0413 with those before it. Each may differ by its phrase and nothing else. This finds a function that somebody says whole again after this packet.

**To be made anew, never picked from one side:** the database picture; `company-rule-pins`; `CLASSIFIED` (this packet adds two since the last read); `ci.yml` shards, `package.json` and `run-matrix.sh` (877 to 883 may be taken by others: number them on); `reachability-producers`; `reader-rungs` (292). Keep every line of both sides in `step-catalog`, `step-engines`, `serving-gateways`, `refusal-words`, `staff-kind-fields`.

**Look at after the join:** the `declarations` step, which the record says is red here in `assistant-endpoint.ts` and `serving-gateways.ts` and green on main. BATCH-294 has a cure of the same sort in its last code commit.

**Run at the join, and what each could find:** `moving-over*` (7 files) with point 1 to 3; `books-in-*`; `bank-match*` and `bank-reconciliation*` for the phrases; `currency-*` for the writer; the controls of this packet whose file was changed by hand. The rest is for the full run of the batch.

**For the owner,** changed since the last list, true against the migration: `ledger_apply_opening` refuses two things more (a month under a later one; a list held against other balances than those that stand); `ledger_moving_in` also tells the ID of the journal of each old month, to the same people as before; `bank_source_not_matched` leaves old months out. No new function, right, login or table.
