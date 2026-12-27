# LINK-START-1 — every kind of field a person fills in may start from a linked record

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/52060747394
Branch `packet/LINK-START-1` from `packet/BATCH-275` 3042aa2e4. Critical: rights, company separation, money. Names and amounts are invented. No migration, permission, role, account or tax rule. Closed in the real sign-in with its kind (`declareStartingValue`), so `staff_member_closed_part` needs no new row.

**For the owner to read first**
1. **A link that decides something is never filled in by itself.** The form suggests it, already chosen and marked, and a person saves it as their own choice. It decides something when it says whose records a role sees, who approves, signs or is written to, who is billed, or what is booked, taken from stock, posted, limited or due. A use nobody has ruled on counts as such.
2. **Customers (built in) and salespeople:** Customize lets a customer link to a record type of the company's own, and only once customers have one field of the company's own that is live. So Salespeople is a type of its own there. A person with a sign-in can be the salesperson only of a Customer type the company built.
3. The Customer of a built-in order is a text with an ID, no link: nothing starts through it.

## Kinds of field (a test walks all of them and fails on a new one)
| Kind | Before | Now |
|---|---|---|
| amount, number, quantity, decimal, date, long text | started | also from several places, from one link further on, and on a line from its own record |
| yes/no | offered, but Customize stopped with an error | works |
| one line of text; phone, email and web address are such texts | engine only | works; not where it must be unique, holds an ID, or is a lot, a tax reason and the like |
| duration | a number or a quantity | as those |
| link | no | works when it is only a name; otherwise suggested on the form |
| choice | no | works: matched by its words; the target needs all of them |
| date with a time | refused | works when both keep time the same way; not the hours of a booking |
| address | no | works, with its pin |
| currency | no | once, when the record is made; never changed afterwards |
| several choices, time of day | Customize cannot add them | the test fails on the day it can |
| file, photo | no | filed: each opening would have to ask the rights of the first file's record |
| total, formula, automatic number, stage, evidence, signature, stock, booking, bill | written by the system, or given by a person | never |

On every record type a company built, and for own fields and links on built-in types that are made and changed the ordinary way (proved on customers). Bills and their lines stay out.

## Claims
1. A contract gets the salesperson of its customer; the page says "Salesperson of Customer", or why not, never a name.
2. Up to three places in the owner's order in Customize (four in the engine), each at most two links away. The first that has a value counts.
3. **Rights.** A link, text, choice, address, moment or currency is read by the right of the person who saves: type, company, field, own records, on every step. One they may not read stops the search: empty, the same words whether something stands there or not, and never the next place. The person behind a button, a step or the assistant is the one who presses; scheduled work has its own rights. Every role that reads the field must read its sources, or the rule is refused (as before).
4. **Amounts stay as they were** (LOOKUP-KEEP-1): filled in whoever saves, withheld from who may not see the source, looked up again when emptied.
5. What a person chose stays. On a new form blank means "fill it in", and a box "Leave … empty" means none. What was emptied stays empty.
6. The new kinds are filled in when a record is made and when the link they came from is changed or cleared, **never by an unrelated edit**: old contracts get no salesperson.
7. What follows takes along what starts from it: another customer, another depot, its delivery charge (85.00 to 60.00) in one save. Two rules in a circle are refused by name.
8. An archived record is passed over; one made archived in between cannot slip in (held as the insert holds it).
9. A use added later that would close the link is refused, and the sentence names both ways out.
10. One press reads each linked record once and asks each right once: 30 lines by one button, at most 6 such reads.

## The uses of a link (`link-start.ts`, one test per row)
| Only a name | Decides something |
|---|---|
| forms, record page, lists, search, saved views ("mine" too), reports, maps, printed papers | own records and own work, what a sign-in is linked to, approvals, automations |
| the filter of another picker; totals and counts at each read | who signs or is written to; bookings; stock, parts, progress |
| checks that can only refuse | bills, payments, posting, tax, marks of the books, prices and rates of a bill button |
| copied by a button onto such a link; the start of another value | copied onto a link that decides; costs, budget, credit limit, followers, due rules, meters; stored formulas; anything else |

## Answers to the design review (`claude/review-LINK-START-1-design`) and the note of 26 December
B1 the table above. B2 claim 9, asked where a change is saved and again by the compiler. B3 claims 3 and 4. B4 claims 5 and 6; ADR-0052 amended. B5 the first table; own links have no picker filter in the language, so there is none to ask. B6 claim 7; a currency comes before the amounts in it. S (suggestions) is built. "Build in": 1 every place counts for what a hidden field tells; 2 claim 10; 3 claim 8; 4 a text longer than its field is not cut, it stays empty and says so; 6 money whose record names its currency starts from one linked record only; 8 a button that copies an empty link leaves it to be filled in; 9 the value of an archived record on the way still counts, as for amounts.

