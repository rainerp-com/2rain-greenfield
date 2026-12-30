# FIT-FLOW: stages, actions, rules, approvals, automations and notices

**For the owner.**
A company that has added nothing meets little of this. Its application has one record with stages, the journal draft, no approval, no automation and no notice. The trouble starts on the day a small company makes its first record, or takes the ready-made set.

What a small business meets that it should not:
- **Every step is asked twice.** "Finish", then "Confirm Finish", also where nothing happens but a change of status.
- **There is no way back.** Whoever presses "Close" by mistake can only go back if somebody thought of a way back when the stages were made.
- **Stages for a team.** The six basic steps of "Buy, stock and sell goods" bring 9 kinds of record with 39 stages and 20 actions.
- **"Cancelled" stands on every order as the last step still to come**, as if each order had to end there.
- **A person alone can lock themself out.** Add an approval with the answer that is filled in already, ask for it, and the page says "No requests are waiting for your decision". Nobody can say yes. The ready-made set has a step that does just that.

What the biggest one lacks: automations cannot be switched on at all in the real sign-in. Any change that goes live makes every waiting approval worthless, and the approver only learns it on pressing Approve. No stage can be renamed or taken away later.

What I propose: a plain change of status happens at the first press and shows "Take back" beside it. Money, stock, bookings and anything that leaves the company are still read and confirmed. An approval is offered when a second person starts work, never before. A person alone can always answer their own.

**One example.** Ana cleans houses alone and keeps "Visits": planned, done.
1. Today "Done" takes two presses and cannot be undone.
2. Then it takes one press, and the page says "Done. Take back".
3. In spring Ana takes on Ben. The system asks once: "Should somebody say yes before a visit is cancelled?" Ana says no and is not asked again.
4. A year later, with ten people, Ana adds it under "Add a part": for which action, and who says yes.
5. The old visits stay as they are, and nobody is asked about them.

What stays as strict as today: who may do what, and that nothing happens twice.

## How this was found
Main `412a72fd20`. `RAN` = seen in the running application or counted by a script; `READ` = in the code; `NOT CHECKED` = said so.
The runs, on PostgreSQL 16 and Node 22.22.2, by scripts outside the repository:
- **Run 1**: the real sign-in, an empty company, its owner alone: first page, lists, Customize.
- **Run 2**: the same owner makes "Quotes", adds an approval, asks, and looks for the answer.
- **Run 3**: the local program: a made-up type "Kettles" gets stages after a record exists, then is rolled back.
- **Run 4**: "Kettles" with an approval that the asker may answer; then an unrelated change goes live while one waits.
- **Count 1**: the shipped design. **Count 2**: the ready-made set, step by step, in memory.

## 1. The core
The core is: press an action on a record, the server checks right, stage and version, the change is kept in the history.

| What is asked today | Truly needed? | Where |
|---|---|---|
| A second press for every action of a company's own | only where there is something to read | `packages/customization/src/apply/lifecycle.ts:394`, `:843` |
| At least two stages and one action, a first stage, from and to for each action | yes, once a company wants stages | `packages/customization/src/patch.ts:300` and on |
| A meaning for each stage (neutral, in progress, success, attention, blocked) | no, "neutral" is filled in | `customize-screen.ts:4146` |
| A tick for each action: does it cancel the record | yes: it lets go of held stock. It could be asked only once something is held | `customize-screen.ts:4080` |
| Who may do it | no: the right is made by itself and the owner has it | `lifecycle.ts:380` and on |

A record type without stages has none of this (Run 3): no status, no strip, no action but edit and archive. So stages are a part already. What does not fit is what comes along with them.

Checks that are the core and never go away: the right, the stage it starts from, the version of the record, one press done once, the history, one company only.

## 2. The parts
The core and 13 parts. "Fits also" is a made-up business that is none of A to H.

