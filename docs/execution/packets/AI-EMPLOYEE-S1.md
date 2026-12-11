# AI-EMPLOYEE-S1 — An AI employee account that acts across all operations (owner settings, off switch, attribution)

Status: CI RED (external: INT-1b secret-scan finding; re-dispatch when it clears)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/48713567330

Tier Critical (migration `0140`, identity, permissions, RLS/grant SQL). Design `docs/design-notes/AI-EMPLOYEE.md` §14 S1
(`packet/AI-EMPLOYEE-DESIGN`, capability-first amendment). Base `origin/main` `f7375bdf2` (merged at `25b9e99cb`, then after TRAIN-2; migration renumbered to 0140). Five tools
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

`test/evidence/AI-EMPLOYEE-S1.expected-red.json`, 18 entries (CLASSIFIED main 688 → 703): own settings, no policy write, never a
person, names the person, off switch (issuance, write), tenant isolation, intersection, settings decide asking; fix round:
requester is the person, no staff decision authority, no retry decider, no approval decider, mixed plan asks, never anyone's
person, stop waits for a write, issuance company, ended issuance. Local run on `0cc1bc7a8` (local
PostgreSQL 16): `expected-red: OK (18 expected red(s) reproduced and restored)`.

## Gates

- `test/postgres/ai-employee.test.ts` (10 tests) in shard postgres-73 (estimate 150 s). No new shard.
- Full runs: 48609704439 Prettier on the manifest (fixed); 48631233504 schema snapshot only (CI's image orders two
  `attest_booking_approval` overloads differently; evidence run 48645415573 diff applied); 48653675377 all green but shard 3
  (`trust-substrate` writes a non-AI AGENT row; trigger scoped to AI employees in `ae824192d`); 48673110663 superseded by the review. Fix round:
  merged a parallel push of the same ruling (`4db7579b6`) in `71e4ed891`, kept this implementation plus its `issuanceEndFailed` hook. 48682741566 (`0cc1bc7a8`): all green but
  the two composed 300 s timeouts (known flake), green on the re-run; reachability refuses mixed attempts, so a fresh run;
  48702624132 the same two flakes (composed timeout, unit compile limit), superseded by the TRAIN-2 merge.
  48713567330 (`c1c06027d`, merged head): 103 jobs green; red only the secret scan (two findings at `40ee14f1` on
  `packet/INT-1b`; the scan reads every remote branch; main and this PR scan clean) and reachability/gate after it.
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

- Ending stale issuances on restart (S2: runs replace issuances). Chat "full role" setting (S6). Unattended work (S3/S4).
- A guard keeping a later workflow definition from naming an AI principal (disjointness is checked when the AI is created).
