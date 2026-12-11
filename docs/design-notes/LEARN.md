# LEARN — training that is generated from the release, per role, every release

Status: AMENDED (design read applied)

**Design only. No product code and no migration are written here.** Drafted 2026-12-10 on
`packet/LEARN-1-DESIGN`, cut from `origin/main` at `aae9fe1a`. Every `file:line` below is on
that commit. The owner's charter is quoted in the packet record
(`docs/execution/packets/LEARN-1-DESIGN.md`). Rulings marked *orchestrator ruling* follow the
owner's standing instruction to take the recommended option. The design read
(`docs/execution/reviews/LEARN-1-DESIGN-design-read.md`, BUILD WITH AMENDMENTS) is applied:
every one of its 20 amendments is written below and listed in *Amendments applied* at the end.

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
   questions. It uses the AI-EMPLOYEE blocks, not its own: the same five agent tools (the guide is
   a registered read-only query), the same owner settings (`platform.ai_settings`, Recommended
   preset) and the same Customize approval path. By the Recommended preset it cites guide steps
   only and a person approves rewritten text before anyone sees it; both are owner settings.

The owner sees things in this order: the guide page (S1), tours (S2), the practice company
(S3a fences, S3b samples and reset), checked exercises (S4), then the AI layer (S5a, S5b).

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
| Per-principal grants read; role narrowing; company scope | `packages/postgres-provider/src/current-policy.ts:576`, `:411`, `:674`; `authorize` `:206` | Practice access and exercise checks run through these |
| Company column `legal_entity_id`, immutable, not null | `packages/compiler/src/storage.ts:448-455` | Practice records are an ordinary company's records |
| `companyOwnership: entityOwned | tenantShared` | `schemas.ts:3214`, `:3262` | **The isolation hazard** (§3.2) |
| Module RLS is tenant + environment only, and there is no DELETE policy; company filtering happens in the policy gateway | `packages/postgres-provider/src/module-storage-materializer.ts:1826-1827`, `:1840-1866` | Practice isolation is an application-level boundary, so it is Critical |
| Stored owner company read before authorizing | `packages/postgres-provider/src/module-runtime-interpreter.ts:4261` | Exercise and practice writes use the stored company |
| A tenant-wide grant lists every company | `docs/execution/packets/company-scoped-membership.md:7` | Without a fence, practice data would show in tenant-wide lists and reports |
| Company creation is an ordinary module operation `legal_entity_create` (operation ids are generated from the entity; the literal is not in the definition file — used e.g. `test/postgres/staff-company-memberships.test.ts:103`; the sibling `legal_entity_update` at `apps/api/src/composition-root.ts:707`) | entity `packages/domain/src/inventory/definition.ts:28` | The practice company is created through it. What creating a company provisions (period locks, books, default flag) is verified and cited by S3a (amendment 13) |
| Seed profiles `demo`/`distributor`, applied through the operation gateway | `packages/domain/src/app/seed.ts:482`, `:9-18`; `apps/api/src/composition-root.ts:649`, `:690-714` | Practice sample records reuse this path |
| No in-app reset; `dev:reset` removes the container | `apps/api/src/dev-container-cli.ts:21-25` | Reset needs a design (§3.3) |
| Hard delete banned (`AUTH006`) | `packages/dev-tooling/src/architecture-boundaries.ts:437-455`; `packages/compiler/src/conformance.ts:3434` | Reset cannot delete |
| Assistant: `/?assistant=` same-origin POST; `ask`, `decide`, `undo`; USD 1.50 cap; screen claim checked | `apps/api/src/assistant-endpoint.ts:158`, `:273-280`, `:299`, `:364`, `:450`, `:37`, `:317-321` | The "how do I" path (S5) |
| Agent tools `erp_discover/query/plan/execute/verify`; plain-text answers; **exactly five tools** is a gate (`AUTH005_AGENT_TOOL`) | `packages/operations-agent/src/tools.ts:1-6`, `:17-28`, `:131`; gate `packages/dev-tooling/src/architecture-boundaries.ts:566-586`; ids `packages/compiler/src/protocol.ts:226-230` | S5 exposes the guide as a registered query under `erp_query`; no sixth tool |
| Assistant wired only in LOCAL_DEMO | `apps/api/src/composition-root.ts:231-233` | S5 is demo-only until sign-in closes |
| Document numbers count tenant-wide by default | `packages/canonical-model/src/schemas.ts:3140-3145` | Practice needs its own series (amendment 8) |
| Runtime role cannot insert memberships or grants; memberships go through the staff decision path | `db/migrations/0118_staff_company_memberships.sql:11-12`, `:67-107` | Practice memberships are an owner decision (amendment 10) |
| Permission actions are per record type only (create, read, update, archive, restore, transition); fields carry a classification (`confidential`, `restricted`) | `schemas.ts:2934-2941`; `packages/compiler/src/storage.ts:963-964` | No per-field grant exists; fields follow the record type's read (amendment 2) |
| Staff role version = sha256 of `['staff-role/v1', roleKey, label, grants]`; a membership holds one sealed version; role row key `staff-business:<roleKey>:<version>` | `0118:51`, `:54-65`, `:171-173` | The guide names when a held version lags the live role (amendment 4) |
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

