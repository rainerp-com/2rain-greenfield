# PICK-2-TODAY: what happens today, as choices: the books and what a workflow asks

Status: TESTS ONLY (closed: no engine, page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** Later somebody can put an act together from a list of small parts, and the system says beforehand what does not fit. For that, today's own way has to be one of the combinations, and it has to do exactly what it did before. This piece describes seven acts that way and presses each twice, once as today and once by its parts, on the same made-up company. The same lines are booked, the same boxes are shown and the same things are refused.
- **Nothing changes for anybody.** No page, engine or company uses it. That is the next step, and it is opened only with your yes.
- **It is the first half.** Papers, and the acts that gather records, are the other half (PICK-2-PAPERS).

Branch `packet/PICK-2-TODAY`, cut from `packet/BATCH-314` at c457f8e1d1. Migration, grant, table, page: none.
**RULE ZERO. Which blocks make this?** Choices of a closed list, each with what it needs, shows, fills in, refuses and runs (`act-behavior.ts`, SETUP-CHECK-1). Which boxes an act has is read from the released design and from what is stated already (`statedBooksAct`, `statedWorkflow`); no trade, record type or field is named. Tests stand on made-up companies, kettles and sheds.

## What is described, and what was pressed
"Ways": every situation there is, each with what it needs left out once. "Drawn": acts from a fixed seed. Each is pressed today and by choices, and all that stands afterwards is compared.

| Act | Its choices | Ways | Drawn |
|---|---|---|---|
| A journal by hand | have the books begun; what a line is for; whose money, and is its rate known | 24 | 80 |
| The opposite of a journal | does the journal name its day itself | 27 | 80 |
| An account added or changed | is there one of that number, and is it in use | 35 | 50 |
| A month or a year closed, and opened again | are papers missing; is anything closed | 19 | 90 |
| A workflow asks for an act | does this run ask the very same already | 10 | 30 runs |
| The yes to it | are programs open here; how it stands | 20 | with them |
| A wait for a day | is there a calendar; is anything else waited for; has any come | 12 | with them |

- `journal-by-hand-behavior.ts`, `books-act-behavior.ts` and `workflow-act-behavior.ts` (postgres-provider), reached from tests alone. Each ends at the door of today: the Post, the ledger's operation, the functions of the database that the worker calls, `WorkflowAnswers.yes`. Every guard behind it stays whole and is not said again.
- A run is done by the shipped worker; where its code asks or waits, by the choices for the one of each pair. What they write has to be taken by the shipped worker at the next step, and is.
- `checkAct` finds no fault in the first four and in asking. In the other two it finds the one place each where nobody can go on today: a wait for a day alone without a calendar, and a yes where people sign in. Both are true, and the test holds them.
- **Deliberate breaks:** `test/evidence/PICK-2-TODAY.expected-red.json`, all reproduced and restored.

## What today does that was not written down
- **Opening the books where nothing was ever closed** is refused by `ledger.reopenNotBack`. The statement says `ledger.booksNotStarted`, which only a company gets that the ledger does not know at all.
- **An account that is in use can be switched off before the books begin**; adding or renaming one cannot.
- **Before the books begin** the pages of closing also show the two boxes that they fill in by themselves later, and refuse whatever is typed.
- An empty box of a books page is sent as nothing (`ledger.invalidOperation`); the operation, given an empty text, says `ledger.invalidEntry`.
- Two lines of one journal may carry the same number.
- **A journal that is refused half way leaves a draft today.** By choices it is refused before anything is saved. It is the one difference, and the test names it.
- **A yes of a record that was put away since** is told to nobody any more: not “gone”, but nothing at all. “Gone” is said only of another record that the workflow had read.
- **A workflow that asks for an act on a record that is gone** is told a ticket as if somebody could answer. Only the run's own history says that nobody can.
- **A box that an action has to have is asked beside “Say yes” even where the record has it already**, and the yes is refused without it.
- Asked twice for the very same, a person is asked once; the second words are told to nobody.

## Not described, and why
- **Journals:** lines with a sales tax, a journal whose own page says what all its lines are for, journals that come again (they make this one), and the money of a bank line. `journalOf` gives nothing for these, so nobody can take them for described.
- **Books:** the chart as a whole, what a kind of account is called, the first day of the books, assets and the bank.
- **Workflows:** the no; an act that makes a record or is one of an engine's; one that books or moves stock on its own review; what a workflow does itself after a yes; a wait for no day; a change of a record that is waited for. `yesTo` gives nothing for the acts it does not know.
- **The right of whoever presses** is asked by the same gateways as today; the list of rights comes from the statement.

## Gates
- Both type checks, eslint and prettier on what is touched, `regen-shared --check`, `general-blocks`, `one-copy`, `refusal-words`: see the last commit's note below.
- **One test is red and has to be cured at the join, not here:** “a full run leaves fewer files than GitHub lists” (`test-reachability`). `packet/BATCH-314` already stands at 960, the limit, so any packet that adds a PostgreSQL shard is over it. `pack-postgres-shards.mjs --repack`, or measured seconds, frees some; that moves the first line of many files and belongs in one hand.
- **No whole run was sent:** batch 314 has the machines. Named tests and breaks ran on a cloud computer with PostgreSQL 16, not on GitHub.