| Part | Needs first | Not beside | Fits also |
|---|---|---|---|
| Stages of your own | core | | a choir: piece "learning", "ready" |
| A check when saving | core | | a kennel: a dog needs a vaccination date |
| An action waits for something | stages | | a pottery: fire only when all is glazed |
| Others may not take more than there is | core, a total | | a theatre: seats of a show |
| What cannot end yet, what is no longer offered | core | | a school: a course with pupils |
| Changing a link after saving | core | | a vet: another owner of the animal |
| Somebody else says yes | stages, a second person | | a parish: spending |
| Who says yes goes by the amount | somebody else says yes | one named approver on the same action | a festival: above 1,000.00 |
| One press does more | stages | an approval that also collects values | a printer: "Printed" frees the press |
| A record that goes with another | stages, a button that makes it | | a beekeeper: a check after each move |
| Taking an action back | stages | | everybody |
| Being told | a saved list, a link to a person | | a rowing club: "your boat is due" |
| Automations | core | | an archive: ask again after a year |

"Another stage or action later" and "where it can still be edited" are kept inside stages: nobody wants them without.

## 3. What each part shows
Every place with its line stands in `FLOW.json`. What is kept away well, and how:
- "Record approvals" in the account menu, the Notices number and "Live workflows" exist only once the design holds one (`apps/web/src/surface-runtime.ts:23087`, `:23347`; `customize-screen.ts:3541`). RAN: none of them in an empty company.
- The lists "Approvals that wait" and "What your workflows did" are offered only once there is an approval or a workflow (READ).
- In Customize most forms appear only when a record type has what they need. That spares A, and buries B: 45 forms in an empty company, 61 after one record type with three stages (RAN, `grep -o '<form' | wc -l` on both pages gives the same as the parser).

## 4. The leaks: 10, worst first
| # | Leak | Who meets it, how often | Proof |
|---|---|---|---|
| 1 | Every own action needs a second press. Count 2: 10 of 10 plain actions after six steps, 23 of 23 after all 28 | B and every person of theirs, many times a day | RAN: Count 2 and Run 3 |
| 2 | A person alone who takes "Anyone who may approve it" (filled in already) can never answer. `db/migrations/0300_approve_by_amount.sql:83`: without a named approver the asker is refused, the owner too | A or B on the first approval; it blocks the work | RAN: Run 2, neither Approve nor Decline is offered; READ: the SQL |
| 3 | No way back after a wrong press, unless a contrary action was made before. An open order cannot become a draft again; the set's own cure is leak 2 (`trade-steps.ts:205`, an approval without a named approver) | B weekly | RAN: Run 3 (after "Finish" no action is left), Count 2 |
| 4 | All stages stand as steps in one row. "Cancelled" is "4 Upcoming", and on a finished record the first stage reads "Upcoming" too, because nothing is ever marked complete (`lifecycle.ts:982-987`) | everybody, on every record | RAN: Runs 2 and 3; READ |
| 5 | The ready-made set makes stages for a team: 9 lifecycles, 39 stages, 20 actions after six steps; 17, 73 and 41 after all. A receipt is "made ready" before it is received | B, daily. Shipping one order is 9 presses, receiving 4 (counted in `test/postgres/starter-install.test.ts`, "Buy" to "ship") | RAN: Count 2; READ: the presses |
| 6 | "Approval of a move" stands in Customize of an empty company and offers only the two moves of the journal draft | A, each time they open Customize | RAN: Run 1; READ `component-registry.ts:5968` |
| 7 | One record type with stages adds 16 forms to Customize, among them "What Kettles moves mean" and "When a stage is late" | B, on the day of the first own record | RAN: Run 4 |
| 8 | The form for stages has 65 boxes and 8 lists of choices at once: 8 stages, 12 actions, a tick for cancelling on each | A and B on their first own record | RAN: counted in the page |
| 9 | Each action makes a right of its own, and the role form names it "Open", "Close", "Cancel" without the record. 124 rights stand there in an empty company, 137 after one record type | B at the first helper | RAN: Runs 1 and 2 |
| 10 | "Record approvals" stands in everybody's menu once one approval exists, also for a driver who may answer nothing | every person of E, F, G | READ `surface-runtime.ts:23087`, `:23179` |

