# STOP-1: a proven fault does not go live, and a small fix goes in alone

Status: WORK IN PROGRESS, stopped on 2027-01-02. Both halves as they were on CURE-1 at 3700a4ce95; the first half has moved on in packet/STOP-1, and this branch is only the source of the second half (small fixes). Both switches are off.
CI tier: pull request
**For the owner.** Rain already says on the review of a change what in it will not fit. With the first switch on it also holds such a change back until it is put right.
- **An example:** *This change cannot go live, because it brings one thing that does not fit. "Trim": "Lamp" has to be filled in, because the action also does something there. Let "Trim" ask for it itself, or make it a must. Nothing was changed.* On the review each one stands with the page where it is put right, and there is no Approve.
- **A small fix:** with the second switch on, a star that a new record type of yours needs is put on its box while you save. One line says so, and a button opens your change without it. Every other fix is asked as today. Nobody approves less than before.
- **What people notice from the landing on:** nothing. Both switches are off, and no word, row or question is another one.
- **To turn them on:** `SETUP_FAULT_STOPS` and `SMALL_FIXES_GO_IN` in `packages/postgres-provider/src/setup-stop.ts`, each by your own yes and in a commit of its own. The first one only together with `SETUP_CHECK_TOLD`; a test holds that.

**RULE ZERO. Which blocks make this?** The one check of a set-up (`config-check.ts`) and the fixes of CURE-1. No record type, page, kind of block or engine is named. Migration, right, table: none.

## What stops, and what does not
| | |
|---|---|
| Stops | a fault that the check proves (`isFault`) and that this change brings |
| Never stops | "not known", a hint, a check that broke twice or ran out of its time; what a fault says of what is good to know now (`later`, `back`) |
| Told apart | a fault counts only when the same one (`faultKey`) does not stand in the live design. It is exactly what the review shows under "This change brings". So a company that is live with a fault changes everything else as before |
| Never asked | a step back and a recovery, for they are the way out; our own version at a first start |

## Where it is asked
| Road | At |
|---|---|
| The demo and the command line | `approve`, before anything is prepared |
| The real sign-in | the press "Send for review", the worker that prepares it, the yes of the reviewer, each in `customization-service.ts` and `staff-decisions.ts` |
| A new version of ours | before it is put up; the owner reads why on Customize |
| All of them | once more in the transaction that moves the live pointer, after its lock (`release-activation-service.ts`) |

- **Two people at once:** the two designs are read on the locks of that transaction. The check takes seconds, so it never runs inside them: where the answer for these very two designs is not there, the transaction ends with nothing done, the check runs, and the transaction starts again (`askingSetUp`).
- **No turn or no time** is no answer: it is asked again in a moment, and the yes stays usable.
- **What somebody may not see** is counted ("One of the things that are in the way is about something you may not see") and never named.

## What may go in alone
One line, in `packages/customization/src/fix-alone.ts`: the star on a box of a record type that the change itself makes.
- A line says of money, stock, rights, company and stored records that it touches none of them. One that leaves it out counts as one that does.
- The two designs are compared part by part beside that. Any other difference, in a part that nobody listed as well, has the fix asked.
- A type that was live once and was taken back has its records yet, so it is asked.
- The fix is an ordinary draft of the person who saves. What the assistant drafts and what a page offers is left alone. Three fit into one change; after 20 s without an answer the change stands as it was sent.
- Of the other fixes that are known none qualifies: each gives or takes a right, changes a step, or closes something for records that are there.

## Claims and what proves them
- **Each known design has its answer with the switch on and off** (`test/unit/setup-stop.test.ts`): all 29 on the list of the first reader (12 stop, 15 go, 2 Customize itself refuses), the faults on purpose (six do not stop: they hang on who works there or are only good to know), the ten that work, and the fourth reader's pairs.
- **On PostgreSQL:** `setup-stop` (yes, go-live, two people, a live fault, steps back, a small fix), `staff-setup-stop` (each step of the real sign-in, and the same yes goes live with the switch off), `setup-stop-upgrade`.
- **27 deliberate breaks:** `test/evidence/STOP-1.expected-red.json`.

## Left open, for the opening
- **The last proof waits for PICK-2:** that no described engine gives a false fault with every choice. Until then the first switch stays off.
- **For the owner's question:** four designs that somebody meant to be right still read as a fault, by rulings of the earlier packets: U11, P01, 27 (approval) and 31 (rule) in `test/helpers/config-reader*.ts`. They would be stopped.
- The check takes it that somebody works in every role. A change that only fails because of who works there is told and not stopped.
- A yes that is refused late in the real sign-in reads "approval refused" on Decisions; why stands on the change. Its words are a closed list of the database, and no migration was made for it.

## Test it yourself
Both are off, so nothing is seen. In a copy of your own, with the first switch on: Customize, add a step to an action over a link that may stay empty, and open its review. There is no Approve, and what to do stands there.
