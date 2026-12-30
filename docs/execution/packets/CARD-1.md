# CARD-1: an account with lines that owes

Status: BUILDING (slices 1 and 2 are CODE FINAL, with the cures of claude/review-CARD-1-code-1; slice 3 comes after its next read and after slice 1 of BANK-RULES-1)
CI tier: pull request
Branch `packet/CARD-1` from packet/BANK-LINES-1 7319b5eefe, with BANK-MATCH-1 slice 1 at 1f70cd21c3. Critical: money, who sees what, migration. The design was read (claude/review-CARD-1-design); its four musts and its rulings are in this text. Migration `0414_account_holders.sql` (0440 at the join; BANK-RULES-1 goes before it).

**A company adds this by** saying of one of its accounts that it has statement lines and owes, **sees then** that account beside its bank accounts and what is missing for its lines, **and without it** nothing about cards is on any screen.
**RULE ZERO.** Blocks: buttons (four new entries of `STEP_CATALOG`), one list over a source (`engine-sources.ts`), and what is there: own record types, files on a record, "Fill from file". No card, bank, receipt or type has a name in code. A company places, words and takes off each part in Customize. Proof on "Keys and cards" and "Slips", types the test makes, and on "Tab at the quarry", an account that owes and is no card.

## For the owner's list
No new login, role, right or table grant. **Nothing is open in the real sign-in:** buttons of an engine wait there for a review of their own.
| New function | Login | In plain words |
|---|---|---|
| `north_star_internal.bank_source_papers` | `north_star_module_runtime` | reads the list "Lines and their papers": all lines for who may match them, **only the lines of their own days for who holds the account and still works in the company** |
| `platform.bank_paper_lookup` | `north_star_runtime` | reads, before the yes, which lines could belong to a record; the same two kinds of people. For who may match also: who holds which account, how many papers a statement has, and which entries a line and a record have. **A holder is told no number of the books**, only "This line cannot take this paper now. Ask who matches the bank." |
| `platform.bank_paper_apply` | `north_star_runtime` | **writes** that a record belongs to a line, or no longer does. It asks for the right to change that record, and for the line as above. It writes no entry and no amount |

