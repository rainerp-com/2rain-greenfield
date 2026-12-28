Verdict: REVISE
ec1bd85924c2e5febe4257afeded3244eba136da

Read against merge base 213eb83f9. By reading only: no test, build or page was run.

## Blocking

### 1. A refused edit comes back as a NEW form; the next Save makes a second record

Where:
- `apps/web/src/component-registry.ts:8324`: the edit form posts to `surfaceHref(context.surface, undefined, ...)`, an address with no `record`. The row-typing form (`typedRowForm`, about 10712) posts to an address made the same way.
- `apps/web/src/surface-runtime.ts:14079-14096`: this branch lets `blankRequiredTextRefusal` run for `update` too, and draws the refused page from that same `requestUrl`.
- `surface-runtime.ts:15515` (`argumentsForSurface`, case `get`): the record is read only from `record` in the address. Without it the page state is `EMPTY` (about 3080).
- `component-registry.ts:8291` and `resolveFormAdmission`: no record means the create operation, a `randomUUID()` as record id and no `expectedRevision`.
- Nothing puts the record back: `app-server.ts` passes `url.href` unchanged.

Failing case A (edit form): item "Bracket" has a required name. Somebody opens Edit, leaves only spaces in Name and presses Save. The browser's own `required` lets spaces through. The server answers 422 "Enter a value for Name", but the page is now a create form. They type "Bracket M8" and Save: "Create complete". There are two items, and the old one still says "Bracket".

Failing case B (typing in a list): a company has the rule "Price must be above 0". Somebody types 0 into the price in a row and saves. The rule refusal (`surface-runtime.ts:14488-14530`) draws the same create form, holding only the row's values. Corrected and saved, it makes a second record, or is refused for fields the row never had.

What is new here: the refusal pattern for rules and date-times is older than this branch (it is on the base and on main for the edit form). The branch adds the required-text refusal on edits, and row typing as a second way into all of them.

Cure: for an `update`, draw the refusal with `record=<submission.recordId>` in the address, in one helper used by all three refusals (14079, 14478, 14488). For a typed row, carry the way back to the list too. Decide which revision the redrawn form carries: with the stored one, a change somebody else made in between would be overwritten without a word; keeping the posted `expectedRevision` avoids that.

Test: take the form's own `action` from the page and post there. After the 422, check that the form holds the same `recordId`, an `expectedRevision` and the update operation; save again and count one record. Do it for (a) spaces in a required text, (b) a rule refusal, (c) both from a typed row, on a made-up type. The present test (`test/integration/surface-data-binding.test.ts`, "an emptied box clears, also after a refused save") posts to `url(recordId)`, which the real form never does, so it passes with the fault in place. The browser test empties the box, so the browser stops it before the server sees it.

## Checked, nothing blocking found

- RULE ZERO: no page, button or wire for one document type found. Made-up types are tested: `custom_stock_item` (page look, row button, rule, on PostgreSQL), `custom_visit`, `custom_deal` (board), `custom_task` (Gantt), and a chart of "Rounds by day" on a first page.
- Rights: withheld fields are taken off the page, and a withheld value triggers no rule or colour. Grouping by a withheld linked name is guarded. The record a bar waits for is read under the same company scope and filters. Row and form buttons are checked for eligibility first.
- Writing: a Gantt drag opens the Edit form with proposed dates and a board drop opens its review; neither saves. A typed row goes through the ordinary update with its revision.
- Company look: closed lists plus one `#RRGGBB` pattern; no free CSS or outside address; it comes from the company's own release.
- Upgrades: the standard look leaves the same bytes; older readers refuse the new parts.
- Changed tests: the changed assertions I read follow the owner's rule that an emptied box clears and a required one is refused. No skipped test seen.

## Filed

1. Address: emptying the one-line text while street, city or pin are still filled now clears the whole stored address without a word. Look at this one first.
2. A required number or date emptied outside the browser's check, or a required choice, gives the bare "input invalid" page without naming the field; the record says it asks for a value.
3. No test found that posts a typed row to the server: fields outside the form, a stale revision, the way back to the list. `proposedDates` has a unit test but none was found through the real form.
4. A greyed-out date opened from a Gantt drag shows and sends the moved date, not the stored one.
5. List row density cannot be set back to "As the application" in the form.
6. The percent bar on a list column can be made only through the assistant, not in the Looks form.
7. If the section holding a drop-down is removed, the buttons keep its `menuId` and the assistant's next draft is refused until they are restated.
8. Two rules with the same reason: redrafting one replaces the first, even when it is about another part.
9. An archived record a bar waits for is called "a record you may not open".
10. Heat cells show the figure without its unit.
11. Speed: each list page does one more eligibility read and walks the whole manifest for number fields; grouping filters all rows once per group; line-table button checks run one after another.
12. `listedChangeKindForms` compares with the literal `declareCompanyLook`.

Left out as ordered: conditions, reader numbers, company short code and thousands separators on chart pages, Gantt row order.

## Not read

- The golden page JSON (`golden-renders.json`) and the other fixture JSON, line by line; most of the `ledger-styles.ts` diff; the ADR texts.
- Part of the diff of `ai-draft.ts`, `ai-draft-kinds.ts` and `customize-screen.ts`; `company-look-words.ts`; the changed parts of `report-chart.test.ts`; `measure-alignment.ts`; the end of the company look test, where contrast is measured.
- No contrast was measured by me and no speed was timed.
