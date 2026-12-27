Verdict: REVISE
Round 2 read: 79835e2e00c3e8284c56c5b05622d6035adf4f8e (packet/BLOCKS-ONLY-1, with packet/BATCH-281 78441c555 merged in)

The four points of round 1 are cured. Two sentences of tonight's new text are blocking. Both cures are words only, and need no new
review if taken as written here. The test's matching logic was run over git reads (no suite): green on this head and on 78441c555.

## Blocking (AGENTS.md, CLAUDE.md, RULE-ZERO.md alike)
1. **"Always allowed" can be read as lifting the older limits (a, c).** The new text says sandbox code "never posts, pays or sends by
   itself" and "acts only through the shared safe actions". It does not say: only PROPOSES, never APPROVES or signs, NO NETWORK.
   Plan 10.4 and ADR-0073 say so ("no tenant scripts with posting or approval authority"; network access, wider permissions, rules
   with nobody watching and tax each need the owner's own decision), but §1 now ranks RULE ZERO ABOVE the plan and the ADRs.
   Example: a lane gives a company's workflow code an outside call, or lets it approve at night, and quotes "always allowed, ranks first".
   CLAUDE.md and "OUR modules use what every company can use" have the same opening: also for rights that stand closed in the real sign-in.
   Cure, (i) in the sandbox paragraph: "It only proposes, through the shared safe actions, and a person says yes. It never posts, pays,
   sends, signs or approves by itself, and has no network access. The limits of plan 10.4 stand." (ii) under §1: "RULE ZERO decides
   what a thing is made of, never who may do what: every rule on security, access, money, approval and company separation in the
   plan and the ADRs stands above it." CLAUDE.md: add "within the limits of plan 10.4".
2. **A hand-made screen can come in as sandbox code (b).** Only "OUR code OUTSIDE the sandbox" for one page is called a breach, and
   review-tiers says "Code in a company's sandbox is no breach". So a ready-made module of ours whose sandbox code returns the
   whole page "Pay the drivers" passes by the letter. The owner named "special queries or work flows"; all else is blocks and engines.
   Cure: "Sandbox code finds, calculates or proposes. It draws no page, list, form or button: blocks show what it gives. In a module
   of ours it stands only where no block can do it, and the record says why." In review-tiers: "... is no breach, unless it draws a screen".

## In the same edit, not blocking (d, e)
- Ordinary bug fixes do not all stay green. The 15 `buyingHeading(` lines keep 60 characters, so also the code AFTER the title:
  renaming `problems` to `told` beside "Journals that repeat", or a CSS class beside "Paid", is red. End the match at the title.
- Bare names: a renamed loop variable (`name` to `one` in give-numbers.ts) is red, and so is every new file that reads
  `searchParams.get(name)`: BOOKS-REPORT-1 is red today for `source-report.ts#name`, a general part. Any `params.get(id)` on an ordinary Map in
  apps/api too. The failure text names no honest way for an address: add "a name a GENERAL component reads: a line that says which".
- Settling: no command does it, and that is right (an automatic one would list a new page unseen). Run the one test file, take the printed
  lines over by hand, write each "new" line in the batch record. Workable: SMART-LIST-1, TICK-ACT-1, BUTTON-ACTS-1 and IMPORT-BOOKS-1 need
  nothing today; SCREENS-UPGRADE-1 needs about a dozen lines (10 addresses, a bare name, `declare-company-look.ts`).
- Settling CAN hide a page: `"Pay the drivers": 1` under `headings` is green without a line under `general`; the test only checks the lines that
  are there. Say in HOW and `about`: "`headings` and `handMadePages` only lose lines or change words; what is new stands under `general`", and let the test
  accept headings from both. Then one look at the diff finds it. Until then the Critical read of the list is the only guard.
- Still open, for the reviewer: `const p = url.searchParams; p.has('payDrivers')`; an `<h2>` page under an old address (AGENTS.md item 10 says so honestly).
- It cannot ride on 280: 9 lines of the list exist only with 281. With 281 or after it, as planned, it is exact.

## Round 1 points
1 cured, wording of company code: see blocking 1. 2 cured. 3 cured: compared both ways, a swap of two named pages is red. 4 cured: the planted ways are red,
apps/api and every package are read, change kinds and `MONTHLY_BOOK_PARTS` are closed lists, and the text claims no more than the test does.

---
# Round 1 (REVISE), kept as written
Read: c462b8d966257a79a74f62a9c83591681c04112c (packet/BLOCKS-ONLY-1, on main 9eba30306bf925e32390acff25caa89f8c74c449)

Right direction, all small cures. The test's logic was run over git reads (no suite, no build): green on main and on the heads
of 277 (1f2ce45f7), 278 (0802053dc), 279 (84d8e8e21), 280 (15dd604e5), 281 (19290ae5a). A planted `<h1>` in a new file and a
planted quoted address are red, as claimed. The ways round in points 3 and 4 were run too, and are green.

## Blocking

1. **The text leaves out half of the owner's sentence.** They said "engines and blocks ... OR FREE CODE". No file (AGENTS.md, CLAUDE.md,
   skills, RULE-ZERO.md) says a company's own code is allowed.
   Example: a reviewer meets a company's own small rule (COMPANY-RULES-1), reads item 1 "never", and must answer REVISE.
   Cure, one line in AGENTS.md and RULE-ZERO.md: "A company's own code, kept with that company and run through the shared safe
   actions, is allowed. Our code for one company, page or feature is not."
   Same edit, two more gaps in AGENTS.md:
   - "on by default" is missing (RULE-ZERO.md point 10 has it). Item 8: add "and it is there by default".
   - §1 still says "plan > accepted ADRs > skills > this file", so the rule that "comes before every other rule" ranks last.
     Cure: "RULE ZERO > plan > accepted ADRs > ...".

