Verdict: ACCEPT
bf21626664e6c6130e14a6107d49b2e49f333310

Delta from bcfaa62806. Independent Git read for the checker that stays closed. No tests run on this lane.

## Findings closed

The record a button makes keeps its own origin. Its source keeps a separate mark that the button is used. In `config-walk.ts` lines 679–682, 1451–1500 and 1653–1664, cancellation follows the origin link back to that source. A visit made by another visit can make its own return. If the walk has no room to follow the return it says so. The unit case tries the second press before and after cancellation, tries it once more on the occupied source, then asks the replacement for a third visit. The store proof now performs cancellation, replacement and the next press.

In `config-check.ts` lines 817–823 and 863–898 the check keeps full role keys through company filtering and exclusion, then looks up the design's own key. Two different stored versions no longer match. The new unit case excludes the old version and then the actual replacement separately. No live grants changed.

## Before opening

Prove the real role change through the store with an active holder. Remove an unrelated right while keeping the action. Compare the actual press with what the checker reports when the exclusion still names the earlier stored role. A design alone does not establish which stored version somebody holds. This read does not accept opening the checker.

## For the owner

No new database function, table, role, login or right. This change affects advice about a second press and who can act. Bad advice could still mislead someone who depends on an unverified role change. It writes no posting and grants no permission.
