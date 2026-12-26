Verdict: ACCEPT
c3370c9b903044b01d4d0071a2f54e4a7f790ccc

Second read: `git diff a7fc7b6fd c3370c9b9` against B1 and the seven rulings of 82dae63b4. By reading only; no test was run. B1 is cured, all seven rulings are in the code, and nothing blocks.

- **B1.** The read of the changes answers "unreadable" for both kinds of lineage error. The panel then says the steps cannot be shown, the page keeps the refusal, the changes and Roll back, and a post is refused in words. Both states of the first read are now opened as a page: the refused upgrade (`customization-boot-and-record-upgrade`) and the lineage with a cycle (`customization-upgrade-suite`).
- **Ruling 1, a step beside others.** An older step is recognised only by what its change says of the record types it made, so the returns of the sales orders no longer hide Purchase orders. Eight combinations are tested, that pair among them. One change for each step, as older companies have it, reads as before, also in the signed-in Builder.
- **Ruling 2, own stages.** Stages the company chose stay to the letter, and so does the stage its lines wait from. Where it chose none, goods are taken at every stage but Draft, Closed and Cancelled, and the step says so. Its own action that ends an order lets the stock go.
- **Ruling 3, own approval on Open.** It stays. Nothing is held or taken before it, by the platform's own exact comparison. "Open over the limit" is refused beside it, with the reason and what to do: no way round an approval is made.
- **Ruling 4, every starter.** Each stands with its own steps and its own form, and the post names which one. The second one is data only, with its own paper and its own names for goods sent back. A number prefix that an invoice, payment or credit type of the company already uses is refused in words.
- **Ruling 5.** What a step would add is worked out once for all waiting drafts.
- **Ruling 6, by hand.** The credit of 10.00 is paid back: its balance 0.00, bank 60.00, nothing left on receivables, a second refund refused. 60.00 + 32.50 + 5.00 + 12.50 = 110.00 against 60.00 + 50.00. A person who loses the right between review and yes is refused, the order stays a draft and the button is gone. A step rolled back leaves the others live and stands under Changes.
- **Ruling 7.** The control on the approval now fails on the approval itself. The one on the second way names the platform's refusal it stops at, and its claim says so.

**Still owed before the status changes (record, not code):** the record was not touched since the first read. It lacks the time from the first to the last step, the design's size after 21 steps against 7,667,712 bytes (a test prints it), and the gates with their counts, the new and changed PostgreSQL files and the five controls among them.

**Tests still owed (none blocks):** a company that never chose where goods are taken and has a stage of its own BEFORE Open. `hold-stock` would then take goods there with nothing held; the platform refuses that, so no stock goes wrong, but no test shows that the sentence tells the person to choose the stages first.

**Filed**
- `readWorkflowBundle` throws a plain error for a recorded workflow whose stored body is damaged or no longer parses; `#startersNow` lets that through, and the page would fail as in B1. Only a damaged store or a changed format leads there. Smallest cure: read the changes for the panel without their workflow bodies.
- `left ??=` (`starter.ts`, `partsProgress`) works a refused step out again for every waiting draft, because "nothing" is null as well; compare with undefined.
- The test of ruling 5 compares measured times (`one * 4 + 500` ms) and may fail on a busy machine; counting the calls would not.
- Two starters whose first steps have the same links and labels (for example the same purchase orders) read each other's record type as their own.
- Open from the first read: "Change" for purchase orders does not exist and the table does not say so; papers and sentences keep the starter's names after a rename; "Open over the limit" and "Change" count as there by their label; a raw schema text can reach the person.

---

# First read (a7fc7b6fd5, kept as it was; its verdict was REVISE)

Verdict: REVISE
a7fc7b6fd50279f6af488972af2b441f8c166141

Code review of origin/packet/STARTER-2 against cbb12a54e. By reading only; no test was run and nothing was measured. One blocking point, with a small cure. No wrong amount, wrong stock, widened right, crossing of companies or code for one trade was found.

