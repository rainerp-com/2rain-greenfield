Verdict: REVISE
9c49ff9a46b63c5ce5260a76f79bbbe0a2ac2f43

For the owner: the buttons put in and take off the right number, once, and never half. I tried breaks in the middle, twelve presses at once and lost connections.
One thing is missing, and it was a condition: the system writes a reason into the stock document ("ADDED" or "TAKEN_OFF") and no page says so before the yes.
The day is said only as "today", in a general sentence, without a date. Place, unit and number are shown well.
The cure is small: a few lines on the page that asks for the yes. Nothing about the stock or the money has to change.
Nobody who works today notices anything, and in the real sign-in the buttons are closed.

## Must
**M1. The reason that is filled in is not shown before the yes** (`stock-correct-step.ts:945`, the facts of the review).
- RAN over HTTP, company with `codeOnly`: the form says Company, Product, Place, "In EA."; the review says Product, "Put in 4 EA", Place, "There now 0 EA, 4 EA" and the act's general sentence. Neither has a reason; the saved paper holds `ADDED`.
- RAN, same hole: `ask:reason=THEFT` and `ask:happened=...` sent for boxes that were not drawn were written on the paper, and the review showed neither. Where the words are asked, the review does not repeat them either.
- Cure: rows "Reason" (in words: "Added" / "Taken off", or what was chosen), "What happened" where there is one, "Day" (the date in the company's zone) and "Company" always; and read `reason` and `happened` (line 829) only while `now.words` is true.
- Test: over HTTP in `stock-add`, the review holds the reason, the date and the company; sent unasked words are neither on the paper nor agreed to.

## Shoulds
- **S1, before the join: a unit check is red on this very commit.** RAN `test/unit/company-rule.test.ts`: 17 pass, 1 fails; on b058cad449 all 18 pass. The `targets` text (53b4e82e) was taken before fb1bc74a2 changed `compared` in the catalogue; this commit gives 496bac6d. The record calls it green. Cure: take `targets` anew. `prompt` is right.
- **S2.** RAN: the right to post is withdrawn while the press waits: nothing is written, but it says "You may do this in another company now as well", which is untrue. Cure at line 582: a company that is not among them any more is `notAllowed`. Test: withdraw it in `whileItWaits`.
- **S3.** RAN: who may not read places is told "the only place there is", without its name, and can say yes. Cure: refuse in words, or say that the name is not theirs to see.
- **S4.** RAN: on an own type with a filled link to a product, "Product" starts empty and is looked up again; the correction itself works. Cure: start with the linked product where there is exactly one such link.

## 1. One transaction
- RAN, papers, lines, movements and stock counted before and after: a fault at the movement, a fault at the commit, a killed connection while waiting. Nothing stayed; the same key then did it once, and a further press said "done already".
- RAN: 12 presses at once on 10 pieces: 10 done, 2 told "fewer there". While one waits: words wanted, a limit set, the right gone: refused, nothing written. A unit cannot change once goods moved (the database refuses). READ: a place that was archived, a cost, another version.
- RAN, every connection taken from a pool inside a press counted: none outside the books; in the books only the kernel's own `stock_attest_legacy` (`inventory-posting-service.ts:3405`), on the approval pool, as at every Post. No wait on itself found.
- `withinPress` outside a press is the old call (READ); `first-stock`, `opening-stock`, `count-books` 0 failed (RAN).
## 2. Guards, compared with the page's Post
- The paper is saved by the same operations and posted by the same `invoke` (READ). RAN: rights, a limit that wants a yes, a closed day (before the yes and at it), a check of the company's own, below nothing, changed figures. READ: closed books, holds, lists that must be empty first, who may state a cost, the person in the history. None is lost.
- READ: a robot, the assistant and a program have no way in: the entry has no `byAssistant`, and `notAStep` keeps it out of workflows.
## 3. What is filled in, and where it is shown
- Place: by name on form and review. Unit: "In EA." and "4 EA". Company: on the form only. Day: "today" in the act's sentence; in the books "Booked on" with the date. Reason: nowhere (M1).
- Guesses: none found. RAN: an archived place does not count; two places or companies are asked. READ: places belong to no company, a place inside a place counts as a second one, a second unit is not offered. RAN: a single place in quarantine is taken and named, its state is not said; the page of today is silent as well (READ).
## 4. Closed
- RAN: with every openable name opened, `everyKindOpened` is false for both buttons, alone and in a set. Lines: `kind=engineAction` in `STAFF_PARTS_CLOSED` (`staff-review-kinds.ts:358`), `STAFF_ACTS_OPENABLE` holds `setCalendar` alone, and the same in SQL (`0495_role_tree.sql:21`). No part of an engine carries the acts.
- Recorded texts: compared entry by entry, the only difference is 78 offers of the two acts, so taking them anew is right; one of the two was taken too early (S1).
## 5. General blocks
- No page, type or field of a company is named; it names the stock's own parts through `STOCK_PART` (READ). Both buttons work on a made-up "Bench jobs" (RAN).
## 6. Runs (PostgreSQL 16, Node 22.24.0, not the pinned 22.22.2)
- 0 failed: `stock-add`, `stock-add-books`, `first-stock`, `opening-stock`, `count-books`; unit: `staff-review-kinds`, `step-buttons`, `design-writes`, and `general-blocks`. Both controls red for their own reason and restored.
- Own design, a small workshop: a person with 9 of 236 rights (make and read the paper, make its line, post, read products and companies, three of the platform) puts in 1, and 1 stands more.
- NOT CHECKED: a full run, the rest of `test/architecture`, a design whose transfers are reviewed, two servers.
