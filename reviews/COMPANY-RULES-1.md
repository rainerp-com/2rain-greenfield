Verdict: REVISE
b111d271e3b619f93dde865a9364c58e31a64f20

DESIGN READ. In the words of the question: **GO WITH CHANGES**. The shape is right: one engine, one press path, fixed steps, no amount from the rule, no authority. The first seven changes concern wrong money, wrong records or customer B, and must be in the note before building. No second design read is needed; the code review checks them.
By reading only. Lines are at BATCH-263 `fb26ee0ff` unless marked S (STEPS-2 `f587ee432`). `gw` = runtime/semantic-operation-gateway.ts, `run` = postgres-provider/linked-step-runner.ts, `mri` = module-runtime-interpreter.ts, `dg` = docgen-capability-executor.ts.

## Changes, in order of weight

### C1. The yes does not yet cover what the rule read
Not running the guest again is right. But the revision alone does not prove that the rule's figures are the ones at the yes. Three holes:
- **Between two reads.** The note reads the inputs, closes, runs the guest, then rehearses. The token's revision comes from a later read (`run` 1076, `revision = a.revision`). Hours are 249 when the rule reads. Bob saves 251 while the guest runs. The token carries Bob's revision, the page says "proposes nothing", and the yes is accepted at 251 hours without a charge.
- **The action's own form.** An action may ask for values and also do steps (surface-runtime.ts 7100-7126). If "Hours used" is asked by the Returned form, the rule sees the stored 240, not the typed 251. The note lists "no answers typed into the action" as a limit, but nothing refuses such a design.
- **Values the press works out.** Existing calculations run again on an action that asks for values (`mri` 6671-6681) and on a field step's save. "Hours used = meter in less meter out" can change inside the press.
Smallest answer: (a) the token's revision is the one of the rule's own read; another revision at the preview means "look again". (b) Refuse at drafting a rule that reads a field its action's form, field step or stamp writes. (c) Put a digest of the rule's inputs in the token and compare it with the stored values after the action's own write, in the rehearsal and at the yes; if it differs, refuse and name the field.
Read rights taken away in between: no harm, the person had already read the values. The steps' rights are asked again at the yes.

### C2. Existing guards look at the action's own list and would not see a rule's steps
The note puts the rule's steps into the compiled list only. These read `transition.linkedSteps` in the design: a step may not do an action that has steps itself (linked-step.ts 522), an approval with steps (404), a posting rule skipped by a step (posting-rule.ts 170), the first move of an opened record (opened-record.ts 121), the reader floors, and the words for the approver (render.ts 3055, 3348).
Example: a job's "Close job" moves its hire to Returned as a linked step. Today that is refused if Returned has steps. With the rule's steps out of sight it is accepted: 300 hours, Returned, no charge, nobody told. The same with a posting rule: a rule's move could skip its journal entry.
Also `#firstMove` (`gw` 3109-3166) reviews and runs an action inside another press, under its locks. A rule there would run under locks, and nobody would have read its answer.
Smallest answer: one function that joins the rule's steps to the action's list, used by every check before the compiler. Refuse in both orders of adding: a rule on an action that is a linked step, a first move, or needs an approval.

### C3. Customer B does change in three places
- **"Already raised".** Today a fixed "make a record" step that raised one before refuses the press (`dg` 967). A general new outcome would let B's press go through and move B's record. Only steps marked as a rule's may use it.
- **The signed-in Builder form** (slice 1) is a new form B's designers can see. "Customer B sees nothing: no field, button, line of text" is then untrue. See C7.
- **The lock on collected records** changes a refusal for everybody. See C4.
The release bytes of B do stay the same if the new parts are optional and the reader number is written only with a rule. The story test for B must use a B that has its own list with "make a record", or it proves nothing.

### C4. The bug with charges on issued invoices is real, exists today without any rule, and is worse than the note says
Verified: the guard looks only at line tables billed by "Bill lines" (docgen-invoiced-guard.ts 60-70), so a record billed by Collect can be edited and archived after Issue.
- Edit: charge 150, issued, changed to 250. The invoice says 150, the record 250, and the rest is never billed (docgen-collect.ts 869-872).
- **Billed twice:** charge 150 collected and issued; somebody archives the charge; the raise button is pressed again. The once-store lets an archived record go (`dg` 933-947), a new charge is made, and Collect sees a new record. The customer pays 300.
Smallest answer: its own small bug fix now, before and apart from this packet: no edit or archive of a collected record while it is on an issued invoice; void first. Tell the owner, because it applies to every customer.

