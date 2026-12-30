Verdict: ACCEPT
f77ef3ea0bc57718f734f543c6703df893be6af0

Read with git only, the difference from 5703b1a67f; nothing was run. Both musts are cured and nothing is left that does harm. One thing belongs to the join: a list in a test needs two names (below, "At the join").

BANK-MATCH-1 slice 2 is **not** in this commit. The merge 318e273132 brought in a note for the lane alone; 7b81745d1d and 3e98d7139e are no ancestors. Slice 1 of it (1f70cd21c3) is contained.

## 1. The musts

**Must 1, the undo goes by what became of the record: cured.** `row_made_back` (0414) is the one answer, used by `row_make_undo` and, at commit, by `row_make_whole`.

- *Entry turned back before:* every entry of the record has its opposite, so the line is only let go; nothing is posted, also when the month is closed. Tested: booked, statement finished, turned back later, reopened, undone.
- *Bill issued and voided:* told by the state of the paper, so a bill that wrote no entry counts too. Tested with and without entries.
- *Bill issued and standing* (paid or credited as well): refused with "Void it first", and the database refuses it too.
- *Changed between the look and the yes:* the answer is asked again behind the locks and compared; another one stops the undo.
- *An entry with a day of reversal of its own:* a rule cannot fill in that field any more.
- *Typed lines on a draft, or a stage without Remove:* refused in words that say what to do first. Before, the lines gave a general error page.

One case stays and is right as it is: a paper of the stock that was posted has no void. What came in did come in, so its line stays held. Only the words do not fit (should 2).

**Must 2, the undo without a rule: cured.** The button is offered as long as the list "What was made from rows" stands on a page. `may` asks for the right to read that list, and the undo asks for the right to post or remove the very record, also where the line is only let go. `did` knows its own press by the request kept in the note, not by the rules. Tested with every rule taken off, through the page.
A small rest: if the list was never placed on a page and the last rule goes, the list cannot be placed any more (`row-make-source.ts:55`; the unit test fixes exactly that). The way out is to make any rule and place the list, so this is a should.

## 2. The shoulds that were ordered

| | What | Its test |
|---|---|---|
| 1 | A rule is refused if Remove is not allowed where its last step leaves the record (`row-rule-problem.ts`) | yes, in `declare-row-rule-customize`: refused, allowed, and without the step |
| 2 | A rule that posts and does not touch the line's account in its currency is refused; "stays open" is said only of what posts nothing | yes, in `row-make-edges` |
| 3 | An amount of a part has a currency; a line in another one does not fit and is refused | yes, in both |
| 4 | A later file is told that a line with something made of it stays | yes, `bank_lines_plan` with a free line beside a held one |
| 5 | The two controls name their one sentence | done |
| 6 | The missing tests | all there: two accounts, the same press twice, a failure after the post, another currency, both races, finished statement, closed month, the tick for the month |
| 7 | The owner's table names the table and what is said anew | done |

"Move money" is cured as said: the post takes its input and its yes from `prepareIssueConfirmation` where journal lines name what they cost, and an ordinary yes only for that one post otherwise. Its test moves money in such a company and presses twice.

## 3. Tests and controls

- Every original text of the 31 controls in the three files (15, 9 and 7) stands exactly once in the file it names. `bl1-alike-at-an-edge` and `match-keeps-its-line` moved with their function to 0414; that is right, because 0414 has the last word.
- `row-undo-asks-what-stands` is red because a bill that stands gets a review: its own reason.
- `row-undo-without-a-rule` is red for its own reason too, but its sentence ("did not match the regular expression") would accept other failures of that test (should 3).
- The two tests of the undo that cover the musts are red without the cure, by reading.

## 4. Grants, functions, logins

By the schema snapshot there is one new function, `north_star_internal.row_made_back`. It runs with the rights of its caller and only the owner of the database may call it; no login. Three functions have a new text and the same callers: `row_make_undo`, `row_make_whole`, `bank_lines_plan`. No new or wider grant, table, right, role or login. The owner's table in the record says the same and is complete.

`bank_lines_plan` was compared line by line with 0413: only `held` changed, with the one join it needs. No new kind of lock: the list of locks for each login needs no line.

All stays closed: `declareRowRule` waits for a review of its own, no clock, no worker. Nothing posts without a person's yes; the undo keeps its own yes.

## 5. What CARD-1 slice 3 may rest on

- `makeFromRow` with a rule without a condition: "Ask for a paper". It holds the line and leaves its booking free.
- `undoMake` for the paper: a draft is removed, a voided one is let go, an issued one is refused.
- `row_made_back(company, type, record)`: archived, turnedBack, voided, issued, or nothing. Use it, do not write it again. No login may call it; call it from a function of the owner.
- `row_makes_books_once` and `row_makes_type_once`: one booking of a line, and one live paper of each type.
- `bank_line_made(line, false)`: something was made of it; `bank_line_made(line, true)`: it is booked by it. `bank_line_told(line)`: matched or on a statement, papers left out.
- `bank_line_bound`, `bank_lines_matched_stay` and `bank_lines_plan`: a line with a paper is neither replaced, withdrawn nor called missing.
- `row_makes_source`: the list, by what the person may read.

Not there yet, and CARD-1's own: a tied paper that posts on the line's account is the line's booking. Today such a make keeps `books` = no, so the match with that paper's entry can be undone alone. Whoever writes `bank_match_undo`, `bank_line_bound`, `bank_lines_matched_stay`, `bank_lines_plan` or `bank_completion_review` starts from the text of this 0414.

## 6. Did the cures make anything worse

No. Whoever may read the list sees the button now, also without the right to undo, and is told so at the press before anything is shown.

## At the join

- **The list of files that may give a yes** (`test/unit/link-set-later.test.ts:264`) is red on this commit. Ruling: `row-make.ts` and `row-hosts.ts` belong on it. Both spend the yes inside the one transaction of the person's press, after the figures they read were worked out again behind the locks and compared; `row-hosts.ts` gives it for the match alone. Add both with one such sentence each. `match-steps.ts` comes with BANK-MATCH-1 slice 2.
- BANK-MATCH-1 slice 2 has a 0414 of its own. This migration goes after it, and all go behind main. Slice 2 writes none of the functions that stand here anew, so the order loses no text; the paths in the controls move with the numbers.
- `serving-gateways.ts` conflicts with slice 2; keep both.

## Shoulds, for slice 2 of this lane

1. When the last rule is taken off and the list is on no page, let the approver's sentence say: "Put the list What was made from rows on a page first, or its undo is out of reach until there is a rule again." Or offer that list always.
2. "Move it back first, on its own page" is wrong for a paper that was posted for good, such as goods that came in. Say that it stands and holds its row.
3. Let `row-undo-without-a-rule` name the button that is missing.
4. Whether Remove is still allowed is asked only when a rule is saved. A later change that limits Remove, or the stages, can leave a rule whose undo is refused; ask it again when a design is changed.
