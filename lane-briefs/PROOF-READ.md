# PROOF-READ: the one independent read of three proofs, and how large the job really is

You did not build any of this. Try to show that it is WRONG. You change no code of the proofs. You write two files on the new branch `claude/proof-read`: `docs/design-notes/behave/READ.md` (at most 220 lines) and your own probes under `docs/design-notes/behave/probes/`.

**Read whole first:** `lane-briefs/BEHAVE-1.md` (its sections 1 and 8 bind you), `CONFIG-1.md`, `CONFIG-2.md` on `claude/fit-brief`; then `PROOF.md` and `LOG.md` under `docs/design-notes/behave/` on `claude/behave-1` and under `docs/design-notes/config/` on `claude/config-1`, and their code; then sections A and E of `docs/design-notes/fit/WHOLE.md` on `claude/fit-whole`. The owner's words stand in the briefs: a general system; a chosen behavior never shows an empty field nor needs something that must be filled in elsewhere; the check is exact; every configuration is checked, own code too; a failure proposes its cure and carries it out; then a repeatable plan with a timeline.
Setup: `git fetch origin '+refs/heads/claude/*:refs/remotes/origin/claude/*'; git switch -c claude/proof-read origin/claude/config-1; git merge --no-edit origin/claude/behave-1` (they share no file; if they do, say which).

## 1. Attack, in this order
1. **A false "holds" is the worst fault there is.** Write at least 25 designs and 10 acts of your own that are wrong in ways the lanes did not try, on made-up types, among them: a job that cannot close without a signed photo, which can only be added after closing; a value that one role must give and that role cannot see; a number that must be above what the other check allows; a wait whose only answer comes from a person who left; a rule by own code that is always no beside an approval; two companies that differ. For each: what the check says, and what the application does on PostgreSQL for at least eight.
2. **Presses are not all roads.** The proofs name what they did not press (engines' acts, workflows, papers, files, changing links, the booking executor above its SQL door). Take the three with the most risk and press them.
3. **The refusal list.** Draw 60 refusals at random from the two `.tsv` files, with a fixed seed, and open each. How many are of the wrong kind? Is a wrong one able to make the check lie?
4. **The ring around own code.** Get a program past it: something stored, asked for or left stuck that it did not state.
5. **The cure** (`DONE CONFIG-2`, 23fd884a02). Can a cure drop a guard, give a right, touch money or stock, or show somebody what they could not see, and still go in "alone"? Can it lose something stored, or make a new fault that is not told? Its rules for "alone" are in `config-cure-changes.ts`: read each for what it would miss when a block is added next month. Does every cure use ordinary Customize changes? 27 of 50 live findings get no cure: which few new general changes in Customize would cure most of them, and what does each cost?
6. **General?** Search the shared files for any name of a trade, document type, engine or field, and for a rule that works for one shape alone.
7. **The two contracts become one.** Write the joined form in at most 40 lines and carry ONE act through it from end to end in a probe (correct stock inside a design with a role, a stage and a workflow). What does not fit?

Verdict for each lane: ACCEPT, ACCEPT WITH CHANGES or REJECT, with musts (each with a story that shows it, `file:line`, the smallest cure) and shoulds apart.

## 2. How large the job is: numbers for a timeline
The plan is written from your table, so count; do not guess, and say what you did not count.
1. List the acts of every engine in the code (`test/architecture/engines.manifest.json`, step catalogue, capability executors, workflow too, which nobody counted; for the ledger its writer as well). For each act: engine, entry, critical or not (money, stock, bookings, rights), which function it ends in, and so which acts cannot be done side by side.
2. Do steps 1 and 2 of the BEHAVE-1 recipe for SIX more acts of six different engines, by the clock (`date -u` before and after each): refusals, sorted alone, by hand, minutes. This is the measure for the rest.
3. The kinds of block still to be stated (40 by hand, 11 not tried, 8 with their engine): name them, easy or hard, and state TWO of them by the clock.
4. The packets that connect all this to the application, each with its files and what it waits for: the joined contract; where a company's answer is stored and the tie to `EnginePart` (PARTS-1, PARTS-2 of WHOLE.md E); the check in Customize's one funnel; the check when people change; the form drawn from the contract; the ring in the host; the cure. Look at `origin/packet/*` for files that open work holds now.
5. What a full CI run and a merge take in this repository now: the last eight merged batches (`gh` if it works here, else `git log`), from the first commit of the join to the merge.

## 3. What you hand in
`READ.md`: first ten lines in plain words for the owner; then the verdicts; then the tables of section 2. Mark `RAN`, `READ` with `file:line`, `NOT CHECKED`. Push only to `claude/proof-read`, after every section, never with force; no pull request, no workflow dispatch, no advisor tool, no other agents, no change to `packet/*`. The last commit has the subject `DONE PROOF-READ` or `STOPPED PROOF-READ: <plain reason>`.
