# BILLING-MANY-1 — a record type carries several named billing bindings, drafting onto one invoice

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pending full
Branch `packet/BILLING-MANY-1` from `origin/packet/BATCH-249L` 8a690eff1 (not yet in main). Gap G10. Money: Critical. No migration, no reader rung, no grant.

## Scope (what existed, what was missing, the slice)
- Existed: `bindRatePlan` (`packages/customization/src/billing-binding.ts`, apply `apply/billing-binding.ts`) binds one plan to an owner-built type; derived IDs carry only the type's stem; apply refused any second binding on a type (R3); the drafter catalog (`billing-binding-draft.ts`) hid billed types. The engines already keep coverage per (record, plan) (`billing_coverage_lock/state`, 0082) and Generate's idempotence key is `[type, record, plan, component, occurrence, periodEnd]`; time is exact fractions (`domain/src/billing/cover.ts`), money rounded once.
- Missing: a second binding on a type; a second binding's charges joining the first's draft (Generate reused only its own plan's drafts, so two bindings meant two invoices).
- Built: an optional `binding` name on the one member, for Customize's form and the AI drafter alike (no new change kind, no AI exception); Generate offers the record's sibling bindings' live drafts after its own.
- Left as follow-ups: one Generate button for every binding of a record; the binding preview naming the binding, the shared invoice and the partial-day rule; a rate-plan binding shape in the signed-in builder, the signed-in owner proof and the G10 retirement; a collect button (BILLABLE-SOURCES) beside a binding on one type (still refused, "bill it one way").

## Claims
1. `bindRatePlan.binding` (lower-case words, ≤ 24) names a second, third… binding on a type. Unnamed keeps every existing byte and ID. A named binding's IDs, terms field ("Fees billing proposal"), quote, three price actions, Generate grant and page Task ("Generate fees charges") are its own (unit: applies, compiles).
2. Refused in words (unit, exact text): an unnamed second binding ("…Name this binding, such as "fees", to bill it a second way."), the same plan again, a name already used, another customer role; another invoice type is refused by apply and the drafter alike (sentence only, no case yet). Logistics L13b keeps its refusal with the new sentence; L13c (named, drafting onto the same invoice) is accepted and compiles.
3. The shared catalog lists a billed type with `boundAs`, `boundCustomer`, `boundInvoice`; `draftRatePlanBinding` drafts the named binding byte-equal to the typed member; the screen form asks for the name when the type is billed; the AI guidance says so.
4. PostgreSQL (member-built time binding + "fees" binding, fee note with posting): Generate and Generate fees draft 210.00 and 25.00 onto ONE note, either order; re-run before and after Issue drafts nothing; the agreement shortened after drafting re-drafts both onto the same note (180.00, 25.00), never twice; Issue posts 1100 D 235.00, 4000 C 210.00, 4900 C 25.00.
5. A part-used day bills whole under the plan's stated `wholeStarted` (2.75 days at 30 = 90.00, exact fractions). No agreed end: the quote says `notDue`, neither binding drafts; once agreed, both draft once onto one note.

## Controls (`test/evidence/BILLING-MANY-1.expected-red.json`, run red in lane)
- `bm1-sibling-drafts-not-offered` (second binding split onto its own invoice) → 4 PG cases. `bm1-binding-name-not-in-ids` (second binding dropped as a duplicate) → 4 unit cases.
- `bm1-stale-lines-kept` (a period billed twice after a change) → 1 PG case. (Removing the review's coverage is caught loudly by the unique supply key, `openItem.supplyDuplicate`, so it is no control.) `bm1-started-day-prorated` (time rounded the wrong way) → 1 PG case.
- `bm1-line-role-from-other-binding` (a line posted to the wrong account) → 4 PG cases.
- Re-pointed, not weakened: `bb1a-generate-confirmation-none` (BILLING-BINDINGS-1A) now anchors on the shared `generateLabel`.

## Gates (lane, Node 22.23.5 — the sandbox's; the pin is 22.22.2)
- typecheck (`NODE_OPTIONS=--max-old-space-size=5120`) clean; eslint and prettier clean on every touched file; `node scripts/regen-shared.mjs --check` current.
- Unit: 13 billing and Customize files, 492/492 (new `billing-many-bindings` 7/7; logistics 90/90 with L13b/L13c).
- PostgreSQL (sandbox PostgreSQL through `scripts/dev/fake-docker.sh`): new `billing-many-bindings` 6/6 (5 cases, about 55 s); regressions over the touched fixture and Generate: `billing-binding-interval` 4/4, `rental-invoice-journey` 5/5, `billing-drafts` 8/8, `billing-binding-possession` 15/15.
- Expected-red: all 5 BILLING-MANY-1 entries killed exactly as declared and restored; `bb1a-generate-confirmation-none` re-run, killed and restored; `expected-red.mjs validate` OK (4694 entries, 422 manifests).
- Architecture `repository-hygiene` + `ci-tiers`: 28/29; the one failure ("matrix lock and legacy-process waits fail busy at their bounded deadline") fails identically on the untouched base (timing, not this packet).

## Not verified
- The signed-in owner journey: the signed-in builder offers fixed design shapes and has none for a rate-plan binding, so the proof runs through the Customize member under the billing-drafts world (demo actor, fixture ledger setup), not by an owner signed in. G10 is therefore NOT retired in `combined-business-gaps.ts`.
- Full CI; byte-for-byte digest tests on the pinned Node.

## Decisions
- Name, not a second change kind: widening `bindRatePlan` keeps one schema for Customize and the AI drafter.
- Sibling bindings must share the customer role and the invoice type, so "one invoice" is guaranteed by declaration; the document core's header recheck (`writeSuppliedDraft`, FOR SHARE) still guards the shared draft.
- Sibling coverage is read, never locked: only the own plan's coverage row is locked and written.
- PostgreSQL file on shard postgres-130 (measured about 55 s); provisional.
- Edited outside my topic, minimally: `apps/web/src/customize-screen.ts` (one optional form field), `ai-draft-kinds.ts` (one guidance sentence).

## Test it yourself
1. `node --import tsx --test test/unit/billing-many-bindings.test.ts` (about a minute).
2. With PostgreSQL: `node --import tsx --test test/postgres/billing-many-bindings.test.ts` (about a minute).
3. In Customize: bind a daily plan to a record type with an invoice; add a second plan (a one-off fee); the binding form now asks for a binding name; name it "fees" and draft onto the same invoice. On a record press Generate charges, then Generate fees charges: one draft invoice with both lines. Press either again: nothing new.

```record-claim
{"schemaVersion": "northstar.record-claim/v1", "packet": "BILLING-MANY-1", "base": "8a690eff148c7e27dee5ed241e3f23f01d728a65", "head": "6a33d3bbb8943cafff3dd6d295c236075b54b049", "changedPaths": [".github/workflows/ci.yml", "apps/web/src/customize-screen.ts", "package.json", "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply/billing-binding.ts", "packages/customization/src/billing-binding-draft.ts", "packages/customization/src/billing-binding.ts", "packages/postgres-provider/src/billing-generate.ts", "test/architecture/repository-hygiene.test.ts", "test/evidence/BILLING-BINDINGS-1A.expected-red.json", "test/evidence/BILLING-MANY-1.expected-red.json", "test/helpers/billing-drafts-fixture.ts", "test/helpers/billing-drafts-world.ts", "test/helpers/reachability-producers.ts", "test/postgres/billing-many-bindings.test.ts", "test/unit/billing-many-bindings.test.ts", "test/unit/logistics-discovery.test.ts"], "symbols": [{"path": "packages/customization/src/billing-binding.ts", "name": "BindingNameSchema"}, {"path": "packages/customization/src/billing-binding.ts", "name": "bindingStem"}, {"path": "packages/customization/src/billing-binding.ts", "name": "bindingWords"}, {"path": "packages/customization/src/billing-binding.ts", "name": "deriveBindingIds"}, {"path": "packages/customization/src/apply/billing-binding.ts", "name": "bindRatePlan"}, {"path": "packages/customization/src/billing-binding-draft.ts", "name": "ratePlanBindingTargets"}, {"path": "packages/customization/src/billing-binding-draft.ts", "name": "draftRatePlanBinding"}, {"path": "packages/postgres-provider/src/billing-generate.ts", "name": "BILLING_GENERATE_FACTORY"}]}
```