## Blocking

### B1. The whole Customize page fails where its history cannot be read; before, it opened and offered the way back
- **Where:** `apps/web/src/customize-screen.ts:2943` awaits `service.starter?.(actor)` without a guard. `packages/postgres-provider/src/customization-service.ts:3127` (`#active`) and `:3145` (`#readPatches` of the whole live chain) both throw `CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE`. The catch of `renderCustomizeScreen` turns that into "That did not work", 409. `status()` catches this very error on purpose (`historyUnavailable`), and `targets()` never reads the chain.
- **Scenario 1, a refused platform upgrade.** A company has 5 live changes and the new platform does not know the kind of one of them. The upgrade is refused with KIND_NOT_ADMITTED and the old release stays live (`customization-boot-and-record-upgrade.test.ts` builds exactly this with `futurePatchKind`). At the base `/?customize` shows "Platform upgrade refused", the conflict report, the changes, the workflows and "Roll back the latest change". Now the starter parses all 5 changes, the unknown one throws, and the person sees one error line with none of those five things.
- **Scenario 2, an unreadable lineage.** `customization-upgrade-suite.ts` ("verified rollback survives unreadable replay metadata") proves that the service still offers the rollback. The page that carries its button no longer opens. "Back" leads to the same error.
- **Reach:** the ordinary Customize page (`openCustomizeService`), whether or not the company ever used the starter. The signed-in page returns earlier and is not affected.
- **Cure:** `starter()` answers null, or "how far it is cannot be read now", for `CustomizationLineageError` and `CUSTOMIZE_LINEAGE_NOT_REPRODUCIBLE`; every other error still goes up. `draftStarter` says the same as a refused draft. Add one test that opens the page itself, with a service that has starters, in either state above: the refusal and the rollback button stand there.

## Build in (same round; none of these blocks)
1. **A step can stay "not taken" for good.** `starter.ts:370-374`: "Purchase orders" is recognised only when its change has no `declareLineStock`. `stretches` (`:406`) returns the whole change when it makes one record type, and the last stretch runs to the end of the change. Sales orders are live; a person ticks Purchase orders and "Customers bring part of it back" and nothing else that makes records. The second step brings a `declareLineStock` for the sales orders. The change goes live, Purchase orders reads "Ready" for ever, its name is "already used", and receipts, bills, the hold, the buying list, papers and Today stay closed unless a second purchase order type is made. Cure: look only at the `declareLineStock` whose `recordType` is the type the step made, and likewise at its own flow and lifecycle. Test this pair.
2. **`hold-stock` narrows where goods can be taken.** `starter-parts.ts:486` always sends `takeIn: ['Open']`. A company that added the stage Picking and takes goods at Open and Picking loses Picking; an order of 6 standing there can no longer be shipped. The generic review says "Take works at: Open, Picking → Open", the step's own sentence does not. The `action` part already keeps chosen steps (`taking.length ? undefined : ...`); do the same here, and for a waiting step already chosen.
3. **A company with its own approval on Open can take neither `hold-stock` nor `approve-changes`.** `starter-parts.ts:489` and `:514` name Open as "before the approval" without asking whether it is; the platform compares exactly and refuses ("Take at Open"), and with it everything ticked beside it. It fails closed. Cure: take the names from `lineStockApprovalGate`, not from the part.
4. **A second starter still needs code on the page.** `customization-service.ts:3123` reads `const [starter]`, the first one only (`staff-starter.ts:273` too, from before). The repair shop is proved by handing it in as the only one, never as the second in the file. Show each starter in the file. Two in one company then collide on the paper "Packing slip": a template's identity is its label for the whole application (`trade-steps.ts:384`), and a step of papers cannot be renamed. The same refusal, with all four papers lost, meets a company that has a paper of that name on another record type. Name it after the order type, as the other three are.
5. **The page drafts every open step again for every waiting draft.** `starter.ts:649` calls `holdsStarterParts` for each of up to 20 drafts and each open step, and each call applies its parts to a copy of the whole design (1.8 MB before the first step). What a step would add does not depend on the draft: work it out once per step and compare. Then measure one opening with 1 and with 20 drafts waiting.
6. **Missing tests, money and rights.** (a) `customer-refunds` is never used with an amount: the credit of 10.00 paid back, 0.00 left on it, a second refund refused, cash and the trial balance to the cent. (b) "Open over the limit" is pressed by the manager who drafted the order: show that somebody without that right cannot press it. (c) Neither journey takes the last live step back: show that it reads "Ready" again and the others stay live.
7. **Two controls go red for another reason than they claim.** Without `requireApproval` the next member is refused ("before the approval" where there is none); with `leaves` for the second way the hold gate refuses. Both stop at `assert.ok('change' in set)`, whose message begins with the same words as the expected text, so `approvals: ['Change']` and `'Open over the limit': 'holds'` are never compared. Say the refusal in `expected`, or ask the finished design.