### C5. Reopened with fewer hours, the old charge stays and is billed
251 typed by mistake, Returned, charge raised. Reopened, corrected to 215, Returned again: "proposes nothing", but the draft charge of 150.00 still stands and Collect bills it. The same when the price was corrected.
Smallest answer: when a rule does not propose a "once" step whose record still stands, or the price differs, the page says so before the yes: "A charge of 150.00 from an earlier press still stands. Open it to remove it." Add 251, reopen, 215 to the proofs.

### C6. Empty hours must stop the action, not offer it without the rule
An empty input is one of the ways an evaluation fails (logic-block-binding.ts 97-101). By the note the page then offers the action without the rule. A person at 300 hours leaves the hours empty, chooses "without", and no charge is made, every time.
Smallest answer: an empty required field refuses and names the field. A rule that allows empty declares it, with an example. "Without the rule" stays only for a program that fails.

### C7. Order and power of the real sign-in slice
- **The guest in a worker thread is not enough once somebody outside our team can write code.** The thread shares the process, so code that escapes the engine can read the logins. For calculations we write ourselves, with no real customer, today's way is acceptable. Slice 1 opens code writing in the real sign-in, five slices before the separate process.
- **It is a wider power that the note does not say.** "Nothing else on the stop list is met: no new permission" is true for the name only. The two lists (customization-service.ts 551, migration 0235) today keep code out. Admitting `saveLogicBlock` whole also admits calculations that set prices on every save and guards that block saves; the owner decided about rules only. 0235 also asks for an exact shape per kind; the note gives none.
- Running already works in the real sign-in by the code; only writing and approving are missing, and the parts the example needs cannot be made there either. So slice 1 does not bring the example nearer.
Smallest answer: let us put the rule in A's design while the press is built, and prove on the staff server that it RUNS. Then the separate process. Then signed-in writing, admitting only a block that proposes and neither sets nor guards. The gate must be a refusal at start or at admission, not a sentence. The charter says "first" in point 9 and "last" under Order; the orchestrator should record this choice.

### C8. A step that is not proposed must ask for nothing
Today every listed step needs its link, its right and its revision, or there is no token (`run` 1096-1122); the precedent `notMoved` asks the right too. At 249 hours a hire without a loader, or a person who may not move loaders, could not press Returned, though nothing was proposed. `notProposed` should hold the step only: no link, right, revision or lock. At 251 hours all are asked.

### C9. First version: two kinds only, and not on an action that posts
The example and the proofs need "move" and "make a record once". Leave setting a field, draft invoice lines and the slip for later, and record it, because the charter lists them. Then STEPS-2 is not needed.
Reason besides size: a rule could set "Rate class" first, an existing calculation reprices, and the action's own steps bill and issue it. Or it bills onto the draft that the action's own step then issues. "It cannot post" stays true in letter only. Refuse a rule on an action whose list or own record posts.

### C10. Two things that would break the build
- **The release check** presses every action with steps on a made-up record and demands that nothing is ready (release-verification-service.ts 3283-3325). A rule that proposes nothing there gives a token, and A's release is refused. In verification, treat all steps as proposed and do not run the guest, as calculations do (`mri` 6650).
- **Rules stored in `logicBlocks` with `uses`** are picked up by every save of the hire (logic-block-binding.ts 62-79), under its lock, and an empty "Hours used" would block the save. Keep a rule out of that function, and let one block either calculate or propose.

### C11. Yes or no per step is better than a list of keys
Same power, existing output type and form, existing check. Forged, repeated or unknown keys and "too many" cannot exist. The platform still makes the charter's "short list" from the answers, in the stored order. "It can later carry values" is not a reason now.

