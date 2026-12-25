# SALES-TAX-T4A — the rule table: which tax code a line gets, and why

Status: BUILDING (design)
CI tier: pending full
Branch `packet/SALES-TAX-T4A` from `packet/BATCH-270` `50bda0f31` (T1, T2, T3A are in it). Critical: money. Every rate, place and rule in the tests is invented (tax A 10 %, tax B 4 %). No new role, permission, ledger role or account.

## Design

**What exists.** A line's code is one fixed code per charge or button, a text field, or typed (`canonical-model/src/billing.ts:443`, `document-generation-schema.ts:496`). Issue stops at a line without one, by name (`open-item-capability-executor.ts`, `#draftAmounts`). The database works the tax out from the stored line (`open_item_post_facts`, last text 0262, read by the preview and the post of 0297; `open_item_assess_tax`, 0297). Rates, places and numbers are entered with a review and a yes (0296, `tax-settings.ts`). Nothing links a line to a place.

**The smallest version.**
1. **Rules** (migration 0304, `platform.tax_rules`): company, kind of line (the company's own word), place, from a day, one tax code or "no answer from this day". Only added to, never changed. The rule entered last counts among those that start on or before the tax date, as for rates. The table starts empty; the program writes no rule.
2. **Where it is entered:** a fifth part of the page "Sales tax", with the same review, yes, history and "somebody else changed this".
3. **A document type opts in** with `documentTaxes[].rules`: a "Kind of line" and a "Reason for another tax code" on the line, a "Place" on the bill, and per record type that is billed the text field that says its place. Charges and buttons say `taxCode: {kind}` beside today's `{code}` and `{fieldId}`.
4. **One check, in the database, for every line however it arrived**, at the review and again at Issue. Place: the line's source record, else the bill, else stop. Then:
   - no code on the line: the rule's code is used; no rule, kind, place or a place that is not on the list: refused, naming the line and what is missing;
   - no code, and the rule entered since the line was drafted says another code: refused with both;
   - a code that is the rule's: used; another code with a reason: used, and the reason is kept; without a reason: refused with both.
5. **Why:** each line of the draft and of the issued bill shows its code and "Rent, Place 2, rule from 2026-01-01", or "chosen by a person: reason". At Issue the rule, its day, kind, place and the reason are stored with the bill (`platform.document_tax_line_rules`); a later rule changes nothing issued.

**Who.** Rules: whoever may enter this company's tax numbers today, which is whoever may set up its accounts. The "why": whoever may read the bill; it names the place also when it comes from an order that person cannot open. Choosing another code: whoever may edit the draft line.

**Worked amounts.** Rule Rent in Place 2: A and B; rule Fee in Place 2: only A. 28 days 1,000.00 and a fee of 10 % = 100.00. A on 1,100.00 = 110.00; B on 1,000.00 = 40.00; total 1,250.00. No rule for Fee: nothing is issued, "Fee" is named. Rent changed to only A after drafting: refused with both; accepted, A 110.00, B 0.00, total 1,210.00.

**Undo.** A wrong rule: enter it again from the same day. An issued bill: void it; the void mirrors what was stored. The opt-in: roll the change back; issued bills keep their evidence.

**Closed.** `declareDocumentTax` stays closed in the real sign-in, and the page is not composed there. A type without `rules` compiles and issues byte for byte as before.

**Decided here.** A charge without an answer is still drafted, with its kind and no code, because the bill's own place can only be typed on the draft; Issue is what stops. The bill's own code cell stays blank when the rule answers; the "why" part shows the code.

**Not here.** Time, collected bills and the daily run (T4b): their lines on such a type wait for a kind. Supplier bills (T7A), credits with typed codes, customers without tax (T5), a kind read from an item's field.
