Verdict: REVISE
Commit read: 2f170c9560 (`packet/SAY-FLOW`, against b4d65b8848)

- **For the owner.** Most of it is true: buttons, workflows, the undo and the bill that gathers are told as the program does them.
- **Silent.** "Move lines" offers a new record as the place to go. Two refusals of that are not told. A helper who may move books but may not make a crate is refused, and so is everybody where a check of the company asks for a shelf. The check says "nothing found".
- **A false alarm nobody can get rid of.** Our own "Finish" is called wrong because a job may be made without saying what it makes. If the owner shows the button only on jobs that do say it, it works, and the check still calls it wrong. What it advises cannot be done.
- Nothing I found books money or moves stock wrongly. The cure is small: one act to complete, two conditions to read.

## 1. The habits of its brothers
- **Quiet, READ.** Of the five entries, `moveLines.copyIds` hides a refusal: what a new record does not get (B1). In the others I found none.
- **Who reads: S1, RAN (W2).** A button makes a loan whose check reads the linked tool. The desk may not read tools: `MODULE_VALIDATION_OPERAND_UNREADABLE`; the check lists the desk among those who can. The act is "not known", for another reason. Older than this packet for the form "New Tool loan" (READ). Cure: add the read of each type that such a check goes over (`sees`).
- **A limit beside a check of the company's own: S2, RAN (W6).** Checks say "needed at most 5" and "there at least 5", so nothing is ever short. "Ask for it" is refused every time I pressed it, and the check says "nothing found". Cure: `keptTo` of `packet/SAY-1` (8f765e95f), on the shortfall, and on the days and "less than nothing" of a gathering bill.
- **Guards and triggers; archived since.** I found none missing. An owner's link holds its target (`restrict`), so a copied link does not lead to an archived record (READ).

## 2. Four acts, listed and pushed before I opened the record
- **A button that makes a record:** S1 and S2. S3, READ: `amountOfYes` (config-blocks-flow.ts:67) sees an approval with an amount only; the engine also asks for steps in order with a condition (approved-amount.ts, `movesByAmount`).
- **A workflow with a yes:** nothing missing that can mislead. Who may say yes is worked out but not shown in the report, and it does not leave out a role the act was taken from (READ).
- **What a press made is taken back:** nothing missing (READ).
- **B1, blocking, RAN. Lines go into a new record** (`statedLineMove`, config-blocks-flow.ts:618). Not stated: the right to make one (lines-moved.ts:1404; W1), and the checks of the new record, which gets only its musts, what has to be alike, and `copyIds` (:323; W3, `MODULE_VALIDATION_REFUSED`, for the owner too). READ: a total's most lines on the other record (:1319). At b4d65b8848 all of this was "not known". Cure: state the new record as one that this act makes (`alsoMakes`, with what it copies) and its right; or leave "into a new one" "not known" by its name.

## 3. Settings, and the "Finish"
- READ: every option of a button is stated, "not known" by name, or quiet; `dueRules` is "not known" by name. No silent setting but `copyIds`.
- **"Finish", RAN by the check on 3 designs that hold it** (I did not count the 14; one draft makes the button, finished-goods-draft.ts). As it stands the fault is true: pressed on a made-up twin (R5 without its condition), "leaves something empty".
- **B2, blocking, RAN. It stays when it is cured.** With "only while it is filled in" on the button, the program shows no button on an empty job and goes on a full one (R5, pressed), and the check still says `doesNotHold`; on our "Finish" too (check). The other ways are shut: "Makes" may not change later (`CUSTOMIZE_LINK_LATER_INVALID`, RAN), and no change makes a live box a must (READ, config-blocks.ts). Cure: `asked: false` on the values of `ownLine` that the condition names, as the button does for its header (`there`).
- **B3, RAN, the same kind.** A box on the lines that a check of the company keeps filled is a fault all the same: a second list (R4, new here), and one for each line (R3, older, in the block "button"). Both went when pressed. Cure: read such a check on lines as on the record itself, or say "not known".

## 4. Designs (`EXPECT.md` pushed first, but for R4, R5 and W6, made after I had seen the check; `designs.ts`, `press.proof.ts`)
| Design | The check | Pressed |
| --- | --- | --- |
| R1 choir, two buttons | nothing found | 8 of 8 ways went |
| R2 bakery, a button with a condition, boxes that can be edited | nothing found | 4 of 4 ways went; one box empty: refused by the condition |
| W1 book room, a helper without the right to make a crate | **nothing found**, the helper can | refused into a new crate; went into another (I had expected the owner refused too: wrong) |
| W2 tool shed | not known, the desk can | desk refused, owner went; "Ask for it" refused |

## 5. Its six faults, on BATCH-304 (cdc865f746; `faults.proof.ts`)
| Fault | There | What a person can do, and the smallest cure |
| --- | --- | --- |
| "Say yes" has no box | **cured**, RAN: a value given with the yes is taken and stored (workflow-answers.ts:1863, act-asks.ts). An empty box that is no must still goes through; that the page shows it is READ | nothing needed |
| "forbidden syntax: arguments" | **gone in substance**, RAN: a program may not state such a value at all, quoted or not. Unquoted it still gets the old words (workflow-compile.ts:15) | let the person fill it in; say that sentence instead |
| A line of its own refuses for any empty box | **still so**, RAN (docgen-capability-executor.ts:1069) | fill in every box; refuse only for musts of the new line, and name the box |
| A stamp without a calendar | **still so**, RAN (:1131) | have the calendar set; where `read.zone` is missing, refuse in words that name it |
| "There is nothing to make." without a reason | **still so**, RAN (docgen-per-linked.ts:341) | ask the owner; where `leftOut` holds rows that are not seen, say "some you may not see" |
| SAY-1 is silent on an Issue whose record changed | the check is not on that branch, READ; stated in this packet | nothing |

**NOT CHECKED:** a role that an action was taken from (W4: my test world did not take it, so it proves nothing; W5 not pressed); clock, email and file starts; several at once; the packet's gates, counts, 300 worlds and own tests. Two ways of W6 and one of W2 without its limit failed on numbers my driver typed; not followed up. RAN: PostgreSQL 16 in this sandbox, at the gateway, or the check where I say so.
