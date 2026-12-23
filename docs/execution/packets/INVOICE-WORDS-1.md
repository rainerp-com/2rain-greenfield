# INVOICE-WORDS-1 — An invoice drafted from other records says what is billed, and a person may correct those words

Status: IN PROGRESS (round 2 done; review round 3 and the join with RETURN-CREDIT-1 are a new lane's)
CI tier: pending full
Branch `packet/INVOICE-WORDS-1` from `packet/BATCH-256` e785aab0c; at the end it holds BATCH-258 18f22d472 and RETURN-CREDIT-1 b30e1ad74 (with BILL-TAKEN-1). **RETURN-CREDIT-1's later tip is NOT merged:** it is REVISE again and its round 3 runs; see Join notes. Money: Critical (Issue's fence); no amount changes. **No migration, permission, role or grant of its own.** Surface reader rung 169, to be moved at the join; shards 271 and 272, provisional.

## What existed, what was missing, what this builds
- Existed: a drafted line carried text only from a declared `copy`, which neither the Customize form nor the AI drafter could declare; Bill time and rated charges wrote their own. Issue compared only the line's revision, so any edit was refused, by its key alone.
- Built, no new change kind: an optional `words` on a billing button (`declareDocumentGeneration`, Bill lines and Collect): the row's own text, else the name and code of the record it links to, into one text field of the invoice line. Generic: any owner-built record, no industry named.
- Shared: `packages/postgres-provider/src/supplied-line-words.ts` (**`editsSinceClaim`** tells corrected words from a changed claim, for the fence, all suppliers and Ready to bill) and `keepTypedWords` inside the one writer. `claims`, `replaces` and `said` are required there, so a supplier that forgets them does not compile.

## Claims
1. A drafted line says what is billed, as a copy of that moment: on the draft, the issued invoice, its PDF and the customer's link. A long text is cut at a word with "...". Time, charges and what was taken speak as before.
2. The form and the assistant offer "Words on the invoice line", filled in with what fits, changeable, or none. The preview and the approver's text say it.
3. Issue accepts a line on which only words changed. The proof is the line's own change history: every revision since drafting must have a change document, and none may touch another field. The published design decides which fields are words (`wordFieldIds`): a text that a check, formula, tax code, posting role, filter or unknown reader reads, or that a button COPIES (a unit, a serial number, an order number), is part of what is billed. An amount changed and changed back is still refused.
4. Every refusal of the fence names the line and the way out ("Use “Bill lines” again to put back what is billed"), only to a person who may read the invoice's lines; the message key stays `openItem.lineSourceChanged`.
5. Pressing again keeps typed words only while the button would still say the same: same amount, account, tax and copied values, same numbers and earned day of the billed row, and the same words as it wrote then. Otherwise the line gets fresh words and the press quotes the typed ones, to those who may read the invoice's lines. **A button that writes no words on a line** (none chosen, a name not found or not readable, every button live before this packet, a rule of one price) cannot tell that way: there they stay only while no text, link, number, date or choice of the billed row changed since the line was drafted, by its change history; its stage, a yes/no and its place do not count. A line of what was taken keeps them by its slip line. Bill lines, Collect, Bill time and Generate charges share this one rule. Words of a line that was only taken off (goods back, line removed) are quoted once, as gone.
6. A name the person pressing may not read is not copied, and the press says so. Only text fields can be chosen, so never an amount, a cost or a pay rate.
7. A draft made by a button with words is named "Acme · CAD 140.00 on 2026-12-22", only in the field that names the invoice type. If there is none, another button fills it, or no two invoices may share it, it gets no name; preview and approver's text say which. It never names the billed record, which a reader of invoices may not be allowed to open.
8. Published designs keep their bytes and digests. An owner adds, changes or removes words of a live button under Customize, "Words on the invoice line of a button you already have"; the assistant can too. Its open drafts get them at the next press; issued invoices never change.
9. Corrected words, on a line or on the draft itself, do not keep a record off "Ready to bill". The list shows what each press said beside its amount, quoted words included; who may not read prices and invoices does not see the list at all.