## Answers to the code review of 923827890 (REVISE, two points; built since)
Both points were right. 1: a button that fills in lines works again when the hour of a line starts from its record. 2: another site brings its whole address, one without an address empties all of it, and the money beside it follows. More than asked: **one value that cannot follow holds back nothing else.** Each is tried; the one that stays says "Stays as it was: “Access note of Site” could not be filled in here". Also built: a text emptied by an approved change stays "Left empty by a person"; a link that must be filled in keeps the one that stands and says so; a later use of a field names the ways out; the approver reads that only amounts are filled in on old records; the form adds a suggested person its list lacks, or suggests nobody; what is no ID suggests nothing and is refused at the save; what decides is asked before what is harmless. The missing tests found one more fault: a rule on a link that must be filled in could never go live, because the trial record of a release left that link out. Cured in `release-verification-service.ts`. **Reread at d25dc13f3 (REVISE, one point): the order of the rules never changes the result.** A price that must be filled in and that the new site has not stays, loses “of Site” and says “Stays at 85.00: it must be filled in. Nothing in “Day price of Site””; the note follows and the link changes, in both orders. Reread at 444142c3c (REVISE, one point): the answer of a save told a person without the right the end of those words (cost, percentage, new price). Now who may not read a field gets none of its stored words, at no door, as before this packet; proved by a real save (85.00, 60.00 plus 25 %, 75.00). An edit of something else no longer stops at an empty amount that does not fit (tested). ACCEPT at 0a352f14c. The words name the field of the link, never the record. An amount that may be empty is emptied and says “Nothing in …”, as since LOOKUP-KEEP-1. Own records: Customize refuses a role kept to its own jobs beside a visit that starts from a job (tested). An import names no links: a blank cell takes the set amount or says why it is empty (tested).

## Limits
- "None" is known to the form alone: a button that copies a link left empty on purpose has it filled in again. The value a form suggests is shown after the first press of Save, not while typing.
- A line does not follow when the link of its record changes later: LINK-SET-LATER-S3 brings it. Who may not read a value that stayed is told nothing of it, neither on the page nor by the save. Where a record takes no change at all any more (agreed, on a bill), what stays cannot say so either. A copied address without a pin is not located by itself.
- A role with its own ticks added beside such a rule must also read the linked record; Customize refuses it and says so, as for amounts.

## Company B, and for the join
Release digests did not move. Of all kinds only `declareStartingValue` reads differently. Its offers name two more fields there ("Name of Hire", "Name of Extra charge"): texts are offered now. Both versions were printed and compared with 3042aa2e4.
Reader 246 and the PostgreSQL shards 618 to 621 are provisional. New files: `link-start.ts` and the tests `link-start*`. Two older pins changed on purpose: three digests of `company-rule-pins.json` (above), and `proof3-refusals` (g), which held the crash of a yes/no as "TODAY WRONG" and now expects `applied`, as its own comment asked.

## Controls (`test/evidence/LINK-START-1.expected-red.json`), 15, each red for its declared reason and restored
`link-start-` + `decides-in-silence`, `copied-into-a-bill`, `next-place-for-one-not-shown`, `asks-no-right`, `replaces-a-choice`, `keeps-the-old-charge`, `fills-at-any-edit`, `changes-the-currency`, `fills-a-suggestion`, `on-an-older-server`, `fill-takes-a-moment`, `one-holds-back-all`, `address-of-before`, `order-of-the-rules`, `tells-the-amount`. Ten older ones whose text moved, same claims, red and restored as well: `bom1-all-or-nothing`, `line-totals-s1-template-member-derive`, `start-costs-the-save`, `start-adds-to-what-was-approved`, `start-other-link-prices-again`, `start-keeps-the-old-link`, `start-forged-while-off`, `start-forged-evidence`, `start-cleared-link-keeps`, `line-totals-s1-header-lock-before-path-read`.

## Gates (sandbox, PostgreSQL 16, Node 22.22.2)
- Typecheck, build check, eslint, prettier, boundaries, app and demo release, release lineage, `regen-shared --check`, `expected-red validate` (7836), language coverage: green.
- PostgreSQL, own: link-start 14, -rights 6, -seen 3, -fill 1, -import 1, -clicks 7 (browser), -off 1. Neighbours: 50 files, all passed; the 28 nearest again on the accepted code (starting values, mark-ups, role reads, later links, line fill and totals, hidden costs, price kinds, kept records, approvals, module runtime).
- Unit, compiler, integration, agent: 556 files on 8a7b5bd5d. Five tests were red: three were cured (a list of readers, the pairs, the pin above) and two ran out of time or memory beside other runs. On the accepted code the 145 files that name what this packet touches, the pair files and the walkthrough again: 3862 tests, 3861 passed, 1 skipped. Web contracts 92; compile budget 7 and combined compile 5, alone.
- Architecture, 46 files: 447 tests pass, eight are red. Four need Docker (`dependency-boundaries` 3, `repository-hygiene` 1); four of `test-lock-observability` are red on 3042aa2e4 here as well (two ask for a user who is not root, two see below).

## Not verified, and filed
- No full CI, no full PostgreSQL suite, no real model, no real sign-in, no join with other pieces, no server older than this packet (the refusal is a unit test).
- Filed: changing a link tries the save once more for each value that follows when one is refused, fine for a handful; a file or photo that starts from a linked record; a person of the built-in customers as salesperson before an own field is live; `test-lock-observability` is red on the base: `proof3-refusals` reaches a database helper from a suite with the shared lock.

## Test it yourself
In the local demo, as owner, in Customize: add the record types Salespeople, Clients (with a link "Salesperson") and Contracts (with links "Client" and "Salesperson"), and activate. Then "What a field starts as", choose "Salesperson of Contracts", then "Salesperson of Client". Read the sentence, Approve, Activate now. Make a contract for a client with a salesperson and leave it blank: it is filled in and says why. Choose another person, change the client: yours stays. Tick "Leave “Salesperson” empty": it stays empty.
