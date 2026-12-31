# CHECK-MACHINE-1: designs made by chance, pressed in the real program, held against the check

A check says before anybody works with a company's set-up what in it will not fit (`packages/canonical-model/src/config-check.ts` on `packet/SETUP-CHECK-1`). Three times a person had to think up new wrong designs to find where it says "nothing found" and the program refuses: 13 of 26, 10 of 18, 5 of 20. You build the machine that finds them. **You do not touch the check, and you do not cure what you find.** Another lane rebuilds it beside you.
**Read first, all binding:** `AGENTS.md`; from `origin/claude/lane-briefs`, folder `lane-briefs`: `RULE-ZERO.md`, `OWNER-RULES-1225.md`, `CI-RULES-1227.md`, and from `FIELD-MEANING-1.md` the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE. Then the record `docs/execution/packets/SETUP-CHECK-1.md`; the helpers `test/helpers/config-world.ts`, `config-press.ts`, `config-made-up.ts`; the last review with its designs, `reviews/SETUP-CHECK-1-3.*` on `origin/claude/review-SETUP-CHECK-1-3`.
**Branch:** new, `packet/CHECK-MACHINE-1`, from a1e291cbad. If it exists: stop. New files under `test/` alone.

## 1. The machine
- **It makes small worlds** from a number (the same number gives the same world): one to three record types with made-up names, put together by ordinary changes of Customize out of the blocks the check knows (boxes and musts, links, lines, stages, waits, checks, "when, then", buttons and steps on other records, roles, approvals, locks, boxes fixed once, archive). What Customize or the compiler refuses is thrown away and counted. Weigh it so that parts meet: most faults so far needed two or three blocks that touch the same record at different times.
- **It walks them in the real program** on PostgreSQL, at the gateway where people press: from nothing, act after act, by everybody who may, on many ways and in different orders, once with the least and once with all a person can give. What a refused person can fill in at once and press again, is tried again.
- **It compares:**
  1. *False "nothing found":* the check says "nothing found" for the type, and an act was refused that it did not tell, or an act could be done on no way that was walked, or a record stood where nothing led on but Archive.
  2. *False alarm:* the check tells a fault, and on every way the person got through.
  Where the walk may just have been too short, it is "to look at" and not "found".
- **It makes each find small:** parts are taken away while the find stays, and the smallest world is printed as ordinary changes with the presses that show it. Finds with the same cause are put together.
- Several worlds may share one database when their types never touch; say what one world costs in seconds.

## 2. Is the machine any good? Prove that first
Run it on the two older forms of the check, 23e5edce20 and 5f70089d90, and on a1e291cbad. The readers found these causes; it has to find them by itself, without being given their designs:
- at 23e5edce20: at least six of the causes in the first read's musts;
- at 5f70089d90: a value the system fills in counts as given; a role that may change only its own lines;
- at a1e291cbad: what the record's own earlier act did to the linked record (T04); a step that writes into a box nobody can write (T18); what can be written only before the stage that asks for it (T15).
Which does it not find, and why? Widen it until it does, or say plainly what it cannot make.

## 3. Then use it
At least 1,000 worlds on a1e291cbad, more if the time allows, with numbers you did not use while building. **Hand in the list of causes**, each with its smallest world, how often it came, false "nothing found" or false alarm, and "RAN". It goes to the other lane as it stands. Say how many worlds had a type that reads "nothing found": only those say anything about the check; if they are few, weigh the making until at least 300 do.

## 4. What it leaves
A command by hand, not in GitHub's runs: `node --import tsx test/postgres/config-machine.proof.ts <from> <to>` or a like one, with the numbers of the worlds, ending red when it finds something. A quick unit test for the making alone (the same number, the same world; the shrinking) may stand in the ordinary suite.

**Hand in** `docs/execution/packets/CHECK-MACHINE-1.md`, at most 70 lines, line 3 `Status:`, "CI tier: pull request", the first six for the owner in plain words with one example, "RULE ZERO. Which blocks make this?", the table of section 2, the list of section 3, how to run it. Before the end: both type checks (`NODE_OPTIONS=--max-old-space-size=5120`), eslint, prettier, `regen-shared --check`, `scripts/check-expected-red.sh`, the `test/architecture` files that name what you touch. Push after every part to your own branch, never force, no pull request, no run on GitHub, no advisor tool, no other agents. Never write that something is so that you did not run. Commit "LIST CHECK-MACHINE-1" as soon as section 3 has its first causes, so that the other lane can read them. The last commit is `CODE FINAL CHECK-MACHINE-1` or `STOPPED CHECK-MACHINE-1: <plain reason>`.
