# INVOICE-WORDS-1 — An invoice drafted from other records says what is billed, and a person may correct those words

Status: IN PROGRESS
CI tier: pending full
Branch `packet/INVOICE-WORDS-1` from `packet/BATCH-256` e785aab0c; at the end it holds BATCH-258 18f22d472 and RETURN-CREDIT-1 b30e1ad74 (with BILL-TAKEN-1). Money: Critical (Issue's fence); no amount changes. **No migration, permission, role or grant of its own.** Surface reader rung 169; shards 271 and 272, provisional.

## What existed, what was missing, what this builds
- Existed: a drafted line carried text only from a declared `copy`, which neither the Customize form nor the AI drafter could declare; Bill time and rated charges wrote their own. Issue compared only the line's revision, so any edit was refused, by its key alone.
- Built, no new change kind: an optional `words` on a billing button (`declareDocumentGeneration`, Bill lines and Collect): the row's own text, else the name and code of the record it links to, into one text field of the invoice line. Generic: any owner-built record, no industry named.
- Shared: `packages/postgres-provider/src/supplied-line-words.ts` (**`editsSinceClaim`** tells corrected words from a changed claim, for the fence, all suppliers and Ready to bill) and `keepTypedWords` inside the one writer. `claims`, `replaces` and `said` are required there, so a supplier that forgets them does not compile.

## Claims
1. A drafted line says what is billed, as a copy of that moment: on the draft, the issued invoice, its PDF and the customer's link. A long text is cut at a word with "...". Time, charges and what was taken speak as before.
2. The form and the assistant offer "Words on the invoice line", filled in with what fits, changeable, or none. The preview and the approver's text say it.
3. Issue accepts a line on which only words changed. The proof is the line's own change history: every revision since drafting must have a change document, and none may touch another field. The published design decides which fields are words (`wordFieldIds`): a text that a check, formula, tax code, posting role, filter or unknown reader reads, or that a button COPIES (a unit, a serial number, an order number), is part of what is billed. An amount changed and changed back is still refused.
4. Every refusal of the fence names the line and the way out ("Use “Bill lines” again to put back what is billed"), only to a person who may read the invoice's lines; the message key stays `openItem.lineSourceChanged`.
5. Pressing again keeps typed words only while the button would still say the same: same amount, account, tax and copied values, same numbers and earned day of the billed row, and the same words as it wrote then. Otherwise the line gets fresh words and the press quotes the typed ones, to those who may read the invoice's lines; so does Generate charges. A line of what was taken keeps them by its slip line.
6. A name the person pressing may not read is not copied, and the press says so. Only text fields can be chosen, so never an amount, a cost or a pay rate.
7. A draft made by a button with words is named "Acme · CAD 140.00 on 2026-12-22", only in the field that names the invoice type. If there is none, or another button fills it, it gets no name; preview and approver's text say which. It never names the billed record, which a reader of invoices may not be allowed to open.
8. Published designs keep their bytes and digests. An owner adds, changes or removes words of a live button under Customize, "Words on the invoice line of a button you already have"; the assistant can too. Its open drafts get them at the next press; issued invoices never change.
9. Corrected words, on a line or on the draft itself, do not keep a record off "Ready to bill".

## Review round 1 (REVISE at cf3daa0d2), answered
- **B1**, true: claim 5. A word carried to a new line also lost its origin, so a later press dropped it unsaid; the claim now keeps a digest of what the button said (`sources[0].said`, no migration).
- **B2**, true: claim 7. The compiler writes the field (`draftNameFieldId`); an authored one is refused.
- Ruling 3: copied values are claims. Notes 1, 4, 5 and 7: done; note 6: copied values are tested, another role or tax code is not. Note 2 (the name keeps the first amount) and note 3 (the first text is suggested) stay: a stored name states the day it was made; the brief asks for the line's own text first.
- Join: BILL-TAKEN-1's migration follows BATCH-258's as 0255; `takenDescription` alone fills a taken line.

## Decisions, one line each
- Only buttons with words name their drafts, so older designs, and "Bill what was taken", behave as before.
- Two texts named alike are suggested as words only when one is the first text of its line; two "Serial" fields are not.
- A field one button copies into is a claim for every button of that invoice type.
- `docgen-time.ts`: the length limit of the time text was always 240; it now uses the field's real length.

## Not done, listed
- Drafts of Bill time, Generate charges and Bill what was taken still have no name before their number.
- The customer and currency of an invoice cannot be changed on the pages, so that refusal has no page test.
- An earned day that stands on the record's header, not its line, is not compared when words are kept.
- BILL-LINES-STAGE-1: "Use Bill lines again" is untrue in a stage that is not billed; a line withdrawn there quotes its words and does not bring them back.

@@GATES@@

## Test it yourself
1. In Customize, "Bill lines on an invoice": choose an order type and leave "Words on the invoice line" as filled in. Read the preview, approve, go live.
2. On an order with two products press Bill lines. Open the draft from the invoice list by its name: each line says its product and code.
3. Correct one line's words, save, press Bill lines again: "Nothing new to bill", and your words stay. Change that product on the order and press again: the new words, and yours quoted.
4. On another draft change an amount and press Issue: the page names the line and says to use Bill lines again.
5. Or watch it (2 minutes): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/invoice-words.test.ts`
