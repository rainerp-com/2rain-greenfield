VERDICT: BUILD WITH AMENDMENTS (1-20 below). S1 and S2 can start once amendments 1-5 are applied; S3, S4 and S5 must not start until their amendments are written into the note.

PLAIN-LANGUAGE SUMMARY (for the owner)
The idea is sound and built from general blocks: a guide per role made from the release, tours, a practice company, checked exercises, optional AI.
The guide and tours are ready to build with small fixes. The practice company is too big for one slice and has three gaps that could touch real data (real document numbers, real customer credit figures, automatic permissions).
The AI part adds a sixth AI tool, which a safety gate on main forbids, and builds its own settings and approval instead of sharing the AI-EMPLOYEE ones. Both must be changed to reuse what exists.
Training results per person are personal data; the design does not yet say who may see them or how long they are kept.

Read of: docs/design-notes/LEARN.md and docs/execution/packets/LEARN-1-DESIGN.md at origin/packet/LEARN-1-DESIGN 380c57b7; charter LEARN-1-charter.md; AGENTS.md and code at origin/main aae9fe1a; docs/design-notes/AI-EMPLOYEE.md at origin/packet/AI-EMPLOYEE-DESIGN 31869815.

====================================================================
A. CITATION SPOT-CHECK (50 references checked against origin/main aae9fe1a)
====================================================================
Correct (47). Five ranges were confirmed by an anchor line inside them, not read end to end: seed.ts:9-18, architecture-boundaries.ts:437-455, schemas.ts:100-107, business-map.ts:62-67 and :354-358, tools.ts:17-28.
- packages/customization/src/release-envelope.ts:14, :52
- packages/canonical-model/src/schemas.ts:100-107, :2907, :2933, :3214, :3262, :3330, :3734, :3767
- packages/domain/src/app/builder.ts:439-450 (the block runs to :453)
- packages/compiler/src/diff.ts:48; packages/compiler/src/protocol.ts:664
- packages/customization/src/render.ts:66
- db/migrations/0118_staff_company_memberships.sql:14-52, :51, :54-65
- packages/postgres-provider/src/current-policy.ts:576, :411, :674
- packages/compiler/src/storage.ts:448-455
- packages/postgres-provider/src/module-storage-materializer.ts:1826-1827, :1840-1866 (tenant + environment only; SELECT/INSERT/UPDATE, no DELETE)
- packages/postgres-provider/src/module-runtime-interpreter.ts:4261
- docs/execution/packets/company-scoped-membership.md:7
- packages/domain/src/app/seed.ts:482, :9-18; apps/api/src/composition-root.ts:649, :690-714
- packages/dev-tooling/src/architecture-boundaries.ts:437-455
- apps/api/src/assistant-endpoint.ts:37, :317-321
- packages/operations-agent/src/tools.ts:17-28; business-map.ts:62-67, :354-358, :451; anthropic-model.ts:14-16, :25-46
- packages/postgres-provider/src/customization-service.ts:2224-2233
- docs/execution/packets/UI-CUSTOM-1.md:5, :11-17, :19
- apps/web/src/component-registry.ts:669, :694, :1990 (`data-operation-id` is on the form, as the note says), :2094; apps/web/src/surface-runtime.ts:5361

Wrong or imprecise (3):
1. current-policy.ts:199 is cited as `authorize`. Line 199 is inside the policy-version read; `authorize` is at :206.
2. inventory/definition.ts:28 and :46-51 are cited for "company creation is an ordinary module operation legal_entity_create". Those lines are the legal_entity entity id and four field ids. The string `legal_entity_create` does not appear in that file (operation ids are generated). The operation probably exists (composition-root.ts:707 uses `legal_entity_update`), but the citation does not show it, and nothing cited shows what creating a company provisions (period-lock rows, books, default flag).
3. `candidate.ts:218` is cited with no package path. It is packages/customization/src/candidate.ts:218 and the claim (reverse direction supported) is right.

