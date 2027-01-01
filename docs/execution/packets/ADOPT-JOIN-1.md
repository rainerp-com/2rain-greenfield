# ADOPT-JOIN-1: older papers and old bills in one tree

**For the owner.** You had no books here, brought in old bills with their old numbers, were paid on them and made one void. On the first day of your books one button brings all of it in.
Example, pressed through the pages: 100.00, 60.00 and 40.50 left on old bills, 10.00 credited, 70.00 paid. Customers owe 120.50 on the papers and 120.50 on the account: on the day before, on the first day and today.
**What you notice from the landing on.** Who sets up the books reads, where the first day is set and at Issue before it, that an older paper takes no new money from that day until it is in the books, and that one with sales tax waits for your accountant. The page of old bills says that it is for bills of another program only. "Start the books" is open again to who may not read one kind of paper.
**The button stays closed in the real sign-in.** So there, after the first day, an older unpaid paper cannot take new money yet.
**The worst it could do:** bring one debt in twice, if balances somebody typed hold it too. So the list names them and asks, and a yes given before they were typed stops.
Nothing here decides how a tax is treated, and nobody has a new right.

Status: CODE FINAL (JOINED; a read of the join and its cures, then one full run)
CI tier: pull request
On `packet/BATCH-307` bec1ce1b0: `packet/ADOPT-4` 608b094260, then `packet/ADOPT-2` f74737314c. Their own records stand beside this one. Critical: money, rights, migrations.
**RULE ZERO.** No page, block, act or kind is new. What the readers may say of a source (`whole`, `any`) every source may say, and every ready-made set asks it.

## The join
- ADOPT-4 is migration **0512**, ADOPT-2 **0513**. The order said 0515 on; the loader refuses a gap, so whoever joins gives the last numbers. ADOPT-4 goes first.
- Both change functions by phrases of the text that stands, and refuse if a phrase is gone; so what 0498 to 0511 said stays. Reader B compared the functions on 307 in both orders: the same.
- The note on a sleeping yes, which ADOPT-2 had put into 0506, stands in 0513: 307 has that file.

## Cured here
| What | How |
|---|---|
| Must 1 of ADOPT-2 | The reader looked at every paper, so it says when nothing is left out; the set asks `anyOf`. Three persons pressed (every kind, not one kind, none): with no paper all can begin; with one they may not see, all read "has issued papers already", and no number |
| Words | `ledger.booksNotStarted` has its sentence again, in the list and at the button. No other code lost its words |
| ADOPT-4, 1 to 4 | the sentence names the button; the two notices; on the day before the first day the page compares with the account; the line on the page |
| ADOPT-2, 2 to 4 | balances typed since the yes stop it, by name; a right that goes in a press is said; "have the books begun" no longer reads every paper |
| Reader B, 2 | at midnight sharp a paper is refused, never left outside books that have begun |

| Function | Who may call it | What it does |
|---|---|---|
| `open_item_typed(uuid, timestamptz)` | no login | typed balances, and which came after a yes |
| `ledger_start_stands(uuid, text)` | `north_star_module_runtime`, as the one it replaces | one question alone: begun, issued, any |
| `platform.books_first_day`, `_of` | `north_star_runtime`, as before | one answer more, `eve`, told to who reads the journal |

## Time (RUN here, beside other work)
5,000 papers while somebody issues: 103 s in 9 presses; the other person waited 2.8 s at worst. Whether one waits, beside 5,000: 0.5 s, where the plan takes 3.1 s. The list of a company with none: 0.4 s. "Today" as a whole page was not timed.

## Gates (PostgreSQL 16, Node 22.22.2)
- **Build and type checks:** `pnpm build` and `pnpm typecheck` pass on exactly 2c1c77549f; the last commit is this record alone.
- eslint and prettier on every file touched, `regen-shared --check`, `check-expected-red.sh`: green. Schema snapshot written anew, 513 migrations.
- **PostgreSQL, green:** the tests of both readers, now in the tree: `adopt-many-beside-others`, `-in-the-middle`, `-to-the-cent`, `-rights-read`, `-old-bills`, `-through-pages`, `-start-rights`, `old-bills-to-the-cent`, `-by-the-button`, `-hours`, `-online`, `-pages`. One figure differs: with ADOPT-4 a void between two presses goes, so 48.00 and not 88.00. New: `adopt-whole-story`, in two own companies beside another customer, who keeps what it had.
- Of both lanes and the base: `adopt-act`, `-at-once`, `-papers`, `-beside`, `first-day-to-come`, `words-without-books`, `opening-bills`, `open-item-carry-in`, `open-item-posting`, `online-payments`, `ready-set-lists`, `books-start-clicks`, `books-hands-walk`, `books-ease-jobs`, `record-parts-rows`, `when-paid-ways`, `migrations`. `adopt-many`, `-seen`, `-savepoint`, `-yes` and `old-bills-without-books` ran on the merge before the cures, and again only as the green half of their controls. After them 307 brought tests alone.
- **Controls RUN, each red for its reason and restored:** the eight of ADOPT-2, the five of ADOPT-4, `rp-left-out-silently` (it quotes the line as it is now), and the new `adopt-balances-typed-since-the-yes`. Those of ADOPT-1 were not run again.
- **Unit:** the 79 files that name what is touched: green. Two pins of the assistant's words moved by the one new act.
- **Architecture:** 66 files, 60 green. `books-readers` was red by the new name, cured and green. Five are red by this sandbox: `dependency-boundaries`, `repository-hygiene`, `test-lock-observability` (a real Docker, root), `ci-checkout`, `pr-records-reuse` (older history).
- **NOT RUN:** the other unit files, a browser, the real sign-in, a full run on GitHub.

## Left
- Slice 3 (a step of a set) will write `ready-set-run.ts`, `ready-set-schema.ts`, `start-the-books.ts`, `older-papers-step.ts` and `step-catalog.ts`.
- Of reader B: 1 is taken by BATCH-306; 3, 4 and 5 are open (the coverage asks the state too; a sentence on the last day before; how many papers a moved first day leaves without an entry).
