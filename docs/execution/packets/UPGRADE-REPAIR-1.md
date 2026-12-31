# UPGRADE-REPAIR-1 — a company answers what stops its platform upgrade, itself, in Customize

Status: BUILDING
CI tier: pull request
Lane 2026-12-31, `packet/UPGRADE-REPAIR-1` from `packet/BATCH-296` b20d36da9. Critical: it decides what is live. Steps 2 and 3 of ADR-0085.
Which blocks make this, and can a company build it itself? None: this is Customize itself, the platform the blocks run on. No page, replay or answer names a kind, record type, field or trade.

## LIVE FROM THE FIRST DAY (slice 1)
- A company whose upgrade is refused or waits can go on changing its design on the version it has.
- People in the real sign-in are told that a new version is there, and who does the next step. No name of anything stands in it.
- What was prepared before such a change is prepared again by itself. Nothing else is live: answering (slices 2 to 5) stays closed there until its own yes.

Slice 1 is one commit, `SLICE 1 UPGRADE-REPAIR-1`, complete in itself: a fresh reader can judge that commit alone. How: a draft is compiled on its own retained base with the permissions the live design was compiled with (`#retainedBase`, `#acknowledgementOn`); what waits is prepared again after a go-live, a step back and in the staff worker's pass (`#prepareAgain`). A server that is OLDER than the live application still drafts nothing (`#assertMayDraft`): it does not know all that stands there.
Ran here: `upgrade-not-locked-out` (new; 138 s), `books-parts-older`, `customization-label-upgrade` on PostgreSQL; `upgrade-stands` (new), `staff-customize`, `customize-screen`, `upgrade-staging-retry`; both type checks, eslint, prettier; architecture files that name what it touches (one red that this sandbox always has: "matrix lock and legacy-process waits fail busy at their bounded deadline").

## FOR THE OWNER
No new table, right, setting or migration.

## Design (slice 0)
- **An unfinished answer is kept nowhere.** One page, one press; what does not fit comes back in the form as it was sent.
- **What an answer is.** The upgrade's own row carries `answers` beside the full `patchIds`: the change, member and edit; the findings it answers (code, subject) and the root of the version it holds from; `leaveOut` with every dependent part that was listed, or `change` with the replacement; and the digest of the words that were shown where something is lost.
- **Bound to the approval without a migration.** The approval names the upgrade by its ID (a foreign key; the row can never be updated). From slice 2 that ID is made FROM the row's bytes: a UUID of version 8 out of their SHA-256. A row with other answers, or without them, has another ID, so it is not the one that was approved; an ID of the older sort (version 4) may carry no answers. The answers also stand in the text that is approved.
- **The replay.** The recorded chain stays, whole and in order, and the old design is still made from it. Only what is made on the NEW version passes over what was left out, or makes the replacement. A live answer holds for good: the live design is without the thing. One that was given and not approved is taken again only for the same change with the same finding.
- **A change drafted after an answered upgrade** starts from the stored release, as every change does; its history is the chain as it was answered. **A second upgrade** starts from the answers of the live one, adds its own, and its row holds them all. **A skipped version** needs nothing: nobody approved it. **The step back** is the ordinary one: the row behind the release before says its own answers, or there is none.
- **Put away.** After the replay, whatever holds stored values in the live design and is missing in the new one is put back as `retired`, not required, on no page. No list of kinds: the two designs are compared. A choice or stage that goes while records stand at it is refused with their number: they are moved on first, on the version that is live.
- **What a kind says**, one member `takenOff`, beside what kinds state already: in `change-kinds/descriptor.ts`, and in `change-kinds/taken-off.ts` for the kinds without a descriptor; the type asks every kind for it. Either `cannot` with the reason, or: `says`, one plain sentence of what is not there any more; `decides`, what it holds: `nothing`, or a right, a check, money, stock (who leaves it out counts as one that decides); `fills`, the fields it fills in by itself; `running`, what can be under way in it. Room is left, and not filled, for how it is changed or taken off a live design, for old records when a change asks more, and for what comes back when it is added again.
- **What decides is not left to that word alone.** The old design with and without the change is compared as well: an act, right, check or posting that stands in both and says less without it counts, whatever its kind says. The words come from the renderer of every other change.
- **What is under way.** A running clock of a block that goes: refused with their number (without its act nobody could stop it). A record at a stage that goes: refused with their number. A workflow that waits: as at every go-live today, its run can only be cancelled. An open approval of a step that goes: the record goes on without it, and the page says so.
- **Leaving out can ask more.** A must that stays while what filled it in goes: said before the press, and never advised.
- **Faults of ours** (`KIND_NOT_ADMITTED`, `CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE`, `WHOLE_PACKAGE_FAILURE`): said so, no answer offered.
- No migration is needed for any of it.
