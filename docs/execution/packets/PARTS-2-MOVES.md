You can send goods from one of your companies to another, also when only one of the two follows them by batch or serial number.
Example: the shop only counts glaze, the rental company follows it by batch. Five pieces go over. The form asks for one more thing, "Number it arrives under", and you type L-1. They leave the shop without a number and stand in the rental company as L-1.
Send them back and it is the other way round. Take it back, and each side gets what it had, to the piece and to the cent. If one of them has begun or stopped following since, it says: send it back as a new move.
Goods that arrive where nobody follows them lose their number there. You read that before your yes, by name, and also which of them are past their last good day.
Where both do it in the same way you see what you see today: one box, one column.
Nothing opens with this, there is no new right, and you have to decide nothing.

# PARTS-2-MOVES: a line of a move has the number it leaves under and the one it arrives under

Status: CODE FINAL (independent read owed: stock and company separation)
CI tier: pull request
Branch `packet/PARTS-2-MOVES` from `packet/BATCH-304` (cdc865f746), with `packet/PARTS-2-FOLLOWED` merged in at ad2e0ae1d and with it PARTS-2-ROWS as handed in: without them no company can follow an item by itself. FOLLOWED was not final there; the join takes its last commit. What is mine: `git diff origin/packet/PARTS-2-FOLLOWED...origin/packet/PARTS-2-MOVES`.

**Which blocks make this, and can a company build the same without us?** None is new. The button `moveToCompany`, the general form and the general review, on any record type; the proof stands on "Clay loans", a type made up in the test.

## What is there
- **Stored line** (`stock_company_moves.lines`): `arrives` beside `number`, only where it is another number or none. A line without the word arrives as it left. So the lines of today, their digest and their way back keep their bytes.
- **Migration `0532_two_numbers_a_move.sql`** (0505 in the brief; the stream has no gaps, the join numbers it). No table, no right. New: `stock_company_move_arrives(line)`, for nobody but the functions beside it; `stock_followed_by_company()`, for the two logins that ask: has any company of this customer said for itself how it follows something? Yes or no, never which. Whole again from 0384: `stock_company_move_plan`, `_begin`, `_whole`.
- **The commit** compares each side with its own number, also where there is to be none. **The last good day** is looked up under the leaving number here and the arriving one there; two days never become one number.
- **One place asks** how the two follow an item: `company-move-followed.ts`, by FOLLOWED's `itemFollowed`. The posting of each half asks its own company again under its lock.
- **The form.** The box more is no ask of the catalogue: that would have changed the contract of every button that stands, and an old button would never have asked it. The engine brings it (`StepEngine.asks`). Widened for all acts: such an ask may be a box of a group of lines, and `closed` may name a box of a group.
- Where both follow alike, another arriving number is refused: a move never renames a batch.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16; nothing run on GitHub)
- PostgreSQL, on the merged tree: `company-moves-two-numbers` 13, `-step` 13, `company-moves` 13, `-refused` 12, `-numbers` 6, `-owed` 8, `-beside` 14, `-bill` 1, `-booked` 1, `item-followed-back` 1, `item-followed-booked` 1. All green. After the last merge, which brought four lists of tests and one manifest: `two-numbers` 13 and `item-followed-day` 9 again, and the schema check.
- Unit: `step-buttons` and `design-writes` 222 (before the merge), `refusal-words` and `item-followed` 14.
- Both type checks green.
- `regen-shared --check`, prettier, eslint on my files, `check-expected-red.sh`: green. Snapshot made on 500 migrations.
- `test/architecture`: 10 red, none names a file of mine: eight need a real Docker or a user who is not root, two need commits this shallow copy has not. Four more were red before the last merge and are green with it.

## What an ordinary move costs (both companies alike; same machine)
Against the base, before the merge: 1,164 statements for a look and a yes, the same texts on both sides, the same keys in the stored line. A whole move, 100 times: median 1,173 ms (base) and 1,182 ms (mine). A look, 100 times, three rounds: 505, 516, 643 ms and 545, 595, 555 ms; the rounds differ more than the sides.
Against FOLLOWED alone, after it: 1,168 and 1,168 statements; one of them asks one thing more in the same breath. A look: 513 and 511 ms. The form by a button asks one small question more at each step.

## Controls (`PARTS-2-MOVES.expected-red.json`, six, each run red on the merged tree and restored)
empty-number-skipped · date-of-the-leaving-number · two-days-one-number · date-under-the-old-number · told-of-the-other-company · back-under-the-old-number (all `mv-`). Fourteen older ones (`ics-`) follow their text from 0384 to 0500; of these `half-a-move-stands` and `lot-two-dates` were run red again, the other twelve are only checked for their text.

## Decided, one line each
- FOLLOWED was merged rather than waited for: the tests write real rows by the owner's seat, no stand-in is left.
- Past its day and arriving without a number: it goes, and is named before the yes. Refusing would be a new rule.
- A program that prepares a move cannot say the arriving number yet: it is refused by the sentence that asks for it.

## Test it yourself
Needs a part that lets one company follow an item, and none is open. Until then: `node --import tsx --test test/postgres/company-moves-two-numbers.test.ts`.

## NOT CHECKED
A phone. Many presses at once beyond two. A second customer with moves of its own in the same database: another customer's look at a move answers nothing, tested by its ID alone. A company that begins in the very moment the yes is pressed; begun between the look and the yes is tested. The assistant with this act.
