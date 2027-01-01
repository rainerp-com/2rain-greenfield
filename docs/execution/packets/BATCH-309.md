# BATCH-309 — count each delivery once and keep approvals with the right company

Status: BUILT. Independent reads include the report fix at c9aab072e7 and the pinned join checks.
CI tier: pull request

This branch carries BATCH-308 at f9fe040764. See BATCH-308.md for 0512 and its four pieces.
Both batches travel together. RULE-ACCOUNT-1 stays in 310.

## For the owner

If ten pieces came in and four have been billed, a second bill can cover at most six.
The rule includes stock kept outside the books. A second person trying at the same
time must wait for the first bill to finish. A return reduces what can still be billed.
An older bill outside the books that cannot be made void needs a person to read a
warning. History records that decision. A different price also needs a person.

A company can mark what comes next and choose to open a record just made.
A warning always stays in view. A workflow removed and later added again does
not pick up an old role. The owner can see why the role is still there and remove it.
Only the owner can change the requirement for a stock correction reason.

Someone allowed to change the setup can propose names, editable links, history
and record trees. A second person approves. Stock adjustments can change the
books. Add stock and Take off stock each need to be opened separately and the
person still needs every right to make and post the correction.

**Still closed.** No program may start booking or paying by itself. A request
from an app grants nothing. If opened later, a program with prior approval could
spend up to the signed limit on a party it chooses, including on drafts it creates.
The owner must decide separately on these powers. A payment covering a whole
bill must leave no balance on that bill. Both links and every amount come from the
company that signed. The pilot keeps these powers closed.

A print of 500 bills checks each document once to get both parts of its link.
The amount and the people allowed to open each bill stay the same.

## Pieces and independent reads

| Work | Source and review | Migration |
|---|---|---|
| NEXT-STEP-1 | 5dcf36ac16, read-NEXT-STEP-1-2, surface reader 426 | None |
| ROLE-OUTLIVES-1 | 908cc4063a, read-ROLE-OUTLIVES-1-1 | 0513 |
| STOCK-REASON-1 | d5f2be8fd3, read-STOCK-REASON-1-join, repairs through 5a3b965f5e | 0514 and 0515 |
| OPEN-MORE-1 | e840e2de51, read-OPEN-MORE-1-2 at b8ea15e4a2 | 0516 |
| BILL-TWICE-1 | cf93d82f63, read-BILL-TWICE-1-3, repairs through 40d1ef0d96 | 0517 |
| STANDING-YES-1 slices 4 and 5 | ab1935e259, e1993a9f75, review of 2d4c69786b | 0518 and 0519 |
| REPORT-PAGE-1 | c9aab072e7, access and 500 documents verified in 53134224924 | 0520 |
| EARLY-UNIT-1 | 12f20199b8, event commit selection as reviewed in b67f1f8ad0 | None |

## Database changes and access

No new login, role, background job or user permission. The one new table is program_wishes.
The following numbers are final in this join. The original piece numbers can overlap.

- 0513 records left_at on workflow_roles. The workflow_roles_left trigger clears pending choices when a workflow disappears. The existing page login can read workflow_role_standing with the reason a role remains.
- 0514 keeps each company's choice in inventory_posting_configurations and the change history in stock_part_switches. The page login can ask stock_reasons_shown and stock_reason_set. Only the owner gets the last 20 changes or can set the choice.
- 0515 changes staff_act_opened. The two correction actions start closed.
- 0516 changes staff_open_change_kinds and staff_member_opened. A trip can include its resources, slots, sets and places. Totals from below need views and exclude book cost. Closing a choice leaves saved designs in place.
- 0517 adds three questions for the existing page login. stock_line_out with a type and line IDs counts only that company's movements of that type. open_item_outside_books finds old bills and checks permission to void. open_item_void_tried always rolls back and refuses an ID shared by two companies.
- 0518 stores what an app asks for under the company's connection. The program login calls program_wishes_say and the revised program_asks. The page login reads standing_yes_askers. The module login checks standing_wishes_open.
- 0519 adds written_xact to ledger_entries and standing_ask to both ledger_approval_grants and open_item_approval_grants. Two forms of ledger_attest_approval and open_item_attest_approval accept the request for the existing approval issuer. Triggers check it belongs to this use.
- Seven internal helpers in 0519 check issue, payment, paired steps, record links, automatic work and the payer. They are standing_issue_of, standing_pays, opened_key, standing_pays_pairs, standing_paper_value, standing_runs and standing_pays_its_own.

- 0520 keeps one visibility result per displayed row inside tax_report_page. Report limits, tax treatment and grants stay as before.

## Join checks

Rule Zero is answered by the shared page design, form choices, step catalogue,
stock sources and posting checks. Company-made types use the same paths.
A shared creation notice can suppress only the receipt for the record opened.
Bills and lines retain their type throughout the review, locked write and history.
The joined review preserves price, sales tax and older bill warnings together.

The record checker finished on cf93d82f63. Its older reports are unrelated to billing.
A missing record and one outside the signed company give the same refusal.
The approval tests also place the same bill ID in two different companies.
The approval check looks up the signed action once for a list of actions or
formulas. Four sample checks on a design with 132 actions gave identical answers.
Forms sort choices by their saved codes. A list action
shown beside one record keeps its own guide anchor, the ninth in the shell.
The shared lists and database snapshot are regenerated on the join. The two
new assistant fingerprints reflect workflow wishes in its schema and words.
Targets, prompt and the release comparison are unchanged. The checks for the
four failures of 308 are unit parts 4, 9 and 10 and the long architecture suite.

## Checks at the selected commit

A manual run builds, tests and takes snapshots at the commit of the selected
branch or tag. Each mode checks the requested name or full commit ID before
checkout. A request for another commit stops there. A pull request still uses
its own head. The merge helper verifies the branch and the exact commit of
each snapshot run before downloading either file. No login or repository
setting changes.
