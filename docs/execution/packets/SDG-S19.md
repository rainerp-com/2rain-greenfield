# SDG-S19 — an approval on a built-in move gets its evaluator binding; the sale order Confirm stays refused (stop)

Status: AMENDED (built; full CI rides an integration train; review owed)
CI tier: full (pending)

Defect slice of SERVICE-DIST-GAPS (§3 "S19"), tier **Critical (permissions)**. Base `origin/main` `aae9fe1a0`; branch
`packet/SDG-S19`. No migration, no rung, no new test file (extends `test/unit/x30-approval-block.test.ts`). No §4 Critical
pathspec touched. **Stop taken (AGENTS §3 d):** the sale order Confirm is a capability move; see Decisions and Filed.

**For a shop owner:** "staff approve a purchase order before it is cancelled" (and any other built-in move an approval
can sit on) now builds instead of failing with an internal permission error. "Staff approve a sale order before it is
confirmed" is still refused, now with the real reason: Confirm is done by the sales engine (credit check), which cannot
wait for an approval yet.

## Root cause
`requireApproval` mints the decider `<entity>_approve_<action>`; on a built-in type that id carries the first-party local
name (`sales_order_approve_confirm_order`), not `custom_`. `customPermissionBindings` bound only tenant (`custom_`) ids,
so the compiler got no evaluator binding and refused `COMPILER_PERMISSION_EVALUATOR_UNBOUND`. Dist P02 (purchase order
Release) compiled only because the base release already declares `purchase_order_approve_release_order` (retired,
`packages/domain/src/purchasing/approvals.ts`) and `current-policy-bindings.json` binds it. A purchase order **Cancel**
approval failed exactly like S04 on `main`.

## Claims
1. Every approval decider the chain declares and the base release does not (shape `isApprovalDeciderPermission`: a
   `transition` permission on record type R with id `<ns>:permission.<local(R)>_approve_…`) is bound with exactly its
   declared action, id and record type (`customPermissionBindings(authored, base)`, `packages/customization/src/apply.ts`);
   on or taken off (a retired decider stays declared and bound, as a tenant one does). Generic: every built-in move.
2. A decider the base release declares (purchase order Release / line changes) is not bound again by the chain: it keeps
   its one binding from the release registry, so nothing double-binds (`COMPILER_PERMISSION_ACKNOWLEDGEMENT_STALE`).
3. The compiler's own checks are unchanged: a binding whose action or resource disagrees with the declaration is still
   refused; the runtime decider check (`move-approval-service.ts`, exact permission id + resource grant) is unchanged.
4. Sale order Confirm: the decider is now bound; the compile refuses with the existing X30 rule "An action that needs an
   approval is performed by an active generic move." (`canonical-model/src/move-approval.ts:279`), not UNBOUND.

## Decisions (one line each)
- Bind by "declared by the chain, not by base" rather than dedupe against the acknowledgement: the base release's own
  deciders stay governed by its registry; `base` is optional so the test fixtures' one-argument calls keep tenant-only.
- Upgrade replay passes its base too (`upgrade-replay.ts`), so a replayed chain binds the same deciders.
- No PostgreSQL scene: the slice changes only which bindings the compiler is handed; the runtime approval check is the
  unchanged generic one (exact id grants, covered by `test/postgres/x30-approval-*.test.ts`). The candidate files'
  shards are full (52: 470 s, 43: 464 s of 480 s).
- Form/drafter unchanged: the drafter already emits `requireApproval` (`ai-draft-kinds.ts:238`; dist S04/P02 `drafter: true`).
  There is no dedicated Customize screen form for it on `main` (the brief's "approval form" was not found); none added.
- Assistant: never approves (an approval is a person's decision); nothing here changes that.
- **STOP (d):** admitting an approval on the sale order Confirm needs the receivables capability to consume a move
  decision inside its credit-check transaction (X30 lets only the generic transition writer consume one). That is a design
  fork with product-visible consequences (credit check vs approval order, what the approver reviews); not built.

## Controls (`test/evidence/SDG-S19.expected-red.json`, 3; all reproduced `MUTATION_RED` and restored locally)
- `sdg-s19-decider-bound` -> claim 1 (built-in decider not bound: PO Cancel and SO Confirm tests die).
- `sdg-s19-decider-resource` -> claims 1, 3 silent harm (binding names the package, not the record type: both die on the
  exact-identity assertion).
- `sdg-s19-base-decider-once` -> claim 2 (base decider bound twice: the PO Release test dies).

## Gates (local, Node 22)
- Red first: on `main` the PO Cancel and SO Confirm tests fail (UNBOUND); the other 8 pass.
- `pnpm typecheck` clean; eslint and prettier clean on changed files; `pnpm test:unit` 1418/1418 (includes
  `rental-customize-discovery`, unchanged limit); `expected-red.mjs validate` OK, `run` 3/3 reproduced and restored.
- Full CI: pending (line 4).

## Discovery steps flipped (recorded, tests not on main)
- Dist S04: compile `COMPILER_PERMISSION_EVALUATOR_UNBOUND` -> compile refuses "An action that needs an approval is
  performed by an active generic move." It does **not** reach "compiles" (stop above). New: PO "Cancel order" approval compiles.

## Test it yourself
1. `node --import tsx --test test/unit/x30-approval-block.test.ts` (10 tests, ~30 s): the three `(SDG-S19)` tests pass:
   PO Cancel approval compiles with its decider bound to the purchase order; PO Release keeps its one binding; SO Confirm
   is bound and refused with the generic-move sentence.
2. On a clean tree: `node test/helpers/expected-red.mjs run sdg-s19-decider-bound` (clean tree) shows
   `MUTATION_RED ... 2 killed` then restores.

## Filed
- STOP for the orchestrator: approval on a capability move (sale order Confirm; also SO Close/Reopen, PO Close/Reopen are
  refused by the same rule). Options: (a) receivables declares its moves and consumes a move decision before the credit
  check; (b) refuse `requireApproval` on a capability move at apply with a plain sentence. Recommend (b) now, (a) designed.
- Owner-facing text: the compile refusal for (4) is a rule sentence, not a plain one; owed with option (b).

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"SDG-S19","base":"aae9fe1a0a0672ab15b5ce8ef6e9083a921346d9","head":"241bb8bd9bb47465c1fbf484cb95ba721231c723","changedPaths":["docs/execution/packets/SDG-S19.md","packages/customization/src/apply.ts","packages/customization/src/apply/approval.ts","packages/customization/src/upgrade-replay.ts","test/evidence/SDG-S19.expected-red.json","test/unit/x30-approval-block.test.ts"],"symbols":[{"path":"packages/customization/src/apply.ts","name":"customPermissionBindings"},{"path":"packages/customization/src/apply/approval.ts","name":"isApprovalDeciderPermission"}]}
```
