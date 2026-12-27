Verdict: REVISE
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
- review-tiers reads after the merge; for RULE ZERO that is late. One line: "RULE ZERO is checked before the join".
- ux-grammar: "every page is design made of" should read "is a design made of".
