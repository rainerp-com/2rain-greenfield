# LEARN — training that is generated from the release, per role, every release

**Design only. No product code and no migration are written here.** Drafted 2026-12-10 on
`packet/LEARN-1-DESIGN`, cut from `origin/main` at `aae9fe1a`. Every `file:line` below is on
that commit. The owner's charter is quoted in the packet record
(`docs/execution/packets/LEARN-1-DESIGN.md`). Rulings marked *orchestrator ruling* follow the
owner's standing instruction to take the recommended option. A design read is owed before S1.

## 0. In plain language

When a module ships or a company changes its app, people have to learn it. Every module here is
*declared*: record types, fields, lifecycles, screens, buttons, workflows, permissions and
documents are all data in the release. So training can be **built from the release itself**,
the same way every time, and it can never describe a button the company doesn't have.

There are four building blocks. None of them is specific to rentals, fabrication, distribution,
logistics, field service or clinics:

1. **Guide.** Each role gets a guide page listing only what that role can see and do. It shows
   numbered steps and a "show me" tour that highlights the real buttons. It is rebuilt for every
   release and starts with *What changed since the last release*. The same release and role
   always produce the same bytes.
2. **Practice company.** A separate training company inside the tenant, filled with sample
   records. Anyone can reset it. It never touches real data, never emails a real customer and
   never charges a real card.
