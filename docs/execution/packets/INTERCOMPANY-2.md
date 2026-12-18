# INTERCOMPANY-2 — The intercompany step reachable safely: confirmed, audited, live-checked, matched per direction

Status: STOP (Customize and AI-drafter setup of the step not built: a design fork the plan does not settle, see Stops; the rest is built, gates green in lane) Built part verified in batch 244 at 4754e6419 (merged at 25fea36bf as groundwork).
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/50340332397
Merge: only after owner approves the rulings below
Branch `packet/INTERCOMPANY-2` from `origin/packet/INTERCOMPANY-1` at `01f594db9` (accepted engine). Critical: migration **0189** (0185 on its branch, renumbered at the batch-244 merge after JOB-PROFITABILITY-2's 0186-0188; INTERCOMPANY-1's engine, 0184 on this branch, is 0185 in the batch). New permission and grants: the brief asks for them.

## Today, missing, slice
- INTERCOMPANY-1 (0185): designate/post/reverse granted to no one; the step ID stood in for a receipt; no liveness check; difference netted per company pair; the read checked journal read only.
- Built: three confirmation-class applies `platform.ledger_apply_intercompany_designate/_post/_reverse` that the ledger executor calls like Close; a preview read `platform.ledger_intercompany_review`; three company-page Tasks (the screen form) under three new app permissions; the read under the report reads' access; per-direction differences.
- Not built: a Customize change kind, a scripted-drafter kind and an owner-built record type that posts the step (Stops).

## Claims
1. Audit: each apply consumes the person's single-use gateway grant; the grant's commit check (0074) requires a SUCCEEDED trust invocation and its change document. The step ID is that invocation, so both entries carry it as their receipt; designation and reversal rows store it (`invocation_id`, NOT NULL, unique).
2. Confirmation: `humanRequired`, single-use grants; a post carries the preview code its preview showed, and a plan that differs (amount, accounts, partner, date, currency) refuses `ledger.previewChanged`.
3. Liveness in the engine: post, reverse and designate refuse unless both companies are live legal-entity records (FOR SHARE, lower ID first); the applies hold the pinned release and the policy epoch; the read requires `ledger_report_access` (journal read, pinned release, current epoch, live company) for each selected company.
4. Matched is per direction: a difference row is (company owed, company owing) = the owed company's due-from plus the owing company's due-to; opposite mismatches never net.
5. Permission: post and reverse need `northstar.ledger:permission.intercompany_post` in BOTH companies (SQL) plus their own app permissions, which the local demo's full role does not get, so by default only the owner holds them. Designate needs books_configure here and journal read in the partner.
6. A reversal day before the original's refuses (`ledger.reversalBeforeOriginal`). The runtime role holds no table privilege; it executes only the three applies, the preview and the read.

## Review items -> what changed
- Not reachable / no audit row / no real receipt -> claims 1, 2, 5; company-page Tasks; the gateway test.
- Liveness only in a wrapper (and L1) -> claim 3, inside the engine functions and the read.
- L7 -> claim 4 (ruling: per direction). L4 -> claim 6. L5 -> control `intercompany-2-reverse-one-company`. L8 -> runtime revoke.
- L2, L3 -> comments corrected in 0189. L6 -> stated in the read's header and ruling R9.
- Manual scheduled reversal taking one side: only `ledger_manual_post` writes obligations; unchanged, still impossible.
- INTERCOMPANY-1 controls C2-C4 mutated 0185 bodies that 0189 replaces -> retargeted at the live 0189 text, extra kills declared.

## Rulings for the owner (plain language)
- R6 **"Matched" is checked in each direction** (what A says B owes it against what B says it owes A) (recommended). Rejected: matching only the net between two companies.
- R7 **People type the partner company and accounts by code, and the amount in currency units (123.45)** (recommended). Rejected: internal IDs.
- R8 **Only the owner can post or reverse between companies until they grant it to others** (recommended). Rejected: every full-access role.
- R9 **The combined report adds up from books start for every account; it is a trial balance, not a yearly profit report** (recommended). Rejected: resetting income and expense each year here.

## Decisions (one line each)
- 0189 drops and recreates the 0185 internal definers with a receipt argument, and adds a NOT NULL column to two 0185 tables (pre-tenant, ADR-0066; no rows exist).
- The engine test now runs on the composed application (live companies); both files left postgres-3 (480 s budget): engine to postgres-104, gateway to postgres-102.
- `current-policy-bindings.json` gains three permissions; app release, schema snapshot, booking-slot and X9 pins, tour counts and AI-COVERAGE rows re-recorded.

