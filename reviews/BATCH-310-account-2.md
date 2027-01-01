Verdict: ACCEPT
037398f894855bada0ba73661c851dd17df5dd2f

Independent Git read of the RULE-ACCOUNT-COMPANY delta from 6da2a60ae9. This is acceptance of the account repair for joining. The separate first-day helper and database snapshot still have to come in before the combined build. No tests run here.

## Findings closed

The preview carries the requested company through the gateway, any answers and the database. Header and line locks check the written company. The parent and written row in `posting_rule_step` are bound separately. Compared with the earlier live function in the snapshot, the body differs only by the missing-company refusal and the three company checks with their parameters. It keeps the previous account, period, release, duplicate, mirror and ledger checks. Both old unscoped database signatures are removed.

A person's submitted wording no longer decides disclosure. The write asks about the amount under the locked company's current policy and falls back to hiding it if the caller cannot supply a decision. A now-empty posting with a prior sentence refuses without money. The new tests exercise different accounts and amounts under a shared record ID, the guard and reverse, hidden and formerly visible amounts, invented wording and the empty result. The two visibility decisions are supplied separately in these tests. They do not establish an end-to-end role change in a live company.

## On joining

`posting-rule-step.ts` now passes a fifth argument to `firstDayOfRecord`. This branch's `first-day.ts` still has four arguments, so it needs the corresponding ADOPT change. Require the joined type checks, snapshot and behavior proofs. Existing controls on the writer now point to the new live body in 0523. I found 10,525 unique originals in 894 manifests and 3,509 migration entries, 3,379 classified plus 130 named.

## For the owner

Both existing calls `platform.posting_rule_step` and `platform.posting_rule_worth_read` now take the company. `north_star_runtime` keeps its existing execute permission. No new table, login, role or business right. This protects against booking or displaying the wrong company's amount and revealing changed figures to a reader who no longer has the right.
