# BUILTIN-LINKS-2 — a built-in order raises documents, and a link carries a same-party rule

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Lane 2026-12-18, `packet/BUILTIN-LINKS-2` cut from the accepted `packet/BUILTIN-LINKS-1` tip `4aabcdd30` (BUILTIN-LINKS-1 is not changed). Charter P2 of `SMALLEST-CAPABILITY-SET` §4.2, the part BUILTIN-LINKS-1 left. No migration, no new grant, permission or change kind.
Critical paths: none edited. Disclosed edits outside the topic: the compiler's validation witness search (`formula-validation-plan.ts`, `-witness.ts`) and the validation path resolver (`formula-validation-path.ts`).
Merged first: nothing. `UNIVERSAL-CALCULATIONS-2` line 3 reads "BUILT (gates green in lane…)", not "review fixes done", so the blanket agreement price read onto a release WAITS (not built here).

**Today (file evidence).** The Raise binder took only an owner-built source ("Choose a company-owned record type you built as the record to raise from", dist S10). A rule comparing a field with a linked record's field was not offered on the built-in sales order (`resolveValidationPath` asked the source for `companyOwnership`, which a built-in order does not declare), and an EQUAL comparison with a linked field never compiled when bound to update (one linked record cannot witness both a passing and a failing changed-field update).
**Missing.** Drop ship (row 26); a guard against an order linked to another customer's agreement in the same company; a control proving the runtime's company lookup.
**Slice built (existing kinds only).** (1) `declareDocumentGeneration`: a built-in company document is a source by shape (`builtInGenerationSource`: a first-party type Customize already extends, not a line, read in exactly one company by its own get). Today: the sales and purchase orders. It raises, it never bills. The shared catalog lists the pairs, so the screen form and the AI drafter offer them. (2) The same-party rule is the existing `addValidation` comparison ("Customer party id equal to Agreement · Customer id"). The catalog now offers linked fields on the built-in order. The compiler may give each example its own linked record, or none, when no single linked record can witness both, so the rule binds to create AND update.
**Follow-ups (listed, not built).** Row 25: the credit note target. The credit's own create takes its state ("Draft") as an input with no default, and an admitted target is filled only by copies and the press's instant. It needs a module-declared fixed value in the admission, the binder and the docgen executor (receivables, Critical), plus P1 and POSTING-RULES-1 for the stock and posting halves. K04 as worded (a link ON the payment): the payment is written as a whole by the receivables capability (plan §10.6), so that is an owner ruling. A link TO the payment works and is unit-proven. Row 23's linked price waits on UNIVERSAL-CALCULATIONS-2 review fixes; that packet must check the party (the rule here) at price-read time. A blank cell instead of a denied list for a person without the linked type's read grant (gateway `relationLabels`) is not built.

## Review items -> what changed

1. ID collision (low): not touched. BUILTIN-LINKS-1 is merged as is, by the brief's NOTE. Listed for the next packet that touches `link.ts`.
2. No same-party rule (low): built. The party rule is above. It is proven on PostgreSQL on create and on an edit, with the control `bl2-party-rule-reads-the-agreement`.
3. Purchase order link unproven on PostgreSQL: proven. A purchase order's link to another company's agreement is refused ("relation target was not found").
4. `linkableBuiltInHeader` presence test: not touched (NOTE). The new source rule tests `cardinality === 'exactlyOne'`.
- Announce: a person without the linked read. Proven on PostgreSQL with the agreement read grant revoked: the sales order list returns no agreement value, and a write with an agreement link is refused (the rule cannot read it) with nothing of the agreement returned. The gateway's `relationLabels` path (the screen list) is not exercised.
- Controls: the missing runtime company control is added (`bl2-runtime-company-lookup`).
- Charter rulings: rows 26 and the payment link (to) are delivered. Rows 25 and 23 and K04 (on) are not (above).

## Claims

1. A sales order raises one draft purchase order through the purchase order's own create, in the sales order's company, with its lines' item and quantity. No price crosses: only the purchase order's admission (item, quantity) is offered, and the stored line price is empty. A second press raises nothing.
2. A sales order linked to another customer's agreement in the same company is refused, and so is an edit that moves a linked order to another customer. Nothing is stored.
3. A link on a built-in order to another company's record is refused by the runtime's company-scoped lookup (proven red).
4. Without the agreement read grant, nothing of the agreement is returned, and the party rule refuses rather than reads.
5. A built-in source never bills. A first-party type Customize does not extend (the payment) is no source.
Requirement rows: 26 (dist S10 re-recorded accepted + compiled; PostgreSQL). Rows 25 and 23 are not closed.

