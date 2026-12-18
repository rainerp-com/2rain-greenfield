# APPROVAL-COMPOSES-1 — A record with a staff approval also takes, holds and puts back stock, and only after the approval

Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)
Packet P1 of `docs/design-notes/SMALLEST-CAPABILITY-SET.md` §4.2 (C4 × lifecycle). Branch `packet/APPROVAL-COMPOSES-1` from `claude/batch-241` `fc2b52794`.
No migration, permission, grant, kernel or posting change. Critical-adjacent (approval, stock). CI tier: pending full
Dependency CUSTOM-RESERVATION-SOURCE-1: merged `40bfd6cb1`, re-merged its tip `68be40842` (`505635245`, clean); its record line 3 does NOT yet say "review fixes done" (checked at the end: its tip `2c30df044` still says "BUILT (gates green in lane…)"), so it must be merged once more when it does.

**Branch tip beyond this record:** another session (the orchestrator's combined lane) pushed `d80a76ee3` (merges the dependency at `8dc83c4b6`) and `b7b5300c3` (release states, re-hold, a declined approval releases; touches `inventory-posting-service.ts`) on top of `a1dd13e4c`; merged here. Gates, controls and claims in this record cover `505635245..a1dd13e4c` only. At the merged tip this lane checked typecheck, `regen-shared --check` and the approval-composes and line-stock-hold unit tests (green). Its D3 rule (release on every move out of the take steps that does not hold) may be superseded there; not re-verified on PostgreSQL by this lane.

## Today, missing, slice (≤20 lines)
- **Exists.** `requireApproval` puts `moveApproval` on one transition; the generic writer consumes the decision in the move's own transaction (X30). `declareLineStock` mints slip, return and draft step; "nothing waiting" and the hold run in that same `prepareMutation`.
- **Missing (before).** Apply refused approval + stock ("also moved by an approval"), and only when stock came second.
- **Slice.** An approval gates a generic move, so it is not a "mover". One key on the existing member, `take.inStates`: the steps in which Take and Put back work; every move out of them refuses while a slip waits (`takeIn.leaveMoves`, exact at compile). Review fix: one fact, `lineStockApprovalGate` (canonical `line-stock.ts`): a state is *after approval* when every way in from the start crosses an approved move. It drives the form mark, the sentence, apply, and a compile re-check against `host.beforeApproval` (the steps and hold moves the owner allowed before the approval, exact). Reader rung 130.
- **Open (not built).** Row 25's receipt side: a customer return putting goods back IN by receipt (`receiveStock` on a block-moved machine, which X30 refuses). S08 is therefore NOT met. A Take button hidden outside its steps. No redeclare of a binding: a later lifecycle change that adds a move out of the take steps or around the approval is refused at compile and the live release stays as it was; the owner cannot redeclare the binding today (follow-up: re-derive it on a lifecycle change, with a fresh review).

## Orchestrator rulings (taken as given)
1. With an approval on the lifecycle every take step, hold move and Put back runs after it by default; the owner exempts a step only by name (`beforeApproval.take` / `.hold`), and the preview then says "Stock can be taken before approval on step X." The compiler recomputes on every later change (`lineStock.approval`, control `gate-compile`). S08 and H25b re-recorded with take steps.
2. A rejected or cancelled record releases its hold in the same transaction; the hold row moves to Released with reason "Released when the record moved" (PostgreSQL case 5).
- Self-decision: refused in SQL, `db/migrations/0119_record_move_approvals.sql:262` (`move_approval_decide`: `IF NOT target.requester_may_decide AND target.requested_by = principal THEN RETURN 'selfRefused'`) and the table CHECK at `:77`; asserted on this composition in PostgreSQL case 6.

## Review items -> what changed
- D1 (sentence/mark could be false): `approved` now from `lineStockApprovalGate` (reachability, starting state never after); sentence names each early step; apply refuses an unnamed early step (`takeBeforeApproval`, names the move); compile `lineStock.approval`. Unit: scenarios A, B, C. Controls `gate-apply`, `gate-compile`.
- D2 (approval + no take steps): option (a). Apply refuses (`approvalSteps`); compile refuses the stock-first order. The catalog trial and drafter require steps. S08, H25b re-recorded with steps. Control `gate-compile`.
- D3 (held record leaves take steps): option runtime: `line-stock-hold.ts` `roleOf` releases on `takeIn.leaveMoves` that do not place (one clause in the dependency's file, minimal). PostgreSQL: Submit holds 3, Reject releases (no live hold). Control `reject-releases`.
- L4 (stale slip outside steps): the slip's own Discard move (Ready -> Discarded, minted per slip and return) is a slip move, not guarded by take steps or leave moves, so it works at any host step (`line-stock-guard.ts` guards host moves and line writes only).
- L5 (lines editable after the approval): said in the form and the sentence: "The approval covers the record as it was when approved; its lines can still change after it."
- Dependency moved: re-merged `68be40842`; `line-stock-hold` and `approval-composes` rerun on PostgreSQL.
- `93c76220c` conflict markers: history is not rewritten; that commit stays unbuildable, the tip is clean.
- S08 overstated / BUILT rows: S08 marked open (comment and above); row 12 proven, row 25 only on its approval side.
- No way out of `lineStock.takeIn`: stated under Open above.
- REJECTED decision and self-decision: PostgreSQL case 6 asserts `selfRefused`, and a DECLINED decision moves, holds and takes nothing.
- Put back also waits for the take steps (ruling 1, "returns stock"); control `put-back-waits`.

## Requirement rows proven on owner-built records
- Row 12 (parts on an approved job): H25 drafted and compiled, H25b compiled, both with take steps after the approval; PostgreSQL `approval-composes` on an owner-built repair order.
- Row 25 approval side (customer return with staff approval takes only after it): S08 compiled with steps. Receipt side: open.

## Protected engine guarantees relied on (not changed)
X30 single state writer and `move_approval_consume`/`_decide` (0119); inventory kernel (only the draft step readies a slip; Ready frozen); trust-service receipt replay.

## Controls (test/evidence/APPROVAL-COMPOSES-1.expected-red.json, all run red)
Earlier: `unapproved-take`, `replay-holds-once`, `revoked-approver`, `leave-while-waiting`, `leave-moves-exact`. New: `gate-compile`, `gate-apply`, `reject-releases`, `put-back-waits` (prefix `approval-composes-`).

## Gates (lane)
Typecheck clean (`NODE_OPTIONS=--max-old-space-size=5120`). ESLint and Prettier clean on touched files. `regen-shared --check` current.
Unit at the final code head: 713/713 across 23 files (approval-composes 11/11, handyman and dist discovery, line stock customize and hold, customize screen and forms, AI drafts and parity, customization, reader rungs, X3, X30, posting requirements, reservation source, logistics, rental, fab discovery, upgrade). `repository-hygiene` + `expected-red-live-target` 25/26: the one failure needs real `docker ps` (none in the sandbox).
PostgreSQL: `approval-composes` 7/7, `line-stock` 14/14, `line-stock-hold` 8/8 (after the re-merge). Expected-red: 9/9 reproduced and restored.

## Test it yourself
1. `PATH=/tmp/fakebin:$PATH node --import tsx --test test/postgres/approval-composes.test.ts` (about 4 minutes, 7 cases).
2. `node --import tsx --test test/unit/approval-composes.test.ts test/unit/handyman-discovery.test.ts test/unit/dist-discovery.test.ts`.
3. In Customize: Repair order, steps Open -> Parts used -> Done -> Invoiced, staff approval on "Parts used". Open "Lines take stock": the steps are required; "Parts used" and "Done" show "(after approval)", Open does not. Tick both; the preview says nothing is taken before the approval. Add a move Open -> Done later: publishing is refused. Without ticking steps, the change is refused with a sentence asking for them.

## Decisions (one line each)
- D2 option (a), not a default: the owner sees and chooses the steps; the catalog's trial ticks every step with the early ones named.
- Removing the last approval later is refused only for a binding declared beside it; stock declared first, approval added later, compiles when every take step is then after the approval.
- Reachability counts every transition, with or without a live operation: it can only shrink the gated set.

```record-claim
{
  "schemaVersion": "northstar.record-claim/v1",
  "packet": "APPROVAL-COMPOSES-1",
  "base": "505635245c56d830b4b62a9d49c550c0cb39bc34",
  "head": "a1dd13e4c618eb4026b93d95c01da34bb1c29e9c",
  "changedPaths": [
    "apps/web/src/customize-screen.ts", "packages/canonical-model/src/line-stock.ts",
    "packages/customization/src/ai-draft-kinds.ts", "packages/customization/src/apply/line-stock.ts",
    "packages/customization/src/line-stock-draft.ts", "packages/customization/src/line-stock.ts",
    "packages/postgres-provider/src/line-stock-draft.ts", "packages/postgres-provider/src/line-stock-hold.ts",
    "test/evidence/APPROVAL-COMPOSES-1.expected-red.json", "test/postgres/approval-composes.test.ts",
    "test/unit/approval-composes.test.ts", "test/unit/dist-discovery.test.ts",
    "test/unit/handyman-discovery.test.ts"
  ],
  "symbols": [
    {"path": "packages/canonical-model/src/line-stock.ts", "name": "lineStockApprovalGate"},
    {"path": "packages/customization/src/line-stock-draft.ts", "name": "lineStockTakeInSentence"},
    {"path": "apps/web/src/customize-screen.ts", "name": "lineStockTakeInChoices"}
  ]
}
```