## Review round 1 (REVISE at cf3daa0d2), answered
- **B1**, true: claim 5. A word carried to a new line also lost its origin, so a later press dropped it unsaid; the claim now keeps a digest of what the button said (`sources[0].said`, no migration).
- **B2**, true: claim 7. The compiler writes the field (`draftNameFieldId`); an authored one is refused.
- Ruling 3: copied values are claims. Notes 1, 4, 5 and 7: done; note 6: copied values are tested, another role or tax code is not. Note 2 (the name keeps the first amount) and note 3 (the first text is suggested) stay: a stored name states the day it was made; the brief asks for the line's own text first.
- Join: BILL-TAKEN-1's migration follows BATCH-258's as 0255; `takenDescription` alone fills a taken line.

## Review round 2 (REVISE at 85f3ad750), answered
- **Defect 1**, true, red first for Bill lines (a button without words, a name not readable), Collect and Generate: claim 5. The ruling names texts, links, numbers and dates; a choice ("Red") counts too, because a person can describe it. An internal note counts as a text: losing words with a quote is the safe side.
- **Defect 2**, true, red first on the page: claim 9.
- Its notes 1 and 2: done (claims 5 and 7). Not done, "nothing wider": notes 3 to 7, listed below.
- Two lanes of this ID built the same fixes at the same time; both sets of tests are kept.
- Ruling 4's test (corrected words, goods back, the line taken off: quoted once, truthfully) stands in `bill-taken-credits` on this base; the merge itself waits, see Join notes.

- **Review round 3 (REVISE at 2e185492a) is a new lane's:** words that name another machine stay under a rule of several prices, because its own words name only rates; and both tests of a changed link write it without a change document. Nothing of it is changed here.

## Decisions, one line each
- Only buttons with words name their drafts, so older designs, and "Bill what was taken", behave as before.
- Two texts named alike are suggested as words only when one is the first text of its line; two "Serial" fields are not.
- A field one button copies into is a claim for every button of that invoice type.
- `docgen-time.ts`: the length limit of the time text was always 240; it now uses the field's real length.

## Not done, listed
- A line with corrected words that was taken off by hand comes back with the button's words, unsaid.
- A copied serial "007" that becomes "7" counts as the same when words are kept (`keepTypedWords`); Issue tells them apart.
- Bill time names the first and last day only: a middle day that moves keeps the words. Where a button does write words, a typed addition that only another text of the record contradicts stays.
- Words stay when only the header of the billed row, or the name of the product it links to, was changed: the billed row is what is compared.
- "What ... was billed from changed" is also said when the record only left the stage it is billed in.
- Drafts of Bill time, Generate charges and Bill what was taken still have no name before their number.
- The customer and currency of an invoice cannot be changed on the pages, so that refusal has no page test.
- An earned day that stands on the record's header, not its line, is not compared when words are kept.
- "Type the words on the draft" is still said for a line whose typed words were kept.

## Controls (`test/evidence/INVOICE-WORDS-1.expected-red.json`, 23)
- **New in round 2, 5 of 5 red for their own reason and restored:** `invoice-words-silent-button-cannot-tell`, `-stage-is-no-change`, `-list-says-the-notes`, `-unique-name-not-given`, `-taken-off-said-truly`.
- **Older, run again red and restored, because new tests fall with them or their code moved (6 of 6):** `-correction-not-lost`, `-carried-words-still-typed`, `-other-numbers-same-amount`, `-unreadable-name`, `-corrected-is-not-touched`, `-kept-for-the-same-claim-only`.
- These eleven ran on the trial join, whose code of this packet is the same. Not run again: `-amount-is-a-claim`, `-every-revision-told`, `-removed-line-said`, `-line-named-to-readers-only`, `-rule-reads-it`, `-sentence-on-the-page`, `-reader-rung`, `-field-filled-once`, `-fresh-when-the-button-says-another`, `-a-copy-is-a-claim`, `-name-in-its-own-field`, `-taken-line-by-its-slip`. `validate`: OK, 5,666 entries.

