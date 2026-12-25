Verdict: REVISE
d93cba36c4df3e0bfb52c91eac0b2af7f4a9c939

# Round 3

The difference dff985212..d93cba36c, read only; no test or control was run. **The code is right; I ask for no further change to it.** What is missing is the proof: no repair has a control, and the record is unfinished. The lane's own status says the same ("code final; gates and controls running"), so this may only be a matter of its next commit.

## Blocking

**R3-1 (R2-2 of round 2, still open). No control for any repair, and the record holds two placeholders.**
- `test/evidence/SALES-TAX-T4A.expected-red.json` is unchanged since round 1: 13 entries.
- `docs/execution/packets/SALES-TAX-T4A.md` holds the bare words `@@CONTROLS@@` and `@@GATES@@`.
- Repair: one control for each of these, run red and restored: the reason and the place in `lineFillGuardedFields`; `taxChoice` on the new line; `goesOnFrom`; the cleared code; `now.taxReason === null` in `edited`; `anythingDropped` in Generate charges; the frozen classes; `unusable` on a draft; a source's place in `fieldsWithMeaning`; the reason in a button's copy and in an import. Every one already has a test with a fitting message or amount. Then fill in both placeholders.
- With only these files changed, a look at the difference is enough. No further full round is needed.

## A correction to round 2

I wrote that B2 was gone for changed dates. That was wrong. `replacedCharge` matches a charge only over exactly the same days, so when the end of a hire moved, the choice was still lost on Generate charges, and silently (R2-1). The test of round 2 (1,000.00 again as 1,100.00) moves the end, so by reading it could not pass on that commit. The lane found and repaired this itself.

## Is each point gone

- **R2-1: gone.** Generate charges writes its note when anything was dropped (`billing-generate.ts:3032`). The test goes through the press: Rent 1,000.00 set to Fee with ONLY-A is named on the page, then 140.00 is issued. Bill lines, time and collect always pass their notes on. No other door drafts a line again.
- **Changed days: gone.** The new `goesOnFrom` (`billing-generate.ts:1963-1985`) takes the choice from the one withdrawn line of the same charge whose days overlap. With two such lines nothing is chosen, and both codes are named. Only the tax choice travels this way, never the words, and only on types with rules.
- **Cleared fixed code: gone.** `open-item-capability-executor.ts:4515` leaves it blank and the rule answers: 600.00 with 84.00, not 0.00. Without a reason the fixed code comes back and Issue stops, as before.
- **Freeze of an order's place: tested.** It is open while nothing posts the order, and frozen in the order type's own posted state.
- **Smaller points:** the note now says "the tax code that stood on a line", and the sentence for steps names the place that decides the tax. A code typed over a fixed one without a reason can still be lost on a second draft; Issue then stops in words, so no money is wrong.

## Did a repair break something

- Nothing found. Types without rules are unchanged, and every older control on the touched files still matches once.
- The test world's fixed code moved from BOTH to NONE, and its amounts were moved with it (400.00 with 40.00). They agree with the rules entered there.

## Smaller

1. Add one line to "Decided here": a choice follows its charge over overlapping days, and with two old lines it is named instead.
2. The comment at `open-item-capability-executor.ts:4380` names `keptTaxChoice`; the function is `keepTaxChoices`.

# Round 2

The difference 248fa8f2c..dff985212, read only; no test or control was run. B1 and B3 are gone. B2 is gone for every case in which the choice can stay. Where it cannot stay, one door still drops it without a word. None of the repairs has a control. Both are small.

## Blocking

**R2-1. Generate charges still drops a person's code and reason in silence** (`packages/postgres-provider/src/billing-generate.ts:2998`).
The press now collects the dropped codes (`alsoDropped`, line 2809), and `droppedWordsNotes` has a sentence for them. But the result writes its notes only when `dropped.anew.length || dropped.gone.length || other.size`. `dropped.codes` is not asked. When a code is all that was dropped, nothing is said. This is the door of all rent and charges. Bill lines, time and collect always pass their notes on and are right.
- Example: a drafted Rent of 1,000.00, the rule for Rent says BOTH (140.00). The clerk sets the kind to Fee, the code to ONLY-A and the reason "Agreed in writing" (100.00). A changed kind is an edit, so the next press drafts the line again as Rent, without the code. The bill issues with 140.00 instead of 100.00, and the press only said "done".
- Repair: add `dropped.codes?.length` to that condition, or test whether the list of notes is empty.
- Test: exactly this through Generate charges; the page of the press names "ONLY-A, Agreed in writing". The present unit test calls `droppedWordsNotes` directly and cannot see this.

**R2-2. No repair has a control, and the record is not finished.**
`test/evidence/SALES-TAX-T4A.expected-red.json` has not changed since round 1: 13 entries, none for round 2, though one control per repair was asked. The record still says "BUILDING (design)" and names none of the new decisions or gates.
- Repair, one control each: the reason in `lineFillGuardedFields`; `taxChoice` on the new line; `now.taxReason === null` in `edited`; the condition of R2-1; the four frozen classes; `unusable` on a draft; the place of a source in `fieldsWithMeaning`. The new tests already carry fitting messages for most of them. Then finish the record.

## Is each point gone

- **B1: gone.** A fill cannot write the reason or the place, a button's copy cannot write the reason, an import cannot offer it, and steps and defaults were closed already. The kind stays fillable. All of this rests on `documentTaxes[].rules`, which the design says plainly, so RULE J holds. Records and imports of types without rules are untouched.
- **B2: gone for prices, dates and quantities.** The choice is carried onto the new line, also when the amount is another, and a fixed code beside a reason no longer drafts the line again. All four suppliers go through the same function. The test has the amounts: 1,000.00 drafted again as 1,100.00, with the fee 1,210.00, tax 110.00, total 1,320.00. The fixed charge: 400.00 with 0.00.
- **B3: gone.** All four keys are frozen. The place of an order freezes only by the order type's own posted states, as ruled: the freeze is asked for each type by its own declarations. No test shows a posted source type; add one line to the record.
- **Smaller points of round 1:** "no rate yet", "no longer used" and "not on the list" are said on the draft (done). A step may not set the place of a source (done). The words picker leaves out the kind and the reason (done). The record (not done).

## Smaller points of this round

1. `open-item-capability-executor.ts:4508`, `line.taxChoice?.code ?? line.taxCode`. A person who clears a fixed code and types a reason gets the fixed code back on the next draft, now with that reason. Example: the charge says NONE, the rule BOTH; the clerk clears NONE and writes "should be taxed"; after a price change the line has NONE with that reason and issues 0.00 instead of 140.00. Rare, and one line to repair: when there is a `taxChoice`, take its code also when it is blank. Worth doing now.
2. A code typed without a reason over a fixed one is kept on the first new draft and lost on the second, because the new line no longer knows who chose it. Issue then stops in words, so no money is wrong.
3. The sentence "A tax code a person chose was not kept" can be untrue: after a charge moves from a fixed code to a kind, an open draft holds the button's own old code, and it would be named as a person's. Say "the tax code that stood on the line".
4. A step that already writes the order's place now stops the rules from being turned on. That is right, but the sentence lists what a step may set and does not mention the place that decides the tax. Add it.

## Checked

- Without `rules` nothing changes: the new cells, the kept choice and the extra column apply only to types with rules.
- The snapshot holds the same text of `document_tax_reasons` as migration 0304.
- Every older control whose file this lane touches still matches exactly once.

# Round 1 (at 248fa8f2c)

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
