# CURE-1: a fix is offered where a set-up has a fault

Status: WORK IN PROGRESS (closed: the switch for the real sign-in is off)
**Recovered on Jan 2, 2027.** The last Claude commit is not tested as a whole and not accepted. Changed-stage fixes are excluded from every live offer; the last reads and full checks are still owed.
CI tier: pull request
**For the owner.** Where the review of a change, or the list of what is live, says that something will not fit, "Look for a fix" stands beside it. Each fix is asked by itself, with everything it changes. A press writes an ordinary draft; a person still reads and approves it.
- **An example:** "Drop" needs the box "Crew", and nobody can fill it in once the trip is out. Offered: *"Leave" asks for "Crew" itself, and is refused without it.* Or: *"Crew" has to be filled in on every new Trip from now on. Those that are there already may go on without it.*
- **What people notice from the landing on:** in the real sign-in nothing. In the local demo: the link, and the page behind it.
- **To turn it on:** `SETUP_CHECK_TOLD` (GATE-1) opens both. That commit is not made here. Then a signed-in author is offered only the kinds of change that are open to them; that there are others is said, and nothing else of them.

**RULE ZERO. Which blocks make this?** The changes of Customize and nothing else, found by what a need asks (`Want`, `Where`), never by the name of a block, a type or a trade. A made-up block that nobody knows gets its fix too (test). Migration, right, table: none.

## How
| Step | Where |
|---|---|
| Ways to put a fault right, each tried on a copy, the whole check run again | `config-cure.ts` |
| What a fix really changes, read from the two designs; why one is never offered | `config-cure-changes.ts` |
| One round in a thread; what goes to the page | `config-cure-told.ts`, `setup-cure-worker.ts` |
| Each fix that was found is tried as an ordinary draft, up to the moment it would be saved; that design is checked once more, every rule is asked of it again, and what is told is read from it | `setup-cures.ts`, `setupCures` in `customization-service.ts` |
| The page and the press; the press sends the change through `draft` like any form | `setup-cures-page.ts`, `customize-screen.ts` (lines added) |

- **Time:** the page waits 3 s, then says it is still looking; it goes on behind it and is kept in memory for that person. One look at a time, three may wait, 60 s for a thread, four minutes for all. One person has one look at a time. What took long and came to nothing rests for ten minutes.
- **How a fix goes:** with the open change, or first. A rule on an action is drafted by itself, so its fix goes live before it, and the page says so.
- **No change to the way a record passes through its stages is offered.** A new action, a new way to a stage and opening a stage for editing remain only under the tests' explicit `stages: true` option (`OF_STAGES`). The fifth read found conditional and calculated checks whose truth may not survive a stage change. Do not open these fixes on a passing example alone.

## The musts
| | Kept by |
|---|---|
| Removes the fault and brings no new one | check on the copy, compiler, check on the drafted design |
| Never offers a draft that newly becomes uncheckable | the draft reader compares the authored definitions, independently of the stored-form checker; already unknown types remain unknown, not new faults |
| Asked by name; nothing goes in alone | there is no way to apply one without a press and an approval |
| C1: a reason an action asks for | carried along; one that is lost is told, and so is each person who is asked for a yes no more |
| C2: whatever differs | six harmless parts of the design are listed; all else is told, also parts of next month |
| C3: a stage reached round a check | every stage on a new way is held against the old ways from the same place, or else against all that lead there; then all ways are walked again, and what was asked is let go of where it can be written again; all of it stands in the question itself |
| Never | takes live data away or keeps it in another way, gives or widens a right, hands a role what was taken from it (in two steps too), opens a link by which a role sees its own records, moves a record to another company |