## Controls (`test/evidence/intercompany-2.expected-red.json`, all run red then restored at `79cb19b0c`; later commit touches pins only)
| entry | claim |
|---|---|
| `intercompany-2-post-unaudited` (no grant consumed) | 1 |
| `-preview-unchecked` | 2 |
| `-archived-company-posts`, `-consolidation-liveness` | 3 |
| `-difference-nets-directions` | 4 |
| `-reverse-one-company`, `-wider-grant` (full role granted) | 5 |
| `-reversal-before-original` | 6 |
Plus the 4 INTERCOMPANY-1 controls (retargeted): 12 of 12 reproduced and restored.

## Gates (lane)
Typecheck exit 0; eslint and prettier clean on touched files; `regen-shared --check` current; `expected-red validate` OK (3890 entries). PostgreSQL 16: `ledger-intercompany` 10/10, `ledger-intercompany-gateway` 6/6, `ledger-journal-core` 41/41, `check-schema` PASS (185 migrations), `tenant-completeness` 8/8. Unit: `test:unit` 2518/2518 + walkthroughs 111/111. Architecture: 348 of 352 run pass; 3 lock tests fail because the sandbox runs as root (INTERCOMPANY-1 saw the same); `dependency-boundaries` hangs on its Docker harness kill tests and was not completed. Full CI not run.

## Test it yourself
`PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/ledger-intercompany-gateway.test.ts` (sandbox recipe). In plain terms: the owner creates two companies, starts their books, adds accounts, and on each company page uses "Set intercompany accounts". "Post intercompany step" previews four lines, posts 123.45 in both companies with the preview code, refuses a changed amount, and a retry posts nothing. "Reverse intercompany step" refuses a day before the step, then reverses both sides once. A full-access user who is not the owner is refused.

## Stops
- Customize and AI drafter: no Customize kind can create a general-ledger posting binding today (the ledger's documentPosting is first-party only), and whether a designation is release structure (Customize) or ledger data (a confirmed Task, as built) is a product fork; the account-designation pattern belongs to another lane (gap b). Needs an orchestrator charter.

## Integration (batch 244)

Batch-244 integrator: Critical: migration 0189. Under ruling 5 the default local-demo person cannot open Admin's guide or tour until intercompany post/reverse is granted. The Stop stands.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"INTERCOMPANY-2","base":"01f594db9a7a231afb6c8d40d404c1cea107a2a2","head":"d2c2a9c7236674ac84aa376fcdbd6826f66f1e67","changedPaths":["apps/web/release/app.authored.json","apps/web/release/app.compiled.json","apps/web/release/current-policy-bindings.json","db/migrations/0189_ledger_intercompany_gateway.sql","db/schema.snapshot.json","docs/architecture/posting-kernel-guarantees.md","docs/execution/audits/AI-COVERAGE.md","packages/canonical-model/src/capability-inserts.ts","packages/domain/src/app/capability-children.ts","packages/domain/src/bookkeeping/definition.ts","packages/domain/src/bookkeeping/index.ts","packages/domain/src/bookkeeping/intercompany.ts","packages/domain/src/bookkeeping/workspace.ts","packages/postgres-provider/src/composed-application-runtime.ts","packages/postgres-provider/src/ledger-capability-executor.ts","test/architecture/engines.manifest.json","test/architecture/expected-red-live-target.test.ts","test/evidence/intercompany-1.expected-red.json","test/evidence/intercompany-2.expected-red.json","test/fixtures/booking-slot/v1-rental-chain.base-79fdcdac3.json","test/fixtures/booking-slot/v2-rental-chain.base-79fdcdac3.json","test/helpers/assert-composed-inventory.ts","test/postgres/ledger-intercompany-gateway.test.ts","test/postgres/ledger-intercompany.test.ts","test/unit/inventory-definition.test.ts","test/unit/learn-tour.test.ts"],"symbols":[{"path":"packages/domain/src/bookkeeping/intercompany.ts","name":"bookkeepingIntercompanyActions"},{"path":"packages/postgres-provider/src/ledger-capability-executor.ts","name":"LEDGER_CAPABILITY_EXECUTOR_FACTORIES"},{"path":"packages/postgres-provider/src/composed-application-runtime.ts","name":"localDemoRoleBindings"}]}
```
