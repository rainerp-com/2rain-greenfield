# BLOCKS-PROOF-1 — Eleven whole jobs put together from blocks, as a company would, with no change to the program

Status: BUILT
CI tier: pull request
Branch `packet/BLOCKS-PROOF-1` from `packet/BATCH-296` at b20d36da9c. Tests and records only: nothing in `packages/` or `apps/` is changed.

## FOR THE OWNER
- **New: nothing.** No function, table, right, setting, migration or dependency. Everything that was closed in the real sign-in stays closed.
- **No signed-in owner can set up any of the eleven today.** The tests set them up on the blocks as built, without the walls of the sign-in. Row by row, what each waits for is in "What stays closed". Do not promise them to a customer yet.
- **On the blocks as built all eleven run. Five are whole, six have a step a person must do or a limit** (the table says which).
- **What is sold or given up leaves the stock by the same press**, by steps that are there already. Taking a sale back puts it there again. An action that also moved another record is not taken back in one press (9).
- **One fault it found, cured since by QUERY-FIGURES-1 (BATCH-303):** a company query that reads clocked hours went live and then ended in "Cannot read properties of undefined (reading 'rests')", until some list showed the same figure.
- **Missing most:** a job of the company's own that moves goods between two places by itself.

**RULE ZERO. Which blocks make this, and can a company build it without us?** That was the question. Record types, lines, stages, rules on actions, slips, bills from lines, "Due again", workflows, price rules, papers, totals, formulas and company queries made it; each change was drafted, approved and made live by the Customize service. No code names a company or a trade. No cure was built: a missing choice is the result.

## The eleven, with figures
| Row | What happens | Whole, on the blocks as built? |
|---|---|---|
| (a) goes with another line | A head alone is refused at Send in the company's words; with its hose both leave on one slip with a thin hose on a line of its own; 4 of each of the three left | Limits 1 to 4 |
| (b) between two places | 10 at East: after Send 4/6/0, after Receive 4/0/6; not closed before each line says what arrived | A person posts both transfers; a draft is enough for Send (5) |
| (c) a return taken back | Out again; refused once the check has hours or parts | Two presses, hours typed (6, 7) |
| (d) sale of a used thing | Set aside, handed over, taken back, let go: stock 3, 2, 3, 3, and it is for sale again. Sold again: 2; billed 5,200.00, then taking back is refused | Two presses each way, for the thing is set aside by an action of its own (9); the refusal has no words (8) |
| (e) not worth repairing | Refused without a note, and while no line says what leaves; then one press: the thing can no longer be hired, stock 3 to 2 | Yes; a mistake is put right by hand (9) |
| (f) due opens its job | Two visits the first morning, none the second, one the third when due again, none the fourth: three in all | Yes, with a run for each thing (10) |
| (g) contract | Visits 1 April, 1 October, 1 December; 12 bills of 120.00, then 126.00 after renewal | Limits 11 to 13 |
| (h) field report | Close names the device not checked, Checked names the missing answer; printed, each device above its own questions, answers and remark. Its rule also set and met by clicking | Yes |
| (i) quote beside finished work | "7.00 hours, usually 10.00"; "material 90.00, usually 120.00" | Yes, by a query (14, 15) |
| (j) people by a score | 70, 40, 30 in the company's own weights; next day somebody else leads with 80 | Yes, by a query |
| (k) cost in the end | Planned 1,000.00, so far 440.00, in the end 1,180.00: 180.00 over; the job beside it 50.00 under | Needs the formula written by the assistant (14) |

## What stays closed in the real sign-in (every change of the tests held against `staff-review-kinds.ts`)
Even the everyday kinds are opened for a customer by the installer, one by one. Beyond those:
- **Never opened, not even by the installer:** the company's workflow (f); the company's query (i), (j), (k).
- **Waits for a review of its own:** (a) starting values, lines that leave the stock, "links agree"; (b) links named later, "when, then" before an action; (g) one press for each linked record, prices by kind, the formula with months; (h) lines filled from a list, linked records on a paper; (k) a formula with IF.
- **The same, for (c), (d) and (e):** booking tasks, stages that stop a booking, booking only when agreed, steps on other records; with it (c) corrections of a booking and calling off, (d) and (e) lines that leave the stock and taking back what an action did, (d) invoices from lines.