3. **Checks.** Exercises are built from the guide ("take a Purchase order to Approved with 2
   lines"). They pass when the stored records in the practice company say so, never because of
   what someone typed into a quiz box.
4. **AI layer (optional).** The AI can rewrite the guide in plainer words and answer "how do I…"
   questions. It is grounded only in the generated guide and the release, so it reflects the
   company's customizations. It cannot invent a step: every sentence must point at a guide step,
   or it is refused. A person approves rewritten text before anyone sees it. Eval cases work like
   the drafter's.

The owner sees things in this order: the guide page (S1), tours (S2), the practice company
(S3), checked exercises (S4), then the AI layer (S5).

## 1. What exists on `origin/main` (cited)

| Piece | Where | Use for LEARN |
| --- | --- | --- |
| Release envelope `compiled-application-release/v2`; lineage `applications[]` oldest first | `packages/customization/src/release-envelope.ts:14` (`SerializedRelease`), `:26`, `:52`; writer `apps/web/scripts/compile-app-release.ts:41-42`, `:119`, `:137-145`; API load `apps/api/src/composition-root.ts:433` | The generator's only input is one lineage entry, plus its predecessor for "what changed" |
| Release root = hash of canonical manifest bytes | `packages/compiler/src/compiler.ts:1120`, `:1139-1148`; node contracts sorted by `stableNodeId` `:1154` | Cache key and provenance line on every guide |
| Declared families: entity `:637`, transition `:757`, state machine `:782`, surface `:811`, operation (permission, confirmation, lifecycle) `:2907`, permission actions `:2933`, role narrowings `:3330`, document templates `:3521`/`:3526`, workflows `:3734`, staff roles `:3767` | `packages/canonical-model/src/schemas.ts` | What a guide can describe; nothing else is guessed |
| Stable ids `namespace(.seg)+:local`, max 180 | `schemas.ts:100-107`; convention e.g. `packages/domain/src/inventory/definition.ts:21-23` | Guide step ids derive from these |
| Today's roles: `admin` = all, `mechanic-driver` = one read | `packages/domain/src/app/builder.ts:439-450` | First two guides; the second is a useful "almost nothing" test |
| Canonical bytes and hashing | `packages/canonical-model/src/canonicalize.ts:16`, `:57`; `packages/compiler/src/hash.ts:9`, `:13`, `:21` | Reproducible guide bytes and digest |
| Structural release diff | `packages/compiler/src/diff.ts:48`; `ReleaseChange` `packages/compiler/src/protocol.ts:664` | "What changed" source |
| Plain-language diff renderer, versioned, digested | `packages/customization/src/render.ts:66`, `:171`, `:1302-1330`, `:1387-1414`, `:1664-1672`, `:1700`; roles sentence `:1965-1973` | Reused for sentences, filtered by role |
| Role → grants (SQL): release `staffRoles` expanded to `(permission, resource)`; role version = sha256 of grants | `db/migrations/0118_staff_company_memberships.sql:14-52`, `:51`; sealed at first membership `:54-65` | The guide's role filter must equal this (parity test, §3.1) |
| Per-principal grants read; role narrowing; company scope | `packages/postgres-provider/src/current-policy.ts:576`, `:411`, `:674`; `authorize` `:199` | Practice access and exercise checks run through these |
| Company column `legal_entity_id`, immutable, not null | `packages/compiler/src/storage.ts:448-455` | Practice records are an ordinary company's records |
| `companyOwnership: entityOwned | tenantShared` | `schemas.ts:3214`, `:3262` | **The isolation hazard** (§3.2) |
| Module RLS is tenant + environment only, and there is no DELETE policy; company filtering happens in the policy gateway | `packages/postgres-provider/src/module-storage-materializer.ts:1826-1827`, `:1840-1866` | Practice isolation is an application-level boundary, so it is Critical |
| Stored owner company read before authorizing | `packages/postgres-provider/src/module-runtime-interpreter.ts:4261` | Exercise and practice writes use the stored company |
| A tenant-wide grant lists every company | `docs/execution/packets/company-scoped-membership.md:7` | Without a fence, practice data would show in tenant-wide lists and reports |
| Company creation is an ordinary module operation `legal_entity_create` (no dedicated service) | `packages/domain/src/inventory/definition.ts:28`, `:46-51` | The practice company is created through it |
| Seed profiles `demo`/`distributor`, applied through the operation gateway | `packages/domain/src/app/seed.ts:482`, `:9-18`; `apps/api/src/composition-root.ts:649`, `:690-714` | Practice sample records reuse this path |
| No in-app reset; `dev:reset` removes the container | `apps/api/src/dev-container-cli.ts:21-25` | Reset needs a design (§3.3) |
| Hard delete banned (`AUTH006`) | `packages/dev-tooling/src/architecture-boundaries.ts:437-455`; `packages/compiler/src/conformance.ts:3434` | Reset cannot delete |
| Assistant: `/?assistant=` same-origin POST; `ask`, `decide`, `undo`; USD 1.50 cap; screen claim checked | `apps/api/src/assistant-endpoint.ts:158`, `:273-280`, `:299`, `:364`, `:450`, `:37`, `:317-321` | The "how do I" path (S5) |
| Agent tools `erp_discover/query/plan/execute/verify`; plain-text answers | `packages/operations-agent/src/tools.ts:1-6`, `:17-28`, `:131` | S5 adds a read-only guide tool |
| Business map per person, with `screen` lines = the steps a button runs | `packages/operations-agent/src/loop.ts:246-255`, `:287-294`; `business-map.ts:62-67`, `:354-358`, `:451` | Closest existing step source; the guide generalises it per role |
| Model defaults and routing; env overrides; no owner preset UI | `packages/operations-agent/src/anthropic-model.ts:14-16`, `:25-46`; `composition-root.ts:405-409`, `:624-631` | S5 adds owner settings with a **Recommended** preset |
| Act-then-undo only for O0 reversible patches; otherwise a yes | `packages/operations-agent/src/risk.ts:1-13`, `:45`; `assistant-endpoint.ts:253-256` | The guide tool is read-only, so it is O-none |
| Drafter sees only the release's targets and cannot activate; approval binds diff digest + rendered digest | `packages/postgres-provider/src/customization-service.ts:1328-1333`, `:2224-2233`, `:2392-2396`; UI `apps/web/src/customize-screen.ts:722-735` | The pattern for approving AI guide drafts |
| Eval cases: `id`, `split dev/test`, `category`, `request`, `base`, hand-written `expect` | `test/agent/build-eval-cases.ts:1-12`, `:305-322`; core `test/agent/build-eval.ts:3-15`; ops-agent `check()` on end state `test/agent/tasks.ts:57-68` | S5 eval shape; S4 check shape |
| UI-CUSTOM-1: closed placement model; "slice 2 buttons reuse the model" | `docs/execution/packets/UI-CUSTOM-1.md:5`, `:11-17`, `:19`; `packages/canonical-model/src/surface-presentation.ts:62-75` | **No action slots exist yet** (grep finds none). Tours anchor to operations, and will cover slot buttons when they land |
| Navigation tree declared | `apps/web/src/surface-contract.ts:387-450` | Guide "where to find it" lines |
| DOM anchors today: `data-platform-slot` `apps/web/src/component-registry.ts:669`; command form `data-operation-id` `:1990` (not on the button); lifecycle form hidden input only `:2656`; composition action hidden input `apps/web/src/surface-composition.ts:1646-1647`; `data-field-id` `component-registry.ts:2094`, `:2206`; `data-view-id` `:694`; nav links have no surface id `apps/web/src/surface-runtime.ts:5361`; grid has archetype only `:3662` | — | **Gap for tours**: no uniform `data-action-id`/`data-surface-id`. S2 adds them |
| Field `help` hint already rendered | `component-registry.ts:3263-3264`, `:3323-3328` | The guide quotes declared help verbatim |
| Platform messages catalogued with ids; labels come from the release | `apps/web/src/message-catalog.ts:73-90`, `:717` | Guide text = fixed sentence templates + release labels |

Nothing in product code has tour, tutorial or onboarding text today. ONBOARDING-IMPORT-1 is CSV
import, not training (`docs/design-notes/ONBOARDING-IMPORT-1.md:1-12`).

## 2. Building block 1 — the deterministic guide

**Input:** one lineage entry (normalized definition + compiled manifest), its predecessor if
there is one, a `roleKey`, and a locale. **Output:** a `GuideDocument`
(`northstar.learn:guide/v1`), as canonical JSON (`canonicalize.ts:16`) plus its digest
(`hashBytes('northstar.learn:guide', …)`, `hash.ts:21`). The HTML page is a pure render of that
JSON. The function is pure: no clock, no database, no model, no locale-dependent sorting
(ordering is by code unit, as in `canonicalize`).

**Role filter (`roleCapabilities(release, roleKey)`).** A TypeScript mirror of
`staff_role_catalog` (`0118:14-52`): `'all'` or the listed permission ids, plus runtime
boundaries, minus `operationRoleNarrowings` (`schemas.ts:3330`, `current-policy.ts:411`). An
operation appears only if its permission is granted *and* its record type's read is granted.
A surface appears only if its query is readable. Fields appear only if the role can read them.
**A parity test runs both against the same release and requires identical grant sets (C1).**
The guide is per *role*, not per person. Company memberships decide *where* the role applies,
not *what* it can do, and the page says so in one line.

**Content, in fixed order:**
1. *Where things are*: the navigation tree (`surface-contract.ts:430-450`), filtered.
2. *Per record type*: what it is (label, declared help); its lifecycle as a sentence
   ("Draft → Approved → Closed"); for each state, which buttons this role has there. Fields
   are listed with required flags and declared help.
3. *Tasks*: one task per operation the role can run. Steps are: open screen → (fill inputs in
   declared order, where each input comes from) → press button → expected result (target state
   or record). When a composition action exists, its declared steps are used, the same data
   the business map renders as `screen` lines (`business-map.ts:354-358`). Confirmation and
   approval needs come from the operation declaration (`schemas.ts:2907`) and become a
   "someone must approve" step.
4. *Workflows and documents* the role triggers or receives (`schemas.ts:3734`, `:3521`).
5. *What changed since the last release* (first on the page, §2.2).

**Stable ids.** `step:<roleKey>/<subject canonical id>/<step kind>[/<input id>]`. Ids are never
ordinals, so adding a task elsewhere never renumbers this one. A renamed button keeps its id
because the label is not in the id. A missing id fails generation; it is never synthesised.

**Wording.** Sentences are fixed templates (a small catalogue like `message-catalog.ts:73-90`)
with release labels inserted. No free text is generated. A `GUIDE_RENDERER_VERSION` constant
is part of the digest, the same way `RENDERED_DIFF_VERSION` is (`render.ts:66`).

### 2.1 Regenerated each release

Nothing is stored: the guide is a function of `(releaseRoot, roleKey, locale,
GUIDE_RENDERER_VERSION)`, cached in process under that key. Activating, rolling back or
upgrading a release changes `releaseRoot`, so the guide follows automatically. A customised
tenant's guide therefore describes *its* fields and buttons.

### 2.2 What changed

`diffCompiledReleases(prev, next)` (`diff.ts:48`) gives `ReleaseChange[]`
(`protocol.ts:664`). These are kept only where the subject is visible to the role in *either*
release. Then they are rendered with the existing sentence builders (`render.ts:1302-1414`,
`:1664-1668`). Two role-only sentences are added: "You can now …" and "You can no longer …",
from the difference of `roleCapabilities` across the two releases. A first release says "This is
the first release." Rollback reads the same way, because the predecessor in the lineage is used
(`candidate.ts:218` supports reverse).

**Who sees which guide.** A person sees the guides for their own roles. A person with
`manageStaff` (`schemas.ts:3767`) sees every role's guide. Reading a guide reveals schema
(labels, fields), never records. Because it is filtered the same way, it shows no more than the
person's own screens already do (C2).

## 3. Building block 2 — the practice company

### 3.1 Shape

A **practice company** is an ordinary `legal_entity` record created through
`legal_entity_create` (`definition.ts:46-51`), plus one platform row
`platform.practice_companies(tenant_id, environment_id, legal_entity_id, generation,
seeded_profile, retired_at)`. That row is a platform table, so it is outside the mount chain
and `builder.ts` is untouched. Each staff member is given a membership **scoped to the practice
company** with their *existing* role version, so the practice grants equal the real ones by
construction (`0118:54-65`). A header switch, "Practice", moves the person's working company.
Writes go through the normal gateway with the stored company (`module-runtime-interpreter.ts:4261`).

### 3.2 Never touching real data — the fences (Critical)

1. **Tenant-shared types.** Records of a `tenantShared` type (`schemas.ts:3214`) belong to
   every company, so a practice edit would be a real edit. *Orchestrator ruling:* while the
   person is in Practice, every write to a `tenantShared` type is refused with one sentence
   ("Practice can't change shared records — Items are shared with your real company"). Reads
   are allowed. Practice seed data never creates tenant-shared rows. **Design fork for the
   read (STOP (d) if the read disagrees):** the alternative, practice copies of shared types,
   needs a storage change.
2. **Out of tenant-wide lists and reports.** A tenant-wide grant lists every company
   (`company-scoped-membership.md:7`). Practice companies are left out of company lists,
   pickers, reports and the agent's business map unless the session is in Practice. This
   applies in the same readers that apply the membership filter (C3, C4).
3. **No outside effects.** Connectors (ADR-0080), communications (ADR-0088), card payments
   and e-signing refuse for a practice company before any external call. Seed contacts use
   reserved `example.com` addresses (C5).
4. **No crossing.** A link from a practice record to a real company's entity-owned record
   is refused with one sentence; S3 verifies the existing link writers already refuse it and adds the refusal where not (C6).
5. **Postings stay in the company.** S3 does not change the posting kernel; a
   test asserts that real-company balances are unchanged after a practice receipt and sale (C7).

### 3.3 Reset without deleting

Hard delete is banned (`architecture-boundaries.ts:437-455`). *Orchestrator ruling:* **Reset**
retires the current practice company (archive + `retired_at`), creates generation *n+1*
through `legal_entity_create`, and seeds it again through the operation gateway as
`seedComposedApplication` does (`composition-root.ts:649`). Old generations are invisible and
are never re-entered. There is a limit of 20 resets per day per tenant, with a plain refusal.
Seed content comes from the profile (`seed.ts:482`) plus sample records derived from the
release, one per record type the guide covers, so a customised type gets samples too.

## 4. Building block 3 — checked exercises

An exercise is generated from a guide task: `{exerciseId = step id, goal sentence, check}`. A
check is a **closed predicate over stored facts** in the practice company, for example:
`exists record of <entity> created by the learner after <attempt start> with state = <state>
and count(<line relation>) = 2`. It is read through the semantic query gateway under the
learner's own session, so it reads only what the learner could read (C8). The shape follows
the agent eval's end-state `check()` (`test/agent/tasks.ts:57-68`): the learner's word never
counts.

Attempts are stored in `platform.learning_attempts(tenant, environment, principal,
exercise_id, release_root, started_at, passed_at, evidence_digest)`. That is a migration and
is Critical. Rows are append-only, in the tenant and environment RLS pattern, with no DELETE
policy. Pass time uses the database clock, and timing tests inject a clock. A check whose
subject is no longer in the release is shown as "retired with release …", never as a silent pass.

## 5. Building block 4 — the optional AI layer

**Owner settings.** These live in one settings block shared with the assistant: AI on or off
for training, rewrite on or off, "how do I" on or off, model and effort. The **Recommended**
preset equals today's routing (`anthropic-model.ts:25-46`) and the default is **on with
Recommended** (owner rule: maximally capable). The env overrides
(`composition-root.ts:405-409`) still win in development.

**Rewrite.** The input is the `GuideDocument` plus the tenant's labels. The output is a draft
where every sentence carries the `stepId`s it restates. A validator refuses a draft that:
names an operation, field, state or surface id not in the guide; drops or reorders a step;
or has any sentence with no step reference (C9). Drafts are stored with
`(guideDigest, draftDigest)` and approved like customization patches: approve binds both
digests (`customization-service.ts:2224-2233` pattern). An approved draft shows **only** while
`guideDigest` matches the live guide. When it no longer matches, the deterministic guide shows
again, with "the plain-language version needs re-approval".

**"How do I…".** This is a sixth, read-only agent tool, `erp_guide(query)`. It returns guide
tasks for the *person's* roles (§2) on the live release. For training questions, the system
prompt requires the answer to restate tool-returned steps with their ids. The server checks
the answer's cited step ids against those returned, and an answer citing none is replaced by
"I couldn't find that in your guide" plus the three nearest tasks (C10). The tool spends
nothing outside the existing USD 1.50 cap (`assistant-endpoint.ts:37`). A "show me" link
starts the S2 tour.

**Evals.** `test/agent/learn-eval-cases.ts` uses the `BuildCase` shape (`build-eval-cases.ts:305-322`)
with `split dev/test` and hand-written expectations: the cited step ids, refusal for a step a
role lacks, refusal for an invented button, a customised field named correctly, and one case
for each of the six business shapes. CI runs scripted models, and the live run stays local, as
today (`build-eval.ts:3-15`).

## 6. Slices (ordered by what the owner hits first)

| Slice | What the owner sees | Size | Tier | Migration | Depends on | Parallel with |
| --- | --- | --- | --- | --- | --- | --- |
| S1 Guide page + what changed | `/?guide=<role>`: steps per role, "What changed" first, digest footer | M | Standard (reads only; the role filter has a parity test against `0118`) | none | — | S3 |
| S2 Tours on real buttons | "Show me" highlights the real nav link, button and field, step by step | M | Standard (renderer attributes) | none | S1 | S3, S5 |
| S3 Practice company | Header "Practice" switch, sample records, Reset | L | **Critical** (writes into a company; company isolation; grants) | yes (`practice_companies`; list and report fences) | — | S1, S2 |
| S4 Checked exercises | Exercise list on the guide; "Passed" once stored facts match | M | **Critical** (migration; reads under grants in a company) | yes (`learning_attempts`) | S1, S3 | S5 |
| S5 AI layer | Owner AI settings (Recommended), plain-language draft + approve, "How do I…" with "show me" | L | Standard; the draft-approval table migration is **Critical** | yes (`learning_guide_drafts`) | S1 (S2 for "show me") | S2, S4 |

Notes. S2 adds `data-surface-id`, `data-action-id` (= operation or composition action id) and
`data-nav-id` on the elements themselves: buttons, nav links (`surface-runtime.ts:5361`) and
the page grid (`:3662`). A conformance test requires one on every command button
(`component-registry.ts:1990`, `:2656`; `surface-composition.ts:1646-1647`). The tour runner is
a small client script that reads step anchors from the guide JSON and never makes up
selectors. When UI-CUSTOM-1 slice 2 adds placed buttons, they carry the same attribute. S3 and
S4 both add migrations, which are renumbered at merge in build mode (AGENTS.md §3). Neither
mounts a module, so they do not serialise on `builder.ts`. S1 and S3 can start together.
Every slice ends with a "Test it yourself" block that takes under ten minutes.

## 7. Controls (silent-harm claims only)

| # | Mutation that must go red | Harm |
| --- | --- | --- |
| C1 | `roleCapabilities` ignores narrowings, or diverges from `staff_role_catalog` | guide shows a role steps it cannot do / hides grants |
| C2 | Guide endpoint skips the caller's role check | schema of other roles' areas disclosed |
| C3 | Tenant-wide company list includes a practice company | practice data in real lists |
| C4 | Report or agent business map includes practice records | wrong amounts in real reports |
| C5 | Connector call not refused for a practice company | real customer emailed or charged |
| C6 | Practice record links to a real entity-owned record | crossed company boundary |
| C7 | Real-company stock or ledger balance changes after practice posting | wrong quantity or amount |
| C7b | Write to a `tenantShared` type allowed in Practice | real shared record changed |
| C8 | Exercise check reads without the learner's grants, or outside the practice company | crossed boundary / false pass |
| C9 | Rewrite validator accepts an unknown id or a dropped step | AI invents steps |
| C10 | "How do I" answer shown with uncited steps | AI invents steps |
| C11 | Same release + role + version gives different bytes (two runs, two processes) | guide not reproducible |

## 8. Decided here (orchestrator rulings) and owed

- The guide is computed, not stored. Its digest key is `(releaseRoot, roleKey, locale, version)`.
- Practice is a real company plus a platform row. Writes to tenant-shared types are refused in
  Practice. **This is the one product-visible fork for the read.**
- Reset = retire and re-create (no delete), capped at 20 a day.
- The AI is on with Recommended by default. Drafts are shown only while their guide digest
  matches. "How do I" is a read-only sixth tool.
- Owed, not in LEARN-1: per-person progress dashboards for managers; locale translation of
  templates; video or screenshots; practice for platform-admin screens (Customize); guides for
  the customer portal.
