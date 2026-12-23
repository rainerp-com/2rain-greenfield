# INVOICE-WORDS-1 — An invoice drafted from other records says what is billed, and a person may correct those words

Status: IN PROGRESS
CI tier: full
Branch `packet/INVOICE-WORDS-1` from `packet/BATCH-256` e785aab0c. Money: Critical (Issue's fence); no amount changes. No migration, permission, role or grant. Surface reader rung 156 and shards 252 and 253, provisional.

## What existed, what was missing, what this builds
- Existed: a drafted line carried text only from a declared `copy` (`docgen-bill.ts`), which neither the Customize form nor the AI drafter could declare; Bill time and rated charges wrote their own. Issue compared only the line's revision, so any edit was refused, by its key alone.
- Built, no new change kind: an optional `words` on a billing button (`declareDocumentGeneration`, Bill lines and Collect): the row's own text, else the name and code of the record it links to, into one text field of the invoice line. Generic: any owner-built record, no industry named.
- The shared functions are in `packages/postgres-provider/src/supplied-line-words.ts`: **`editsSinceClaim`** tells corrected words from a changed claim, for the fence and all four suppliers (through `suppliedLineStates(..., suppliedClaims(view, rows))`); `wordsOfRows` reads the words; `keepTypedWords`, inside the shared writer, keeps typed words. BILL-TAKEN-1 and others: pass `suppliedClaims`, `view` and `replaces`.

## Claims
1. A drafted line says what is billed, as a copy of that moment: on the draft, the issued invoice, its PDF and the customer's link. A long text is cut at a word with "...". Collect says the record's own name; time and charges speak as before.
2. The form and the assistant offer "Words on the invoice line", filled in with what fits, changeable, or none. The preview and the approver's text say it.
3. Issue accepts a line on which only words changed. The proof is the line's own change history: every revision since drafting must have a change document, and none may touch another field. Which fields are words comes from the published design (`wordFieldIds`): a text that a check, formula, tax code, posting role, filter, another button's copy or an unknown reader reads is part of the claim. An amount changed and changed back is still refused.
4. Every refusal of the fence names the line and the way out ("Use “Bill lines” again to put back what is billed"), only to a person who may read the invoice's lines; the message key stays `openItem.lineSourceChanged`.
5. Pressing the button again keeps typed words when the line bills the same amount, account, tax and copied values; otherwise the new line gets fresh words, because the old ones may be untrue, and Bill lines, Bill time and Collect say how many lines lost typed words.
6. A name the person pressing may not read is not copied, and the press says so; a person who may see shared names may copy those. Only text fields can be chosen, so never an amount, a cost or a pay rate.
7. A draft made by a button with words has a name in every list and picker: "Acme · CAD 140.00 on 2026-12-22". It never names the billed record, which an invoice's reader may not be allowed to open.
8. Published designs keep their bytes and digests. An owner adds, changes or removes words of a live button under Customize, "Words on the invoice line of a button you already have" (one member, `target.kind: words`; the assistant can too). Its open drafts get the words at the next press; issued invoices never change.

## Decisions, one line each
- The draft's name states the amount on the day of drafting ("plus tax" on a taxed type), because a draft's total moves with its lines and a stored name must stay true. It is a stored text a person may change, and it stays in front of the number after Issue.
- Only buttons with words name their drafts, so older designs behave as before.
- The line's own text is suggested first, as the brief says; if that field holds internal notes the owner should pick another. The page and the approver's text name it.
- `docgen-time.ts`: the length limit of the time text was read from a place that does not exist and was always 240; it now uses the field's real length.

## Not done, listed
- Drafts of Bill time and Generate charges still have no name before their number; a charge under a rule with one price still says nothing.
- The customer and currency of an invoice cannot be changed on the pages, so that refusal's sentence has no page test.
- Generate charges does not say when a changed amount drops typed words; the other three buttons do.
- Invoice lines are shown in no fixed order (no line number on drafted lines), as before.

@@GATES@@

## Test it yourself
1. In Customize, "Bill lines on an invoice": choose an order type and leave "Words on the invoice line" as filled in. Read the preview, approve, go live.
2. On an order with two products press Bill lines. Open the draft from the invoice list by its name: each line says its product and code.
3. Edit the draft, correct one line's words, save, press Bill lines again: "Nothing new to bill", and your words stay. Issue it and make the PDF.
4. On another draft change an amount and press Issue: the page names the line and says to use Bill lines again.
5. Or watch it (2 minutes): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/invoice-words.test.ts`
