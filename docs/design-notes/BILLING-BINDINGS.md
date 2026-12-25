# BILLING-BINDINGS — the Customize member that wires a rate plan to a record type (G2)

Design only. Written 2026-12-06 from `origin/main` `ec5e1a62`; **amended 2026-12-06 (round 1)** against
`origin/main` `034651109` for the design read `docs/execution/reviews/BILLING-BINDINGS-design-read.md`
(findings F1-F12, orchestrator rulings Q-A..Q-E). No product code. Packet record:
`docs/execution/packets/BILLING-BINDINGS-DESIGN.md` (its "Amendment round 1" section maps each finding to
the section here that closes it). Inputs read: `RENTAL-CUSTOMIZE-GAPS.md` (branch `audit/rental-customize`,
rows S16-S18, S22, S34, build item 2), `RENTAL-WALKTHROUGH-GAPS.md` (branch `audit/rental-walkthrough`),
`packages/canonical-model/src/billing.ts`, `packages/compiler/src/billing.ts`,
`packages/postgres-provider/src/billing-generate.ts`, `packages/customization/src/apply/*.ts`, `patch.ts`,
`open-item-role.ts`, `booking-class.ts`, `upgrade-replay.ts`, `render.ts`, `packages/operations-agent/src/
risk.ts` and `session.ts`, `docs/design-notes/BILLING-1-s3b.md`, and the two oracle fixtures
`test/helpers/role-binding-fixture.ts` and `test/helpers/billing-drafts-fixture.ts`.
`packet/RENTAL-INVOICE-JOURNEY-1` is not on the remote; §9 says what this design assumes without it.

Owner ruling 2026-12-06: the rental walkthrough is authored **through Customize**, and the member serves
all five businesses (rental+repair, fabrication, distribution, logistics, handyman) — within the limits
§12 states plainly.

## 0. In plain language

Today an owner can save a rate plan's *shape* (`addRatePlanVersion`), but `patch.ts` strips `bindings`, so
the plan can neither read what was used, nor show a price, nor draft an invoice. In the tests, eight to
twelve release members per plan are written by hand. This design adds **one member, `bindRatePlan`**,
that the owner fills in as five choices — *which plan, on which record type, who and when (customer,
currency, requested start and end), what is measured (the agreed dates; later, the booking's actual
pickup-to-return), and where charges go (which invoice type, which posting role and tax code per
charge)* — and that writes exactly the members the fixtures write. The compiler's checks stay the
authority; the member only makes them reachable.

Four things the owner should know up front:
- **Binding makes two invoice fields optional.** So that "Generate charges" can draft an invoice, the
  binding makes the invoice's *name* and its lines' *line number* optional — those two only (§1.1).
- **Several plans per record type (BILLING-MANY-1).** A second binding takes a name, bills other work
  than the first (never the same time or meter twice), and shares its customer, currency and invoice
  type. The record keeps ONE Generate charges, which drafts every binding onto one invoice, all or
  nothing. Changing a live binding gets its own design later (§5.2).
- **Who can use the new buttons.** At activation, only roles that hold *all* permissions (the Admin
  role) can see prices, publish prices and generate charges. Other roles cannot be given them through
  Customize yet; a "who can" picker is its own later slice (§7).
- **A person always confirms money actions.** Publishing, overriding or assigning prices, and
  generating charges, each need a person's confirmation, including when the assistant proposes them
  (§7.1).

## 1. What the member produces (the oracle)

Applying `bindRatePlan` writes, and only writes, what the fixtures write once they carry the three
fixture edits in §1.2. Byte equality against the fixture is the acceptance oracle (the pattern
`test/unit/open-item-customize.test.ts` already uses).

| Generated member | Fixture source | ID (stem `S`, §2.3) |
|---|---|---|
| Quote read grant: copy of the billed type's `_read` under a new ID, action `read` | `bindPlan` | `permission.custom_S_billing_quote` |
| Terms write grant: copy of the billed type's `_update` under a new ID, action `update` | same | `permission.custom_S_billing_publish` |
| Quote query: copy of the type's `_get` with renamed selections, `readModel` = quote capability, `queries.evidence` (+ `parent` for a line plan), `resultFields.explanation` | same | `query.custom_S_billing_quote` |
| Three terms operations (publish, override, assign), tier `o1`, **confirmation `humanRequired`**, terms grant, read back `_get`, effect `capability.terms` | same (edited, §1.2) | `operation.custom_S_billing_{publish,override,assign}` |
| Terms field: optional text, maximum length 4000, **created by the member** (field plus its `_get` selection, as a Customize text field is created); an existing field under that ID is reused only if it is text of length ≥ 4000, otherwise refused (R17) | same (edited, §1.2) | `field.custom_S_billing_proposal` |
| `plan.bindings` {quoteQueryId, evidenceQueryId, agreedInterval{…, zone}, termsQueryId, termsFieldId, three operation IDs} | same | — |
| Capability requirements `capability.terms` (recordMutation), `capability.quote` (read), once each | same | — |
| **Interval source (slice 1a):** `arrearsSource {kind:'agreedInterval'}` | billing-drafts-fixture | — |
| **Possession source (slice 1b):** usage query (copy of `_get`, `readModel` = `BOOKING_USAGE_CAPABILITY`, binding `BOOKING_USAGE_BINDING`, `queries.owner` = `_get`, `resultFields.usage`) and `arrearsSource {kind:'evidenceQuery', queryId, protocol: SERVICE_USE_PROTOCOL, subjectId: slot, earlyReturn?}`; requirement `BOOKING_USAGE_CAPABILITY` (read) | `test/helpers/billing-terms-suite.ts` | `query.custom_S_service_usage`; **amended by BILLING-BINDINGS-1B2:** the member reuses the owner bookings read `query.<own>_bookings` that `declareBookingSlot` mints (same read model, binding, owner query and its own read grant), recorded as `ids.usageQueryId`; it mints no usage query or grant |
| **Drafts:** Generate grant (copy of the document type's `_create`, action `create`); Generate operation (copy of the billed type's `_update` minus `precondition`, tier `o1`, **confirmation `humanRequired`**, read back the quote query, effect `capability.generate`); requirement `capability.generate` (recordMutation); `bindings.drafts {generateOperationId, documentEntityId, lines?}` | billing-drafts-fixture (edited, §1.2) | `permission.custom_S_billing_generate`, `operation.custom_S_billing_generate` |
| **Drafts:** presence relaxation of the document type's name field and its line table's line-number field (§1.1) | billing-drafts-fixture (edited, §1.2) | — |

