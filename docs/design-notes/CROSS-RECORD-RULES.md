# CROSS-RECORD-RULES — three generic Customize blocks: a move that waits for other records, a stage some roles do not see, a field shown by a condition

Status: AMENDED
Design only (no product code, no migration). Written 2026-12-10 on `origin/main` `506750fd6` (migration top
`0137_booking_start_guard.sql`); **amended 2026-12-10** with the design read's A1-A15
(`docs/execution/reviews/CROSS-RECORD-RULES-design-read.md`, verdict BUILD WITH AMENDMENTS, and its orchestrator
ruling), citations re-checked on `origin/main` `1875077fb` (`I:` lines re-based, +6 after LIST-SEARCH-1). Packet
record: `docs/execution/packets/CROSS-RECORD-RULES-DESIGN.md`. Where to find each amendment: `## Amendments` (end).

Owner ruling (2026-12-10): close the three gaps as **generic Customize blocks**, each with a **screen form** and an
**AI drafter entry**; no business-specific wiring. Plan §5.12 (head/tail rule) applies: all three are head demand
(every business in the audit needs them), so each is a block in the language, not an escape.

Shorthand: `I` = `packages/postgres-provider/src/module-runtime-interpreter.ts`, `Q` =
`packages/runtime/src/semantic-query-gateway.ts`, `B` = `packages/canonical-model/src/formula-validation-bindings.ts`,
`P` = `packages/customization/src/patch.ts`, `K` = `packages/customization/src/ai-draft-kinds.ts`, `CP` =
`packages/postgres-provider/src/current-policy.ts`.

## 0. In plain language

Three things an owner tries in Customize and cannot do today:

1. **"Assembly cannot start until Fabrication is Done."** The owner says, on the Assembly's **Start** action: *needs the
   linked Fabrication to be Done*. Pressing Start too early gives one sentence: *"Assembly A-12 cannot start yet:
   Fabrication F-7 is In progress, not Done."* The same block also says *"needs every Fabrication on this Assembly to be
   Done"*. "A work order cannot close while parts are unissued" is the same idea over the order's parts lines; it is
   PARTS-FROM-STOCK's `settledOn` (designed, slice 2), and the same screen form offers it (§2.4).
2. **"Mechanics do not see Pre-work."** The owner says, on the Job type: *the Pre-work stage is hidden from Mechanic*.
   For a person whose only roles are hidden from it, a Job in Pre-work **does not exist**: not in lists, search, link
   pickers, a link shown on another record, the assistant, reports, exports, files or counts. When the Job moves on to
   Scheduled, it appears. This is a rule about **who may read**, enforced on the server, never a filter.
3. **"Show warranty fields only on warranty jobs; hide Location when there is one yard."** The owner says, on a field:
   *show only when Job type is Warranty*. The form and the record page hide it otherwise. The owner chooses whether the
   server **also refuses** a value in a hidden field (*enforced*, the default) or only the screen hides it
   (*display only*). A hidden field is **never a secret**: it is still readable in lists, exports and the API. To keep a
   value from someone, use a hidden stage (2) or a field the role cannot read. "Hide Location with one yard" is a
   different, smaller block: *hide and fill this link when there is only one choice* (§4.3).

What the owner should know:
- (1) and (3 enforced) are **checks on a write**: the server refuses, whatever the caller (screen, assistant, import,
  workflow, API).
- (2) is the only one that **changes what someone can read**. It is built at one server chokepoint that every read
  path already passes or is made to pass (§3.3), and a release that declares it cannot be served by an older runtime.
- (3 display only) is honest about being a screen convenience; the preview says so in those words.

## 1. What exists today (verified on `506750fd6`)

### 1.1 Move guards (gap a)

| Fact | Where |
| --- | --- |
| A guard is a `formulaRules` entry bound to `transitionStateEffect` moves; one meaning per rule (a rule binding a move binds moves only) | `B:676` `isTransitionGuard`, `B:688` `bindLiteralValidation`, `B:716-718` |
| Every move into a guarded target state must be bound (X3 A3) | `B:747-763` |
| Guards are TRUE-only (unknown refuses) | `I:4583` `requireFormulaValidation`, forced at `I:4601` |
| Evaluated inside the move's own write transaction, on the stored row | `I:4278` (`transitionStateEffect` branch of `prepareMutationOnClient`, `I:4182`) |
| One refusal code, static message, details carry only field anchors | `I:4748` (`MODULE_TRANSITION_GUARD_REFUSED`, comment `I:4744-4747`: "tells nothing about another company's row") |
| Lifecycle-state operand, own or through one link, equal / not equal a declared state | `B:1044-1090` (X3 A8) |
| One-hop link path operand (manyToOne, active q0 get selecting the field) | `packages/canonical-model/src/formula-validation-path.ts:9`; loaded FOR SHARE in the row's company at `I:4919` (`loadFormulaPaths`, called `I:4719`) |
| Aggregate over lines or over records that link here (count/sum/min/max, TRUE-only filter) | `B:61-70` (`BoundValidationAggregate`, `source: 'lines' \| 'link'`); `packages/canonical-model/src/filtered-aggregates.ts:18-31`; runtime `I:4818` (`loadValidationAggregates`, `I:4733`) |
| An aggregate filter reads only the child's own **fields** (no related field) | `filtered-aggregates.ts:351-354`, `bindAggregateFilter` `:356` |
| A lifecycle state is a **derived** field `…:derived_state_field.<machine>` | `packages/customization/src/apply/lifecycle.ts:143` |
| Guardable machines: every edge generic, no block, not kernel-moved | `packages/compiler/src/workflows.ts:204` `guardableMachineIds`, `:191` `KERNEL_MOVED_MACHINES` (bookkeeping draft, purchase order, sales order) |
| Reader floor for guards | `B:636` `TRANSITION_GUARD_OPERATION_READER = 17` |
| Evidence-present operand | `db/migrations/0087_transition_guard_evidence.sql:9` (X3 note says 0084; **0087 is right**) |
| Line move gated by its header's state (child → parent only) | `packages/runtime/src/semantic-operation-gateway.ts:266-275` `parentStates`; enforced `I:5506` |
| Parts lines: `settledOn` ("moves that need every line settled first") is in the schema and refused until slice 2 | `packages/customization/src/line-stock.ts:70`; refused `packages/customization/src/apply/line-stock.ts:195` |

