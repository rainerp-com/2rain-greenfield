# APPROVAL-STEPS-1 — Who has to say yes, by any field of the record, in steps that follow each other

Status: BUILT
CI tier: pull request
Branch `packet/APPROVAL-STEPS-1` from `packet/BATCH-286`. Critical: rights, money, migration 0404 (number provisional: the stream has no gaps, so not 0484).

**Grants: none new for a person, role or table.** Restated functions keep the callers they had: `move_approval_worklist` and `_rows` `north_star_module_runtime` alone; `_standing`, `_request`, `_decide`, `_consume` and `_next_step` `north_star_runtime` and `north_star_module_runtime`. `_other_step`, `_had_part`, `_step_free`, `_gives_way`, `_instead`, `_stands` and the three new ones (`_answers`, `_withdraw`, `_passage_over`) are granted to nobody. The schema snapshot shows it.
**RULE ZERO.** Which block? The approval of an action (`requireApproval`), widened; no second one, no page. Can a company build it without us? Yes, in Customize or by the assistant's draft, on every record type with actions. No code names a type, a field or a trade.

## What a company can do now
In Customize, Approvals, "In steps": one to five steps. Each has who approves, the rows of the one condition form (own fields, the stage of a linked record, days, amounts, totals of its own lines, fields of a record a link names; none = always asked), "at the same time as the step before", and "this yes stays when something else changes". One tick for all: "one person may give several steps". The assistant drafts the same member; both give the same bytes (`ai-builder-parity`).
Older approvals (one approver, by amount, by a line) keep their bytes, requests and digests.

## What a person sees
On the record one table of the steps: asked now and who can answer; yes, by whom and when; comes next; not needed and why; asked because it cannot be told; has to be asked again. It goes to who is told of the request today and to who may press. Somebody who may not read what a step goes by sees its number, who approves and "This step goes by something you may not see", and a state only once it was asked. Lists, notice and file tell no value of a step.

## Rules
- **Unknown always asks** and says why; such a yes needs a reason.
- **A yes covers the whole record, its lines and files.** With the tick it covers what its condition read and which record each link names; the form says what is then free. If no step that is always asked covers the whole record, the review says: "After the last yes these things can change and nobody is asked." A yes to what cannot be told always covers everything.
- **The press answers every step's condition again under the record's lock.** All yeses are used up, or none.
- **After the action** what a yes read stays as it was; what a left out step read may change only while that step is still not needed (unknown counts as needed). Named holds: `keepApprovedAmount`, `requireAmountAsApproved`, `requireAmountLinkKept`, fed by `move_approval_standing.given`.
- One person gives one step; the tick lifts only that, never "asked for it". The sole owner as today. No AI, app or automation. Whoever gave a step and asks for another reads "Let somebody else ask."
- A yes belongs to one passage: a named change of stage withdraws every unused one (`withdrawn_at`, once, final). A withdrawn request holds no line, no link and no list.
- A go-live lets nothing through: what waits is asked again, said in the form and the review before. The form also names a step nobody could answer.
- **The record's own Status is no condition**: not offered, and refused in words at compile. An action starts from one stage, so such a step would be asked always or never. "Only when it comes from Rework" is said by putting the approval on the action that starts in Rework.
- **From one form to the other** (by amount or lines, in steps): what was approved in the older form is still billed. A request of another form than the live one tells its figure, currency, lines and values to nobody, also not to who may read them, and is asked again.
- A visible step after a hidden one that was not asked says "Comes after the one before", whether the hidden one is needed or not.
- While an approval stands, a link its total is worked out through does not change, also where only a step that was left out reads that total and would still not be needed: stricter than the rule for values, and safe.
- Putting steps on an approval with a line limit is refused in words, never lost in silence.

## Closed
The part `approvalSteps` waits for its own name (`staff open-kinds approvalSteps`) in the worker and in SQL. Its writer needs the owner's seat.

