# COMPANY-RULES-1 — design note

Status: design only, 2026-12-23, for one independent design read. Read at `packet/BATCH-263` (`fb26ee0ff4`, "B") and `packet/STEPS-2` (`0b08d08de4`, "S", not joined). Line numbers are S unless marked B. "Inferred" means not proved by a file or a run. No test was run. Paths: `cm` = `packages/canonical-model/src`, `pp` = `packages/postgres-provider/src`, `cu` = `packages/customization/src`, `rt` = `packages/runtime/src`.

## 1. What a customer gets

A customer describes something unusual, the assistant writes a small rule with examples, and a person approves it. When someone presses the action it belongs to, the rule picks which prepared steps apply, the person reads them with their figures, and says yes or no. Only that customer's app has the rule.

**The example.** Customer A already has, as its own customizations: a Hire with "Hours used" and "Cleaning price" (USD 150.00); a record type "Extra charge" with a button "Raise cleaning charge" that copies customer, date, quantity, price and currency from the hire, once per hire; and a loader move "Needs service". The rule sits on the hire's action "Returned" and says: more than 250 hours, propose both steps.

| Hours typed on the hire | The person reads after pressing Returned                                                  | After the yes                                     |
| ----------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------- |
| 249, and 250            | "Cleaning rule (hours used 250): proposes nothing"                                        | Hire Returned. No charge. The loader is not moved |
| 251                     | "Cleaning rule (hours used 251): moves Loader 7 to Needs service; raises a charge 150.00" | Hire Returned, loader moved, one charge of 150.00 |

The charge is a draft record. A person puts it on the customer's draft invoice with the existing Collect button (`pp/docgen-collect.ts:78`) and issues it. Customer B sees nothing: no field, button, line of text or setting.

## 2. What exists, and what is missing

**Reused as it is.** Calculation block: definition, typed ports, limits, uses (`cm/logic-block.ts:23,122,149,232`). Engine: QuickJS in a worker thread with an empty environment, 128 budget ticks, a 1 s watchdog, two runs compared, at most 2 at once per tenant (`pp/logic-block-runtime.ts:35,57,193,251,343`). Checks at drafting and approval in a separate process (`pp/logic-block-verification.ts:59,125`). All examples at release admission (B `pp/composed-application-runtime.ts:2321`). The press: closed step catalogue (`cm/step-catalog.ts:97`), steps on an action (`cm/linked-step.ts:136`), review, rehearsal and token (`rt/semantic-operation-gateway.ts:1768,3093`), one transaction (`:2644`), locks (`pp/module-runtime-interpreter.ts:3640`). Raise a record once per source (`pp/docgen-capability-executor.ts:399,900`).

**Missing.** (a) A result that proposes steps. (b) A step that may be left out of one press: today the reviewed list must equal the compiled list (`pp/linked-step-runner.ts:1017`). (c) "Already raised" as an answer: today it is a refusal, so a hire reopened and returned again would be blocked. (d) Any change that removes a calculation block: none was found. (e) Authoring in the real sign-in (section 8). (f) A refusal to change a charge already on an issued invoice (section 4, undo). No second engine and no second press path are needed.

## 3. The result: a proposed step

One new output port type, `steps`: a list of keys, at most 6, each at most once. In the example the rule returns `["needsService", "cleaning"]` or `[]`. **It returns keys and nothing else.**

- **Binding.** The block's `uses` entry gains `proposes`: the action (a transition of that record type) and, per key, one ordinary step in the shape of `LinkedStepDefinition` (link, operation). The compiler puts these steps into the action's compiled list, marked `proposedBy: {rule, key}`. So the approved design fixes the operation, link, order and record. The rule cannot name a record, a customer, a legal entity, an operation or an amount.
- **Where charter and code differ.** Charter point 2 says a step carries "its input". Today the platform builds each step's input from the stored record (`rt/step-actions.ts:116`), and STEPS-2 forbids an amount in a step. The smallest honest way is to keep that: USD 150 is a stored amount on the hire, typed or set by an existing calculation, and visible before the press. Amounts given by the rule are a later packet.
- **The closed list** is a `proposable` mark in `STEP_CATALOG`: platform code, changed only by a reviewed platform change, held by an architecture test.

