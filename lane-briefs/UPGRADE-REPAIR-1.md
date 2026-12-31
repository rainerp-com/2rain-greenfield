# UPGRADE-REPAIR-1: a company answers what stops its platform upgrade, itself, in Customize

Owner, 30 December 2026, told that a conflict is reported and cannot be repaired: "i want to fix this". This is step 2 of the build order of ADR-0085 ("Correct a refused upgrade") and, as its last slice, step 3 (the proof with five kinds of customization together). Neither was built.

You build it on the NEW branch `packet/UPGRADE-REPAIR-1`, made from `packet/BATCH-296` at exactly b20d36da9c0b83c9f8ec2d58e14bea5b199b07e8. **Read first, all binding:** `AGENTS.md`; from `origin/claude/lane-briefs`, folder `lane-briefs`: `RULE-ZERO.md`, `OWNER-RULES-1225.md`, `CI-RULES-1227.md`, and from `FIELD-MEANING-1.md` the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE. Then ADR-0085, ADR-0013, and `docs/execution/packets/WRITTEN-AT-APPLY-1.md` (it changed how a stored design is proved after ADR-0085 was written; where they differ, the newer one holds). Critical: it decides what is live, and a wrong answer can widen who may do what.

## 1. What a person has today, and what they get

A bakery put the field "Dock note" of ours in a part of its own, made a rule on it, and added a field "Crate count". Our new version takes "Dock note" away and brings a "Crate count" of its own.

- **Today:** a panel with a code and JSON, and nothing to press. Every start tries again and is refused again, and so is every later version. Worse: `#assertCurrentBase` in `customization-service.ts` then refuses EVERY new draft ("approve and activate the pending platform upgrade before drafting another change"), so the bakery can change nothing at all any more (`#draft` and `readyToDraft`; the one exception is `onlyKeepsActs`, which must go on working).
- **After this:** Customize says "The new version needs 3 answers from you. Your current version keeps working." Each stands in a plain sentence with the bakery's own words, what hangs on it, and what they can do. They answer all on one page, see the whole result as with any change, somebody approves it as always, and it goes live. One step back works as today. Until they answer they go on changing their design on the version they have.

## 2. Facts read on the base; look again before you build on them

1. `replayCustomizationPatches` (`upgrade-replay.ts`) already collects all independent conflicts in one go, with what depends on them (`blocked`). Keep that; the answers hang on its findings.
2. The chain of a live upgrade must be exactly the changes of the design it came from: `#state`, `#recordedState`, `#reproduceUpgrade` and `approved_changes` (0390) all compare `patchIds`. That is the guard against altered rows. Do not loosen it.
3. The upgrade row is written once, digest and all, and its CHECK (0121) allows further members in the payload, up to 64 KB. The approval names the row by foreign key.
4. Dropping a stored field or a record type is refused by the compiler (`COMPILER_STORAGE_TRANSITION_UNSUPPORTED`, `storage.ts`), rightly. A field with `lifecycle: 'retired'` keeps its column and leaves the projections (`projections.ts`). No change of a company can set that on its own field today.
5. Looking-only parts already give way (`company-code.ts` promise 8; workflows rest). They are no conflict and stay so.
6. In a signed-in store an upgrade is staged by the staff worker (`stageDraftedUpgrades`), and `staff-customize.ts` hands the page `upgradeRefusal: null`: a person there is not even told.

## 3. How it is made (rulings; if the code proves one wrong, STOP with the reason)

1. **The recorded changes stay as they are.** An answer never edits, removes or reorders a change. The upgrade's own row carries `answers` beside the full `patchIds`: the change, member and edit; the finding it answers (code, subject, the first base root it holds from); and the answer. Each later upgrade carries every answer still in force forward, so that one row says all.
2. **Two answers, for every kind of change alike:**
   - **Leave it out.** The change, or only the one edit of a layout or the one member of a set, is not made on the new version. What holds stored values is never dropped: it is PUT AWAY (fact 4), its values are kept, and the page says how many records have one. What depends on it is listed by name and left out with it, in the same answer, never in silence.
   - **Change it to fit.** Another change of the same kind takes its place from this base on, drafted with the form that made it, filled in with what was there, and checked by the same parser and applier. IDs of the company's own parts stay, so stored values, lists and links still find them (the bakery's "Crate count" becomes "Trays"; the values stay).
