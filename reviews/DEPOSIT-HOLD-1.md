Verdict: ACCEPT
45e4ef55eef2501354481e00142f8dfa0bd228d4

Round 2. Read: 6de53f897..45e4ef55e (3 commits, 14 files) and the code it relies on, by reading only. Nothing was run.
Also compared with origin/packet/BATCH-252 at 331600a0f, which already contains this tip.

## Blocking defects

None.

## The two round 1 defects

- B1 (the same money held twice, or paid back while held): closed at the cause on every path the signed-in product offers (R1 below).
  - `#refuseUnvoidedHold` (`open-item-capability-executor.ts:1230`) refuses a credit while a hold it funded has a released
    line and is Open or Partially settled. It sits in `#apply` (`:2432`), after the item rows are locked. A second hold,
    a refund and an invoice payment all go through `#apply`; release takes the same locks, so it cannot slip between.
  - The review step (`:1658`) refuses the same thing before the person confirms.
  - Scenario 1 now: receipt 300, hold, release, second hold of 300. Refused; liability stays 300. Scenario 2, refund of
    300 in the gap: refused. After the void the receipt is free again.
  - No lock-out: the hold's void needs only Open and nothing applied, and is dated today or later.
  - The hold type has no retire action, and a type's posting cannot be declared a second time, so the check cannot be edited away.
  - The page counts only the funded part as held; released money is its own line, outside the total. A voided hold has
    balance zero and shows as given back in full. The held and released sums together equal the liability.
- B2 (one hold counted once per link): closed. Only `heldForRelationId(hold)` counts, once per hold type, and the
  Customize checker uses the same function.
- The new tests fail without the fix, by reading: the PostgreSQL test expects all three refusals between release and void
  and a liability of 30000 after them; the unit test adds "Related order" and expects one entry.

## Migration 0219_open_item_plan_intercompany.sql, line by line

- It renames `open_item_post_role_plan` to `open_item_post_account_plan` and puts a new function under the old name. The
  old body is not retyped: I compared the two snapshots and only the name differs, so every earlier rule stays
  (closed books, forward date, stock-line expense, line roles, tax allocation, scale, one-account rule).
- The only caller is `open_item_post_counter_plan` (0188), PL/pgSQL, which looks the name up at run time, so it reaches the
  new function on both of its branches. Nothing later on this branch or on BATCH-252 (0219 to 0225) replaces either one.
- The plan is returned unchanged, digest included. Preview and posting both run it, so an account set aside between the
  two is refused at posting. A void does not run it, so an already posted document can still be voided.
- The refusal fires only when a leg's account is one of this company's designated accounts and the account map does not
  name that account for the same role, qualifier and currency (or any currency). Tenant, environment and company are
  bound on both tables. The error text has the form the account guidance page already reads.
- Row security on the designation table is set the same way as on the account map the old body already reads.
- Rights: not SECURITY DEFINER, `search_path` fixed, EXECUTE revoked from PUBLIC and both runtime roles on both
  functions; the snapshot shows only the owner. No table, grant or lock is added.
- The other places that pick an account by themselves (carry-in 0155, recognition 0198) use control, equity or income
  roles, which cannot be designated; posting rules (0210) use the account map only. So the coverage claimed is right.
- Number: 0219 is taken on BATCH-252 by `0219_staff_settle_failed_go_live.sql`. BATCH-252 already carries this file as
  `0226_open_item_plan_intercompany.sql`, byte for byte the same, last in order, and its control entry points at 0226.

## Non-blocking notes

- R1 (low, not reachable by clicking today). The check knows only the application type of the hold's own issue. If the
  hold type had a second application type from another posted credit, that credit could settle a released hold, be
  released again and then be refunded, with 300 still booked as held. `applyDeclareOpenItemApplication`
  (`open-item-role.ts:426`) and the binder admit such a type; its "every application is a target issue" rule is read only
  when the posting is declared. The signed-in path stops it: review admits only change sets it can rebuild
  (`customization-service.ts`, `KIND_NOT_ADMITTED`; also on BATCH-252), and the receipt form never lists a hold as
  something to pay (`staffSettlementTargets` skips `issueApply/v2`). Only an operator's own release could do it.
  Follow-up before any wider change set is admitted: loop over every `openItem.apply/v1` whose target is a hold type.
- R2. The receipt itself can be voided between release and void. The liability and an open 300 on the customer then stay
  until the hold is voided. Disclosed; refusing it with the same sentence would be better.
- R3. The migration changes all open-item postings, not only holds: a company whose only "other current" account is an
  intercompany one now gets a refusal instead of a wrong posting. Right by N3, and worth a line in the release notes.
- R4. The record says "All seven controls ran red"; there are now eleven, and its last commit says the PostgreSQL runs are
  in progress. Its record-claim still names head cbf7705b6 and leaves out the migration, the snapshot and the executor.
- R5. On the payment page the new refusal shows only after Confirm; the preview still opens. Nothing is written.
- R6. The setup text and the record send the person to "a choice in its account map". I found the engine operation for that
  (`ledger_map_put`) but no page under `apps/web` that offers it. A company whose only liability account is set aside, or
  that has two, is refused by name and cannot fix the map by clicking. Name it as an operator step, or queue the page.
- N1, N2, N4 and N5 of round 1 stand as disclosed. N2 (which liability role) is recorded as the owner's ruling; I did not
  see that ruling. N3 and N6 are done.

## Controls

- All eleven `original` texts occur exactly once. So do all 164 entries in `test/evidence` that point at the files this fix
  changed, and the same 165 on BATCH-252.
- `released-hold-not-held-twice`, `released-hold-not-applied`, `one-hold-counted-once` and `intercompany-account-not-picked`
  each remove the protection they name, and the test then goes red with the named message.
- `record-counts-live-holds-only` now guards the right total. The two over-wide claims of round 1 are reworded truthfully.
- `released-hold-not-applied` claims every use but its test proves the invoice; the same line serves the others.

## Join notes

- The executor, `surface-contract.ts`, `open-item.ts`, `customer-credit-refund.ts` and the unit test on BATCH-252 are
  identical to this tip. The PostgreSQL test differs only in its shard line (27 to 195).
- `CLASSIFIED` in `expected-red-live-target.test.ts` goes up by one here; the batch needs its own count.

## Not verified

- Nothing was executed: no test, control, typecheck, migration or browser page. The three new PostgreSQL controls and the
  longer `staff-held-money` test need a green run (the batch's full CI) before the merge; I saw no result for them.
- That no existing test posts to a designated account without the account map; CI will show it as a named refusal.
