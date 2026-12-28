# BUTTON-ACTS-2: the other hand-made forms become ordinary buttons

Binding, read first: RULE-ZERO.md, OWNER-RULES-1225.md, CI-RULES-1227.md, BUTTON-ACTS-1.md, BATCH-283-NOTES.md (points 21 to 55) in this folder; AGENTS.md; the record docs/execution/packets/BUTTON-ACTS-1.md on `origin/packet/BUTTON-ACTS-1` ("The contract", "Every other private door", "Filed").

Branch `packet/BUTTON-ACTS-2` from `origin/packet/BUTTON-ACTS-1` (106e1f7c9, BUILT). Critical: rights, company separation, what goes to a customer, money read.

## The goal
BUTTON-ACTS-1 made one block: any act of any engine behind a button that a company makes, names, places and takes off itself. Three hand-made pages went. The same block shall now carry the other private doors, and their hand-made pages, addresses and glued-on buttons are DELETED. No page is made here. The question of every review: could a company make, rename, move and take off this in Customize, on its own record types, without us? No = REVISE.

## First push: "PLAN READY BUTTON-ACTS-2", one table, no wait for an answer
For each door below: its entry (what it is on, what it asks, what it reads, what its yes shows and compares, how a repeat is recognised), what the block still lacks for it, which hand-made code goes. What is lacking is added ONCE, as a general property of the block that any act can use, never for one act: an ask of type record (pick by name, only what the person may see); a long text; rows to tick with an amount in each; two records side by side as a part of a review; a secret shown once; a button placed outside a record page.

## The doors, in this order; push after each
1. Change a link of a saved record (`?changeLink=`, link-change.ts), then Kept at (`placeAction`).
2. Mark as sent, Email a paper (`sendAction`, `emailAction`): `onlyByYes` sends. Exactly what ROLE-SEND-1 and SEND-MAIL-1 allow today, not a word more: a role sends exactly what it may open, a typed address stays refused for a role, both rights asked at the yes and at the hand-over.
3. Merge duplicate (`?merge=`): two records side by side, field by field, as a general part of a review.
4. Fill lines from ... and "Review lines to add" (rows to tick, an amount in each).
5. An expired lot: the yes to take it and the date of a lot (`?lotExpiry=`), as acts beside a row. The company's rule itself belongs in Customize: say what is missing and leave it.
6. Clock in on named work (the box on a record).
7. Customer access: give, replace, revoke, ask to sign (`staff-identity-http.ts`), a secret shown once. It must ask no typed ID. Rights, passkeys and who may do it stay to the letter as they are; if one of them would have to change, stop this door and write why.

## What stays as it is
Every engine keeps its own locks, limits, words and rights; no act does more or for more people than today. No new role, permission, ledger account or tax. A company that has an engine on gets nothing by itself: "Actions without a button" lists the new entries, the changes that turn an engine on bring their buttons from the moment they are drafted (`brings` at the descriptor). Everything in the real sign-in that is closed stays closed.

## Other lanes
SMART-LIST-1, TICK-ACT-1, RECORD-PARTS-1, IMPORT-BOOKS-1 build beside you; read their branches before you edit a file they own (`step-button.ts` and `step-engines.ts` are yours, `engine-sources.ts` and the lists are SMART-LIST-1's, ticked lists are TICK-ACT-1's: if "rows to tick" exists there, use it and name the meeting point). SOURCES-MORE-1 makes approvals, working time and issued papers into sources of rows.

## Proof
Each door by clicking on a record type named nowhere in the code, with the button renamed and moved. The older tests of each deleted page now go through the button and assert the same figures and refusals: none is dropped or weakened. Controls only for: a right that is not asked, another company's record offered or changed, a paper sent twice, a paper sent to somebody not shown, stock taken past its day without the yes.

## Ending
"PLAN READY", "CODE FINAL", then "BUILT", each in the commit's first line, pushed. Record docs/execution/packets/BUTTON-ACTS-2.md, at most 80 lines, with "Blocks near this one" and "Test it yourself". If a door grows large, finish the ones before it, say "SLICE READY" and go on. PostgreSQL in your sandbox: see "POSTGRES IN THE SANDBOX" and "INSTALLS" in FIELD-MEANING-1.md. No PR, no workflow dispatch, never main, never force. Never end your turn while something still runs.
CODE REVIEW (28 Dec, ~06:55Z): ACCEPT at 1cc47ff92, nothing blocking; origin/claude/review-BUTTON-ACTS-2-code. 356563b20 (controls and one label) read by the orchestrator: fine. Before the branch is joined, small and with a test each:
A. F1: the two sides of a merge call every filled link "not shown to you" (record-sides.ts, `hidden` of the links: a get gives an ID and no name). Read the names of these IDs as this person; only what may not be opened is hidden. Test: a filled, different link, for the owner and for a person who may not open it.
B. F3: Date of a lot compares the day that was shown under its lock, as it says; the migration 0393 is unreleased and may change.
C. F4 (a named file only for emailPaper), F6 (a right lost in between is told as not allowed), F7 (two presses with one form key and different lots: compare the stored row).
D. F10: the record: status, gates with their results, the filed points that stay (F2, F5, F8, F9 and the debt).
F2 is NOT yours: nothing is opened in the real sign-in without the owner; the record names it for them.
Then CODE FINAL with the range since 1cc47ff92 in one line: only that difference is read again. Status `BUILDING` until then.
YOUR CURES b136a8a67 AND 29ba1c83f WERE READ BY THE ORCHESTRATOR (28 Dec, 08:07Z): right, accepted; nothing more to read but the join. Now: merge b3fdd18bcb (packet/BATCH-283, its code is closed, full run 52252353165 goes on it): 283 holds migration 0393, so yours moves above it, with both snapshots; the pin targets and CLASSIFIED derived again. Then the wide gates on the joined tree, the record finished (gates with numbers and commits; what F2 leaves open in the real sign-in, by name), and "BUILT BUTTON-ACTS-2: ...". List the hand resolutions by file.