Facts on main the note misses (each drives an amendment):
- The agent tool profile must contain exactly five tools: architecture-boundaries.ts:566-586 (AUTH005_AGENT_TOOL), ids at protocol.ts:226-230. The note's "sixth tool erp_guide" fails this gate.
- The assistant is wired only in LOCAL_DEMO: composition-root.ts:231-233.
- Document numbers count tenant-wide by default: schemas.ts:3140-3145 ("every record of the tenant ... Only an issue-assigned number is counted per company").
- The runtime role cannot insert memberships or grants: 0118:11-12; memberships go through the staff decision path (0118:67-107).
- Role narrowing is per operation and decided in the TypeScript policy gateway (current-policy.ts:411); `staff_role_catalog` (0118:14-52) knows nothing about it.
- Permission actions are per record type only (create, read, update, archive, restore, transition; schemas.ts:2934-2941). I found no per-field read grant. Fields do carry a classification (`confidential`, `restricted`; packages/compiler/src/storage.ts:963-964).
- The demo seed runs under a fixed demo identity with fixed record ids and idempotency keys (composition-root.ts:654, :662-664) and writes to the default company.
- None of `data-action-id`, `data-surface-id`, `data-nav-id` occurs in component-registry.ts, surface-composition.ts or surface-runtime.ts (0 matches). The note's anchor gap is real.

Not verified by me: which record types are tenant-shared (no `companyOwnership` literal in the party, catalog or sales definitions; the classification is resolved in storage.ts:766-777); how company scope reaches each reader (company-scoped-membership.md lists 13 changed files, and component-registry.ts:1242 carries a company scope as a form parameter); whether SQL exposes a trusted principal the way it exposes tenant and environment; the web client-script policy for the tour runner; the note's remaining ~35 citations.

Charter check. Items 1 (deterministic guide per role, stable ids, reproducible bytes, regenerated per release, "what changed"), 3 (checks on stored facts) and 4 (AI on top, grounded, a person approves, eval cases) are all designed. Item 2 (practice company, seeded, resettable, never touching real data) is designed, but "never touching real data" is not yet true (amendments 8, 9, 11).
Charter dependencies. UI-CUSTOM-1 action slots are handled honestly (none exist; tours anchor to operations). "The in-app AI improvements from the AI review" is not tied to AI-EMPLOYEE's slices (amendment 18). rent_soft A39, the named reference, is not cited anywhere in the note.

====================================================================
B. SLICE BY SLICE: BUILDABLE AS WRITTEN?
====================================================================
S1 Guide page + what changed. BUILDABLE with amendments 1-4. Grounded: every input exists on main. Tier Standard is right (reads only, no Critical path). No migration, correct. Size M is optimistic for a generator over ten declared families plus a role-filtered diff plus a page; call it L. Parallel with S3: true.

S2 Tours. BUILDABLE with amendment 5. The anchor gap is real (verified above). Standard is right. Depends on S1: correct. "Parallel with S3" is true by AGENTS.md §3 (no mount chain), but both edit surface-runtime.ts and component-registry.ts; expect merge conflicts, not a dependency collision.

S3 Practice company. NOT buildable as written. It is one "L" slice holding: a platform table, automatic memberships for all staff (grant-writing SQL), a server-checked practice mode, fences in every cross-company reader, refusals in four outside-effect paths, a refusal in the write interpreter, a generalised seed, a sample generator for customised types, reset and a rate limit. Tier Critical is right. "Depends on nothing" is right. The missing pieces are amendments 6-13.

S4 Checked exercises. Buildable after S3 with amendments 14-16. Critical is right (migration). Depends on S1 and S3: correct. Parallel with S5: true.

S5 AI layer. NOT buildable as written: it breaks the five-tool gate, duplicates AI-EMPLOYEE settings and the Customize approval path, and labels itself "Standard" while adding an approval-bearing table. Amendments 17-20.

Order S1 -> S2 -> S3 -> S4 -> S5 is right for what the owner sees first. One migration per slice holds for S3, S4 and S5 as planned and still holds after the splits below.

====================================================================
C. OWNER RULES
====================================================================
- Building blocks, not one-off screens: MET for guide, tours, practice, exercises (nothing is module-specific). NOT MET in S5: a private settings block, a private approval table and a private tool where shared blocks exist or are designed.
- In-app AI maximally capable, prohibitions as owner settings with a Recommended preset: PARTLY. Only on/off switches and model choice are settings. "Grounded only in the guide" and "a person approves every rewrite" are hard-coded. They are the right Recommended values, but they must be settings.
- The AI proposes, a person saves: MET (rewrite drafts), but the approver's permission and proof are not named.
- Critical tier for money, bookings, permissions, signing, stock: MET for S3 and S4. S5 must be Critical too. S3's automatic memberships are a permissions change and are not called out as such.
- One migration per slice: MET.
- Never weaken a gate: NOT MET by the sixth tool (AUTH005). No other gate is touched.

