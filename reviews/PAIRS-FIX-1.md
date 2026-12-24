Verdict: ACCEPT
54990fdf5d074d84709b1de93b26566cba4474ce

Reading only; nothing was run. No defect found in the product code. One thing must be done before the join (M1): it is in the older controls, not in the product, and an architecture test should stay red until it is done.

## Must be done before the join
**M1. Two older controls now change dead text.** `test/evidence/APPROVAL-FORM-2.expected-red.json:8` and `:26` (`admit-only-listed-kinds`, `admit-approval-shape-sql`) mutate `staff_reviewable_without_storage` in `db/migrations/0235_staff_review_approval_change.sql`. Migration 0272 replaces that whole function.
Example: control 1 turns `ELSE false` into `ELSE true` in 0235; 0272 then puts `ELSE false` back, the test stays green, and nothing proves any more that an unlisted change is kept from a reviewer.
`test/architecture/expected-red-live-target.test.ts` ("every migration-targeted expected-red control mutates the live definition") names both as offenders by its own rule. Commit 5f4c60638 repaired two other controls and only the count (1817) was raised.
Cure: point both `file` entries at `0272_staff_review_approval_with_stock.sql`. Both mutated texts stand there, once each. Run the two controls again.

## The five questions
1. **Relaxed refusal (`progress.ts`).** It stood for the ordered quantity and unit, the line's record, and the counted stage of the delivery.
   - The six named capabilities are let through only when neither the read-back nor the permission belongs to a counting type. The delivery side stays closed; an invented capability is refused, with a test.
   - Edit and archive of the ordered line, and archive of its record, keep their floor: it is bound to those operations, not to what stands beside them. The order the parts were added in plays no role in the check.
   - Price publishing writes its own rate tables and takes the record FOR SHARE. Billing takes lines first, then the header, as ADR-0094 asks.
   - An older runtime is declared to fail closed; the compiler and the projections call the same check. Rollback of stages after stock is tested with a waiting slip.
   - The approval taken off copies of Edit is taken off a copy (`billing-binding.ts`, `document-generation.ts`). Edit keeps it, and a control proves that.
2. **Take in an end stage.** `declareLifecycle` derives the setting again with no answer given, so `takeIn` stays absent and Take works in every stage, Cancelled included, as in the other order. A test compares both designs and finds no difference. The record still has to name this as an open point (ruling 3).
3. **Two members, one change set.** Both or neither. The reviewer's text is checked for both sentences, and 0272 refuses seven altered forms.
   - A set cannot take a named approver off: "put on" is refused where an approval already stands (`apply/approval.ts`).
   - The worker rebuilds the set from the live design and compares it byte for byte.
4. **Sentences.** The approval form offers only types the author may read, and its new sentences speak of that type alone. A compiler refusal reaches that page as a general refusal. The sentences naming a second type are for steps, which the owner's Customize drafts. I found no staff form that reaches them.
5. **Controls.** All eight new ones stand exactly once and would go red for their reason. Every control in the repository still finds its text exactly once at this head. M1 is the exception in effect.

## Two examples by hand
- **Counted order.** Line of 4 at 12.50, 3 delivered and counted, then booked, billed 50.00, clocked. Quantity to 2: the line's Edit carries the floor, refused. To 3: allowed. Two deliveries of 1 and 1 at once: only 1 is left, one is refused. Booking, bill and clock write none of these cells.
- **Approval on Agree, stock at every stage.** Agreed "yes", the rest "no": no stage is reached before the approval, so it is accepted with Take at Agreed only. Draft "yes": refused, because Draft is reached without the approval. Draft "before the approval": accepted, and the approver reads "Take before the approval at: no step -> Draft."

## Small points
- `refused-words.ts`, `decisionWords`: some causes are guessed. A customer action held by a rule of the owner is told "not two plain ones out of the same stage". Any automation on the record type is blamed, even one on another stage. Name the rule, or stay general.
- `refused-words.ts`, "A customer link needs a unique ID": the sentence always blames the paper; the engine also refuses here when the link to the contact is missing.
- `move-approval-draft.ts`, `composeMoveApproval`: stock answers are accepted although the question was not open. Example: Take works at Agreed only and fits; a hand-made post adds Draft "before the approval". The approver reads it, so it is no silent harm. Refusing it is one line.
- A saved set is not filled in again on the form, which looks for `patch_kind = 'requireApproval'` only.

## Join
- Take e9dd115ed as well: it reduces the schema snapshot to this packet's one line. Nothing else is in it.
- Migration 0272 is new although the design says "No migration". Correct the record, check the number against the other packets, and regenerate the snapshot.
- Shards 304 and 305 are also taken by PROOF-1. Pack again.
- PAIRS-1's control `pairs-lost-connection-named` was rewritten here; take this version.
- The record still owes: the two figures (290 and 101, before and after), digests before and after, the older runtime, and the open point on Take in an end stage. From the list itself: 560 refused orders are now 347. 27 are refused one way only, each kind with a named reason in the test.

## PAIRS-1 (0a8c70cf6), light read: ACCEPT
Tests, helpers, a list, and their entries in package.json, ci.yml, run-matrix.sh and .prettierignore. No product file.

## PROOF-1 (da8335625), light read: ACCEPT
Tests, helpers, a list and shard entries; no product file. In the files sampled (hire plans, hire rules, repair) a passing test compares exact amounts, for example 182.00, then 68.00, then 250.00 owed. The two repair files hold their checks in `proof-repair-days.ts`. No skipped tests. A search for the owner's other products found none. Its record says one CI test is red because of it: seven more database shards need one more download step in ci.yml.
