# CONTROL-REPAIRS-1 — checks for twelve failures on main

Status: BUILT, twelve original checks reproduced and restored
CI tier: pull request

Only tests and their expected failures change. No product behavior, access,
database object, installer setting, workflow or gate changes. Nothing opens.

Run 53059728853 found twelve cases where a deliberate mistake failed to
produce exactly the declared failures. The existing runner still requires
each named test to fail for the stated reason, every other test to stay
green and every test to pass again after restoring the original code.

## What changed

- A hidden place must give the same answer as a missing one. The company
  switch checks the live release while the switch holds the lock. The
  restart check still verifies both roots after the switch.
- Standing approvals check the unsigned proposal count and the currency
  counters directly. The race and the agreed totals finish first.
- List imports finish before checking the earlier page. A database probe
  rolls back even if the forbidden insert succeeds. The currency check
  distinguishes typed balances, an uploaded list, old papers and a closed
  sign-in. The resumed list must start with only the agreed papers.
- An app withdraws its unanswered request during cleanup. The permission
  check has its own record and revision. File tests finish their own reads.
- The fixed choice is checked after publication and after adding a rule.
  The tree proves the figures with matching record IDs in two companies.

## Focused verification

The branch began at 21ab3b1c80. The four groups were dispatched separately.
The figures below count tests that failed as declared, then tests that
passed after the original source was restored.

| Control | Run | Failed as declared | Restored |
| --- | --- | ---: | ---: |
| role-tree-hidden-place-chosen | 53111940520 | 1 | 8 |
| company-root-is-live | 53111940520 | 1 | 9 |
| sy1-nothing-without-a-signature | 53111940520 | 1 | 20 |
| sy1-one-currency | 53111940520 | 2 | 20 |
| bs3-put-away-over-a-list | 53112031123 | 1 | 5 |
| bs3-an-old-stop-told-again | 53113037402 | 1 | 8 |
| bs3-another-currency-agreed-to | 53113037402 | 4 | 7 |
| b303-an-app-asks-and-the-person-gives | 53114549256 | 1 | 18 |
| file-search-needs-the-right-to-open | 53112216774 | 1 | 23 |
| file-missed-own-records-only | 53112216774 | 2 | 23 |
| rf1-fixed-choice-goes-live | 53112311763 | 2 | 5 |
| under-other-company-counted | 53112311763 | 5 | 6 |

The two neighboring controls in 53112031123 caught an ordering dependency.
The second pass at d2d81080ee checks the balances before resuming and
checks the closed sign-in before telling the installer to open it.
Run 53113037402 reproduced and restored both neighboring controls.
The changed-list control had three declared failures and eight passes
after restoration. The currency-access control had one and seven.

Run 53112216774 exposed a shared revision. The fresh record passed in
53114549256. In that run a neighboring DOOR-2 change also removed text
needed to install migration 0498. This is a separate repair in BATCH-310
(see 53116077250). Formatting and lint passed on the changed files.
