# OWNER-WHEN-STUCK-1: the owner approves our new version where everybody who can approve made changes

Status: BUILT
CI tier: pull request
Branch `packet/OWNER-WHEN-STUCK-1` from `packet/BATCH-304` 2654399549. Critical: who may approve. Migration `0498_owner_when_stuck.sql` (provisional number).
Which blocks make this, and can a company build it itself? None: approving a version is the platform the blocks run on. No page, record type or trade is named.

## FOR THE OWNER
- **You said on 31 December 2026: "Owner, when stuck. The owner may approve, but only if nobody without own changes can."** From the day this lands it is so in the real sign-in. It opens nothing else.
- Before, where two people could approve and both had made changes, nobody could take our new version. Now the owner finds it on Decisions and approves it with their passkey.
- **As soon as somebody without a change can approve, it is theirs**, also while they are getting a new passkey. The owner is told so and waits.
- The page says: "Everybody who can approve a new version has made changes that this one carries, so you are approving it yourself, as the owner. Nobody who made none of them has checked it. To have somebody else check, name a second approver who has made no changes." It names the others who can approve.
- Kept for ever with the approval: that it was given this way, who else could approve and had made a change, and who could and left in the last 30 days.
- Another approver who made a change still may not; they read that the owner can. A company's own design still waits for the second person, whatever that person made.
- **The worst it could do**: a version is approved by the owner although somebody without a change could have. That is asked at three places, and the last is the database's own row.
- **New in the database**: three functions that no login may call (`staff_upgrade_maker`, `staff_upgrade_approver_rows`, `staff_owner_decides`). No table, column, right, login, setting or clock.

## How
- `staff_owner_decides` is the one question. For a design it is `staff_sole_owner` of 0209, word for word as it was; so it is for an upgrade where the owner is alone. Only for an upgrade it goes on: the owner's seat, the right to approve, a person, and everybody else who could approve it made a part for certain.
- Asked in `staff_release_target` (the review, the press, the verifier, the list on Decisions) and in the trigger of the approval row. Both are stated whole again from 0481. The row also refuses where the reason that was signed is not the one that holds now.
- `staff_upgrade_maker` answers NULL where nobody can tell. `staff_upgrade_made_by` (0481) makes that TRUE and keeps a maker away, as before; here it is FALSE, and the owner waits. `staff_design_approver_rows` and `staff_design_approvers` are untouched (0486 asks them).
- The word is `owner-when-stuck`; `staff-decisions.ts` knows the two words and lets no third through. The notice on Customize, the list of what one person approved and the refusals on Decisions say the same.
- An owner who waits for somebody in recovery reads the name of that person only, not of those who made changes too.

## Controls (`test/evidence/OWNER-WHEN-STUCK-1.expected-red.json`, 6)
`stuck-only-without-another`, `stuck-cannot-tell-waits`, `stuck-row-asks-again`, `stuck-never-a-design`, `stuck-only-the-owner`, `stuck-makers-recorded`. Eleven older ones that quote the two functions name 0498 now; five of them follow a changed text: `author-reviews-own-design`, `role-self-approval-accepted`, `sole-owner-row-recheck`, `sole-owner-recorded-reason`, `sole-owner-no-upgrade`.

## Gates (this sandbox: PostgreSQL 16, Node 22.22.2)
- PostgreSQL, 0 failed: `staff-owner-when-stuck` (new, with the owner and the other approver in a browser), `staff-owner-answers` (new), `staff-sole-owner-upgrade`, `staff-second-approver`, `staff-upgrade-storage-waits`, `standing-authority` 15, `program-door` 28. `staff-sole-owner-approval` ("sole owner may approve"), `staff-owner-activation` and `staff-published-assignment-part-3` (their named tests) green with the controls below.
- Controls run red for the reason they name, and restored: the 6 new ones and the 5 with a changed text. The six others that only name another file were checked by text, not run.
- Unit: `upgrade-stands`, `sole-owner-sentences`, `customize-screen` and nine more that name what is touched. Both type checks, declarations, eslint, prettier, `regen-shared --check`, `check-expected-red.sh`, `check-records.sh`.
- Architecture, those that name what is touched. Red here and just as red on the base: four cases that need a real Docker, and four of `test-lock-observability`.
- Not run: the whole suites; the migration on a database with data of a customer (there is none).

## Decisions, one line each
- Somebody who only made the release itself, and no change or answer in it, counts as one who can approve, and the owner waits. In the sign-in the worker makes it, so nobody meets this.
- Where the only approver made a change and has no owner's seat, they now read why nobody can (`staff-sole-owner-upgrade` said only that it is refused).
- Pressed, and before it is recorded one more approver who made a change is added: the signed words are others then, it is refused as 'reviewed decision changed' and the owner presses again. ANSWERS-SIGNED-1 writes "not recorded, and why" for a yes that is refused for good; whoever joins both sees that 'reviewed decision changed' is among its reasons.
- An approval given is void when who may approve changes before it is live, as before; the owner then presses again.

## Found, not mine, on the board as `open-answered-version-cannot-be-recorded`
Answering a new version is closed in the sign-in. Once it is opened, no answered version could be recorded there, whoever approves it: the verifier renders the text without the answers and refuses. It fails on the safe side. So `staff-owner-answers` goes with the owner's own answers through the review, the press and the database's yes, and asks the approval row by itself; from there to live could not be tried.

## Read
ACCEPT at 1cf9955eb0 (`claude/review-OWNER-WHEN-STUCK-1-1`), no musts, three shoulds. The first is cured: an approver no longer reads that the owner made a change where the owner made none. The second stands under Decisions. The third was this record.

## Test it yourself
1. In a company with two people who can approve, let each make a change live. Start a server with a newer version of ours.
2. The owner opens Decisions, picks "New version of the application" and reads the sentence above; "Approve this new version myself" takes it live. The other person does not find it.
3. Name a third person as second approver before that: the owner does not find it any more, and the third person does.