**Role filter (`roleCapabilities(release, roleKey)`)** — amendments 1 and 2. Two halves, each
with its own control:
- *Grants* (C1a). A TypeScript mirror of `staff_role_catalog` (`0118:14-52`): the three runtime
  boundaries, `staff_company_manage` when `manageStaff`, and every **active** permission the
  role lists (or all of them for `'all'`). It also yields the role version exactly as SQL does
  (`sha256` of `jsonb_build_array('staff-role/v1', roleKey, label, grants)::text`, first 32 hex
  as a uuid, `0118:51`). A PostgreSQL parity test requires the same grants and the same version
  for every role of the same activated release. The catalog knows nothing of narrowing, so
  parity is tested before narrowing.
- *Narrowing* (C1b). For every (role, operation) pair the guide's answer equals
  `operationRoleNarrowing` (`current-policy.ts:411`) on the same release's operation catalog:
  a narrowed permission is usable only through an operation that carries it, and an operation
  excludes its `excludedRoleKeys`.
- An operation appears only if its permission is granted, not narrowed away, *and* its record
  type's read is granted. A surface appears only if its query is readable.
- **Fields follow the record type's read grant.** There is no per-field grant on main
  (`schemas.ts:2934-2941`). A classified field (`confidential`/`restricted`,
  `storage.ts:963-964`) is listed by label with "values may be hidden from you"; a required
  input always stays in the step list by label, so the steps are never wrong.

The guide is per *role*, not per person. Company memberships decide *where* the role applies,
not *what* it can do, and the page says so in one line.

**Held role version** — amendment 4. A membership holds one sealed role version (`0118:54-65`);
a release that changes a role's grants yields a new version, and existing memberships keep the
old one until a staff decision moves them. The guide is computed for the **live** release's role
and shows its live version. When the viewer holds that role at a different version, the page
says, first: "Your access to this role is pending an update: an owner must confirm the new
version before these steps match what you can do." Control C1c: a held version that differs from
the live one always shows the line; an equal one never does.

**Content, in fixed order:**
1. *What changed since the last release* (always first on the page, §2.2).
2. *Where things are*: the navigation tree (`surface-contract.ts:430-450`), filtered.
3. *Per record type*: what it is (label, declared help); its lifecycle as a sentence
   ("Draft → Approved → Closed"); for each state, which buttons this role has there. Fields
   are listed with required flags and declared help.
4. *Tasks*: one task per operation the role can run. Steps are: open screen → (fill inputs in
   declared order) → press button → expected result (target state or record). Confirmation and
   approval needs come from the operation declaration (`schemas.ts:2907`) and become a
   "someone must approve" step.