| Charter point 6                 | Existing operation                                 | First version                                                                            |
| ------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| Change a field                  | `setField`: date, yes/no, choice, text             | Yes, once STEPS-2 is joined. Never an amount, quantity, tax code or account (`:537-648`) |
| Move a record to another stage  | `move`, on a linked record                         | Yes                                                                                      |
| Make a draft record             | `makeRecord`                                       | Yes, only with "once per record"                                                         |
| Make a draft invoice line       | `billLines`; or a raised charge and Collect        | Yes; the invoice stays a draft                                                           |
| Take stock, the existing action | `makeSlip`; `takeStock` posts (`step-catalog:157`) | The slip only, left Ready. Taking it stays the person's own press                        |

- **Never proposable:** `takeStock`, `issueBill`, `handOver`, `return`, the clock. The charter lists "take stock" and also says posting stays the person's own step; `takeStock` posts, so the second sentence wins.
- **Limits.** 6 steps for the whole action, fixed and proposed together (4 until STEPS-2 joins); 8 uses per rule; the block's existing size limits. Every possible subset must pass `stepListProblem` (`cm/linked-step.ts:1037`), checked at drafting. `whenRefused: goOn` is not allowed on a proposed step.
- **What it reads.** Only the declared stored fields of the pressed record, at most 24, under the pressing person's own read right. A field that person may not read refuses the action in words. No linked records, no answers typed into the action, no lists. **Whose rights:** the pressing person's, per step, in that record's own company, as now (`step-catalog.ts:60`).

## 4. The press

1. **Review.** `prepareMoveReview` checks the person, then reads the hire's revision and the rule's inputs in one read and closes it. **Then the guest runs**, before the rehearsal: this work holds no transaction, connection or lock. The page's own read-only snapshot may still be open; it holds no row lock (inferred).
2. A step not proposed is written into the reviewed list as `notProposed`, following the `notMoved` precedent (`cm/linked-step.ts:233`), and the page says so. The proposed steps are rehearsed and undone, so the page shows real drafts and figures.
3. **The yes.** The token binds the release, person, record, revision, input and full list (`gateway:1144,1356`). **The guest does not run again**, so no guest code runs under this path's locks. The platform locks, compares revisions (`pp/module-runtime-interpreter.ts:3705`), checks each right and compares each draft with the one shown. Same approved program, same revision and same inputs give the same proposal.

- **A figure changed in between:** the revision or draft differs, nothing happens, and the person is told to look again. **Same press twice:** the press and each step have their own request key (`rt/step-actions.ts:91`); the second returns the first result. **Two people at once:** the same lock order; one wins, the other is told it changed.
- **Returned again after a reopening:** the review says "charge already raised" and adds none. This needs a new `already` outcome for `makeRecord`, read from the once-store.
- **All or nothing:** one transaction. A step that is refused stops everything; the sentence names the step and what to do.
- **The rule fails** (never ends, returns too much, gives two answers): the page says "The rule could not be worked out, so its steps will not happen" and offers the action without them. The person decides, and the record keeps that it was skipped. "Too many calculations right now" only offers trying again. Skipping silently is never possible. An action that needs an approval cannot carry a rule in the first version: the approval would have to cover the proposal.
- **Undo.** No button undoes a whole list today; the page lists what was posted and how to undo each (`apps/web/src/surface-composition.ts:8347`). Extend that list to proposed moves and drafts, last one first, each through its own button. For a charge on an issued invoice no refusal was found: the existing lock covers only rows of a line table that Bill lines put on an invoice (`pp/docgen-invoiced-guard.ts`). Slice 5 adds the same lock to collected records, naming the invoice.

Existing calculations are different: they run inside a record's write, holding its row lock (`pp/module-runtime-interpreter.ts:6488`), bounded by the same limits. This packet leaves that alone.

## 5. What people read, and when the examples run