The evaluator bindings for the three new grants need no step: `customPermissionBindings`
(`packages/customization/src/apply.ts:220-233`) already returns one for every tenant permission.

### 1.1 Name and line number become optional (F1, ruling Q-A)

Every Customize record type makes its first field (the name) required (`apply/record-type.ts:74`), and
every line table makes "Line number" required (`apply/line-table.ts:132`). The compiler refuses a
Generate binding while the document or its lines carry a required field Generate does not write
(`compiler/src/billing.ts:363-390`); Generate writes the currency, the amount, the state and the
supplied classifications (role, tax code) and the counterparty and parent links. No Customize member
can make a field optional today. So without help, an owner who builds an invoice and binds it gets a
refusal they cannot act on.

The rule: **when `drafts` is present, the member sets presence to optional on exactly two fields** —
the document type's name field (its first field) and its line table's line-number field. This is the
same move `declareOpenItemApplication` already makes on its own type (`open-item-role.ts:443-449`).
Any *other* required field or required link the owner added that Generate does not write is refused by
name (R12): `Generate cannot fill {field} on {type}. Charges can be drafted only into an invoice type
whose other fields are optional.` No Customize member makes an existing field optional today, so the
owner builds (or rebuilds, pre-tenant) the invoice type without that requirement.

What this means for people:
- **Name.** A drafted invoice has no name. People find it by its customer, its number field (if the
  owner added one) and its date. A person may still type a name on the draft. Manually created
  invoices of that type may now also be saved without a name — the same trade the application type
  already makes.
- **Line number — who numbers supplied lines.** Nobody, in slice 1a: Generate writes no line number,
  and this design does not change Generate. Lines a person adds in the document editor are still
  numbered by their position there (`module-runtime-interpreter.ts:2073`). The journey test asserts
  how a drafted invoice lists its unnumbered charge lines and the slice record says it in one line. If
  the owner wants Generate to number its own lines, that is a Generate change filed as its own packet,
  not done inside this Customize member.
- Relaxing presence never narrows storage. If the planner nevertheless refuses it, that is a
  re-baseline (ADR-0066), not a transition. **Amended by BILLING-BINDINGS-1B (S22):** the planner now
  plans a released required field made optional, nothing else moved, as one `relaxNotNull`
  (`DROP NOT NULL`; stored values kept), so binding onto an invoice type from an earlier change compiles.

### 1.2 The three fixture edits the oracle needs

Byte equality holds only once the fixtures write what the member writes. Slice 1a edits them, in the
same commit as the member:
1. **Confirmation (F4, Q-C).** `role-binding-fixture.ts` `bindPlan` sets `confirmation: 'humanRequired'`
   on the three terms operations (today they inherit `'none'` from the spread `_update`);
   `billing-drafts-fixture.ts` does the same on the Generate operation.
2. **Presence (F1, Q-A).** `billing-drafts-fixture.ts` narrows its relaxation loop (today it relaxes
   every required field on the fee note and its lines except currency, amount and tax code) to the
   name and line-number fields only. The fee note's other required fields are currency (written) and
   the state field (written); the slice confirms nothing else is required and, if something is, makes
   it optional in the fixture's own authored patches the way an owner would — never in the member.