### C12. Time, memory and fairness while a person waits
The review runs inside the page's read snapshot (app-server.ts 1391), and `prepareMoveReview` uses a second connection (serving-gateways.ts 938-943). So one of 6 connections (pilot-composition-root.ts 122) can be held for the 5 s queue plus two guest runs per rule. "Holds no connection" is not true. End the page's reads before the guest runs. Rules also share the 2 places per customer with calculations on saves: two slow rules make other people's saves answer "busy". Give rules their own places, and one time limit for all rules of a press. Memory is bounded (8 at once). In slice 6 "reused child process" needs a fresh engine per run, and a test that customer A's leftovers are not seen by B.

## The eight questions, short
1. **Example.** 249 and 250: nothing. 251: loader moved, one charge, and Collect bills 1 x 150.00 = 150.00 once (except C4). All blocks exist; the story must set these up:
   - Quantity: the hire needs its own field holding 1. A button cannot copy a constant, and copying the hours gives 37,650.00.
   - Stage: Extra charge needs stages, and Collect must name its first one as billable.
   - Date: required, and inside the invoice's period. An empty or later date is left out; at most the page says "Nothing new to collect".
   - Currency: the same as the invoice's, or it is left out the same way. Tax: a taxed invoice needs a tax code for the charge, which is A's decision and not ours.
   - A loader brought back with the booking's own Return button never meets the rule. Tell the owner.
2. **Authority.** The list is signed by the server: a person cannot add, drop or repeat a step. Workflow, API, import, assistant and system are refused (`gw` 1441, 1881; `run` 1172); the one other way in is the first move of an opened record (C2). Board cards lead to the record page (board.ts 383). I found no offline press. So adding a rule stops A's own workflows that press this action: say it to the approver. Say also which other actions lead to the same stage, because the rule does not run there.
3. Fixed at the yes: C1. Header totals raise the revision (`mri` 6138), so they are covered.
4. Nobody else affected: C3, C4. No wish of one customer is in shared code.
5. Sandbox: C7, C12.
6. Stop-and-ask: nothing unattended, no posting without a yes, no tax in code. Slice 1 is a wider power and is not said. The network question for the assistant is said; add that A's record type names, field names and example text go to the AI provider.
7. Smallest version: bug fix (C4); then rule, removal, press, B's proof and a staff server run; then separate process; then signed-in writing with the assistant. The wider "undo words" are not needed for the proofs.
8. **Proof table.** Controls that stay green or prove another thing:
   - "Remove budget": the 1 s watchdog still stops the loop. Assert the reason, as `logic-block-endless-loop` does.
   - "Output limit": the check of the declared outputs refuses first. Falls away with C11.
   - "Give each send a new key": stage, revision and once-store still give one charge. Assert that the second answer equals the first.
   - "Skip the step's own permission": it is asked at the review and at the yes. Two tests: no right at all, and right taken away in between.
   - "Another customer's record": the control named does not remove the tenant wall. Point at the existing tenant control, and test the legal entity apart.
   - Missing: two rules on one action in the shown order; a move undone after somebody used the loader again; the rule running on the staff server; C1, C2, C5, C6.
9. **Clashes.** 0272 is taken by LEDGER-ENTRIES-1. STEPS-2's reader must first move above 192, so this one is 194 or higher. The line numbers are STEPS-2's; 263's runner has changed (kept steps, exchanged units, opened records) and new outcomes go into its catalogue. LEDGER-ENTRIES-1 will lock what a list's steps name: only proposed steps should count. With C9 no list has both.

## The texts for the plan and ADR-0073
- 10.4 says "Exception (owner, 2026-12-23): a pure calculation or a company rule". The owner decided about rules that day, not calculations. Split it: cite SANDBOXED-LOGIC-1/2 for calculations.
- Add what the owner did decide: one customer's app only; steps from the platform's closed list; only when a person presses; under that person's rights; and the full sentence "no tenant scripts with posting or approval authority".
- 10.6: yes, calculations that store a value need their own sentence. The text allows only "non-persisted display values", so today's code goes against it. Do not hide that in this packet; the orchestrator should rule on it.
- 5.14 is fine. ADR-0073 "holds no login" should add "and cannot read another process's logins".

## Not verified
Nothing was run. Engine escape is an assumption, not shown. I did not check whether our own setup route can put a rule into a signed-in company, nor every caller of the example check on updates, nor a joined tree of 263 and STEPS-2.
