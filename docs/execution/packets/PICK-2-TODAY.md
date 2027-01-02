# PICK-2-TODAY: what happens today, as choices: the books and what a workflow asks

Status: TESTS ONLY, WORK IN PROGRESS (closed: no engine, page, right, migration or company meets it yet)
CI tier: pull request
**For the owner.** Later somebody can put an act together from a list of small parts, and the system says beforehand what does not fit. For that, today's own way has to be one of the combinations, and it has to do exactly what it did before. This piece describes seven acts that way and presses each twice, once as today and once by its parts, on the same made-up company. The same lines are booked and the same boxes are shown. The same things are refused, and by the same name, but for the cases listed below.
- **Nothing changes for anybody.** No page, engine or company uses it. That is a later step, opened only with your yes. For the books it also needs new functions in the database, and so a migration: nobody who is signed in may read the tables that the choices look at, and today's pages ask through functions that check the person's right first.
- **It is the first half.** Papers, and the acts that gather records, are the other half (PICK-2-PAPERS).

Branch `packet/PICK-2-TODAY`, cut from `packet/BATCH-314`, with `main` at 3948d4d035 merged in. Migration, grant, table, page: none.
**RULE ZERO. Which blocks make this?** Choices of a closed list, each with what it needs, shows, fills in, refuses and runs (`act-behavior.ts`, SETUP-CHECK-1). Which boxes an act has is read from the released design and from what is stated already (`statedBooksAct`, `statedWorkflow`); no trade, record type or field is named. Tests stand on made-up companies, kettles and sheds.

## What is described, and what was pressed
"Ways": each combination of the choices, with what it needs left out once, and the cases beside it that only a day, a rate or a name decides. "Drawn": acts from a fixed seed. Each is pressed today and by choices, and all that stands afterwards is compared.

| Act | Its choices | Ways | Drawn |
|---|---|---|---|
| A journal by hand | have the books begun; what a line is for; whose money, and is its rate known; does the day of its opposite come after its own | 105, on two designs | 160 |
| The opposite of a journal | does the journal name its day itself | 10 | the 51 that were posted |
| An account added or changed | is there one of that number, and is it in use | 43 | 50 |
| A month or a year closed, and opened again | are papers missing; is anything closed | 34 | 90 |
| A workflow asks for an act | does this run ask the very same already | 10 | 30 runs |
| The yes to it | are programs open here; how it stands | 20 | with them |
| A wait for a day | is there a calendar; is anything else waited for; has any come | 12 | with them |

- `journal-by-hand-behavior.ts`, `books-act-behavior.ts` and `workflow-act-behavior.ts` (postgres-provider), reached from tests alone. Each ends at the door of today: the Post, the ledger's operation, the functions of the database that the worker calls, `WorkflowAnswers.yes`. Every guard behind it stays whole and is not said again.
- A run is done by the shipped worker; where its code asks or waits, by the choices for the one of each pair. What they write has to be taken by the shipped worker at the next step, and is.
- `checkAct` finds no fault in the first four and in asking. In the other two it finds the one place each where nobody can go on today: a wait for a day alone without a calendar, and a yes where people sign in. Both are true, and the test holds them.
- **Deliberate breaks:** 46 in `test/evidence/PICK-2-TODAY.expected-red.json`. All still name live text at 57c5f96161; the earlier reproduced breaks do not establish that the newest corrections, their seven new breaks or the recovery's typed-identity break are green. Reproduction and restoration on the corrected code are still owed.

## What today does that was not written down
- **Opening the books where nothing was ever closed** is refused by `ledger.reopenNotBack`. The statement says `ledger.booksNotStarted`, which only a company gets that the ledger does not know at all.
- **An account that is in use can be switched off before the books begin**; adding or renaming one cannot.
- **Before the books begin** the pages of closing also show the two boxes that they fill in by themselves later, and refuse whatever is typed.
- An empty box of a books page reaches its engine as nothing (`ledger.invalidOperation`); the operation, given an empty text, says `ledger.invalidEntry`. “The page” is its engine here, from the reading to the yes; what the form in the browser stops before that is not pressed.
- Two lines of one journal may carry the same number.
- **A name with a blank after it** can be given to an account today, and then nobody can change that account on its page: the page reads the name without the blank and is told that somebody changed it. By choices it is the same.
- **A yes of a record that was put away since** is told to nobody any more: not “gone”, but nothing at all. “Gone” is said only of another record that the workflow had read.
- **A workflow that asks for an act on a record that is gone** is told a ticket as if somebody could answer. Only the run's own history says that nobody can.
- **A box that an action has to have is asked beside “Say yes” even where the record has it already**, and the yes is refused without it.
- Asked twice for the very same, a person is asked once; the second words are told to nobody.

