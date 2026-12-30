Verdict: REVISE
55e74965cbc751f6eef6c37e649af9ebb6f84f2c

One must. It harms nobody today, because everything stays closed. But this packet writes the wording rule the site will use, and its preview hides where the two differ. Read by git only; I ran no test.

## Must

**M1. For three kinds of value the preview shows better words than the site can.** The preview's answer is made to look finished before the shared part sees it. The reader in the database gives something else, and `outsideText` then says something wrong. The record says the preview "builds the same kind of answer", and nothing under "Known" names these three.

Place: `outsideAnswerOf` in `apps/web/src/field-value-format.ts` (the block `const said = recordZoneText(...) ?? priceProposalWords ... : choiceWords`, returned as `kind: 'text'`); the midnight rule in `outsideText`, `apps/web/src/outside-parts.ts`; the reader, `0412_outside_customer.sql:364-366`.

- **A date with a time: the wrong day.** A company's own date-time field keeps the moment in UTC, with its zone in other columns. The reader gives only the moment. A hire is due back on 10 December at 17:00 in Edmonton, which is midnight UTC. The preview says "December 10, 2026, 17:00" with the zone. The site would say "Dec 11, 2026": the next day, and no time. The rule "Midnight is how a day alone is kept" does not hold here: `date-time-field.ts:11` says these fields never use that encoding. The unit test (`outside-page.test.ts:643`) pins the wrong answer as right. At any other hour the site says the UTC hour and the preview the local one.
- **A price rule's stored proposal: raw text with IDs.** "... billing proposal" is an ordinary text field and nothing keeps it off the list of "Show outside" (`kept` in `outside-view.ts:381` does not name it). It is not marked as an amount either, so the owner's terms do not name it as one. The preview says "Last entered here: ... for one customer". The site would print the stored JSON: prices, the ID of a customer (it can be another customer than the record's), the ID of a price list. The test for IDs only catches a text that is nothing but an ID.
- **A text that a form offers as a choice.** The preview shows the words, the site the code it is kept by.

Cure, small and without a migration:
1. `outsideAnswerOf` gives what the reader gives, and no words the reader does not have. For a date-time that is `kind: 'dateTime'` with the moment. For a text offered as a choice it is the text as kept; or both sides leave it out and the band says so.
2. `outsideText` always says the time and "UTC" of a `dateTime`. Only `kind: 'date'` is a day alone.
3. The field of a price proposal is not offered under "Show outside", found by the billing rules and never by name. A view that already shows it is refused as for other kept fields.
4. Write under "Known", and as a condition of C1 (it has a migration): the reader must give the zone or local time, and say which date-times are only a day. Until then the site shows UTC, and staff see that in the preview.

Tests: in `outside-lines-preview` one record with a company's own date-time at 17:00 Edmonton in December, a built-in day-only date, and a text offered as a choice, compared with `outside_record` through `asRead`, as is done for the others. No outside test on the database has a date-time today, which is why this was not seen. In the unit test, midnight UTC keeps its time. A price proposal is not offered. One control: put the midnight rule back.

## Shoulds
1. **Money without a known currency binding.** `outsideAnswerOf` turns it into a plain number ("9"), the reader gives "9.00 CAD" or leaves it out. Say it under "Known", or leave it out with the note in the band.
2. **Two columns with the same label.** The table finds a column by its label and how often it occurred in that row. If the first of two equal labels is left out, the second value moves under the first heading. Key by the place of the field, or say it under "Known".
3. **The first value is left out.** Then the second becomes the heading of the card without its label, for example a price. The record names only the case where nothing is left.
4. **Sentences for staff stand inside the page** ("Not shown to you", "Left out for people outside ...", "More than one is kept ..."), where the site shows nothing. They were there before. They belong in the band, as the unknown choice does now.
5. The control covers a choice and a stage. Give the unit one too, since the design names all three (today only normal tests).

## What I checked and found good
- **Unknown choice, stage, unit:** left out with their label in cards, table, one record and lines. A stage and a currency go by the same rule as the reader. The names stand only in the band for staff. An amount whose currency the person may not see says so and shows no number.
- **Escaping:** every text, label, title, address and picture name is escaped in the shared part. No script, form or button there. Company words reach no style and no address. The look comes from closed lists and one checked colour code.
- **The shared part loads only its closed list;** the test walks the real imports, also dynamic ones. No gateway, no reader, nothing of the staff pages.
- **Staff pages:** the look moved word for word; `displayFieldValue` is untouched. Only the outside preview looks different (the company's look, larger targets).
- **Refusal after changed price rules:** no amount, day or number without the right to the invoices or to their lines, by press and by preview, both tested. The credit of unused time keeps its full words, held back by its own rule as before.
- **BATCH-289.md:** both sentences of the last read are in.
- **RULE ZERO:** holds. Only kinds of parts and kinds of fields; no type, trade or page by name.
- **The record against the commits:** after `25374bf674` only the record changed. `eaeec39ff7` moved the function unchanged and the control follows it; its quote stands exactly once. The counts I could check fit (21, 31, 3, 3, 1). No test was weakened: the compare helper is stricter now ("9.90 CAD", before "9.9"), and `totals-shown` only moved a helper. But both sides of that compare now use `outsideText`, so a wrong wording such as the midnight rule cannot turn it red. That the checks ran, and were green, is the record's word.

## New for the owner
Nothing. No new right, login, address, job or migration; everything stays closed.

## Not read
The CI runs; the rest of batch 289; the design of the site beyond sections 1, 2, 4, 5, 14 to 17; the tests that did not change, beyond their names and counts. I did not see a page drawn.
