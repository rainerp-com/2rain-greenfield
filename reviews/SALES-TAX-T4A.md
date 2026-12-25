Verdict: REVISE
248fa8f2c9700583c472b39eda020205ef224ce7

SALES-TAX-T4A, full review against base 50bda0f31. Reading only: no test, control or page was run. The core is right: one check in the database for every line, refused in words where nothing is set, issued bills never change, and no rate, place or treatment is chosen in the code. Three things block. Two are doors around "a person's choice stands, and the reason is that person's own". One is a unit test that goes red. `M` is `db/migrations/0304_tax_rules.sql`.

## Blocking

**B1. "Fill lines" can write the reason, so a reason is stored that no person gave** (`packages/canonical-model/src/line-fill.ts:138-140`).
The fill protects the tax fields by taking the text values of each `documentTaxes` entry. The new `rules` is an object inside that entry, so its three fields fall through: the kind, the place and "Reason for another tax code". The Customize offer and its apply read the same set, so they allow it too. Every other door is closed (defaults, starting values, copies of a button, steps).
- Example: a fill copies the text "As agreed" from a template into the reason of each line. Rent 1,000.00, the rule says BOTH (A 10 %, B 4 %) = 140.00. A clerk types the code NONE. The stop "type BOTH, or keep NONE and type the reason" never comes. The bill issues with 0.00 tax and stores "chosen by a person: As agreed".
- Repair: add `rules.lineReasonFieldId` and `rules.placeFieldId` to `protectedIds`. The kind may stay fillable, as a button may write it; say so in the record.
- Test: a fill onto the reason field is refused by the binder and not offered. One control.

**B2. A person's code and reason are lost without a word when the button drafts the line again, and the rule answers instead** (`packages/postgres-provider/src/supplied-line-words.ts:118-124` and `:224`; `open-item-capability-executor.ts:4522-4775`, `keepTypedWords`).
Typing a code and a reason now counts as harmless, so the line stays the button's own. When price, quantity or dates change, the next press replaces that line. `keepTypedWords` carries over, or reports as dropped, only word fields. The code and the reason are neither. The new line has a blank code, and the rule fills it. No "changed" stop comes either, because the line is new. Before this lane the blank code stopped Issue by name.
- Example: Rent 1,000.00, the rule says BOTH. The clerk types ONLY-A, "Agreed in writing": tax 100.00. The price becomes 1,100.00 and the button is pressed again. The bill issues with BOTH = 154.00 instead of 110.00. The reason is gone and the press says nothing.
- Same cause, second place: `billing-generate.ts:1124-1137`. A charge that still names a fixed code on a type with rules counts as edited when the stored code differs, so every press drafts it again and drops the person's code and reason, even when nothing changed.
- Repair: when the replaced line has a code and a reason of a person and the kind is the same, write both on the new line. If the kind differs, name the dropped code and reason in the notes of the press, as for dropped words. In `edited`, do not count another code that stands with a reason.
- Test: type code and reason, change the price, press again, issue: 110.00 and the reason kept. The same with a fixed code and nothing changed. One control each.

**B3. An existing unit test goes red** (`test/unit/posted-freeze.test.ts`, "every field reference of the posting and open-item schemas is classified").
It walks the issue binding, which now holds `rules` (`packages/canonical-model/src/document-tax.ts:83-94`). `lineKindFieldId`, `lineReasonFieldId`, `placeFieldId` and `lineNumberFieldId` are not in `POSTING_REFERENCE_CLASS` (`packages/canonical-model/src/posted-amounts.ts:349`), and the lane touches neither file. Found by reading, not by a run; the test compares with an empty list.
- At runtime an unknown key counts as frozen, so no posted money is open today.
- Repair: class all four as frozen.
- Decide with it: `rules.sources[].fieldId` falls under `fieldId: 'frozen'` (line 453). On a source type that is itself posted, its place field then freezes too. Keep it or not, but write it in the record.

## Smaller points