5. *Workflows and documents* the role triggers or receives (`schemas.ts:3734`, `:3521`).

**Stable ids** — amendment 3, a frozen decision. `step:<subject canonical id>/<kind>[/<input id>]`,
at most 240 code units, `kind` from a closed list (`open`, `input`, `press`, `approve`, `result`,
`state`). The role is a filter, never part of the id: one task has one id for a person with two
roles, and a renamed role orphans nothing. From S4 on the id is persisted identity (attempts store
it; S5 cites it), so the grammar and the limit are frozen in S1 and a change is a new
`GUIDE_RENDERER_VERSION` plus a stated migration of stored ids. Ids are never ordinals. A renamed
button keeps its id because the label is not in the id. A missing id fails generation; it is never
synthesised.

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
release. Two role-only sentences are added: "You can now …" and "You can no longer …", from the
difference of `roleCapabilities` across the two releases. A first release says "This is the
first release." Rollback reads the same way, because the predecessor in the lineage is used
(`packages/customization/src/candidate.ts:218` supports reverse).

**Who sees which guide** (C2). A person sees the guide of a role they hold; a person holding the
staff-manage grant (`manageStaff`, `schemas.ts:3767`) sees every role's guide; and a person whose
own live application grants contain the role's application grants sees it (it can show nothing
the person's own screens do not already show; this is also what lets the local demo identity read
the guides). Anything else is refused with one sentence. Reading a guide reveals schema (labels,
fields), never records.

## 3. Building block 2 — the practice company (S3a, S3b)

The practice company is split at a user-visible boundary (amendment 6): **S3a** — it exists,
the Practice switch works, every fence and refusal holds, the company is empty; **S3b** — sample
records and Reset. Each is Critical and carries at most one migration. Neither starts before
the open item in §3.6 is closed.

### 3.1 Shape (S3a)

A **practice company** is an ordinary `legal_entity` record created through
`legal_entity_create`, plus one platform row `platform.practice_companies(tenant_id,
environment_id, legal_entity_id, generation, seeded_profile, number_series_prefix, retired_at)`.
That row is a platform table, outside the mount chain; `builder.ts` is untouched. S3a verifies
and cites what creating a company provisions (period-lock rows, books, the default flag) and
the real `legal_entity_create` declaration.

**Memberships are a permissions change** (amendment 10). Enabling Practice is **one recorded
owner decision through the staff decision path** (`0118:67-107`; the runtime cannot insert
memberships, `0118:11-12`). It grants each person a membership scoped to the practice company:
- with **one** role version they already hold — a multi-role person chooses among the roles
  they hold, and practises with that one; never a union;
- the practice membership is revoked in the same transaction as the person's last live real
  membership, so an ex-employee has no practice access;
- when a staff decision moves a person to a new role version, their practice membership moves
  in the same decision.
Control C12: a person with no live real membership cannot enter Practice.

### 3.2 The fence is one invariant (amendment 7, Critical)

Stated as an invariant with one test, not as a list of patched readers:
- (a) a practice company is **never** in an allowed-company result outside Practice, including
  for a tenant-wide grant;
- (b) in Practice the allowed-company result is the practice company **only**;
- (c) a request's claim to be in Practice is checked **on the server** against the person's
  practice membership on every request; the claim alone is never authority;
- (d) one conformance test walks every registered query and platform reader and fails for any
  that returns a practice company's row outside Practice (C3).
Company scope is applied in several files today (`company-scoped-membership.md`). Before
writing code, S3a states where the allowed-company list is produced and whether one place can
carry (a) and (b); if it cannot, the note is amended before S3a builds.

### 3.3 What practice never shares with the real company

1. **Document numbers** (amendment 8). Numbering is tenant-wide by default
   (`schemas.ts:3140-3145`), so practice records would use up real numbers. Practice draws from
   its own series, marked by the row's `number_series_prefix` ("PRACTICE-"). Control C13: after
   practice creates and issues documents, the next real number is unchanged.
