# APPROVAL-STEPS-1 — Who has to say yes, by any field of the record, in steps that follow each other

Status: DESIGN
CI tier: pull request
Branch `packet/APPROVAL-STEPS-1` from `packet/BATCH-286` at 95b47e264. Critical: rights, money, migration 0484 (provisional).

**Grants: none new for a person, role or table.** Restated with the same callers as today (`north_star_runtime`, `north_star_module_runtime`): the functions of 0119, 0222, 0300 and 0399 named under "Stored". One new trigger function and one new helper, granted to nobody.
**RULE ZERO.** Which block? The approval of an action (`requireApproval`), widened; no second one, no page. Can a company build it without us? Yes, in Customize, on every record type with actions, built-in or its own.

## What is there already (looked up, not assumed)
| Asked for | Today |
|---|---|
| Steps in order | Yes, up to three, but only by one amount, each at a higher one (APPROVE-BY-AMOUNT-1), and one step for a line over its limit (BILL-CONTROL-1). A step may not be skipped and a later one asked |
| The next is told on their turn | Yes: a step's request is written when the one before is approved, and lists, figures and notices read the requests (SOURCES-MORE-1, FIND-AND-NOTICE-1). Kept as it is |
| One person, one step; nobody their own; sole owner; no AI, app or automation | Yes, decided in the database (0222, 0300). Kept as it is |
| A condition on any field, linked field, day, currency, stage | Yes, one language for lists, reports and parts of a page (`condition.ts`, SMART-LIST-1). An approval cannot ask it |
| A change while it waits | Any change voids every yes |
| Nobody can decide | Said on the record; not before the go-live |

## What is widened
A step is `{when?, wholeRecord?, withPrevious?, approver}`, one to five, in the place where `{above, approver}` stands today. The older forms (by amount, by a line, one approver) keep their bytes, requests and digests. One approval uses the older steps or the new ones, never both: an amount is simply a condition on a total.
- `when`: a condition of `condition.ts`, bound as everywhere else. It can be asked of the record's own fields and stage, its links, fields of the record a link names, and the totals an approval may go by today (the record's own lines and amounts, an order's total). **Left out of the offer:** figures of an engine and totals of other records. They change with no change of this record.
- No `when`: always asked.
- `withPrevious`: asked at the same time as the step before it. Steps asked together form one round; the next round opens when all of this one stand.
- `onePerson: 'maySeveral'` on the approval: the company allows one person to give more than one step. Left out: one person, one step.

## What a person reads and presses
- **Customize, Approvals:** the form that is there. Beside "By amount" stands "In steps": for each step who approves, the rows of a condition (the rows every condition form uses), "at the same time as the step before", "asked again after any change of the record". One tick for the whole: "one person may give several steps". The reviewer reads each step as a sentence. The assistant drafts the same change with the same kind.
- **The record:** one table of all steps. For each: who; the condition in words; and one of *asked now* (since when, who can answer), *yes* (who, when), *comes next*, *not needed* (with the value: "Total is 9,400.00, not more than 10,000"), *asked because it cannot be told* (with the reason), *has to be asked again* (what changed). A value somebody may not see reads "Not shown to you", and then the answer of the condition is not told either.
- **Who decides:** the card that is there, with the values this step goes by.
- "Request approval" asks only for what does not stand.

## Unknown never skips
The condition is answered with three values: holds, does not hold, cannot be told. Only "does not hold" skips. Empty, another currency, a linked record that is archived or missing, a total with a line without a price, and a total that cannot be read (above 1,100 lines) all ask, and the card says which. The approver may approve such a step, with a reason.