====================================================================
D. OVERLAP WITH AI-EMPLOYEE (share, do not duplicate)
====================================================================
1. Settings. AI-EMPLOYEE §5 defines `platform.ai_settings` (versioned, owner-only, `ai.settings.manage`, screen in its S6, Recommended presets). LEARN §5 says "one settings block shared with the assistant" but plans no storage and lists no dependency. Two settings stores would result.
2. Tools. AI-EMPLOYEE §5.2 item 5 and §13 keep the five tools and say "no sixth tool"; §8 says discovery grows by catalog entries. LEARN adds `erp_guide`. Direct conflict.
3. Approval of AI text. AI-EMPLOYEE §7 already has: a person approves by default, per-kind owner opt-in for AI publishing, a maker-checker setting, and "help text" named as a Recommended publishable kind. LEARN builds `learning_guide_drafts` with its own approve step.
4. Spend cap. LEARN cites the USD 1.50 constant; AI-EMPLOYEE makes it a setting. LEARN must read the setting.
5. Learning from usage (AI-EMPLOYEE §9). Practice activity is not real usage. Nothing in either note keeps practice clicks, practice records and practice conversations out of usage capture, the weekly learning run, the ADR-0091 workspace and AI memory. Without that the AI will propose routines and fields from made-up training data.
6. Routines and workflows. AI-EMPLOYEE routines and existing workflows fire on record triggers. LEARN fence 3 stops connectors and messages but says nothing about workflows, routines and approval queues firing for practice records.
7. Eval tenant. AI-EMPLOYEE §8 defines an eval set on a customised tenant. LEARN §5 defines another one plus "one case for each of six business shapes", for which no fixtures exist on main. One shared customised-tenant fixture is enough.
8. Role filter. The business map (per person) and the guide (per role) both answer "what can this actor see and do". They should share one capability projection, or they will drift.

====================================================================
E. PERMISSIONS AND PRIVACY OF WHAT IS LEARNED
====================================================================
- `learning_attempts` is a per-person training record. RLS is tenant + environment only, so any runtime read in the tenant can return everyone's results. No reader, no retention and no purpose line are stated. AI-EMPLOYEE §9.1 and the plan (`:3166-3173`) require notice and "never for performance evaluation" for per-person staff data. Append-only with no delete also means a person's training record can never be removed.
- Guide visibility (own roles; `manageStaff` sees all) is sound. It discloses labels only. C2 covers it.
- The guide is computed from the live release's role definition, but a person holds a sealed role version (0118:54-65). The note does not say whether memberships follow a new role version when a release changes a role. If they can lag, the guide shows steps the person cannot do.
- Practice memberships: "each staff member is given a membership with their existing role version" does not say who authorises the grants, which role a person with different roles in two companies gets, or that the practice membership is revoked when the person's last real membership is. An ex-employee could keep practice access.
- Practice mode reads real tenant-shared records (whichever types those are; see amendment 12). That is acceptable (same grants), but a practice record linked to a real shared record feeds any cross-company figure keyed on that shared record.
- "Anyone can reset it": one person's reset destroys every colleague's practice work.

====================================================================
F. NUMBERED AMENDMENTS (apply to the note before the slice named builds)
====================================================================
S1
1. Split control C1 in two. (a) Parity: `roleCapabilities` before narrowing equals the `staff_role_catalog` grants for the same release. (b) Narrowing: for every (role, operation) pair the guide's answer equals `operationRoleNarrowing` (current-policy.ts:411). The catalog has no narrowings, so "identical grant sets including narrowings" cannot be tested as written.
2. Remove "fields appear only if the role can read them" or ground it. I found no per-field grant on main. State the real rule: fields follow the record type's read grant. The lane confirms how classified fields (storage.ts:963-964) are treated; a required input must stay in the step list by label even when its values are withheld, or the steps will be wrong.
3. Take the role key out of the step id (`step:<subject id>/<kind>[/<input id>]`); role is a filter, not identity. S4 stores this id and S5 cites it, so from S4 on it is persisted identity: freeze the grammar and a length limit in S1, and state it as a decision. With the role inside, one task has two ids for a person with two roles and a renamed role orphans stored results.
4. State how a person's held (sealed) role version relates to the live release's role. If they can differ, the guide for "my role" is computed for the held version, or the page says the role is pending an update. Add a control. Also fix the cosmetic contradiction in §2 (item 5 "first on the page") and correct the three citations in section A.

