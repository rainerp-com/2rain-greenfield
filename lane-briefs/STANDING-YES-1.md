# STANDING-YES-1: a company's code acts by itself, where the owner said yes beforehand, up to a limit

Owner, 30 December 2026, asked "How free should a company's own code be?", chose: **"Free, with limits. Companies tick what code does alone, money included, with amount limits."** This replaces, for company code and for outside apps, "it only proposes" and the limit of 16 December ("no tenant scripts with posting or approval authority") as far as POSTING goes. Approving stays a person's. Everything here is built CLOSED; each opening is a yes of its own.

NEW branch `packet/STANDING-YES-1`, made from `packet/BATCH-298` at exactly 4e894de20a7968a2a3780a7e536bdcd75b3dc745 (it has the proposals of workflows and apps, DOOR-2, workflows by the clock and AI-SEND-1). It is still being joined: merge `packet/BATCH-298` when its last commit says JOINED BATCH-298, or when a note tells you.
**Read first, all binding:** `AGENTS.md`; from `origin/claude/lane-briefs`, folder `lane-briefs`: `RULE-ZERO.md`, `OWNER-RULES-1225.md`, `CI-RULES-1227.md`, and from `FIELD-MEANING-1.md` the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE. Then ADR-0073 whole (above all R1 to R4, Standing authority, Proposals), ADR-0081, `DOOR-2.md` with its four slices, `docs/architecture/posting-kernel-guarantees.md`. Critical: money, stock, rights, once only, company separation.

## 1. In plain words
A rental firm's own program finds machines that came back late and prepares a late fee, 85.00. Today Sam reads each and says yes. The owner signs once: "Late fees of this program: yes, up to 200.00 each, 1,500.00 and 20 a day." From then on 85.00 is done, and the history says by which program and under whose standing yes. One of 340.00 waits for Sam as today, and says why: "340.00 is above 200.00." The owner stops it with one press.

## 2. The one idea
**Code gets no new way to act.** It goes on preparing an act (`propose` of a workflow, `/ask` of an app); both already stand in one list, `workflow_proposals`, with one key for life and the act's own review. New is only WHO may answer: beside a person's yes, a STANDING YES that the owner signed beforehand. What it does not cover waits for a person exactly as today. So no second path to money, stock or sending is made, and an app's login gets no wider.

## 3. Facts read on the base; look again before you build on them
1. `STEP_CATALOG` marks what a workflow may prepare (`workflowMayPrepare`): `move`, `setField`, `makeRecord`. What pays, posts or sends has `onlyByYes`; many others say `notAStep`.
2. `platform.standing_authorities` (0245): signed by an owner with a fresh decision used once; one holder, one company, listed operations; the holder's rights of NOW, cut to the list; ended by any owner; suspended when the holder loses a right, the seat or the account. It knows schedules and refuses bills, sends, stock and bookings by its text in ADR-0073.
3. ADR-0073 R1 wants for such writes "a recorded human decision bound to the exact plan". A standing yes is bound to asker, act, type, company and limits instead. This is the amendment to write, in the owner's words, with the date.
4. The AI has limits of its own (`run-rights.ts`, 0422): amounts in whole smallest units, sums over one chat, "not known" asks. Same way of counting; do not copy it and do not change what the AI may do.
5. DOOR-2 lets an app do harmless drafts alone (`appAlone`), has the number for a day, the lists "what apps did" and "far more than usual", and Pause. That stays, and those lists take in what is done here.
6. A workflow runs in the locked room (CODE-ROOM-1); in a signed-in store `saveWorkflow`, the scheduler and the answers to proposals are closed.

## 4. Rulings (if the code proves one wrong, say so in the design page; do not build round it)
1. **Nothing without a tick.** No standing yes: a person is asked. This is the opposite of the AI, on purpose, and the page says so.
2. **What one standing yes names:** who asks (one workflow or one app), the act, the record type, the company, how many a day; for an act that has an amount, the most for one and the most for a day in one currency; optionally a last day. An act that pays, posts, moves stock, books or sends cannot be signed without its numbers. The company chooses the numbers freely; we set none and advise none as a rule.
3. **The figures are the act's own**, those a person would read in its review, worked out again inside the transaction that does it. Never the code's words. No figure, another currency, a figure that changed since the review: a person is asked.
4. **Counted in the database**, under a lock, in the company's day, in the same transaction as the act. Two at once never pass the limit together. What was taken back later stays counted.
5. **Its rights:** those the holder has now, cut to the signed list. The holder is an owner, by a decision signed for exactly this. No right is made. If the holder goes, everything waits for people again, and the owners are told.
6. **Never by a standing yes**, a closed list the code cannot widen: an approval, or answering for somebody; an act that needs an approval by the company's own rule (it is handed in for that approval, no more); rights, roles, keys, sign-in; the design; tax rates and treatments; signing for a customer; opening a closed month; taking history away; another company; a standing yes or its limits.
7. **What was signed is what runs.** A new version of the workflow's program, or an act whose contract changed, waits for a new yes. We cannot see the program of an outside app: the page says that plainly, and its yes ends when who made it or where its data goes changes.
8. **No circles.** An act done this way may start another workflow, whose own standing yes counts for itself. The page names what the act sets off. The number for a day is asked in every step.
9. **The history never says that a person confirmed it.** It says the program, the standing yes, who signed it and the figures. Undo or the opposite entry is the ordinary one, by a person.
10. **One press stops all company code** that acts by itself in a company, and one press each. An act under way ends whole or not at all.
11. **The assistant** may say which standing yes a program would need, in words. It never signs, sets or widens one.