3. **No list of kinds.** Both answers come from what a kind already states. What a kind must say more is one member of its descriptor, and a kind that says nothing cannot be left out in silence: the test over all kinds is red. Another session plans "each kind says how it is changed and how it is taken off" for live designs. This is the same statement: make it once, where that piece can use it, and say in the record where it stands.
4. **An answer that lets somebody do more, or drops a check, is never chosen beforehand.** Leaving out a narrowed permission, an approval, a guard, a limit, a posting rule or a rule that decides says in words what is lost and who gains ("Without this, everybody in Sales can approve"). The compiler's result decides what is wider, not the kind's name. For everything else "Leave it out" may be marked as our advice; the person still presses.
5. **An answer holds only for what it was given for.** Same finding, same change, same subject: it is taken again when a newer version comes before they approved. Anything else is asked anew. Two people answering at once: the second is told, as everywhere.
6. **Not everything is theirs to answer.** `KIND_NOT_ADMITTED`, `CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE` and `WHOLE_PACKAGE_FAILURE` are faults of ours. The page says so, offers no answer, and says that they can go on working.
7. **Nobody is locked out.** While an upgrade waits or is refused, drafting, approving and going live work on the version that is live, against its own retained base. An upgrade prepared before such a change is prepared again. This is slice 1, because it helps without anything else.
8. **Approval, activation, verification and the step back are the ordinary ones.** No new way to approve, no automatic yes, no wider right. Who may draft may answer; who may approve approves.
9. **No values in words where they may not be read:** `discloseUpgradeReport` stands before every sentence, as today.

**RULE ZERO.** This is Customize itself, for every kind and every record type. No kind, record type, field or trade is named in the page or the replay.

## 4. Slices, each complete, pushed with "SLICE n UPGRADE-REPAIR-1"

0. **At most one page of design** in the record, with the answers to: where an unfinished answer is kept (wanted: nowhere, one page and one press); how the approval is bound to the answers against an altered row; how a change drafted AFTER an answered upgrade, a second upgrade, and a step back read the answers; whether a migration is needed (wanted: none). Then go on without waiting; the design is read beside your building, and a note FOR THE LANE is a real order.
1. **Not locked out** (ruling 7), with the signed-in store told that an upgrade waits (fact 6).
2. **The two answers in the engine:** replay, sandbox, the upgrade row, `#reproduceUpgrade`, later changes, a second and a skipped upgrade, the step back.
3. **The page:** `apps/web/src/customize-upgrade-answers.ts`, a new file, because three waiting batches change `customize-screen.ts`; one call from there. A plain sentence for each code. The JSON goes from the page; the command line keeps it. Works without scripts, on a phone, and says who does the next step.
4. **The assistant** may propose answers and fill the form in, through the same draft, shown as its proposal. It never presses, never picks what ruling 4 names without saying it, and gets only what the person may read.
5. **The proof of ADR-0085 step 3:** one company with a field with saved values, a rule, a narrowed permission, a layout and a workflow, all together, through an upgrade without conflict, one with a conflict in each of the five, answered, live, used by real requests, and one step back. In GitHub's ordinary run, with a time of its own written down.

## 5. How we see that it is right

- **Every kind of change**, from the list of kinds and not by hand: a base that breaks it, left out: the rest of the design is byte for byte what it is without that change; and changed to fit where the kind allows it. A new kind is in the test by itself.
- On PostgreSQL, with made-up record types: a value saved before is still there after "put away", after a second upgrade, and shown again after the step back. A put-away must-field does not stop a new record.
- **Controls** (only here, these are the silent harms): an answer altered in its row; an answer that belongs to another change; a narrowed permission left out without the words of ruling 4; a dependent part left out that was not listed; an answer used for another finding; another company's answers.
- Two people, two starts at once, a restart in the middle, a newer version in between, a change drafted while the upgrade waited.
- By clicking: the bakery of section 1, from the panel to live, and back.
- Time of preparing an upgrade with 60 changes, before and after. No limit is raised.
- Your files and neighbours, `test:unit:upgrade`, both type checks (`node --max-old-space-size=5120`), eslint, prettier, `test/architecture` files that name what you touch, language coverage, `regen-shared --check`, `scripts/check-expected-red.sh`, new document names. Whole suites are GitHub's, later.

## 6. Closed, and not built

Closed in the real sign-in by a word of its own until its own yes: answering there (slice 1 and being told are not closed; they give nobody a right). Not built: approving an upgrade by a rule, waves over many companies, deleting stored values, mending faults of ours, "take off" for a live design outside an upgrade.

**Record** `docs/execution/packets/UPGRADE-REPAIR-1.md`, at most 90 lines, `Status: BUILDING` on line 3 until the end, then `Status: BUILT`; `CI tier: pull request`; on top FOR THE OWNER in plain words: every new function, table, right and setting, or that there is none. Bring ADR-0085 up to date where this decides it otherwise.

**Working:** push early and after every part; look for commits FOR THE LANE every fifteen minutes; never end your turn while something runs. Commits with explicit paths, each ends with the lines `Packet: UPGRADE-REPAIR-1` and `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Never force, never push main or another branch, no pull request, no run on GitHub, no advisor tool, no other agents. The repository is public: invented names, hosts under .test. Never write that something is so that you did not run. Last commit: `CODE FINAL UPGRADE-REPAIR-1`, or `STOPPED UPGRADE-REPAIR-1: <plain reason>`.