- **Approver** (extends `cu/logic-block-review.ts:60`): the rule in plain words; the record type and action; "It can ask for these steps and no others", in running order beside the action's fixed steps; the fields it reads; each example as a sentence ("251 hours: moves the loader to Needs service, raises a cleaning charge"); the code; and "It cannot post, issue, approve or act by itself". The price is a field, so examples show steps; the USD 150 is proved by a story test. At least one example must propose nothing, and each key must appear in at least one.
- **The person who presses:** the rule's name, the values it read, each step with its figures, and what it did not propose.
- **Examples run** at drafting, at approval and at every release admission, all with existing functions. A platform update is admitted the same way, so a failing rule stops it and is named (inferred from the callers, B `pp/customization-service.ts:4865,5402,5512`; slice 4 proves it).

## 6. One app only

- **Storage.** In `logicBlocks`, an optional part of that tenant's own release definition. The server reads it by tenant, environment and release, and checks its digest (B `pp/module-runtime-interpreter.ts:18675`). That slice today keeps only blocks with `uses`; it must carry `proposes`. The compiled mark needs a new reader number (193 or higher, above STEPS-2's), written only when a rule is present, so an old server refuses the release instead of running every step.
- **Removal.** A new small change, "remove this rule", reviewed like any other. It takes out the block and its steps; removing the last one drops the whole part, so the definition returns to its earlier bytes. Records already made stay. **Proof for B.** Compile B before and after A publishes, removes and republishes: the same content digest and the same digest for every artifact, also equal to B's digest pinned before this packet. Then the same stories on B give the same pages, stock and invoices.

## 7. The charter's open points

**Worker thread or separate process.** A worker thread is enough to build and demonstrate. It is not enough before a real customer: it shares a process holding the runtime and approval database logins (B `apps/api/src/staff-services.ts:25`), so one engine escape would reach every customer. Move the guest to a separate, reused child process with an empty environment and no logins, through the existing `execute` seam (`pp/logic-block-runtime.ts:51`) and the launch flags of `cu/sandbox.ts:143`. The same account can still read a sibling's environment (`staff-services.ts:16`), so it also needs its own account or an equivalent block. This gate covers existing calculations too.

**Plan 10.4.** The calculation blocks met its purpose (a metered budget, no host calls) but not its words: no ADR or plan text naming them was found, though they run while a caller waits. Text needed now:

- _Plan 5.14, new table row:_ "Pure calculation or company rule | inside a user request | only within a metered budget | tenant code on the sandbox host with no host calls; returns values or step keys; over budget is refused".
- _Plan 10.4, after the list:_ "Exception (owner, 2026-12-23): a pure calculation or a company rule may run while a caller waits, on the section 12.5 sandbox host with no host calls and a fixed budget. It returns declared values, or keys of steps the approved design already binds. It never holds posting or approval authority, never decides a permission, and defines no entity, state, query or surface."
- _Plan 10.6, after the principle:_ "A company rule may also propose bound steps. A proposal has no effect until a person has read the exact steps and figures and confirmed them; each step then runs as that person's own operation."
- _ADR-0073, new section "Pure compute while a person waits":_ the 10.4 text, plus "Operation effects stay in capability contracts. Before a real customer's code runs, the guest runs in a process that holds no login."

Calculations that set stored fields already stretch 10.6. The design read should say whether that needs its own sentence.

**Two rules on one action.** Allowed. Every step belongs to one rule or to the action itself. Rules do not see each other's answers. Order: field changes, then moves, then drafts, as `stepListProblem` requires; within each, the action's own steps, then rules by a stored position. The approver reads the merged list. Two rules may not bind the same step. If one rule fails, none of the rules' steps happen.

## 8. The real sign-in