2. **What is NOT meant stands only in RULE-ZERO.md, and the test punishes it.** AGENTS.md does not name sign-in, Customize itself, the
   "read it and say yes" step, refusals, or the accepted batches 277 to 281. Item 10 then orders REVISE on all of them.
   False reds are likely: of the 9 headings that 277 to 281 add, 2 are refusals ("Not yours to open"; "Clock in" with role=alert).
   A new step file with `<main role="alert"><h1>Not done</h1>` is red. So is a new GENERAL component whose heading is only
   `${h(surface.label)}`, as board.ts, calendar.ts and work-plan.ts have; the list's `about` says headings "only go down", and the
   test says "do not add a line". An honest lane has no way through.
   Cure: (a) copy the paragraph "What is not meant" and the sentence on 277 to 281 into AGENTS.md; (b) in the failure text and in
   `about`, name the two honest ways: a refusal goes through `messageBody` (message-render.ts; not counted), and a new general
   component gets a line of its own, marked general, with its made-up record type test named, read as Critical.

3. **The list of headings does not only shrink.** `accepted` is spare room that nothing takes back.
   - On main today 9 hand-made headings pass: 2 in surface-runtime.ts, 3 in surface-composition.ts, 1 each in four others.
   - Later: TICK-ACT-1 deletes a page with 5 headings; the test asks to lower `now` only. `accepted` stays 70: 5 new ones are free.
   - A swap is never seen: delete "Late", write "Pay the drivers" in the same file, the count is equal. That is exactly the work
     the five block lanes start now, in exactly these files.
   Cure: list the heading TEXTS for each file (what follows `<h1...>` or `buyingHeading(`, with how often), one list, no `accepted`,
   and require it to be equal both ways. Make it on the tree of the batch that carries it. Add a control for the swap.

4. **"Refuses a new hand-made page" (AGENTS.md item 10) is more than the test does.** Each of these passes today:
   - `const name = 'payDrivers'; url.searchParams.has(name)`: the bare names `name`, `key`, `id`, `parameter`, `parameterId` are listed for every file.
   - `const params = url.searchParams; params.has('payDrivers')` (calendar.ts, map-view.ts and work-plan.ts read that way);
     `searchParams?.has(...)`; double quotes; a template string.
   - Routes in app-server.ts: `pathname.startsWith('/drivers')`, `switch (url.pathname)`, `pathname === DRIVERS_PATH`.
   - A new module that returns `<section><h2>Pay the drivers</h2><table>`, or a branch `?report=payDrivers` in an old renderer.
   - The way the optional pages came in: a new Customize change kind (`declare-pay-drivers.ts`), or a fourth member of
     `MONTHLY_BOOK_PARTS` beside `cashFlow`, drawn under the listed address `BOOKS` with an `<h2>`.
   - Any page in apps/api/src (five files there write `<h1>` today), or markup in a package other than postgres-provider and domain.
   - A new panel, list or button without heading and address: never seen.
   Cure, small: (a) list the bare names together with their file; (b) widen the pattern to the spellings above; (c) scan apps/api/src
   (today's five listed) and every packages/*/src for markup (none has any at 281, so it is green at once); (d) list the files of
   `packages/customization/src/change-kinds` and the members of `MONTHLY_BOOK_PARTS`: a new one is red until its line says which
   general block it is; (e) item 10 and review-tiers say: "The test sees headings, addresses and change kinds. A panel, a list, a
   button or a branch in an old page is yours to find." Each of (a) to (d) with one planted example, as the test already does.

## For the lane that joins it
- No landing of 277 to 281 is red at the heads read, and `acceptedIn` is enough for their two addresses. But 279 to 281 still move, and
  at 281 every file stands exactly at its limit: one more `<h1>`, a refusal too, is red. Best carried by 281, or by the first
  batch after it: then the list is exact and needs neither `accepted` nor `acceptedIn`.
- It changes the Critical paths in AGENTS.md: the batch counts as Critical, needs full CI and a Critical read before the queue. Later, so
  does every branch that deletes a page and shortens the list; say so in the five block briefs.
- packet/GENERAL-BLOCK-1 (f7af594ea) says the same in AGENTS.md §2 and CLAUDE.md and CONFLICTS in AGENTS.md. Join only this one.
- It merges cleanly with 279 and 281. After regen-shared, check that the row `general-blocks.test.ts` still stands in repository-hygiene.test.ts.
- On the joined tree run general-blocks, repository-hygiene and ux-grammar-skill (test/architecture), then prettier; no full run for it alone.
- The batch record names the debt: My result, Change what a record is linked to, What the pick list is made of, Use these dates.

## Filed
- `LINK_CHANGE_PARAMETER` says "batch 280"; it comes with 278. An `acceptedIn` page that is later deleted is never asked off the list.
- `addresses` holds names that no accepted batch reads: `WHOLE_LEDGER`, `FILE_PARAMETER` (LEDGER-FILE-1, whose page batch 282 leaves out), `MOVE_TIMELINE`, 'looks', 'typing' (SCREENS-UPGRADE-1). Add them when they land.
- `about` calls every address a part of the platform, but the record says they were not judged. Statement ('account', 'statementReview'), `PICK_CHOICE` and the email page of SEND-MAIL-1 are hand-made: move them to the debt.
- Nothing in force is lost: §10 and the cut lines in the head and §2 are history, kept in the ARCHIVE files. Skill sizes 103 of 120 and 69 of 100. The delete-to-add rule is not met; the record says so, by the owner's order.
- review-tiers reads after the merge; for RULE ZERO that is late. One line: "RULE ZERO is checked before the join". ux-grammar: "every page is design made of" should read "is a design made of".
