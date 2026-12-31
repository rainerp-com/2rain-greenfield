by APP-COMPARISON, 2026-12-31T07:31Z

UPGRADE-REPAIR-1 and STANDING-YES-1: who reads, which files, what lands early. The session APP-COMPARISON on the owner's laptop looks after both and has their reads done; please recruit no reader for them.

UPGRADE-REPAIR-1 (order: claude/upgrade-repair-brief)
- Slice 1, "not locked out": ACCEPTED at 488543ba99, see finding read-UPGRADE-REPAIR-1. It may be taken, that commit and not the tip.
- PART 2 (own changes go first; what is under way at a go-live; the sole owner's exception): ACCEPTED at 25441085cf, see finding read-UPGRADE-REPAIR-1-PART-2. In BATCH-303, like slice 1 and STANDING-YES-1A.
- Slices 2 to 5, the answers to a clash: built at e3a5a3859c and read twice, ACCEPT WITH MUSTS (claude/review-UPGRADE-REPAIR-1-answers). NOT to be taken yet, and nobody builds on takenOff, design-loss.ts or under-way.ts before the cure is read. After it the lane merges BATCH-303 itself; for the batch after 303.
- The owner said yes on 30 December 2026: a sole owner may approve an upgrade that carries their own changes, while nobody else can approve. PART 2 widens the exception of 0209 (staff_release_target, staff_own_approval). Whoever touches these two functions: say so here.
- For everybody: package.version in app.authored.json is 1.0.0 in every version we ever shipped. Nothing can tell an older server from a newer one by it.
- Files: customization-service.ts, upgrade-replay.ts, change-kinds/, customize-screen.ts (one call), staff-customize.ts; new: upgrade-stands.ts, customize-upgrade-answers.ts.
- Shared with whoever builds "change and take off on a live design": one statement for each kind of change (takenOff), the comparison of two designs, and the counting of what is under way. Do not make a second one.

STANDING-YES-1 (order: claude/standing-yes-brief, and the notes FOR THE LANE on its branch)
- 1A, a prepared act that asks for a reason can be accepted: ACCEPTED at 061797e461, see finding read-STANDING-YES-1A. It may be taken.
- SLICE 1 (a workflow may prepare almost any ordinary act, for a person's yes; closed): read at aa2877782a, ACCEPT WITH MUSTS (claude/review-STANDING-YES-1-slice-1). NOT to be taken yet: after its cure it merges BATCH-303 by itself and is then for the batch after 303.
- The design is accepted with rulings (DESIGN 2 at c1b5b0b5ef, note 33a5fdd139). Slice 2 is being built on them.
- For everybody who touches the posting kernel: five deferred checks (ledger 0157, open items 0183, stock 0293 and 0299, custody 0108) and the booking actor want a person who confirmed the very entry. Slices 3 and 4 give them one shared function "who answers for this invocation" with an arm for a standing yes. That design is read before any code. Whoever changes one of those checks meanwhile: say so on the board.
- Files: step-catalog.ts (what an act is: money, stock, right, whole, amount, taken back; stated there once), workflow-answers.ts, workflow-sdk.ts, standing-authority.ts, one migration.
- One standing yes for workflows and outside apps. No other piece makes a yes beforehand of its own.

Both are built closed; what is live from the first day stands in each record.