**What is missing.** No Customize member authors a guard: `guardMove` (X3 note, "owed") does not exist on main. The raw
`addValidation` patch (`P:703`, applied verbatim at `packages/customization/src/apply/validation.ts:15-38`) can carry a
hand-typed guard, but the screen and drafter targets list only create/update operations
(`packages/customization/src/targets.ts:570-585`) and the drafter's `addValidation` choices have no move, state or
linked-state check (`K:81-101`, guidance `K:278-282`). The refusal cannot name the blocking record (static
`rule.message`, `packages/runtime/src/formula-validation.ts:209-219`). Whether an aggregate filter admits the child's
derived state field is **not verified**; the reading of `bindAggregateFilter` (it looks fields up in `childFields`,
`filtered-aggregates.ts:369`) suggests a derived field is absent, so slice 2 widens it (§6, C-a4).

### 1.2 Read authorization (gap b)

| Fact | Where |
| --- | --- |
| Module-table RLS checks tenant and environment only | `packages/postgres-provider/src/module-storage-materializer.ts:1750-1751` |
| Company scope is enforced in the application | `LEGAL_ENTITY_READ_SCOPE_PERMISSION_ID` (`packages/runtime/src/request-runtime-view.ts:35`), the query side carries it as `legalEntityReadScope` (`Q:1337`), the write side checks it at `I:2733` |
| `narrowPermission` = take one **operation** away from one role key; read side untouched | `P:663-670`; `packages/customization/src/apply/permission.ts:9-58`; projected to `excludedRoleKeys`, enforced `CP:173`, `CP:327-328`, `CP:386` |
| A grant through an excluded role does not count; another role's grant still does (union) | `CP:319-329` |
| **A row-narrowing hook already exists in the query gateway, and nothing supplies it** | `Q:377` `QueryPolicyNarrowingGateway.narrow()`, validated `Q:3463` `parsePolicyNarrowing`; called for get/list/aggregate `Q:1434-1442`, map group `Q:685-695`, open-item detail `Q:954-960`, grouped reports and their link lists `Q:1130-1160`; option only at `packages/postgres-provider/src/serving-gateways.ts:157`, `:227-232` |
| When a narrowing is present, calendar/timeline/progress refuse and totals are withheld — keyed on the gateway's **presence** | `Q:1357-1362`, `Q:1386-1390`, `Q:1512-1514`; totals `Q:2088-2096` |
| "My jobs" (viewer-bound list) is a convenience, **not** a permission | `docs/design-notes/LIST-FILTERS.md:68`; `I:8886` `resolveViewerBinding` |
| Paths that read rows **without** the hook | list relation labels `Q:2398`, `authorizeSharedListProjection` `Q:2137`, `authorizeDependentRead` `Q:1994`; workflow reads build a gateway with no narrowing `packages/postgres-provider/src/workflow-gateway.ts:275`; validation/guard linked reads `I:2689-2776`; attachments' own SQL `packages/postgres-provider/src/document-attachments.ts:726-745`; approval line labels `packages/postgres-provider/src/move-approval-service.ts:190` |
| **LIST-SEARCH-1** (PR #225): list search through a linked record's label, searched children, filter by related record — each applies the target's own filter and company, **not** a stage rule (A4 a-c, A15) | label join `I:9957-9985`; searched children EXISTS `I:9989-10028`; related filter EXISTS `I:10138-10153` |
| Customer links read through their own function | `db/migrations/0116_customer_link_views.sql:222` `platform.contact_read` |
| Role or grant changes bump the policy epoch; release-catalog narrowings do not (they change with activation) | `db/migrations/0025_current_authorization.sql:89-97`; read `CP:191` |

No state-level or field-level hiding exists anywhere; field `classification` (`packages/canonical-model/src/schemas.ts:662`)
is not used by any runtime read check.

### 1.3 Conditional fields (gap c)

| Fact | Where |
| --- | --- |
| No `visibleWhen`/`requiredWhen`-style key exists | (search, none) |
| The predicate kernel already used for display: tone rules `when: predicate` | `packages/canonical-model/src/surface-presentation-schema.ts:264-292`; evaluated `packages/canonical-model/src/surface-presentation.ts:562-590` (own fields only; `path` refused as unreadable) |
| Read page keeps empty fields with `showWhenEmpty` (a flag, not a predicate) | `schemas.ts:1335`; `apps/web/src/surface-composition.ts:1937` |
| Layout edits: create section, rename, move — no hide | `packages/customization/src/layout-revision.ts:25-64` |
| Forms render on the server | `apps/web/src/component-registry.ts:3111` `renderFormFields` |
| Record-page Task conditions (equals / notEquals / positive) evaluated per page | `apps/web/src/surface-composition.ts:1060-1080` |
| The server ignores presentation; any field in the input contract is writable by API, assistant, import | `I:4182`, `packages/postgres-provider/src/record-import-rehearsal.ts:149` |
| `addField` has no condition slot | `P:253-259` |
| Condition precedent: X4 conditions are own stored fields only | `docs/design-notes/X4-CONDITION-TRIGGERS.md` §1 |

## 2. Gap (a) — `guardMove`: a move waits for other records

### 2.1 Member shape

```ts
guardMove {
  kind: 'guardMove',
  entity: canonicalId,              // the record type whose move is guarded (e.g. Assembly)
  action: label,                    // a declared move label (e.g. "Start"); every move into its target state is bound (X3 A3)
  requires: Requirement,            // one of the four below
  message?: label,                  // owner's own sentence; default is generated (§2.5)
}
Requirement =
  | { kind: 'linkedIn',  link: canonicalId, states: label[] }          // the ONE record this one links to is in a state
  | { kind: 'everyIn',   via: canonicalId, states: label[] }           // every record that links HERE through `via` (or every line) is in a state
  | { kind: 'noneIn',    via: canonicalId, states: label[] }           // no such record is in a state ("no open defect")
  | { kind: 'ownIn',     states: label[] }                             // (completeness; the plain from-state already covers most)
```

`action` is a label, resolved at apply to the move's operation id (the X3 note's planned shape). `states` are labels of
the **target** type's own lifecycle, resolved to state ids; a label the target lacks is refused with the ones it has.

### 2.2 What it compiles to (no new runtime concept)

One `formulaRules` entry with `boundOperationIds` = every active move into the action's target state (X3 A3, `B:747`),
`resultPolicy: trueOnly`:

