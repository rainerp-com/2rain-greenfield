# SOURCES-MORE-1: approvals, working time and issued papers as rows of any list

Binding, read first: RULE-ZERO.md, OWNER-RULES-1225.md, CI-RULES-1227.md, SMART-LIST-1.md, TICK-ACT-1.md, BATCH-283-NOTES.md (points 21 to 55) in this folder; AGENTS.md; `packages/canonical-model/src/engine-sources.ts` and the record docs/execution/packets/SMART-LIST-1.md on `origin/packet/SMART-LIST-1`.

Branch `packet/SOURCES-MORE-1` from `origin/packet/SMART-LIST-1` as it stands (contract(ENGINE-SOURCES) 3); merge it again when it says CODE FINAL, and packet/TICK-ACT-1 before slice 2. Critical: rights and company separation.

## The goal
A list that a company makes, names, filters and arranges in Customize can take its rows from an engine ("source"). Five hand-made pages stay because their engine is no source yet: Record approvals, Approvals of automations, My time with "Your days", the column "Sent" with the filter "Issued, not sent", and "Recent documents" and "Due this week" on Today. Make the SOURCES and FIGURES, general, then delete the pages. No page is made here. The question of every review: could a company make, rename, rearrange and take off this in Customize, without us? No = REVISE.

## Slices, push after each
1. **Sources:** waiting and decided approvals (what, which record, who asked, since when, which step, "mine to decide"); time entries (person, record, from, to, hours, open or corrected; one row a day as a group with its sum); issued papers (kind, record, version, when, sent or not, to whom, how). **Figures of a record** from the same: "Sent", "Waits for approval", "Hours", for a column, a filter, a sort and a count. Each uses the engine's own read and its own right; nothing reads its tables a second way.
2. **Deciding from a list:** the acts "Approve" and "Send back" as entries beside a row or for the ticked rows, with a reason for each, by the shared button and by TICK-ACT-1's path. Who asked never decides; a withdrawn right counts at once; what an approver sees before the yes is what is there today, not less.
3. **Pages away:** the four pages and Today's two lists are deleted. In their place the shipped start gives ordinary lists, made by the same Customize changes a company uses, which it can rename, rearrange or take off. A company that has the engine on gets a sentence in Customize and one press that adds them. Links in emails and notices still lead to the right place.

## Rights (the core)
A row shows only what the person may open: own records, one shop, one company, a hidden field, "names only". Whoever may not know that a row exists learns it from no count, sum, empty line, sort or export; what is left out is said with the one sentence of the shared contract. Hours of others only for whom they are open today; no wage and no cost in any column for a role that does not read costs. No new role, permission, account or tax. What is closed in the real sign-in stays closed.

## Other lanes
SMART-LIST-1 owns the lists and the condition language, TICK-ACT-1 the ticked lists, BUTTON-ACTS-2 the buttons, RECORD-PARTS-1 the parts of a record page (its part "rows of a source" shall be able to show yours). Use what they have; if the contract lacks something, write it as a wish in your record and tell it in a commit line that begins "WISH ENGINE-SOURCES", do not widen it alone.

## Proof
A list of approvals and one of hours on record types named nowhere in the code, renamed and with other columns, by clicking; the older tests of each deleted page go through the lists and assert the same figures and refusals, none weakened. 10,000 entries: a page of a list costs no more statements than today's page. Controls only for: another company's row, own records only, the right to decide, a count that tells.

## Ending
"SLICE n READY", "CODE FINAL", then "BUILT", each in the commit's first line, pushed. Record docs/execution/packets/SOURCES-MORE-1.md, at most 80 lines, with "Blocks near this one" and "Test it yourself". PostgreSQL in your sandbox: see "POSTGRES IN THE SANDBOX" and "INSTALLS" in FIELD-MEANING-1.md. No PR, no workflow dispatch, never main, never force. Never end your turn while something still runs.
THE CODE REVIEW IS BACK: REVISE at e8068e42c (28 Dec; git show origin/claude/review-SOURCES-MORE-1-code). Both blocking points are the same fault: once the list exists, something that waits is told nowhere. Cure:
A. `/?recordApprovals` and `/?automationApprovals`: whatever waits for this person and is no row of the list is named by the address and counted by the sentence: requests on record types every company shares, and those in the person's other companies. The redirect goes only where the list tells all of it.
B. The page of plans hides only the plans that the list's OWN read gives this person, asked, not worked out from the record type: a plan to make a record for somebody kept to their own records, and a plan on a type whose list they may not read, stay on the page. A test each, and one with both at once.
C. Filed, yours too: `time_spans_of` asks for the right to read time on the type it is asked for, inside the function (red first; no wider right); clocked time on a record every company shares is told as in A; 500 requests waiting, measured, for the figure and the first page (cure if above the limits, raise none).
D. RULED, the real sign-in: ready lists and their buttons are closed there, so "My time" and "Issued, not sent" have no successor there yet. The old pages do NOT come back. The menu entry must not lead to a page nobody can act on: where the list cannot be made, it is not offered; the record says so plainly under "What is missing in the real sign-in". Opening it is the owner's question; I ask it. Open nothing.
Then what the difference touches, CODE FINAL. The same reader reads the difference.
THE SECOND READ: ACCEPT at 7be4529c2 (28 Dec, 08:05Z; origin/claude/review-SOURCES-MORE-1-diff), nothing blocking. Before BUILT, small:
E. ORDERED (order A, second half): the list of plans counts what it leaves out, as the list of approvals does, by the same general part and without saying what is hidden: plans waiting in another company too. One test.
F. The address says "add it in Customize" only where Customize offers that list to this person; staffMakesLists asks for every closed part the list needs. A test each.
G. The address reads the companies in turn: ask them together (one question over the companies this person may read) if it is a few lines; else one line in the record with the measured time for three companies at 500 waiting.
H. The record: "What is missing in the real sign-in", the limits as they are now, the cases without a test that the review names (write the test where it is a few lines), gates with numbers and commits.
Merge b3fdd18bcb (packet/BATCH-283, code closed) before the wide gates; then "BUILT SOURCES-MORE-1". The orchestrator reads what follows 7be4529c2.

READ BY THE ORCHESTRATOR (28 Dec, 09:48Z): 7be4529c2..ad114c781 is accepted (E to H, the merge's leftovers, the one question for a request). One small point with it: P. #asked is kept by the view for the whole request; an answer read BEFORE a yes or a no given in the same request must not be told after it: forget it where this service writes an answer, or say in one line why no request reads after it writes. Then the wide gates on the joined tree, the record (its status line still speaks of the read of e8068e42c), BUILT. Only the hand resolutions of the merge of b3fdd18bc are read once more: name them in the record.