3. **Terms field (F10).** Both fixtures today author "Billing proposal" as a default-length text field
   and widen it to 4000 by hand (`role-binding-fixture.ts:175-178`, `billing-drafts-fixture.ts:131-133`).
   The authored patches drop that field and the widening loops; `bindPlan` writes the field at 4000
   exactly as the member creates it.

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
  billedType: id,                                         // tenant record type (line tables: slice 4)
  roles: z.strictObject({
    customer: id,                                         // relation ID (required link) or required text field
    currency: id,                                         // currency field
    start: id, end: id,                                   // dateTime fields (stored or ADR-0087 logical)
    quantity: id.optional(),                              // required number; interval source only
    zone: z.string().min(1).max(100),                     // IANA zone, checked against the tz catalog
  }),
  source: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('agreedInterval') }),
    // Slice 1b adds, as a second variant (additive; 1a members still parse):
    // z.strictObject({ kind: z.literal('bookingPossession'), slotId: id, earlyReturn: … .optional() }),
  ]),
  timing: z.record(id, z.strictObject({                   // only while the plan version is unbound (§3.3)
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

Slice 1b's variant: `{ kind: 'bookingPossession', slotId, earlyReturn?: { bill: 'agreedEnd' |
'actualEnd', minimumTerm?: { period, count 1..744 } } }`. Slice 4 adds `readRolesFromParent: true` for a
line plan. Each is a new optional key or union variant, so a member recorded by an earlier slice parses
unchanged.

Strictness: every object is `strictObject`; unknown keys are `invalid` with the path. The authored
member names **no** query, operation or permission ID: those are derived. It names **no price**: rate
tables stay under the terms operations (`patch.ts` comment, "price publication and source attachment
have separate authority").

### 2.2 Why one member, not four

The compiler refuses a binding without a quote query, terms queries and the interval roles
(`billingBindingProblem` -> `BILLING_SOURCE_FIELDS_REQUIRED`), and refuses Generate without a bound
quote (`op.readBack.targetId !== b.quoteQueryId`). A quote member without a source member could never
compile. So S17, S18 and S22 are one member with optional parts: `drafts` absent is a quote-only binding
(S18: the S34 column and a quote document work); `drafts` present is Generate charges (S22). The
`source` choice is S17.

### 2.3 Recorded IDs

`preparePatchForRecording` (the `declareOpenItemPosting` `postingPin` precedent) adds `ids` before
persistence:

```ts
const RecordedBindingIdsSchema = z.strictObject({
  stem: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/u),     // S
  quoteQueryId: id, quotePermissionId: id,
  termsPermissionId: id, publishOperationId: id, overrideOperationId: id, assignmentOperationId: id,
  termsFieldId: id,
  usageQueryId: id.optional(),                            // possession only (1b)
  generateOperationId: id.optional(), generatePermissionId: id.optional(),   // drafts only
  parentQueryId: id.optional(),                           // line plan only (slice 4)
});
```

`S` is the billed type's local without `custom_` (for a line table, slice 4, the singular
`<parent>_line`) — the fixture's `local`. Recording the stem makes that rule data, so a later change to
the derivation never changes a replayed member. A member arriving with `ids` from the drafter or the
HTTP API is refused (R16, "Billing IDs are assigned when the change is saved."); only the recorder and
replay supply it. These IDs are a one-way door (§15).

## 3. Apply, preview and compile

### 3.1 Apply (`packages/customization/src/apply/billing-binding.ts`)

In order, refusing at the first problem with `CUSTOMIZE_BILLING_BINDING_INVALID` (§4):
1. Resolve the plan `(id, version)` in `authored.billingPlans`; resolve the billed type (live, tenant,
   `companyOwnership: 'entityOwned'`) and its `_get`, `_read`, `_update`.
2. **One binding per name on a type, one binding per plan id (F2, Q-D; amended by BILLING-MANY-1: a
   second binding needs its own name, and R3b refuses the same time or meter under two plans).**
   As first built, refuse (R3) if any plan in the release
   whose bindings name this billed type is already bound — whatever its id or version — or if any
   version of this plan id is already bound. No rebinding in slice 1.
3. Check each role through the shared resolver the compiler uses (`resolveEngineRoleSource`,
   `billingPlanRoles`), so apply and compile cannot disagree.
4. Source. Slice 1a: `agreedInterval` only. Slice 1b: `bookingPossession` requires an active booking
   operation with `slotId`, `ownerEntity === billedType`, `fulfilmentMode === 'tracked'` and `unit ===
   plan.serviceUnit`, checked through the public `serviceUseProvider(BOOKING_USAGE_BINDING)`
   (`canonical-model/src/service-evidence.ts:100`) and its `subjectProblem` — never the private
   `bookingServiceUseProvider` constant (`canonical-model/src/booking.ts:1015`).
5. Drafts: `bindOpenItems` (`canonical-model/src/open-item.ts:395`) resolves `documentType` to a
   receivable, debit-side issue binding with lines; lines are checked by `draftLinesProblem`, which
   slice 1a **moves** from `compiler/src/billing.ts:428` (private today) to `canonical-model` beside
   `bindOpenItems`; the compiler then imports it from there. One function, two callers, no copy, and
   customization keeps not reaching into compiler source files.
6. Drafts: relax the two fields of §1.1; then refuse (R12) any remaining required field or link on the
   document or its lines that Generate does not write.
7. ID collisions: each derived ID is absent, except the terms field (R17 rule, §1).
8. Write §1's members; set `plan.bindings` (and `timing`, §3.3); re-parse the bound plan through
   `BillingPlanSchema` (its superRefine depends on bindings) and refuse with the parser's first message.

### 3.2 Preview (`packages/customization/src/render.ts`, F9)

Every member gets its plain-language preview in `render.ts` (rate plans: `render.ts:199-263`).
`bindRatePlan` renders, for example:

> Bills **Rental order** under rate plan **rent-day** version **2**, from the requested start and end
> (Mountain Time). Adds actions **Publish prices**, **Override price**, **Assign price** and
> **Generate charges** (drafts **Invoice**: rent → posting role Rent, tax GST). Makes **Name** on
> Invoice and **Line number** on its lines optional so charges can be drafted. Who can use them:
> **Admin** (all permissions). Other roles cannot be given them yet. A person confirms each of these
> actions, also when the assistant proposes it.

The role list comes from the release's staff roles: every role whose `applicationPermissions` is
`'all'`, by label. Acceptance A7 asserts this text.

### 3.3 Timing while unbound (F7)

`addRatePlanVersion` validates the plan without bindings, so a time component billed in advance cannot
be saved alone. `timing` on `bindRatePlan` sets component timing **only while that plan version has no
bindings** in the release being built. Once bound, `timing` refuses (R14): "Timing is part of the
plan's price; add a new version of the plan with it." Apply can see this (it holds the release), unlike
a change-set boundary, which `applyOne` never sees (`apply.ts:130-201` passes the chain's `previous`
and one cloned release). The safety is the same: prices are published through the terms operations,
which only exist once the plan is bound, so an unbound version has no published prices to orphan
(rate tables are keyed by the plan digest, "never rewritten"). With R3, a bound version is never bound
again in slice 1, so in practice `timing` and the first binding travel together.

### 3.4 Compile

Unchanged except that `draftLinesProblem` is imported from `canonical-model` (§3.1 step 5). The member's
output is ordinary release data; `billingBindingProblem` and `billingDraftProblem` run as today. Apply
mirrors their checks only to give the owner a sentence; a disagreement is a bug the oracle tests catch
(A8).

## 4. Refusals (exact text owned by the slice; code `CUSTOMIZE_BILLING_BINDING_INVALID` unless noted)

| # | Condition | Message | Compiler twin |
|---|---|---|---|
| R1 | plan id/version absent | `Choose a rate plan version you added.` | — |
| R2 | billed type not live, not tenant-built, not company-owned | `Choose a company-owned record type you built.` | quote scope `exactlyOne` |
| R3 | type already bills under a plan, or this plan id is already bound (any version) | `{type} already bills under rate plan {id}. Changing a binding is not available yet.` (BILLING-MANY-1: on the type, only the same name; an unnamed second one is told to name itself) | `owners.has` / `publishers.has` |
| R3b | BILLING-MANY-1: time beside time (two different slots too), the same meter stream, or a fixed fee under a component ID already bound (ADR-0083), on one type | `{type}'s time is already billed by rate plan {id}; a second time charge would bill the same days twice. Put both rates in one plan.` | — |
| R4 | customer not a required link or required text; with drafts, not a required link to the document's counterparty type | `Choose a required customer link to the {type} the invoice is addressed to.` | `BILLING_SOURCE_FIELDS_REQUIRED` / `BILLING_DRAFT_TARGET_INVALID` |
| R5 | currency not a currency field; start/end not date-times | `Choose a currency field and a start and end date-time on {type}.` | `BILLING_SOURCE_FIELDS_REQUIRED` |
| R6 | quantity beside possession (1b) | `Booking possession bills the quantity booked; remove the quantity field.` | — |
| R7 | slot absent, not owned by the type, not tracked, wrong unit (1b) | `Choose a tracked booking slot that {type} owns, in {unit}.` | `BILLING_EVIDENCE_SOURCE_REQUIRED` |
| R8 | document type not a receivable debit open item with lines | `Choose an invoice type: a receivable with lines.` | `BILLING_DRAFT_TARGET_INVALID` |
| R9 | posting role missing/not allowed; role on a type with no role field | compiler text verbatim | `draftLinesProblem` |
| R10 | tax code missing on a taxed type; literal not a catalog code; field not a selected text field | compiler text verbatim | `draftLinesProblem` |
| R11 | a supplied classification field has a default | `a supplied line classification has no default` | same |
| R12 | after §1.1's two relaxations, the document or its lines still has a required field or link Generate does not write | `Generate cannot fill {field} on {type}. Charges can be drafted only into an invoice type whose other fields are optional.` | `BILLING_DRAFT_TARGET_INVALID` |
| R13 | derived ID already used | `{kind} {id} already exists.` (`CUSTOMIZE_DUPLICATE_LABEL`) | — |
| R14 | `timing` on a plan version that is already bound | §3.3 text | — |
| R15 | bound plan fails `BillingPlanSchema` | parser's first message, prefixed `Rate plan {id}: ` | parse |
| R16 | `ids` supplied by an author | §2.3 text | — |
| R17 | terms field ID exists but is not text of length ≥ 4000 | `{field} on {type} is too short to hold a rate table; it must allow 4000 characters.` | `selectedField … textFieldType` |
| R18 | `bookingPossession` before slice 1b | parser: unknown union variant | — |

