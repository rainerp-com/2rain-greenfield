Verdict: ACCEPT
ab762a64477a5984476ddb589d65d882ea27866d

No musts. Read by git only: the difference from 7c625f117e and the record. I ran nothing; what the tests prove is taken from their text.

**What was asked**
- By hand, outside the books. Three parts, 20 each, counted 19 on Monday. Line 2 was counted again later, and 4 of line 3 were sold since. Line 2 is taken out and the count keeps Monday's moment. Post books one less on line 1 (19) and one less on line 3 (16 becomes 15); line 2 stays at the 19 of the later count. Right, and a test has the same sum.
- In the books, a taken-out line leaves the others to book only their own difference, once. If goods of another line were sold since, Post is still refused: see note 1.
- Two presses at once: both lock the count and compare its revision, so one wins. The same press sent again gives the same answer. Beside a Post, either the whole count is posted or nothing yet; never something between.
- Lots and serials: lines go by their own id, not by part, so the right number leaves. Tested with two of each.
- Rights: Return to counting, removing a line and Review are all three asked again at the press, in the same company. Without one there is no button and the press is refused. The control takes this check away and turns red.
- Figures: the press carries only the count, its revision and line ids. No figure can come in, and the other lines are not written. Lines of another count, a line named twice, or all lines are refused.
- Approval: a yes is bound to the revision and the exact input. Taking a line out raises the revision, so an old yes no longer posts; what is left is shown anew and needs its own yes.
- The line taken out is named after the press and kept in its own history. It can be counted later as usual, and does not stand as a count.
- Moves between own companies are named as such and still hold the count; what a merge carries on does not. Both right.
- Times for 2,000 lines (the record, one run, outside the books): Review 1.0 s, refused page 0.13 s, one line out 0.10 s, Post of 1,999 lines 23 s.

**Notes, none holds this up**
1. In the books the refusal says "take line 2 out, then post again", but a sale on another line since the count refuses it again, without naming that line. Nothing wrong is booked, but the person is sent in a circle. Name those lines too, or do not promise the post. Best next piece.
2. Post of 1,999 lines holds those parts for 23 s, so their sales wait or are refused meanwhile. This is older work of the kernel (300 lines: 4 s), worth its own piece before a large shop counts everything on one count.
3. The posted count does not say that a line was taken out; only the line's history does. One sentence on the count would help whoever looks later.
4. Not measured: 2,000 lines in the books, and many lines taken out at once (two checks a line).
