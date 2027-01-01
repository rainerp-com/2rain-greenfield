Verdict: ACCEPT
908cc4063ad9474669696273bc4bdfd0cb9aeef4

The one read of ROLE-OUTLIVES-1, against its base 955b5576ec, by READ-ROLE-OUTLIVES-1, who wrote none of it, nor of PROGRAMS-ROLE-1. By git only; I ran nothing. What the record says is green I take from the record.

## Musts

None. I found no order of taking off, putting on, stepping back, resting, changing in place, choosing and signing in which something works with a RIGHT that was not signed for it.

## Shoulds. They hold no landing; 1 and 2 before the word `programs` is opened

1. **Two at one moment: a yes that says "it stops" and does not stop it.** `workflow_role_put` reads `last` before it drops the open choice, and the mark of the new choice is taken from that `last` (0512, the exchange `CASE WHEN chosen IS NULL THEN last.left_at END`). Signing holds the release pointer only shared and does not take the advisory lock of the put, so the two can overlap:
   - An old role stands there, marked, and another workflow has the ID. Owner A signs a new role for it. At that instant owner B presses "take it away".
   - B has read `last` (the old one, marked), then waits for A's row. A commits. B's UPDATE finds nothing open any more, and B's choice is written with the mark of the OLD role.
   - The page that B signs reads the role that counts now and says rightly "It stops at its next step, also a run that is under way". After B's yes the signed row has the mark and the robot holds nothing, so `workflow_role_gone` answers false: the workflow goes on with every step that asks no right (a proposal, a wait).
   - No right is used, and it takes two acts within one short transaction, hence no must. Cure, one line: read `last` after the UPDATE that drops the open choice; by then whoever was signing is done. A test with two connections.
2. **Taking a workflow off and putting it back ends "its role was taken away".** An owner takes the role away: it stops, also a run under way. Then the workflow is taken off and comes back by a step back. The mark is set on the signed "no role" too, so `workflow_role_gone` turns from true to false. New runs do their steps without a right, and an old run of that same version, which the go-live had put to rest as `stale-release-pin`, can be let go on by whoever may, and what it asked for is open again. Before this work both stood still. The record decides the first ("like a workflow that never had a role") and does not name the second. Cure: say it in the record, and in the sentence of the page that takes a role away. Keeping the mark off such a row is no good by itself: another workflow that needs no right would stand still, and the list would say that it needs none.
3. **What the person signs is true, but leaves out one thing.** Where another workflow has the ID now and the old role is taken away, the page to sign says "Nothing works with it, and this takes it away". That yes also ends the standstill of the workflow that is there now: it starts to do its steps that need no right. The list says so, the page to sign does not. One sentence, where the ID is live.
4. **Roles left behind before this migration are not marked by it.** The mark is set by the next go-live. If that very go-live brings another workflow under the ID, it works with the old role at once, which is the fault this cures. Only a demo store that ran 0510 without 0512 can have one. Cure: the same UPDATE once in the migration, for the release that is live; or land the two together.
5. **The list stays, its button cannot be put back.** After the last workflow is taken off, the source "Clocks" is there only where a list over it is, and `looksAfter` in `step-catalog.ts` still offers "Give it a role" only while a design has a workflow. A company that has the list without the button, or no list, sees the role or not even that, and has to save some workflow first to be able to take it away. Nothing is lost for good. Cure: offer both as well while the list is there, or say it in the record.
6. **Tests.** Missing: two companies with a role for one workflow (the go-live has to mark both, and a yes in one may not free the other); an old run after a step back; should 1. The code reads right for the two companies.

## What was asked, point by point

- **RULE ZERO:** kept. A source, a column's answer, the same button. No workflow, type or page by name. No new act, page or block.
- **Only what was signed for it.** Worker and gateway: `role_gone` is computed with every load of a run, before any step, and the mark is set in the transaction that moves the pointer. So no run of the new version can be loaded that does not see it, and a run of the old version fails at its pin. A new yes has no mark and counts from then on; the go-live and the signature stand in line at the pointer.
- **The step back** brings the same release again. Its workflow was away in between, so it is marked and needs a new yes. An old run that is let go on is held by the same question. With a new yes it goes on with the new role, for the same program: right.
- **Resting, changed in place:** the design is asked and not `workflow_definitions`; one that rests stands in the design and keeps its role. Taken off and put on in ONE change is a change in place, and the review says that such a version keeps the role. True and told.
- **Choices that wait.** A "give" is dropped when its workflow goes. A "take away" stays and gets the mark, with the signed one beside it. The mark can be set once and changes nothing else (`workflow_roles_fixed`).
- **Is what is signed true.** The terms are read again when the yes is applied, and the digest of ALL of them is compared. So a page read before a go-live that changes the sentence signs nothing and has to be read again. Except should 1, no sentence was found false.
- **A right that no owner sees.** The second half of `workflow_role_standing` lists every workflow that ever had a signed choice in that company, whose last one is a role that its robot still holds, and that is not live with a start that takes a role: gone, resting, or started by a clock, an email or a file. With the first half nothing falls between. See should 5 for the way to the button.
- **Who sees more.** The filter is that of 0510, for both halves: who may stop workflows, or whose workflow it is, in their own company. They now read the role of one that rests or is gone. Taking it away is an owner's alone, asked again in the put and at the signature.
- **The word off.** Put, list, terms and signature refuse as before; the reader asks the word before it asks for roles. The go-live looks for a row and finds none. What was signed while the word was on gets its mark also while it is off: right.
- **Locks.** Pointer, then choice, then membership, everywhere that touches a choice: put, terms, consume, go-live. `staff_decision_terms` held the pointer before the terms already, so the new line there is a second belt. No ring found. The go-live runs READ COMMITTED and reads after its lock, so it sees a yes that was given while it waited.
- **Should 2 of the older review** (the three missing controls) is done, each against the line that decides. The replacement of each leaves the rest of the question standing, so it turns red for its reason.

## For the joiner

- The migration becomes 0515 or later and stays after 0510. It exchanges text in `workflow_roles_fixed`, `workflow_role_put` and `workflow_role_terms` and fails loudly if somebody changed those lines. `workflow_role_gone` and `workflow_role_standing` are stated whole: a change of them by another packet between 0510 and this one would be lost without a word. At 955b5576ec there is none.
- The change of `ci.yml` is the numbers and estimates of the shards, no more. Generate it again after the join.
- The pinned control `role-outlives-says-it-runs-on` and the count of 3346 meet whatever else adds controls in the batch.

## For the owner

Nothing opens. New: one column (when a workflow was taken off), one function that no login may call, run by the database at each go-live. The list "Clocks" shows a role whose workflow is gone or rests, and stays after the last workflow is taken off. The record's list is complete.
