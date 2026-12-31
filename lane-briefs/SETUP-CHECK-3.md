# SETUP-CHECK-3: "nothing found" only where the check can say why it works

Last part of SETUP-CHECK-1 before `main`. Two independent reads made new wrong designs: the first check called 13 of 26 fine that the program refused, the second 10 of 18. The cases differ, the habit is one: **what is not proven wrong counts as good.** You turn that round.
**Read first, all binding:** `AGENTS.md`; from `origin/claude/lane-briefs`, folder `lane-briefs`: `RULE-ZERO.md`, `OWNER-RULES-1225.md`, `CI-RULES-1227.md`, and from `FIELD-MEANING-1.md` the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE. Then `docs/design-notes/behave/READ-SETUP-CHECK-2.md` with its three files on `origin/claude/read-setup-check-2`, and `lane-briefs/SETUP-CHECK-2.md` on `origin/claude/fit-brief`, whose limits hold for you too.
**Branch:** go on with `packet/SETUP-CHECK-1` at 5f70089d90. If its head is another one, stop.

## 1. The turn, first of all
- Every place in `config-check.ts` where a need is taken as met, a value as given, a record or a line as brought to a stage, or a way out as there, gives a **reason out of a closed list**: a person can fill in this box here (and may), it is a must with a mark at the making, a fixed value that fits, an act that somebody can do brings it, and what else is truly proven. No reason: "not known", with what could not be decided in plain words. A plain `true`, `null` or empty list that means "all is well" must not be possible any more: let the types say so, so that the compiler refuses it.
- A value that the system works out, counts, copies or fills in (formula, sum, count, today, a copy of another box, a number, own code without stated answers) is a reason only where the check has really followed it: what it may give, that it is not empty, and that it fits what asks for it. Else "not known". The same for the check of a linked record's own save.
- Write the list of reasons into the record, with the number of times each is used in the 124 designs.

## 2. The musts and shoulds of the reader
- W01, W02, W04, W05, W12, W14 (values filled in), W16 (a role that may change only lines of its own), S5 and S4 (an archive is a way out), W09, W17, W18, W19: ordinary tests, each beside its right twin. Told by the right name, or honestly "not known"; "nothing found" for none.
- **S5, S4:** the reader's way (`#gone` in `waitsForEver`); "only Archive is left" is a hint and no fault. Pair 30 of the first read goes or changes. Look again at the six acts in our own 124 designs that are told as stuck: can an archive free them? Say the answer for each.
- **W19:** what needs the company's calendar says so as a set-up value (`setUp`), with "not known" while nobody has said that it is there. No page sets it today; the cure must not name one.
- The keys the reader found wrongly `quiet` are no longer quiet. Then go through the rest of the `quiet` once with this question: can it make a save or an act refused, or take a box or a right away? What you are not sure of is `open`.

## 3. What it costs, measured and not hidden
Give for the 124 designs, before and after: how many types read nothing found, not known, does not fit; how many designs have each. Fewer "nothing found" is right and expected. But say the five commonest causes of "not known" again, each with the number of types that would become clear if that one were followed: the order of the next pieces hangs on it. Do not follow formulas or counts now, unless it is a few lines.

## 4. How we see that it is right
- All designs of both readers, the harder pass (`config-least.proof.ts`) and the wrong designs pressed on PostgreSQL again. Every refusal was told, as a fault, a hint or "not known".
- **Twelve new wrong designs of yours, written before you run them,** each where a value is worked out, counted, copied or brought by another act. None may read "nothing found" while the program refuses. Say honestly how many did at the first run, before any cure of yours for them.
- A design that is right and simple still reads "nothing found": the ten small designs, but where a real reason stands against it, named. A check that never says it is worth nothing.
- Under one second for the largest design. No new silence: the tests of `config-keys` stay as strict as they are.
- The source may grow by at most 600 lines; look first for what can go.

**Hand in** the code, and the record `docs/execution/packets/SETUP-CHECK-1.md` brought up to date, at most 90 lines, first ten for the owner in plain words; both numbers of the readers (13 of 26, 10 of 18) stand in it. If `origin/main` has moved, merge it first. Before the end: your files and neighbours, both type checks (they need `NODE_OPTIONS=--max-old-space-size=5120`), eslint, prettier, `scripts/check-expected-red.sh`, `test/architecture`. Push often to `packet/SETUP-CHECK-1` alone, never force, no pull request, no run on GitHub, no advisor tool, no other agents. Never write that something is so that you did not run. The last commit is `CODE FINAL SETUP-CHECK-3`, or `STOPPED SETUP-CHECK-3: <plain reason>`.
