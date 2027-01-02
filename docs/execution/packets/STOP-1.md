# STOP-1: a proven fault does not go live

Status: WORK IN PROGRESS, recovered on 2027-01-02; source ACCEPT, database/control evidence still owed (closed: the switch is off)
CI tier: pull request
**For the owner.** Rain already finds on the review of a change what in it will not fit. With this switch on it also holds such a change back until it is put right.
- **An example:** *This change did not go live, because it brings something that does not fit.* Under "Does it fit together?" stands: *"Trim": "Lamp" has to be filled in, because the action also does something there. Let "Trim" ask for it itself, or make it a must*, with the page where that is done. There is no Approve until then.
- **What people notice from the landing on:** nothing. The switch is off, and no word, row or question is another one.
- **To turn it on:** `SETUP_FAULT_STOPS` in `packages/postgres-provider/src/setup-stop.ts`, by your own yes and in a commit of its own. Only together with `SETUP_CHECK_TOLD`; a test holds that.
- **The second half** (a small fix that goes in by itself) is a packet of its own, STOP-FIXES-1, for it needs the fixes of CURE-1. This half needs nothing that is not on main.

**RULE ZERO. Which blocks make this?** The one check of a set-up (`config-check.ts`, GATE-1). No record type, page, kind of block or engine is named. One address is new, `setup=version`, and it is there only with the switch on. Migration, right, table: none.

## What stops, and what does not
| | |
|---|---|
| Stops | a fault that the check proves (`isFault`) and that this change brings |
| Never stops | "not known", a hint, a check that broke twice or ran out of its time; what is good to know now (`later`, `back`) |
| Told apart | a fault counts only when the same one (`faultKey`) does not stand in the live design. It is exactly what the review shows under "This change brings". So a company that is live with a fault changes everything else as before |
| Never asked | a step back and a recovery, for they are the way out; our own version at a first start |

## Where it is asked
| Road | At |
|---|---|
| The demo and the command line | `approve`, before anything is prepared |
| The real sign-in | the press "Send for review", the worker that prepares it, the yes of the reviewer (`customization-service.ts`, `staff-decisions.ts`) |
| A new version of ours | before it is put up. The owner reads that it does not fit with what they have, and under "The new version: does it fit together?" on Customize what it is |
| All of them | before the storage of the change is touched (`#activate`), and once more in the transaction that moves the live pointer, after its lock (`release-activation-service.ts`) |

- **Two people at once:** the two designs are read on the locks of that transaction. The check takes seconds, so it never runs inside them: where the answer for these very two designs is not there, the transaction ends with nothing done, the check runs, and the transaction starts again (`askingSetUp`).
- **The company's publishing lock** is held while the check runs, as it is for every other check of a change today. An answer is kept by the two designs, so after a review it is there at once; the longest wait is 90 s, and then the yes stays usable and it is asked again.
- **What nobody knew before storage was changed** is remembered only for the same approved activation attempt, tenant, environment and pair of designs; a staff yes or another attempt still asks. No extra rights or stored rows.
- **What is kept names nothing.** A refusal is stored and read by people who may not see all of the design, so it only says that something does not fit. The page says what, by the measure of who reads, and counts what it leaves out.

## Claims and what proves them
- **Each known design has its answer with the switch on and off** (`test/unit/setup-stop.test.ts`): all 29 on the list of the first reader (12 stop, 15 go, 2 Customize itself refuses), the faults on purpose (six do not stop: they hang on who works there or are only good to know), the ten that work, and the fourth reader's pairs.
- **On PostgreSQL:** `setup-stop` (the yes, before the storage, the go-live by itself, two people, a live fault, steps back), `staff-setup-stop` (each step of the real sign-in, and the same yes goes live with the switch off), `setup-stop-upgrade` and `setup-stop-answers` (what each version and answer of it says).
- Of two people at once one is always late by the older rules, and has to send the change again: that is what the PostgreSQL test shows. That the transaction asks again of another live design is shown in the unit test.
- **24 deliberate breaks**: the original 20, two for the storage exception, and two for preserving both record identities on linked-operation hints. Two old breaks had drifted from source, now rebound without dropping their claims; actual red/restore runs remain owed. `test/evidence/STOP-1.expected-red.json`.
- **Off means off:** no `ask` is handed in, so no statement is sent; a unit test reads that, and GATE-1's tests are unchanged.