- `linkedIn` → a comparison of a `path` operand (`link` → the target's derived state field) `equal` a state id, `any`
  over the listed states. **Runs today** (`B:1044-1090`, `I:4919`).
- `everyIn` → `count(children where state NOT IN states) = 0` — a G13 aggregate (`source: 'link'` for a reverse link,
  `'lines'` for a line table) with a TRUE-only filter on the child's derived state field. Needs the aggregate filter to
  admit a child's state field (§1.1, slice 2).
- `noneIn` → `count(children where state IN states) = 0`, same aggregate.
- Empty sets: `everyIn` over zero children is TRUE ("no Fabrication yet" does not block). The form says so, and the
  owner adds `count ≥ 1` with a second requirement only if they want it (owner question Q2).

`declareLineStock.settledOn` (PARTS-FROM-STOCK slice 2) stays the member for "parts issued"; it compiles its own guard.
The `guardMove` screen form lists it as a fourth choice, *"every parts line is issued"*, which writes
`declareLineStock`'s `settledOn` and not a `guardMove` (§2.4). No second meaning for "issued".

### 2.3 Apply and compile refusals (one sentence each)

| Cause | Sentence |
| --- | --- |
| The action is not a declared move of the type | `"{Type}" has no action "{action}". Its actions are: {list}.` |
| The machine is moved by a capability or the kernel (`workflows.ts:191`, `:204`) | `"{action}" on {Type} is moved by the system, so it cannot wait for other records.` |
| `link` is not a link of the type to a type with a lifecycle | `{Type} has no link "{link}" to a record type with stages.` |
| `via` is not a link from another type to this one (nor a line table) | `No record type links to {Type} through "{via}".` |
| A state label the target does not have | `{Target} has no stage "{label}". Its stages are: {list}.` |
| The target type is in another application the rule cannot read (no active get) | `{Target} cannot be read here, so a move cannot wait for it.` |
| Two guards on one action that contradict (`everyIn` X and `noneIn` X) | `These two rules can never both be met.` |
| The action is one side of a customer decision (A10): the contact writer moves the record in SQL and runs no guard (`db/migrations/0127_customer_link_decisions.sql:253`); the compiler already refuses a guard on such a move (`packages/compiler/src/documents.ts:305-317`, `customerDecisionRefusal`) | `"{action}" on {Type} is decided by the customer, so it cannot wait for other records. Remove the customer decision first.` |

### 2.4 Screen form and drafter

- **Screen** (Customize, record type page, *"Add to this record type: Rule on an action"*): pick an action → pick
  *"the linked {Target}"* / *"every {Child} on this {Type}"* / *"no {Child} on this {Type}"* / *"every parts line is
  issued"* (only where `declareLineStock` exists) → pick stages (checkboxes from the target's lifecycle) → optional
  message. Preview: *"Start on Assembly will be refused unless the linked Fabrication is Done."*
  The form states the empty cases in words (A9, Q2): for *the linked {Target}*: *"If no {Target} is linked, {action}
  is refused."* (TRUE-only, X3 A5, `I:4987-5000`); for *every {Child}*: *"If there is no {Child} yet, {action} is
  allowed."*
- **Drafter**: one choice draft over a listed catalog (the time-entries / work-log pattern): the target catalog in
  `targets.ts` gains, per record type, `moves[]` (labels), `linkedLifecycles[]` (link → target stages) and
  `childLifecycles[]` (reverse links and lines → stages). The model chooses ids from the catalog; it never types an id.
  Eval cases: Assembly after Fabrication; "no open defect" before Ship; a crossed-company link refused; an unknown stage
  refused with the list.
- `targets.ts:570-585` stops filtering guards out: the validation target keeps create/update; the new catalog is a
  separate list so existing drafts do not change.

### 2.5 Naming the blocking record

The owner asked for a refusal that **names the blocking record**. Today a refusal carries a static message and field
anchors only (`I:4748`). The design:

- After the guard evaluates FALSE (still inside the transaction, before the throw), the runtime reads **up to two**
  blocking records' ids: for `linkedIn` the linked id it already loaded; for `everyIn`/`noneIn` the aggregate's query
  with `ORDER BY` the child's number, `LIMIT 2`.
- It names a record **only when the person may read it**: the target's get grant in the row's company, under the same
  `#authorizeValidationReads` decision (`I:2689`), **and** the record's stage is not hidden from the person (§3).
  **A8: readability is applied inside the naming query, before the `LIMIT`** (grant, company, hidden stage as
  predicates of that query, not a filter on its result), so `more` counts **readable** blockers only; if no blocker is
  readable, the no-name sentence. The title comes only from fields the target's get selects (a field the get does not
  select is never put in a sentence); the stage word is a label of the declared lifecycle and is not a secret. Then
  the refusal details carry `blocking: { title, stage, more: boolean }` and the default sentence is:
  - `linkedIn`: `"{Own title} cannot {action} yet: {Target} {title} is {stage}, not {states}."`
  - `everyIn`: `"{Own title} cannot {action} yet: {Child} {title} is {stage}, not {states}{, and others are too}."`
  - `noneIn`: `"{Own title} cannot {action} while {Child} {title} is {stage}{, and others are too}."`
- Otherwise (no grant, other company, hidden stage, unknown, dangling link, **empty link**) the sentence names **no
  record and no count**. A9: the no-name sentence is per requirement:
  - `linkedIn`: `"{Own title} cannot {action} yet: it needs the linked {Target} to be {states}."` (also the sentence
    for an empty link; it never says "every").
  - `everyIn`: `"{Own title} cannot {action} yet: it needs every {Child} on it to be {states}."`
  - `noneIn`: `"{Own title} cannot {action} while a {Child} on it is {states}."`
  This keeps X3's rule that one code covers false, unknown and unreadable (`I:4744-4747`). It names nothing the person
  cannot read; it is **not** a zero-information answer: a refused `everyIn`/`noneIn` tells the person that some child
  blocks, including one they cannot see (one bit; residual, §9, A7).
- The owner's `message`, if given, replaces the sentence; the blocking title is still appended when readable.

### 2.6 Races and replay

- The stored row is read FOR UPDATE (X3), a one-hop target FOR SHARE (`I:4919`). A concurrent move of that target
  serializes with this move.
