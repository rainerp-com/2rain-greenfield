# ONE-SHOP-ROLE-1 — A role may read the result of its own shop only

Status: BUILDING
CI tier: pending full
Branch `packet/ONE-SHOP-ROLE-1` from `packet/BATCH-277` 774fe8f18. Critical: permissions, company separation, money read; one migration (0353, provisional). "Shop" is only an example: the company names its own kind (shop, department, depot). No question is open.

## The one new right (the owner's yes of 26 December)
`northstar.ledger:permission.own_result_read` on `northstar.ledger:capability.own_result`. It is brought by one more tick on a role, `ownResult`, "May read the result of its own shop only", off until the company sets it, held in one company, given by an assignment, lost at the go-live that takes it off. It opens two new questions of the database and nothing that exists: no journal read, no "Read posted books", no list of shops, no name of the company.

## Which shop a person belongs to: the shop names its person
- **Chosen:** in Customize, "Result by...", one link of the list to a person who can sign in ("Manager"). The shop whose link names the signed-in person is theirs. It is READ-SCOPE-1's "own records" (`personLinks`, `staff_linked_record_read`), so nothing new is stored but the choice of the link.
- **Not a link on the person's record:** people are shared by all companies, so it could only name a shop all companies share, and one shop for every company.
- **Not a choice when the role is given:** a new column on memberships, their proposals, approvals and history; moving somebody would need two people and a new version.
- **Two shops name one person:** no figure is shown, and the page says so. One column stays one column. **None:** the same, with its own sentence.
- **Who may change the list decides who sees what.** The approver reads this. A person who holds any right to add or change records of that list in this company is shown nothing here, or they could name themselves everywhere.

## Reused / new
| Reused | New |
|---|---|
| `choices` of a role, its form, review, `staff_choice_grants`, `staff_choices_held`, the wait `roleChoices` | the tick `ownResult`, one line in each twin |
| `ledgerDimensions` and its form "Result by..." | `personLink` of a kind; an operation reader |
| marks and lines of 1A and 2, the period of 1B | `platform.ledger_own_results`, `_own_result_page`, `_own_result_entries` |
| `stock_cost_right` (who may read what items cost) | a page of its own, `/?myResult`, and its link in the menu |

The page of the whole company (1B) is not touched. A page of its own cannot show another column by mistake: the database never puts one in the answer, and never takes the shop from the request.

## Doors
- **Page and entries:** the shop is worked out in the database at every read, so a person who is moved sees the new one at the next press, also with an old address. An entry shows its day, kind, paper (only where they may read it) and their lines; no entry number, line number or balance account, because these count others. An entry that also names another one says so, without which or how much.
- **Costs:** where goods stand in the shop's cost and the person may not read what items cost, the goods, the total cost and the result are not shown, in words; income and other costs are. Never a part of a sum.
- **Never in the answer:** amounts without a mark, the whole, how many shops there are, the company's books dates.
- **Print** is the browser's, of the page as it is. **Export, search, reports, cards of the first page, Ask, company page, balance sheet, cash flow, bank:** they ask the rights they ask today, which this tick does not bring; tested one by one.
- **Real sign-in:** ticks wait for `roleChoices`; "Result by..." is on the list that is never opened.

## Where neighbours meet
ROLE-PDF-1 adds a tick too: `ROLE_CHOICES`, `role-choice-words.ts`, `staff_choice_grants`. Keep both lines; the later migration restates the function with both. SOLE-GIVER-1: nothing shared.