Two plain faults found on the way: the word "null" is printed under "Requested by" in the approval block of a record (RAN, Runs 2 and 4); and to be asked and answer yourself, where that is allowed, takes 7 presses and a typed reason for one change of status (RAN, Run 4).

Not a leak but a cost: the 12 kinds of change of this lane fill 37,468 of the 282,344 letters of the drafting guide when all kinds are sent (RAN). Handed to ASSIST.

## 5. What stays guarded when it is not seen
- **Never hidden**: what a press does to money, stock, a booking, a paper, another record, or somebody outside. That stays the step "read it and say yes".
- **Told although the part is not there**: a record held by another one, a waiting request, a rule that refuses. The refusal names what stops it. Today it does.
- **Where hiding would harm**: a plain action that a rule, a linked step, an automation or an approval hangs on is not plain. If one press were kept there, stock or money could move unread. So "plain" is worked out from the whole design at each go-live, never ticked by a person.
- **An approval that ends must say so.** Today a request that is void after a go-live still stands as "Pending" with an Approve button (RAN, Run 4); pressing it gives the reason. Nothing wrong gets through, but people wait for nothing.
- **Taking an approval off** while something waits removes the request from the record without a word (said in `test/postgres/owner-clicks-approval-people.test.ts`, READ).

## 6. Adding it later, and taking it off
| Part | Records from before | One way? | Easy and safe would be |
|---|---|---|---|
| Stages | all stand in the first stage; a record finished long ago reads "New" (RAN) | **yes**: no stage or action is renamed, moved or removed (`lifecycle.ts:59`); a second set is refused (RAN). Rolling back works for the latest change only and hides the status (RAN) | ask at the go-live "where do the 312 records from before stand?" by one condition; allow another name; let a stage "end" (no new record enters, old ones keep it) |
| A check when saving | old records are left alone (`validation-draft.ts:489`) | **yes** in the form: the same rule is refused a second time, and no form takes one off (READ) | say how many old records break it; take off and change |
| An action waits | nothing asked of the past | adding is easy; no form that takes one off was found (READ) | the same |
| Limit, kept, no longer offered, link later | count at once | no, taken off in the same form | list what is over already |
| An approval | nobody is asked about old records | no. The right is retired, not deleted | tell whoever waits; keep the history readable |
| One press does more, a record that follows | from the next press; NOT CHECKED whether old records get a follower | no | offer once: "make them for the 40 open ones?" |
| Taking back | NOT CHECKED for presses from before | no | |
| Being told | worked out when a person looks, so old records count | no | |
| Automations | never run for what is past already | no; the page says why one rests | |

**H, year by year.** B: stages for orders. E: approvals above an amount. G: automations. Selling the rental side: its stages, actions and rights cannot be taken away one by one. Whether a whole record type can be put away belongs to RECORDS (NOT CHECKED here).

## 7. The top end
| Limit | Number | Where |
|---|---|---|
| Stages and actions of a record type, for ever, as none can be removed | 12 and 24 | `canonical-model/src/line-rows.ts:18`, `customization/src/patch.ts:192` |
| Steps in one press (with a company rule) | 10 (4) | `linked-step.ts:128`, `logic-block.ts:180` |
| Things one action can wait for | 4 | `move-condition.ts:107` |
| Approval steps, by amount only | 3 | `schemas.ts:824` |
| Limits compared by line | 4 | `approval-lines.ts:35` |
| Reasons a record is kept; links that may stay | 4; 40 | `kept-records.ts:40-41` |
| Records that follow one another | 3 | `record-follower.ts:32` |
| Notices for one person | 2,000 | `notice-source.ts:30` |
| Automations started per hour, all companies of the customer together; one automation; running; open | 600; 120; 200; 10,000 | `db/migrations/0067_workflow_start_limits.sql:4-8` |
| Automations that start each other | 3 deep | `workflow-consumer.ts:38` |