## Proof
On a made-up company that burns pots (`approval-steps-design.ts`):
- `approval-steps`: linked field and total; the books left out up to 10,000.00 and asked after a line is added; unknown; sent back.
- `approval-steps-people`: two at the same moment; the tick; another linked record; an old yes after a change of stage; after the action; a second company has none of it; a go-live while records wait.
- `owner-clicks-approval-steps`: by hand in Customize. `approval-steps-assistant`: through the assistant's draft (scripted model), then taken off while a record waits.
- `approval-steps-closed`: closed in SQL; withdrawn once; a list of every function that reads the requests, so the next one is not forgotten.
- `approval-steps-changed`: both changes of form, billed afterwards both ways (from amount to steps, from steps to amount), the history read by four people; an approver who holds the role and may not read the linked value: table, list, history, Approve.
- Unit `approval-steps`: own Status refused, linked Status stays, and the assistant's guidance says the same; bytes and digests of three older approvals, worked out by the code of BATCH-286.
- 12 controls in `test/evidence/APPROVAL-STEPS-1.expected-red.json`: what cannot be told skips; an old yes after a change; another linked record; an old yes after a change of stage; a skipped step raised after the action; the same person twice; the asker approves by the tick; the line limit lost; closed in the worker; closed in SQL; a withdrawn request decided; a request of another form told.
- **Speed**, 10,000 waiting requests with steps beside 100,000 old: a page of the list 0.8 to 1.2 s (limit of a page: 2 s), 1.0 s for a person with two roles; one approval of three steps with its press 2.9 s. The first build took over 50 s: every request was compared with every other. Records whose steps stand alike now get one answer. The new text gave the same rows as the old one for five people on mixed data, also where nobody holds a role.

## Found on the way
A person of another step was told "not asked yet" about a step that waited for somebody else. Cured; `approval-steps-people` holds it.
To decide one request the server read every record that waited for that person, one by one: minutes with 10,000. It now reads the one. This was so before this packet, for every kind of approval.

## Limits, and the small points of the read
- An amount below zero counts as it is written, not by its size; the form says it.
- Purchase and sales orders are closed and reopened without a named action, so that alone withdraws no yes. No test holds it, because it lets nothing new through: the yes only counts again while everything it covers is as it was shown, under the same design.
- The release review does not name a step nobody holds; the form does, before the draft is saved. The record says it for each request.
- After the action nothing is held on a linked record itself.
- No steps on the approval of edits, no named stand-in, no asking again by itself.
- **Next slice:** the line limit as the first step of the new form, so a supplier's bill can have both.

- An amount asked for by one field, where the approval later goes by another field, is told by the right to read the new one: the request does not hold which field it was. So since APPROVE-BY-AMOUNT-1.

## Not checked
- The whole suites: the full run of CI does that. Here green: both type projects, lint, architecture, the unit, compiler and integration files that touch approvals, conditions, drafts or reviews, and 27 PostgreSQL files around approvals (steps, amounts, lines, named approver, lists, notices, linked steps, bills, purchases, lines that move, undo, by hand in Customize). Four architecture tests need a real Docker and were not seen green here. Six older controls whose text moved into 0404 in other words were run and turn red; the others that moved word for word were not run again.
- For the two small points: both type projects, lint of the touched files, `regen-shared --check`, `check-records`, the 63 unit and integration files that touch the assistant's kinds or approvals, `approval-steps-changed` and `approval-steps-assistant` on PostgreSQL. The pin of the assistant's words in `company-rule-pins.json` is taken again, for its one changed sentence.
- After the read, on the last code: both type projects, lint, `regen-shared --check`, all control texts; 2,316 unit, compiler and integration tests around approvals (12 wanted commits a shallow clone lacks; those three files are green with the commits fetched); 11 PostgreSQL files (steps, changed form, people, assistant, by hand, amounts, billing, bills, answers). The new control was run red and restored; the 11 older ones were not run again. Architecture: 509 of 517. For a full run: `ci-checkout` (two, need the whole history), `repository-hygiene` and the test lock (six, need a real Docker or a user who is not root; the three without Docker are red the same way on BATCH-286).
- No live model wrote a draft; the assistant's proof is scripted. No measurement on a production machine.
- `packet/BATCH-286` is merged up to 59997560e1.

## Reads
Design: REVISE at 3e4d2b25c1, seven musts, all built as ruled; the small points above or built. Code: REVISE at ecef921e62, three musts and three small points, all built (`claude/review-APPROVAL-STEPS-1-code`). The difference: ACCEPT at e6ed97484a, no musts (`claude/review-APPROVAL-STEPS-1-cures`). Its two small points are built: the assistant's guidance no longer names the record's own stage for a step but the stage of a linked record, and the test bills from steps to by amount too.
