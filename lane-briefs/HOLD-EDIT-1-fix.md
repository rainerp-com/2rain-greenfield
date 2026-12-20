FIX LANE HOLD-EDIT-1. Continue branch packet/HOLD-EDIT-1 from its current tip (git fetch origin; git switch packet/HOLD-EDIT-1; never rebase or force-push; no PR, no full CI). Read the original brief first: git show origin/claude/lane-briefs:lane-briefs/HOLD-EDIT-1.md (its rules, PostgreSQL sandbox recipe, gates and record format all apply). An independent reviewer read your packet; the review follows. Fix EVERY silent defect it lists, with a test and an expected-red control for each, fix the announce-themselves issues, and replace any control it calls not genuine. Do not weaken any existing test, control or limit. When done: record line 3 must read exactly "Status: BUILT (review fixes done; gates green in lane; full CI rides the orchestrator batch)", the record-claim head must be the final head, and the record must list each review item -> what changed. FINAL MESSAGE: head SHA, each item -> change, gates with counts.
ORCHESTRATOR RULINGS (final). One short round:
 1. FIRST merge origin/packet/HOLD-WRITERS-1 (accepted, its newest tip). Its narrowed customerDecisionStaffOnly is the only definition: delete this packet's copy. Take a free shard.
 2. B1: refuse only when this change makes a customer-decided move newly join one of the five lists, compared list by list with the host before the member. Pass the authored definition with the candidate host substituted, so that the narrowed rule sees each move's from-step. The refusal names the link and the move. Unit cases with take steps, and one walkthrough-shaped case: the handyman Job with its approve/decline link gains a new step and action.
 3. A change of the take steps that would leave a waiting slip outside them: refuse it when the steps a slip may wait at are no longer take steps, or keep the run-time slip check covering a customer decision there. Choose the one that HOLD-WRITERS-1's final record relies on, and say which.
 3b. From HOLD-WRITERS-1's final review: the customer door's run-time slip check (one call in contact_decide, migration 0203 near line 170) does cover a customer decision on a record whose slip was stranded, because it reads the active release's leave moves; keep recomputing takeIn.leaveMoves when take steps change. Nothing tests that call: add a PostgreSQL case in which a take-step edit strands a waiting slip and the customer then decides (refused, nothing moved, and works after staff discard the slip), and a control on that one line. Staff must see why the customer was refused: say it on the record or in the decision's history in plain words.
 3c. packet/HOLD-WRITERS-1 is at 59d0a7f7d or newer; its last commits (an earlier refusal in apply/line-stock.ts) are in no batch yet and have no control: they ride with your packet, so add the control and name them in your record.
 4. The memory that never forgets is accepted for now: the refusal says which step and which way, and that new records are not the problem. List HOLD-HISTORY-PRUNE (forget a step once no record stands there) as a follow-up, and write the two limits into the record.
 5. Check what the review did not: rebase of a draft on an older release, two drafts joined, import template and upgrade replay for the memory, with a test for each that applies.
 6. Fill every placeholder with real results.
REPOSITORY is https://github.com/arpabove/arp; dispatch no workflow.

===== REVIEW =====
VERDICT: REVISE 573508675

Reviewed: origin/packet/HOLD-EDIT-1 at 573508675, the packet's own changes since 41557f6a1: the merge 855e9dfa7 against its second parent 816ec676e (the batch's code not re-read), and `git diff 855e9dfa7..573508675` (fix round). Read-only; nothing was executed, so every finding and every "holds" is by reading. Line numbers are at 573508675. The record still has `__GATES__` and `__CLAIM__` placeholders (lines 28, 42); a newer tip that only fills them does not change this review.

Why REVISE: one production defect, small, introduced by the fix round (B1). The round-1 blockers H1 and H2 are closed and the five rulings hold, with the limits listed under "Rulings".

You are the fix agent. You have not seen this review. Do B1; M1 to M3 are notes for the record and the integrator. Do not weaken any test, control or limit.

## B1 (blocks; loud, stuck) - the copied customer-decision rule freezes the lifecycle of a live record type

- Where: `redeclareLineStock`, the loop over `decided` (`packages/customization/src/apply/line-stock-edit.ts:522-539`), calling `customerDecisionStaffOnly` (`packages/canonical-model/src/line-stock.ts`, copied from HOLD-WRITERS-1 05d7bd85) on the binding as it will be written.
- Origin: round-1 M4 of this review asked for the mirror and did not say "newly named"; the lane built what was asked. The link shape the loop reads is the real one (`link.entityId`, `purpose.approveOperationId` / `declineOperationId`, as `packages/compiler/src/documents.ts:112-116` reads them), so the guard fires on real packages.
- Two faults, either one enough:
  1. It runs on every `extendLifecycle` of a record type that takes stock, and refuses whenever the binding names a decided move at all, not when this change newly names it. A state that is live and compiles today is refused on a change that has nothing to do with stock or the link.
  2. The copied predicate counts `takeIn.leaveMoves`, which is every move that ends outside the take steps wherever it starts (HOLD-WRITERS-1 review B1). A customer's Decline from a step before the take steps is on that list.