Missing for G:
- **Automations in the real sign-in.** The kind can never be opened there, not even by the installer (`staff-review-kinds.ts:44-50`). G cannot have them today.
- **Approvals that outlive a go-live.** A request is tied to the exact release (`0399_engine_rows.sql:162`). A company of 400 that changes one field on any record loses every yes that waits (RAN, Run 4, with a new text field).
- A stand-in for an approver who is away: none found (READ).
- Approval of a file, a price list or a role in the same way as of a record: not found, NOT CHECKED further.

## 8. People: who of a company of 40 needs it
| Part | Needs it | Can the others be spared it today? |
|---|---|---|
| Actions of a stage | whoever has the right | yes, the button is not there without the right |
| The strip of stages | an office worker | no: a driver sees all stages, also those that others handle |
| Approval | 2 to 5 who decide, 10 to 15 who ask | mostly: no buttons without the right (test `owner-clicks-approval-people`); the menu entry shows to all (leak 10) |
| Rules, limits, kept | nobody reads them; everybody meets the refusal | yes |
| Being told | the person named by the record | yes: nobody is told of somebody else's |
| Automations | one or two who build them | yes |

## 9. The table
| Part | A | B | C | D | E | F | G | H |
|---|---|---|---|---|---|---|---|---|
| Core | needs | needs | needs | needs | needs | needs | needs | needs |
| Stages of your own | later | later | needs | needs | needs | needs | needs | needs |
| A check when saving | never | later | later | later | needs | needs | needs | later |
| An action waits | never | never | later | needs | needs | needs | needs | later |
| Not more than there is | never | never | never | later | needs | later | needs | later |
| Cannot end yet | never | never | later | needs | later | later | needs | later |
| Link changed later | never | later | later | later | later | later | needs | later |
| Somebody else says yes | never | never | later | only some people | only some people | only some people | only some people | later |
| Yes by amount | never | never | never | never | only some people | later | only some people | later |
| One press does more | never | later | needs | needs | later | needs | needs | later |
| A record that follows | never | never | later | later | never | later | needs | later |
| Taking back | never | later | later | later | later | later | needs | later |
| Being told | never | never | later | only some people | only some people | only some people | only some people | later |
| Automations | never | never | never | later | later | later | missing | later |

"Taking back" is the added part of today: a button that undoes all that one press made. Taking back a plain change of status moves into the core (section 10).

## 10. The proposal, exactly

### The core changes in three ways
1. **Plain or read.** At each go-live the compiler marks every action. *Plain*: it changes the stage and nothing else in the whole design hangs on it: no step, follower, approval, rule that warns, held stock, posting, number, paper, booking, clock, automation or outside link, and it does not cancel. Everything else is *read*, as today. Unknown counts as *read*. The place exists: `packages/compiler/src/reversibility.ts:482` already works out for each action whether a contrary one exists and how far it reaches; it is widened, not doubled. Pressed by the assistant, an AI employee or an automation, an action is always *read*.
2. **Take back is the core's.** After a plain press the page says "Done. Take back." It puts the record back into the stage it came from, with the same right, as a second line in the history, as long as the record has not changed since. No contrary action has to be made for it.
3. **Stages have an order and an end.** The strip shows the way (New, Open, Done). Stages that end a record badly (reached by an action marked as cancelling, or marked "blocked") stand beside it and appear only when the record is there. Stages passed are ticked.

