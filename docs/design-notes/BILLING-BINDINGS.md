# BILLING-BINDINGS — the Customize member that wires a rate plan to a record type (G2)

Design only, 2026-12-06, from `origin/main` `ec5e1a62`. No product code. Packet record:
`docs/execution/packets/BILLING-BINDINGS-DESIGN.md`. Inputs read: `RENTAL-CUSTOMIZE-GAPS.md` (branch
`audit/rental-customize`, rows S16-S18, S22, S34, build item 2), `RENTAL-WALKTHROUGH-GAPS.md` (branch
`audit/rental-walkthrough`, "Rental invoicing in detail"), `packages/canonical-model/src/billing.ts`,
`packages/compiler/src/billing.ts`, `packages/postgres-provider/src/billing-generate.ts`, `billing-quote.ts`,
`packages/customization/src/apply/rate-plan.ts`, `patch.ts`, `open-item-role.ts`, `booking-class.ts`,
`upgrade-replay.ts`, `docs/design-notes/BILLING-1-s3b.md`, and the two oracle fixtures
`test/helpers/role-binding-fixture.ts` and `test/helpers/billing-drafts-fixture.ts`.
**`packet/RENTAL-INVOICE-JOURNEY-1` is not on the remote** (`git ls-remote` 2026-12-06): its record could
not be read. §9 says what this design assumes in its absence and where it would stop.

Owner ruling 2026-12-06 (binding here): the rental walkthrough is authored **through Customize**, and the
member serves all five businesses (rental+repair, fabrication, distribution, logistics, handyman).

## 0. In plain language

Today an owner can save a rate plan's *shape* (`addRatePlanVersion`), but `patch.ts:446` strips
`bindings`, so the plan can neither read what was used, nor preview a price, nor draft an invoice. In the
tests, eight to twelve release members per plan are written by hand (`bindPlan`, role-binding-fixture
`:231-304`; the Generate block, billing-drafts-fixture `:144-200`). This design adds **one member,
`bindRatePlan`**, that the owner fills in as five choices — *which plan, on which record type, who and when
(customer, currency, requested start/end), what is measured (the agreed dates or the booking's actual
pickup-to-return), and where charges go (which invoice type, which posting role and tax code per
charge)* — and that generates exactly the members the fixtures hand-write. The compiler's existing binder
(`billingBindingProblem`, `billingDraftProblem`) stays the authority; the member only makes them reachable.

## 1. What the member produces (the oracle)

Applying `bindRatePlan` writes, and only writes, what the fixtures write today. Byte equality against the
fixture is the acceptance oracle (the pattern `test/unit/open-item-customize.test.ts` already uses).

| Generated member | Fixture source | ID (stem `S`, §2.3) |
|---|---|---|
| Quote read grant: copy of the billed type's `_read`, action `read` | `bindPlan` `:251-261` | `permission.custom_S_billing_quote` |
| Terms write grant: copy of the billed type's `_update`, action `update` | same | `permission.custom_S_billing_publish` |
| Quote query: copy of the type's `_get` with renamed selections, `readModel` = quote capability, `queries.evidence` (+ `parent` for a line plan), `resultFields.explanation` | `:262-280` | `query.custom_S_billing_quote` |
| Three terms operations (publish, override, assign), tier `o1`, terms grant, read back `_get`, effect `capability.terms` | `:281-292` | `operation.custom_S_billing_{publish,override,assign}` |
| Terms field: optional text, max length 4000 (reused when the type already has it as text; widened to 4000) | fixture `:166-168` (hand-widened) | `field.custom_<type>_billing_proposal` |
| `plan.bindings` {quoteQueryId, evidenceQueryId, agreedInterval{…, zone}, termsQueryId, termsFieldId, three operation IDs} | `:293-302` | — |
| Capability requirements `capability.terms` (recordMutation), `capability.quote` (read), once each | `:303-314` | — |
| **Possession source only:** usage query (copy of `_get`, `readModel` = `BOOKING_USAGE_CAPABILITY`, binding `BOOKING_USAGE_BINDING`, `queries.owner` = `_get`, `resultFields.usage`) and `arrearsSource {kind:'evidenceQuery', queryId, protocol: SERVICE_USE_PROTOCOL, subjectId: slot, earlyReturn?}`; requirement `BOOKING_USAGE_CAPABILITY` (read) | `test/helpers/billing-terms-suite.ts:258-274, 476-482` | `query.custom_S_service_usage` |
| **Interval source:** `arrearsSource {kind:'agreedInterval'}` | billing-drafts-fixture `:208` | — |
| **Drafts:** Generate grant (copy of the document type's `_create`, action `create`); Generate operation (copy of the billed type's `_update` minus `precondition`, tier `o1`, read back the quote query, effect `capability.generate`); requirement `capability.generate` (recordMutation); `bindings.drafts {generateOperationId, documentEntityId, lines?}` | billing-drafts-fixture `:140-213` | `permission.custom_S_billing_generate`, `operation.custom_S_billing_generate` |
| Evaluator bindings (apply result `permissionBindings`) for the three grants | `bindings.push` `:259, 147` | — |