## Gates (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- **PostgreSQL, all on the final code (8555b7f45): 20 files, 104 tests, 0 failed.** `invoice-words` 18, `-charges` 1, `-link` 1, `time-billing` 12, `-invoice-type` 1, `bill-taken` 23, `-drafts` 1, `-credits` 12, `-credits-walk` 2, `builder-line-billing` 4, `ready-to-bill` 13, `-refusals` 8, `three-in-one-rental` 1, `-repair-billed` 1, `-together` 1, and the clicked `owner-clicks-sale`, `-repair`, `-distribution`, `-add-boxes`, `-return-credit`, 1 each.
- Red first on the reviewed code: the new cases of `invoice-words`, `-charges` and `ready-to-bill`, each for the review's reason.
- `tsc` 0 errors, production build 0, eslint and prettier clean on touched files, `regen-shared --check` current. Database of `ready-to-bill`: 123 MB; the others not measured.
- **Unit:** part 1 whole, 1,163 tests, 0 failed. Touched files: `invoice-words` 13, `g16-linked-reads-s2` 29, `ready-to-bill` 8, green. **Parts 2 and 3 did not finish:** run side by side they were killed for lack of memory; their eight reds (`customize-forms`, `line-fill`, `line-logical-field`, `invoice-words`, `language-conformance-ledger`, `line-rows`, `linked-step`, `match-variance`) are green alone.
- **Architecture:** boundaries pass; `expected-red-live-target` 13 green; `repository-hygiene` 12 of 13: number 9 (matrix lock deadline) is red here, as RETURN-CREDIT-1's record says of this sandbox. The other architecture files did not run.
- **Not run:** hosted CI, the full matrix, the rest of unit parts 2 and 3, compiler and agent suites, the other `three-in-one` files, the twelve controls named above.

## Join notes (tried in the sandbox with RETURN-CREDIT-1 924abe6fe and BATCH-259 up to BOOKED-NUMBER-1; not pushed)
- It typechecked and all controls still found their text; `invoice-words` (18) and `invoice-words-charges` (1) were green there. By hand: keep `replacedCharge` AND `chargesFromHandOver` (`billing-generate.ts`); both comments of `plain-refusals.ts`; `const mutation = new PostgresTrustService(` (no `await`) after that branch's `told` (`open-item-capability-executor.ts`); the row "A line a button drafted" of the kernel note; their migration number and their side of every derived file, then `regen-shared --after-merge`.
- **Silent unless the test runs:** `g16-linked-reads-s2.test.ts` names files by place: `supplied-line-words.ts` is `files[6]`, verification `files[8]`, the loop `slice(8)`.
- **Reader:** 169 must stand above the highest rung of ANY family on the batch; git does not tell.
- **BILL-LINES-STAGE-1:** a line withdrawn there quotes its words as gone. `fieldsMoved` never counts the stage, so a closed order alone never costs a person their words. "Use “Bill lines” again" is untrue in a stage that is not billed: give the stage its own kind beside `source`.
- **Totals (TOTALS-KEPT-1, ONE-DOOR-1):** a refresh that raises the revision of a billed line without a change document costs its words, quoted, where the button writes none.

## Test it yourself
1. In Customize, "Bill lines on an invoice": choose an order type and leave "Words on the invoice line" as filled in. Read the preview, approve, go live.
2. On an order with two products press Bill lines. Open the draft from the invoice list by its name: each line says its product and code.
3. Correct one line's words, save, press Bill lines again: "Nothing new to bill", and your words stay. Change that product on the order and press again: the new words, and yours quoted.
4. On another draft change an amount and press Issue: the page names the line and says to use Bill lines again.
5. Or watch it (2 minutes): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/invoice-words.test.ts`