**RULE ZERO.** Every act of the catalogue, every type, every workflow and app alike; no type, trade or act is named in the engine. The list and the form are ordinary blocks over a source. The proof stands on made-up types.

## 5. Slices, each complete and closed, pushed with "SLICE n STANDING-YES-1"
0. **The design, at most two pages**, commit "DESIGN STANDING-YES-1": tables, functions, who may run them, order of locks, what a taken-over worker or door could do, and ONE TABLE OF ALL ACTS of the catalogue: can it be prepared; is it whole in one transaction; where its amount comes from; how it is taken back; never, and why. It is read by somebody fresh. **Slices 2 to 4 wait for that read; slice 1 does not.**
1. **Every act can be prepared.** What pays, posts, sends, moves stock or books may be prepared for a PERSON'S yes, in its own review, once. An act that is not whole in one transaction stays out and says why. Alone useful, and nothing acts by itself.
2. **The standing yes**, for the three acts of today: sign, count, answer, wait above the limit, history, both stops, the lists of fact 5, suspended and ended.
3. **Stock, bookings and sending.** For sending the number counts receivers, and an address that no record holds is never sent to.
4. **The books and paying**, by the posting kernel as it is. The kernel is not changed; if it must be, STOP and say why.
5. **In Customize and the assistant:** a program says what it would like to do alone, the owner reads and signs it on one page; the kit for app makers says which asks were answered at once and which wait.

## 6. How we see that it is right
- On PostgreSQL, two made-up types and one act of each family. At the limit, one smallest unit above, the sum of the day, the day's end in the company's time zone, two at once, the same key again, a stop in the middle, a restart between yes and act.
- The amount changes between preparing and doing; the program's words say another amount; another currency; no amount.
- The holder loses the right, the seat, the account; the program changes; the act changes; the type goes in an upgrade: all wait for people, nobody is stuck.
- **Controls**, for rulings 1, 3, 4, 5, 6 and 7, with the database asked past the application too: a counter altered, a standing yes of another company, one that ended, one for another act, an unsigned one.
- A firm without company code pays nothing measurable. Time of one act by a standing yes against a person's.
- By clicking, the late fee of section 1, from signing to stop.
- Your files and neighbours, both type checks (`node --max-old-space-size=5120`), eslint, prettier, the `test/architecture` files that name what you touch, language coverage, `regen-shared --check`, `scripts/check-expected-red.sh`. Whole suites are GitHub's, later.

## 7. Closed in the real sign-in, each by a word of its own
Preparing the new acts; a standing yes for records; for stock, bookings and sending; for the books; for paying. Money opens last. Not built here: running an outside app's program with us, free network access, limits for the AI, a yes for several programs at once, an advice how high a limit should be.

**The rules that say otherwise** are corrected in your branch in the slice that makes it true, with the owner's choice as quoted on top and its date: Rule Zero in `AGENTS.md` (code in the sandbox), its line in `CLAUDE.md`, plan 10.4, ADR-0073. Only those sentences. They say that it is built and closed, not that it is open.

**Record** `docs/execution/packets/STANDING-YES-1.md`, at most 90 lines, `Status: BUILDING` on line 3 until the end, then `Status: BUILT`; `CI tier: pull request`; on top FOR THE OWNER in plain words: every new function, table, right and login, and what a taken-over program could do at worst within a standing yes. Migration numbers are provisional.

**Working:** push early and after every part; look for commits FOR THE LANE every fifteen minutes; while you wait for the read of the design go on with slice 1; never end your turn while something runs. Commits with explicit paths, each ends with the lines `Packet: STANDING-YES-1` and `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Never force, never push main or another branch, no pull request, no run on GitHub, no advisor tool, no other agents. The repository is public: invented names, hosts under .test. Never write that something is so that you did not run. Last commit: `CODE FINAL STANDING-YES-1`, or `STOPPED STANDING-YES-1: <plain reason>`.