Nothing else changes. In particular the member **does not** do the fixture's other hand edits: it does
not make the document type's required fields optional (billing-drafts-fixture `:128-139`). It refuses and
names the field instead (§4, R12; Q8).

## 2. Patch shape (closed, strict parser)

### 2.1 Authored member

```ts
// packages/customization/src/billing-binding.ts (new); listed in CUSTOMIZATION_PATCH_KINDS,
// ChangeMemberSchema, UPGRADE_PATCH_KINDS (with a replay fixture) and the drafter registry.
const id = CanonicalIdSchema;
const tax = z.union([z.strictObject({ code: id }), z.strictObject({ fieldId: id })]);
export const BindRatePlanSchema = z.strictObject({
  kind: z.literal('bindRatePlan'),
  schemaVersion: z.literal('v6'),
  plan: z.strictObject({ id, version: id }),             // an addRatePlanVersion already applied
  billedType: id,                                         // tenant record type or its line table
  roles: z.strictObject({
    customer: id,                                         // relation ID (required link) or required text field
    currency: id,                                         // currency field
    start: id, end: id,                                   // dateTime fields (stored or ADR-0087 logical)
    quantity: id.optional(),                              // required number; interval source only
    zone: z.string().min(1).max(100),                     // IANA zone, checked against the tz catalog
  }),
  readRolesFromParent: z.literal(true).optional(),        // line plan: roles read through the line's parent
  source: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('agreedInterval') }),
    z.strictObject({
      kind: z.literal('bookingPossession'),
      slotId: id,                                         // a TRACKED slot whose owner is billedType
      earlyReturn: z.strictObject({
        bill: z.enum(['agreedEnd', 'actualEnd']),
        minimumTerm: z.strictObject({ period: z.enum(billingPeriods), count: z.int().min(1).max(744) }).optional(),
      }).optional(),
    }),
  ]),
  timing: z.record(id, z.strictObject({                   // only beside its own addRatePlanVersion (§3.3)
    when: z.enum(['advance', 'arrears']),
    earlyEnd: z.enum(['keepPaidPeriod', 'prorateAndRefund']).optional(),
  })).optional(),
  drafts: z.strictObject({
    documentType: id,                                     // a declared receivable, debit side, with lines
    lines: z.array(z.strictObject({ componentId: id, roleId: id.optional(), taxCode: tax.optional() }))
      .min(1).max(32).optional(),
  }).optional(),
  // Recorded once by preparePatchForRecording, never authored (§2.3). Replay parses it verbatim.
  ids: RecordedBindingIdsSchema.optional(),
});
```

Strictness: every object is `strictObject`; unknown keys are `invalid` with the path (the parser's
existing behaviour). The authored member names **no** query, operation or permission ID: those are
derived. It names **no price**: rate tables stay under the terms operations (`patch.ts:443` comment,
"price publication and source attachment have separate authority").

### 2.2 Why one member, not four

