VERDICT: FIX

Review of origin/packet/BOM-5 e42c9b293 (code head 57fa2b0d5) against origin/packet/TRAIN-3 5ea65f0fd. Read-only: git archive
into a scratch dir, node called directly, no pnpm, no checkout, no container. Not run: test/postgres/item-flow.test.ts and
controls c2/c3 (read only; their `original` strings each match exactly once and the mutations are in scope). Run here:
test/unit/item-flow-customize.test.ts 5 of 6 pass (test 6 fails only because my scratch tree's dependencies sit outside the
compile sandbox's readable root; rung 107 verified by reading projections.ts:2056-2067); controls c1 and c4 applied and red
for the declared reasons. Findings 2 and 3 were reproduced with applyChain probes.

FINDINGS

1. BLOCKING - claim 2 is false for `settled: none`: a negative line lowers Committed (silent under-buy).
   packages/customization/src/apply/item-flow.ts:226-228 writes `sum: 'rows'` when no settled field is chosen;
   packages/postgres-provider/src/module-runtime-interpreter.ts:10076-10077 then sums the raw quantity. Only `remaining`
   is floored (:10080). Customize number/decimal fields carry no minimum (apply/field-definition.ts:85-93, 129-140) and
   the write path stores a negative (interpreter :13655-13657, :13706-13715). By reading; not run on PostgreSQL.
   Example: flow "Work orders", demand, settled none. WO-1 (Released) line Bolt 5; WO-2 (Released) line Bolt -5 (a
   correction line). Committed +0; true open demand is 5; Projected is 5 too high; Suggested under-buys. Control c2 does
   not cover this path (it mutates the `remaining` term only; the C2 test always uses a settled field).
   Same line, lesser harm: a negative settled number raises the count (qty 4, used -6 -> 10), :10073 coalesces but does
   not clamp.
   Fix: floor every relation-matched row at zero (`greatest(quantity, 0)` for `rows`; `greatest(quantity -
   greatest(settled, 0), 0)` for `remaining`), or have apply always write the floored form for a flow. Add the PostgreSQL
   case (negative line, settled none) and an expected-red on it.

2. BLOCKING - declareItemFlow throws instead of refusing after a person hid a column on either stock List.
   packages/customization/src/apply/item-flow.ts:280-281 (`column('incoming')!.label`, `column('open_demand')!.label`) and
   :297 (`after(...)`). `item` is in CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS (canonical-model/src/layout.ts:14-20), so
   arrangeLayout may hide a figure column of Stock by item or the Buying worklist (apply/list-view.ts:160-167).
   Reproduced: applyChain([arrangeLayout{surface: item_stock_list, hide:[...list_figure.item_stock_list_incoming]},
   hostChange(), itemFlowMember()]) -> "TypeError: Cannot set properties of undefined (setting 'label')"; same on
   item_buying_list. Apply accepts the hide alone (compile not run here). The record says apply "says in a sentence what it refuses".
   Also reproduced: a person's own relabel of Incoming ("Inbound POs") is silently overwritten with "Purchase orders".
   Fix: treat a missing column as absent (relabel only when present and still carrying the shipped label; place On order /
   Committed after Projected's neighbours or at the end when the anchor is hidden); never dereference with `!`. Add the
   unit case.

3. A declared flow cannot be changed, and the refusal tells the person to change it.
   packages/customization/src/apply/item-flow.ts:63-64 ("Change that setting instead of adding another") and :182-194.
   There is no revise/remove member (patch.ts CUSTOMIZATION_PATCH_KINDS has none). The only way back is "Roll back the
   latest change" (apps/web/src/customize-screen.ts:864), which undoes the newest release only.
   Reproduced: flow counts [Parts used]; later extendLifecycle adds "In progress" (Parts used -> In progress -> Done);
   a second flow on the same lines for In progress is refused by :182-194. Every record that moves to In progress drops
   out of Committed, and the only remedy is rolling the lifecycle change back: the same silent under-buy claim 3 exists
   to prevent, arriving through an ordinary lifecycle change. Not blocking on its own; fix with 1 and 2.
   Fix (smallest): declaring a flow for lines and a direction that already have one replaces that flow's states /
   settled / label in place (same figure id), said in the change summary; or add the states of the new declaration to
   the existing sum. At minimum correct the sentence and record the gap as a named stop, not silence.

4. Record claim false: the flow cannot be declared on the Customize screen.
   docs/execution/packets/BOM-5.md:41 (slice 2 "Customize screen") and :62-64 ("Test it yourself" step 3); the drafter
   exception text at packages/customization/src/ai-draft-kinds.ts:452-456 ("lands the member through the Customize
   screen"). apps/web/src/customize-screen.ts changed by two lines (:1989-1990, the change-summary wording only); there
   is no form action for declareItemFlow, and the drafter excludes the kind, so "Ask in plain English" cannot produce it
   either (declareLineStock is in the same state: its only web mention is :1987-1988). A person following step 3 finds
   nothing to press on the screen; the typed patch goes in through the command-line loop or the service, as the test does.
   Fix: add the minimal form (record type, lines, item, quantity, settled, states, direction), or rewrite step 3 and the
   two sentences to say the member is applied by hand until BOM-6b.

5. Claim 2 "in its record's company" has no test and no control.
   test/postgres/item-flow.test.ts:154,163 create every record and line in COMPANY only. Items are shared across
   companies, so a record of company B with a line for the same item must not count on company A's List. The join looks
   right by reading (interpreter :10014-10024, :10102-10106) but the link-matched path is new and a crossed company
   boundary is silent harm (AGENTS section 4). Fix: one record in a second company asserted not counted, plus an
   expected-red that drops the read-scope conjunction on the rows.

6. Design-owed control replaced; the part that would be silent is untested.
   Design section 10 lists "skip authorization of a flow query" as an expected-red; docs/execution/packets/BOM-5.md:49
   replaces it with a plain test. At query level that is fair: the executor refuses an unauthorized figure query by name
   (interpreter :9598-9604). But packages/runtime/src/semantic-query-gateway.ts:2365-2375 newly adds the settled field
   and the link to the authorized read, and dropping either from `use(...)` is not caught by the executor (the query is
   still authorized) nor by any test: test/postgres/item-flow.test.ts:289-301 sends a hand-built sum with no settled
   field and no `within`. Fix: assert that a request naming a settled field the lines query does not select is refused
   (LIST_FIELD_NOT_AUTHORIZED), and that the policy input carries the link.

7. Test C5 does not assert what it says.
   test/postgres/item-flow.test.ts:355 reads Committed after the fourth flow shipped and :365 compares a second read to
   it; the comment at :363 ("TI-1's 9 now also count as demand") is never checked, so the fourth flow could add nothing
   and the test passes. Fix: read Committed before the ship and assert +9. The 2 s budget (:362) is measured on about
   ten lines; the match casts both sides to text (interpreter :10105), which I could not confirm uses an index on the
   link column - amendment 14's "measure against the budget" is met only on an empty table. File it or seed a few
   thousand lines.

8. Amendment 14 "a Cancelled record is counted" has an assertion but no red.
   test/evidence/BOM-5.expected-red.json: c3 adds the first state to the counted values (apply/item-flow.ts:224); nothing
   mutates the terminal-state check at apply/item-flow.ts:144. The refusal is unit-tested
   (test/unit/item-flow-customize.test.ts:296-300), which announces itself, so this is one line: either add the mutation
   or say in the record why none is owed.

9. Two flows named in a non-Latin script collide.
   packages/customization/src/apply/item-flow.ts:162 slugs the label (apply/shared.ts:111-120 falls back to one fixed
   slug when no a-z0-9 remains). Reproduced: flows labelled in Japanese, one demand and one supply on different names,
   the second is refused "A flow named ... already counts". Announces itself; fix by suffixing a counter or slugging
   record type + direction instead of the label.

10. Secret-shaped literal added to a test: test/unit/item-flow-customize.test.ts:86-87 (a 64-hex digest pin of the two
    Lists). Benign by reading (a sha256 of surface declarations), but confirm the leak scan passes on this branch before
    it rides a train.

Not verified: the PostgreSQL test and controls c2/c3 (not run); the compile and rung test (sandbox would not run in my
scratch tree); an index behind the link match; test:unit list order against producer order (my comparison was
inconclusive; CI's regen check covers it). Gate note: rental-customize-discovery at 89.3 s is 0.7 s under its 90 s limit.

FOR THE OWNER
1. Not ready to merge: a correction line with a negative quantity can hide real demand, hiding a column on the stock list
   first makes the new setting crash, and a flow cannot be adjusted when you add a status later (only rolled back).
2. Each is a small fix; also, nobody can actually switch this on from the Customize screen yet, although the record says
   so - it either needs its form or an honest note.

## Orchestrator ruling (2026-12-11)
FIX all.
(1) With settled: none, a negative line never lowers Committed; floor it as the design says.
(2) declareItemFlow refuses by name, never with a TypeError, when Incoming or Open demand is hidden. It never overwrites a person's relabel.
(3) A declared flow can be changed through declareItemFlow. A state added later by extendLifecycle joins Committed when it is non-terminal, or is refused with an accurate message.
(4) Add the Customize-screen form, or make the record and "Test it yourself" match what exists.
(5)-(8) Add the missing second-company test, the authorization red, a real C5 assertion and the terminal-state control.
(9) Non-Latin labels get distinct ids, for example with a hash suffix.
(10) The 64-hex digest pin is benign, and the leak scan checks it.
Reviewer: Fable 5.2.