`saveWorkflow` and `narrowPermission` stay out of grouped drafts as today; `bindRatePlan` is allowed in
a change set (it usually rides with `addRatePlanVersion`).

## 5. Upgrade, replay, rollback

### 5.1 Replay

`upgrade-replay.ts` parses the stored member verbatim (with `ids`) and re-applies. Conflicts, mapped as
the open-item members are: billed type, document type or slot retired in the target -> `RETIRED_TARGET`;
a derived ID taken by a first-party member -> `ID_COLLISION` (subject = the ID); type no longer
company-owned, document no longer a receivable, slot no longer tracked, plan schema refusal ->
`INCOMPATIBLE_TYPE` with the apply message as `observed`. Replay never re-derives `ids`.

### 5.2 Rebinding — refused in slice 1, its own design later (F2, Q-D)

Slice 1 refused any second binding on a bound type; since BILLING-MANY-1 a second, named one is taken.
Any binding of a plan id already bound is still refused (R3).
Reason, on main: the stem is per type, so a v2 binding derives the same quote, terms and Generate IDs;
the compiler refuses two bound plans sharing them (`compiler/src/billing.ts:233-235, 250-253, 266`);
Generate picks its plan by `plans.find` on the operation ID (`billing-generate.ts:195-198`), i.e. the
old version; `addRatePlanVersion` only appends (`apply/rate-plan.ts:15-21`); and stripping v1's
bindings would change v1's digest, which covers the bindings except `drafts.lines`
(`billing-normalization.ts:51-56`, `domain/src/billing/terms.ts:17-22`), orphaning its published prices.

