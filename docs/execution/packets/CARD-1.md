# CARD-1: an account with lines that owes

Status: PAUSED (slices 1 and 2 are written and not tested)
CI tier: pull request
Branch `packet/CARD-1` from packet/BANK-LINES-1 7319b5eefe; BANK-MATCH-1 slice 1 is merged when it says AGAIN. Critical: money, who sees what. Migration 0440 (provisional; in the lane the next free number, the stream refuses a gap).

**A company adds this by** saying of one of its accounts that it has statement lines and owes, **sees then** that account beside its bank accounts and what is missing for its lines, **and without it** nothing about cards is on any screen.
**RULE ZERO.** Blocks: buttons (four new entries of `STEP_CATALOG`), one list over a source (`engine-sources.ts`), and what is there: own record types, "sees only their own", stages, files on a record, "Fill from file", views that tell a person. No card, bank, receipt or type has a name in code. A company can place, word and take off each part. Proof on a made-up type, and on a made-up account that owes and is no card ("Tab at the quarry").

## For the owner's list
No new role, permission, login or table grant. New functions:
| Function | Login | In plain words |
|---|---|---|
| `north_star_internal.bank_source_papers` | `north_star_module_runtime` | reads the list "Lines and their papers": all lines for who may match them, **only their own lines for who holds the account** |
| `platform.bank_paper_lookup` | `north_star_runtime` | reads which lines could belong to a record, before the yes; the same two kinds of people |
| `platform.bank_paper_apply` | `north_star_runtime` | **writes** that a record belongs to a line, or no longer does. It asks for the right to change that record, and for the line as above. It writes no entry and no amount |

**What grows:** a holder without `bank_reconcile` reads day, words and amount of lines of their own account; no balance, no other account, no books. Saying whose account it is goes through "Start bank reconciliation" with one more word (`act: holder`), by `bank_reconcile` itself, not by the tick. All new acts are closed in the real sign-in.

## 1. There already (BANK-LINES-1): used, not built again
Any balance account may have lines; "owes" is its normal side. Signs: plus is a debit, a purchase is minus, 500.00 owed is -500.00; on forms a balance is what is owed. CSV, Excel, OFX, QFX; PDF once a reader is switched on. `moveMoney` goes between any two such accounts.
**Changed: both balances are asked of every file on an account that owes,** in the form and in `bank_bring_in`. Today only a PDF needs them; a CSV without them comes in unchecked. Refused: "2,310.40 is owed by the balances, the lines come to 2,290.40: 20.00 is missing between them. Nothing was kept." An account that does not owe stays as it is.
**Fee and interest of such an account:** money out, booked by "Post bank fee or interest" on an account for bank fees or other costs. It works today; a test proves it. Money back (a refund) is plus. Nothing new.

## 2. Whose it is
Act `sayHolder`, on a record of any type of a company with a link to a person: "This record holds account 2150, from 1 May." Asks: account, which link names the person (only where there are several), from which day.
Table `platform.bank_account_holders`: account, record (type and ID), link, `from_day`, who, when, taken back by whom. One live row for an account and day.
- **The holder of a line** is the person whom that link names, on the record that held the account on the day of the line. The card goes to somebody else: a new record from that day; who had it before keeps their lines, and the new one does not see them.
- The link on the same record is changed: the new person sees the earlier lines too. The review of the act says so.
- The person is found as "sees only their own" finds them (`staff_linked_record_read`). Nobody is linked: only who may match sees the lines.
- Undo: take it back, on the same record. Lines and papers stay.

## 3. Lines and their papers
Source `northstar.bank:source.papers`. Columns: account, day, words, amount, currency, holder, **paper** ("Missing", "Asked for", "There", "Needs none"), its record, how many. A row stands for the record, so it opens the record.
- "There" = a live record tied to the line with a file that was not taken off. "Asked for" = a tied record without a file. "Needs none" = money in, or a line a person said it of, with a reason.
- It rests on the list of a type that holds accounts, so somebody who may read none is not told that it exists. The function then drops every row that is not theirs, by the signed-in person, never by a word of the page.
- Lines that came by a changed file: the paper follows the line that stands for the old one. Taken back with its file: the tie waits on the old line and is not shown.

## 4. A paper finds its line
Act `tieToLine`, on a record of any type, wherever it came from: typed, filled from a file, photographed, or later made from an email (BILL-IN-1). **The act knows the record alone, so a photo and an email go the same way.**
- It takes the amounts, days, texts and currency the record has and asks fixed code (`findParts` of BANK-MATCH-1) which open line of this person's fits: same amount and currency, at most 10 days apart. One fits: it is chosen beforehand, and a person says yes. Several or none: they choose from the nearest 50, and read why. An amount that differs is said, never a reason to refuse (a tip, another currency).
- Table `platform.bank_line_papers`: line, record, how it came, who, when, form key; taken off by whom. A live pair stands once. A line may have two papers and a paper two lines; the review says what is there already.
- It books nothing and matches nothing. A finished month may still get its paper.
- Undo: act `takeOffLine`, on the record.
- **Text in a paper is data:** it goes to the reader as it does today, without tools; the act reads fields that a person saved.
**The photo.** "Fill from file" takes a photo of a phone today and then forgets it, so a person would photograph twice. Widened for every form: after the save, the page puts the same file on the new record, through the ordinary door (right, scan, limits), and says so. Until the save it stays in the browser; nothing is stored on the server for an unsaved form. If the record has no place for files, or the scan refuses, it says that, and the record stands. The button gets "Take photo" on a phone.