The audit lists four needs (evidence source S17, quote S18, drafts S22, the Generate button). The
compiler refuses a binding without a quote query, terms queries and the interval roles
(`billingBindingProblem`: `!interval || outer?.queryType !== 'get'` -> `BILLING_SOURCE_FIELDS_REQUIRED`),
and refuses Generate without a bound quote (`op.readBack.targetId !== b.quoteQueryId`). A quote member
without a source member could never compile. So S17, S18 and S22 are one member with optional parts:
`drafts` absent is a quote-only binding (S18 alone: the S34 column and a quote document work); `drafts`
present is Generate charges (S22). The `source` choice is S17.

### 2.3 Recorded IDs

`preparePatchForRecording` (the `declareOpenItemPosting` `postingPin` precedent, `patch.ts:798`) adds
`ids` before persistence:

```ts
const RecordedBindingIdsSchema = z.strictObject({
  stem: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u),     // S
  quoteQueryId: id, quotePermissionId: id,
  termsPermissionId: id, publishOperationId: id, overrideOperationId: id, assignmentOperationId: id,
  termsFieldId: id,
  usageQueryId: id.optional(),                            // possession only
  generateOperationId: id.optional(), generatePermissionId: id.optional(),   // drafts only
  parentQueryId: id.optional(),                           // readRolesFromParent only
});
```