**Running: yes, by the code. Writing and approving: no.** The staff server builds the same interpreter with linked steps (`pp/serving-gateways.ts:202-254` B) and its worker runs the examples; no staff-server test of a calculation was found. But the signed-in server has only the small Builder page, not the Customize screen (B `apps/api/src/pilot-composition-root.ts:433`); its assistant only drafts a new record with lines (B `apps/api/src/staff-assistant.ts:14`); a signed-in review admits only `addField`, `changeSet`, `saveStaffRole` and `requireApproval` (B `pp/customization-service.ts:551`), and the database repeats the no-storage list (`db/migrations/0235_staff_review_approval_change.sql`). So this is slice 1. The parts the example leans on (raise button, collect, linked move) are also demo-only to author; until those kinds are admitted, setup must put them in A's release.

## 9. Slices

Order: 1 to 5, then 6 before any real customer. Base: 263 joined; `setField` waits for STEPS-2. Every slice gets full Critical review.

1. **Real sign-in.** Admit `saveLogicBlock` to signed-in review, in code and in SQL (next free migration, 0272 today); one form on the signed-in Builder page to write and send it. Red first: a signed-in author's calculation is refused today, then sent, approved by another person, live and used on the staff server.
2. **Result type and checks.** The `steps` port, `proposes`, the `proposable` mark, compiled mark and reader number, removal (also admitted to signed-in review), B's byte proof.
3. **The press.** Guest in the review, `notProposed`, "already raised", the failed-rule choice, the page. Recording the new outcomes may need a migration, as 0139 did.
4. **The assistant writes it,** with examples, repair on a failing example, the approver's text, all through the same Builder page, and the platform update proof.
5. **Undo words,** and the lock on collected records. Then 6, the **separate process** for all guest code.

| Must be proved                                                 | Slice, red-first test                                                                   | Negative control (must turn the test red)         |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------- |
| A changes, B does not                                          | 2: digests before, after and pinned; 3: B's stories                                     | Write the reader number for every app             |
| 249, 250, 251 hours, exact amounts                             | 3: 0, 0 and one charge of 150.00, then an invoice line of 150.00                        | Run steps marked `notProposed`                    |
| A step outside the list                                        | 2: refused at drafting; 3: a forged key from a replaced engine is refused               | Drop the check of keys against the binding        |
| A step the person may not do                                   | 3: no right to move loaders; nothing changed                                            | Skip the step's own permission decision           |
| Another customer's record; a legal entity the person can't see | 3: both refused, without revealing the record                                           | Read the linked record without the person's right |
| Never ends, too much, two answers                              | 3: each stopped; the action still works without the rule; another record can be saved   | Remove budget; output limit; second run           |
| Two people; same press twice; a changed figure                 | 3: one charge; one charge; nothing changed                                              | Drop the revision check; give each send a new key |
| Returned again after a reopening                               | 3: still one charge                                                                     | Ignore the once-store                             |
| Undo of an older press                                         | 5: refused with the invoice named; allowed once it is voided                            | Remove the collected-record lock                  |
| Platform update                                                | 4: a changed engine result stops the update and names the rule                          | Skip examples at admission                        |
| No guest code under this path's locks                          | 3: with a paused guest, another person saves the same hire; the guest count at yes is 0 | Move the call inside the rehearsal                |

## 10. To ask the owner

**Network access, for the assistant only.** The rule itself never gets any. But for the assistant to write rules in the real sign-in, the staff server's AI setting, off by default, must be on with a key. _Recommendation: yes, for the first customer's setup; until then we write the rule and it is approved in the app._

Nothing else on the stop list is met: no new permission, nothing runs unattended, no posting without a yes, no tax. He should be told three things. A rule leaves stock on a ready slip that a person confirms. When there is one sole owner, that owner may approve their own rule, under the existing ruling (`db/migrations/0209`). No real customer uses rules before slice 6.

## 11. What this does not do

No amounts from the rule; no reading of linked records or lists; no rule on a timer, import, workflow or the assistant's own press; no rule on the booking's Hand over or Return button, only on a record's own action; no posting, issuing, stock taking, payment or message; no rules on built-in orders; no one-press undo; no change to existing calculations except where they run after slice 6. It uses nothing from the current trial. A yes/no output per step would have the same power with less code; the list is kept because the charter asks for it and it can later carry values.
