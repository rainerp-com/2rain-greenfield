# BUILTIN-LINKS-1 — built-in orders link to owner records, and a record type raises its own type

Status: Built (merged at bf2685300); integrated batch-244 verified at 4754e6419
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397
Lane 2026-12-18, `packet/BUILTIN-LINKS-1` from `fc2b52794` (batch-241), charter P2 of `SMALLEST-CAPABILITY-SET` §4.2. No migration, no new grant, permission or change kind. Critical paths: none.
Merged first (never rebased): `origin/packet/DOCUMENT-FROM-SOURCE-1` at `186fbe4dd` (BUILT, line 3 of its record). Its derived-file conflict was resolved by `regen-shared`.

**Today (file evidence).** An owner type could already link to a built-in order (`dist-discovery` P03). A link on a built-in was refused: "links on built-in record types are not supported yet" (`apply/link.ts`, C05, P04, K04, L69). A type raising its own type was refused: "Job cannot raise itself" (`canonical-model/src/document-generation.ts`, H29). DOCUMENT-FROM-SOURCE-1 admitted the built-in orders as Raise targets with no way back.
**Missing.** A built-in order could not say which owner record it belongs to, and could not point back to the record that raised it. A record type could not raise its own type.
**Slice built (two existing kinds widened).** (1) `addLink`: a built-in header admitted by shape takes an optional link to a record type you built. The shape is: Customize already extends it, it is not a line, its get carries a company scope, and it has its own form, page and list. Today that is the sales order and the purchase order. The IDs are `custom_`-prefixed, the built-in definition is untouched, and the column sits on the tenant's own table. The shared catalog lists these as `builtInLinkSources`, and the screen form and the AI drafter both read it. (2) `declareDocumentGeneration`: such a link may be the optional way back of a Raise into the built-in order. A type may raise its own type through a link on it to itself. The loop guard is declared: the button must be limited to states a new record does not start in. The catalog offers only those states.
**Follow-ups (listed, not built).** A built-in record as the source of a Raise (S10 drop ship, row 26). A link on the built-in payment (K04: the payment is not customizable). Built-in to built-in links. A self-raise on a type whose lines carry a total still fails to compile: a raised type's lines count as server-written (`capabilityInserts` generatedTarget plus relation closure; H29c). The credit-note target (S09, row 25). Row 23 needs C1 linked prices too.

## Claims

1. Only the sales and purchase orders are offered as link sources. Shared built-ins (item, location, party), payments, required links and links to built-in targets are refused in plain sentences.
2. A sales order created in a company keeps its link to an agreement of that company. A link to another company's agreement is refused by the runtime ("relation target was not found"). The storage foreign key also refuses it when written behind the runtime (23503). Nothing is created.
3. An agreement raises one draft sales order through the order's own create, linked back to the agreement. A second press raises nothing.
4. A Done visit raises one Scheduled visit of the same type that points back to it. A second press raises nothing. A Scheduled visit cannot press. An ungated button, or one gated on the starting state, is refused at apply and at compile with one sentence.
5. The screen form and the scripted AI drafter draft identical bytes for the link and for both buttons. All of them apply and compile.
Requirement rows: 17 (H29 and its row in `test/unit/handyman-discovery.test.ts`; Visit fixture proven on PostgreSQL), C05, P04, L69 (accepted and compiled), 23 in part (an order links back to its agreement; the linked price is C1). 25 and 26 are not closed (follow-ups).

## Decisions

- Admission by shape, not by name (`linkableBuiltInHeader`). Generic, and no domain definition is edited.
- Loop guard is a declared gate rather than a runtime depth count. It is checked where the binder already reads the lifecycle, so the screen form, the drafter and the compiler share one rule.
- The built-in order's back link is optional (the once-store still keeps provenance), so DOCUMENT-FROM-SOURCE-1's buttons are unchanged.
- Re-recorded L68 text (stale since DOCUMENT-FROM-SOURCE-1 admitted the sales order) and the `addLinkLaterRefusal` sentence in four unit files. Each assertion is kept exact, none is weakened.
- Engines relied on (no Critical file touched): company-carrying reference foreign keys from the compiler's storage lowering, the runtime's company-scoped relation check, and the docgen once-store and target create grants (X5-DOCGEN-3b).

## Controls

`test/evidence/BUILTIN-LINKS-1.expected-red.json`, all run red with exactly their declared kills, then restored (`expected-red: OK (3 ...)`):
- `bl-shared-builtin-admitted` -> claim 1 (crossed company: a shared built-in linking to one company's record).
- `bl-self-raise-ungated` -> claim 4 (repeated records: a runaway self-raise).
- `bl-once-dropped` -> claims 3 and 4 (a repeated document on a second press, for both the built-in back link and the self-raise).

## Gates

In the lane at `e54d72735`: typecheck clean (`tsc --noEmit`, 5120 MB). Eslint and prettier are clean on the touched files. `regen-shared --check` is current. `check:app-release` is clean.
Unit: 668/668 across 27 files (builtin-links, customize-forms, customize-screen, docgen-customize, document-from-source, the four AI drafter suites, the five discovery suites, link and linked-step suites, apply-split digests, reader-rung registry, sales definition).
PostgreSQL at `e54d72735`: `builtin-links` 4/4 (about 205 s locally; shard 112). Rerun after the binder change: `docgen-raise` 27/27 and `document-from-source` 6/6.
Not verified: full CI and the fresh-tenant replay snapshot (no storage schema change). No browser run of the new form options. `scripts/check-records.sh` cannot run in this shallow clone (`git ls-tree` of a missing parent object; this is the environment, not the packet).

## Test it yourself

1. `node --import tsx --test test/unit/builtin-links.test.ts`: 7 pass. The catalog offers Purchase order and Sales order as link sources. The form and the drafter make the same link and buttons.
2. With PostgreSQL (see brief): `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/builtin-links.test.ts`. A sales order keeps its agreement link, and another company's agreement is refused. "Release order" makes one draft sales order linked back. "Book return visit" on a Done visit makes one Scheduled visit pointing back. Pressing again says "this record already raised one".
3. In the app: Customize -> Add a link -> On "Sales order" -> Links to your own record type -> Draft link. Then a button on your record that creates a Sales order offers "Link back (optional)".

## Integration (batch 244)

Batch-244 integrator: Behavioral: no migration, grant or Critical path touched.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"BUILTIN-LINKS-1","base":"fc2b52794874a42b2bfbf0adf867b9910281a4cb","head":"e54d72735","changedPaths":["apps/web/src/customize-screen.ts","packages/canonical-model/src/document-generation.ts","packages/customization/src/ai-draft.ts","packages/customization/src/apply.ts","packages/customization/src/apply/link.ts","packages/customization/src/document-generation-draft.ts","packages/customization/src/targets.ts","test/evidence/BUILTIN-LINKS-1.expected-red.json","test/helpers/builtin-links-fixture.ts","test/postgres/builtin-links.test.ts","test/unit/builtin-links.test.ts"],"symbols":["linkableBuiltInHeader","builtInLinkSources","raisesItself"]}
```