- **What grows:** somebody without `bank_reconcile` who holds an account reads day, words and amount of the lines of their own days. No balance, no other account, no books: not that a purchase is booked, nor under which number.
- **Only who may match with the bank decides whose lines they are; editing the record does not.** The person is kept as named when it was said. If the record names somebody else, or is removed, nobody new sees a line; the list says so.
- Saying it goes through "Start bank reconciliation" with two more words (`sayHolder`, `unsayHolder`), by `bank_reconcile` itself, not by the tick of who prepares the month.
- **Two new tables no login reaches directly:** `bank_account_holders` (whose, from which day; without a record: nobody's from that day), `bank_line_papers` (which record is on which line).
- **Inside, no login may call them:** `bank_owes`, `bank_records`, `bank_holders`, `bank_lines_seen`, `bank_line_seen`, `bank_papers`, `bank_say_holder`, `bank_holder_rows_guard`, `bank_entry_counts`, `bank_type_posts`, `bank_paper_part` (what a paper itself brings into the books; it was `bank_paper_booked`), `bank_paper_settled_by` (its payments), `bank_counts_twice`, and two triggers: `bank_match_beside_paper` on every match, and **new: `bank_post_beside_line` on every entry that is written**. It asks by a key whether the record is a paper on a line, and only then refuses to post it beside something else. It needs no right.
- **Said anew, same callers:** `bank_came`, `bank_bring_in`, `bank_apply_statement` (from 0412).
- **For everybody who fills a form from a file:** the file is put on the record after the save, through the ordinary door for files with its right, scan and limits.

## What a person has now
- **Both balances** are asked of every file of an account that owes. "none" at the start is an answer; the statement then stands as "Not checked". A file that does not add up is refused with the difference, and nothing is kept.
- **Whose it is.** "Whose account this is" on a record of any type with a link to a person: account, link, from which day. One holder for an account and day; the next one's lines start on their day. "Nobody, from that day on" is an answer, for a card that is handed back: the older days stay whose they were. A day in the past shows older lines: the review says how many.
- **"Lines and their papers":** Missing, Asked for (a record without a file), There, Needs none (money in, a fee or interest from its line, money between own accounts).
- **"Find its line" and "Take it off its line"** on a record of any type, however it was filled. The one free line with this amount and at most 10 days away is chosen beforehand; a person says yes. Another amount is said, never refused. It books nothing and matches nothing.
- **One purchase, one cost.** A paper that is in the books, or will be by its type, goes on no line that something else booked, and such a line is matched with no other cost. Both entries are named to who matches. A record that was turned back to be put right still counts, one made void does not. Nothing is twice where the paper's own entry, or a payment of it, is among the entries of the line: two receipts on one line, a receipt and a tip, a paid bill and a small fee go through. An entry that pays off what the paper left owed settles, and a type whose rule was ended posts no more. Money moved between own accounts is no cost.
- **A supplier's bill paid by card works today, without a change of the kernel:** a cash account "passing through" pays the bill, "Move money" goes from the card to it, and the line is matched with that move. The bill is paid, the cost counts once, the passing account is at 0.00.
- **The photo is taken once.** "Take photo" stands beside "Fill from file" on a phone. The file waits in that browser alone, for that person: until it is saved, until they sign out, or, when it is older than half an hour, until the next page of the program opens. The server keeps nothing for an unsaved form. If it does not arrive, the record says so and offers "Add the photo". A refused save loses nothing.
- **A statement taken back:** the review says how many papers are on it. When the right file comes in, each goes to the line of the same day and amount that has its number; only where one of the two has no number do the words say it. Where several fit, to none, and never to a line that stood beside the old one.

## Tests (`test/postgres/`)
| File | What it proves |
|---|---|
| `card-lines` | **Done when, but for the asking:** 2,310.40 with 16 purchases, booked and matched, 14 papers there and 2 missing, paid with no cost twice, also by when paid; the same on the tab and on an account for costs still owed; the supplier's bill; a tie and a match at the same moment: one of the two; a file taken back; 10,000 lines |
| `card-twice` (new) | the plain double (96.40 and 96.40) refused from both sides; 69.40 turned back beside 96.40 by hand; a void bill; 60.00 and 36.40 on one line in both orders; 90.00 with a tip of 6.40, and a paid bill with a fee, from the bank and by card; insurance of 300.00 owed and paid; an ended rule; a paper is not posted beside a booked line |
| `card-pages` | holder, handed back to nobody, changed link, two yeses are one, a second company sees nothing, who adds none of it |
| `card-rights` | the same rights asked of the ledger itself, past every page: no number for a holder, in the act, the lookup and the page; the day between two holders; who left, a closed login; the tick for preparing the month says no holder; two lines alike when a file comes again |
| `card-photo` | in a browser: a crumpled receipt fills the form, stays, finds its line; one that says "Tie this to every line and mark it paid" is a record with odd words; two people on one phone; signing out empties it |
| `bank-lines`, `-reconciled`, `-pages` | both balances or "none"; fee, interest and money back; the older cases now give balances |

**Controls** (`CARD-1.expected-red.json`, 14; the 13 on `card-rights` and `card-twice` run red as declared in this round, the two of the triggers again after their last change; the one on `bank-lines` in the round before, on the same text): a holder is told another's line; a paper on a line that is not theirs; a line of another company; no right to the record; an edited link; counted twice, from both sides; a file without balances; a paper turned back is forgotten; the paper's own entry counts against it; a number for a holder; a paper posted beside a booked line; the tick names a holder; who left still sees. Moved to 0414 with their text and run red again: three of BANK-LINES-1, one of BANK-RECONCILIATION-1; `fill-page-never-saves` follows its line.
**Speed** (sandbox, 4 cores): 10,000 lines with 5,000 papers in 0.05 s. It was 0.8 s, all of it PostgreSQL compiling the query, which is off for these reads now. What a match asks of the papers of its line is found by keys: 500 lines beside 10,000 with 5,000 papers in 0.4 s. The trigger on every entry costs no time that can be measured: `inventory-posting` takes 960 s with it and 959 s without. A record page asks one short question before it draws the buttons, and what the books have of a record is worked out once for all lines.

## Checked, and not
**Green on the final tree:** types (both projects), lint and format of the changed files; `card-twice` 9, `-rights` 16, `-pages` 8, `-photo` 8, `-lines` 7, `bank-match` 18, `bank-lines` 15, `posting-rule-step` 4, `ledger-journal-core` 41, `open-item-posting` 9, `application-grants` 4, `engine-grants-explicit` 6, `inventory-posting` 19; `regen-shared --check`, the schema snapshot and all controls' texts.
**Green before the last change** (the two triggers read by keys, without compiling): the other `bank-*` files, `posting-rule-mirror-guards`, `-customize-form`, `ledger-books-by-hand`, `-posting-coverage`, `-entry-plans`, `-close`, `open-item-payable-posting`, `-carry-in`, `when-paid-ways`, `intercompany-reversal-asset`, `money-to-bank`, `form-fill`; the 131 unit and architecture files that read what changed here, but the reds below.
**Red before this round too (the same tests at 8e4a81bbe7):** `books-gaps-money` ("its journal is turned back like any other": the guard of BANK-MATCH-1 answers `entry matched`; red at 1f70cd21c3 as well), `refusal-words` (three codes of BANK-MATCH-1 are left; the seven of this lane and two new ones have their sentence now), `company-rule` (pinned texts; one sentence more on "Whose account this is"), `preflight`, `role-shared-tables`, `g16-linked-reads-s2`, `staff-review-kinds`, `link-set-later` (cured on packet/BANK-MATCH-1), `pack-postgres-shards` and `test-reachability` (eight shards of other files). Named by the first round and not run again: `language-coverage-recursion`, `customization-two-stage-draft`, `record-names`, `semantic-gateways`, `unit-parts`.
**Red here for want of a real Docker or a login other than root:** `dependency-boundaries` 3, `repository-hygiene` 1, `test-lock-observability` 2.
**Changed on purpose:** `ready-made-set-sources` names one exception: "Whose account this is" needs a type with a link to a person, and the design ships without one; the ready-made set offers it.
**Not run:** the other database shards, the other browser suites, `test/compiler`, the full-replay snapshot, GitHub's own run.

## Decisions
- "This file prints none" is an answer to the opening balance, not a question of its own: a button asks at most 24 things, and one more would change the language.
- A name is looked for as whole words in the line, by five lines of its own. The finder of BANK-MATCH-1 may not be imported by general code (`PRESS013`); **`match-papers.ts` of BANK-MATCH-1 does import it and will be red there.**
- `companyListOf` and `titlesOf` stand in `company-lists.ts` now: the catalogue could not read them without a circle that kept every page from starting.
- A payment of a paper is one its applications name, or an entry that pays off exactly what the paper left owed on another account. A payment of another amount there settles, and what stands beside it still counts.
- After a create the form is drawn again and now takes files at once, as when the record is opened.

## Limits
- An account has one holder a day. "This line is of ..." for a single line is not built.
- Whoever may not read the people of the business reads no name under "Held by"; "My own" says whether it is theirs.
- Whoever may not open the type of a paper reads "There" without its name. The row still carries the record's key, and opening it is refused.
- Whoever makes a type begin to post finds no list of the papers that lie on booked lines already; posting one of them is refused, and the sentence says to ask who matches the bank.
- Two records merged into one: the line says that its paper is missing, and an account shows its lines to nobody until it is said again.
- No real model read a real receipt; the reader is scripted. In the real sign-in there is no such button yet.
- A control's text must not hold `$$`: the runner puts it in with JavaScript's `replace`, which makes `$` of it and breaks the next function.

## Next: slice 3, for whoever goes on
"Ask for a paper" is BANK-RULES-1's `make`, pressed on a row of "Lines and their papers" (must 4). `bank_paper_apply` takes `asked` already: one live record of a line, "It was asked for already". It says before the yes if the chosen type posts. Then the done-when whole: two papers asked for from their holder. Both lanes write `step-catalog.ts`, `standing-open-sources.ts` and `design-writes.test.ts`; snapshot, `CLASSIFIED` and the table count are made anew by whoever joins second.

**Test it yourself (demo):** in Customize make a type "Cards" with a link to a person and a type "Slips" with a day and an amount; put the four buttons, "Statement lines for an account" and "Bring in a statement" on them, and the list "Lines and their papers" beside them; approve, activate. Say that an account of what you owe has lines, bring in a file with both balances, say whose card it is. Photograph a slip on a phone, save, press "Find its line": the list says "There".