2. **Figures keyed on shared records** (amendment 9). Named readers (C4): customer credit, which
   sums across companies under a tenant-wide grant (`company-scoped-membership.md:13`) — one
   discriminating red for the credit figure. S3a confirms or rules out, each in one line: open
   items, item availability, dashboards and metric cards, global search, related-record lists,
   approval worklists, notifications, the agent business map.
3. **Tenant-shared types** (amendment 12, ruling of the read): writes to `tenantShared` types
   (`schemas.ts:3214`) are refused in Practice with one sentence ("Practice can't change shared
   records — Items are shared with your real company"); reads are allowed; practice seed data
   never creates shared rows. The guide marks such tasks "not available in Practice", S4 builds
   no exercise for them, and a tenant with no shared records yet has an almost empty practice.
4. **Outside effects.** Connectors (ADR-0080), communications (ADR-0088), card payments and
   e-signing refuse for a practice company before any external call. Seed contacts use reserved
   `example.com` addresses (C5).
5. **No crossing.** A link from a practice record to a real company's entity-owned record is
   refused with one sentence; S3a verifies the existing link writers refuse it and adds the
   refusal where not (C6).
6. **Postings stay in the company.** The posting kernel is unchanged; a test asserts real
   balances are unchanged after a practice receipt and sale (C7).
7. **Automatic permissions** — see §3.1: practice grants exist only by an owner decision.

### 3.4 Workflows, routines, approvals (amendment 11)

Workflows, AI routines, scheduled triggers and approval queues **run inside Practice** (they
are part of what is learned). Their outside effects are refused by §3.3 item 4. Their approval
items show only in Practice. AI-EMPLOYEE unattended runs never select a practice company.
Practice sessions, records and conversations are excluded from AI-EMPLOYEE usage capture, the
weekly learning run, the ADR-0091 analysis workspace and AI memory (C14: a practice action
produces no usage row and no memory).

### 3.5 Samples and reset without deleting (S3b, amendment 13)

Hard delete is banned (`architecture-boundaries.ts:437-455`). **Reset** retires the current
practice company (archive + `retired_at`), creates generation *n+1* through
`legal_entity_create`, and seeds it again through the operation gateway. The existing seed has
fixed record ids, fixed idempotency keys, a demo identity and the default company
(`composition-root.ts:654-664`); S3b generalises it: a company parameter, ids and keys derived
from `(practice company, generation)`, and a named service principal. Samples: one per record
type **whose create operation can be satisfied from declared required fields**; the rest are
listed as "no sample", never a failure. **Who may reset is an owner setting** (Recommended:
people holding staff-manage; the owner may open it to all), warned that a reset ends everyone's
practice work. At most 20 resets a day per tenant, counted on the database clock; tests inject a
clock. Old generations are invisible and never re-entered.

### 3.6 Open before S3a builds

The lane lists the tenant-shared record types on main into this note (amendment 12; the read
could not). If the list holds core master data a new user must learn to create (customers,
items or the like), the fork goes to the owner as STOP (d) before building, because those tasks
could not be practised; otherwise it proceeds.

## 4. Building block 3 — checked exercises (S4)

An exercise is generated from a guide task: `{exerciseId = step id, goal sentence, check}`. A
check is a **closed predicate over stored facts** in the practice company, for example:
`exists record of <entity> created by the learner after <attempt start> with state = <state>
and count(<line relation>) = 2`. The learner's word never counts (shape as
`test/agent/tasks.ts:57-68`).

**The reader** (amendment 16). The semantic query gateway serves registered queries only. S4
names, per predicate kind, the registered query or the named platform reader that answers it,
and that reader must exist for every record type an exercise covers. If a generic reader is
needed, it is built in S4, read under the learner's own session in the practice company only
(C8), and inside S4's Critical read.

