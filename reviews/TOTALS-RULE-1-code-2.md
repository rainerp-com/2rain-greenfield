Verdict: ACCEPT
b5c48e006bcd30b9c83d349ee7280cc16984a345

Read: the lane's own difference since 31d7ab2883 (6b07c0958f to the head; the merge touched only the test lists by hand). Reading only; nothing was run. Times and red runs below are the lane's own.

## The two musts
- **A, two at once pass the limit: cured.** `takenSavepoint` copies all an act noted (locks, place in the order, first figures, rules for the end) before the savepoint and puts a fresh copy back at every way back, so it holds for a third and fourth try too. The next try locks and reads again. The wrong "before" figures (a record that was over) go back with the same copy.
- **B, a passed-over step leaves its rule: cured** by the same helper in `linked_move_optional`.
- **Nested savepoints: right.** A row of a file, a starting value and an optional step each restore their own copy; the starting-value savepoint is never opened inside itself.
- **Other ways back.** I read the places the new test lists as "by hand". Each only reads, uses up approvals, writes rows no limit can count, or stands outside an act. The reasons hold. A new place is red until it is named or uses the helper.

## The short points
- (a) An optional step that takes too much is passed over, judged by what was there when it began; the act still judges the whole by its first figures. Right.
- (b) At the end the record is read again, for actions and for records the press made. Right.
- (c) Ten database functions are named with reasons. I searched the others that build their statement as text and found only reads.
- (d) All totalled links are locked together in one order, for single writes and lists. Types without any limit keep the old way, where the database ends one of two; nothing wrong is saved.
- (e) A busy row is undone, waits and is tried again three times, on every way a file writes. The wait now ends before the row's own time.
- (f) The three sentences are there and true.
- (g) Offers 473 ms; fifty lines on 100,000 counted ones 324 ms. Counting once a list is safe: the record stays locked from the first line to the last, and each try starts a new count.

## The controls and tests
- `totals-rule-notes-go-back` takes out the one line that is the cure, and both its tests can only be red for that reason: the slow save makes the two people overlap every time, and the archived paper is asked after the step has noted its rule.
- The changed older controls each still match their line exactly once (all 497 controls on the changed files were counted).

## Did the cure open something new? Nothing that does harm. Small things, no new round:
1. A rule on an action that wants a total and also a field "still empty" that the same action fills in can now never pass, because the end reads the filled field. The card says "as everything then stands", but its warning names totals only. Add the field to that warning when the card is next touched.
2. A record that stays busy through all four tries is still shown as a wrong row, with "somebody else is changing". Acceptable; the file can be brought again.
3. A limited record whose other total is held by somebody may now be told "somebody else" at once in a list, where it waited before. Nothing is saved, and pressing again works.
4. "A busy record is not a refused starting value" is a good find without a test of its own. The line is plain; add one when that file is next opened.
5. The three re-pointed older controls were not run again; the nightly run will show them.

General blocks: no type, page or field is named in the code. No permission and no migration was added.
