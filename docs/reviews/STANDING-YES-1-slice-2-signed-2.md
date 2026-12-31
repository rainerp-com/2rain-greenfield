# Second read of SLICE 2 of STANDING-YES-1, what may be signed, at 7b0f0befc8

ACCEPT WITH MUSTS, commit 7b0f0befc8 (difference from c7946f4967). Three musts, each small. Reading only: nothing was run. What the shipped application allows I worked out by hand from its design file.

## MUSTS

**1. The form does not show why an act is closed, and can say something untrue instead.**
- Where: `packages/postgres-provider/src/standing-yes-engines.ts:240`. It asks the database only about acts that `standingActs()` has already let through. That function still drops, without a word, everything it closes itself: holds, bookings, approvals, linked steps, a move that calls off, lines, bills.
- Example: a company's workflow prepares "Take", which holds stock, and nothing else. The owner opens the form and reads: "No program of your company prepares anything that could be signed for. A workflow has to propose it …" (:395). The workflow does propose it. Beside other acts, "Take" is simply missing.
- The list "These stay a person's, every time" (:381) can hardly show more than our supplied core types and moves that give a number. No test looks at it.
- The record ("shows its words") and the catalogue's `reads` promise the opposite. The order was that what the application knows beside the judge is told to the database or falls away.
- Cure: ask `standing_yes_offer` about every act that `standing_yes_askers` returns, with the type from `standing_act_of`. Use `standingActs()` only for the shape of the form. Acts of an engine are not in the design, so they need words of their own; otherwise they read "not there any more". Add one test with a held move.

**2. A field that says the tax code can be signed for in two places.**
- Where: `db/migrations/0490_standing_yes.sql`, `standing_fields_of`, the `CASE part` lines after :300. Of a button it reads only `target.lines.taxCode`, and of `billingPlans` only `bindings.termsFieldId`.
- A collecting button keeps the tax code in `target.sources[].taxCode.fieldId` (`document-generation-schema.ts`, kind `collect`). A price rule has its own `taxCode` (`billing.ts:480`, read as a stored field by `billing-generate.ts:683`).
- Example: "Tax code" on a delivery that is billed at the end of the month. The owner may tick it and reads only "a button copies it into what it makes". The program then decides the tax on every invoice. Plan 10.4 and ADR-0073 say that tax is never covered.
- Cure: take every `taxCode`, `role` and `currency` at any depth of these two sections, for example with `jsonb_path_query_array(x,'$.**.taxCode')`. Test both places.

**3. Two of the words beside a field are untrue, both where money goes by it.**
- **The address papers are sent to.** `standing_part_words` (0490:234) says "papers that go out show it" for `documentEmails`. The only field that section can name is `addressFieldId`. Example: an app is signed for "Email" on customers. It changes an address, and the next invoice somebody sends goes there. The database already refuses this to a role for that very reason (0401, `role_press_never`). Cure: say "papers are sent to it", or close it as 0401 does. For a stage, say that a paper may be sent from there.
- **A price or rate that a button bills by.** 0490:232 says "a button copies it into what it makes", and :336 counts a plain number as an amount only for `catalogPricing`, `companyBudget` and `billingPlans`. The hourly selling rate, the price of a collected record and the value of a rate table are plain numbers named in `documentGenerations`. Example: "Per hour" goes from 95.00 to 1.00 on any number of rows, with no amount counted and no word that it is billed. S3 asked for exactly this. Cure: for a button whose target is not `create`, say "what is billed goes by it", and count its `price`, `rate` and `valueFieldId` as amounts.

## S1 TO S8
- **S1 cured** at its root. Tests in the judge and in the unit test, and a control.
- **S2 cured.** The whole row less named columns. Tests with an email condition and with a new column.
- **S3 cured** for sections that are objects and for keys of operation, move and button, with tests. Prices: must 3.
- **S4 cured** for the stage it leads to, the stage it leaves and the made type, in words and in the contract, with tests.
- **S5 cured** for outside views, customer links, printed papers and totals. Email address: must 3.
- **S6 cured**, with a test that would be red without it.
- **S7 cured**, with a test (150.00 to 1.00 counts 150.00; 5,000.00 waits).
- **S8 cured** in ADR-0073 and plan 10.4.

## THE LIST OF WHAT IS HARMLESS
- **Too much closed?** No. In the application as it ships, six acts can be signed: change a contact, its role, its address, an item, another name of an item, a location. All six are lists that every company shares, and the form says so. Every move and button comes from a company's own types, and plain ones stay open.
- **Sections, and the keys of an operation, a move and a button:** I found none named harmless that is not. New sections of batch 303 count until somebody looks.
- **Keys of a field** are held against no list; only `numbering` is asked (first should).

## WHAT ENDS A YES
- **Leaving out the body of a workflow that starts at the stage is right.** What it proposes needs its own yes, which ends with its own body. What it does without asking was approved with the release, and happens after a person's press too. A new workflow, or another trigger, still ends the yes.

## SHOULDS
- `requiresAssistantConfirmation` on a field is not looked at. The shipped "On credit hold" carries it and can be signed for with no word beside it.
- Supplied fields that our own code reads by name get no word: credit hold, credit limit, inventory policy, tracking, standard cost, location status, default tax code. `role_press_never` already knows several of them.
- The list says a yes stands while every act is refused, where `standing_yes_never` closes it but the contract is the same (a record follower added; stock held by the lines of the type). At 0490:966 ask that too.
- "A workflow starts when one is made" is also said of a workflow that starts at a later stage, by the clock or by a condition. "People outside see it" is also said where the view shows only later stages.
- What changed is told by how things are now. After a workflow was taken off, the owner reads "a workflow starts when a record comes there". A change of the field itself (a new choice, its order) reads "another part of the application goes by it".
- A printed paper that begins to show a signed field does not end the yes; an outside view does.
- A hold or a booking at a stage is told as "another part of the application goes by it", not as stock or bookings.
- `party_role` kind and status decide which contact a sign-in may be linked to. That stands in `entities`, so no word is said.
- `effect` is taken whole as harmless; hold its keys to a list too.
- The test "the shape that a form offers is never wider than the judge says" proves the opposite direction. Rename it.

## RIGHT
- Words in the signature, the list and history come from the design; the pages no longer send any.
- Decisions, the review and the form use the same words, and shared lists are named as such.
- A paused app says so and calls nobody.
- The three moves that a person reads first are asked of the design.
- **RULE ZERO:** nothing new draws a page or names a type or trade of a company, and the tests use made-up types.

## COULD NOT CHECK
- Whether the form shows an amount among the fields to fill in once it is chosen as what is counted.
- The controls that the record says are still running.
- The counter, the guards and the locks belong to the other reader.
