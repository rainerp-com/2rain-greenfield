# G15 price selection, slice 1 · operation rung 34 · no migration

CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/46600599403/attempts/2
PR: #173 https://github.com/rainerp-com/2rain-greenfield/pull/173

- Lead ruling — When a scoped lookup finds no price source, a typed price is saved as “Manual price” with override basis, the actor and a null reference amount, table and source row. Omitting the price still returns `MODULE_RESOLVED_VALUE_UNAVAILABLE`.
- Lead ruling — Pricing finds the item by record ID and reads its currency-specific price. The agent dependency declaration follows those operands, so an item rename keeps its prior confirmation behavior.

The bootstrap drops `resolvedValues` with the sales-line fields, storage mappings and operations, so it cannot write an unpriced line.
The full release retains the declaration and binds its item, list, assignment and entry queries before enabling sales-line writes.
Critical fix round passed at executable tip `29be22f3b577008dfeb18116021960f0018b3d19`. [PostgreSQL, 2/2 passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305797770) · [Mutation controls, 7/7 passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46305797760)
D1 and D2 in `resolveStoredValues`. A changed price on an automatic line is compared with the current ranked source. Changing the reference resolves a new price and evidence. Changing only the quantity on an override preserves the price, basis and actor and refreshes the table, source row and reference amount.
**Owed** before the first tenant — settle how pre-s1 hand-typed prices survive quantity edits, restore the legacy display label, and prove activation, rollback and preceding-binary refusal of reader 20 while it serves its pinned release. For s2, settle typing the list price back onto an override and align editor previews for empty or nonpositive quantities.
- explicit override intent (untouched preview saved after its source was cleared is stored as Manual price) -> G15 s2 (STACK-1-fix-check)

1. **checklist: pass** Lookups constrain tenant, environment and any company-owned source. Foreign and unknown parents return byte-identical errors. An update without a live prior row refuses immediately. The archived-line and unknown-ID errors match byte for byte and forged input leaves storage intact.
2. The declaration binds a stored decimal to ranked sources and retains the winning row, table, reference amount, basis and override actor. The mixed-feature unit test binds it only on Sales line create/update and removes it with the declaration.
3. The closed schema has no date operands. Pricing dates belong to s2.
4. An unpriced GBP line, a malformed numeric value and a failed SQL read refuse. At `4454fb5ef`, p95 across 20 warm PostgreSQL executions on 1.8M entries and two assigned lists was 32.70 ms with shipped indexes and 0.42 ms with a test-only composite index against a proposed 5 ms budget. [Original four-file evidence](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46303132721)
5. The slice uses operation catalog reader 34 and adds three evidence columns with their grants. It takes no migration number. [Fresh-tenant replay snapshot](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46301395683)
6. The generic record effect and both template paths resolve before decimal derivation. The worker-verifier test rejects unattended Sales line creation and traces admitted dispatch to the interpreter, per the lead ruling.
7. The fix-round files run covers every test matching the affected refusal. **Test it yourself** — Change the currency on a draft with a priced line, save its fresh preview, then cross a quantity break. Check the saved source and new price.
8. All seven mutations failed at their declared assertion and passed after restoration. They preserve SQL parameter bindings. The header-preview control restores the erroneous override, and the quantity control removes override retention. [Original six controls](https://github.com/rainerp-com/2rain-greenfield/actions/runs/46303136506)
