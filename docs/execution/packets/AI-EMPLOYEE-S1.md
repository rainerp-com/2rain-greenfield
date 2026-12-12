# AI-EMPLOYEE-S1 — An AI employee account that acts across all operations (owner settings, off switch, attribution)

Status: BUILT
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/49019193852

Tier Critical (migration `0153`, identity, permissions, RLS/grant SQL). Design `docs/design-notes/AI-EMPLOYEE.md` §14 S1
(`packet/AI-EMPLOYEE-DESIGN`, capability-first amendment). Base `origin/main` `1df3313b4` (merged at `25b9e99cb`, then after TRAIN-2..8; migration renumbered to 0153). Five tools
kept. Demo-only until sign-in closes. PR #265. Review: `docs/execution/reviews/AI-EMPLOYEE-S1-review.md` (FIX 7, ruled in S1).

## Claims

1. `ai_employee_accounts`: own principal, never a staff account (trigger both ways; no passkey, invitation or recovery path).
   Owner decisions are immutable rows of `ai_employee_decisions`; role assignment is its own decision kind (any role, tenant-wide
   or per company), never the staff-account flow.
2. Owner-only, AI never: every decision function calls `ai_require_owner` (staff owner, or `ai_employee_manage` tenant-wide; a
   person is proved by exclusion: not an AI employee, not a workflow automation). The demo grants the permission to the Manager.
3. Kind-keyed bars: no policy row is written while the trusted principal is an AI; an AI never decides a record-move approval,
   a workflow approval or a workflow retry, and never holds staff decision authority (0055 function re-created with the bar).
   What an AI submits for approval is requested by the issuance's person (host sets `north_star.ai_issuance_id`).
4. Issuance and off switch in SQL: issued only to a person with a membership covering the company, never for a stopped or retired
   AI; `ai_employee_may_act` on every policy decision; the trust trigger refuses an accepted write once stopped, retired or the
   issuance ended, holding the account `FOR SHARE` so a stop waits for a write in flight.
5. Attribution: an AI write is `AGENT` (the AI), initiating human and delegator = the person, delegation = the issuance, approving
   human = the person only after their yes. No trust row or change document, of any kind, names an AI as its person or records
   it as non-AGENT. The company check applies when the write's policy inputs carry `legalEntityId`; writes with `'{}'` (booking
   evidence) are company-bound by the policy gateway only. AGENT rows of principals that are not AI employees keep their rules.
6. Authority = live role(AI) ∩ live grants(person), every scoped company = the issuance's; a decision with no company scope needs
   both to hold the grant tenant-wide. Read live (never a snapshot memo).
7. Settings: versioned `ai_settings` per AI or environment default, owner-only; seeded default = §5.1 Default column;
   `ai_settings_recommended()` = Recommended preset. A plan asks when ANY class it touches is set to ask. Classed today: read,
   reversible edit, create/update, bulk, delete/retire, money-moving, outward send. Customize, permissions and sign-for-business are
   stored and seeded "ask" but no S1 action reaches them (Customize from the panel is a draft as the person); enforced from S7/S11.
   `ai_employees()` and `ai_settings_effective()` are readable by any principal in the tenant, an AI included: intended.
8. Assistant panel: "Who does the work" offers active AI employees; a failed issuance end is logged.

## Controls

`test/evidence/AI-EMPLOYEE-S1.expected-red.json`, 18 entries (CLASSIFIED main 931 → 946): own settings, no policy write, never a
person, names the person, off switch (issuance, write), tenant isolation, intersection, settings decide asking; fix round:
requester is the person, no staff decision authority, no retry decider, no approval decider, mixed plan asks, never anyone's
person, stop waits for a write, issuance company, ended issuance. Local run on `0cc1bc7a8` (local
PostgreSQL 16): `expected-red: OK (18 expected red(s) reproduced and restored)`.

## Gates

- `test/postgres/ai-employee.test.ts` (10 tests), shard postgres-68 (150 s; moved as main filled 73 and 64). Full runs: 48609704439 Prettier (fixed); 48631233504 snapshot overload order (evidence 48645415573 diff applied); 48653675377
  shard 3 only (non-AI AGENT row; trigger scoped in `ae824192d`); 48682741566/48702624132 only the two known flakes (composed
  300 s, unit compile limit), green on re-run. Fix round merged a parallel push (`4db7579b6`) in `71e4ed891`.