**Attempts** are stored in `platform.learning_attempts(tenant, environment, principal,
practice_company_id, practice_generation, exercise_id, release_root, started_at, passed_at,
evidence_digest)` — a migration, Critical. An attempt belongs to one practice generation and
shows as "reset" after a reset, never checked against a newer generation (amendment 14). Pass
time uses the database clock; timing tests inject a clock. A check whose subject left the
release shows "retired with release …", never a silent pass. The evidence digest holds ids and
counts, never field values.

**Privacy of training results** (amendment 15; orchestrator ruling: an owner setting with a
Recommended preset). Training results are personal data.
- *Who reads* (setting `learn.results.readers`). Recommended: the person, their manager (a holder
  of staff-manage in a company where the person has a membership) and the owner. Enforced **in the
  database**, not by a tenant-wide policy plus application code; S4 confirms the mechanism (a
  trusted principal in SQL) and, if none exists, adds it inside its Critical read. Control C15:
  reading another person's attempts outside the setting is refused.
- *Retention* (setting `learn.results.retention`). Recommended: kept while the person is staff;
  removed with their other personal data. Rows are append-only for the learner; removal runs only
  through the platform's personal-data path (no runtime DELETE grant), which reconciles
  "append-only" with removal.
- *Purpose.* Shown to staff: "Training results show what you practised; they are not used for
  performance evaluation" (plan `:3166-3173`). No manager dashboard in LEARN-1; when one is built
  it comes under AI-EMPLOYEE's usage-capture settings and staff notice.

## 5. Building block 4 — the optional AI layer (S5a, S5b)

The AI reuses AI-EMPLOYEE's blocks; LEARN builds none of its own (orchestrator ruling).

**No sixth tool** (amendment 17). The guide is a registered read-only query under `erp_query`
and catalog entries for `erp_discover`. The five-tool gate (`architecture-boundaries.ts:566-586`)
and ADR-0009 stay untouched. The citation check applies to **every turn in which the guide query
was read**; the model does not decide what a "training question" is. An answer citing no
returned step is replaced by "I couldn't find that in your guide" plus the three nearest tasks
(C10). Beside "show me": "try it in Practice" and "do it for me" (hands the task to the existing
plan-and-confirm path).

**One settings store** (amendment 18). LEARN's settings are keys in AI-EMPLOYEE's
`platform.ai_settings`, edited by the same owner-only permission (`ai.settings.manage`) and
screen. Dependency: AI-EMPLOYEE S1 (table) and S6 (screen); if LEARN S5a lands first it creates
the table to AI-EMPLOYEE's shape and says so. Each key has a warning line and a Recommended value:
AI for training on/off (Recommended: on); model and effort (Recommended: today's routing,
`anthropic-model.ts:25-46`; env overrides still win in development); answer strictness
(Recommended: cited steps only); who publishes rewrites (Recommended: a person approves; AI
publishing uses AI-EMPLOYEE's per-kind opt-in and maker-checker); spend cap (read the setting,
not the USD 1.50 constant).

**One approval path** (amendment 19). Plain-language text is a Customize member, approved,
activated and rolled back on the existing path (digest binding, passkey proof in signed-in mode,
the named approver permission). Each approved passage binds to the digest of **the task it
restates**, not the whole guide: an unrelated release change sends back only the passages whose
task changed. Because the text rides in the release, the task digest is computed **without** the
plain-language text, and activating a rewrite is not shown under "What changed" as a change to
the app. Release labels and help text entering the rewrite prompt are data, not instructions.
The validator refuses a draft that names an id not in the guide, drops or reorders a step, or
has a sentence with no step reference (C9).

**Tier, scope, evals** (amendment 20). S5a: settings + "how do I" (no drafts table). S5b:
rewrite + approval — **Critical**. The assistant is LOCAL_DEMO only today
(`composition-root.ts:231-233`), so S5 is demo-only until sign-in closes. Evals use the shared
customised-tenant fixture AI-EMPLOYEE §8 defines (cited step ids, refusal for a step a role lacks,
refusal for an invented button, a customised field named correctly); no per-business-shape cases.
Practice data stays out of AI learning and memory (§3.4, C14).