## What cannot be set up: the words of today, and the smallest general addition
1. (a) An item names the item it needs: "A link on Item is optional and points to a record type you built." **A built-in type may link to itself.** (Cured by RECORD-TREE-3, batch 304.)
2. (a) The other line required at Save: approved, then ends going live, "required relation arrangement cycle". **The check before going live tries a required link to its own type with one step.**
3. (a) Both lines on one order: "These links of Things do not lead to records of one type, so they cannot be compared." A line can name a line of another order. **The rule "links agree" takes the line's own record.**
4. (a) Count lines without a link: "No field … to filter on." **A total's condition takes "link is empty".**
5. (b) No step of an own record moves goods between two places (one that takes them out is there); the list of steps is empty, and the job cannot compare its quantity with the transfer's. Nor wait until that is posted: "Moves has no link … to a record type with stages." **A step "move these lines between two places".**
6. (c) "The return opened Checks … It has to be cancelled or archived first." **Taking back may call off what it opened, by that type's own action and rules.**
7. (c) Clocked hours in a rule: "Choose a field on this record type." **A fact "nobody has clocked time on it".**
8. (d) What was billed can be shown, but not asked: "A rule cannot read “Billed so far”: billing does not lock the record. Show it on the page instead." A stage "Billed" does it, and the refusal is only a code. **A fact "is on an invoice" that locks, with words.**
9. (d), (e) An action that also moved another record: "“Scrap from repair” moved another record with it, and that is not taken back in one press. Nothing was undone. Do it by hand". Customize offers the step all the same, and it is refused at every press. **Taking back also moves that record back, by its own action; until then the form does not offer it.** And where the stage it leads back to is not one of those in which stock is taken: "Pumps can be put back only while the Sales is Handed over." With both stages chosen, its own button shows in both. **Putting back asks for the stage the lines were taken in.**
10. (f) One morning run for all: "This workflow starts by the clock and no record begins it, so what it makes by itself … cannot be linked to a record." So each thing has its own run each morning. **"Due again" gives its next day as a figure a list can filter by.** Seen by hand: a view whose list is missing in the workflow's grants goes live and starts nothing. **Say it at the draft.**
11. (g) Visits from the contract's own lines are not offered, "Choose a link by which other records name a …"; nor the next contract, "Choose the record type that does it: one with its own link to Contracts." **Both take own lines and a link to the same type.**
12. (g) A whole number in a formula: "An operand is a decimal, money or quantity field". **Formulas read whole numbers.**
13. (g) A contract that begins later: "From is in the future. It is the day this was last done: today or an earlier day." **A first day may lie ahead.** Seen by hand: a bill that finds no price or rate says "semantic operation execution failed". **Say which is missing.**
14. (i)(k) The formula form does not know totals that are worked out: "There is no field named “Cost so far”." The same formula sent as a change is taken. **The form offers every total the change takes.**
15. (i)(k) "A total sums a derived value or a required stored decimal of its lines.", "A total of totals reads a total of the records it counts.", and a query: "reads a field or link that “Casks” does not show". **Totals and queries read worked-out totals.**
16. The fault above: which figures are in use is counted from lists, not from company queries. **Count what queries read.** `blocks-proof-shop` holds the words of today, so it goes red when this is cured.

## Tests
- `blocks-proof-shop` 4 (i, j, k), `-morning` 1 (f), `-service` 3 (g, h), `-goods` 3 (a, b), `-hire` 4 (c, d, e), `-clicks` 1 (h, in a browser), each counted with its whole file; `test/unit/blocks-proof-refusals` 15. All pass.
- Neighbours of the changed test helpers: `proof3-cured`, `proof2-hire-rhythm`, `kept-records` pass. The helpers now send a workflow or company query as a change of its own, and can print papers.
- Both type projects, lint, prettier, new document names, `regen-shared --check`, expected-red and the language coverage preflight pass. The PostgreSQL type project ran out of memory at 5,120 MB with tests beside it; it passes at 8,192.
- Architecture files that name what is touched: green but for six tests that are as red on the base: five on test locks (the one in `repository-hygiene` because the sandbox's stand-in for Docker has no `ps`; the others were not looked into), and "almost every unit file has a time of its own" (28 files of earlier pieces; the new one has its time).
- Time: no page or press is changed. A file takes 1 to 5 minutes, most of it 20 to 40 s for each change that goes live.
- The read at befd315103 said REVISE (reviews/BLOCKS-PROOF-1-1.md): both musts and all seven shoulds are cured. The read at 1a57e49c52 said REVISE (reviews/BLOCKS-PROOF-1-2.md): its must is cured the better way, (d) and (e) are set up with the steps and their stock is asserted; both shoulds are cured. Run again after it: `-hire`, the unit file, both type projects, lint, `regen-shared --check`, expected-red, `check-records`, new document names. The helper `proof-world` now tells the sentence of a refused review; nothing else in it changed.

## Not verified
Whole suites (GitHub's). Only (h) is clicked in a browser; the rest goes through the Customize service and the page's own forms. Nothing was tried with many records. Suites 910 to 915 are provisional.

## Test it yourself
`node --import tsx --test test/postgres/blocks-proof-shop.test.ts`; the others by their names.