## What was read and holds
- **Data only.** The fifteen steps are JSON; no name of a trade stands in runtime code. A second trade uses all of them with names alone.
- **Same doors.** Every part is drafted by the function behind its form, applied and parsed as any change, then saved by the ordinary `draft` with its review and approval. The form sends ticks and names only; an account role or an amount cannot ride along.
- **Rights.** No role is named or changed by a step. New actions bring new rights; the credit limit's review names the roles that hold "Open over the limit" and refuses an action that shares the right of Open. "Change" can only be let through by a decision, and an open order cannot be edited otherwise: these types are edited in their first stage alone, and opening more stages is refused beside an approval.
- **Around "Change".** Goods already taken keep their line from falling below them; an issued invoice stops it; a hold is let go and asked for anew.
- **Figures, checked by hand against the brief.** 20 at 2.50 = 50.00, billed and paid; 6 held, then 14 with 2 short; 60.00 invoiced and collected; one back at 2.50, credit 10.00; 15 on hand at 37.50; 160.00 against 100.00 is 60.00 over; both sides 110.00. Second journey: two back to the supplier, credit 5.00, 13 on hand at 32.50; 60.00 + 32.50 + 5.00 + 12.50 = 110.00 against 50.00 + 10.00 + 50.00.
- **Twice, or two people.** The same step on the same live design is one change, also for papers (their number comes from the content). A draft on an older design is refused as stale. A set is applied whole or not at all. Steps that lean on each other cannot stand in one change; the credit limit goes alone.
- **"Live"** is read from the design for steps that add parts. For the three that make record types it is read from the live change and the design, as the older six are.
- **Sign-in stays closed.** The Builder takes only the six older steps, names the fifteen as not open and refuses a post; worker and database are untouched. The panel needs the right to customize, for reading and for sending. All reads carry the company's own scope.
- **Written lists** in `built-in-orders-exit.test.ts` are unchanged.

## Filed
- The brief asks for the time from opening the starter to the last step live; the test prints it, the record does not say it. The size of the design after all 21 steps is not said either (the limit on this base is 7,667,712 bytes, no longer 4 MiB).
- Several steps in one change are also taken back as one: "Roll back the latest change" undoes the whole round. A half sentence beside "approve them together" would say so.
- "Change" exists for sales orders only; the table's row "Amend an agreed order with an approval" does not say that purchase orders have none.
- The steps speak of the starter's names ("Sales orders", "Purchase orders") also after the company renamed those types, and the papers print that heading.
- "Open over the limit" and "Change" count as there by their label, whatever stages they join; a company's own action of that name reads as the step.
- If a company makes a second type with the same form and labels, the newer one is read as the step, and later steps are offered for it.
- A paper whose label the company changed is offered again.
- A refusal thrown by a schema inside a part reaches the person as raw text (`draftStarterParts`, the catch).