S2
5. A tour highlights and never clicks or submits. Once S3 exists, "show me" for a writing task opens in Practice by default. State the client-script approach against the web app's existing script policy (not verified in this read). Keep the conformance test (every command button carries `data-action-id`).

S3
6. Split at a user-visible boundary. S3a: practice company exists, Practice switch, all fences and refusals, empty company. S3b: sample records and Reset. Each Critical, at most one migration each.
7. State the fence as an invariant with one test, not as a list of patched readers. (a) A practice company is never in an allowed-company result outside Practice, including for a tenant-wide grant. (b) In Practice the allowed-company result is the practice company only. (c) A request's claim to be in Practice is checked on the server against the person's practice membership every time; the claim alone is never authority. (d) One conformance test walks every registered query and reader and fails for any that returns a practice company's row outside Practice. Company scope is applied in several files today (company-scoped-membership.md), so the lane first states where the allowed-company list is produced and whether one place can carry (a) and (b).
8. Document numbers. Numbering is tenant-wide by default (schemas.ts:3140-3145), so practice records would use up real document numbers. Practice must draw from its own series or a marked prefix. New control: after practice creates and issues, the next real number is unchanged.
9. Figures keyed on shared records. Name the readers explicitly in C4. Verified: customer credit, which sums across companies under a tenant-wide grant (company-scoped-membership.md:13). Candidates the lane must confirm or rule out: open items, item availability, dashboards and metric cards, global search, related-record lists, approval worklists, notifications. One discriminating red for the credit figure.
10. Practice memberships are a permissions change. Enabling Practice is one recorded owner decision through the staff decision path (the runtime cannot insert memberships, 0118:11-12). State: which role a multi-role person practises with (they choose among roles they hold; never a union), that a practice membership is revoked with the person's last real membership, and how it follows a new role version. Control: a person with no live real membership cannot enter Practice.
11. Workflows, AI routines, scheduled triggers and approval queues: decide and write down. Recommended: they run inside Practice (they are part of what is learned), their outside effects are refused by fence 3, their approval items show only in Practice, and AI-EMPLOYEE unattended runs never select a practice company.
12. Tenant-shared fork, ruling of this read: AGREE with "refuse writes to shared types in Practice", on one condition. Before S3a builds, the lane lists the shared record types on main and puts the list in the note (I could not produce it in this read). If the list contains core master data that a new user must learn to create (customers, items or the like), the fork goes to the owner as STOP (d) before building, because those tasks could then not be practised at all. Otherwise it proceeds without the owner. Either way: the guide marks tasks on shared types "not available in Practice", S4 builds no exercise for them, and the note says that a tenant with no shared records yet has an almost empty practice.
13. S3b grounding. The existing seed has fixed record ids, fixed idempotency keys, a demo identity and the default company (composition-root.ts:654-664); state the generalisation (company parameter, ids and keys derived from the practice generation, a named service principal). Limit "one sample per record type" to types whose create operation can be satisfied from declared required fields; list the rest as "no sample" instead of failing. Verify what creating a company provisions and cite the real `legal_entity_create` declaration. Reset: who may reset is a setting (Recommended: people with `manageStaff`; the owner may open it to all); the daily limit uses the database clock with an injected clock in tests.