## 5. Asking the holder
Act `askForPaper`, on a row or up to 50 ticked rows of that list: it makes one record of a type the company chose, fills it from the line, and ties it. On the button the company says once which type, and which of its fields take the person, day, amount, currency and words; what is not said is asked. The record is made by its own create operation, with the right of who presses.
**From there the blocks that are there:** the type has stages "Asked" and "Given"; its view "Mine, asked" tells the person on every page; they open it, press "Take photo" and "Given", which wants a file. A role that sees only its own records sees no other. A workflow may start on such a record, as on any.
Why no question of a workflow: `propose` names nobody, takes no file, and tells nothing to somebody kept to their own records. A record that names them does all three.
Pressed twice, or by two people: one record for a line, "It was asked for already."

## 6. Paying it, and when paid
Paying is `moveMoney`: debit what is owed, credit the bank. By when paid (0404) a purchase counts on its own day, paying it is no cost. Tested for the three kinds an account that owes can be (`other_current_liability`, `loan`, `accrued_liability`): each cost once in both ways of counting. If the third counts on the day of paying, it still counts once; the test says which.

## 7. What a person reads, and refusals
"No account of this company takes statement lines. Say first which one does." · "Account 2150 is held by “Card 2” from that day already." · "This record names nobody. Fill in who holds it first." · "This line was taken back, or is not yours to see. Nothing was tied." (one sentence for both, so it tells nothing) · "This paper is on that line already." · "The type “…” has no field for an amount. Say another one on the button." · "Somebody changed this since you read it. Read it again."
**Once only:** the form's key on every row; unique live pairs; locks: company, the account's key (shared), then the row. **Design changed:** a type or link that is gone: its lines show "nobody", ties stay as history. **Part taken off:** list, buttons and views go; rows stay. **Companies:** every row carries its company and is asked with it; a second company sees and gets nothing.
**Cost:** the list on 10,000 lines under a second, measured. The ties are one index away from the line.

## 8. ADR-0093, in this branch
"**An account may have statement lines.** That is said of one account of what the company has or owes; it is no kind of its own. An account that owes counts the other way round on its paper, not in the books. Money between two such accounts is no income and no cost."

## 9. Tests, controls, slices
**Done when** (`test/postgres/card-lines.test.ts`, `card-pages.test.ts`): a statement of 2,310.40 with 16 purchases, 14 with papers, all booked and matched; two papers asked for from their holder, photographed, there; paid with no cost twice; a crumpled receipt (scripted reader) finds its line; the same on "Tab at the quarry" with a type "Slip" that the test makes.
**Controls:** a holder sees another's line; a line before their day; a tie to a line of another company; a tie without the right to change the record; one line asked for twice; a file of an account that owes without balances; paying counted as a cost.
**Slices:** (1) balances, holder, list, ADR, paying; (2) tie, take off, photo stays; (3) ask for a paper, done-when whole. CODE FINAL after the third.
**Left out:** booking a line by a rule (BANK-RULES-1); reading an email (BILL-IN-1); a file button in the real sign-in; a real model (none reads files yet; the reader is scripted). **A supplier's bill paid by such an account:** a payment to a supplier leaves cash accounts only, by the kernel, and "when paid" follows cash. Such a purchase is booked as a cost against the account, not as an open bill. To allow the other is a change of the posting kernel.

## Questions to the reader
1. Both balances for every file of an account that owes: also for a download in the middle of a month, which prints none? I hold to the brief: yes.
2. The supplier's bill paid by such an account: leave it out, as above? I propose yes.
3. The photo waits in the browser until the save: is that right, or shall the stages of 0136 be finished first (their hard gate is still open)?

## PAUSED, for whoever takes over (30 December 2026)
- **Base:** BANK-MATCH-1 is merged at 1f70cd21c3. The design was read (claude/review-CARD-1-design); its four musts win over the text above, which is not rewritten yet.
- **Done and checked:** types of `tsconfig.json`, and lint of the changed files. **No test of CARD-1 exists, and the migration was never run on a database.** Only `bank-lines-reconciled` was run (green), before any change.
- **Written, not tested:** `db/migrations/0414_account_holders.sql` (0440 at the join; BANK-RULES-1 goes before it): both balances or "prints none"; holders with the person kept (must 1); papers of lines, which follow a line that changed or came in again; `bank_paper_booked` and `bank_counts_twice`, and a trigger on the matches (must 2); the list function, lookup and apply. `paper-steps.ts` (`tieToLine`, `takeOffLine`); `sayHolder`, `unsayHolder`, balances and the words for costs still owed in `statement-steps.ts`; the list "Lines and their papers" and "Not checked" on statements.
- **Known to go red:** the cases of an account that owes in `bank-lines`, `-reconciled` and `-pages` that give no balances; the controls that name `bank_came`, `bank_bring_in` or `bank_apply_statement` in 0412 (their text is live in 0414 now); the lists of kinds, tables and functions (tenant manifest, CLASSIFIED, `staff-kind-fields`, step buttons, snapshot).
- **Not written:** the new text of ADR-0093 (must 3, as the review has it); the photo that stays with the record, with "Add the photo"; "Take photo" on the fill button; the test of a supplier's bill through a passing cash account; the hostile receipt; all tests and controls of section 9.
- **Slice 3** (ask for a paper) waits for slice 1 of BANK-RULES-1 and uses its `make` (must 4). The word `asked` in `bank_paper_apply` is there for it.
- **Next step:** run the migration through `bank-lines-reconciled`, cure what is red, then write `card-pages.test.ts` with `withMonthlyBooks`: a type with a link to a person and a type "Slip"; `own-result-world.ts` shows how a sign-in is linked to a person.
- **Limit to say in the record:** an account has one holder a day. "This line is of ..." for one line is not built.