`S` is the billed type's local without `custom_`, and for a line table (`<parent>_lines`) the singular
`<parent>_line` — exactly the fixture's `local` (`bindPlan` `:239`). Recording the stem makes that rule
data, so a later change to the derivation never changes a replayed member. A member arriving with `ids`
from the drafter or the HTTP API is refused (`CUSTOMIZE_BILLING_BINDING_INVALID`, "Billing IDs are
assigned when the change is saved."); only the recorder and replay supply it.

## 3. Apply and compile

### 3.1 Apply (`packages/customization/src/apply/billing-binding.ts`)

In order, refusing at the first problem with `CUSTOMIZE_BILLING_BINDING_INVALID` (§4):
1. Resolve the plan `(id, version)` in `authored.billingPlans`; resolve the billed type (live, tenant,
   `companyOwnership: 'entityOwned'`; a line table's parent likewise) and its `_get`, `_read`, `_update`.
2. Check the one-binding rule (Q1): no other plan on this billed type has `bindings`, and this plan has
   none unless it is a new **version** of the bound plan id (rebinding, §5.2).
3. Check each role through the shared resolver the compiler uses (`resolveEngineRoleSource`,
   `billingPlanRoles`), so apply and compile cannot disagree.
4. Source: `bookingPossession` requires an active booking operation with `slotId`, `ownerEntity ===
   billedType`, `fulfilmentMode === 'tracked'` and `unit === plan.serviceUnit` (the provider's own check,
   `bookingServiceUseProvider.subjectProblem`, called directly).
5. Drafts: `bindOpenItems` resolves `documentType` to a receivable, debit-side issue binding with lines;
   lines are checked by `draftLinesProblem` (exported from the compiler for this; no copy).
6. ID collisions: each derived ID is absent (or, for the terms field, a text field of the billed type).
7. Write §1's members; set `plan.bindings` (and `timing`, §3.3); re-parse the bound plan through
   `BillingPlanSchema` (its superRefine depends on bindings: advance time needs a source, a meter needs
   readings, etc.) and refuse with the parser's first message.
8. Return `permissionBindings` for the new grants.

### 3.2 Compile

Unchanged. The member's output is ordinary release data; `billingBindingProblem` and
`billingDraftProblem` run as today. Apply mirrors their checks only to give the owner a sentence at
authoring time; a disagreement is a bug the oracle tests catch (A1-A4 assert apply-accepted ⇒ compiled).

### 3.3 Timing beside its plan

`addRatePlanVersion` validates the plan without bindings, so a time component billed in advance cannot be
saved alone (the fixture sets it by hand after binding, billing-drafts-fixture `:202-204`). `timing` on
`bindRatePlan` sets component timing **only when the plan version was added in the same change set**
(apply sees it as not in the base). On a published plan `timing` refuses: "Timing is part of the plan's
price; add a new version of the plan with it." Reason: rate tables are keyed by the plan digest
(`canonical-model/src/billing.ts:262-265`: "never rewritten: rate tables are keyed by the plan digest"); changing a published version's bytes would
orphan its prices. The owner flow is one change set: `addRatePlanVersion` + `bindRatePlan` (≤ 16).

## 4. Refusals (exact text owned by the slice; code `CUSTOMIZE_BILLING_BINDING_INVALID` unless noted)

| # | Condition | Message | Compiler twin |
|---|---|---|---|
| R1 | plan id/version absent | `Choose a rate plan version you added.` | — |
| R2 | billed type not live, not tenant, not company-owned | `Choose a company-owned record type you built.` | quote scope `exactlyOne` |
| R3 | type already billed under another plan / plan bound elsewhere | `This record type already bills under rate plan {id}; add a new version of that plan to change it.` | `owners.has` |
| R4 | customer not a required link or required text; with drafts, not a required link to the document's counterparty type | `Choose a required customer link to the {type} the invoice is addressed to.` | `BILLING_SOURCE_FIELDS_REQUIRED` / `BILLING_DRAFT_TARGET_INVALID` |
| R5 | currency not a currency field; start/end not date-times | `Choose a currency field and a start and end date-time on {type}.` | `BILLING_SOURCE_FIELDS_REQUIRED` |
| R6 | quantity beside possession | `Booking possession bills the quantity booked; remove the quantity field.` | B7 |
| R7 | slot absent, not owned by the type, not tracked, wrong unit | `Choose a tracked booking slot that {type} owns, in {unit}.` | `BILLING_EVIDENCE_SOURCE_REQUIRED` |
| R8 | document type not a receivable debit open item with lines | `Choose an invoice type: a receivable with lines.` | `BILLING_DRAFT_TARGET_INVALID` |
| R9 | posting role missing/not allowed; role on a type with no role field | compiler text verbatim (`every component names a posting role the document type allows`, …) | `draftLinesProblem` |
| R10 | tax code missing on a taxed type; literal not a catalog code; field not a selected text field | compiler text verbatim | `draftLinesProblem` |
| R11 | a supplied classification field has a default | `a supplied line classification has no default` | same |
| R12 | document header/line has a required field or link Generate does not write | `Generate cannot fill {field} on {type}; make it optional first.` | `BILLING_DRAFT_TARGET_INVALID` |
| R13 | derived ID already used | `{kind} {id} already exists.` (`CUSTOMIZE_DUPLICATE_LABEL`) | — |
| R14 | `timing` on a published plan | §3.3 text | — |
| R15 | bound plan fails `BillingPlanSchema` | parser's first message, prefixed `Rate plan {id}: ` | parse |
| R16 | `ids` supplied by an author | §2.3 text | — |

`saveWorkflow` and `narrowPermission` stay out of grouped drafts as today; `bindRatePlan` is allowed in a
change set (it must ride with `addRatePlanVersion` for §3.3).

## 5. Upgrade, replay, rollback — with live drafts

### 5.1 Replay

`upgrade-replay.ts` parses the stored member verbatim (with `ids`) and re-applies. Conflicts, mapped as the
open-item members are (`:358-380`): billed type, document type or slot retired in the target ->
`RETIRED_TARGET`; a derived ID taken by a first-party member -> `ID_COLLISION` (subject = the ID);
type no longer company-owned, document no longer a receivable, slot no longer tracked, plan schema refusal
-> `INCOMPATIBLE_TYPE` with the apply message as `observed`. Replay never re-derives `ids`.

### 5.2 Rebinding (a new plan version)

Coverage is keyed by **plan id** (`billing_coverage_lock(company, entity, record, plan.id)`), and pins are
carried per service (s3b §6). So a new **version** of the same plan id, bound by a new `bindRatePlan`,
keeps every coverage row, every pin and every issued line: the next Generate reviews against them and
drafts only differences. Stale drafts (role or tax code changed: s3b amendment 2a) are withdrawn and
re-drafted by Generate, never issued silently: a draft still open when the new release activates is
issued as it displays (its stored codes; Q6), or re-drafted if Generate runs first.

A binding under a **different plan id** on the same type is refused (R3). Reason: Generate refuses
`billing.coverageUnknown` when live coverage sits under a plan id the release does not declare (fix 6),
and coverage under a declared-but-unbound plan would be billed again by the replacement. Unbinding is a
later slice (Q3) because it needs a live-draft probe at publish.

### 5.3 Rollback

Rolling the release back to before the binding: the Generate and terms operations vanish from the
catalog; drafts already supplied stay ordinary drafts of the document type; the issue fence is the
open-item core's and is engine-neutral, so an issue of a supplied line still compares source revisions
and the use cursor (s3b §5). Coverage rows remain. Rolling forward again reuses them (same plan id) —
nothing billed twice. Rolling back to before `addRatePlanVersion` and then binding a **different** plan
id on that type refuses Generate `billing.coverageUnknown` until the old coverage is released (void):
loud, never a double bill. Pre-tenant (ADR-0066): the member adds one text column (terms field) and no
table; a planner refusal of it is a re-baseline.

## 6. Reader rungs

The member adds **no billing key**, so **no new billing reader rung**: a member-built plan carries the
fixture's bytes and therefore the fixture's floor — role source 60 (a customer link or logical date-time),
rules 54 (an `evidenceQuery` source), timing 56 / advance time 59 when `timing` is set, drafts 68, draft
lines 69 (`billingReleaseTerms`). A release without a bound plan claims none (unchanged). The patch kind
itself is a Customize language member (parser + `UPGRADE_PATCH_KINDS` with a replay fixture), not a
release reader. The running-charge column (§10) adds a surface key and takes **one** surface rung,
provisional top + 1 (highest on main: `VIEWER_FILTER_SURFACE_READER = 84`), renumbered at merge by `scripts/renumber-rungs.mjs`; older readers
refuse it by name.

## 7. Grants and company scope

- **Dedicated grants, fail closed.** The three grants are new permission IDs copied from the source grants
  (quote <- billed type read; terms <- billed type update; Generate <- document create), as the compiler
  requires ("each grant is dedicated", `quotePermission`, `termsPermission`; Generate: "no other operation
  holds" it, R4 counts transitions). No staff role holds them on publish (Q2): the publish screen lists
  "Who can see the price / publish prices / generate charges" with the roles that hold the source grant
  pre-ticked but unsaved. Nothing widens silently.
- `narrowPermission` applies to the generated operations like any other.
- **Company.** The billed type must be company-owned (R2); the quote query is `legalEntityScope:
  exactlyOne`; Generate takes the billed record's **stored** company, never an input (s3b §4.1); the draft
  header's company is that company. The document type is company-owned by `declareOpenItem`. A tenant-shared
  billed type is refused, never billed into "some" company.

## 8. Races with Generate and Issue

| Race | Outcome (mechanism) |
|---|---|
| Customize publish activates while Generate runs | Generate holds the business write fence for its release generation (`holdBusinessWriteFence`); it commits under the old release or refuses `BILLING_DRAFT_TARGET_INVALID` on the new pointer and the user retries. No mixed-release draft. |
| Rebind (new version) activates between Generate and Issue | Issue compares sources and use cursor, not the plan; the draft issues as displayed. If Generate runs first, changed lines are stale and re-drafted (5.2). |
| Two Generates on one record | Coverage row `FOR UPDATE` (Q1 of s3b); second sees the first's lines: difference 0, nothing written. |
| Booking Return recorded during Generate | Use cursor fenced at review and compared after the draft header (`serviceUseFence`): `billing.sourceChanged`, retry. |
| Booking Return recorded after drafting, before Issue | Issue refuses `openItem.lineSourceChanged`; Generate re-drafts on current possession. |
| Rollback while a draft is open | §5.3. |

The member adds no lock and no new write path; every row above is existing runtime behaviour that the
member's output must reach. A1-A5 prove the output reaches it (oracle equality), and A5 runs it.

## 9. Rental journey and the missing `RENTAL-INVOICE-JOURNEY-1` record

The walkthrough audit's open question is whether an `evidenceQuery` plan composes with Generate on a real
Booking Start/Return (`billing-terms-cycle-journeys.test.ts:313` stops at `readQuote`). That packet's
branch was not on the remote, so this design **assumes it composes** (s3b designed the cursor fence for
exactly this) and makes slice 1's journey test (A5) the proof on a member-built release. If A5 finds a
product defect in Generate's possession path, that is STOP (c) for the slice: report it, do not patch
Generate inside a Customize slice. If `RENTAL-INVOICE-JOURNEY-1` lands first, its hand-built release is a
third oracle: A5 asserts the member-built release yields the same lines.

**Dependency (honest):** possession needs a **tracked** slot owned by the billed type. No Customize member
creates one on main: `declareBookingClass` writes `fulfilmentMode: 'scheduled'` (`booking-class.ts:327`),
and the named slot is BOOKING-SLOT (audit item 3, not started). Slice 1 therefore accepts the possession
source against any tracked slot in the release, and its tests use the hand-written tracked slot of
`billing-terms-suite.ts:275-300`. The rental walkthrough is clickable end to end once BOOKING-SLOT emits
tracked slots; BOOKING-SLOT's charter should say so (one line). The interval source needs nothing.

## 10. The running charge column (S34) reads the quote query

- **Member:** a column kind on `saveListView`, `{ kind: 'billingQuote', planId }`, valid on a list whose
  source type is the plan's billed type (refused otherwise: `Choose a rate plan bound to this list's record
  type.`). Not a separate `addRunningChargeColumn` kind: it is a list column, and list views already
  replay and narrow. Surface rung per §6.
- **Read:** for each row on the visible page (page size capped at 50 for this column), the list read model
  invokes the plan's quote query through the semantic query gateway **under the viewer's grants**, as
  Generate does (`ctx.queryGateway.invoke(view, quoteRequest)`). The quote read model is stateless (s3b
  Q1: it never reads coverage), so the column never locks and never writes.
- **Shown:** the review's charge to date at the read instant — possession so far for a possession plan
  (an open booking is rated to now), the agreed band for an interval plan — before tax, in plan currency,
  labelled "Running charge (before tax)" (Q7). Not "unbilled": that needs coverage, which only Generate
  reads under its lock (later, if asked).
- **Missing grant:** the column is omitted for a viewer without the quote grant (never a zero). A row
  whose quote refuses (not due, source missing) shows "—" with the refusal code as the tooltip.
- This makes "On rent" (S33) show what each unit is costing without a stored, drifting total.

## 11. The AI drafter entry

- Registry entry in `ai-draft-kinds.ts` as a **choice draft** (rule 10, the `BookingClassDraft`
  precedent): `BindRatePlanDraft` = {plan (from listed plan versions), billedType (listed company-owned
  types), roles (listed fields per role kind), source kind + slot (listed tracked slots of that type),
  drafts.documentType (listed receivables with lines), per-component role (listed allowed roles) and tax
  code (listed catalog codes or listed text fields)}. `ai-draft.ts` converts it to the member; the model
  never emits IDs it was not offered, never `ids`, never prices.
- `targets.ts` gains the catalog the owner UI and the drafter share: plans, bindable types, tracked slots,
  receivables, roles, tax codes. One catalog, so the drafter cannot offer what apply refuses.
- Guidance text: "Bind a rate plan to the record it bills. Use the booking's pickup and return when the
  customer pays for actual use; use the requested dates otherwise."
- Slice 1 lands the kind with a **named drafter exception** (precedent: `addDocumentTemplateRevision`,
  `ai-draft-kinds.ts:395`), removed in slice 2. Reason: the catalog is the bulk of slice 2, and slice 1 is
  owed to the walkthrough first.

## 12. Five businesses, one member

| Business | Billed type | Source | Plan shape | Drafts to |
|---|---|---|---|---|
| Rental + repair | Rental order (requested start/end) | `bookingPossession` on the unit slot, `earlyReturn.bill: agreedEnd` | time day/week, damage waiver percentage | Invoice; roles rent / waiver; tax per code |
| Fabrication | Machining run / job | `bookingPossession` on the machine slot (hours) or `agreedInterval` | time hourly + set-up fixed one-off | Invoice; materials wait for X8 |
| Distribution | Sales order | `agreedInterval` (delivery window) | fixed one-off delivery fee, per quantity | Invoice; role freight |
| Logistics | Pickup / truck hire | `bookingPossession` on the truck slot | time hourly, minimum duration | Invoice; role haulage |
| Handyman | Service visit | `bookingPossession` on the technician slot (attendance) | call-out fixed one-off + time hourly | Invoice; roles labour / call-out |

Every row uses only §2's keys; none needs a business-named code path (rule 17). Repair lines on the same
invoice are X5-DOCGEN (one plan drafts one document, s3b §1c), not this member.

## 13. Smallest slices

| Slice | Delivers | Flips | Size |
|---|---|---|---|
| **1 — bind and Generate** | `bindRatePlan` with both sources, `timing`, `drafts` + `lines`; parser, apply, recorder `ids`, replay fixture, named drafter exception. A1-A10. | S17, S22 (and S18's data path) | M-L |
| 2 — drafter and catalog | `targets.ts` catalog, `BindRatePlanDraft`, conversion, exception removed. A11. | drafter column of S17/S18/S22 | M |
| 3 — running charge | `saveListView` column `billingQuote`, surface rung, gateway read per row. A12. | S34 | M |
| 4 — line plans and meters | `readRolesFromParent` (fixture's `LINE_PLAN`), `meterReadings` beside a source (BILLING-G8 keys). | — | S-M |
| 5 — unbind | Retire the generated operations; refused while live drafts exist (Q3). | — | M |

Slice 1 lets the rental walkthrough bill booking possession: order with requested dates → hold/confirm →
Start → late Return → Generate charges → issue → post (S21's posting) → void → re-Generate, with every
release member authored through Customize except the tracked slot (BOOKING-SLOT, §9). Not Critical by
pathspec (no `db/migrations`, no grant SQL); money-adjacent and grant-generating, so an Opus lane, and a
read is recommended after slice 1 (wider grant, wrong amount, crossed company are its silent-harm classes).

## 14. Acceptance

Each control is a one-line mutation of the slice's code or member output, run once, that must turn **one
named assertion** red; it is restored after.

| # | Claim | Test (file :: case) | Expected-red control -> assertion it kills |
|---|---|---|---|
| A1 | Header binding compiles to the fixture's bytes | `test/unit/billing-binding-customize.test.ts` :: "bindRatePlan on the agreement equals roleBindingAuthored's header plan" (canonical compare of plans, queries, operations, permissions, evaluator bindings, requirements) | quote grant copied from the `_get` query's permission instead of `_read` -> "equals the fixture" |
| A2 | Line plan with parent equals the fixture (slice 4) | same file :: "line plan reads roles through its parent" | omit `queries.parent` -> "equals the fixture" |
| A3 | Drafts equal billingDraftsAuthored (`{}`, `{waiver, lines}`, `{tax, posting, lines}`) | same file :: "Generate drafts equal the fee-note fixture" | Generate grant reuses the fee note `_create` -> "equals the fixture" **and** compile `BILLING_DRAFT_TARGET_INVALID` (silent-harm: wider grant) |
| A4 | Possession source equals billing-terms-suite's usage query and source | same file :: "booking possession binds the tracked slot" | write `subjectId` = the class slot -> "equals the fixture" |
| A5 | Member-built release bills possession end to end | `test/postgres/billing-binding-journey.test.ts` :: "rental order: pickup, late return, Generate, issue, post, void, re-Generate" (asserts period, rate, quantity, cents, posting roles; re-Generate after void drafts the same cents once) | member writes `agreedInterval` instead of the possession source -> "late return bills the extra day" (silent-harm: wrong amount) |
| A6 | Company scope | A5 :: "a record in company B drafts into B" | quote query scope copied as `any` -> compile refusal assertion "compiles" (silent-harm: crossed company) |
| A7 | Refusals R1-R16 with exact text | `billing-binding-customize.test.ts` :: one case per row | drop the tracked check in apply -> R7 case (compile still refuses; the owner sentence is lost) |
| A8 | Apply-accepted ⇒ compiled, for every accepted case | same file :: "every accepted binding compiles" | none (property over A1-A5 inputs) |
| A9 | Replay conflicts | `test/unit/customization-upgrade-replay.test.ts` :: "bindRatePlan replays verbatim; retired type is RETIRED_TARGET; taken ID is ID_COLLISION" | replay re-derives `ids` -> "replays verbatim" (stem change) |
| A10 | Rebind keeps coverage | A5 :: "a new plan version re-drafts only the difference" | member binds a fresh plan id on rebind (R3 removed) -> "coverageUnknown refuses" expectation flips to a second full charge (silent-harm: double bill) |
| A11 | Drafter offers only catalog IDs (slice 2) | `test/unit/ai-draft-kinds.test.ts` coverage + `bindRatePlan` draft cases | offer a scheduled slot in the catalog -> "drafter never offers a slot apply refuses" |
| A12 | Running charge reads the quote under the viewer's grant (slice 3) | `test/postgres/billing-running-charge.test.ts` :: "on-rent list shows charge to now; hidden without the quote grant" | read the quote under the release's system role -> "hidden without the quote grant" (silent-harm: price leak) |
| A13 | Discovery flips | `test/unit/rental-customize-discovery.test.ts` (audit branch; when merged) S17, S18, S22 accepted; S34 in slice 3 | — (refusal text assertions flip by design) |

Gates: CI green on the packet branch; `scripts/check-records.sh`; A5 in the PostgreSQL shard (budget per
evidence-on-demand).

## 15. Open questions, with recommended answers

1. **One bound plan per record type?** Recommend yes through slice 4 (stems are per type, the compiler's
   grant rules assume one quote per plan). Two plans per type (e.g. rent and a separate service contract)
   take a per-plan stem later. Writer decides.
2. **Who holds the new grants on publish?** Recommend fail-closed: nobody until the owner ticks roles on
   the publish screen (pre-ticked from the source grant, unsaved). **OWNER RULING** (grants are a silent-harm
   class; the alternative auto-assigns and is one click shorter).
3. **Unbind with live drafts?** Recommend refuse while any supplied draft line is live (a read-only
   coverage probe at publish); issued lines are untouched; the plan stays declared so coverage stays known.
   **OWNER RULING** (money: what happens to an open invoice draft).
4. **Can a class (scheduled) reservation bill by possession?** Recommend no: scheduled bookings carry no
   pickup/return facts; they bill by the agreed interval. Writer decides.
5. **Publish rate tables through Customize?** Recommend no: prices stay under the terms operations
   (separate authority, `patch.ts:443`). Writer decides.
6. **A draft open across a rebind issues with its old tax code?** Recommend yes, as displayed (the person
   approves what they see); Generate first re-drafts it. **OWNER RULING** (tax on an issued document).
7. **Running charge before or after tax?** Recommend before tax, labelled so; tax is assessed on the
   document. **OWNER RULING** (money display).
8. **Document fields the fixture hand-relaxes:** recommend the member refuses (R12) and names the field,
   never relaxes presence itself. Writer decides.
9. **Terms field widening to 4000:** recommend widen on reuse (a non-narrowing change) and create at 4000
   when absent, matching the fixture. Writer decides.
10. **If A5 shows possession does not compose with Generate:** STOP (c); file the Generate defect as its
    own packet, ship slice 1 for the interval source only. Writer reports.
