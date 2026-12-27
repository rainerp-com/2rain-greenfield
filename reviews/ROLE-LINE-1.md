Verdict: ACCEPT
05b5741555228fa8439715440b2d871d4ecb7529

First read in full at 96ed1e1c0. Read only; no test was run by the reviewer.
No blocking point.

## The correction after the first reading (96ed1e1c0 to 05b574155): right, no blocking point
Read: the difference in `packages` and `test`, and the code around it. Nothing was run.
- **Both places lend the same wrapper.** `#preparing` is the old wrapper moved, unchanged, into one function; the press and the linked step both use it. Lines, own totals and the header's totals of a linked step now ask, with that step's own policy version and the pressing person's context, on the write's own connection after the session check.
- **Every rule a calculation can bring.** `rulePathsOf` takes the rules bound to the action and, for a move, those of the type's edits: the same set the check later draws from once a calculation has set values. For a new record and an edit it is the action's own rules; for a link that is set, the same list as before. Asking for more never evaluates more: which rules are checked is still decided by `validationBindingsFor`.
- **Nothing wider.** An added read counts only when the person holds it or a tick shows that field; the other paths stay unread. A refusal's words can name nothing the person may not read.
- **No press that worked is refused.** An owner and a clerk with full reads get the same answers. A move that waits keeps its guard, its stored row and its words. Work without a person was answered with an empty list there; now its own live rights are asked, and a no is the same refusal. The only new stop is an ended session, which stops the write anyway.
- **The cache** lives for one write of one person at one policy version; its key is the company and the exact fields. It holds rights, never a value: the linked record is read each time. A linked step has a cache of its own.
- **The test is real:** refused without the tick and nothing changed, 8 with the tick, refused again after the item got another name. The moved fixture is the same text.
- The test owed below is thereby done.

## What was traced (at 96ed1e1c0)
- **How wide the new read is.** A rule of a line may read a field of the linked item, customer or place when (a) the person reads that type anyway, or (b) a tick of their role shows it. For (b) all of these must hold: the tick is held in the company of the record that is written; the field is on the one list of what the tick shows (`sharedRecordFieldIds`); the ordinary door for reads is open; the decision is of the same policy version. Costs and hidden fields are taken off afterwards, also for a person who reads the type. The answer opens no list, page, search or choice: it is asked under a kind of its own (`LINKED_RULE_READ_POLICY_INPUT_KIND`) that no other gateway accepts.
- **The unit of an item** is checked for everybody who may write the line, with or without the tick (the coordinator's ruling). By trying units a person can learn the unit, nothing else.
- **What a refusal tells.** "This needs “Item name” of the linked “Product”, which you may not see." names the field and the link of the record the person is writing. It is the same words when the typed value is right, wrong, the tick is missing or the field is withheld, and also when the link is empty. No value, no price, no name of the linked record. A move that waits for a record of one company keeps the owner's own words.
- **Never a pass.** A rule that could not be read is a refusal. The policy changed in between: refused, with words to try again. An ended session stays an ended session.
- **Import:** each row goes through the same check; the finding carries the same sentence and nothing more.
- **Linked step:** the write of the second record is judged by the reads of the person who pressed, in that record's company.
- **Assistant, automation, daily work:** an AI employee and work under a signed authority never get the tick mark, so they are refused where the person is not. A workflow needs the read or the tick on both sides.
- **The go-live check** asks nobody's reads for a made line. This is only the rolled-back trial (`verificationSentinel`); the running application never takes that branch, and the rule itself is still evaluated there. What an ordinary role is refused is not proven at go-live but by the tests; that is right, because ticks belong to roles, not to a design.
- **Two companies:** a tick held in A gives nothing for a line of B. Only when a record without a company is written does a tick held in any company suffice, as it does on the lists today.
- **"Taken and still owed"** needed no change: `item_get` already counts as open for a holder of the tick, and the clicked test shows both sides.
- **Older releases:** no new key, no migration, no reader number; the bytes of a design stay.
- **Stricter than before:** a rule that reads a cost through a link now refuses a person who may not see costs, where it was silently evaluated. That is what the brief asks.

## Tests owed
None left. Done in cfbf32653:
1. A linked step whose calculation changes a header field that its lines read, pressed by a holder of the tick. In `module-runtime-interpreter.ts` near 6332 `prepare` is still `prepareMutationOnClient.bind(...)`, not the new wrapper, so `ASK_RULE_READS` counts there as an empty list: the lines are refused as "which you may not see" although the person may. It is refused as before this piece and tells nothing, so it is no block; but the words are wrong and the record says a linked step is covered. Cure: use the same wrapper there.

## Join notes
- **278, LINK-SET-LATER-S3 (the one to watch):** it hands `refillRecord` a function of its own (`rulesRead`, with `#authorizeValidationReads`) and an empty list where no link follows. Keep ONE way: `ASK_RULE_READS` with the wrapper, and drop `rulesRead`. If its text wins, a refilled line of a storeman is refused again; the type checker does not show it. A link that starts by itself (`startedLinks`) must be the one the rule reads. Joined test: a storeman with the tick changes the link of a record whose rule reads the new item.
- **279:** LINES-MOVE-1, SHOP-PLAN-2, RENT-STOPS-1 and STAGE-BILLS-1 add no writer that prepares a line itself; they join as text. A moved line must be judged in the company and by the reads of the press.
- **280, ONE-SHOP-ROLE-1 and ROLE-PDF-1:** they add ticks in `role-choices.ts`. Only `customers`, `items` and `locations` may open a linked read; the new ticks must stay out of `SHARED_LISTS`.
- **281, ROLE-SHARED-1:** only its plan and tests are pushed. Its presses name a company for a record without one: pass that company here too, else a tick held in any company answers. Its `rolePress` must not be taken for a tick read.
- **281, IMPORT-FILE-1:** rows go through the same check; nothing to do. Lines are not offered there.
- **281, CLOSED-WORDS-1:** `ruleReadSentence` stays before the new general sentence for `MODULE_VALIDATION_OPERAND_UNREADABLE`.
- **281, NUMBERS-MANY-1:** the joined test in the notes (a role with only the tick) stands.

## Filed
- In the go-live check `#authorizeValidationReads` no longer returns the reads for names and amounts: a refusal there names no blocking record. Only words inside the check; every answer stays a refusal.
- An assistant that works for a storeman with the tick is refused where the storeman is not.
- `workflow-revoked-automation-grant` proves one kill less, because a second check now refuses too; the test stays.
- A move or an edit now also asks for the reads of rules that do not fire in the end: a few more questions per save, no other effect.