The rebind design must answer, before any code: what happens to v1's bindings, digest and pins; how
Generate chooses between versions; and the "publish prices again" step (v2 has a new digest, so nothing
quotes until its prices are published). Pre-tenant, a wrong binding is a re-baseline (ADR-0066). The
earlier §5.2 claim — "a new version keeps coverage and re-drafts only the difference" — is withdrawn
with A10.

### 5.3 Rollback

Rolling the release back to before the binding: the Generate and terms operations vanish from the
catalog; drafts already supplied stay ordinary drafts of the document type; the issue fence is the
open-item core's and is engine-neutral, so an issue of a supplied line still compares source revisions
(and, in 1b, the use cursor). Coverage rows remain; rolling forward again reuses them (same plan id) —
nothing billed twice. The plan id itself may stay declared (its plan was added by an earlier release), so
Generate counts coverage as known only under a plan the live release **binds** to that record type
(BILLING-MANY-1 fix round 2; before it, a declared plan was enough and the same days were billed twice).
Since BILLING-FOLLOWUPS-1 the charges of every other plan are read and compared by what they billed (their
stored occurrence). Generate refuses `billing.coverageUnknown`, naming the old plan and the new, and drafts
nothing, on each record whose old charges are for work a plan it drafts would bill again: time beside time,
the same meter, or a fee with the same component ID (the rule `billedTwiceProblem` applies when binding).
The same holds for a plan id used again for other work. Other old charges, such as a fee whose rule was
rolled back, leave the record billable; a draft that still carries one takes no new line. But days a plan
that is gone billed, by time or a recurring fee, are never billed again by a time or recurring-fee charge of
whatever kind (`periodBilledBefore`; a flat weekly price after a daily one), unless that charge already
billed some of them while the old one stood, on a line that may since have been withdrawn or voided. The
days are those an amount is for (`covers`), and Generate, its preview and the charge so far ask one function
(`refuseChargedBefore`). An old charge for a day the record no longer runs on (its start, end, hand-over or a
pause changed since), or for another quantity, counts for every day until it is voided: a running total may have
set it against other days, and that is stored nowhere. So does such a charge of a plan still drafted when an old
plan's charge stands. A charge also stood beside an old one when one press drafted both plans, which keeps time
billable beside a fee billed in advance. A record the old plan never billed bills normally. The way out, record by
record, is to void the invoice that carries the old charges (a draft is issued first, then voided; one whose record
changed can no longer be sent, so only the earlier rule bound again helps); the
next Generate bills the record once under the new plan. The same plan id bound again with a version that
lacks a component it billed refuses the same way (BATCH-251L B1); one that keeps the component id for
another kind of charge is recognised by the old charge's own occurrence when any drafted plan would bill
that work or those days again (BILLING-FOLLOWUPS-1).
The member adds one text field and no table; a planner refusal of it is a
re-baseline.

## 6. Reader rungs

The member adds **no billing key**, so **no new billing reader rung**: a member-built plan carries the
fixture's bytes and therefore the fixture's floor (`billingReleaseTerms`). The patch kind itself is a
Customize language member (parser + `UPGRADE_PATCH_KINDS` with a replay fixture), not a release reader.
The running-charge column (§10, slice 3) adds a surface key and takes **one** surface rung, provisional
top + 1 (highest on main: `VIEWER_FILTER_SURFACE_READER = 84`, `constants.ts:230`), renumbered at merge.

## 7. Grants and company scope (F3, Q-B)

- **Dedicated grants.** The three grants are new permission IDs copied from the source grants (quote <-
  billed type read; terms <- billed type update; Generate <- document create), as the compiler requires.
- **Who holds them at activation — the plain truth on main.** A staff role holds either `'all'`
  permissions or a fixed list of IDs (`canonical-model/src/schemas.ts:3601-3613`). Roles with `'all'`
  (the built-in Admin, `domain/src/app/builder.ts:443`) can see prices, publish prices and generate
  charges **the moment the release activates**. Roles with a list **never** get them: no Customize
  member or service edits a role's list (only `builder.ts` writes it), and `narrowPermission` can only
  take away. So in slice 1 these actions are **owner/admin-only**. The preview (§3.2) names exactly
  which roles can use them, so nothing is granted unseen.
- **The "who can" picker is a named later slice** (§13, slice 2b): a staff-role writer that lets the
  owner tick which listed roles may see prices, publish prices and generate charges. It lands **before
  staff use** — before the walkthrough claims a billing clerk can generate charges.
- `narrowPermission` applies to the generated operations like any other.
- **Company.** The billed type must be company-owned (R2); the quote query is `legalEntityScope:
  exactlyOne`; Generate takes the billed record's **stored** company, never an input; the draft header's
  company is that company. A tenant-shared billed type is refused, never billed into "some" company.

### 7.1 The assistant and these actions (F4, Q-C)