S4
14. Add `practice_generation` (or the practice company id) to `learning_attempts`; an attempt belongs to one generation and is shown as "reset" after a reset, never checked against a newer one.
15. Privacy. A person reads only their own attempts, and that is enforced in the database, not by a tenant-wide policy plus application code. The lane confirms the mechanism (I saw trusted tenant and environment functions in SQL, not a trusted principal). New control: reading another person's attempts. No manager view in LEARN-1; when one is built it comes under AI-EMPLOYEE's usage-capture settings and staff notice ("not for performance evaluation"). State retention (Recommended preset: per-person rows aggregated after a stated period) and reconcile it with "append-only, no delete". The evidence digest holds ids and counts, never field values.
16. Name the reader for the check. "Created by the learner after attempt start, in state X, with N lines" must map to a registered query or a named platform reader that exists for every record type; the semantic query gateway serves registered queries only. If a new generic reader is needed, it is part of S4's size and its Critical read.

S5
17. No sixth tool. Expose the guide as a registered read-only query under `erp_query` and as catalog entries for `erp_discover`. The five-tool gate (architecture-boundaries.ts:566-586) and ADR-0009 stay untouched. The citation check then applies to every turn in which the guide query was read; the model does not decide whether a question is a "training question".
18. One settings store. LEARN's settings are keys in AI-EMPLOYEE's `platform.ai_settings`, edited by the same owner-only permission and screen. State the dependency (AI-EMPLOYEE S1 for the table, S6 for the screen); if LEARN S5 lands first it creates that table to AI-EMPLOYEE's shape and says so. Add as settings, each with a warning line and a Recommended preset: answer strictness (Recommended: cited steps only), who publishes rewrites (Recommended: a person approves; AI publishing uses AI-EMPLOYEE's per-kind opt-in and maker-checker setting), spend cap (read the setting, not the constant). Add "do it for me" (hands the task to the existing plan and confirm path) and "try it in Practice" beside "show me".
19. One approval path. Carry plain-language text as a Customize member approved, activated and rolled back on the existing path (digest binding, passkey proof in signed-in mode, named approver permission), or state in the note why that cannot work and name the approver permission and proof for the separate table. Bind each approved passage to the digest of the task it restates, not to the whole guide digest; as written, any unrelated release change sends every approved text back for re-approval. If the text rides in the release, the task digest must be computed without the plain-language text (otherwise approving a rewrite changes the thing it is bound to), and activating a rewrite must not appear under "What changed" as a change to the app. Release labels and help text entering the rewrite prompt are data, not instructions.
20. Tier and scope. S5 is Critical (approval-bearing table under db/migrations). Split: S5a settings + "how do I" (no drafts table), S5b rewrite + approval. State that the assistant is LOCAL_DEMO only today (composition-root.ts:231-233), so S5 is demo-only until sign-in closes. Replace "one eval case for each of six business shapes" with cases on the shared customised-tenant fixture AI-EMPLOYEE §8 defines. Add to both notes: practice sessions, practice records and practice conversations are excluded from usage capture, the learning run, the analysis workspace and AI memory (new control: a practice action produces no usage row and no memory).

====================================================================
G. OVER-BUILT / MISSING, IN ONE LINE EACH
====================================================================
Over-built: a private tool, settings block and approval table in S5; six-business-shape evals with no fixtures; sample generation promised for every customised type.
Missing: document-number isolation; credit and other shared-record figures; who authorises practice memberships and when they end; workflows and routines in Practice; privacy, reader and retention of training results; practice data kept out of AI learning and memory; the LOCAL_DEMO limit; a look at the charter's stated reference (rent_soft A39).
Sound as written: the pure, reproducible guide function and C11; reuse of the release diff and its sentence builders; computed-not-stored guide keyed by release root; reset by retire-and-recreate; checks on stored facts, never on typed answers; a rewrite shown only while its source is unchanged.

## Orchestrator ruling (2026-12-11)

BUILD WITH AMENDMENTS: apply all 20 to the note. S1 (role guide) and S2 (tours) build after amendments 1-5.
S3-S5 wait until their amendments are written into the note. Owner questions answered by standing rules:
- AI: no sixth AI tool and no separate settings or approval; LEARN's AI reuses the AI-EMPLOYEE tools, settings
  (ai_settings, Recommended preset) and approval path. The gate on main stays as it is.
- Practice company: split into slices; never shares real document numbers, real credit figures or automatic
  permissions with the real company.
- Training results are personal data: an owner setting with a Recommended preset (the person and their manager
  or owner see them; kept while the person is staff, removed with their other personal data).
