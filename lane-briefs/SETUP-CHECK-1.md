# SETUP-CHECK-1: one contract and one check for engines, blocks and own code, on main

First piece of the plan (`PLAN.md` on `claude/behave-plan`, piece WORD). The owner said on 30 December 2026: "Build the whole plan. All 21 pieces in order, behind the bank and books work". This one is no proof any more: it is made to go to `main`. Closed: no page, right, migration or company meets it yet.

**Read first, all binding:** `AGENTS.md`; from `origin/claude/lane-briefs`, folder `lane-briefs`: `RULE-ZERO.md`, `OWNER-RULES-1225.md`, `CI-RULES-1227.md`, and from `FIELD-MEANING-1.md` the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE. Then `PLAN.md`; `READ.md` and `PROOF.md` in `docs/design-notes/behave/` and `PROOF.md` in `docs/design-notes/config/`, all on `claude/behave-plan`, and the code they name.
**Branch:** `packet/SETUP-CHECK-1` from `origin/main` f8fca1f721. If it exists, somebody is at work: stop. Take the code over by file from `claude/behave-plan`; do not merge that branch.

## 1. What goes in
`canonical-model/src`: `config-contract`, `config-check`, `config-blocks`, `config-condition`, `code-ring`, `act-behavior` (and `act-behavior-own` if it is still needed), with their unit tests and the helpers these use. **Not in it:** the cure (`config-cure*`), `stock-correct-behavior`, `booking-make-behavior`, the lines in `inventory-posting-service.ts`, and any change of an existing product file. `logic-block-binding.ts` belongs to LOGIC-MUST-1.

## 2. What you build, in this order
1. **One contract instead of two**, the joined form in `READ.md`, "The two contracts as one". Change it where building shows a better one, and say why. It has words for all that had none: a must that hangs on a number or on other answers (`neededWhen`), `atLeast`, `atMost`, who may see, give and press (`right`), a value that is a file or lies inside an act, and **set-up** (a value on another page: a calendar, the first day of the books) with its page and right. The five things under "What did not fit" are answered one by one: built, or said to be "not known" by the check itself.
2. **The musts M1 to M9, R1 to R3, B1 to B4** of `READ.md`. Each first as a red test. The 28 designs (`probes/designs.ts`) and 10 acts (`probes/acts.ts`) of the reader become ordinary tests; so do the ring's four. Of the 18 that were called fine none may be called "holds". R3 changes: there is no "go on without the program" any more (`PLAN.md`, FAULTS). The way out is that the owner takes the program off or mends it; so the check asks whether the record can still be made when it is off.
3. **It never says more than it knows.** A design or record type is "holds" only when nothing it touches is "not known"; the word for people is "nothing found". What has no statement is "not known", never silence (M1).
4. **Each kind of block also states** whether it touches money or stock, whether it gives a right, how it can be changed and how it is taken off. Said by the kind itself; one that does not say counts as money and as a right. No list by hand in another file.
5. **The list for new work,** an architecture test that is GREEN for now: it prints how many kinds of block, sections and conditions say nothing yet, and which, and the new faults in the shipped application and the ready-made designs. Some 30 accepted pieces of other lanes bring new kinds and were built without knowing it, so nothing of theirs may go red through it. Turning it red is ONE constant in the test, set later by us; build and test both sides of it now. With it red, a lane that adds a kind passes in one minute with one honest line "not known, because", and the message says exactly how. Try that with a made-up kind and write down what it took. A kind nobody states is "not known" in the check itself from the first day.
6. **Before the end compare with `origin/main` as it is then.** Batch 292 (PR 396) is probably on it, with the new kind `declareMenuCount`: merge main into your branch, state that kind, and say in the record what you changed in shared lists. If main does not hold batch 292 yet, take over `packet/SCAN-NOTE-1` d6836c2ef2, or the secret scan is red through a branch that is not yours.

## 3. How we see that it is right
- Every fault of CONFIG-1 (31), of the reader (28, 10, 4) and at least ten new ones of yours, on made-up types: noticed by its right name.
- No false alarm: the designs of the repository are run again; each finding that is new is opened by hand.
- **Pressed on PostgreSQL:** what the check calls possible is done at the gateway in the ten small designs and the ten real ones; none is refused. One file of it goes into the ordinary suite, small enough for the shard budget; the rest stays a proof run by hand.
- The designs of the reader that the application refuses are now told by the check: his `designs-met.proof.ts` and `workflow-press.proof.ts` run again.
- The check stays under one second on the largest design; say the number.
- No name of a trade, record type, document or field in shared files.

## 4. Limits
No new right, page, migration, account, tax rule or outside service. Only the smallest additive lines in shared lists (`package.json`, producers, baselines), in the order the tests ask. `origin/claude/lane-briefs` and other `packet/*` branches are read, never written. The repository is public: invented names and amounts only. Push often to your own branch, never force, no pull request, no run on GitHub, no advisor tool, no other agents. Never write that something works that you did not run.

## 5. What you hand in
The code; `docs/execution/packets/SETUP-CHECK-1.md`, at most 80 lines, with "CI tier: pull request", its first ten lines for the owner in plain words with one example; a table of M, R and B with the test that holds each; your minutes for each section by `date -u`. Before the end: your files and their neighbours, both type checks, eslint, prettier, `scripts/check-expected-red.sh`, `test/architecture`. The last commit is `CODE FINAL SETUP-CHECK-1`, or `STOPPED SETUP-CHECK-1: <plain reason>`.
