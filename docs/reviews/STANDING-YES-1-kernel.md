# Read of DESIGN KERNEL STANDING-YES-1 at 8b5aced415

ACCEPT WITH MUSTS. Read at 8b5aced415, `docs/execution/packets/STANDING-YES-1-kernel.md`.

The core holds: there are exactly five places, and the third arm only answers for a use taken in this transaction. The gaps are in what is counted, in the rights, and in the lists of places. Reading only; nothing was run. TypeScript files are in `packages/postgres-provider/src` unless said otherwise.

## MUSTS

**M1. The amount of an act that makes only a journal is counted by nothing that is named (sections 6, 9, 11).**
- The accepted design (section 5) reads `total` from the open item. Its section 10 gives `total` to `turnBack`, `costsWait`/`costsBack`, `moveMoney`, `becomeEquipment`/`backToStock`, `postBankLine` and `recognizeOverTime`/`reverseRecognized`. These write a journal and no open item (`packages/canonical-model/src/step-catalog.ts`: `moveMoney` "as one posted journal", `turnBack` "the exact opposite of a posted journal").
- `writeOff` makes a credit note, and the same section 5 refuses "a credit".
- Example: a yes for `moveMoney`, 200.00 for one and 1,000.00 a day.
  - Either every honest transfer is refused, because there is no open item.
  - Or it is signed with `none`. Then a taken-over page server posts 5,000.00 between two own accounts, and only the number of acts is counted. "The sum of a day" in section 6 is then untrue for most of slice 4.
- Smallest cure: a table of act and counted table. For journals, count the debit side of all entries this transaction wrote in that company, in one currency. For `writeOff`, count the open item that goes down. Run control 6 once for a journal.

**M2. `standing_may(company, permission, resource)` loses the operation (section 4).**
- It is said to be the second arm of `billing_has_grant` (0291:26–31) taken out. That arm accepts only entries with `x->>'operation' IS NULL`, which are reads and gateway boundaries. The act's own right is listed with its operation, and 0245 says such an entry answers only for that operation.
- Copied word for word, `ledger_may(…journal_post…)` in `ledger_apply_turn_back` (0402:152) says no, so every honest act is refused.
- With that condition dropped, a right signed for one operation answers for another under the same lease. Example: the right to post, signed for the journal of a transfer, also answers for a second kind of posting.
- Cure: accept entries without an operation, or with an operation that is in the pairs of the ask taken now. `ledger_repeat_may` (0363:76) already carries such a `step`.
- `booking_may` (0352:1538) and `booking_require_permission` (0050:235) take the actor as an argument. The new arm must also ask that this actor is the caller.

**M3. For stock, the insert check cannot be written as described, and the names do not match (sections 2, 3).**
- `inventory_document_grants` (0099:7) and `inventory_legacy_grants` (0104:9) have no `request_key`. "`request_key` is the key of that proposal" cannot be asked for two of the six tables, and one of them carries slice 3.
- For older stock the audit row and the receipt carry the capability as `action_id`, not the operation:
  - `inventory-posting-service.ts`:2188–2194
  - `stock_finish_legacy` 0420:237–238
  - `own_equipment_book` 0406:1531
- The grant carries the real operation. An honest `becomeEquipment` is therefore refused by `standing_attribution_guard` (0245:440, `standing.notListed`). If somebody signs the capability's name instead, a transfer, an adjustment and a correction all share it.
- Cure: say what binds these two grants (record, revision and digest are there). Let the pair hold both names, and let the commit check also compare the grant's own `operation_id` with the pair.

**M4. Rights functions are missing from the seven, and one of them opens more than the holder has (section 4).**
- `own_equipment_may` (0406:1344) asks `stock_part_person` (0306:74), which needs a membership and refuses whoever is not a person. `becomeEquipment` and `backToStock`, both in section 11, can never succeed.
- `stock_cost_right` (0414:51) asks the right in every company where the caller has a membership.
  - A robot has none, so only company `c` is left.
  - Example: an owner of company A who is ordinary staff in company B, without the right to see costs there. The rule refuses them in A as well; their robot passes and books 3,400.00 at cost.
- `stock_cost_owner` (0413:94) asks for an owner's membership and is reached from `stock_difference_costs_read`.
- Cure: name these three. For a standing yes, take the holder's companies and roles, not the robot's.

**M5. The list of places that ask for a token and a person is not complete (section 3).**
- Executors missing:
  - `stock-adjustment-press.ts`:196 has its own `HUMAN` check, `channel: 'UI'` and a grant id of its own. `own-equipment-step.ts` uses it.
  - `custody-capability-executor.ts`:399–411.
- The acts themselves sign a token before any executor is reached, so `standingProof` never gets there:
  - `journal-turn-back.ts`:436, 461
  - `own-money-journal.ts`:162, 183 (used by `moveMoney`)
  - `write-off-step.ts`:321, 369
  - `own-equipment-step.ts`:526
  - `open-item-step-engines.ts`:101, 380
  - `company-act-step.ts`:349, 808
  - `gathered-cost-step.ts`:234
- `issueConfirmationGrant` refuses a scheduled run and a program (`packages/runtime/src/semantic-operation-gateway.ts`:2513). An honest `turnBack` stops there, and so does `prepareIssueConfirmation`, which ends in the same function.
- The count for `inventory-posting-service` is 1, not 3. Only line 3298 asks for a person; 3914 translates a refusal and 3990 is a missing issuer.
- Cure: list them all. Put the proof in the one place where an act gets its yes, not in each executor.

## SHOULDS