## 6. Slices (ordered by what the owner hits first)

| Slice | What the owner sees | Size | Tier | Migration | Depends on | Parallel with |
| --- | --- | --- | --- | --- | --- | --- |
| S1 Guide page + what changed | `/?guide=<role>`: "What changed" first, steps per role, digest footer | L | **Critical** (reads permission data: grants, memberships; C1, C2) | none | — | S3a |
| S2 Tours on real buttons | "Show me" highlights the real nav link, button and field, step by step | M | Standard (renderer attributes) | none | S1 | S3a, S5a |
| S3a Practice company + fences | Owner enables Practice; header switch; empty practice company; every refusal | L | **Critical** | yes (`practice_companies`) | §3.6 closed | S1, S2 |
| S3b Samples + reset | Sample records; Reset (setting) | M | **Critical** | at most one | S3a | S2 |
| S4 Checked exercises | Exercise list on the guide; "Passed" once stored facts match | M | **Critical** | yes (`learning_attempts`) | S1, S3b | S5a |
| S5a AI settings + "how do I" | Owner settings (Recommended), cited answers, show me / try it / do it | M | Standard unless it creates `ai_settings` (then **Critical**) | only if AI-EMPLOYEE S1 has not landed | S1 (S2 for show me), AI-EMPLOYEE S1 | S4 |
| S5b Rewrite + approval | Plain-language draft approved on the Customize path | M | **Critical** | none if the Customize path carries it | S5a | — |

S1 is Critical because it reads permission data (grants and memberships). S2 adds
`data-surface-id`, `data-action-id` (= operation or composition action id) and `data-nav-id` on
the elements themselves: buttons, nav links (`surface-runtime.ts:5361`) and the page grid
(`:3662`). A conformance test requires one on every command button
(`component-registry.ts:1990`, `:2656`; `surface-composition.ts:1646-1647`). **A tour highlights
and never clicks or submits** (amendment 5). The tour runner is one small client script under the
page's existing CSP: an inline script admitted by its `sha256` hash, exactly as
`SURFACE_CLIENT_CSP_HASH` and `ASSISTANT_PANEL_CSP_HASH` are (`apps/web/src/app-server.ts:247`);
no new origin, no `unsafe-inline`. It reads step anchors from the guide JSON and never makes up
selectors; tour state (step index) lives in the link (`&tour=<task>&step=<n>`), so a tour resumes
from the link and is skipped by leaving it. Once S3 exists, "show me" for a writing task opens in
Practice by default. S2 and S3a both edit `surface-runtime.ts` and `component-registry.ts`:
expect merge conflicts, not a dependency collision. Migrations are renumbered at merge in build
mode (AGENTS.md §3).

## 7. Controls (silent-harm claims only)

| # | Mutation that must go red | Harm | Slice |
| --- | --- | --- | --- |
| C1a | `roleCapabilities` grants or version diverge from `staff_role_catalog` for the same release | guide shows steps a role lacks / hides grants | S1 |
| C1b | guide answer differs from `operationRoleNarrowing` for some (role, operation) | narrowed role shown a step it cannot run | S1 |
| C1c | held role version ≠ live, and the page does not say so | person follows steps they cannot do | S1 |
| C2 | guide endpoint skips the caller's role check | schema of other roles' areas disclosed | S1 |
| C3 | an allowed-company result outside Practice includes a practice company | practice data in real lists | S3a |
| C4 | customer credit (and each confirmed reader) counts practice records | wrong amounts in real figures | S3a |
| C5 | connector call not refused for a practice company | real customer emailed or charged | S3a |
| C6 | practice record links to a real entity-owned record | crossed company boundary | S3a |
| C7 | real-company stock or ledger balance changes after practice posting | wrong quantity or amount | S3a |
| C7b | write to a `tenantShared` type allowed in Practice | real shared record changed | S3a |
| C12 | a person with no live real membership enters Practice | ex-employee keeps access | S3a |
| C13 | next real document number moves after practice issues | real number series consumed | S3a |
| C14 | a practice action produces a usage row or AI memory | AI learns from made-up data | S3a / S5a |
| C8 | exercise check reads without the learner's grants, or outside the practice company | crossed boundary / false pass | S4 |
| C15 | another person's attempts read outside the readers setting | personal data disclosed | S4 |
| C9 | rewrite validator accepts an unknown id or a dropped step | AI invents steps | S5b |
| C10 | "how do I" answer shown with uncited steps after the guide query was read | AI invents steps | S5a |
| C11 | same release + role + version gives different bytes (two runs, two processes) | guide not reproducible | S1 |