- Scenario (the repository's own handyman shape, `test/helpers/handyman-discovery-steps.ts` H23 then H25): a Job has a link on which the customer approves or declines the estimate, and parts are taken at Approved and In progress. This compiles on this tree (the compile-side rule is HOLD-WRITERS-1's and is not here). The owner adds a step "On hold" with a move to it. Apply answers "A move that holds or releases stock, or that waits for a parts slip, is pressed by staff; a customer decision cannot make it." Decline estimate is in `leaveMoves` and always was. The owner cannot add any step or action to Job again until the link is removed; the sentence names neither the link nor the move.
- The same refusal meets a replay: `upgrade-replay.ts` applies a tenant's members again, and a chain "decide link, lines take stock at steps, later a new step" that applied before this packet is now refused at the third member. Not traced further.
- Why no test sees it: the M4 unit case (`test/unit/hold-edit.test.ts:818-848`) uses a hold with Take at every step, so `leaveMoves` is absent, and its "a move no decision makes is changed as before" line passes only for that reason. The handyman chain has no lifecycle change after H25.
- Smallest fix, in this packet: refuse only a move this change newly names, list by list. For each decided move and each of the five lists (`reopenMoves`, `hold.placeMoves`, `hold.releaseMoves`, `hold.approvedMoves`, `takeIn.leaveMoves`), refuse when the move is in the list on `next` and was not in that list on the host before the member (`beforeOperations`, already at hand). A whole-predicate "stock after and not before" is too coarse: a Decline already among the leave moves would then be allowed to become a hold move. Add a unit case with take steps: a decide link whose Decline is a leave move, then a plain new step is applied; then an edit that makes the decided move hold is refused. Re-measure the control `hold-edit-customer-decision` (its kill stays).
- Do not narrow the predicate here; that belongs to HOLD-WRITERS-1 (see M1).

## M1 (integration) - one `customerDecisionStaffOnly`, and the narrowing meets this packet's take-step edit

- Both branches add `customerDecisionStaffOnly`, `CUSTOMER_DECISION_STOCK_REFUSAL` and `CUSTOMER_DECISION_CALCULATION_REFUSAL` to `packages/canonical-model/src/line-stock.ts` (HOLD-WRITERS-1 at d83319293 adds 66 lines there). Whichever lands second conflicts or, worse, merges into two declarations.
- What the integrator must do:
  1. Land HOLD-WRITERS-1's narrowed version as the only definition. In the conflict take theirs whole for the function and the two sentences; delete this packet's copy and its comment block. `grep -c "export function customerDecisionStaffOnly"` must be 1.
  2. Keep this packet's call site, but fix its argument. It passes a made-up package, `{ operations: [{ lineStock: { host: next } }] }` (`line-stock-edit.ts:531-535`), with no state machines and no transitions. The narrowed rule needs the move's from-step (leave move counted only when it starts in a take step); on this argument it cannot find it and will either never fire or always fire. Pass the authored definition with the candidate host in place (for example a shallow copy of `authored` whose binding operation carries `next`).
  3. If the narrowed version changes the signature or the return values, the call compares `=== 'stock'`: re-check. Re-run `test/unit/hold-edit.test.ts` (M4 case) and the control `hold-edit-customer-decision` on the merged tree.
- The narrowing's stated condition does not hold once this packet lands. HOLD-WRITERS-1 review B1 says the narrow rule is sound only if "a record outside the take steps can never have a waiting slip", and names "an owner changing the take steps while a slip waits" as the open case. `stock.takeIn` is exactly that change. Scenario: Take at Quoted and at Accepted; the customer's Accept goes from Quoted to Accepted, between two take steps, so it is no leave move and the link is allowed under either rule. A record stands at Quoted with a slip waiting. The owner changes the take steps to In progress only. Accept is now a leave move, but it starts outside the take steps, so the narrowed rule still allows the link, and the Decide door (which checks no waiting slip) moves the record to Accepted with the slip still Ready. Under the wide rule the same edit is refused (Accept newly joins `leaveMoves`), which B1's list-by-list fix keeps. Staff moves stay safe (every move ending outside the take steps is a leave move). Smallest fix at integration, either: in `redeclareLineStock`, when `stock.takeIn` removes a take step, refuse while a decide link's move starts at a removed step; or keep the wide rule for a record type whose take steps were ever edited. Tell the HOLD-WRITERS-1 lane; owner ruling 2.