1. **Let the third arm also see the grant's key and record.** `invocation_answers(i)` gets only the invocation, which has no key. With two proposals of one yes leased, a grant for B passes the insert, and the arm says yes because A was taken under the same operation. Section 3 leaves that to `standing_ask_guard` of slice 2. By its description that guard looks at audit rows and receipts, not at grants, and I could not read its SQL.
2. **`standing_yes` only beside a robot of that very authority.** Nothing named refuses it on a grant for a person, an assistant or a workflow. For bookings no commit check would notice: `approving_human_id` would just stay empty. One condition in the same trigger is enough.
3. **Names.**
   - `open_item_note_void` (0323:180), `open_item_bill_again` (0323:222) and `open_item_credit_free` (0333:301) store the holder's name in tables that keep no `standing_yes`. The words must be found through `invocation_id`.
   - Readers missing from the list: `open_item_voids_of`, `open_item_freed_of`, `open_item_lines_let_go` (`open-item-voids.ts`:193–247, `let-go.ts`:24–37).
   - `apps/web/src/journal-reversal.ts`:92–93 prints "confirmed by" and "approved by … with the journal itself" around the name, so those words must change too.
   - The names of 0132 and 0139 are now read in `linked_step_runs_for` (0293:1079) and `booking_linked_state` (0356:803).
   - Readers of `initiating_human_id`, which 0245:433 forces to be the holder: `record_change_people` (0298:49), `record-changes-read.ts`:186 and 584, `press-told.ts`:225, `field-changed.ts`:70, `line-maker.ts`:20.
   - Say which `channel` such an act has. `record-changes-read.ts` calls it a person unless the channel is WORKFLOW or SYSTEM.
4. **Left-over grants.** Ledger, open item and older stock grants end after 15 minutes. I saw no end in `inventory_lock_document_grant` (0281:15) or `booking_apply` (0397). They stay tied to the robot, operation, and record or input, and a new use must still be taken and counted. Binding the robot's grants to the attempt, as 0105 already allows for ledger, open items and bookings, would make them worthless outside their own transaction.
5. **The insert check must not lock `standing_yes_asks` or have a foreign key to it.** The grant is written on a second connection while the first may hold that row. The request would wait for itself, and PostgreSQL cannot see that.
6. **Locks (section 7).**
   - "As in slice 2" is not so: the accepted design (section 4) puts the counter before the act's locks, and this one puts it last. Choose one.
   - "Last" is not true either. At the commit, `stock_movement_complete` (0420:53–55) takes the company's row and the cutover key, and `booking_stock_left` (0352:1353–1358) takes `booking_resources` rows with a 700 ms limit.
   - I found no circle that surely closes, between two programs or with a person. Such a wait ends in a refusal, and a refused proposal is not tried again. Force the other constraints first and count after, or write this down.
7. **Posting day.** `ledger_apply_turn_back` (0402:162–164) takes any day from the original's day to today. A program can turn back an October journal in October while the use counts in December. Allow only today, unless the signing says how far back.
8. **Controls (section 9).**
   - 1 and 2 are probably stopped first by slice 2's guard or the insert check, and 4 by the check that ends a yes when its holder lapses. Each needs the exact refusal word and a test that reaches its own check.
   - 5 cannot go red with an empty column, because the insert refuses that. Use a grant naming another live yes of the same robot.
   - Not proven by any: each rights function alone (honest act passes, other company or operation refused); a left-over grant under a second lease; a booking whose approving person stays empty; two at once on the locks.
   - The test that a person's posting is unchanged is there. It should name all five places and the three booking functions.
9. **ADR-0073 has a second sentence that becomes false:** "Every other operation a person confirms stays refused for a run: issue, void, a price, a stock movement and a booking."
10. **Smaller.**
    - Leave custody out: no act in section 11 uses it, its executor is not listed, and `custody_permitted` is only called by `custody_lock`. That leaves four places and five tables.
    - Leave `row_makes` out: `row_make_keep` itself refuses whoever is not a person (0439:156), and I found no act that needs it.
    - Check whether `tax_granted` is needed beyond the preview.
11. **Section 1, "it can post nothing at all", is too wide.** For older stock outside the books no grant is written, so none of the five checks looks. There it rests on the gateway, 0245 and slice 2 alone. Say so.
12. **The five expressions are five different texts,** each there exactly once. `custody_verify_event` (0108:317) has the sides reversed. The exchange needs its own text for each.

## Checked and found right

- **Only five places.** The last definition of every function was searched for the approving person and the kind of principal; there is no sixth comparison at the commit. `open_item_verify_target` and `open_item_consume_leg` (0183) only compare the two halves with each other.
- **Null cannot pass against null:** `human_id` is NOT NULL on all six tables. The new column is protected, because the triggers against changes compare the whole row.
- **Savepoints:** rolling back undoes the taken row while the transaction number stays, so the arm finds nothing.
- **Stop or loss of rights in between:** the authority is held FOR SHARE up to the commit, so a yes cannot end halfway.
- **Other company or tenant:** refused by 0245:437–439 and by the grant's own keys.
- **Kernel checks untouched:** closed periods, balance, back-dating and "going past a check". An amount above the company's approval limit still refuses a robot (`inventory-posting-service.ts`:6875).
- **A person's posting:** the first two arms answer first, so nothing changes for it.
- **Role exclusion of bookings** can be asked of the holder, since `standing_live_grants` returns the role.

## Could not check

- The SQL of slice 2 and migration 0470, whose way of exchanging texts is cited. Migrations at this commit end at 0469. What I say of the guards, the count and `taken_xid` rests on the design's words, including whether two leases of one yes can be open at once.
- When a custody grant ends.
- Whether any act in section 11 reaches `open_item_bill_again`. If one does, `time_holds` (0133:115) also asks for a membership and would refuse.
- The second half of the guarantees page; I read about half.
