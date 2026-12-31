# Second read of SLICE 1 of STANDING-YES-1, the cure at b9a2f913df, by the same reader

ACCEPT WITH MUSTS

By reading only; nothing was run. Lines are at b9a2f913df, under the repository. No act happens twice, and no posting goes to a wrong account. The three musts are about what a person is told.

MUSTS
1. Must 1 is cured only in part: the review misreports two kinds of stated value (packages/postgres-provider/src/prepared-act-gateway.ts).
   - A name that hangs on another answer. For the review, `told()` looks names up on an empty form (170-174, 199-220). "Change a link" lists no targets until the link is chosen (link-change-action.ts:658-660, 690-708). With several links, a correct stated target reads "Stated by the workflow: Which one it should be: One that is not on your list". The lines of a bank statement hang on the bank account in the same way (books-act-asks.ts:673-692). Cure: look names up with `answers`, not `{}`. Test: a stated link target.
   - A text of several lines. A browser sends line ends as \r\n, and `taken` only trims (step-engines.ts:1511-1524). So `answers[id] === kept[id]` (166) fails, and "Stated by the workflow: Words" is gone from the review though nobody changed the email. Cure: compare with line ends made equal, as `stillLinked` does (apps/web/src/ask-fields.ts:58).
2. The cash question is asked on papers that move no cash (workflow-answers.ts:1191-1220).
   - `open_item_cash_choices` has a second use: for a type whose lines say their account, it returns the accounts those lines may use (0375_line_accounts.sql:688-708).
   - Steps: a workflow prepares the Issue of a supplier's bill with accounts on its lines. The person must answer "Which cash account" from a list such as rent and fuel, or reads "Choose the cash account it moves". The answer is then ignored (0375:217).
   - Cure: drop choices that have a `roleId`, as books-told.ts:113-116 already does. One test with such a bill. Better still: ask only when the plan has a cash part without an account of its own.
3. C is not done for a credit, and my first report misled you. What I called "credit-limit words" is `creditUse`: what a credit does to its invoice.
   - The ordinary press says "It lowers what INV-7 owes by CAD 50.00" and issues and uses the credit together (surface-runtime.ts:12341-12382, 14080-14095).
   - The prepared Issue only issues it. The invoice still owes everything, and neither `ordinaryWords` (18384) nor the review says so.
   - Cure: for an issue with `credits`, `ordinaryWords` gives the existing sentence "This does not lower an invoice by itself: use the credit from its page afterwards…" (20139-20141). One test.

SHOULDS
- `ordinaryWords` passes `revision: Number.NaN` (18408), so a prepared move that ends a record drops its "not billed yet" figure (move-unbilled-warning.ts:117). Pass the record's revision.
- The record says `workflow-prepared-books` keeps disposal, bank line, costs, over time and link change. It tests the cash account and the approval; the others are in books-ease-acts, made-cost-beside, role-shared-month and change-link-button.
- The record says disposal "never by a standing yes (`nature`)". Nothing in its `nature` says that; slice 4 needs a mark.
- After joining 303, `previewMoveWarnings` is told twice on a prepared move: by `ordinaryWords` and by `warnedOf`.

ANSWERS
1. Must 1: every engine act, on form and review. A yes-or-no, day or amount is shown as stored; a chosen account by its name. A cleared or changed value is no longer called stated. One equal to what they typed is still called stated, which is true. An act of the design takes no stated values. The program's text stands in its own row and cannot imitate the line. Must 2 cured. A, B, D, F, G, H, I, J, K cured. C half (must 3). E half (must 2).
   - B: `"kind":"done"` is the right text, and `namePattern` is now the right key. The record says both controls were run red.
2. Billed record in a wrong stage, held money and expiry days: told, from the same source. The credit limit is a condition of moves, and prepared moves now say it. The ordinary issue page is unchanged: `stoppedOfDraft` was moved out word for word, the rest is new code beside it.
3. The word at the opening breaks nothing older: change, move, archive, restore and make once are not "more". A refused workflow gets its ticket and reads "lapsed", with the note `proposal-not-possible`, as for a record that is gone (workflow-execution.ts:638-643, 706). An app reads "notHere".
4. Accounts are shown only to who may issue that paper in that company. The choice is checked against today's list at reading and at the press. SQL then requires an active cash account of that company, and the posting digest covers it. Only the person can say it, not the program: stricter than your ruling, and fine. It also asks where the company has a usual account, which the ordinary page then takes by itself.
5. Moved or made stronger, none loosened. "Thrown away" became "thrown away, then kept once" (books-ease-acts), or that was added (made-cost-beside, role-shared-month). The stock test's helper moved out whole and gained a stated account and amount. Both CODE-FLOW-1 texts stand exactly once and break the same thing.
6. Nothing else that does harm. For landing: 303 at f41d3e991e has migrations to 0466, and none after 0450 touches the functions exchanged here.

NOT CHECKED: any run, the page in a browser, the design's new text (DESIGN 2), ci.yml, the snapshot.