All four generated money actions — publish, override and assign prices, and Generate charges — are
written with `confirmation: 'humanRequired'`, as the invoice's Issue already is
(`open-item-role.ts:173`). What that means:
- **When the assistant proposes one,** it must show the person an approval card and wait. On main the
  assistant already classes every tier-`o1` operation as "needs your OK" (`operations-agent/src/
  risk.ts:66-71`), and only "reversible" plans may run without asking (`session.ts:1860-1867`);
  `humanRequired` adds the runtime's own check: the operation runs only with a confirmation grant issued
  for that person's approval (`session.ts:2398-2403`). So the rule no longer depends on the assistant's
  risk classifier staying as it is.
- **Generate** only drafts (Issue still confirms), but one Generate can draft invoices for many orders,
  so it confirms too, for now. Revisit when drafts are cheap to withdraw in bulk.
- **The binding itself.** The assistant cannot make a binding live. Customize requests from the
  assistant go to the drafting lane, which "never goes live without their approval"
  (`operations-agent/src/tools.ts:144`); approval and activation are called only from the Customize
  screen (`apps/web/src/customize-screen.ts:547-559`), the operator CLI and the boot seed — never from
  the assistant (found by search on main, not read end to end). `CustomizationService.approve` takes
  no actor, so there is no separate "author may not approve" rule; the person who approves on the
  Customize screen is the approval.

## 8. Races with Generate and Issue

| Race | Outcome (mechanism) |
|---|---|
| Customize publish activates while Generate runs | Generate holds the business write fence for its release generation; it commits under the old release or refuses on the new pointer and the user retries. No mixed-release draft. |
| A second binding on the same type | Named since BILLING-MANY-1. One Generate locks every binding's coverage row, plan ID ascending, before any read: two presses queue. |
| Two Generates on one record | Coverage row `FOR UPDATE`; the second sees the first's lines: difference 0, nothing written. |
| Booking Return recorded during Generate (1b) | Use cursor fenced at review and compared after the draft header: `billing.sourceChanged`, retry. |
| Booking Return recorded after drafting, before Issue (1b) | Issue refuses `openItem.lineSourceChanged`; Generate re-drafts on current possession. |
| Rollback while a draft is open | §5.3. |

The member adds no lock and no new write path; every row is existing runtime behaviour the member's
output must reach. A1-A4 prove the output equals the fixtures; A5 (1b) runs it end to end.

## 9. Rental journey and the missing `RENTAL-INVOICE-JOURNEY-1` record

Whether an `evidenceQuery` plan composes with Generate on a real Booking Start/Return is unproven on
main (`billing-terms-cycle-journeys.test.ts` stops at `readQuote`). That packet's branch is not on the
remote, so this design assumes it composes and makes slice 1b's journey test (A5) the proof on a
member-built release. If A5 finds a product defect in Generate's possession path, that is STOP (c) for
slice 1b: report it, do not patch Generate inside a Customize slice. If `RENTAL-INVOICE-JOURNEY-1` lands
first, its hand-built release is a third oracle for A5.

**Dependency:** possession needs a **tracked** slot owned by the billed type. No Customize member creates
one on main: `declareBookingClass` writes `fulfilmentMode: 'scheduled'` (`booking-class.ts:327`); the
tracked slot is BOOKING-SLOT (audit item 3, not started). Therefore **slice 1b is chartered after
BOOKING-SLOT lands**, and A5 is its gate. Slice 1a needs no slot.

## 10. The running charge column (S34, slice 3) reads the quote query

