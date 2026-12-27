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