## Decisions

- The party rule is owner-declared with the existing validation kind, not a platform rule. The platform cannot know which field is "the party" generically.
- The witness widening runs only when every single-fixture proof fails, so every release that compiled before compiles to identical witnesses. An update example's prior record passes the rule on its own linked record, so the verifier can create it (found on PostgreSQL activation, fixed).
- Engines relied on: the docgen executor and once-store (unchanged), the target's own create and grants, the company-carrying foreign keys, `requireRelationTarget`, and the runtime validation path read (G16).

## Controls

`test/evidence/BUILTIN-LINKS-2.expected-red.json`: `bl2-runtime-company-lookup` (claim 3), `bl2-party-rule-reads-the-agreement` (claim 2), `bl2-drop-ship-once` (claim 1), `bl2-source-shape` and `bl2-builtin-source-never-bills` (claim 5). All five ran red; the results are under Gates.

## Gates

In the lane at `f4e0d5684`: typecheck clean (`tsc --noEmit`, 5120 MB). Eslint and prettier are clean on the touched files. `regen-shared --check` is current. `expected-red validate` reads 3902 entries in 342 manifests, all live.
Unit: `builtin-links-2` 6/6. 620/621 across the 31 nearby suites (customize forms and screen, the four AI drafter suites, the five discovery suites, link, docgen and document-from-source, field and formula validation, G16, X3 guarded moves, workflow conditions, apply-split, reader rungs, sales definition). The one failure is `g16-linked-reads-s2` "rung 114", which runs `git show 7900ebd…`, an object missing from this shallow clone (environment, as BUILTIN-LINKS-1 noted).
PostgreSQL: `builtin-links-2` 4/4 (about 255 s; claimed shard `postgres-113`, renumber at integration). The baseline inside every PostgreSQL control run re-passed it at the final code.
Controls: all five ran red with exactly their declared kills and were restored (`expected-red: OK`). The PostgreSQL runtime company control ran twice. The party-rule control kills the go-live itself: activation's verifier refuses the release ("verification negative probe unexpectedly succeeded").
Not verified: full CI, a browser run, `builtin-links` (BUILTIN-LINKS-1's PostgreSQL file, untouched code paths except the binder's source rule), and the screen list's linked label for a person without the linked read.

## Test it yourself

1. `node --import tsx --test test/unit/builtin-links-2.test.ts`: the catalog offers Sales order → Purchase order with its lines. The form and the drafter make the same button and the same party rule. Both apply and compile.
2. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/builtin-links-2.test.ts`: drop ship, the party rule, the crossed-company refusal and the revoked-grant read.
3. In the app: Customize → add the field "Drop ship supplier" on Sales order → "A button on Sales order creates a Purchase order", copy the supplier and the lines → on a sales order press it: one draft purchase order. Customize → Validation on Sales order → compare "Customer party id" Equal to "Agreement · Customer id".

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILTIN-LINKS-2","base":"4aabcdd30cf5183d24b95583c1f58d3cebfa2887","head":"f4e0d5684f1766f7d668631cbe968ffac25eb661","changedPaths":["docs/execution/audits/DIST-CUSTOMIZE-GAPS.md","package.json","packages/canonical-model/src/document-generation.ts","packages/canonical-model/src/formula-validation-path.ts","packages/compiler/src/formula-validation-plan.ts","packages/compiler/src/formula-validation-witness.ts","packages/customization/src/document-generation-draft.ts","test/architecture/repository-hygiene.test.ts","test/evidence/BUILTIN-LINKS-2.expected-red.json","test/helpers/builtin-links-fixture.ts","test/helpers/reachability-producers.ts","test/postgres/builtin-links-2.test.ts","test/unit/builtin-links-2.test.ts","test/unit/dist-discovery.test.ts","test/unit/docgen-customize.test.ts"],"symbols":["builtInGenerationSource","satisfiesValidations"]}
```