## 8. Decided here (orchestrator rulings) and owed

- The guide is computed, not stored. Its digest key is `(releaseRoot, roleKey, locale, version)`.
- Step id grammar `step:<subject id>/<kind>[/<input id>]`, ≤ 240 code units, frozen in S1.
- Practice is a real company plus a platform row, enabled by one owner decision; split S3a/S3b;
  never shares document numbers, credit figures or automatic permissions with the real company.
  Writes to tenant-shared types are refused in Practice (subject to §3.6).
- Reset = retire and re-create (no delete), capped at 20 a day; who may reset is a setting.
- Training results: an owner setting with the Recommended preset (the person, their manager and
  the owner read them; kept while the person is staff, removed with their other personal data).
- The AI reuses AI-EMPLOYEE's five tools, `ai_settings` (Recommended preset) and the Customize
  approval path. No sixth tool; the five-tool gate stays as it is.
- Owed, not in LEARN-1: per-person progress dashboards for managers; locale translation of
  templates; video or screenshots; practice for platform-admin screens (Customize); guides for
  the customer portal; one shared capability projection for the business map and the guide
  (read D.8; S1 reuses `operationRoleNarrowing` so the two cannot drift on narrowing).

## Amendments applied

| # | Amendment (read §F) | Where in this note |
| --- | --- | --- |
| 1 | Split C1 into parity (before narrowing) and narrowing | §2 role filter; §7 C1a, C1b |
| 2 | Fields follow the record type's read; classified fields by label; required inputs stay | §2 role filter |
| 3 | Role out of the step id; grammar and length frozen in S1 | §2 stable ids; §8 |
| 4 | Held vs live role version, with a control; "What changed" first; three citations fixed | §2 held role version, content item 1; §1 rows; C1c |
| 5 | Tours highlight, never click; Practice by default; CSP approach; conformance test kept | §6 notes |
| 6 | Split S3 into S3a and S3b | §3 intro; §6 |
| 7 | Fence as one invariant (a)-(d) with one test | §3.2; C3 |
| 8 | Practice document number series; control | §3.3 item 1; C13 |
| 9 | Name the readers of shared-record figures; credit red | §3.3 item 2; C4 |
| 10 | Practice memberships by owner decision; one role; revoked with last real; follows version | §3.1; C12 |
| 11 | Workflows, routines, scheduled triggers, approvals in Practice | §3.4 |
| 12 | Shared-type fork agreed, conditional on the list; guide and S4 marking | §3.3 item 3; §3.6 |
| 13 | Seed generalised; samples only where satisfiable; real `legal_entity_create`; reset setting; DB clock | §3.1; §3.5; §1 row |
| 14 | Attempts carry the practice generation | §4 attempts |
| 15 | Results privacy in the database; retention; purpose; control | §4 privacy; C15 |
| 16 | Name the reader for checks | §4 the reader |
| 17 | No sixth tool; guide as a registered query; citation check per turn | §5; C10 |
| 18 | One settings store (`ai_settings`); strictness, publisher, spend cap settings; do it / try it | §5 settings |
| 19 | One approval path (Customize member), per-task digest binding | §5 approval |
| 20 | S5 Critical, split S5a/S5b, LOCAL_DEMO limit, shared eval fixture, practice out of AI learning | §5 tier; §3.4; §6; C14 |
