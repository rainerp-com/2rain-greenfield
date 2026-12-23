# INVOICE-WORDS-1 — An invoice drafted from other records says what is billed, and a person may correct those words

Status: IN PROGRESS (review round 3 done, part 1 accepted; round 4, the finishing lane, runs)
CI tier: pending full
Branch `packet/INVOICE-WORDS-1`; it holds RETURN-CREDIT-1 2d18ed5a1 (round 5 part 1), and with it BILL-TAKEN-1 and packet/BATCH-260 bbdf07244. Money: Critical (Issue's fence); no amount changes. **No migration, permission, role or grant of its own.** Surface reader rung 184 (ruled in round 4); shards as the script packs them.

## What existed, what was missing, what this builds
- Existed: a drafted line carried text only from a declared `copy`, which neither the Customize form nor the AI drafter could declare; Bill time and rated charges wrote their own. Issue compared only the line's revision, so any edit was refused, by its key alone.
- Built, no new change kind: an optional `words` on a billing button (`declareDocumentGeneration`, Bill lines and Collect): the row's own text, else the name and code of the record it links to, into one text field of the invoice line. Generic: any owner-built record, no industry named.
- Shared: `packages/postgres-provider/src/supplied-line-words.ts` (**`editsSinceClaim`** tells corrected words from a changed claim, for the fence, all suppliers and Ready to bill) and `keepTypedWords` inside the one writer. `claims`, `replaces` and `said` are required there, so a supplier that forgets them does not compile.

## Claims
1. A drafted line says what is billed, as a copy of that moment: on the draft, the issued invoice, its PDF and the customer's link. A long text is cut at a word with "...". Time, charges and what was taken speak as before.
2. The form and the assistant offer "Words on the invoice line", filled in with what fits, changeable, or none. The preview and the approver's text say it.
3. Issue accepts a line on which only words changed. The proof is the line's own change history: every revision since drafting must have a change document, and none may touch another field. The published design decides which fields are words (`wordFieldIds`): a text that a check, formula, tax code, posting role, filter or unknown reader reads, or that a button COPIES (a unit, a serial number, an order number), is part of what is billed. An amount changed and changed back is still refused.
4. Every refusal of the fence names the line and the way out ("Use “Bill lines” again to put back what is billed"), only to a person who may read the invoice's lines; the message key stays `openItem.lineSourceChanged`.
5. Pressing again keeps typed words only while the button would still say the same: same amount, account, tax and copied values, same numbers and earned day of the billed row, and the same words as it wrote then. Otherwise the line gets fresh words and the press quotes the typed ones, to those who may read the invoice's lines. **A button that writes no words on a line** (none chosen, a name not found or not readable, every button live before this packet, a rule of one price) cannot tell that way: there they stay only while no text, link, number, date or choice of the billed row changed since the line was drafted, by its change history; its stage, a yes/no and its place do not count. A line of what was taken keeps them by its slip line, while the goods it names on the order are as they were. Bill lines, Collect, Bill time and Generate charges share this one rule. Words of a line that was only taken off (goods back, line removed) are quoted once, as gone.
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
- Its notes 1 and 2: done; notes 3 to 7 listed below. Ruling 4's test (corrected words, goods back, the line taken off: quoted once, truthfully) stands in `bill-taken-credits`.

## Review round 3 (REVISE at 2e185492a), answered; part 1
- **The defect**, true, red first on PostgreSQL (`invoice-words-rates`): under a rule of several prices "Loader 7, first four weeks" stayed on the charge of Loader 8. Each supplier now states whether its words NAME what is billed (`ReplacedLine.names`, required): Bill lines and Collect yes; Generate charges and Bill what was taken no, so there the record itself is compared. Bill time as before.
- **The same harm by another way, found by that test:** an exchanged unit leaves the hire's own record as it was. The service-use provider answers whether the same thing is still out since the line was drafted (`serviceUseSameThings`, from `booking_owner_usage`; no migration, no right). A return keeps the words.
- **A changed link** has its own test by a real action with history (`invoice-words-other-link`), red when links leave the comparison.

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
- Drafts of Bill time, Generate charges and Bill what was taken still have no name before their number.
- The customer and currency of an invoice cannot be changed on the pages, so that refusal has no page test.
- An earned day that stands on the record's header, not its line, is not compared when words are kept.
- "Type the words on the draft" is still said for a line whose typed words were kept.

## Controls (`test/evidence/INVOICE-WORDS-1.expected-red.json`, 29)
- **New in round 3, 4 of 4 red for their own reason and restored:** `invoice-words-rates-name-nothing`, `-exchanged-unit`, `-another-link`, `-slip-names-nothing`. Run again red, because their code or tests moved: `-silent-button-cannot-tell`, `-taken-line-by-its-slip`, `-taken-off-said-truly`.
- **On the joined tree, red for their own reason and restored (18):** the new `-stage-before-change` and `-corrected-still-drafted`; `bls-refusal-reason-hidden` and `taken-line-total-listed`, re-pointed; `-rates-name-nothing`, `-slip-names-nothing`, `-exchanged-unit`, `-line-named-to-readers-only` (one more test named), `-reader-rung`, `-rule-reads-it`, `-sentence-on-the-page`, `-field-filled-once`, `-a-copy-is-a-claim`, `-name-in-its-own-field`, `-amount-is-a-claim`, `-every-revision-told`, `-removed-line-said`, `-fresh-when-the-button-says-another`. The last one first showed that a test of Collect leaned on another's records: two tests now bill a customer of their own.
- Red in round 2 and not run on the join: `-stage-is-no-change`, `-list-says-the-notes`, `-unique-name-not-given`, `-correction-not-lost`, `-carried-words-still-typed`, `-other-numbers-same-amount`, `-unreadable-name`, `-corrected-is-not-touched`, `-kept-for-the-same-claim-only`. `s3b-issue-fence` did not run.

## Gates of round 3 (sandbox PostgreSQL 16, Chromium, Node 22.22.2)
- **PostgreSQL on the join 24c500730: 51 files, 269 tests passed, 3 clicked files red.** `owner-clicks-sale` and `-unit-exchange` met a 15 s page timeout while four suites ran side by side; run again on a8b9b9fc1 both are green. **`owner-clicks-add-boxes` is red on plain packet/BATCH-260 (bbdf07244) too:** "a box was offered a second time", most likely the box PART-FOR-JOB-1 adds, which this test does not tick. The batch's to repair.
- On a8b9b9fc1 (batch 260 as it is now): `invoice-words` 19, `-rates` 1, `-charges` 1, green.
- Unit on 24c500730: 1,208 + 1,186 + 1,348 passed; one red, the shards were not packed: packed since, green. Compiler and agent: 351 passed; the two compile-time budgets need an idle machine and gave no answer here.
- Architecture: boundaries pass; live target and hygiene 25 of 26, the matrix-lock test needs real Docker. `tsc`, eslint, prettier, `regen-shared --check` clean.
- Red first on the reviewed code: `invoice-words-rates`, for the review's reason and for the exchanged unit. **Not run:** hosted CI, the full matrix.

## The join (review round 3, part 2)
- **Migration:** this branch's copy `0255_supplied_quantity_claims.sql` is deleted; RETURN-CREDIT-1's 0261 is the one. Database snapshots are RETURN-CREDIT-1's, unchanged.
- **Which refusal speaks at Issue** (`#suppliedFence`, `LINE_REFUSAL_ORDER`): all lines are looked at first. What a person did to the invoice (a value edited, a line taken off, the customer) comes first; then a stage that is not billed, for Collect too, named with the way back, to who may read such records; then a source that moved. Booking cursors are compared last, because a refused one can end the transaction. BILL-LINES-STAGE-1's words about the stage and the cancellation follow the sentence; a stage is said once, by the words that name the record. The assistant says the same sentence.
- `asDrafted` gets the real `suppliedClaims`: a line with corrected words still stands on its draft for Cancel, the unbilled list and Issue.
- **A merge against a press**, on two connections and in both orders, both waiting for the customer: no circle; the press drafts, the merge asks to be looked at again (`merge-owed`). `lineBillingMember` takes `{ total, states, words }`; `draftLineBilling` the stages, then the words.
- Two controls re-pointed at moved text: `bls-refusal-reason-hidden`, `taken-line-total-listed`; `bill-stages`' test of a line taken off by hand expects this packet's sentence, as BATCH-260-NOTES rules.
- **For the integrator:** a write that raises a billed line's revision without a change document (a refresh of stored totals) makes Issue refuse corrected words, and costs typed ones, quoted, where the button names nothing. READ the reader list again after the next join: 169 and 179 are gone, 184 is ruled.

## Test it yourself
1. In Customize, "Bill lines on an invoice": choose an order type and leave "Words on the invoice line" as filled in. Read the preview, approve, go live.
2. On an order with two products press Bill lines. Open the draft from the invoice list by its name: each line says its product and code.
3. Correct one line's words, save, press Bill lines again: "Nothing new to bill", and your words stay. Change that product on the order and press again: the new words, and yours quoted.
4. On another draft change an amount and press Issue: the page names the line and says to use Bill lines again.
5. Or watch it (2 minutes): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/invoice-words.test.ts`