## What was read where
- **First reader, REVISE**, at `1aed5fb36e`'s parent `e7b8dde2ab` (on branch `packet/STOP-FIXES-1`, both halves together). Three musts: ask before the storage is altered, keep no names, no statement with the switch off. All cured, and the first half was then moved here onto main.
- **Second reader, REVISE**, at `6789d49e1b`. The three cures hold; no road to live is left unasked, and off is off. Two musts: the page of a new version could show what another version brings, and two breaks were not red as declared. Both are cured in the newest commit.
- **A third independent read is still owed**, at the commit that is to land. Recovery found the unknown-at-storage exception was shared by all matching designs and even staff approval; it is now bound to the exact activation attempt.

## Gates on the recovered code
- At `a7184679f4`, `test/unit/setup-stop.test.ts`: **117 of 117 passed** on pinned Node 22.22.2. Includes another attempt, tenant, environment and staff approval staying refused.
- At `ae7d7db3ab`, static expected-red validation: 22 of 22 STOP-1 entries and all 10,965 entries in 960 repository manifests name live source. This is not the red/restore run.
- Formatter and targeted ESLint passed on the recovered TypeScript changes, including the storage-ordering correction and its new PostgreSQL regression. Global typecheck hit Node's default 2 GB heap limit (exit 134); no type verdict yet. Retry with a larger heap under the shared test lock.
- At `f5e40128c4`, the full STOP unit file again passed 117/117 on pinned Node 22.22.2 (98.9 s). Fresh independent source read: **ACCEPT** at this exact head for landing closed, not a runtime or CI acceptance.
- At `8467134271`, local actual PostgreSQL `setup-stop` 8/8 passed (762.9 s), including the no-storage and completed-materializer proof. Hosted 53266549255 build/typecheck and three database files passed; the staff page test failed at its second review. The exact saved review may be temporarily pending; test-only `9659bad9ec` now waits only on that documented state and still requires every original checked-page assertion. The hosted reread 53271372305 revealed that revoking the draft's own type correctly prevents the saved review from opening (422). The revised test asserts that refusal, then hides the related caller type while leaving the saved draft readable and requires the same unnamed fault panel. Hosted 53272364947 then reached the hidden-fault panel but a linked hint still named the unreadable caller. The checker now attaches owning and related type IDs to advice, so the existing display filter can keep only what the person may read. The focused unit reproduced missing caller attribution on the old code and passed after the correction, including either hidden entity and independent readable advice. The two new controls and hosted staff page reread remain owed.
- Hosted 53266721475: three named controls succeeded; the final storage timing control and remaining controls are pending. Any executable change requires a fresh read. Nothing is claimed to have landed.

## Left open, for the opening
- **Recovery review (corrected in source, runtime proof owed):** preflight now captures its unanswered pair only in this call; it publishes the marker only after this exact approved storage attempt returns `READY_TO_SWAP` (including an exact completed-claim receipt). No-storage and failed/reconciling attempts do not publish. The new PostgreSQL regression uses real approval rows, injects a non-ready result at the materializer, asks the stored designs against the same attempt, then retries through real materialization and asserts the completed claim and live pointer. This local PostgreSQL proof passed at `8467134271`.
- **Restart limit, unchanged:** the marker is process-local and expires after ten minutes. Re-entry currently checks before the materializer even for a previously completed attempt, so a proven fault on retry already refuses; an unknown retry can recover the exact completed-claim receipt and publish a new marker. A direct kernel retry on a different process has no marker and may refuse at the switch. No durable exception is claimed or introduced.
- **Version visibility:** a candidate-only new record type can be missing from the live design’s hidden-name filter, so its name might show in the version findings. Resolve candidate visibility before opening; no cross-tenant leak was demonstrated by the source read.
- **The last proof waits for PICK-2:** that no described engine gives a false fault with every choice. Until then the switch stays off.
- **For the owner's question:** four designs that somebody meant to be right still read as a fault, by rulings of the earlier packets: U11, P01, 27 (approval) and 31 (rule) in `test/helpers/config-reader*.ts`. They would be stopped.
- The check takes it that somebody works in every role. A change that only fails because of who works there is told and not stopped.
- A company cannot put right a fault of our own version. Today that version has none, and a unit test holds it.
- A yes that is refused late in the real sign-in reads "approval refused" on Decisions; why stands on the change. Those words are a closed list of the database, and no migration was made for it.

## Test it yourself
It is off, so nothing is seen. With the installed dependencies: `node --import tsx --test --test-name-pattern="what nobody could check before the storage was altered" test/unit/setup-stop.test.ts`. Only the exact attempt passes; other attempts, tenants, environments and staff approval refuse. It uses the test seam, not the switch.
