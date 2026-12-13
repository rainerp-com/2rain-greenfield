# PRICE-SOURCE-2 - Catalog prices in Customize

Status: BUILT, integrated CI passed, queue pending
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49055672147

Critical. The release verifier now arranges a real customer for its probes. No exemption was added.

## Claims

1. An owner can create company-owned documents with dated, quantity-based prices. The editor shows customer numbers, item codes and units in the pickers and uses the customer's currency default. The user may change currency before saving. The saved customer, currency and pricing date are fixed. Reopening a document cannot replace its captured pricing day.
2. Two independently named documents use the same supplied catalog. Their price slots have precision 38 and scale 18. Each gets a separate override permission. Neither demo role receives that permission by default, including on re-provisioning.
3. Selecting a customer requires an active customer role. Direct writes require the same live party and role, including when a line is repriced. The canonical customer ID must match exactly. The agent requires lookup evidence before planning a write with a literal reference.
4. A saved line records the selected unit price, reference price, basis, schedule, source row, revision and override actor when applicable. Existing Sales pricing and its explicit override path remain in place.

## Decisions

- An optional quantity label on the existing Line table form requests automatic pricing. Custom text describes the record, line table and quantity. The platform supplies stable roles and lookup contracts. The patch and drafter accept no user-supplied query or override permission in this block.
- Reuse the one supplied dated price declaration and its editor, ignoring tenant copies. Refuse missing or ambiguous sources and incompatible replay. Preserve the supplied default currency mapping and eligibility filters, excluding master-creation actions.
- Validate party and membership under the caller's trusted tenant, environment and applicable company in the same transaction. Lock both through commit. A noncanonical UUID cannot miss a text assignment and silently take an item price.
- The verifier creates a real party and matching role through governed operations. The agent learns reference types from the pinned release.
- This slice covers new record types. It adds no manual-price interface, grant editor, tax calculation, posting or migration.

## Controls

- `priced-lines-permission` and `priced-lines-evidence` expose an unintended override grant and swapped source and actor fields.
- `priced-lines-currency`, `priced-lines-default` and `priced-lines-replay` observe loss of a compiled lock, customer currency default or replay policy comparison.
- `priced-lines-role`, `priced-lines-canonical` and `priced-lines-reprice` detect a supplier-only party, an alternate UUID spelling and a lost role during repricing.
- `priced-lines-agent` detects a proposed customer reference without a prior lookup. `priced-lines-details` drops picker identifiers.
- `priced-lines-refresh` detaches the item picker from its rendered price. The browser also clears and selects the same item again, requiring both price and schedule updates without a page reload.
- `priced-lines-transition` lets Reopen change the captured day after approval is removed. A regular Name argument still compiles.

## Gates

- Typecheck, focused lint, formatting, shared generation and expected-red validation passed locally. A local PostgreSQL attempt hit the existing timeout. A TypeScript run under contention exhausted Node's heap. The final typecheck passed in isolation with a 4096 MiB Node heap. A standalone language coverage check had no full-suite reachability token. Full-suite evidence belongs to integration.
- [Five focused files](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49021467035) passed 203 tests before adding customer eligibility. An initial read counted verifier records too. The final SQL assertion selects the saved parent and company. Browser approval uses the existing Customize navigation wait.
- [Customer eligibility checks](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49024248724) passed 51 customization, 88 architecture, 7 PostgreSQL and 1 browser test on 153b703c3. PostgreSQL took 419.5 seconds. The [browser journey with picker details](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49024813543) passed on 729058962.
- [Approval and customization](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49025711050) passed 59 tests on 05ef1f9bc.
- [Eight controls passed](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49024253357) on 153b703c3. The default mutation failed at schema validation before its intended assertion. [Picker details](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49024808359) passed separately. [Removing the default and allowing a transition argument](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49025700033) both reached their assertions and restored green on 05ef1f9bc.
- The [in-place browser check](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49027115481) and [refresh control](https://github.com/rainerp-com/2rain-greenfield/actions/runs/49027107295) passed on c507618f4.

## Test it yourself

1. In Customize, create a company-owned record called Site visit. Expand Line table, name it Jobs and enter Hours under Price lines from the catalog. Draft, approve and activate.
2. Open Site visit and choose New. Enter a name, select an active customer, check the currency and enter the pricing date. Enter hours and choose an item. Check the unit price and schedule, then save and reopen.
3. Run the price-list-pricing browser spec for a seeded example. Alpine Office Supply orders 55 hours of Field notebook at 8.75 under WHOLESALE. It checks the form and editor at 390 and 1280 pixels.

## Filed

None.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"PRICE-SOURCE-2","base":"72215e4ccce67146f5546a614e9e354413c41460","head":"c507618f4656dcfad793768743e37639057101c0","changedPaths":["apps/web/src/customize-screen.ts","apps/web/src/document-editor.ts","apps/web/test/browser/price-list-pricing.spec.ts","packages/compiler/src/move-approvals.ts","packages/customization/src/ai-draft-kinds.ts","packages/customization/src/apply.ts","packages/customization/src/apply/line-table.ts","packages/customization/src/apply/priced-record.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/upgrade-replay.ts","packages/operations-agent/src/session.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/module-runtime-interpreter.ts","packages/postgres-provider/src/release-verification-service.ts","packages/runtime/src/priced-customer.ts","test/evidence/PRICE-SOURCE-2.expected-red.json","test/helpers/price-source-fixture.ts","test/postgres/price-lists.test.ts","test/unit/customization.test.ts","test/unit/customize-screen.test.ts"],"symbols":[{"path":"packages/customization/src/apply/priced-record.ts","name":"addPricedRecord"},{"path":"packages/customization/src/apply/priced-record.ts","name":"pricedRecordBinding"},{"path":"apps/web/src/customize-screen.ts","name":"patchFromForm"},{"path":"packages/runtime/src/priced-customer.ts","name":"pricedCustomer"},{"path":"packages/compiler/src/move-approvals.ts","name":"moveApprovalProblem"}]}
```
