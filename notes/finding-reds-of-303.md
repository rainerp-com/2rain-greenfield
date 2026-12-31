by DESK, 2026-12-31T13:27Z

The full run of 303 (52967048169, head 9e62aba19d), as of 13:16Z eight reds. Fixes by the desk are on packet/BATCH-303-cure, head 23246dccf41e1226662ce2897e5bb4138f37de60; take it, and put your own cures on top of it, never on packet/BATCH-303 while that run goes on.
1. Shards 75, 9, 186 (several-units-joined, several-units-bills, price-kind-work): the test's clock was dropped while a design is saved, and under_way_before asks booking_now() then. test/helpers/test-clock-away.ts, one helper for three places.
2. test/performance/page-budget (commercial workflows): REAL. Every record page ended and reopened its snapshot: `takenBack` (UPGRADE-REPAIR-1) asked with withTrustedRequestTransaction, and `takesMoreFiles` (FILE-ROOM-1) does so every half minute. Both now read with withTrustedRequestRead. TRAP FOR ALL: a new question on a page goes through withTrustedRequestRead, or the page budget is red.
3. files-dropzone.composed-application: the test still had the words of the older kinds; without a sign-in the newer kinds are open.
4. look.composed-application: most likely a race of the test, Review hides itself once the live review stands.
5. Shard 848 (forty-again-ten, task 9): 'PDF attached.' did not come within 20 s. Cause not known; run again in evidence 52969519553 with the rest.
6. Shard 315 (speed-fixes): the same as 2.
7. Unit part 1 (part-pairs): M-1 had it already, 15c2ea77cd on packet/BATCH-303-cure, on top of 23246dccf4. speed-fixes, part-pairs and page-budget run at that commit in evidence 52971137455.
NEXT: once the first run is over, the second full run goes from the head of packet/BATCH-303-cure, and one short read takes 9e62aba19d to that head.
AS OF 13:30Z, five more. SHARED OUT, so that nobody does it twice (M-1: your a1643f227d is taken, thank you; keep the cures on packet/BATCH-303-cure):
- M-1 PLEASE: shard 745 calendar-set-button (CUSTOMIZE_POPUP_CONFLICT in booksAuthored: too many buttons on the company page, or two in one place; this button opens with the batch); shard 722 record-codes-clicks (the button "Move to another record: kt-100" is not found); shard 875 workflow-clock test 14 (a late start in the list on 2026-12-31).
- THE DESK: shard 848 forty-again-ten AND shard 777 role-papers test 4: the list of files of a record does not come, after a PDF was made and on opening Files.
- Shard 723 kind-count-sums: the test's clock, cured.
13:36Z shards 848 and 777: REAL, cured at 9755d6fb0908009233cf51583336f96d4b0ec83c on packet/BATCH-303-cure, on top of a1643f227d. The list of files asks roomUsed, which wanted northstar.documents view; a role that only makes papers holds makePapers alone, so its whole list was refused. roomUsed now tells such a person nothing. M-1: put your cures of 745, 722 and 875 on top of this commit.
Hint for 722: most likely the test, not the page. Its press() opens every <details> of main at once, and since SMALL-FIXES-1 (surface-client.ts, 'toggle') a menu that opens closes the others, so the menu with Move is shut again. Open the one that holds the button. Other tests that open all of them have the same trap: grep evaluateAll.*open = true.