- 48713567330: red only on the secret scan of `packet/INT-1b` (`40ee14f1`, synthetic fixtures); the orchestrator listed
  them in `.gitleaksignore` (main `f94f9fa14`), merged in `97addbec9`. **Run 48732627037 green on `97addbec9`**; MERGE read; 0142 at `d8fed388c`: run 48905116418 green; 0149 (after TRAIN-4..7) at `f172a2b10`: run 48931395817 green; 0153 (after TRAIN-8) at `7bbf1fc83`: run 49019193852 green.
- Local: tsc, prettier, eslint, quality steps; test:architecture 362/368 (6 Docker matrix-lease tests need Docker); agent tests;
  trust-substrate; snapshot from local PostgreSQL 16 with CI's overload order kept.

## Test it yourself

1. `corepack pnpm dev`; note the URL. `node scripts/dev/ai-employee.mjs <url> create Rae` (prints its id).
2. `node scripts/dev/ai-employee.mjs <url> role <id> local-demo-full-release`.
3. As Buyer, open the assistant and choose "Rae (AI employee)". "Order 1 Notebook from Cascade": Rae creates the draft order and
   line without asking. Ask for a customer payment: it asks first.
4. `node scripts/dev/ai-employee.mjs <url> preset <id> recommended`: bulk and archive now ask too.
5. `node scripts/dev/ai-employee.mjs <url> stop <id>`; ask Rae again: it cannot work now; nothing is written.

## Decisions

- Seeded settings = §5.1 Default column; Recommended preset is one admin call. ADR stays Proposed; the charter is the owner's go.
- Money = tier o1 and any operation the host cannot class; outward = capability ids naming communications/email/SMS/message/send
  (none exist yet); bulk = more than 10 writes in one plan.
- In S1 an AI writes no policy rows at all (S7's per-kind opt-in may lift it for others, never itself).
- Off switch: `stopped` (resumable) and `retired` (final). `runWithUndo` without Undo runs.
- SQL capability writers check the AI's own role; the person intersection is host-side; off switch and attribution are SQL.
- Owner admin is a JSON action on the assistant endpoint plus `scripts/dev/ai-employee.mjs`; the screen is S6.

## Deferred

- Stale issuances on restart (S2). Chat "full role" setting (S6). Unattended work (S3/S4). A guard keeping a later
  workflow definition from naming an AI principal (disjointness is checked when the AI is created).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"AI-EMPLOYEE-S1","base":"7e2e4c574c275816c0878add7f39bf2ef3ecfcc9","head":"7bbf1fc83285760012852812aec945131d304445","changedPaths":["apps/api/src/assistant-endpoint.ts","apps/api/src/composition-root.ts","apps/web/src/assistant-panel.ts","db/migrations/0153_ai_employee_accounts.sql","db/schema.snapshot.json","docs/execution/packets/AI-EMPLOYEE-S1.md","docs/execution/reviews/AI-EMPLOYEE-S1-confirm.md","docs/execution/reviews/AI-EMPLOYEE-S1-review.md","packages/operations-agent/src/index.ts","packages/operations-agent/src/risk.ts","packages/operations-agent/src/session.ts","packages/postgres-provider/src/ai-employees.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/current-policy.ts","packages/postgres-provider/src/request-context.ts","packages/postgres-provider/src/serving-gateways.ts","packages/runtime/src/request-context.ts","scripts/dev/ai-employee.mjs","test/agent/assistant-endpoint.test.ts","test/agent/business-map.test.ts","test/architecture/expected-red-live-target.test.ts","test/architecture/tenant-completeness.manifest.json","test/evidence/AI-EMPLOYEE-S1.expected-red.json","test/evidence/auth.expected-red.json","test/postgres/ai-employee.test.ts"],"symbols":[{"path":"packages/postgres-provider/src/ai-employees.ts","name":"createAiEmployeeDirectory"},{"path":"packages/operations-agent/src/risk.ts","name":"settingsRunPlan"},{"path":"packages/runtime/src/request-context.ts","name":"agentDelegationOf"}]}
```
