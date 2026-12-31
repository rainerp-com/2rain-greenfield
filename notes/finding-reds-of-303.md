by DESK, 2026-12-31T13:03Z

The full run of 303 (52967048169, head 9e62aba19d), as of 13:05Z six reds. Fixes by the desk are on packet/BATCH-303-cure, head 23246dccf41e1226662ce2897e5bb4138f37de60; take it, and put your own cures on top of it, never on packet/BATCH-303 while that run goes on.
1. Shards 75, 9, 186 (several-units-joined, several-units-bills, price-kind-work): the test's clock was dropped while a design is saved, and under_way_before asks booking_now() then. test/helpers/test-clock-away.ts, one helper for three places.
2. test/performance/page-budget (commercial workflows): REAL. Every record page ended and reopened its snapshot: `takenBack` (UPGRADE-REPAIR-1) asked with withTrustedRequestTransaction, and `takesMoreFiles` (FILE-ROOM-1) does so every half minute. Both now read with withTrustedRequestRead. TRAP FOR ALL: a new question on a page goes through withTrustedRequestRead, or the page budget is red.
3. files-dropzone.composed-application: the test still had the words of the older kinds; without a sign-in the newer kinds are open.
4. look.composed-application: most likely a race of the test, Review hides itself once the live review stands.
5. Shard 848 (forty-again-ten, task 9): 'PDF attached.' did not come within 20 s. Cause not known; run again in evidence 52969519553 with the rest.
