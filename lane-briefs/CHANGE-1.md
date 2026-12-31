# CHANGE-1: whatever a company can add, it can change and take off again, on a live design

The owner's rule: what is live must let a company change everything it could add. Today most kinds can only be added: a live action cannot ask for one more value, a live box cannot become a must, a rule on an action, a check or a button cannot be taken off. You write the design; another lane builds.
**Read first, all binding:** `AGENTS.md`; from `origin/claude/lane-briefs`, folder `lane-briefs`: `RULE-ZERO.md`, `OWNER-RULES-1225.md`, `CI-RULES-1227.md`, and from `FIELD-MEANING-1.md` the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE; `docs/architecture/posting-kernel-guarantees.md`. On the board (`origin/claude/board`): `finding-read-UPGRADE-REPAIR-1-ANSWERS`, `agreement-one-statement-each`.
**Branch:** new, `packet/CHANGE-1`, from **df79e0b854** (packet/UPGRADE-REPAIR-1, accepted, with BATCH-303). If it exists: stop.

## What is there and is not made a second time
`takenOff` on every kind of change (`packages/customization/src/change-kinds/descriptor.ts`, `taken-off.ts`): what it holds, what it fills in, what of it stays. The comparison of two designs (`design-loss.ts`), what keeps saved values (`put-away.ts`), a change made to fit (`change-to-fit.ts`), the counting of what is under way (`under-way.ts`). They were made for an upgrade, where a change is left out **as if it had never been made**. You need the other thing: **it ends from today, and what happened stays.** Say where the two are the same and where not.

## 1. What cannot be changed today (RUN, no list from memory)
A table made by a script from the list of kinds, so that next month's kinds are in it: for each kind, on a live design: can it be changed, taken off, added again; by which change; what Customize says when not. The script stays as a test: a kind that says neither how, nor why not, is red.

## 2. The design (`docs/execution/packets/CHANGE-1-design.md`, at most 180 lines)
Weigh first whether **one general change** does it for all kinds ("this earlier change ends", "this earlier change, in another form"), written once on what is there, against a change for each kind. We expect the general one to be right; if it is not, show the kind that breaks it. Then say exactly:
- **Old records**, where a change asks for more. The person chooses: only new records; each old one when it is next edited; or one value for all that lack it, with the number shown before. What each means for an act that waits for that value, for an import, a workflow, own code and a person outside.
- **What is under way** (a waiting yes, a clock, a booking, a run): the accepted rule: a waiting yes is taken back and whoever asked is told, never counted as given; clocks and bookings that could not end any more stop it, with their number; a step back is never refused.
- **What goes with it:** what else names the thing (a rule, a paper, a report, own code, an import, a button). Named before the press; all in one yes, or nothing.
- **What holds money, stock, a right or a check:** who may take it off and who approves it, by the rules that stand (nothing gets easier than adding it was; the exception for an owner who works alone as it is today). What is posted never changes. The books balance, nothing is billed twice, companies stay apart, history is kept: these are never a choice.
- **The three kinds that cannot be left out** (stock by a line, the words and the place of a signature): how each ends from today.
- **Added again:** what comes back, with which data.
- **In words:** what the person reads before the yes, for five invented examples of small companies.
- **Hooks for later:** the check of a set-up (`packet/SETUP-CHECK-1`) proposes a cure out of these changes, and asks each time. What it needs to know of each: by which change, and what that touches. Its own two words for that (`changed`, `takenOff` in `config-contract.ts`) are then given up for yours.
- What people who work today notice, and what stays closed until the owner opens it, in plain sentences.

## 3. The order of building
First what cures most: a live action asks for one more value; a live box becomes a must; a rule on an action, or a check, comes off. Then buttons, calculations, looked-up values. Then the rest, by the table. Slices, each with its files, its tests (each kind on a made-up type, pressed at the gateway; a combination that hurts), its size in hours, and which of the five areas (money, stock, permissions, company separation, migrations) it touches.
**Prove the riskiest thought with code before you write it down:** build the first of the three far enough that it goes through Customize, the compiler, a go-live and a press on PostgreSQL, with old records of all three answers. That code may stay on the branch as a trial, marked so.

## 4. Hand in
No trade, document type or field of a company by name. Push after every part to your own branch, never force. No pull request, no run on GitHub, no advisor tool, no other agents. Invented names only, the repository is public. Mark RUN, READ, NOT CHECKED. The first ten lines of the design are for the owner in plain words, with one example and every question that is really theirs (none, if the rules above answer it). The last commit is `DESIGN CHANGE-1` or `STOPPED CHANGE-1: <plain reason>`. An independent read follows.