- Aggregate children (A11): PostgreSQL refuses `FOR SHARE` on an aggregate, and for `everyIn` the counted rows are the
  blockers (none when the move passes), so **slice 2 locks ALL children on the link first** — one statement,
  `ORDER BY id`, archived children included (an un-archive is then serialized too) — `FOR SHARE`, **then** counts in a
  later statement (C-a4). A child moved back from Done in parallel then waits or the move sees it. A child **inserted**
  in parallel with a link to this record takes FOR KEY SHARE on this row through its foreign key, which conflicts with
  this move's FOR UPDATE (`I:4417`, `I:11459`), so it serializes. A reverse link without a foreign key (soft link) is
  refused at compile for `everyIn`/`noneIn`.
- Lock order (A11 b): line writers lock line, then header (`I:3988-4070`, ADR-0094); the guard locks header, then
  children — the opposite order (also a child's own `linkedIn` back to its parent, `I:5029`). PostgreSQL detects the
  deadlock; slice 2 runs the move under the one-shot retry (`request-context.ts:70-90`) or, if it is not, maps
  `40P01` to a retryable refusal sentence. The user never sees a raw error. C-a4 adds the opposite-order case.
- Hidden children (A12, ruled with A3): **a guard's aggregate counts every child, the refusal names only readable
  ones**. A child in a stage hidden from the mover still blocks. This amends G13 B3 ("the rule read follows the get's
  narrowing") for transition guards only: a guard read is not a disclosure, and the alternative (unreadable whenever
  the mover has a hidden child stage) would stop mechanics starting anything. Control C-a6.
- A refused move stores nothing (rollback; no receipt), so a retry with the same request key re-evaluates and passes
  once the blocker clears. A succeeded move replays its stored receipt; the guard is not re-run on replay.
- Upgrade replay: `guardMove` joins `UPGRADE_PATCH_KINDS` (`packages/customization/src/upgrade-diagnostics.ts:30`
  list); its rule id is derived (`{ns}:rule.custom_guard_{type}_{action}_{n}`, S1) by counting the rules already there, so a replay of the same chain derives the same id; if an earlier rule on the same type and action drops out on upgrade, later ones renumber (S1 review). Storing the id in the member is an S2 option.

### 2.7 Storage, migration, rung

No migration and no storage: `formulaRules` exist. Slice 1 adds no reader rung (`linkedIn` uses rung 17's binding).
Slice 2 (state in an aggregate filter, FOR SHARE on children, refusal details) takes **one** reader rung, provisional,
next free at build time, so an older runtime refuses the release rather than evaluate a filter it reads differently.

## 3. Gap (b) — `hideStages`: a stage some roles do not see

### 3.1 Member shape

```ts
hideStages {
  kind: 'hideStages',
  entity: canonicalId,        // record type with a declared lifecycle (or a line table, whose header stage hides its lines)
  states: label[],            // e.g. ["Pre-work"]
  fromRoles: roleKey[],       // e.g. ["mechanic"] — role keys, as narrowPermission uses (schemas.ts:3305)
}
unHideStages { kind: 'unHideStages', entity, states, fromRoles }
```

Compiles to a release-catalog key on the record type's read: `stateReadExclusions: [{ stateId, excludedRoleKeys }]`
(canonical v6, add-only key). The rule is **declared tenant-wide; who is excluded is decided per company of the
record** (A1, Q4): a role grant is held through a membership that carries a company (`CP:286-330`,
`membership.legal_entity_id`), so a person who is Supervisor in company A and Mechanic in company B sees A's
Pre-work Jobs and not B's. A grant with no company counts in every company.

### 3.2 Meaning (the one rule)

A person may read a record in a hidden stage **if any role through which they hold that type's read grant in the
record's company is not excluded from that stage** — the union semantics `narrowPermission` already has (`CP:319-329`),
decided per company (A1). Someone who is
Mechanic and Supervisor sees Pre-work. For a person whose every granting role is excluded, the record **is absent**:
not-found, the same refusal and the same timing as a record that does not exist. Never *"restricted"*.

Apply/activation refusals:
- `Every role that can read {Type} would lose sight of {stage}. Keep at least one role that sees it.` — a stage no one
  can see is a hole the other way (records nobody can find); the role holding Customize approve always counts. The
  check is per company (A1): in every company with a read grant on the type, at least one granting role still sees it.
- `{Type} has no stage "{label}". Its stages are: {list}.`
- `"{role}" is not an active role.` (the check of `customization-service.ts:1750-1775`).
- On a first-party type moved by a capability (`workflows.ts:191`): allowed; hiding is a read rule, not a move rule.

### 3.3 Where it is enforced — one predicate, every path

**The chokepoint is the existing hook** `QueryPolicyNarrowingGateway.narrow()` (`Q:377`). Slice 3 supplies the first
production implementation: from the serving release's `stateReadExclusions`, the person's role keys under the request's
pinned policy version (the same query shape as `CP:278-307`), it computes the hidden state ids for this person and
returns `{ filter, filterPlan }` for that record type, or **no narrowing** when nothing is hidden for them.

- **Per company (A1).** `QueryPolicyNarrowingRequest` (`Q:370-374`) carries no company today; slice 3 adds the
  request's company read scope (the `legalEntityReadScope` the query side already carries, `Q:1337`). The filter is
  *the row's company is one where the person holds a non-excluded granting role* **OR** *derived state field NOT IN
  (hidden ids)*.
- **"No narrowing" has a representation (A2).** `parsePolicyNarrowing` (`Q:3463-3496`) accepts only `{filter,
  filterPlan}`; slice 3 adds an explicit `{ kind: 'none' }` result, so the gateway can tell *the hook answered "nothing
  hidden"* from *no hook*.
- **Fail closed on the release, not on the composition (A2).** The query gateway is built at four sites
  (`serving-gateways.ts:316` with the hook; `serving-gateways.ts:735`, `workflow-gateway.ts:275`,
  `release-verification-service.ts:560` without; `'none'` is a legal composition value, `serving-gateways.ts:157`).
  The gateway itself **refuses** any read of a type whose pinned release declares `stateReadExclusions` when no
  narrowing source was supplied. The rung (C-b3) stops an old runtime; this stops a current runtime composed without
  the hook (control C-b7).
- **Presence-keyed sites (A3).** Besides `Q:1357`, `Q:1386`, `Q:1512`, `Q:2088`, the interpreter's
  `#authorizeAggregateRead` returns false whenever any hook is handed over (`I:2790-2796`, `I:2816`; G13 fix rounds
  2/3) and the workflow path has the same switch (`workflow-gateway.ts:240`). Wired as written, every G13 total rule
  and every S2 guard would refuse for everybody. All of these key on a **contributed** narrowing for a type the read
  shows, not on the hook's presence. For a guard's own aggregate the ruling is A12 (§2.6): it counts every child.

Every path, and what changes:

| Path | Today | Change |
| --- | --- | --- |
| Get, list, list search, aggregate list, map group, open-item detail, grouped reports and their link lists | call `narrow()` (`Q:1434`, `Q:685`, `Q:954`, `Q:1130-1160`) | none beyond supplying it |
| Exports, reports, docgen, approval worklist titles | through the gateway (`apps/web/src/surface-runtime.ts:1065`; `document-template-sources.ts:215`; `move-approval-service.ts:450`) | none |
| **Time entries and work log by record** (A4 d) | the gateway checks only the permission of the record's get (`Q:1548-1602`), never the row; `platform.time_my_open_entries` likewise (`work-log.ts:224`, `time-clock.ts:243`) | apply the owner record's narrowing; a clocked-in mechanic whose Job moves back to Pre-work sees no entry for it |
| **Progress dependent reads** (A4 e) | permission only (`Q:1519-1542`) | apply the narrowing |
| **List search via a linked label; searched children; filter by related record** (A4 a-c, LIST-SEARCH-1) | target filter and company, no stage rule (`I:9957-9985`, `I:9989-10028`, `I:10138-10153`) | apply the target's narrowing **inside the join / EXISTS**, so label, search, sort, group and related filter all see nothing; showing "—" alone does not stop a match |
| **LIST-SEARCH's other sites** (A4 j): close-match statement, AI shortlist, shell groups (its control C2) | through list queries | each gets a C-b1 row |
| **Write read-back** (A4 f, Q3) | the operation gateway returns the record DTO from inside the write (`semantic-operation-gateway.ts:377`, `:1584-1627`) | after a move or create into a stage hidden from the writer, return no record (the receipt only); a create whose first stage is hidden behaves the same |
| **Approval evidence** (A4 g) | whole-row images of the record and its lines (`move-approval.ts:93`, `:131`, `:161`, `:195`) | apply the narrowing to the record and its lines |
| The assistant / operations agent | through the gateway (`packages/operations-agent/src/session.ts:1110` and siblings) | none; its catalog lists only what the gateway answers |
| Link pickers | list queries, through the gateway | none |
| **A link shown on another record** (relation labels, list figures) | permission only (`Q:2398`, `Q:2137`, `Q:1994`) | the label read applies the target type's narrowing; a hidden target shows as *"—"* exactly like an empty link |
| **Calendar, timeline, progress, booking window, map; totals** | refuse / withhold when the gateway is **present** (`Q:1357`, `Q:1386`, `Q:1512`, `Q:2088`) | key the branch on a **contributed** narrowing for **any type the read shows** (source, joined label, owner, child — a booking whose owner Job is hidden counts; A4 k), not the hook's presence; else wiring the hook blanks these for everyone. In S3 these **refuse** for a narrowed person; applying the filter instead is slice S3b (A6) |
| **Workflow reads** | gateway built with no narrowing (`workflow-gateway.ts:275`) | pass the same narrowing for the workflow's acting principal; an unattended workflow acts as its owner role set |
| **Guard / validation linked reads** | permission + company (`I:2689-2776`) | apply the target's narrowing: a hidden target reads as **unreadable** → the guard refuses (TRUE-only) with the no-name sentence (§2.5) |
| **Attachments** | own SQL (`document-attachments.ts:726-745`) | join the owner record's state and apply the same hidden-id list |
| **Approval line labels** | own SQL (`move-approval-service.ts:190`) | same |
| **Writes on a hidden record** (update, move, Task) | row loaded by id | after the company lock, a hidden row refuses as not found (`MODULE_RECORD_NOT_FOUND`, same text) |
| **Writes that confirm existence** (A4 m) | — | setting a link to a hidden record's id refuses exactly as an unknown id; import rehearsal matching an existing hidden row treats it as absent-and-unmatchable (refused in the same words as an unknown key). Residual (§9): a unique-value collision with a hidden record and a "still in use" refusal on archive |
| **Side tables keyed by (type, record id)** (A4 h-i; *not opened*, the builder classifies each) | own SQL in migrations: discussions and personal inbox (0063, 0066), signatures (0130), staff record links (0123/0125), `linked_step_runs_for` (0132), generated-document receipts and versions (0048/0060), record templates, statements, workflow approval worklist (0043/0046/0070), custody events (0108) | each joins the owner record's state and applies the hidden-id list, or is classified *not a disclosure* in the census |
| **Staff-side screens of customer links** (Q5) | outstanding grants, publications (`document-attachments.ts:183-211`) | behind the owner-record narrowing |
| **First-party read models** (A4 l): commercial, fulfillment, receiving, ledger, statements, inventory | own read models | `hideStages` is **refused** on a type served by a read model until that read model has a row here: `Stages of {Type} cannot be hidden yet.` |
| **Linked step** (LINKED-STEP) reaching a hidden linked record | row loaded by link | same not-found; the preview names no record |
| G13 aggregate totals shown on a parent (counts of children) | computed in the get | with a contributed narrowing on the child type, the total is withheld for that viewer (today's `Q:2088` behaviour); a guard's own aggregate is not a disclosure and counts all children |
| Customer links | `platform.contact_read` (`0116:222`) | **unchanged** — a contact is not a staff role (owner question Q5) |

A census test (C-b5) fails until every reader is classified *applies stage narrowing* / *write-side, not a disclosure* —
the `record-state-writers.test.ts` pattern, for reads. A5: it covers (1) TypeScript with a literal `SELECT … FROM
north_star_module.*`; (2) SQL functions in `db/migrations` that read module tables through `format()`; (3) readers of
side tables keyed by (type, record id) that never touch the module table (A4 h-i); (4) table names built by helpers
(`open-item-detail.ts:38`, `stock-count-route.ts:1124`, `grouped-report.ts:114`); (5) every construction site of the
query gateway (A2).

Lines (A6): a line table's read joins its header's state. If the filter kernel cannot express a parent join, line
queries of a type whose header declares hidden stages **refuse** for a narrowed person in S3 (loud, not silent).

### 3.4 Storage, migration, rung, scoping

- **No table, no migration, no RLS change.** The state is already a stored column (the derived state field). The filter
  rides the query plan like the company scope.
- **Reader rung (exact floor), mandatory:** an older runtime would parse the release, ignore `stateReadExclusions` and
  show Pre-work to mechanics — a silent read leak. The new constant is wired into the same four exact-floor ladders as
  rung 17 (compiler, `release-repository.ts`, `request-runtime-view-service.ts`); provisional, next free at build time.
- **Critical by nature.** A crossed read is silent harm (AGENTS.md §4, "a wider grant"). With A4 h-i the side-table
  readers live in SQL functions, so slice 3 **probably touches `db/migrations/**`** (Critical) (A5). It gets a code
  read immediately after it lands, and S4 does not merge before that read is closed (Q7).

### 3.5 Races and replay

- The narrowing is computed under the request's pinned policy version; a role change bumps the epoch
  (`0025:89-97`), and the gateway already refuses a decision whose version is not the page's entry version (`Q:684`).
- A stage change is visible at the next read. A page already showing the record keeps its rows; any **action** from it
  re-reads the row and refuses as not found once the record is hidden. No stale page can write.
- A release activation that adds a hidden stage takes effect on the next request (the release is pinned per request).
- A person moving a record **into** a stage hidden from them: allowed (Q3); the move's result page says *"You will no
  longer see this Job."* and returns them to the list. Replay of that move returns its stored receipt, not the record.

## 4. Gap (c) — `showFieldWhen`: a field shown by a condition

### 4.1 Member shape

```ts
showFieldWhen {
  kind: 'showFieldWhen',
  entity: canonicalId,
  fields: canonicalId[],                 // 1-24 fields of the type
  when: ValidationPredicate,             // own stored fields only (X4 precedent); the drafting helpers of validation-draft.ts
  enforce: boolean,                      // default true
}
```

- **Display (always):** a surface key on the record type's form and read page: `conditionalFields: [{ fieldIds, when }]`.
  The server-rendered form (`renderFormFields`, `component-registry.ts:3111`) and the read page evaluate `when` with
  `inspectValidation` exactly as tone rules do (`surface-presentation.ts:562-590`): **TRUE shows**, false and unknown
  hide. On the form a change to a watched field re-evaluates in the client script (`surface-client.ts`), no round trip.
- **Enforced (`enforce: true`):** additionally one compiled `formulaRules` write rule per field: *refuse a changed,
  non-empty value in this field when `when` is not TRUE*. Trigger `afterDefaultsOrChangedFields`, existing values
  `grandfather` (the shape `validation-draft.ts:205-221` already emits). Every writer passes it: screen, assistant,
  import, workflow, API.
- **Display only (`enforce: false`):** nothing on the server. The preview says: *"This only hides the field on screen.
  The assistant, imports and the API can still fill it."*

Neither mode hides a value from reading. Lists, exports, reports and the API show the field. The form says: *"Hiding a
field does not keep it private."*

### 4.2 Refusals

| Cause | Sentence |
| --- | --- |
| `when` uses a linked field, today, or a field that changes without a row revision | `A field can be shown by this record's own fields only.` |
| `when` refers to a field in `fields` | `A field cannot be shown by itself.` |
| A required field in `fields` with `enforce` | `"{field}" is required, so it cannot be hidden. Make it optional first.` |
| A field with a default, or a computed or filled field, in `fields` with `enforce` (A14: the trigger is `afterDefaultsOrChangedFields`, so every create with the condition false would refuse) | `"{field}" is filled automatically, so it cannot be hidden by a condition while the rule is enforced.` |
| A field already under `hideWhenOneChoice` (A14) | `"{field}" is already hidden when it has one choice.` |
| `enforce` on a field a writer that runs no rules can write (A13) | `"{field}" can also be written by {writer}, which does not check this rule. Use display only.` |
| Enforced write refusal (runtime) | `"{field}" is only for {Type}s where {when in words}. Clear it or change {watched field}.` |

On an open form, when the person flips the watched field so a field hides, the client drops the now-hidden value
before submit; otherwise the server would refuse a field the person cannot see (A14).

Writers (A13): rules run in one place, the interpreter's generic write (`I:4298`, `I:4421`, `I:4459`, `I:4786`); form,
assistant, workflows, linked steps and the API reach it through the operation gateway; import commit and record
templates are to be classified by S5. Writers that pass **no** rules: the SQL writers in migrations 0102, 0108, 0117,
0127 and the capability executors on kernel-moved types. Where one of them can write an owner-added field, `enforce`
is refused for that field (row above).

When `when` turns false on an existing record (Job type changed from Warranty to Repair), the warranty values are kept
and hidden; an enforced rule refuses only a **changed** non-empty value. Clearing on hide is not done (no silent data
loss; Q6).

### 4.3 "Hide Location with one yard" — a different block

This is a condition on **the tenant's data** (how many Yards exist), not on the row; no row predicate can say it, and
plan §5.12's F5 is per record. Design: a link-field option `hideWhenOneChoice: true` (member `setLinkChoiceDisplay`):

- Form: when the link's picker (a list query through the gateway, so stage-narrowed and company-scoped) returns exactly
  one live candidate, the field is hidden **and filled with it**; two or more, it shows.
- Server: at create, an empty link with `hideWhenOneChoice` is filled with the one live candidate visible to the writer;
  with zero or two-plus candidates nothing is filled (the field's own required rule decides). Written as a default, so
  the change document records the value.
- Race: a second Yard added while a form is open: the server still fills only when the count is one at write time; the
  form's hidden value was a candidate, so a filled value is always a real Yard.
- UI-only? **No** — the fill is on the server; the hiding is on screen.

## 5. Scoping (all three)

- Company: guards and fills read only the source row's company (X3 isolation conditions 1-6, unchanged). Stage hiding
  is per role, so per tenant; company scope still applies on top.
- First-party types: `guardMove` only on guardable machines (§2.3); `hideStages` on any type with a lifecycle;
  `showFieldWhen` on any type the owner can add fields to (`CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS`).
- Lines: `hideStages` on a header hides its lines with it (a line read joins its header's state); a line table's own
  lifecycle is not separately hideable in slice 4 (refused in words).

## 6. Tests and expected-red controls (silent-harm claims only)

| ID | Claim | Test | Expected red (mutation) |
| --- | --- | --- | --- |
| C-a1 | A guarded move never passes while the linked record is in another stage | PG: Assembly Start with Fabrication In progress refuses; Done passes | bind the rule to no operation → move passes |
| C-a2 | Crossed company never passes and never names | PG: Fabrication of company B linked under the FK → no-name sentence | drop the company predicate in the naming read → B's title appears |
| C-a3 | The blocking title appears only to a reader; `more` counts readable blockers only (A8) | PG: person without Fabrication get → no-name sentence; (S2) one readable + one unreadable blocker → named, `more` false | name unconditionally → title appears; (S2) decide readability after the `LIMIT` → `more` true |
| C-a4 | `everyIn` serializes with a child moved back in parallel, both lock orders (A11) | PG two-session: child Done→In progress vs parent Start, and the line-first order; one commits, the other waits, refuses or retries cleanly, never both, never a raw error | drop the lock on all children → both commit |
| C-a6 | A child hidden from the mover still blocks (A12) | PG: hidden, not-Done child → move refused, no name | count through the person's narrowing → move passes |
| C-a5 | Zero children passes and the form says so | unit | — (not silent; test only) |
| C-b1 | No read path shows a hidden-stage row to an excluded person | PG table-driven: mechanic reads get-by-id, list, search, search via a linked label, searched children, related filter, picker, relation label, grouped report, export, assistant tool, attachments, approval label and evidence, time entries and work log, progress dependents, write read-back, workflow read, guard read, every side table of §3.3 → none sees the Pre-work Job or its title; supervisor sees all | skip the narrowing in any one row's path → that row red |
| C-b2 | Union of roles, per company (A1) | PG: Mechanic+Supervisor sees Pre-work; Supervisor in A + Mechanic in B sees A's and not B's | intersect roles → red; union across companies → B's row appears |
| C-b3 | An older runtime cannot serve the release | unit: reader floor refuses a release with `stateReadExclusions` | remove the rung → release served |
| C-b4 | A write on a hidden row is not-found, same code and text as absent | PG | load by id without the narrowing → update succeeds |
| C-b5 | Census: every module-table SELECT outside the gateway is classified | architecture test | add an unclassified SELECT → red |
| C-b7 | A current runtime composed without the hook refuses a release that hides stages (A2) | PG | build a gateway without the hook → rows returned |
| C-b6 | People with nothing hidden keep calendar, timeline and totals | PG | key on hook presence (today) → calendar refuses (test, not silent) |
| C-c1 | Enforced: a value in a hidden field is refused from **every writer** (A13): form, assistant, import commit, workflow, linked step, record template, API — one row each | PG | compile display-only → write accepted |
| C-c2 | `hideWhenOneChoice` fills only with a live, visible, same-company candidate **eligible under the link's own picker filter** | PG: archived, other-company and filter-excluded Yards not filled | count without the gateway → archived Yard filled |

Display-only tests assert the server **accepts** the value, so the documented "UI only" is a tested fact.

## 7. Slices (each ends with *Test it yourself*, under ten minutes)

**S1 — `guardMove` linkedIn, screen form, drafter, naming** (M). Member (`linkedIn` only; `ownIn` is S2 with the
other requirements), apply, compile refusals including the customer-decision sentence (A10), form with the empty-link
sentence (A9), catalog `moves`/`linkedLifecycles`, drafter entry and evals, the naming read with readability inside
the query (A8), C-a1..C-a3. No rung, no migration.
*Test it yourself:* in Customize make Fabrication (Open → Done) and Assembly (Planned → Started) with a link to
Fabrication; on Assembly choose *Rule on an action → Start → the linked Fabrication → Done*. Publish. Create F-1 (Open)
and A-1 linked to it; press Start: *"Assembly A-1 cannot start yet: Fabrication F-1 is Open, not Done."* Move F-1 to
Done; Start succeeds. Ask the assistant to "make Start on Assembly wait for its Fabrication" and confirm the draft.

**S2 — `everyIn` / `noneIn`, parts-line choice** (M; after PARTS-FROM-STOCK slice 2 for the parts choice only). Aggregate
filter admits a child's state field, lock all children then count (A11), lock-order retry, hidden children still
block (A12), `ownIn`, the rung, C-a4, C-a5, C-a6.
*Test it yourself:* Assembly gets "every Fabrication on this Assembly is Done"; add two Fabrications, finish one, press
Start: refused naming the other, *"and others are too"* absent; finish it, Start passes.

**S3 — stage narrowing runtime** (L, Critical by nature). The S1 naming read (§2.5) names nothing under a contributed narrowing, with a control (S1 review note 1). `narrow()` implementation per company (A1), the explicit
no-narrowing result and fail-closed gateway (A2), presence→contribution change at every presence-keyed site (A3),
every row of §3.3 (A4), the widened census (A5), calendar/timeline/progress/booking window/map refuse for a
narrowed person (A6), rung, C-b1..C-b7. Hand-typed `hideStages` JSON only in its test. Code read right after it lands.
**S3b** — calendar, timeline, progress, booking window and map apply the filter instead of refusing (A6).
*Test it yourself:* with the walkthrough tenant, hide *Quote* from a test role through the fixture; sign in as that
role: the quote is not in lists, search, the dispatch calendar, the assistant ("show my quotes"), or the invoice's link.

**S4 — `hideStages` member, form, drafter** (S). Does not merge until S3's read is closed (Q7); until then only a
hand-typed test fixture can declare a hidden stage. Preview also says hiding does not stop a workflow the owner wrote
from messaging that role (A7). Form: *"Who sees this stage"* on a lifecycle stage, role checkboxes;
preview *"Mechanics will not see Jobs in Pre-work anywhere: lists, search, links, the assistant, reports."*
*Test it yourself:* hide Pre-work from Mechanic in Customize; sign in as a mechanic; move a Job out of Pre-work as a
manager; the mechanic now sees it.

**S5 — `showFieldWhen`** (M). Surface key, form/read-page evaluation, client re-evaluation and dropping a hidden
value (A14), enforced rule, refusals (A13, A14), C-c1 per writer, surface rung.
*Test it yourself:* show three warranty fields only when Job type is Warranty; switch the type on a new Job and watch
them appear; ask the assistant to set a warranty number on a Repair job and see it refused.

**S6 — `hideWhenOneChoice`** (S). C-c2.
*Test it yourself:* with one Yard, the Job form has no Location and new Jobs get it; add a second Yard; it appears.

Order: S1 ‖ S5 ‖ S6 (they share `targets.ts` and `patch.ts`, so serialize their merges); S2 after S1; S3 in parallel
with S1/S5 (runtime only); S4 after S3. S3 serializes with any vertical that adds a module-table read.

## 8. Critical paths

- Slices 1, 2, 4, 5, 6: none of the AGENTS.md §4 pathspecs.
- Slice 3: with the side-table readers of A4 h-i (SQL functions) it **probably touches `db/migrations/**`** and is
  Critical by path as well as by nature (A5). A code read right after it lands; S4 waits for it (Q7).

## 9. One-way doors

1. **Patch kind names** `guardMove`, `hideStages`/`unHideStages`, `showFieldWhen`, `setLinkChoiceDisplay` survive a
   lineage reset in recorded change chains. Accept.
2. **Hidden means absent**, never *"restricted"*: a hidden record is not-found everywhere, and a link to it shows as
   empty. Changing this later would reveal existence retroactively. Accept.
3. **Union of roles** decides a hidden stage (the `narrowPermission` rule). Accept.
4. **A refusal names a blocking record only to someone who may read it**; otherwise no name and no count. Accept.
5. **Conditional display is never a secret**: hidden fields stay readable everywhere. Accept.
6. **Guards stay TRUE-only**: an unknown or unreadable blocker refuses (X3). Accept.

Honest residuals (A7, no control):
- A guard that counts hidden children tells a refused person that something they cannot see blocks the move (one
  bit). The refusal names nothing they cannot read, but it is not zero information.
- A workflow that notifies a role sends what it reads; hiding a stage does not stop a workflow the owner wrote from
  messaging that role. The `hideStages` preview says so.
- Documents already generated or sent, and the assistant's earlier answers in an open conversation, are not recalled.
- A unique-value collision with a hidden record and a "still in use" refusal on archive confirm that a record exists
  (A4 m).

## 10. Owner questions (with the recommended answer)

1. **Q1. Can a rule wait on a record two links away** ("the Fabrication of the Assembly's Project")? Recommend **no** for
   now: one link or the records linking here. Two hops reuses F4's depth later without changing these shapes.
2. **Q2. Does "every Fabrication is Done" pass when there are none?** Recommend **yes**, said on the form; add "at least
   one Fabrication" as a second rule when wanted. **Answered (ruling): yes**, and the form also says that an **empty
   link refuses** `linkedIn` (A9).
3. **Q3. May a person move a record into a stage hidden from them?** Recommend **yes**, with the preview sentence; the
   alternative traps work in the previous stage. **Answered: yes**; the write read-back returns no record, and a
   create whose first stage is hidden behaves the same — the creator loses sight of it at once (A4 f).
4. **Q4. Is a hidden stage per company?** **Answered (ruling, A1): declared tenant-wide, excluded roles decided per
   company** of the record. (The original "roles are tenant-wide" was unsafe: grants are held per company.)
5. **Q5. Do customer links reach a record in a hidden stage?** Recommend **yes, unchanged**: a contact is not a staff role;
   a link the owner sent stays valid. **Answered: yes**; `platform.contact_read` (0116:222, replaced 0128:441) discloses
   one published version, never the live record. The staff-side screens of those links sit behind the owner-record
   check (§3.3 row).
6. **Q6. Clear hidden field values when the condition turns false?** Recommend **no**: keep and hide; an enforced rule
   refuses only a changed value. **Answered: no.**
7. **Q7. Read of slice 3 before or after it lands?** Doctrine says after (§4). Recommend **immediately after**, not at the
   400-line trigger, because it changes who can read. **Answered: immediately after; S4 does not merge before S3's read
   is closed.**
8. **Q8. Totals on a parent when some children are hidden from the viewer?** Recommend **withhold** for that viewer
   (today's behaviour, `Q:2088`); totals over visible rows only is a later, separate ruling. **Answered: withhold
   totals on a record page; list totals, counts and list sums are over visible rows** (the filter is in the query). The
   two differ on purpose. Q1: **answered no** (one hop).

## Amendments

Design read `docs/execution/reviews/CROSS-RECORD-RULES-design-read.md` (BUILD WITH AMENDMENTS) and its orchestrator
ruling (2026-12-10 15:45Z). The read numbers A1-A14 and announces fifteen; A15 is its housekeeping item.

| A# | Due before | Where folded |
| --- | --- | --- |
| A1 union per company | S3 | §3.1, §3.2, §3.3 (per company), C-b2, Q4 |
| A2 fail closed on the release; explicit no-narrowing | S3 | §3.3 (bullets), C-b7, census (5) |
| A3 presence-keyed `#authorizeAggregateRead` and workflow switch | S3 | §3.3 (bullets), §2.6 (A12 ruling) |
| A4 missing read paths a-m | S3 | §1.2 (LIST-SEARCH row), §3.3 table, C-b1, §9 residuals |
| A5 census scope; Critical path | S3 | §3.3 census paragraph, §3.4, §8 |
| A6 slice 3b; lines | S3 | §3.3 table (calendar row), §3.3 lines paragraph, §7 S3/S3b |
| A7 honest residuals | S4 | §2.5, §9 residuals, §7 S4 preview |
| A8 readability before the LIMIT; title from get fields | S1 | §2.5, C-a3 |
| A9 empty link refuses; per-requirement no-name sentence | S1 | §2.4, §2.5, Q2 |
| A10 customer-decision moves | S1 | §2.3 |
| A11 lock all children then count; lock order | S2 | §2.6, C-a4, §7 S2 |
| A12 hidden children still block (amends G13 B3 for guards) | S2 (wording S3) | §2.6, §3.3, C-a6 |
| A13 enforce per writer; writers that run no rules | S5 | §4.2, C-c1 |
| A14 default/filled fields; both blocks on one field; client drops hidden value | S5 | §4.2 |
| A15 housekeeping: `I:` lines re-based (+6), LIST-SEARCH-1 in §1.2 | — | header, §1.1, §1.2 |
| C-c2 picker-filter eligibility (S6 addition) | S6 | §6 C-c2 |