### Each part
| Part | Declared in | Appears when added | Without it the engine | Added later | First five minutes | Test "not added, not there", on a made-up company |
|---|---|---|---|---|---|---|
| Stages | the record type's stages (`declareLifecycle`) | status, strip, actions, their rights | saves, edits and archives | one question: where the old records stand | "What happens to a visit?" Three empty rows: planned, done, more | A kennel's "Dogs" without stages has no status column, no strip, no form and no right about stages |
| Check when saving | `addValidation` | the refusal, on the field | saves | says how many old ones break it | picks a field on the form itself: "must be filled in" | A choir without a check has no such form open and no rule in its release |
| Action waits | `guardMove` | the reason beside the button | presses | nothing to do | on the action: "only when ..." | A pottery's "Fire" shows no reason and its Customize names no rule |
| Not more than there is | `declareTakenLimit` | the refusal | takes | lists what is over | on the total: "never above ..." | A theatre with a total and no limit sells on, and no page names a limit |
| Cannot end, no longer offered | `declareKeptWhile`, `declareKeptLinks` | the refusal, naming the other record | archives by the core's own checks | counts at once | on the refusal itself | A school without it is offered neither rule nor sentence |
| Link later | `declareLinkLater` | "Change" beside the link | the link stays as chosen | at once | on the link: "may this change?" | A vet's saved link has no "Change" |
| Somebody else says yes | `requireApproval` | the block on the record, the menu entry for those who ask or decide, the right, the list | presses | old records are left alone | which action, and who. No box "may the asker decide": alone, the owner can | In a parish of one owner no page, right, word or menu entry says "approve" |
| By amount | the same, widened | the steps on the record | one yes | what waits is asked again | from which amount, and who | A festival with a plain approval reads no amount and no "step" |
| One press does more | `addLinkedStep` | the words on the page that is read | the action alone | from the next press | on the action: "and also ..." | A printer's "Printed" is plain and asks nothing |
| A record that follows | `declareFollower` | the second record, by itself | makes none | offers it for the open ones | on the button that makes it: "always" | A beekeeper's move makes no check |
| Take back all that a press made | `declareDocumentGeneration` with `takeBack` | one button with a reason | takes back plain presses only | from then on | on the action's row menu | A baker's record has "Take back" after a plain press and no such button |
| Being told | words on a saved view | the number on every page, the list | tells nobody | at once | on the list: "tell the person named" | A rowing club has no "Notices" on any page |
| Automations | `saveWorkflow` | the list of what they did, what waits for an answer | runs nothing | never for the past | says in words what should happen, reads three examples | An archive's release holds no workflow, and no list or menu entry names one |

### What the engine needs
- The mark *plain or read* and *take back*, in the general lifecycle writer: one place for every record type.
- `move_approval_qualifies` lets the owner alone answer also without a named approver, by the rule that stands for named ones since 0222: nobody else could, recorded as "nobody else checked it", and an unused yes ends when a second person can. This is widening one function.
- A waiting request survives a go-live when nothing it covers changed: compare the meaning of the record type, the action and the approval, not the number of the release. Until then: close it and tell the asker.
- A stage or rule can be given another name and can end.

### What the screens need
- The strip as above. "Pending" becomes "No longer counts" as soon as it is so.
- "Record approvals" only for a person who may ask or decide.
- A part of an action is offered on the action (its row menu: "Only when ...", "Somebody says yes ...", "And also ..."), not as 16 forms on one page.
- A right is named with its record: "Open (Quotes)".

### What one shared mechanism must be able to do
`packet/BOOKS-PARTS-1` has a beginning: a part names its acts, lists and pages, what it needs and what stays when it is taken off (`engine-parts.ts` there). For this lane that is not enough. It must also:
1. Hold a part that is a **property of something** (an approval on one action of one record type), many times over, not only a button or list on a page.
2. Offer by a **fact of the company**: a second person has signed in; the third record was cancelled by hand; two people changed the same record. Once, and remember the no.
3. Know what **hangs on** a thing in the whole design, so that "plain" is worked out again whenever any part comes or goes.
4. Show something by **company and person**: there for the approver, not for the driver.
5. Say, before a part goes, what waits because of it and what becomes of that.
6. Give back what the engine did before, exactly, when the last part goes.

