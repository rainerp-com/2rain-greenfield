Verdict: REVISE
3171c08ce3509b7fbb9092be7acd67abc12c8bf2
# LOOKUP-KEEP-1: independent review, round 2 (Critical), 24 December
Read: the diff b15ed441b..3171c08ce against round 1 and the rulings of fc423b767. By reading only; nothing was run. No later commit was on the branch. Round 1 stands in this branch's history (5a3c37cb4).
B1, B2 and B3 are cured, each with a test and a control. The cure of B1 brought one new defect on the same page. It is small, and it is the only thing that blocks.

## Blocking

**R1. A price typed by somebody who may not see it is thrown away, and the page says nothing.**
`apps/web/src/document-editor.ts`: `plan` (:4129) now leaves out every field the saved line names as withheld, but the page still offers the box. `lineFieldsOf`, `control` and `valueContext` do not look at `withheldFieldIds`, and `withoutWithheldFields` takes away only what the job's own read hides, not the fields of its lines.
Example: Ben, without the cost right, adds a part and types 45.00. That is stored (a new line). He opens the job again: the box of that line is empty. He types 50.00, changes the quantity from 1 to 2 and saves. The quantity is stored, the price is not: the line stands at 45.00 and 90.00 instead of 50.00 and 100.00, and nothing on the page says so. If he changes only the price, no step is made for the line at all. At b15ed441b the 50.00 was sent and stored; a direct call still stores it.
Fix: do as COST-HIDDEN-1 does for a stored record: do not offer the field. On a saved line show "not shown to you" in place of the box, and leave it out of `problems()` too. If such a person should be able to type a new price, then send it when, and only when, something was typed. One of the two; not a box that is ignored.
Test: in the page test that is already there, as Ben: the saved line has no box for the price (or: 50.00 typed is stored as 50.00). With a control.

## The three points of round 1

**B1, a typed price overwritten: cured on both sides.**
- Page: not sent. Server: `emptiedUnseen` in the operation gateway, before every execution, and `withoutUnseen` in `#executeOperation`. Page, button (`arguments`), assistant and any import that edits go through that gateway. A linked step writes the design's values, not a person's empty box. A proposal for approval is cleaned before it is stored.
- Test: the page and a direct call, 41.00/82.00 and 32.00/64.00, and a manager's own emptying still looks up again (48.00). Controls `start-page-sends-what-is-hidden` and `start-empties-what-is-hidden`. Each reds for its own side.

**B2, the old cost shown: cured.** `former-starting-values.ts` reads the rules of every release that was live and verified, and guards value and evidence by what they were made of: rule off, rule changed, and an older release live again.
- Nothing new is granted: `north_star_runtime` could read these tables before. It is read when a release is loaded and kept with it, not once per page.
- The evidence cannot be written while the rule is off, and is put right after an edit made meanwhile.
- Test: all three cases on page and read. Controls `start-tells-the-old-cost` (three tests), `start-forged-while-off`, `start-stale-evidence`.

**B3, an approved note fills a price: cured.** No fill in any write that applies a decided change. Lines that follow the record are re-derived and never look a price up. Test: a call and a part of an agreed job, plus a locked stage and a kept visit. Control `start-adds-to-what-was-approved`.

**The rest of the ruling.** Count filtered on a hidden price: done, control. "Otherwise" link: done, 85.00 stays while the customer goes to 90.00, control. Claim 5 is now as narrow as the code. Import: claim taken out. Claim 6 has a real control. The forged evidence is read back. The two-people test compares the price with the link. D2, D4 and the evidence of an action have controls. The owner's question is out of the record. All 864 controls on files this packet touches name text that is there exactly once, the seven older ones included.

## Not blocking
1. Claim 10 still names no test ("three compiled applications have the same digests"). The ruling asked for it.
2. A price that ever started from a cost stays hidden after the rule is off, also on new lines that never saw a cost. That is the ruling and it is the safe side, but the approver reads only "Saved records keep their values" (`starting-value-offers.ts:285`). One sentence more: "... and stay hidden from people without the cost right".
3. When a decided change is applied, `emptiedUnseen` is asked for the person who approves. A manager proposes to empty 41.00, somebody without the cost right approves: the request counts as decided and 41.00 stays, unsaid. The author was already asked, so skip it while a staged change is applied.
4. The guard lives in the code, not in the release: a server older than this packet serves a release without the rule and shows the old evidence. No concern before the first customer; say it under Limits.
5. A former rule is compared by the fields it reads. If a field in between later became a calculation of a cost while the rule stood, only the first form is known. I found no change in Customize that does this today.

## For the join
**HISTORY-1** (read at 4aac802ae). It shows only fields the person's own read of the record returns and does not name as withheld. The evidence fields are named so after the rule is off, and after a rollback the older release does not have them at all. So nothing leaks, provided `formerStarts` survives the merge of `agreed-prices.ts` and the view files. Add one joined test: rule off, Ben opens "Changes" of the old line and reads neither 20.00, 32.00 nor "plus 60 %".

**READ-SCOPE-1, the owner's tick.** The engine leaves room, no change of what is stored is needed. Today price and evidence are in one set (`costFieldIds`), because `startedValues` gives the three fields as equals. The tick has to:
- leave out the price field alone, and what is worked out from it, in BOTH sets (cost and agreed prices); the evidence, cost and mark-up stay;
- work for a former rule too, else the price vanishes again on the day the rule is taken off;
- be the same answer in the page, `emptiedUnseen` and the read-back, which all ask `fieldsWithheldFrom`. Then the box of R1 comes back by itself for whoever has the tick.
- `emptiedUnseen` calls `fieldsWithheldFrom` without the companies that READ-SCOPE-1 adds; pass them, or a manager in one company who is a technician in another gets the stricter answer.
READ-SCOPE-1 also takes shards from 356 on: pack again. Operation reader 211.

## Gates still open
- A full CI run: GitHub shows none, for the branch or the commit.
- This packet's 26 controls and the seven older ones seen red: the record says "controls and gates are still running" and gives no result and no list.
- The record: name the open gates, CI tier line, claim 10's test.

## Not verified
Nothing was run. R1 is traced in the code; the control of B1 itself shows that the field is among those the page of the job works with. The pair list, the digests and the timings are the lane's word. No migration, grant, permission, account or tax in the diff.
