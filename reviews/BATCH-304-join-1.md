Verdict: REVISE
904a4d657e2ddcb5d71ab8c8e39730afc1f78aff

The first read of the join BATCH-304, with git only; no suite was run by me. Read as critical: the eleven merges and the three of batch 303 (each merge made again by git and compared with what was committed), the commits between them, migrations 0489 to 0497 against each piece's text, and the picture of the database before and after. The pieces were not read again.

One must. It is small, it shows no wrong amount, and it lies in a part that is closed in the real sign-in. The rest of the join is clean.

## Musts

1. **A price of what nobody saved is not told at all where the rule says what ends the fee, and the record says it is.**
   - The record (section "What git joined and was not right", What ends a fee): "A price of what nobody saved has nothing handed over and no day written: the agreed end stands, as for a saved record in the same state." The comment at `ServiceRead.endedBy` (`billing-quote.ts`) says the same.
   - What the code does: for a saved record in that state `serviceEndOf` still gives a word (`{kind, at: null, out: 0, back: 0}`, or `{kind: 'onDay', at: null}`), and it goes into the evidence. For "Try it", `comesTo` in `time-price-question-read.ts` (line 263) gives no `endedBy`, so the evidence has none. `calculate` in `packages/domain/src/billing/quote.ts` (line 673) then throws "What ends the service disagrees with the plan". Nothing before it leaves such a rule out: `whyNever` does not know `serviceEnds`.
   - The piece itself proves the refusal: `test/unit/time-price.test.ts`, line 590, "Evidence that says nothing of the end is refused".
   - What a person gets: "Its price could not be worked out." for every line of a type that has one such rule, also for its other rules, because all rules of a type are told or none. Each line is also logged as a fault of the program.
   - No test asks "Try it" of such a rule. `try-it-price*` has none, and `time-price*` asks saved records alone.
   - Cure: whoever asks for something unsaved says that nothing ended it yet, in the same words as `serviceEndOf` for a record without hand-overs. One small function in `service-end.ts`, used by both, keeps them one. Then a test on a made-up type (the agreed time priced to the cent beside the bill of a saved record of the same dates, for `onDay` and for `allBack`), and a control that takes the word away. If it is rather to be left out, then a reason of its own in `TIME_WHYS`, and the record says so.

## Shoulds

1. **The list for the owner says "everything new" and leaves out two things of the database.** The trigger `list_waits` on `ready_set_versions` (0489): no new yes, no taking back and no putting away of a set while a list of the yes before is still under way. And the index `trust_business_change_documents_recent_idx` (0492) on the table of the history, which every save writes. Neither opens anything. One line for both.
2. **`changesInPlace` (`test/helpers/last-function-text.ts`) passes two forms over without a word**, though its comment says that a form nobody taught it is refused: the loop of 0497 (`x.routine::regprocedure`) and the block of 0489 for `opening_bills_read`. No test reads one of these six functions through it today. Whoever does later would read an old text and stay green. Let it refuse a migration that names the function in a block it cannot read.
3. **`asked_short` is answered with "goes with the record", and the table refuses every DELETE** and lets `asked` not be empty. Nothing is erased today. Whoever builds the erasing has to know it; a word in the note of that piece is enough.

## What was asked, point by point

1. **The merges.** Every line that a piece added to `packages` and `apps` and that is not in the joined tree was looked at: about forty. Each was written anew by the join or by a later piece; none was lost. The other way round, no line of batch 303 is gone but those a piece or the record names. Both sides of each conflict are there, once. `under` in a list that is added up now goes on to the question instead of being refused, and is kept to the tree; where a report stood before is left out of such a question (`source-ask.ts`), so no sum over all records stands beside it.
2. **The migrations.** 0490, 0492, 0494, 0495 and 0497 are the text of their pieces, byte for byte. 0489, 0491, 0493 and 0496 differ only where the record says.
   - In the picture 16 functions changed and 31 are new. In the 16 only the lines of the pieces changed. The four stated whole over an older text (`ledger_set_books_start`, `ready_set_step_done`, `record_kept_from_roles`, `paper_kept_from_roles`) lose nothing of 301, 302 or 303.
   - GOODS-ODD-1: the three ticks and the closed parts of 298 and 301 stand. Its four changes are in place, and each stops at another text.
   - The five functions of 0497 are changed last; nothing states them after it.
   - 0496 tells each line at home as `ledger_record_pl` does, with the decimals of the home currency, and compares the balances at home too. `home_amount` is worked out by the database and is never empty for a line.
3. **Rights and doors.** The record's numbers are right: 4 tables with no right for any login, 31 functions, 14 for a login, no login or role. 159 closed parts stand and 11 are new. `openPapersHome` and `preparesMore` are shut, the first in the database and in the words of the set. An app gets neither tick on goods, in the database and in the program alike, and the three tables refuse an app as the person who wrote. I found nothing open that the record does not say.
4. **Companies apart.** A sum under a record is of one company, rests on the whole list of each type it goes through, and is refused to who sees only their own, also where "own" passes down a tree: both go by the same plan. A cell and a way have one name for the company, and a way that is sent opens there. The goods used and the notes on them ask the company in every step. No act of the joined pieces that a person alone may do was given to a workflow or an app.
5. **Controls and limits.** The three new controls fall for the reason they name; that of the currency was put right for it. The older controls that moved ask the same of the new text. **`record-parts-budget`:** right as it is. The goods used on a record are a list that reads by itself and that a company places; the other parts keep the limit they had, and this one pays what a list pays. No limit was raised.

**Missing in "What git joined and was not right":** only what must 1 says.

## Rule zero

Kept in what the join wrote. It adds no page, type or trade by name; the type of what lies in stock is asked in one place now.

## For the owner

Nothing opens with this join but what the record lists under "Live from the first day". The three questions that wait for a yes are the ones the record names.
