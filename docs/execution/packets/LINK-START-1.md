# LINK-START-1 — every kind of field a person fills in may start from a linked record

Status: BUILDING
CI tier: pending full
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

## Limits
- "None" is known to the form alone: a button that copies a link left empty on purpose has it filled in again.
- The value a form suggests is shown after the first press of Save, not while typing. A plain form shows it only when the person is among the choices its list shows.
- A line does not follow when the link of its record changes later (as amounts, no fan-out).
- A copied address without a pin is not located by itself.

## Company B
Release digests did not move. Of all kinds only `declareStartingValue` reads differently. Its offers name two more fields there ("Name of Hire", "Name of Extra charge"): texts are offered now. Both versions were printed and compared with 3042aa2e4.