## Evidence and what is still owed
- **All 63 set-ups with a fault on purpose** (`config-cure-expected.ts`; the reader's wrong designs are included): the current table expects 25 cases with at least one fix, 22 with no known fix, 7 with no fault or only a hint, 6 that cannot be stored, and 3 that Customize refuses. One case with a fix also has another finding with no fix. The full named `config-cure.test.ts` table passed all 64 tests (63 cases and table coverage) at `a6c9a2bfdc` in [hosted proof 53266546432](https://github.com/rainerp-com/2rain-greenfield/actions/runs/53266546432).
- **The repository's own set-ups:** the helper `config-cure-designs.ts` walks them by live and open changes. Its measured table was not left in the branch; it must be reconstructed, not inferred from the 63 cases.
- **On PostgreSQL** (`config-cure.proof.ts`): four still-offered kinds of fix, a must from now on, an earlier action asks, the same before an open rule, and a rule comes off. The former `cure-way` stage-changing case is out. The four proofs compare the stored rows of the same records, continue their work, and take the fix back. Hosted proof `53266546432` at `a6c9a2bfdc` passed `cure-asks`, `cure-first`, `cure-off` (538–539 tables compared, publication and taking back); failed `cure-must` (expected must-on-new link absent, dropping the linked action was offered). This is the same missing cure as the page test below.
- `setup-findings` and `staff-setup-findings` on PostgreSQL press it on the pages, with the switch on and off. Hosted proof `53266546432` at `a6c9a2bfdc`: staff passed 3/3, page suite failed the specific CURE press subtest (6/8 including failed containing test). The page offered dropping the linked action and its consequences but did not offer the expected must-on-new link. Local detached PostgreSQL tracing reproduced the same failure: the safe cure was found and compiled, removed the fault, and brought no new proven fault, but the authored check gave `relations.olderMayLack` no declaration and called both made-up types unknown. The generic record contract already asks `mustBeGiven` on create; it now truthfully names the `newOnly` answer of fields and links, while `whenEdited` stays explicitly open until edit refusal is fully modeled. The actual draft guard and original PostgreSQL assertions are unchanged. Focused unit red-first reproduced both unknown type and lost safe offer, then both passed with the declaration; the edit-time fixture keeps both marks unknown. The final actual page/live PostgreSQL reruns and fresh source review are owed. Unit `config-cure-rules` 32/32, `setup-cures` 11/11, `setup-findings` 19/19 also passed on that exact tree.
- 20 deliberate breaks are now declared (the two new-only named-key controls await their exact runner). Of the earlier 17, at production commit `6302e07856`, [eleven ran green](https://github.com/rainerp-com/2rain-greenfield/actions/runs/53249435803), with six declarations incomplete. At `7fdf4492c0` (manifest-only change), [three more ran green](https://github.com/rainerp-com/2rain-greenfield/actions/runs/53250377065); three restored 32 tests green but also killed undeclared tests. The revised `cure-tells-the-way-round` exact kill set passed on local detached `c2826dde77` (12 killed, 32 restored passing, exit 0); the other two revised kill sets passed in [hosted controls 53266910423](https://github.com/rainerp-com/2rain-greenfield/actions/runs/53266910423) at `a6c9a2bfdc`: `cure-asks-about-the-way-round` (11 killed, 32 restored), `cure-says-what-can-be-written-again` (5 killed, 32 restored). The same run repeated the three affected draft checks (`cure-reads-the-draft`, `cure-is-tried-as-a-draft`, `cure-is-checked-once-more`), each one killed and 11 restored. All five selected controls and their aggregate gate passed.
- Local red-first on a real authored Lens design: an otherwise curing server draft added code on a previously checked type; the original fault was gone and no new proven fault existed, but Lens was now unknown. Old code offered it. The draft reader now refuses newly unknown types; `setup-cures.test.ts` passed all 11 tests including that regression and an already-unknown case (31.875 s). The new control `cure-draft-is-still-checkable` reproduced its exact expected red (one killed), then restored all 11 unit tests green at `c2826dde77` on the local Dot lane, exit 0.
- Fresh independent source read: ACCEPT at `35444f2904`, including general blocks only, the closed stage-changing offers, the authored unknown guard, rights and scope. No blocking must. A future check of authored new faults and lost capabilities was suggested without a concrete failure. The exact named checks and controls are recorded separately; the PostgreSQL proof and page failures must be resolved, and joined CI remains owed.
- [Declaration build at `175ee0ab5e` failed TS2742](https://github.com/rainerp-com/2rain-greenfield/actions/runs/53242934837); `344df9cb95` made `inThread` / `curesInThread` named functions. Actual local declaration-emitting `pnpm build` passed on Node 22.22.2 at `240fed2e94` (production code unchanged from `7fdf4492c0`). The final named hosted `build` and `typecheck` both passed at `a6c9a2bfdc` in run `53266546432`. The inherited record-claim findings are separate from CURE-1; the local historical record scan was stopped after its inherited warnings.

## Decided
- A fix does not take the place of an open change: what that change lets go of would be lost unsaid.
- **A right is never given by a fix.** Where nobody may do something, a person gives the right on the page of the roles. The tried version of December did it; it is out. "Whoever asks may approve it too" gives no right, and the question says that no second person looks at it then.
- The tried version's fix for somebody's own code is out: whoever wrote it mends it.
- C1's first hazard is gone by itself: since CHANGE-ACT the platform keeps the reason when an approval is taken off. So it has no break of its own; the break is on the telling.

## Not proven, and open
- A workflow or a message that starts when a record gets to a stage starts again on a new way back to it. The fix does not say so: those ways are not offered.
- A must that the open change itself makes and that a button leaves empty gets "no fix known", though the box could stay empty.
- A fix only for what the check tells. Seven of the reader's designs are a hint today, or no fault.
- "No fix known" is the answer where only a person can give a right, a type or a mended program, and where two rules contradict each other and both are live.

- The check itself never ends on a ring of links that are all musts (`config-walk.ts`, older than this). A fix that would close such a ring is left out; where a set-up has one already, GATE-1 says that it was not checked. To be mended there.
- In the stored-form checker, compiler-derived detail can already make otherwise followable types unknown; directly rejecting its new unknown reports also rejected valid cures in this packet's tests. The new draft-reader comparison of authored definitions closes the specific offer hazard without changing GATE-1 or STOP-1. The inherited stored-form checker issue remains open.

## For whoever lands it
- `customization-service.ts` and `customize-screen.ts` are open in other batches: lines were added, two were changed in neither's own part.
- **General parts** (Critical): `setup-cures-page.ts` has two addresses (`of`, `fault`), listed in `general-blocks.baseline.json`.

## Test it yourself
In the demo: Customize, add a step to an action over a link that may stay empty, open its review, press "Look for a fix".
