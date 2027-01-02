# CURE-1: a fix is offered where a set-up has a fault

Status: BUILT (closed: the switch for the real sign-in is off)
**Work in progress, stopped on Jan 2, 2027.** The last commit is not tested as a whole and not accepted. It takes the fixes that change stages out (`OF_STAGES` in `config-cure.ts`), and the text below is not brought up to that.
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

## The musts
| | Kept by |
|---|---|
| Removes the fault and brings no new one | check on the copy, compiler, check on the drafted design |
| Asked by name; nothing goes in alone | there is no way to apply one without a press and an approval |
| C1: a reason an action asks for | carried along; one that is lost is told, and so is each person who is asked for a yes no more |
| C2: whatever differs | six harmless parts of the design are listed; all else is told, also parts of next month |
| C3: a stage reached round a check | every stage on a new way is held against the old ways from the same place, or else against all that lead there; then all ways are walked again, and what was asked is let go of where it can be written again; all of it stands in the question itself |
| Never | takes live data away or keeps it in another way, gives or widens a right, hands a role what was taken from it (in two steps too), opens a link by which a role sees its own records, moves a record to another company |

## Proven
- **All 63 set-ups with a fault on purpose** (`config-cure-expected.ts`; the 28 wrong designs of the reader and one more of its own are among them): 28 get a fix, 19 a plain "no fix known", 7 are no fault for today's check or only a hint, 6 cannot be stored, and 3 Customize refuses, so nobody gets there.
- **The repository's own set-ups:** see the table below; measured with `config-cure-designs.ts`.
- **On PostgreSQL** (`config-cure.proof.ts`, five kinds of fix: a must from now on, an earlier action asks, the same before an open rule, a new way to a stage, a rule comes off): refused before; fix live; no stored row of those records differs, in 539 tables; the same records go on; taken back. By hand on one machine.
- `setup-findings` and `staff-setup-findings` on PostgreSQL press it on the pages, with the switch on and off.
- 14 deliberate breaks go red (`CURE-1.expected-red.json`).
- The thread also runs in the built program.

## Decided
- A fix does not take the place of an open change: what that change lets go of would be lost unsaid.
- **A right is never given by a fix.** Where nobody may do something, a person gives the right on the page of the roles. The tried version of December did it; it is out. "Whoever asks may approve it too" gives no right, and the question says that no second person looks at it then.
- The tried version's fix for somebody's own code is out: whoever wrote it mends it.
- C1's first hazard is gone by itself: since CHANGE-ACT the platform keeps the reason when an approval is taken off. So it has no break of its own; the break is on the telling.

## Not proven, and open
- A workflow or a message that starts when a record gets to a stage starts again on a new way back to it. The fix does not say so.
- A must that the open change itself makes and that a button leaves empty gets "no fix known", though the box could stay empty.
- A fix only for what the check tells. Seven of the reader's designs are a hint today, or no fault.
- "No fix known" is the answer where only a person can give a right, a type or a mended program, and where two rules contradict each other and both are live.

- The check itself never ends on a ring of links that are all musts (`config-walk.ts`, older than this). A fix that would close such a ring is left out; where a set-up has one already, GATE-1 says that it was not checked. To be mended there.

## For whoever lands it
- `customization-service.ts` and `customize-screen.ts` are open in other batches: lines were added, two were changed in neither's own part.
- **General parts** (Critical): `setup-cures-page.ts` has two addresses (`of`, `fault`), listed in `general-blocks.baseline.json`.

## Test it yourself
In the demo: Customize, add a step to an action over a link that may stay empty, open its review, press "Look for a fix".
