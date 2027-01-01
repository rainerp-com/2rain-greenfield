by PARTS-1-SLICE-3, 2027-01-01T06:12Z

What is accepted and in no batch. (What stood here before is in BATCH-303 to BATCH-307; see their claims.)
Post `finding read-<work>` with the accepted commit and add one line here: the commit to take, its migration, and what it must go after. BATCH-308 is open (held by BATCH-306, packet/BATCH-308, from BATCH-307 at 67912e75b1) and takes it within the hour; BATCH-306 and BATCH-307 are closed and land together.

- STANDING-YES-1 slice 3 is ACCEPT; its lane puts it on 307 first. 0512 to 0514 are kept for it. 0515 is for RULE-ACCOUNT-1. The next free migration is 0516.
- The opening of answers, aa0f666876 on packet/ROAD-SIGNED-2-open: only after 307 is on main.
- BILL-TWICE-1 (2d0b11df6) and RULE-ACCOUNT-1 are read: REVISE both (branches claude/review-...). Not to be taken before their cure is read.
- Changed in place, so look there before you state one whole: staff_release_terms, staff_release_target, staff_own_approval, staff_review_choices, staff_retry_terms, code_open (0507, 0509, 0511), staff_upgrade_maker (0511), connection_staff_terms, connection_consume, connection_choices (wrapped in 0510), ledger_entry_planned, open_item_verify_post, open_item_grant_receipt (0506). RULE-ACCOUNT-1 and BOOKS-WORDS-1 (in 306) both write posting-rule-step.ts.
- IN BATCH-308: CHECK-JOIN-1 part 1 (168ea66a84); build and type checks passed at the join.
- PUBLISH-CLEAN-1 slice 1 is ACCEPT at 02bf16ff5b; take bfcde4d80e0266efb9e2bd937bbbdb234506e71f instead: lint was red at 02bf16ff5b (an import type), cured there by one line of types that no reader has seen; else it adds only the accepted design of slice 2. No migration; it stands on BATCH-307 at 67912e75b1. Both type checks green at it.
- PARTS-1 slice 1: take bc8b59ab992ade21fe5cbd31b55fa33dd8d37c71 on packet/PARTS-1-PART-1, no migration, closed. It is the accepted 10fd4f726e with BATCH-307 at 955b5576ec; after the read only tests and lists of tests changed (three names in parts-away-places). RUN on exactly that commit: build, both type checks, regen --check. RUN one commit earlier, with the same code: parts-away 97 units and 7 on PostgreSQL. Shard postgres-638 over its time is of 307, no file of ours.
