# SETUP-CHECK-2: the check says "not known" at every depth, and the reader's musts are cured

Second half of SETUP-CHECK-1, before it goes to `main`. An independent reader made 26 new wrong designs that can be built; the check called 13 fine, and the application refused something in all 13. Two more came later.
**Read first, all binding:** `AGENTS.md`; from `origin/claude/lane-briefs`, folder `lane-briefs`: `RULE-ZERO.md`, `OWNER-RULES-1225.md`, `CI-RULES-1227.md`, and from `FIELD-MEANING-1.md` the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE. Then `docs/design-notes/behave/READ-SETUP-CHECK-1.md` with its three files on `origin/claude/read-setup-check-1`, and the first order, `lane-briefs/SETUP-CHECK-1.md` on `origin/claude/fit-brief`.
**Branch:** you go on with `packet/SETUP-CHECK-1` at 23e5edce20. If its head is another one, somebody is at work: stop.

## 1. First the general cure; it comes before every single one
A new choice inside a known block is passed over in silence. Seen twice: the reader put a key nobody knows into 63 kinds of objects, 54 stayed "holds"; a second try with nested objects only, 196 places, was silent at all 196.
- **Each block names every key it reads, all the way down**, and for the others says why nothing is asked ("a label", "how it looks"). Everything else, at any depth, is "not known" for the types it touches. Say it beside the block, not in one long list elsewhere. Whatever way you build it, it must not be possible to read a key in `states` and forget to name it, or to name one and not read it: let a test or the reading itself see to that.
- **Proven by an exact sweep, not by examples.** Walk the strict schema of a design (`AuthoredApplicationPackageSchema` in `canonical-model/src/schemas.ts`) and list every key and every answer of a closed list at every depth. Each is read, asks nothing for a stated reason, or is "not known". Then, on small designs that hold, put an unknown key into every object that is there: not one may stay "holds". Both are ordinary tests.
- The list for new work uses the same sweep, so it counts `requireApproval`, `guardMove` and `declareKeptWhile` rightly. It stays GREEN for others: a new key nobody states is printed and is "not known" in the check, and turns nothing red.
- "Asks nothing" is a claim. Where you are not sure, it is "not known". Do not call things harmless to make the numbers look better.

## 2. MUST 1, each a red test first, with its right twin beside it
The reader's designs become ordinary tests. All 15 are told by their right name, or are honestly "not known" where the design cannot tell. For three of them this is the ruling:
- **07, 08, 30 (stuck for ever because of what another record became).** When the own record waits for a linked one, the link can no longer be changed, the linked record can end somewhere from which the asked stage is never reached, and the own record has no way out by itself (a cancel, a way back that opens the link): that is a fault. The cure names both ways: let the link be changed, or add a way to call it off. With such a way out it is none. Run the 124 designs, open each new finding by hand, and give the number. If more than one in ten is a false alarm, tell it as a hint in place of a fault and say so in the record.
- **18.** "May answer no" is never the same as "never asks".

## 3. MUST 2 to 4
- A limit that is reached always says "not known", in `#conditions` too. Go through every limit in these files and give each a test that reaches it.
- Correct the record: "none is silent" and "no longer says fine too early" were false when written. Write what is true now, and what was measured.
- `CONDITION_ASKS` and `CONDITION_LOOKS_AT` as the reader tried it, so that batch 294 stays green. Merge `BATCH-293`, `BATCH-294` and `BATCH-295` as they are at that hour, one at a time in throwaway worktrees, and run both type checks and the architecture tests he names.

## 4. False alarms, before `main` as well
- **"When State is Cracked, Reason is filled in"** is an ordinary rule that Customize offers, and it works. It must not read "does not fit". A box cannot say today that it is needed in one case, so it is a hint, with a cure that does not spoil the rule.
- A company where nobody has a certain job: said once for the company, not at each act, and it takes "holds" from no type that works elsewhere.
- Two checks with the same message are compared by the rule, not by the words.
- An approval of changes "while Agreed" is not told of Draft.

## 5. A harder second pass in the application
The old pressing fills in every box, takes the check's own example values and brings linked records to the right stage first, so it could have found none of the 15. Add a second pass on the same designs: boxes that may stay empty stay empty, linked records stay where they stand, the least a person can give. Whatever is then refused must have been told by the check, as a fault, a hint, or "not known". Do it for the ten small designs and the ten real ones, by hand (`*.proof.ts`); say how many were pressed, refused, and told.

## 6. Small, and last
- `timeClockRules` names the types that have a clock. The reader says that this alone hides 1,170 types in 44 designs; give the numbers of the 124 designs before and after.
- `demandFirst` and the want `right` go, if nothing uses them.
- `act-behavior.ts` and `code-ring.ts` stay: the next pieces need them.
- Nothing else is added. If all of this makes the source longer by more than a quarter, say why.

## Limits and what you hand in
Limits as in the first order: closed, no product file changed, no right, page, migration, account, tax rule or outside service; no name of a trade, type or field; invented names only; the repository is public. Do not touch `logic-block-binding.ts`, `docgen-collect.ts`, `step-catalog.ts`. If `origin/main` has moved, merge it before the end and state what it brings. The check stays under one second for the largest design; say the number.
Bring the record `docs/execution/packets/SETUP-CHECK-1.md` up to date, at most 90 lines, first ten for the owner in plain words, with a table: each of the 15 and each must, the test that holds it, and what the check says now. Before the end: your files and their neighbours, both type checks, eslint, prettier, `scripts/check-expected-red.sh`, `test/architecture`. Push often to `packet/SETUP-CHECK-1` alone, never force, no pull request, no run on GitHub, no advisor tool, no other agents. Never write that something is so that you did not run. The last commit is `CODE FINAL SETUP-CHECK-2`, or `STOPPED SETUP-CHECK-2: <plain reason>`.
