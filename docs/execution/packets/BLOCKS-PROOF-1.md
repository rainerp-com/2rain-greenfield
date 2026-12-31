# BLOCKS-PROOF-1 — Eleven whole jobs put together from blocks, as a company would, with no change to the program

Status: BUILT
CI tier: pull request
Branch `packet/BLOCKS-PROOF-1` from `packet/BATCH-296` at b20d36da9c. Tests and records only: nothing in `packages/` or `apps/` is changed.

## FOR THE OWNER
- **New: nothing.** No function, table, right, setting, migration or dependency. Everything that was closed in the real sign-in stays closed.
- **All eleven jobs can be run by a company today. Four are whole, seven have a step a person must do or a limit** (the table says which).
- **One fault of today, not cured here:** a company query that reads clocked hours goes live and then ends in "Cannot read properties of undefined (reading 'rests')", until some list shows the same figure.
- **Missing most:** a job of the company's own that moves goods or writes them off by itself.

**RULE ZERO. Which blocks make this, and can a company build it without us?** That was the question. Record types, lines, stages, rules on actions, slips, bills from lines, "Due again", workflows, price rules, papers, totals, formulas and company queries made it; each change was drafted, approved and made live by the Customize service. No code names a company or a trade. No cure was built: a missing choice is the result.

## The eleven, with figures
| Row | What happens | Whole? |
|---|---|---|
| (a) goes with another line | A head alone is refused at Send in the company's words; with its hose both leave on one slip, 4 of each left on the shelf | Limits 1 to 4 |
| (b) between two places | 10 at East: after Send 4/6/0, after Receive 4/0/6; not closed before each line says what arrived | A person posts both transfers (5) |
| (c) a return taken back | Out again; refused once the check has hours or parts | Two presses, hours typed (6, 7) |
| (d) sale of a used thing | Back for sale; billed 5,200.00, then refused | Refusal has no words (8) |
| (e) not worth repairing | Refused without a note; with it the thing can no longer be hired; stock 3 to 2 | A person posts the adjustment (9) |
| (f) due opens its job | Three visits the first morning, none twice, again when next due | Yes, with a run for each thing (10) |
| (g) contract | Visits 1 April, 1 October, 1 December; 12 bills of 120.00, then 126.00 after renewal | Limits 11 to 13 |
| (h) field report | Close names the device not checked, Checked names the missing answer; printed with questions and remark. Its rule also set and met by clicking | Yes |
| (i) quote beside finished work | "7.00 hours, usually 10.00"; "material 90.00, usually 120.00" | Yes, by a query (14, 15) |
| (j) people by a score | 70, 40, 30 in the company's own weights; next day somebody else leads with 80 | Yes, by a query |
| (k) cost in the end | Planned 1,000.00, so far 440.00, in the end 1,180.00: 180.00 over; the job beside it 50.00 under | Needs the formula written by the assistant (14) |

## What cannot be set up: the words of today, and the smallest general addition
1. (a) An item names the item it needs: "A link on Item is optional and points to a record type you built." **A built-in type may link to itself.**
2. (a) The other line required at Save: approved, then ends going live, "required relation arrangement cycle". **The check before going live tries a required link to its own type with one step.**
3. (a) Both lines on one order: "These links of Things do not lead to records of one type, so they cannot be compared." A line can name a line of another order. **The rule "links agree" takes the line's own record.**
4. (a) Count lines without a link: "No field … to filter on." **A total's condition takes "link is empty".**
5. (b) No step of an own record moves goods; the list of steps is empty, and the job cannot compare its quantity with the transfer's. **A step "move these lines between two places".**
6. (c) "The return opened Checks … It has to be cancelled or archived first." **Taking back may call off what it opened, by that type's own action and rules.**
7. (c) Clocked hours in a rule: "Choose a field on this record type." **A fact "nobody has clocked time on it".**
8. (d) What is billed is not offered to a rule; a stage "Billed" does it, and the refusal is only a code. **A fact "is on an invoice", with words.**
9. (e) No step takes a thing out of stock. **A step "write this off", with the same yes as an adjustment.**
10. (f) One morning run for all: "This workflow starts by the clock and no record begins it, so what it makes by itself … cannot be linked to a record." So each thing has its own run each morning. **"Due again" gives its next day as a figure a list can filter by.** Seen by hand: a view whose list is missing in the workflow's grants goes live and starts nothing. **Say it at the draft.**
11. (g) Visits from the contract's own lines are not offered, "Choose a link by which other records name a …"; nor the next contract, "Choose the record type that does it: one with its own link to Contracts." **Both take own lines and a link to the same type.**
12. (g) A whole number in a formula: "An operand is a decimal, money or quantity field". **Formulas read whole numbers.**
13. (g) A contract that begins later: "From is in the future. It is the day this was last done: today or an earlier day." **A first day may lie ahead.** Seen by hand: a bill that finds no price or rate says "semantic operation execution failed". **Say which is missing.**
14. (i)(k) The formula form does not know totals that are worked out: "There is no field named “Cost so far”." The same formula sent as a change is taken. **The form offers every total the change takes.**
15. (i)(k) "A total sums a derived value or a required stored decimal of its lines.", "A total of totals reads a total of the records it counts.", and a query: "reads a field or link that “Casks” does not show". **Totals and queries read worked-out totals.**
16. The fault above: which figures are in use is counted from lists, not from company queries. **Count what queries read.** `blocks-proof-shop` holds the words of today, so it goes red when this is cured.

## Tests
- `blocks-proof-shop` 4 (i, j, k), `-morning` 1 (f), `-service` 3 (g, h), `-goods` 3 (a, b), `-hire` 4 (c, d, e), `-clicks` 1 (h, in a browser), each counted with its whole file; `test/unit/blocks-proof-refusals` 11. All pass.
- Neighbours of the changed test helpers: `proof3-cured`, `proof2-hire-rhythm`, `kept-records` pass. The helpers now send a workflow or company query as a change of its own, and can print papers.
- Both type projects, lint, prettier, new document names, `regen-shared --check`, expected-red and the language coverage preflight pass. The PostgreSQL type project ran out of memory at 5,120 MB with tests beside it; it passes at 8,192.
- Architecture files that name what is touched: green but for six tests that are as red on the base: five on test locks (why was not looked into), and "almost every unit file has a time of its own" (28 files of earlier pieces; the new one has its time).
- Time: no page or press is changed. A file takes 1 to 5 minutes, most of it 20 to 40 s for each change that goes live.

## Not verified
Whole suites (GitHub's). Only (h) is clicked in a browser; the rest goes through the Customize service and the page's own forms. Nothing was tried with many records. Suites 910 to 915 are provisional.

## Test it yourself
`node --import tsx --test test/postgres/blocks-proof-shop.test.ts`; the others by their names.