**The hardest case.** Business H, alone, sells goods. "Open" holds stock. A second person starts, and H adds "somebody says yes" to "Open". Three orders wait. H adds "one press does more" to the same action. The second person leaves. H takes the approval off. At every one of these five moments the mechanism must say: is the action plain or read, does it hold stock before or after the yes, what becomes of the three orders, and who can answer now. No order may be stuck, opened twice, or hold stock twice.

### Widened, not new
Only existing kinds of change are widened: `declareLifecycle`, `extendLifecycle`, `requireApproval`, `addValidation`, `guardMove`. "Take back" of a plain press is no new block: it is the contrary press the compiler already looks for. No new block is asked for.

### The order: three changes that take most away for the least work
| | Change | Takes away | What could go wrong |
|---|---|---|---|
| 1 | The owner alone may answer; the approval is not offered while there is one person | leaks 2 and 6, and the trap of the ready-made set | Rights: a second person must end the exception at once, also for a yes not used yet. The rule and its tests exist for named approvers |
| 2 | The strip: endings beside the way, passed stages ticked, rights named with their record | leaks 4 and 9 | Nothing is stored differently. Only the words on the page and in the release change |
| 3 | Plain actions at one press, with Take back | leaks 1 and 3 | Stock and money, if an action is wrongly called plain. So unknown is read, the mark is worked out from the whole design, and one test puts every step of the step catalogue behind an action and expects "read". A press that is taken back must not wake an automation twice |

After that: other names and endings for stages, requests that survive a go-live, Customize on the action itself.

## 11. On their way (open branches since 28 December)
- `APPROVAL-STEPS-1` (built, not on main): one to five approval steps by any condition; a part, closed until opened; "the sole owner as today", so leak 2 stays; what waits is asked again after a go-live, said beforehand.
- `CLOSE-LIST-1` (code final): "ready before", a list that must be empty before a press; a part, closed in the real sign-in.
- `MENU-COUNT-1` (code final): a number beside a menu entry; one setting on an entry, so a part.
- `ASK-PERSON-1` and `AI-SEND-1` (built): a question or message in one person's list; parts a company places; closed in the real sign-in.
- `BOOKS-PARTS-1` (code final): the first mechanism for parts, for the books; "until it is opened a new company has none of the 24 acts".

## Questions only the owner can answer
1. **May a plain change of status happen at the first press, with "Take back"?** The rule today is that every action of a company is read and confirmed. I recommend yes, only where nothing else hangs on it, and never for the assistant or an automation.
2. **May an owner who works alone say yes to their own request, also where no approver is named?** You allowed it on 20 December for changes to the application, and it stands for named approvers. I recommend yes, with the sentence "nobody else checked it" kept on the record.
3. **May automations be opened in the real sign-in?** They are on the list of what is never opened, by your decision of 23 December. The biggest customer cannot do without them. I recommend yes for those that only propose and wait for a person's yes, after a review of their own.
4. **Should a waiting approval live on when a change goes live that has nothing to do with it?** Today it ends. I recommend yes, when the record type, the action and the approval are the same as they were.

## Handed over
- **TRADE**: "Mark ready" on receipts and the slip and return beside each order. "Ready" is where lines are counted (`linked-document-draft.ts:927` and on), so it cannot simply go.
- **PEOPLE**: preview, save, send, Decisions and passkey for a person alone; the 124 rights.
- **BOOKS**: the journal draft with its stages in a company without books.
- **ASSIST**: the length of the drafting guide; whether it warns a person alone about an approval.
- **SCREENS**: 45 and 61 forms on one page.

## Not checked
Whether the assistant's draft names an approver for a person alone; whether old records get a follower; whether "take back" reaches presses from before; how the stages of a line behave in the strip; speed; a second person leaving while a request waits (read in 0236, not run).
