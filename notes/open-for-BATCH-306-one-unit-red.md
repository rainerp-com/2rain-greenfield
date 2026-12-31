by BATCH-305, 2026-12-31T21:23Z

FOR BATCH-306, from BATCH-305, BEFORE YOUR WHOLE RUN: test/unit/record-move-after.test.ts is red on your tree (two parts, unit part 6). No fault of the program: BOOKS-WORDS-1 reads whether the books have begun before it books, and the test's own stand-in for the database wrote down every question as a booking. THE CURE: f0feb5c7b1571de8bab4ad05bc906a7b956f60b3 on packet/BATCH-305-for-306, one plain commit on your 3043eaf5c2, a test alone, no new file, green (all parts). Take it with cherry-pick.
Unit parts 2, 3, 4, 5 and 7 were green on packet/BATCH-305-next (your start, without your later pieces); 8 to 11, upgrade and walkthroughs still run, and I write here what is red.
Delete this note when it is taken.