## M2 (owner should know) - the memory never forgets, and there is no way out

- `hold.inFlight` only grows: each change stores the closure, under the new rule, of the old closure (`line-stock-edit.ts:427-436, 484-510`). Nothing removes a step once no record stands there, and removing the hold is refused (H1).
- It never makes every edit impossible: a change that keeps or adds hold moves always passes, and an extra hold move only tops up what is missing. What it forbids for good: taking the hold role away from a move that lies between a remembered unheld step and a take step, and making a remembered unheld step a take step.
- Scenario: the hold moves from Start to Submit; Start had to stay a hold move for the records then at Requested. Two years later no such record exists, and "Start leaves held stock as it is" is still refused with "A Repair order already at Requested may hold nothing there under the rule in force today or an earlier one". True once, not now; the owner has nothing to press.
- Not a defect (safe and loud). Record it as a named follow-up: forget a remembered step when no open record stands at it, which needs a read of the data at publish. Owner ruling 1.
- The record does not say this limit; add one line.

## M3 (integration) - numbers

- Shard 153: registered consistently here (ci.yml matrix and step, `package.json` three places, `scripts/run-matrix.sh`, `reachability-producers.ts`, the lock test's pinned script, header `postgres-153 (estimate 379 s)`). HOLD-WRITERS-1 at d83319293 shows no 153 (it joined shard 132), but the coordinator says it takes 153 too: the second to land renumbers in all those places.
- Reader rung 139 (`LINE_STOCK_HOLD_HISTORY_OPERATION_READER`): free on this tree (138 is the stock issue's cost object). Provisional; any packet landing first with 139 forces a renumber here.

## Rulings: do they hold

1. An existing hold is never left without a hold move. Apply: yes (`line-stock-edit.ts:319-320`, before any other rule). Form: yes (`line-stock-edit-draft.ts:245-252`). Compile: only what one release can show, a hold with no place move is a schema error (`placeMoves` min 1); compile cannot see that an earlier release had a hold and this one has none. Every writer of the binding is apply, so this is enough today; say it in the record rather than "compile".
2. The binding remembers. Three lists `held`, `unheld`, `declined` (`canonical-model/src/line-stock.ts:113-134`); accumulated from the stored lists plus the walk of the rule before the member, with rule C (`line-stock-edit.ts:427-436`); written only when it names more than a new record reaches, so an unedited binding keeps its bytes; not in the patch schema, so neither a person nor the drafter can send it (`stock` is a strict object without it; `declareLineStock` builds the hold itself); compile and load check it (`lineStockInFlightProblem`, called from `lineStockDeclarationProblem`); rung 139 declared when present. Limit: compile checks that the memory contains what a new record reaches and is safe; it cannot tell a memory that is too small or missing from a true one. Only apply writes it, so a loss needs a writer outside apply.
3. Stale form: yes for a real form (moves, take steps, approval names each post what was shown; unchanged is not sent; changed over someone else's change is refused, `line-stock-edit-draft.ts:231-294`).
4. First hold: allowed, no in-flight check, no memory; the card and the form preview say records already past the move take without a hold (`firstHold`).

## Attacks

- Longer chains (add a move and publish; take its role away and publish; change take steps and publish): each member walks from stored memory plus the previous rule and stores the new closure, so the answer does not depend on how the change is cut. A remembered unheld step that becomes a take step is refused at once (the walk starts there). Take steps changed on a hold with Take at every step are not checked, as before (no take steps, no rule B(i)).
- A meaning and a stock answer in one member: the prior hold is read from the definition before the member (`line-stock-edit.ts:287-296`), so the meanings path rewriting `host.hold` first does not hide it. `rederiveHoldsForMeanings` keeps `inFlight` (it is not in its derived keys) and `redeclareLineStock` then recomputes it.
- History lost or forged. A second member of one draft and a second publish: read and sound (each member recomputes the memory from the binding that stands before it; tests 644-712). A draft on an older release, two drafts joined, the import template and the upgrade (`upgrade-replay.ts`): not read. If each applies members in order over the current definition, the memory is recomputed the same way; if any copies an operation's `lineStock` block from another definition, a missing memory passes compile (ruling 2's limit). Under `packages/customization/src` the only writers of a hold are `declareLineStock`, `rederiveHoldsForMeanings` and `redeclareLineStock`. Worth one check by the lane; not blocking.
- Other writers of the lifecycle that do not derive the binding again (`requireApproval` after the hold): unchanged by this packet; a binding with memory then fails compile on `lineStock.hold` or `lineStock.holdInFlight` instead of only the former. Loud, as before.
- Posting without the `shown` fields: `shown` reads as empty, so every submitted answer that differs from today's is drafted, and the review card prints each as before to after. That is an explicit statement of answers, as the drafter's member is; nothing is reverted without being shown. A crafted post is not a stale form. Low.
- Rule C walk (`holdWalk`, `canonical-model/src/line-stock.ts:376-409`): a held record at a waiting step with a decline move leaving it yields (step, nothing held, declined); the mark survives moves that neither hold nor release; an approved move holds again only from a declined step; a release move clears the mark; a hold move holds. This is what the run time does (`releaseLineStockHoldsOnDecline`, `declinePending`, `settleDeclines`), over-counted on the safe side (the walk does not require a pending request). The old rule's lists drive the "where may records stand" walk, the new rule's lists the "can they reach Take unheld" walk. Sound.
- Apply and compile agree on the memory: apply stores exactly when the closure names a pair the fresh walk lacks; compile requires containment and a strictly larger set, and its unheld-take walk starts from the stored closure, a subset of what apply walked.

## Controls (thirteen in `test/evidence/HOLD-EDIT-1.expected-red.json`, one re-pointed in MOVE-KIND-1)

- None is false by reading. Each mutates the clause it names, with an `original` that occurs once.
- `hold-edit-hold-removed`, `hold-edit-memory-written` (unit and PostgreSQL), `hold-edit-declined-walk`, `hold-edit-compile-memory`, `hold-edit-stale-take-steps`, `hold-edit-stale-move`: genuine; the victims are the round-1 scenarios.
- `hold-edit-new-record-unheld-take` now has a victim where rule B(i) is the only guard (a first hold). Round-1 L1 closed.
- `hold-edit-attribute-dropped-silently` now drops the approval names from a binding written by hand. Genuine for the clause; the state is not one apply produces.
- `hold-edit-customer-decision`: genuine for the clause, but its test never meets the leave-move case (B1).
- Declared reds read against the tests: each `expected` is the specific outcome the mutant produces (`+ 'applied'` where a refusal is asserted, `Missing expected exception` for the two stale-form clauses, `- 'lineStock.holdInFlight'` for the compile walk on a binding written by hand that apply never saw, `reading 'declined'` where the memory is not written). `hold-edit-declined-walk`: under its mutant the new rule's own walk does not rescue the victim, because Requested stops being a waiting step once Rush reaches a take step unapproved; the red is for the declared reason. `hold-edit-drops-unnamed-hold` re-declares sixteen kills with the sentence each test now meets first.
- Changed tests in the fix round: `test/unit/move-kind.test.ts` adds a pin on the memory a meaning change writes and compares the rest as before; `test/postgres/hold-edit.test.ts` adds one case. Neither is weaker.
- Not run by me; the record's measured kills are placeholders until `__GATES__` is filled.

## ci.yml Critical read

`git diff 816ec676e..573508675 -- .github/workflows/ci.yml`: `153,` added to the PostgreSQL matrix and one step "Run PostgreSQL shard 153" calling `corepack pnpm test:postgres:153`. No trigger, permission, secret, runner, timeout or other job changed. Clean, apart from the number (M3).

## Round-1 findings

H1 closed (apply and form; test 223-251 now asserts the refusal). H2 closed (two members, two publishes, rule C; unit 644-770, PostgreSQL case). M1 closed. M2 closed. M3 closed (shard 153, estimate 379 s). M4 built, with B1. L1 to L7 closed; L8 (the attribute tests keep a key the strict schema refuses) stands, harmless.

## Not checked

- Nothing was run.
- The draft service: how a draft on an older release is rebased, and how two drafts are joined. Import template and upgrade paths for the memory (above).
- That the load path calls `lineStockDeclarationProblem` on every activation (taken from the round-1 reading).
- The PostgreSQL test's new case beyond its title and control; the form in a browser.
- HOLD-WRITERS-1 beyond its tip's file list and its review's B1.

## Owner rulings

1. The memory has no way out (M2). Recommended: accept for now, name the follow-up "forget a remembered step when no open record stands at it".
2. Take steps edited while a customer-decided move starts at a removed take step (M1). Recommended: refuse that edit in `redeclareLineStock` at integration, so HOLD-WRITERS-1's narrow rule stays sound.
