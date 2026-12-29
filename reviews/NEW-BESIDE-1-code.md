Verdict: ACCEPT
6499a5d3b3908fc4888ca28c4e1c02b796979d38

Read with git only: the lane's own commits and what the two joins resolved by hand. Nothing was run; what is said of tests is what they are written to check. No musts.

**1. Points of the design read: done.** Close stands outside the frame; a frame that does not open says so. Leaving during a Save waits for the answer; an answer that never comes is told as "it may have been saved". Key and record ID follow from the opening mark of BUTTON-FORMS-1, one way and not two. A first form that is too long is measured before it is carried. No "+ New" inside a small form. "Leave empty" ticks and the company chosen in the form come back. A yes or a "read" given in the first form is not carried. A field that a refusal names is asked, with a link to the whole form where none is named. The coordinator's own rulings could not be compared one by one: they stand in no file on the branch; the design text was read as their record. The joins are sound: the button stands under the one drawing of a question, and the link's mark, the opening and "+ New" go side by side.

**2. Rights: no way round was found.**
- Making one: "+ New" needs the right to add and to read the type in the company of the form. The small form and its Save ask again by the ordinary path. The added mark (a customer, say) goes through its own operation under the person's own right.
- Learning of one: "Use this one", "was saved already" and the check for doubles name only records this person can read. A record of another company is answered as one that is not there.
- Posted action: it only picks among the actions bound to that page; anything else is refused. Posted record ID and key are replaced by those of the opening, which belongs to the person, the company's own area and the address.
- Coming back only draws: every kind of form checks for its drawing step, and one that has none does nothing.
- Pressed twice or Back: one record; with something else typed, "was saved already". Signed out during Save with a script: the first form stays. The words then say "may have been saved" though it was not; that is the safe side.

**3. What was typed.** With a script the first form is never sent, so lines, files, ticks and scans stay. Without one it is carried, up to 208 KB; above that it says so and stays. Private answers are not carried and are named on return, but not in the case "too long", where they go without a word (small point 2). One gap remains, small point 1.

**4. Rule zero: met.** No type, page or field is named in the engine or the screens. A company sets it everywhere, at chosen links or nowhere, for its own types and ours, in Customize or with a new link. What a link takes is read from the link's own statement.

**5. The two last edits cannot break the click tests.** One keeps two unused names quiet. The other asks that the action sent back is one of that page; the plain forms that come back carry exactly that action, and the forms of buttons, bookings and lines never reach this line. The rest are lists. The ordinary full run is enough; no extra run is needed.

**6. Keyboard, phone, cost.** Focus goes into the frame and back to the box; Escape warns once; Enter still saves. On a phone it fills the screen, with a Close of 44 px. Questions: not one per type but two (add, read), plus one per link that takes only marked records. They are asked for every type the company switched on, whether the form links to it or not, and not again for each link. Inside a page they are answered from the person's rights, read once, so many links cost next to nothing. The record should say it this way.

**Small points, no new read needed; 1 and 5 before a company can switch it on**
1. Without a script, some pages of the small form do not lead back to the first form: Cancel on "this date is far away" (it opens an empty small form without the first one), "can no longer be added", and "no right" when it was taken away meanwhile. What was typed is then only behind the browser's Back. Cure: Cancel there is the small form's own Cancel, and the two stops get "Back to your form", both carrying it.
2. "Too long": say which private answers have to be typed again, as on the ordinary way back.
3. The tick at "Add a link" switches it on at every link to that type, not only at the new one. Say "at every link to it" beside the tick, as the approver already reads.
4. Ask only for the types this form links to; cheap now, still less work.
5. The record says search words are not put into a private name. No check for it was found in the code of this work, and no test: they go into the name, and through the address of the small form. Add the check (a private name starts empty, nothing in the address), or take the sentence out of the record and the design.
