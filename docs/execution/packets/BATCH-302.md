# BATCH-302 — the webstore's first blocks: asked only of some, files that go along, a valid paper, what a step still needs, words to agree to

Status: BUILDING (the pieces are in and green here; it lands after 301 and 298, and is numbered anew then)
CI tier: pull request
PIECES IN BATCH-302: OUTSIDE-1-A1, A6, A3, A2 and A4. A7 goes into BATCH-303, inside which this batch lands. **The read of the join is still owed;** nobody else has read it yet.
Branch `packet/BATCH-302` from `packet/BATCH-296` at 0ca7d3359b, with 296 whole at c110f6b0bc (accepted). Integrator lane: no new feature. Critical: money, rights, signing, company separation, migrations. **RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** Each piece widens a block that stands: the rule on an action, the button that makes a record, the part of a record's page (its record). The join adds no block, page or change kind.

## For the owner: everything new, checked against the picture of the database
**No new login, role, right, table, setting, tick or clock, and no way outward.**
| New | What it is, in plain words |
|---|---|
| `carry_record_files` | One function. It links the files of a record to the record that the same press makes, all or none. Only the server's own login may call it. |
| `carried_from` | One column at a file: which file it was linked from; with it an index and two checks, so that one file is on one record once. |
| Four changed functions | "Undo this press" passes over files that came with the press. "Is it signed?" holds nothing still for a page that only looks. The two lists of what is closed have four things more. |

**What it does, once it is open:** something an action asks can be asked only of some records ("a photo only above 5,000"); a button takes files along; an action needs a valid paper of the customer; a page says what a step still needs; an action asks to agree to your words and keeps them with who said yes.
**Closed in the real sign-in, all of it:** `askedWhen`, `linkedHas` and `wordsAgreed` under `guardMove`, `files` under `declareDocumentGeneration`, alone and inside a set, in the program and in the database. The part "What … still needs" is closed as every part of a page is.
**To hear:** nobody can agree to words for a person. Work in bulk, a rule for rows, a workflow, the assistant and an exchange say so and stop.

## The pieces, each a merge commit of its own, at the commit the brief or a note names
| Piece | Migration | Reader | Suites |
|---|---|---|---|
| OUTSIDE-1-A1 `eb97c080cb` | 0447 | 410 | 910 to 912 |
| OUTSIDE-1-A6 `1ec7946a46` | 0448 | 411 | 913 |
| OUTSIDE-1-A3 `0d2cdda18a` | 0449 | 412 | 914, 915 |
| OUTSIDE-1-A2 `3f84ceba4b` | 0450 | none | 916 to 918 |
| OUTSIDE-1-A4 `e1db665f0a` | 0451 | 413 | 919 to 922 |

The loader refuses a gap, so the numbers follow 296. **301 holds 0448 to 0452: whoever lands second numbers anew.** Migrations and suites are provisional until then.

### Functions that two pieces state
- `staff_member_closed_part`: 0447 states it whole, from 0445 (296) and A1's row. 0448, 0449 and 0451 change it in place. `staff_part_waits`: 0438 with the part of 0444 (296), then in place by 0447, 0448, 0449 and 0451. A4's own file stated the first one whole from an old text and would have opened what 0428 to 0449 closed; it is written anew. Each finds its place by a comment that no control takes out.
- Nothing is lost: `closed-parts-kept` now compares the text the tests read with the picture of the database, to the letter, and refuses a form of change it cannot read.
- `transition_guard_signature` (0349, then 0450) and `press_touched` (0448) are stated by one piece each.

## What git joined and was not right
- **A warning looked at a record that was not there.** A rule for rows makes a record and then moves it, in one act. The look at the company's warnings went over a connection of its own, where that record is not there yet. So a warning came for records it is not asked of, and by reading one could go by unseen. It looks in the act itself now (`batch-302-some-warned`, the test the read of 296 asks for).
- **A rule for rows ended with an error page** where the company's own rule refuses the move. It says why, and goes on with the next row.
- **What the assistant reads of `guardMove` was 831 KB**, 499 in A1 alone, for a condition was written out at every depth. Now each shape stands once: 16 KB.
- **`unchangedFor` on an Issue** (batch 294) would have been asked of every document whatever condition stood beside it. Refused in words, in Customize and in the design.
- **Words were offered for the Issue of a document of the books**, where nobody asks them. Not any more.
- **Words by the other doors:** work in bulk, the step form and an exchange say it before a yes.
- **"What this step still needs"** knew neither the bank, nor a field that was changed, a paper or words. Each has its answer, its words and a real press it is compared with. Whether something names a record is told by the right to read it; what the bank showed of another company is told to nobody; a field that a step of the action fills in counts like one typed in.
- **The musts and shoulds of A3's read:** two moments are compared as moments; a paper accepted between two looks is a sentence, no error; the search has no order.
- `readByAPerson`: none of the five is a new way to run an action; `ai-warns` says so, and now also who says the words.

## Must for the merge with 301
301 starts a workflow when a file is handed in (`file_by_person`, 0451 there). A file that a button takes along is not handed in. Whoever is second adds `AND v.carried_from IS NULL` there, with a test and a control. Git shows no conflict.

## Checked here
- Both type projects, the build with its declarations, eslint and prettier on what was touched, `regen-shared --check`, all 9,475 control texts, boundaries, document names, language coverage, the shipped release, the demo, the lineage, the page budget.
- **PostgreSQL, green, 45 files,** more than the rule's 25: after each piece the files of the places both sides changed, among them every new file of the five, closed parts, migrations, grants, standing authority, selling, credit, bills, files, undo, the bank, approvals in steps, exchanges, rows by rules, the speed of own pages. Browser: the clicks of the five pieces in Chromium.
- **Unit and compiler, 220 files** that touch what both sides changed: green, `linked-step` and `report-two` after 296's cure. **Architecture, 59 files:** green but for `ci-checkout` (it wants the whole history) and one test of `repository-hygiene` (a real Docker); two reds were ours and are cured. `dependency-boundaries` and `test-lock-observability` were not run here. Preflight: all steps green but `records`, which wants the whole history too.
- **Controls run red and restored:** the ten of the join (`b302-…`); on the moved lines `aw-row-` and `aw-set-in-the-database`, `lh-row-` and `lh-set-in-the-database`, `lh-other-customer`, `lh-a-day-short`, `lh-taken-back`, `a6-files-closed`, `a6-files-closed-in-sets`, `wa-closed` and its three, `wa-same-id-elsewhere`, `wa-said-after-the-tick`, `wa-figures-not-shown`, `be-exchange-rule-unsaid`. The other controls of the pieces were not run again: each still finds its text exactly once.
- The whole suites are left to the full run on GitHub.

## Limits
- A1: a plain "not booked" after "nothing has it, only of some" is refused as said already (its read, should 1). A3: a finished paper that names a merged double does not count. A6: whoever erases a file must follow `carried_from`. The rest stands in the pieces.
- An action with a step of its own that is refused for a bill says that the figures are shown on its page, not that the bill is open. Refused either way; older than this batch.
- The assistant's first call: 16,355 of 16,384 bytes, as in 296, 29 left; no new kind of change came.

## Test it yourself
In the demo, as owner: Customize, "Rule on an action", "asks to agree to your words"; choose "only some records" and an amount; approve. On the page of that type add "What … still needs". Open one record above and one below the amount: the page says it, the press asks it, and the words stand in "Changes" afterwards.
