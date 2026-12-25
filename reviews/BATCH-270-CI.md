Verdict: ACCEPT
da6cd62e3eb25723dfc3deca870f344aeee28aa3

# Round 2 (25 December 2026): only 748233e41..da6cd62e3

One commit, six files, only the limit and its words. All right.

- **Value:** `'500000'` with `'60'`, once each in the shared block of `ci.yml`, `evidence.yml` and `main-evidence.yml`; no job overrides it.
- **Test:** asks for exactly these values in all three. **Control:** its original text stands exactly once in `ci.yml`, and its test name and expected message match the renamed test.
- **500,000 instead of 1,000,000 leaves no harmful gap.** The 13 slow checkouts I measured took 684 to 1,411 seconds. For about 211 MB that is 150,000 to 310,000 bytes a second on average, so all lie under the limit. A download just above it takes about 7 minutes. That can only push the longest jobs over their own time: a red, never a false green. No such download was seen; healthy ones averaged 3.7 million or more.
- **What can still go wrong:** three crawling attempts in a row turn the job red after about 4 minutes. That is honest and quicker than before.
- **Words:** the comment and the record are true. The speeds are averages worked out from the size and the time, not measured in the download itself.
- **Reuse:** round 1's conditions now hold for the new head. The source must be the full run of da6cd62e3, green at its first attempt; no earlier run can serve, because `ci.yml` changed. Then only commits to `docs/execution/packets/*.md`, with main still at e0a729090.

Not checked: no suite was run. That a cut download is fetched again is read from the action's source; the first "Operation too slow" in a log will show it.

---
Round 1, of 748233e41, kept below.

Verdict: ACCEPT
748233e4189c54ef7b3317fd5684233bc47cd783

Read: the difference f633f3e1d..748233e41 outside docs/. Nothing here can turn a red job green, weaken a check or let anything wider than records skip the full run. **One warning: the download limit may not fire at all on the slow checkouts it was made for (part 2).**

## 1. CI-SPEED-3 on batch 270

- The reuse script, the job reader, the shared script, the test, the 32 controls and the PR 371 fixture are the same, byte for byte, as accepted at afdb27063. The step and outputs in `ci.yml` are the accepted ones too.
- The job reader reads this `ci.yml` in full: 37 jobs, 540 names, equal to my own YAML reading. They also equal the live jobs of run 51746779437, except the roll-up, which was cancelled there and so never got its real name.
- The roll-up waits for every job except itself, `fail-fast` and the gate. No `continue-on-error`.
- No file that 270 adds or changes on the full-only side reads the records.
- All controls of CI-SPEED-3 (32), BATCH-270 (12) and CREDIT-LIMIT-2 (51) match exactly once.
- Nothing wider can be reused: same code and same limits as accepted.

**The next push reuses, if all of this holds:**
1. The source is full run 51751922290 (head 748233e41, merge 2f9eb2486). Its merge commit has the right parents and the same tree as the head. It must end green **at its first attempt**. If one job is re-run, attempt 2 refuses. A second dispatch on this head does not help either, because the red run still counts.
2. The push is ordinary single-parent commits on 748233e41 that change only `docs/execution/packets/*.md`, added or edited. The ledger, the current plan or a merge commit in the same push means a full run.
3. Main is still e0a729090, and no queue run of PR 372 on it was red or cancelled (none exists now).
4. ACCOUNTING-1.md, AI-UNDO-1.md and REBASE-1.md are not touched: they carry the executable bit and refuse. None of them is pending today.
A source run at f633f3e1d or earlier cannot serve, because `ci.yml` changed after it.
25 records still say `CI tier: pending`, and CONTROLS-270 still says `Status: BUILDING`; that push is the place to settle both. If any point fails, the normal full run follows, never a wrong green.

## 2. The limit on a standing download

Not harmful:
- **Green that should be red:** no. Git ends with an error, the action tries three times, and the last failure fails the step.
- **Half-made tree:** no. Git changes its branch names only after the whole pack has arrived and been checked. A cut attempt leaves at most a stray temporary file inside `.git`. The secret scans therefore never run on part of the history.
- **Healthy download cut:** none seen. I measured 3,638 checkouts in seven full runs: 3,625 took at most 57 seconds (the comment says 51), so none could stand still for 60. If GitHub itself were silent for over 60 seconds three times running, the job would be red, not green.
- **Jobs without the shared env:** none in the three workflows. `analysis-fixture.yml` has two checkouts without it. It runs only for `analysis/**` and its own files, and its checkouts fetch one commit, not all refs.

**May not work:** the other 13 checkouts took 684 to 1,411 seconds.
- 9 of the 13 finished by themselves; 4 were cut off by their job's limit. In the four finished ones whose logs I read there was no error and no retry.
- The logs show nothing in between, because the action asks for no progress. So nobody can say whether the download stood still or only ran slowly.
- The repository is about 211 MB. Spread evenly over 870 seconds that is about 240,000 bytes a second, far above the limit of 1,000. In that case the limit never fires and the job is lost as before.
- Better value: every healthy fetch ends inside 60 seconds, so with the time at 60 a much higher limit cuts none of those I measured. `GIT_HTTP_LOW_SPEED_LIMIT: '1000000'` would catch a slow download as well as a standing one. The cost: a download that is slow three times running goes red after about 4 minutes, where today a few pass after 15.
- That edit changes `ci.yml`, so it needs a new full run. Cheapest now, while run 51751922290 is only queued. Otherwise watch that run: a slow checkout **without** the line "Operation too slow" proves the limit is too low. The merge queue run has the same risk: the last three full runs of 270 had 2, 7 and at least 4 slow checkouts.

**Test and control:** enough for what they claim. The test asks for both values in the shared block of the three workflows and refuses a second mention in any of them. The control removes the time and hits exactly that assertion. They prove the text is there, not that it helps. Its run (51751790479) was still queued when I looked. If the limit changes, the test changes with it.

## 3. The two controls in CREDIT-LIMIT-2

Both right, neither weaker.
- `credit-limit-own-apart` declares one more red test: the new test of a built-in order in another company also reads the figure this mutation removes. Stricter.
- `credit-limit-page-writes-zero-back` loses five declared reds and keeps its own, `revision: 1`. The five came from a rule that never went live. The test now lets the rule go live before it asks for the revision, so the five stay green. The runner refuses undeclared reds, so this list cannot hide one.
- Both were run at 8d989f987 and succeeded (runs 51750010670 and 51750019183). The control file, the tests, the packages and the migrations are the same at this tip.

## Smaller points

1. The comment in the three workflows says a normal download takes at most 51 seconds and that it "stands still". Measured: 57, and standing still is not shown.
2. `reused-then-land.sh` reads the right line and checks the right things. It waits at most 30 minutes for the gate; the quick shape took 18 on the last main push, but slow runners may need more.

## Not checked

No suite was run. Whether the slow downloads stood still or trickled cannot be read from the logs. The products of batch 270 before f633f3e1d and all of docs/ are outside this review.
