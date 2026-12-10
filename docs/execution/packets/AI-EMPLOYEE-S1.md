# AI-EMPLOYEE-S1 — An AI employee account that acts across all operations (owner settings, off switch, attribution)

Status: CI RUNNING
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48673110663

Tier Critical (migration `0138`, identity, permissions, RLS/grant SQL). Design `docs/design-notes/AI-EMPLOYEE.md` §14 slice S1 on
`packet/AI-EMPLOYEE-DESIGN` (capability-first amendment; read `e13475b9b`). Base `origin/main` `1875077f`. Five tools kept; no new
tool. Demo-only until sign-in closes (the panel is LOCAL_DEMO only). PR #265.

## Claims

1. `platform.ai_employee_accounts`: an AI employee is its own principal, never a staff account (trigger both ways; no passkey,
   invitation or recovery path). Owner decisions are rows of `ai_employee_decisions` (`create`, `assignRole`, `revokeRole`, `stop`,
   `resume`, `retire`, `settings`), immutable. Role assignment is its own decision kind: an owner assigns any role, tenant-wide or
   per company (`platform.ai_employee_assign_role`), never through the staff-account flow.
2. Owner-only, AI never: every decision function calls `ai_require_owner` (a person: staff owner, or the new
   `northstar.runtime:permission.ai_employee_manage` tenant-wide; refused for any AI employee whatever role it holds, and for
   workflow automations). The local demo grants the permission to the Manager only.
3. Kind-keyed bars: no policy row (membership, role, grant) is written while the trusted principal is an AI employee; an AI
   employee never decides a record-move or workflow approval (`decided_by`).
4. Issuance and off switch in SQL: `ai_employee_issue` opens the AI employee for the asking person in one company (person with a
   membership covering it; never for a stopped or retired AI). `ai_employee_may_act` is asked on every policy decision. The trust
   trigger refuses an accepted write (`SUCCEEDED`) once the AI is stopped, retired, or the issuance ended, in the write's transaction.
5. Attribution: an AI write is `AGENT` (the AI), channel `AGENT`, initiating human and delegator = the person, delegation = the
   issuance, approving human = the person only when they said yes; SQL refuses any other shape and refuses recording an AI
   employee as anything but `AGENT`, and refuses a write into a company other than the issuance's.
6. Authority = live role(AI) ∩ live grants(person) ∩ the issuance's company, read live on every decision (never from a snapshot).
7. Settings: versioned `platform.ai_settings` per AI employee or environment default, owner-only; `ai_settings_effective` falls
   back to the seeded default (§5.1 Default column: acts within its role without asking, except money-moving, outward send, signing
   for the business, Customize and permissions ask). `platform.ai_settings_recommended()` is the Recommended preset (also asks for
   bulk and delete/retire). The operations session classes each plan by its riskiest step (`confirmationClassOf`, from the compiled
   operation, never the model) and reads the setting live per plan.
8. Assistant panel: "Who does the work" offers active AI employees; choosing one opens a conversation that acts as it.

## Controls

`test/evidence/AI-EMPLOYEE-S1.expected-red.json` (9 entries; CLASSIFIED 680 → 687): AI cannot write the settings that govern
it (`ai-own-settings-owner-only`), no AI policy write (`ai-no-policy-write`), AI never recorded as a person
(`ai-never-recorded-as-person`), AGENT row names the issuance person (`ai-attribution-names-the-person`), off switch stops
issuance (`ai-off-switch-issuance`) and refuses the next write in SQL (`ai-off-switch-write`), tenant isolation of the account
(`ai-tenant-isolation`), intersection with the person's grants (`ai-intersection-with-person`), the setting decides asking
(`ai-settings-decide-asking`). Local run on `589be17e9` (local PostgreSQL 16): `expected-red: OK (9 expected red(s) reproduced and restored)`.

## Gates

- `test/postgres/ai-employee.test.ts` in shard postgres-73 (estimate 150 s; 89 s locally; 73 was at 260 s). No new shard.
- Merged origin/main (after PR 230) at `25b9e99cb`: clean; CLASSIFIED and table count unchanged on main (680/241). Run 48620243374 cancelled (pre-merge).
- Full run 48653675377: every job green except shard 3, where `trust-substrate` records a generic AGENT principal (not an AI
  employee); the trust trigger now governs AI employees' AGENT rows only (`ae824192d`; snapshot updated).
- Full run 48631233504 (merged head) red only on the schema snapshot: CI's image orders the two `attest_booking_approval`
  overloads differently from local PostgreSQL 16; applied the evidence run 48645415573 diff (+8 -8) in `f93c2eb21`.
- First full run 48609704439 failed at Prettier on the expected-red manifest (fixed in `bce192a6`; superseded run cancelled).
- Local: tsc, prettier, eslint; test:architecture 362/368 (the 6 reds are the Docker matrix-lease tests, not runnable with the local PostgreSQL stand-in); `test/agent` business-map, assistant-endpoint, operations-agent, booking-slot-assistant green;
  schema snapshot regenerated on local PostgreSQL 16 (fresh-tenant replay unchanged).
- Re-pointed one auth control (`missing-identity-falls-back-to-demo`) at the factored `authenticate` line; same mutation.

## Test it yourself

1. `corepack pnpm dev`; note the app URL. In a terminal: `node scripts/dev/ai-employee.mjs <url> create Rae` (prints its id).
2. `node scripts/dev/ai-employee.mjs <url> role <id> local-demo-full-release`.
3. Open the app as Buyer, open the assistant, choose "Rae (AI employee)". Ask: "Order 1 Notebook from Cascade". Rae creates the
   draft order and its line without asking. Ask it to place the order: it acts too (a status move). Ask for a payment: it asks first.
4. `node scripts/dev/ai-employee.mjs <url> preset <id> recommended` — bulk and archive now ask as well.
5. `node scripts/dev/ai-employee.mjs <url> stop <id>`, then ask Rae again: it says it cannot work now; nothing is written.
6. Automated: `test/postgres/ai-employee.test.ts`; `test/agent/business-map.test.ts` (confirmation classes).

## Decisions

- Seeded settings = the note's §5.1 Default column; the Recommended preset ships as `ai_settings_recommended()` (one admin call).
- ADR acceptance is listed as the owner's before S1: the packet charter is the owner's direction to build S1; ADR stays Proposed.
- Money = tier o1 (stock or money, or a document settled for good) and any operation the host cannot class; outward send = a
  capability id naming communications/email/SMS/message/notify/send (none exists yet); bulk = more than 10 writes in one plan.
- In S1 an AI employee writes no policy rows at all (default: a person approves permissions; S7's per-kind opt-in may lift it for
  others, never for itself).
- The off switch is `stopped` (resume allowed) plus `retired` (final); the note's "killed" is `stopped`.
- `runWithUndo` on a plan without Undo runs (the owner chose to run); Undo is offered where it exists.
- SQL capability writers check the AI's own role; the intersection with the person is host-side in the policy gateway (as today's
  gateway authorization), the off switch and attribution are SQL.
- Owner admin is a JSON action on the assistant endpoint plus `scripts/dev/ai-employee.mjs`; the settings screen is S6.
- Chat "full role" setting (§2 table) deferred to S6 with the other screen settings.

## Deferred

- S2 runs replace issuances as the delegation; unattended work (S3/S4); the settings screen (S6); Customize publishing (S7).
