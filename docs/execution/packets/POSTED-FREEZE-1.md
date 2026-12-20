# POSTED-FREEZE-1 — once issued or posted, no value it was computed from changes, on any route

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/POSTED-FREEZE-1` from `packet/CALCULATIONS-JOINT-1` at `a4c0c7efd`. Critical: money. No migration, no permission or grant change. MRI = `module-runtime-interpreter.ts`.

## Today, missing, slice (start)

- Existed: `posted-amounts.ts` derives each document's posted or issued states from the published posting and open-item declarations; MRI froze stored FORMULAS only (`MODULE_POSTED_AMOUNT_FROZEN`).
- Missing (review B1, proved red on the base, PostgreSQL): an invoice issued and journalled at 1,000 took the line's own move with argument Amount 900 and stored it (total, balance and journal still 1,000). A calculation on that move did the same: a charge-note line moved to 30 under a total of 20. No message.
- Door 2 (approved line change while Open) is CLOSED on the base: drafting the approval is refused ("no other writer moves undeclared": the open-item engine moves the lifecycle). Kept as a test.
- Slice: one derivation, one check. `frozenValueIds` (canonical-model `posted-amounts.ts`) reads the declarations once: a document posting's roles, options, cost-object and dimension links; an open item's currency, number, amounts, counterparty, line or entered amount, posting date; its tax block's fields. It is closed over every stored formula's operands (expression, pricing inputs, totals with filters) and over a calculation's inputs when it sets a frozen value. No field-name list, no per-type code.
- `refuseFrozenValueWrite` (MRI, inside `prepareMutationOnClient`, after a calculation's values join and after the record's own guard) refuses `MODULE_POSTED_VALUE_FROZEN` by the field's label: "“Amount” was issued and cannot change. To correct it, void it and issue it again, or issue a credit." (posted documents: "post a reversing document and enter it again"). It also refuses a line created, archived or restored under a posted document when the line holds a frozen value.
- Follow-ups listed below; nothing industry-specific; no new AI exception.

## Rulings applied

1. Every route meets the one check: a person's edit, import, API, workflow, AI proposal (all through the gateway), a line's own move and its arguments, a calculation's value, an approved change, the stepped (linked) move, archive and restore. Notes, references, dates nothing posts stay editable (shown: the line's Item moves on an issued invoice).
2. One place: `frozenValueIds` + `postedAmountRules`, cached per pinned catalog and calculation definition (a saved calculation leaves the catalog unchanged; caching on the catalog alone was a real bug caught by the PostgreSQL case).
3. F1: under `totalsOnly` the header update skips its state preconditions and its change-approval gate; validations, invariants and the freeze stay. `postedAmountRules` makes the records a FROZEN stored total reads follow the posted document, so the line write is refused at the line, before the refresh. Through Customize this shape is refused at bind for open items ("a stored value cannot read a total of lines the server ... writes"; kept as a test); the runtime rule is proved by unit test.

## Also fixed

- F2: both refresh refusals end "Save the record itself first ..., then change its lines."
- F3: `logicBlockStateInputProblems` in `logicBlockUseIssues` (draft and every approval) refuses a calculation input bound to a record's state.
- F4: the calculation drafter's guidance states the total/linked-value rule, the state rule and the freeze.

## Eleven executors that write record rows outside the interpreter (traced by reading)

| File | Writes | Freeze |
|---|---|---|
| document-stock | header state at post | the posting core itself |
| fulfillment-lifecycle | reservation/order state, reservation balance | core state; balance feeds no billed amount |
| fulfillment-projections | reservation balance, shipped (rebuild) | projection only |
| goods-receipt | received-quantity projection | projection; a linked read is taken once, money through a link refused (LT ~2939-2975) |
| inventory-posting-service | posting states, count links, new movements | the posting core, checked by revision and from-state |
| line-stock-draft | slip moves before posting, new slips | drafts only |
| open-item-capability-executor | issue figures, applied, balance, state; supplied drafts and lines | the issuing core; `withdrawLines` relies on `open_item_supply_lines` (0159) refusing an issued line in the same transaction |
| purchasing-order-lifecycle | order state, ordered quantity on a RELEASED order | not issued or posted; follow-up if release should count |
| received-quantity-projection | received quantity (rebuild) | projection only |
| settlement-capability-executor | post figures, paid, credited, balance | the settlement core, from-state checked |
| stock-count-route | count state and line figures before posting | drafts only |

None changes a billed or posted value of an issued or posted record.

## Gates (lane, Node 22.23.5; the repo pins 22.22.2, no digest test touched)

- Typecheck clean (`NODE_OPTIONS=--max-old-space-size=5120`); eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` 4261 entries in 373 manifests live.
- Unit: `posted-freeze` 4/4 plus nine related files (`logic-block-use`, `universal-calculations-2`, `calculations-joint`, `logic-block-review-fixes`, `logic-block`, `customization-ai-draft`, `line-pricing`, `open-item-customize`, `x30-approval-block`): 116/116. `repository-hygiene` 12/13: case 9 needs a real `docker ps` (sandbox), untouched here.
- PostgreSQL (sandbox, fake-docker): `posted-freeze` 1/1 (new; red on the base as above). Also green on this branch: `line-pricing-posting`, `calculations-joint-posted`, `universal-calculations-2-posted`, `logic-block-move`, `calculations-joint-lanes`, `linked-step-move-controls`, `logic-block-formula`. `x30-approval-block`: 9/10, the calendar case (15:00Z for 16:00Z) fails identically with the base's production files, so it is older than this packet (sandbox time zones likely).