- **Member:** a column kind on `saveListView`, `{ kind: 'billingQuote', planId }`, valid on a list whose
  source type is the plan's billed type (refused otherwise: `Choose a rate plan bound to this list's
  record type.`). List views already replay and narrow. Surface rung per §6.
- **Read:** for each row on the visible page (page size capped at 50 for this column), the list read
  model invokes the plan's quote query through the semantic query gateway **under the viewer's grants**.
  The quote read model is stateless, so the column never locks and never writes.
- **Shown:** the charge to date at the read instant, before tax, in plan currency, labelled "Running
  charge (before tax)" (Q7). Not "unbilled": that needs coverage, which only Generate reads.
- **Missing grant:** the column is omitted for a viewer without the quote grant (never a zero). A row
  whose quote refuses shows "—" with the reason as the tooltip.

## 11. The AI drafter entry (F9)

- Registry entry in `ai-draft-kinds.ts` as a **choice draft** (the `BookingClassDraft` precedent):
  `BindRatePlanDraft` = {plan (listed plan versions), billedType (listed company-owned tenant types),
  roles (listed fields per role kind), source kind (+ slot in 1b, listed tracked slots of that type),
  drafts.documentType (listed receivables with lines), per-component role and tax code (listed)}.
  `ai-draft.ts` converts it to the member; the model never emits IDs it was not offered, never `ids`,
  never prices.
- `targets.ts` gains the catalog the owner UI and the drafter share, so the drafter cannot offer what
  apply refuses.
- Slice 1a lands the kind with a **named drafter exception** (precedent: `addDocumentTemplateRevision`,
  `ai-draft-kinds.ts`) **only because slice 2 (drafter and catalog) is chartered together with 1a** and
  removes the exception. If slice 2 is not chartered with 1a, the exception is not allowed and 1a
  carries the drafter itself.

## 12. Five businesses, one member — what it does and does not bill (F11)

The member bills **time and fees on a tenant-built record type, into one invoice per plan**. It does not
bill goods or materials (one plan drafts one document; X5-DOCGEN and X8 own goods lines), and R2 refuses
first-party types such as the built-in sales order (`domain/src/sales/definition.ts`).

| Business | Billed type (tenant-built) | Slice 1a (interval, today) | Needs 1b (possession, after BOOKING-SLOT) | Not billed by this member |
|---|---|---|---|---|
| Rental + repair | Rental order | Rent by requested dates, damage-waiver percentage | Rent by actual pickup-to-return (the walkthrough's headline) | Repair lines (X5) — a separate invoice |
| Fabrication | Job | Set-up fee, fixed one-off | Machine hours on a machine slot | Materials (X8) — a separate goods invoice |
| Distribution | A tenant-built order type (not the first-party sales order) | Delivery fee, fixed or per quantity | — | The goods themselves — a separate goods invoice |
| Logistics | Truck hire | Hire by requested dates | Hourly hire by actual use, minimum duration | — |
| Handyman | Service visit | Call-out fee, fixed one-off | Labour hours by technician attendance | — |

So in slice 1a three businesses (distribution, fabrication's set-up, handyman's call-out) get a fee
invoice they can use today; rental, logistics and handyman's labour hours need 1b. Distribution and
fabrication customers receive the fee invoice **separately** from the goods invoice. Every row uses
only §2's keys; no business-named code is introduced (rule 17 holds).

## 13. Smallest slices (F5, F9)

| Slice | Delivers | Flips | Size | Chartered |
|---|---|---|---|---|
| **1a — bind by agreed dates, Generate** | `bindRatePlan` with `agreedInterval`, `timing`, `drafts` + `lines`; §1.1 relaxation; `humanRequired` on the four actions; preview in `render.ts`; parser, apply, recorder `ids`, replay fixture; `draftLinesProblem` moved; the three fixture edits (§1.2); named drafter exception. A1, A3, A6-A9. | S17 (interval), S18's data path, S22 | M | now, together with slice 2 |
| **1b — bind by booking possession** | `bookingPossession` variant, usage query, `earlyReturn`. A4, A5 (gate). | S17 (possession); walkthrough bills possession | S-M | after BOOKING-SLOT lands |
| 2 — drafter and catalog | `targets.ts` catalog, `BindRatePlanDraft`, conversion, exception removed. A11. | drafter column of S17/S18/S22 | M | together with 1a |
| 2b — "who can" picker | A staff-role writer: owner ticks which listed roles hold the quote, publish and Generate grants; preview and replay. Own acceptance. | billing for staff roles | M | before staff use |
| 3 — running charge | `saveListView` column `billingQuote`, surface rung, gateway read per row. A12. | S34 | M | later |
| 4 — line plans and meters | `readRolesFromParent` (fixture's `LINE_PLAN`), `meterReadings`. A2. | — | S-M | later |
| 5 — unbind | Retire the generated operations; refused while live drafts exist (Q3). | — | M | later |
| — rebind design | §5.2's questions, docs only. | — | S | before any rebind |

Slice 1a is fully owner-authorable today: record type, invoice type, rate plan and binding, all through
Customize, then Generate charges → issue → post → void → re-Generate. With 1b (after BOOKING-SLOT) the
rental walkthrough bills booking possession: order → hold/confirm → Start → late Return → Generate →
issue → post. Not Critical by pathspec (no `db/migrations`, no grant SQL); money-adjacent and
grant-generating, so an Opus lane, and a read is recommended after 1a (wider grant, wrong amount,
crossed company).

## 14. Acceptance

Each control is a one-line mutation of the slice's code or member output, run once, that must turn **one
named assertion** red; it is restored after.

| # | Slice | Claim | Test (file :: case) | Expected-red control -> assertion it kills |
|---|---|---|---|---|
| A1 | 1a | Header binding compiles to the edited fixture's bytes | `test/unit/billing-binding-customize.test.ts` :: "bindRatePlan on the agreement equals roleBindingAuthored's header plan" (plans, queries, operations, permissions, evaluator bindings, requirements, terms field) | the member reuses `_read` itself as the quote grant -> "compiles" (compiler refuses: quote grant must differ from the source's, `compiler/src/billing.ts:87`) (silent-harm: wider grant) |
| A2 | 4 | Line plan with parent equals the fixture | same file :: "line plan reads roles through its parent" | omit `queries.parent` -> "equals the fixture" |
| A3 | 1a | Drafts equal billingDraftsAuthored (`{}`, `{waiver, lines}`, `{tax, posting, lines}`), including exactly two relaxed fields and `humanRequired` on Generate | same file :: "Generate drafts equal the fee-note fixture" | Generate grant reuses the fee note `_create` -> "equals the fixture" **and** compile `BILLING_DRAFT_TARGET_INVALID` (silent-harm: wider grant) |
| A4 | 1b | Possession source equals billing-terms-suite's usage query and source | same file :: "booking possession binds the tracked slot" | write `subjectId` = a scheduled slot -> R7 case |
| A5 | 1b (gate) | Member-built release bills possession end to end, on a BOOKING-SLOT tracked slot | `test/postgres/billing-binding-journey.test.ts` :: "rental order: pickup, late return, Generate, issue, post, void, re-Generate" (period, rate, quantity, cents, posting roles; re-Generate after void drafts the same cents once) | member writes `agreedInterval` instead of the possession source -> "late return bills the extra day" (silent-harm: wrong amount) |
| A6 | 1a | Company scope | `test/postgres/billing-binding-interval.test.ts` :: "a record in company B drafts into B" | quote query scope copied as `any` -> "compiles" (silent-harm: crossed company) |
| A7 | 1a | Refusals R1-R18 with exact text; preview text of §3.2 | `billing-binding-customize.test.ts` :: one case per row, and "preview names the actions, the two relaxed fields and the roles with all permissions" | drop the role list from the preview -> "preview … roles" case |
| A8 | 1a | Apply-accepted ⇒ compiled, for every accepted case | same file :: "every accepted binding compiles" (property over A1, A3, A6 inputs) | apply accepts a text customer with `drafts` (R4 check removed) -> "every accepted binding compiles" (compiler refuses `BILLING_DRAFT_TARGET_INVALID`) |
| A9 | 1a | Replay conflicts | `test/unit/customization-upgrade-replay.test.ts` :: "bindRatePlan replays verbatim; retired type is RETIRED_TARGET; taken ID is ID_COLLISION" | replay re-derives `ids` -> "replays verbatim" (stem change) |
| A10 | — | **Dropped** (Q-D): rebinding is refused (R3, covered by A7) and designed later. | — | — |
| A11 | 2 | Drafter offers only catalog IDs | `test/unit/ai-draft-kinds.test.ts` coverage + `bindRatePlan` draft cases | offer a scheduled slot in the catalog -> "drafter never offers a slot apply refuses" |
| A12 | 3 | Running charge reads the quote under the viewer's grant | `test/postgres/billing-running-charge.test.ts` :: "on-rent list shows charge to now; hidden without the quote grant" | read the quote under the release's system role -> "hidden without the quote grant" (silent-harm: price leak) |
| A13 | 1a/1b | Discovery flips | `test/unit/rental-customize-discovery.test.ts` (audit branch, when merged): S18, S22 and S17 (interval) in 1a; S17 (possession) in 1b; S34 in slice 3 | — (refusal-text assertions flip by design) |
| A14 | 1a | A person confirms the four money actions | `test/unit/billing-binding-customize.test.ts` :: "publish, override, assign and Generate are humanRequired"; and an operations-agent case: "assistant Generate waits for approval and carries a confirmation grant" | member copies `confirmation: 'none'` from `_update` -> "carries a confirmation grant" (silent-harm: money action without a person) |

Gates: CI green on the packet branch; `scripts/check-records.sh`; A5 and A6 in the PostgreSQL shard
(budget per evidence-on-demand).

## 15. One-way doors (F12)

These survive a release rollback and, once a tenant exists, a lineage reset would not undo them. The
owner should know them before slice 1a merges:
1. **The persisted member shape.** `bindRatePlan` v6 with its recorded `stem` and `ids` is replayed
   forever; later slices may only add optional keys or union variants (§2.1).
2. **Coverage belongs to a plan id.** Once Generate writes coverage rows, they are keyed by plan id
   (`billing_coverage_lock(company, entity, record, plan.id)`). Several plans may be bound to one type at
   once (BILLING-MANY-1), each with its own coverage. But a plan that is no longer bound to the type,
   declared or not, leaves its charges behind: a record holding drafted or issued charges under it refuses
   Generate `billing.coverageUnknown` until they are voided, when another plan would bill the same work (§5.3).
3. **The generated permission IDs.** Once slice 2b lets staff roles list them, renaming them would
   silently drop those grants.
4. **Binding bytes enter the price digest.** The plan digest covers its bindings except `drafts.lines`
   (§5.2); prices published under a bound version are tied to those exact bytes. This is why rebinding
   needs its own design.

Pre-tenant (ADR-0066), all four are re-baselined freely; the doors close at the first tenant.

## 16. Open questions, with rulings

1. **One bound plan per record type?** Superseded by BILLING-MANY-1: several, each named, one Generate. As first ruled: yes through slice 4 (R3). Two plans per type take a per-plan stem
   later. Writer decided.
2. **Who holds the new grants at activation?** **Ruled (Q-B):** roles with all permissions only, shown
   in the preview; the "who can" picker is slice 2b, before staff use (§7).
3. **Unbind with live drafts?** **Ruled:** refuse while any supplied draft line is live; issued lines are
   untouched; the plan stays declared so coverage stays known (slice 5).
4. **Can a class (scheduled) reservation bill by possession?** No: scheduled bookings carry no
   pickup/return facts; they bill by the agreed interval. Writer decided.
5. **Publish rate tables through Customize?** No: prices stay under the terms operations. Writer decided.
6. **A draft open across a rebind issues with its old tax code?** **Ruled:** yes, as displayed — but this
   only matters once the rebind design (§5.2) exists.
7. **Running charge before or after tax?** **Ruled:** before tax, labelled so.
8. **Document fields the binding relaxes?** **Ruled (Q-A):** name and line number only (§1.1); every
   other owner-required field is refused by name (R12).
9. **Terms field length?** Created at 4000 when absent; an existing shorter field is refused (R17), not
   widened (§1, §1.2).
10. **Confirmation on money actions?** **Ruled (Q-C):** publish, override, assign and Generate are
    `humanRequired` (§7.1).
11. **Rebinding?** **Ruled (Q-D):** refused in slice 1; its own design later (§5.2).
12. **If A5 shows possession does not compose with Generate:** STOP (c) for slice 1b; file the Generate
    defect as its own packet. 1a is unaffected.
