Verdict: REVISE
77c865d22b9c032ecef4298fdae70e90af7c5dfa

**For the owner.** 1. The idea holds: the 37 old repairs stay, a new one is asked, and a full must waits until no record lacks it.
2. Three things hurt. If the must is a LINK asked "when next edited", the old record cannot be edited any more and nobody can choose the link. Somebody who may not see the box is told to fill it in.
3. And one door is open: a single new box with this choice goes live in the real sign-in, though you were told it is closed.
4. All three are small to cure. No question is yours.

RAN = pressed here on PostgreSQL 16, types of my own (tests in `CHANGE-MUST/`, copy them to `test/postgres/`; those of the musts are red today). READ = read in the code.

## Musts
1. **A link asked "when next edited" shuts the old record (RAN, `read-must-link`).** An old Zorble, then `addLink` Shelf, `required`, `olderRecords: 'whenEdited'`. Every edit: "“northstar.app:relation.custom_zorble_shelf” must be chosen now. Choose it first, then change the rest." The type has no action that chooses it (create, update, archive, restore, Close), and an edit that sends the link along is refused. The text for the approver says both things in one breath: old records "keep it empty and cannot be given it yet", and each "is asked for it when somebody next edits it". The lane's own test has only `newOnly` for a link, and fills it in by SQL.
   *Cure:* refuse `whenEdited` on a link unless the link may be changed later (`declareLinkLater`, `changeableLinks`), in `addLink`, `markOlder` and the compile check, and refuse taking that off while it is asked. READ: links on lines are chosen at the start only, so there always. Say the link by its name (`relationLabels`), and take the old sentence out of the text where the new one stands.
   *Test:* the first subtest of `read-must-link`, turned into "is refused when drafted", and one with the link changeable.
2. **The word is open in the real sign-in (RAN, `read-must-signin`).** Nothing opened, a single `addField` with `olderRecords: 'whenEdited'`: the worker PREPARED it, it was approved, and it is live with the mark. In a set it is refused, rightly. Why: `staff_change_admitted` says yes to every single `addField` of the form before it asks `staff_member_closed_part`, and the worker asks `holdsClosedPart` only of a kind that is not on its first list. The check of the page (`changeIsOpen`) does refuse it (READ), so no form sends it; but both walls behind it let it through, and the record says both are shut. `addLink`, `addRecordType` and `addLineTable` are shut, alone and in a set (RAN, `read-must-walls`).
   *Cure:* in both, a single `addField` with a closed part is refused: `AND NOT staff_member_closed_part(change)` in that line, and `holdsClosedPart` beside `partWaits` in the worker. *Test:* `read-must-signin`; `closed-parts-in-sets` should ask each part alone too.
3. **Who does not see the box is shut out (RAN, `read-must-hidden`).** A role that edits Jobs, does not add them, and from which "Code" is hidden; "Code" is asked when next edited. That person changes the name: "“Code” must be filled in now. Fill it in with this change." Filling it in is denied. So they can change nothing on that record until somebody else does, and they learn the name of a box that is kept from them.
   *Cure:* `hidingProblem` refuses it for a role that may EDIT, as it does for one that may add, when the box is `whenEdited`; it runs both when the role and when the box is changed. *Test:* `read-must-hidden`, turned into a refusal at the draft.

## The questions of the order
- **Who counts on it.** The mark beside "may be empty" is the right way round. RAN: a total over the marked box of lines is refused in words; an old line is asked by its name and then saved. READ: posting, budget, totals over days, reports take "required" from the same word. The reader script is green (RAN); it counts lines per file, so one swapped for another in the same file is not seen.
- **Every way of writing.** RAN again, green: form, past the form, file, button, engine with its own insert, app, workflow. READ: person outside. NOT CHECKED: merge, a paper read by the AI.
- **Go-live.** RAN: a save half done in that second is counted (1 record, refused); saves running beside it, refused with their number; another own company's and an archived one are counted; another customer's is not and does not stand in the way. The lane's two controls: red for their reason and restored.
- **Time of the count, everybody waiting.** RAN: 0.84 s for 100,000 live and 50,000 archived records without it.
- **Set-ups of today.** RAN: three whole designs compiled (the shipped one, one with roles, one with a posting rule) have no question of the new kind. A plain `required` change is as before.
- **Ordinary save.** RAN, 300 saves a round: each commit alone, 16 rounds, 21.3 ms before and 19.7 ms after; side by side, 8 rounds, about 5 % slower after. This machine scatters more than 2 %, so I neither confirm nor deny that limit; a save sends as many statements with the mark as without (the lane's test, RAN again).
- **Functions (RAN).** `musts_lacking`: runtime and verifier logins, asks for the company of the request, gives numbers only. `must_label`: module runtime and runtime (and two projection logins through them), gives a label. `only_tried`: nobody. No older function loses a line: two are changed in place.
- **RULE ZERO (READ):** no type, page or trade named.

## Shoulds
1. **What a go-live only tried can come back (RAN, `read-must-second`).** Ten such records stay archived without the value. Restoring one is "saved": a live record without a full must, which a total that trusts it leaves out unsaid. The migration says nobody ever saw one, but a list has "Show archived" (READ). It is a test record, so no must. Cure: a restore asks what is a full must.
2. The refusal says "Fill it in on them" also for records that are archived, or of a company the person may not see. Say how many are archived, and that some may be elsewhere.
3. The edit form does not show that a box will be asked; it is learned from the refusal (READ, `layout.ts`).
4. The step back over records that lack it is as the lane says (READ); keep it on the list.