## Controls (`test/evidence/POSTED-FREEZE-1.expected-red.json`, 8)

All 8 run red and restored in the lane: PostgreSQL `freeze-line-move-amount`, `freeze-approved-line-change` (the compile refusal of door 2), `freeze-calculation-inputs`, `freeze-unbilled-value-editable`, `freeze-refresh-skips-header-approval` (F1); unit `freeze-totals-refresh-lines` (ruling 3), `freeze-formula-operands` (2 kills), `freeze-no-state-input` (F3). The five PostgreSQL controls ran before `posted-amounts.ts` was reshaped (no behaviour change; `posted-freeze` re-run green after); the three unit controls and UNIVERSAL-CALCULATIONS-2 `open-item-rule-reads-compiled-item` (5 kills) re-run red on the final code. Honest limit: `freeze-calculation-inputs` removes the calculation closure; the amount itself is still refused, so its red is the wrong field named, not a stored wrong amount (that harm is `freeze-line-move-amount`'s check, the same call).

## Test it yourself (about ten minutes)

1. In Customize, make a document with lines that issues an invoice (an open item). Give its lines stages with a move whose approval asks for the line Amount, then take the approval off.
2. Add a line with Amount 1000 and issue the invoice.
3. Press the line's move and enter 900: refused, naming “Amount”, saying to void and reissue or credit. The line, the invoice total and the journal still say 1000.
4. Add a second move that asks for the line's Item; press it with a new Item: accepted.
5. Try to require approval of line changes while the invoice is Open: refused when drafted.

## Decisions (one line each)

- New code `MODULE_POSTED_VALUE_FROZEN` for plain values; the formula refusal keeps its code and text (existing tests name it).
- A calculation input is frozen with the frozen value it sets, so the move names the Quantity the person typed, not the Amount it would compute.
- Applied and balance are frozen against generic writes; the open-item core writes them directly, untouched.

## Not verified / open

- No full CI, no hosted run (none dispatched, per brief). Node 22.23.5 in the sandbox, not the 22.22.2 pin.
- Not run: every other PostgreSQL file; the preflight; browser tests. The `frozenValueIds` closure now freezes more on posted documents (document-posting roles include e.g. a memo); older edits of those were already refused outside the draft state, not re-proved file by file.
- Door 2 and ruling 3's posted total are proved closed only for open items through Customize; for document postings Customize offers no change approval or stored total over lines today, and the runtime rule covers them if one arrives (unit-proved, no PostgreSQL case).
- Billing source records (what a billing plan read) are not frozen by a state; billed amounts become invoice lines, frozen at issue. Follow-up if the owner wants the sources frozen.
- Follow-ups: `writeSuppliedDraft`'s `withdrawLines` could check the draft state itself (today the database refuses later in the same transaction); `amendOrderedQuantity` on a released purchase order if release should count as issue; a link set later (`setRelationEffect`) on a frozen link is guarded by the item's draft-only header, not by this check.