## What a yes covers
- With a condition: the values the condition reads, as they were shown (own, linked and totals), the condition itself, and what the action also does. Another value of one of them: that step is asked again. A change of anything else: it stands.
- Without a condition, or with "asked again after any change": the whole record with its lines and files, as today.
- **The reader should look here.** This is point 3 of the order, and looser than today's "any change voids everything". It holds only for steps a company writes in the new form; the form and the review say it in one sentence for each step. After every step stands, a field no step reads can still change without a new yes. A company that does not want that ticks the box.
- A yes belongs to one passage of the record. When its stage changes, by whatever action, every yes that was not used is withdrawn: values that come back later do not bring an old yes back.
- Within one stage, a value that changes and changes back while nobody asked again finds its yes: it is what was shown.
- Whoever asks again gives no step of what they ask: a yes of their own is withdrawn by their request and asked of somebody else.
- After the action, as with amounts today (APPROVED-AMOUNT-1): a save of the record or a line that changes what an asked step read is refused, with the action that leads back. A linked record may change; nothing is held on it.
- A record type shared between companies has no named passages, so there every step covers the whole record. The form says so.

## Every refusal, in words
| When | Words |
|---|---|
| Press while a step is missing | today's: this action needs an approval (`MODULE_MOVE_APPROVAL_REQUIRED`) |
| Decide on values that changed | today's: the record changed; ask again (`stale`) |
| Decide a second step | today's, with who can give which step |
| Decide without the right to see a value | "This step goes by something you may not see, so you cannot approve it. You can send it back." |
| Approve what cannot be told, no reason | "This step is asked because {field} cannot be told. Say why it goes through; the reason stays in the history." |
| Older amounts beside new steps | "Say the amount as a condition of a step, not beside the steps." |
| The condition names what is not offered | the words of `conditionProblem` |
| Steps that can never be asked together with their round | "The first step has none before it to be asked with." |

## Once only, and two at once
Request, decision and press hold the record's row, as today. Two people who approve two steps of one round: the second waits, sees the first yes, and writes the next round once (unique index). Two people on one step: one yes, the other reads that it was decided. The press uses up all asked steps or none. Undo: before the press, sending back; after it, the record's own action that leads back, which asks again.

## When the design changes
Every yes and request belongs to the release it was asked under (today's rule, kept). So taking a step off, changing it, or any other go-live never lets a waiting record through: it is asked again under the new design. The form and the review say it before the go-live: "Records that wait for this approval now, or have a yes that was not used, have to be asked for again. None goes through by itself." A number is told only of those this person may see.
**Nobody can decide:** the form and the review name each step whose role nobody holds in a company now ("Nobody in {company} holds “{role}”, so step 2 could not be answered there"). It is a warning, not a refusal, because the role may be given after. The record says it for each request, as today.

## Stored (migration 0484)
- `record_move_approvals.withdrawn_at`: set when a request or an unused yes is replaced or its passage is over; never taken back. The unique index leaves such rows out. Status words stay.
- For a new step, `image_digest` is the digest of what this yes covers; `staged_input.approvalStep` holds the step, its round, the condition in words and the values shown.
- Restated: `request` and `next_step` (withdraw the older request of the same step; a later step need not be the very next number), `decide`, `consume`, `other_step`, `had_part`, `gives_way`, `worklist` and `rows` (a withdrawn one waits for nobody; the time of the yes). Old steps take the old branches.
- A trigger on `record_creation_occurrences`: a named change of stage withdraws that record's unused requests of new steps.
- **Closed:** the part `approvalSteps` waits for a name of its own (`staff open-kinds`), in the worker and in SQL, and its author needs the owner's seat, as approval by amount.

## Rights and companies
The server reads the values under the record's company; a linked record is read in that company or as a shared one. The approver needs the read of every type and field their step goes by. Another company has its own records, requests and yeses, and is told nothing.

## Cost
A list of 10,000 waiting requests stays one statement; the new column is filtered in the partial index. The press reads one record, its linked rows and its totals once. A change of stage costs one index look. Measured in the packet: the list with 10,000 waiting.

## Left out
Steps by condition on the approval of edits. A stand-in for a named absence. A person by name (a role given to one person, as today). A step for a line over its limit together with new steps. Automatic asking again: a person presses it.

## Proof
On "kiln orders", a type the company made, no code names it: the shop when the linked customer's country is not ours; the books when the total is above 10,000, skipped below and asked after a line is added; then the owner. Two people at once; a step taken off while records wait; a second company. By hand in Customize and by the assistant's draft.
Controls: a condition that cannot be told skips; the same person twice; an old yes after a change; an old yes after a change of stage; closed in SQL and in the worker; after the action a value that was read.
