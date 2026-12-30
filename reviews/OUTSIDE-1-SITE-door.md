Verdict: REVISE
6ae45acdaa4726be3ea5ca4799169a9321df7152

Read: section 8 of `OUTSIDE-1-SITE.md` alone (and what it leans on in 7, 9, 11, 16 and 18), against DOOR-1 and DOOR-2 at 2870fe2b82, with a look at slice 4 (dc2388958f). Git only, nothing run. RULE ZERO: held in section 8, no type, page or trade is named.

# The answer

**May the site save a stranger's request as a program of the company? Yes. May it do a step beside it? It need not, and so it should not.** With the step left out, DOOR-1 stays as I accepted it: a program makes a new record in its first stage, and a person takes it further.

**The simpler way, with what is there.** What a guest began stands in `outside_begun` until it is sent, so a request exists as a record only once it is sent. Its first stage IS "Received"; nothing has to be moved there. The form still names a step of the company, for example "Take it on", but only as **the list of what is asked**: at the saving, in the same transaction, `whatIsNeeded(type, step, record)` is judged on the new record with its lines and files, and if something is missing all of it is undone and the page says what. The step itself is done by a person, and is judged again then. Checkout, block and guard stay as designed; what goes is a new power of a program. If a company wants no step, the form asks for what is ticked on it.

# Musts

**S8-1. No step by the site.** As above. The step is not a small widening. `program_act_write` writes one record for a call, and refuses whatever is not in its first stage afterwards; that refusal is what keeps a program from ever moving anything. And a step brings its own followers: what a workflow does at that stage, what a rule books there later. "The owner's passkey is the yes to it" would hold for the design of that day, not for what the step grows into. Cure: the paragraph above; "and that one step" goes out of section 8, 16 (C8) and 17. If a step is wanted later for a reason not in this design, it is a design of its own.

**S8-2. A stranger never fills in what a person has to answer.** This is my open must S1-1 of DOOR-2, and M3 before it, by another door. The form exists to fill in what a step asks, and section 8 does not say where that ends. Example: "Identity checked", "Insurance accepted" or "Checked" stands on the request, a later step or the saving of the order waits for it, and the stranger ticks it.
- Cure: the compiler refuses a form with a field that a gate looks at (`gateIds`, with S1-1 cured: moves, buttons, approvals, and a save rule of another type through a link). One exception: what the step that the form names asks for, and only where it is something the sender can say or bring (a text, number, date or choice filled in, a file, a line, words agreed to). A gate that wants a **certain** answer (this yes-or-no is Yes, this choice is Accepted) is never on a form, also not from that step.
- What another step, an approval or another type's rule also looks at stays closed even then. A change of the design that makes a field such a gate closes the form until a new passkey.
- Test: made-up types, one field for each kind of gate. One control.

**S8-3. A function and a guard of its own, not the app's function made wider.** The two are not alike:
- One act there is one record; a request is a header, up to 50 lines, files and the mark. Loosening "one record for one call" would loosen it for every key.
- All guests are the same program, "the site". The rule "a line only under a record this program made and nobody changed" would then let one stranger's call add a line to another stranger's request. And "a record in its first stage" would let the site change one that is there.
- The guards of DOOR-1 name the login `north_star_program`: the net over all tables (`program_guard_tables`), `program_call`, and each function that writes. The desk's login `north_star_site_desk` would stand outside all of them.
- Cure: one new definer function, for the desk's login alone, that shares the small helpers of 0404 and asks again itself: door open and form as signed, restore number, guest, limits, first stage. **It only makes, never changes; header, all lines, files and mark in one act, and never a line later.** The desk's login has no right to write a table, stands in the net over all tables, and at the commit an act that is not whole leaves nothing. Table, columns and company come from the release and the door, never from the caller. The functions of an app are not touched.
- Controls: a second record; a line under another guest's request; a change of a request; a table of the platform; half an act.

# The conditions, one by one

| Asked | Condition |
|---|---|
| Which step | None is done. One is named as what is asked; a person does it |
| Who named it | Whoever drafts the form; the owner signs it with the passkey, and any difference waits for a new one. The history of the request keeps which signed form it came by, so it can be found who allowed it. The owner is **not** named as the one who did it |
| What the key can do beyond it | There must be no key: the site as a program has no key that DOOR-1's front would take, does not stand among the apps with "New key", and cannot `do` or `ask`. Its role reads only what the signed questions rest on. A guest's cookie sends its own basket and nothing else. The answer is the random word, never the record's ID or revision |
| Once only | The act's key is made in the database from the row that was begun, not taken from the page alone: all guests are one program, so a key by itself would give one guest the first answer of another |
| Limits a day | For guest and company under a lock in the database, in the same transaction, counted by requests; what is refused or sent again is not counted. The company's number is never empty here: 200 to start, because strangers send. Told on every page when it is far above usual, with "Close the form" beside it |
| Undo | A request is put away whole, with its lines, by a person, as long as nobody worked on it and nothing was made from it. Many at once by ticking |
| The history's word | "Sent from outside, on the site of the company", with the random word and "who it is was not checked" or "signed in". Never a colleague, never "Automatic", never the name of an app, and never the name the stranger typed as if it were known. The word on the page: "Sent by somebody outside. Nobody has checked it." It goes when a colleague changes it or takes it on |

# Does it weaken what I accepted, or the two open musts?

- **DOOR-1 and slice 2 of DOOR-2:** as written, yes (S8-1, S8-3). With the cures, no: nothing of them changes.
- **S1-1 (a rule of another type opened by an app):** it is the same hole, and here a stranger would use it. The form must rest on the cured `gateIds`, so C6 and C8 wait for that cure, not only for "DOOR-1".
- **S3-1 (the list "What apps did" shuts):** 200 requests with up to 50 lines each are about 10,000 records a day. If each were a row in that list, five days would fill it, and the owner could take back nothing of any app. So a request is **one** row, in a list of its own or as one act, and the cure of S3-1 (days, cut in the database) holds for it too.

# Shoulds

1. **Workflows.** "Begins by a request only if its approver said so" is right. Let the approver read there what the workflow does by itself, and let it hold for whatever starts later by that record too (a date on it, a condition), not only for its making.
2. **The price said.** It is written by the desk and not by the stranger, but on the record it looks like any amount. Name it "said on the site", and let no approval by amount go by it.
3. Section 8 says the lines come "from which shown views": let the new function ask again under the lock that each named record is still shown, as the reader does.
4. Section 18 asks whether DOOR-1's function takes a step beside a new record. It does not, and after S8-1 it need not. Take the point out.

# For the owner

What a stranger sends lands in your list as something received, and a person of yours takes it on. The site itself moves, books and approves nothing. What still needs your yes is the login of the desk (question 5), nothing more than that.
