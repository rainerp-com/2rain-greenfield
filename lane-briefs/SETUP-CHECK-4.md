# SETUP-CHECK-4: "nothing found" shows a way that can be pressed

Three independent reads made new wrong designs. The check called fine, though the program refused: 13 of 26, then 10 of 18, then 5 of 20 (`reviews/SETUP-CHECK-1-3.md` on `origin/claude/review-SETUP-CHECK-1-3`; the two before on `origin/claude/read-setup-check-1` and `-2`). Each round cured its cases and the next one found others. The habit behind the last five stands in the head of `config-check.ts`: "Every other record is taken to help as much as it can". It asks of each act whether it can be done SOME DAY, never whether it can still be done after what this same record did before. You do not cure five cases; you take that habit away.
**Read first, all binding:** `AGENTS.md`; from `origin/claude/lane-briefs`, folder `lane-briefs`: `RULE-ZERO.md`, `OWNER-RULES-1225.md`, `CI-RULES-1227.md`, and from `FIELD-MEANING-1.md` the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE. Then the review with its designs, the record `docs/execution/packets/SETUP-CHECK-1.md`, and `lane-briefs/SETUP-CHECK-3.md` on `origin/claude/fit-brief`, whose limits hold unless this says otherwise.
**Branch:** go on with `packet/SETUP-CHECK-1` at a1e291cbad. If its head is another one, stop. Merge `origin/main` when it moves.

## 1. One walk in place of many questions about time
- The check walks a small world: one record of the type, one of each type it links to and that links to it (two where lines, "every" or a count ask for it), each in its stage, each value as the check needs it: empty, filled, one of the asked answers, or one of the cases that the checks tell apart. A step is one act of one person who may do it, with all it does to the other records, exactly as the statements say. It starts with nothing there.
- **"Nothing found" for a type means:** every act of it was done on some way of this walk, and from every state that was reached something leads on to an end (where only Archive does, that is a hint). Each of these answers carries its **way**: the list of acts, in order, with who does each and what is filled in. A way can be pressed.
- An act that no way reaches is a fault, with the shortest way to the place where it stops. A state with no way on is a fault, with the way that leads there.
- What another record or person may do in between is a step of the walk like any other. Nothing "helps" that nobody does.
- What the walk cannot follow (a formula, a count beyond the small world, an engine's inside, too many states) is "not known" for the acts that hang on it, never passed over. Say the bound, and count how often it is met in the 128 designs.
- **It replaces, it does not stand beside.** `waitsForEver`, `#leadsBack`, `#apart`, `#otherWay`, `stuck`, "in time" and what else reasons about order goes, once the walk answers it. The two rounds of today too, if the walk covers them. Who, what and where may stay as they are where they are not about time.
- If this proves impossible or too slow, STOP early and say why, with the measure. Do not fall back on curing the cases one by one.

## 2. The other musts of the review
- **MUST 2** (T18): a step that writes into a box nobody can write at that place is a fault.
- **MUST 4**, false alarms. RULED: a value that the refused person can fill in on the same record, in the same stage, and then press again, is a **hint**, with the cure that the act should ask for it itself. A fault is what cannot be filled in there and then: another record, another person, a stage that is over. An approval that is asked only in some stages is asked only there (T20). A link that may be chosen later is no fault while it still can be (T10).
- **SHOULD on the types:** `notAsked` is given in one place, which is handed the needs it looked at; an empty list is no reason by itself.
- "In doubt" in the review: `#madeWrong`, the other needs of a record that an act makes. Settle it with a design.

## 3. How we see that it is right
- Every design of the three readers and of your own records: told by the right name, or "not known", or a way that is really pressed. T01 to T23, P01 to P03 and R01 to R06 become ordinary tests with their twins.
- **Each "nothing found" is pressed:** on PostgreSQL, the ways of all small designs that hold, and of ten of the 128. Not one may be refused.
- Beside you a second lane builds CHECK-MACHINE-1 on `packet/CHECK-MACHINE-1`: it makes designs by chance and compares the program with the check. It is not yours and you do not change it. When its last commit says CODE FINAL, run it on your code; what it finds you cure as a habit, not as a case. If it is not there when you are done, finish without it and say so.
- Simple designs that are right still read "nothing found": all ten small ones, R01 to R06, and every right twin that held before.
- Before and after for the 128 designs: nothing found, not known, does not fit; the different faults by name, each NEW one opened by hand and said true or false.
- The largest design under two seconds, the middle one under a tenth.
- The six files may grow by at most 700 lines, after what goes. Say what went.

**Hand in** the code and the record, brought up to date and at most 90 lines, the first ten for the owner in plain words with one example and all three numbers of the readers. Before the end: your files and neighbours, both type checks (`NODE_OPTIONS=--max-old-space-size=5120`), eslint, prettier, `regen-shared --check`, `scripts/check-expected-red.sh`, `test/architecture`. Invented names only, the repository is public. Push often to `packet/SETUP-CHECK-1` alone, never force, no pull request, no run on GitHub, no advisor tool, no other agents. Never write that something is so that you did not run. The last commit is `CODE FINAL SETUP-CHECK-4` or `STOPPED SETUP-CHECK-4: <plain reason>`.