## Where the choices are not as today
- **A journal that is refused half way leaves a draft today.** By choices it is refused before anything is saved.
- **Where more than one thing is wrong, another one may be named first.** Both refuse. Of the 160 drawn journals it is 4 (an empty box and a day for the opposite, 3; an opening and money that the books do not take, 1). In the books: before they begin the choices say `ledger.booksNotStarted` whatever else is wrong (a day that there is not, a name that is too long); a company that the ledger does not know is asked for its reason first; where nothing is closed that is said before an impossible day or a reason of more than 500 letters. A journal that was turned back already is asked for a day first (today `ledger.reversalPosted`).
- **The choices refuse by what was read, and today by what stands at the yes.** Where the books begin in between, today closes the month or adds the account and the choices say `ledger.booksNotStarted`; where the first month is closed in between, both refuse to open one again, by different names. No press was found that goes by the choices and that today refuses.
- **Something that moved on** is told today as a sentence without a name; the choices give the ledger's name for it (`ledger.priorChanged`, `ledger.closePriorChanged`).
- **A name that no line has** is `behavior.noSuchBox`; today the gateway refuses it by a name of its own.
- **The year 0000 as the day of the opposite**, where no box asks for it, is no day by choices; today the database fails on it (`MODULE_PROVIDER_FAILURE`).
- **A blank that is sent for a day, a side or an amount** is called no value of its kind today, and is missing by choices. In the books a blank that is no plain space (a tab, a hard space) is a letter for the ledger, and no name and no reason by choices.
- **Closing without a day:** the page looks at the month that it proposes; the choices refuse the close. **Opening again without a day:** `ledger.invalidOperation` today, `ledger.invalidEntry` by choices. **Papers that wait, and no yes:** the page asks again; the choices say `ledger.closeExceptionsChanged`.
- **The day for the opposite of a journal** has a box in the description where lines say what they are for. No page asks for it: it is taken today from whoever writes a journal another way.
- **Journals are pressed at the gateway**, as their page presses it, and not on the page itself; its boxes are compared with the released page. Without a day the page of the opposite asks again, where the gateway says `SEMANTIC_OPERATION_CONFIRMATION_REQUIRED`.

## Not described, and why
- **Journals:** lines with a sales tax, a journal whose own page says what all its lines are for, and a design with more than one kind of journal: `journalOf` gives nothing for these. Journals that come again, and the money of a bank line, are acts of their own that it does not look at: that it gives something says nothing of them.
- **Books:** a close that waits for a list (today a person can go past it with the yes; the choices have no way to say so), the chart as a whole, what a kind of account is called, the first day of the books, assets and the bank.
- **Workflows:** the no; an act that makes a record, is one of an engine's or moves other records too; what a workflow does itself after a yes; a wait for no day; a change of a record that is waited for. `yesTo` gives nothing for the acts it does not know.
- **Less than the owner's rights:** every press of the books was the owner's. Today's page asks for more where a person may not read the accounts. **The right of whoever presses** is asked by the same gateways as today; the list of rights comes from the statement.