1. M:402-452 with `packages/canonical-model/src/tax-answer-words.ts:127-131`. For a draft, a code whose first rate starts after the tax date, or a retired code, comes back with no taxes, and the page then says "No tax." Issue does refuse such a bill, so no money is wrong, but the page says untaxed where the truth is "no rate yet". Example: Rent 1,000.00 on 2026-06-01, code X1 with a first rate from 2026-07-01: shown "No tax. Rent, Place 2, rule from ...". Tell the two apart and say "no rate on this day yet" or "no longer used".
2. `packages/canonical-model/src/linked-step.ts:754-758`. The bill's place, kind and reason are closed to automatic steps, but not the place field of a source record (`rules.sources[].fieldId`). A step can set a fixed place on an order and so change the tax. The bill still shows the place. Add the sources, or state in the record why it is allowed.
3. `packages/customization/src/line-words-draft.ts:277-282`. The words picker leaves out the tax code field but not the kind and reason fields. The binder refuses them, so only the offer is wrong. Not followed to the page.
4. `docs/execution/packets/SALES-TAX-T4A.md:3` still says "BUILDING (design)". Finish it with the tests and controls that ran, and with the answers to B1 and B3.
5. State in the record: whoever may read the bill sees the place of the order it came from, also when they may not open that order (it is there now, line 21), and codes and places are shared by the companies of one customer.

## Read and found right

- Which tax a line gets: own code with a reason, else the rule for company, kind and place on the tax date, else stop. The same check runs at the review, at Issue and in the posting, for typed lines, lines from an order or quote, buttons, steps, billed work, rent, imports, the assistant and repeating bills. A changed answer between review and yes is refused.
- Nothing set: no date, kind, place or rule, an unknown place, or two places on one line: each refused in words that name the line. "No answer" as a rule stops as well. Nothing becomes untaxed silently.
- A person's other code without a reason is refused. Defaults and starting values on kind, reason and place are refused.
- A rule that starts later does not count before its day. A rule changed after drafting stops the line with both codes named. A code without a rate on the day, or a retired one, is refused at Issue.
- The place is the source record's, else its parent's, else the bill's. No address is read or guessed. A source record that moved after drafting is refused.
- Issued bills keep code, rule, day, place and reason. Bills issued before the rules were turned on keep their figures and show no reason. Voids mirror. A credit takes the tax stored with its invoice and never asks a rule.
- Worked sum: A on 1,100.00 = 110.00, B on 1,000.00 = 40.00, total 1,250.00. The entry agrees.
- Another company: rules, their history and the reviews are per company. A review of one is not confirmed by a person of another. Without `rules` in its design a type compiles as before.
- Who may set rules: whoever may set up accounts in that company, at the look and again at the yes. No new permission.
- Hidden fields: hiding a field the tax reads is refused.
- Two people at once: the second yes is told. A rule entered during an Issue waits. No lock circle found.
- Restated functions: `tax_subject_state`, `tax_review` and `tax_confirm` against 0296, their last text: only the new kind of proposal was added. `open_item_post_facts` is 0262's text, renamed and wrapped; its callers in 0297 reach the wrapper by name.
- Real sign-in: `declareDocumentTax` stays unopened, and the page and the reasons are served in the local demo only.
- Left to accountant or owner: customers without tax and their proof are T5 and not built here. No treatment was decided. Time and collected bills refuse a kind in the design schema until T4b.

## Controls

- No control text of the changed files is missing or doubled. `t1-place-unknown` still points at 0296, rightly: that function is not restated.
- Missing: B1, B2 (two), and one for smaller point 1.

## Crossings for the join

- **T7A and T8** both have a migration 0304. T7A also takes operation reader 227. Give new numbers. If T7A keeps 227 beside this lane, one reader number would mean two shapes.
- **T7A** restates `open_item_post_preview`, `open_item_assess_tax` and `open_item_post`. This lane leaves these alone but wraps `open_item_post_facts`. After the join they must still call that name, not `open_item_post_typed_facts`, and `open_item_keep_tax_rules` must still run on Issue. Re-run this lane's refusal tests on the joined tree.
- Both edit `document-tax.ts`, `document-tax-schema.ts`, `apply/document-tax.ts`, `document-tax-draft.ts`, `document-tax-refusals.ts` and `open-item-capability-executor.ts`. T7A's own new field references need classes in `posted-amounts.ts` too.
- **T4b** must open the kind for time, collected and daily-run bills. **T5** must place "customer without tax" above the rule and never write this lane's reason field.
- Shards 487-489 are provisional.
