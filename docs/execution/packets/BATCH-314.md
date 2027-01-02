# BATCH-314 — Change or end what a company added, and keep what happened

Status: BUILT. Its independent reads end with ACCEPT at d32e4faad0.
CI tier: pull request

## For the owner

Whatever a company added to its live setup, it can change or end from today, and
what was saved stays. If a form now needs a reason, the review shows which older
records lack one, who may fill them in, and does it only after a yes. Ending a
calculation keeps its last answer. Whoever asks for a right back must hold it.

What is in the books stays as it was posted. A ticket of 30 cannot have a line
changed under it because the rule was replaced, the version was taken back or a
calculation ended. It asks for its reverse step first. A calculation that issued
bills take an amount from cannot be ended.

All of this is closed in the real sign-in. Only the protection of posted records
works for everybody from the first day, because it refuses and opens nothing.

## Pieces

| Piece | Read | Migration |
| --- | --- | --- |
| CHANGE-1, CHANGE-MUST, CHANGE-ACT in CHANGE-JOIN-1 | ACCEPT at f5585eb349 | 0549, 0550 |
| CHANGE-RIGHTS-1, CHANGE-RIGHTS-DB-1 | with the join | 0551 |
| CHANGE-FILL-1 to 3 | with the join | 0552 |
| CHANGE-VALUES-1, -VALUE-RIGHTS-1, -VALUE-OWNERS-1, -SIGNED-VALUES-1, -HIDDEN-SCAN-1, -FORMER-SCAN-1 | with the join | 0553 |
| CHANGE-COUNT-1 to 5, CHANGE-MONEY-WORDS-1 | with the join | 0554 to 0558 |
| CHANGE-RULE-WORDS-1, -PATH-1, CHANGE-RULE-THEN-1 with -HOLD-1, -SOURCE-1, -LINES-1 | with the join | 0559, 0560 |
| CHANGE-BANK-SCOPE-1 | with the join | None |

Where older records may lack a box that new ones must fill, the setup check asks
it of each new record, and never takes it for certain of an older one.

Two reads of the joined work at 4613e321e8 found four musts. Reads of the cures
found four more at 3bb90a6b63, three at dc2a5c98aa, two at 4d440489f8, two at
69283050aa and one, in a test, at 74278f9b67. The cures are in CHANGE-RULE-THEN-1 and
CHANGE-COUNT-5, and the read at d32e4faad0 finds none left.

## Database and access

No new login, role or business permission.

- 0549 adds `without_words`, `release_asks` and `asks_otherwise` for the database's owner alone. It writes `under_way_kept`, `under_way_before` and `move_approvals_taken_back` again and changes `move_approval_answers`, `staff_member_closed_part` and `staff_part_waits`: a request whose action asks something else now is taken back, and its owner is told.
- 0550 adds `only_tried` (private), `musts_lacking` (may be run by `north_star_runtime` and `north_star_activation_verifier`) and `must_label` (`north_star_runtime`, `north_star_module_runtime`): how many records lack what becomes a must, and what its box is called. It changes `staff_change_admitted`, `staff_member_closed_part` and `staff_part_waits`.
- 0551 adds nine private functions, `staff_live_history`, `_places`, `_forms`, `_holds`, `_needs`, `_returns`, `_refusal`, `_holders` and `_current`: what an ending gives back, and whether its author holds it. It changes `staff_review_refusal`, `staff_release_terms` and `staff_activation_approved`, and the last is now marked VOLATILE, as one that may write.
- 0552 adds the tables `older_fill_runs` and `older_fill_rows`, which no login reads or writes, with their triggers and private functions, and two rows that say what erasing does with them. `older_fill_start`, `older_fill_take` and `older_fill_mark` may be run by `north_star_runtime`: one confirmed answer for older records, each written by an ordinary edit.
- 0553 changes `staff_live_holds` and `staff_live_needs`: typing a number that was calculated needs the owner and the right in every company.
- 0554 to 0558 add seven private functions that count what still rests on a part. Nothing calls them yet.
- 0559 adds the private `posting_rule_source` and changes `posting_rule_step`. 0560 adds `posting_rule_types`, `posting_rule_standing` and `posting_rule_then`, run by `north_star_module_runtime` and, in a live call alone, by `north_star_program`. CHANGE-RULE-THEN-1 says what they tell.
- 0561 writes `open_item_adopt_whys` (0522) again. It adds up the uses of money once for all older papers, not once for each. The list of 5,000 took 3.2 s of the 5 s it may take, and was refused on a slow machine; it takes 0.6 s. The answers are the same. Its own read says ACCEPT.

## What the first whole run of the three batches found

Run 53226757211 at e57583005e, request 410. Each is cured in the batch that made it.

- **Three faults of the product.** The tables of 0552 were not closed to the login that answers an outside program; 0552 now closes them. Two columns of `stock_back_numbers` (0531) had no answer for erasing, so no rule for erasing could be signed; they have one. A button that a scan starts for some records only did not open, because its condition was asked as a part of a page with nothing in it; the page itself leaves out such parts now.
- **One slow list**, cured by 0561 above.
- **Tests that did not know the joined tree.** The lists of the door and of release evidence name the functions of 0528 and 0560, with an independent read for the second. Tests about records that a go-live only tried start from a program of before the trial places. A kept yes and its approval name one design. The bill of a company that is not here cannot be identified.

## Before any of it is opened

- Counts of older records (`live-change-numbers.ts`) ask neither the company nor whether the person may read the field.
- The review names five of the things people may do again and does not say that there are more.
- An ended calculation does not tell the approver which other rules trust the number.
- Whoever calls a count of 0554 to 0558 first proves access to its whole scope and counts again under the release lock.

## Test it yourself

CHANGE-RULE-THEN-1 has three steps in Customize. The rest is closed: run `test/postgres/live-values.test.ts`,
`test/postgres/live-joined-1.test.ts` and `test/postgres/live-change-posting.test.ts`.