## Gates
- **Stopped on 2 January 2027, work in progress.** The corrections after the third read are not accepted by a reader, and the gates below were run at c20b674f33 and not again since, apart from `part-doors` and the test of closing a month. What is left is in the handoff of team 2.
- Green: both type checks, eslint and prettier on what is touched, `regen-shared --check`, `check-expected-red.sh`, `general-blocks`, `one-copy`, `refusal-words`, `part-doors`.
- **An independent read of the books' part** at de5fe8ab10 said REVISE: every booking was the same, and six things were not as the record said. A second, at 14d47ee202, found four of them cured and three more: a word of the act could be overruled by who sends it, the yes to papers that wait was not bound to the list that was read, and the list of differences was not whole. A third, at c20b674f33, found these cured, and two presses with blanks (a link of a line, a yes that nobody asks) that went by choices and are refused today, and more for the list. All are cured here or listed. A close, a change of a name or a paper that comes between the reading and the yes is refused now as on the page.
- **The shared file-count red is cured on this branch:** Batch 315 was joined at fd6f4d60ba with the database tests packed again, and “a full run leaves fewer files than GitHub lists” (`test-reachability`) passed locally on that SHA. This does not cure Batch 315’s separate red CI.
- **No whole run was sent:** the lead sends one for the landing. Named tests and breaks ran on a cloud computer with PostgreSQL 16, not on GitHub.

## Recovery, 2 January 2027
- Recovered fd6f4d60ba unchanged; Node 22.22.2 and pnpm 11.9.0. The three non-database contract tests passed, as did formatting and lint on the packet's changed source, `regen-shared --check`, manifest validation (45 entries), all 18 tests in `general-blocks`, `one-copy` and `part-doors`, and the file-count check. These adapters are imported only by the test files/helpers and one another.
- The recovery corrected the reversal reader at 57c5f96161: whose record it is includes the source type, read from the journal's binding, as in today's ledger. A fixture gives a real scheduled entry from another type the same record ID as the current ordinary journal; the current one must turn back without borrowing that day, and the older one must still wait. The extra deliberate break removes only that type guard. The changed source passed lint/format before the commit, and all 46 entries validate; the database proof is unrun.
- Full typechecks did not complete (the first run hit the default Node heap limit), and the record check did not finish. The database equivalence suite and all current deliberate breaks still need execution; the independent read and land-4 join are still owed. No live feature, release, right or grant was opened.
- An independent source review accepted the corrected adapters at 57c5f96161; runtime evidence is separate. On 3ce36eb2b3, the complete local `postgres-785` suite ran with PostgreSQL 16.16 (local non-container runner): 9/11 passed, exit 1. Account and close/reopen equivalence, both journals and the new source-type regression, workflow asking, and 30 drawn workflow runs (57 answers) passed. The workflow yes and wait cases were red at the paired journal comparison: the sole differences shown were `attempt-1-cpu-limit` and `attempt-2-completed`, with the same final business rows and other journal controls. This is not a green suite.
- At 9152e56ed5 the test snapshot ignores only an adjacent, ordered, complete successful host retry pair of the same cursor and fence. Unpaired, wrong-order, duplicate, wrong-fence, wrong-cursor, terminal, unexpected and extra-evidence attempt rows still compare; all other CONTROL, REQUEST and RESULT rows and every run, proposal, wait, receipt and kettle still compare. The shipped worker is unchanged. Both the new focused comparison test and the existing worker retry test passed locally (2/2), and changed-file lint/format are green. A fresh independent source review accepted the exact test change at 9152e56ed5 and record 265adbd20d. The corrected exact hosted workflow equality proof was dispatched on 265adbd20d (run 53267572967, queued at this checkpoint); the old proof remains pinned to 3ce36eb2b3. Neither dispatch establishes hosted green or joined CI; the actual workflow equality result and the deliberate breaks remain owed.
- Hosted named evidence is green: run 53266551909 at 3ce36eb2b3 passed build/typecheck, the three database files and both named architecture files; the corrected workflow file passed run 53267572967 at 265adbd20d. The complete control run 53271420017 at 265adbd20d had 42 of 46 controls green and four red on the expected-reason check, each with its restored test green.
- The four failure labels are corrected to the actual first business failures: the two closing controls (jobs 164973061354 and 164973061408) lost the February closing event with one exception and January as its preceding boundary; the blank line link (job 164973061364) wrote a journal where the ordinary writer wrote none; the named-day program (job 164973061457) accepted a blank day where the ordinary writer required confirmation. The new patterns match those exact observed row or outcome differences. All 46 claims, selected tests, mutations and assertions are unchanged; a fresh run of the four corrected controls is owed.
- **Test it yourself:** with PostgreSQL 16 and the repository's pinned tools, `corepack pnpm test:postgres:785` runs the three equivalence files. The manifest runner must reproduce each named break, restore it, and see the same selected test green again.
