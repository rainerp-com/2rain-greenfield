Verdict: REVISE
a64f8f412dbb8d29e79855d039e99b2c9f665520

Third read of DOOR-2: the difference from bccdf71e3a. Git only; nothing was run. "Tested" below means that I read the test. RULE ZERO holds: which fields name a record is read from the design, no type or field is known by name.

## Musts

### S1-1c. A starting value still carries an app's tick into a colleague's record, from its second and third place
- **Place.** `packages/canonical-model/src/app-alone.ts`, `proofFields` and `gateIds`. A field that another record starts from is kept from an app only by `proofFields`. That takes the first place (`sourceFieldId`). The places after it, "where there is none, take it from ..." (`next[]` and `otherwise`), name theirs under the key `fieldId`, which `TYPED_FOR_A_VALUE` leaves out. `gateIds` does not look at starting values at all: `WORKED_OUT` has no `resolvedValues`. On a new draft `resolvedValues` counts as harmless, so the field may be written.
- **Harm.** A company sets: "Checked" on an order starts from the customer's "Checked", and where there is none from the job's. And: an order is saved only when "Checked" is Yes. The app may make jobs alone and makes one with "Checked: Yes". A colleague links an order to that job and leaves the field; it is filled with Yes and the order is saved. No person checked anything. This is S1-1 by a third road. It was there before this round; the first place is closed, so the others are an oversight, not a choice.
- **Cure.** In `gateIds`, not only for apps, because the webstore rests on it: where a rule or a gate looks at a field, or asks whether a link is filled in, and that field or link is one that starts, take all that it starts from. `startingValueReads` (`starting-value-schema.ts`) already lists the fields of every place. On saving do it in `takeLinked`, at a move in the last loop. Let `proofFields` use the same list.
- **Test.** In `app-alone`, through Customize: a field of type 2 that starts from a link and, where there is none, from a field of type 1; a rule on saving type 2 that reads it. That field is gone from the new record of type 1, for the second place and for the third. One control.
- Read from the code, not run.

### T-1. Another packet's test was written over
- **Place.** `test/unit/named-records.test.ts`. On bccdf71e3a and on main this is SCAN-1's test: "a lost connection while codes are looked up is thrown on, never 'no match'". This branch put its own test in the same file. The old one stands nowhere else.
- **Harm.** At the join it disappears from main without a conflict. If the lookup later swallows a lost connection again, somebody who scans a code reads "nobody has this code" and puts it on a second record, and no test turns red. The record even counts the file as passed.
- **Cure.** Put SCAN-1's file back as it is on main; give the new test a name of its own, and add it to the three lists that name test files (`package.json`, `reachability-producers.ts`, `repository-hygiene.test.ts`).

I do not need a whole read for these two: the difference of `app-alone.ts`, its test and the file names is enough.

## 1. S4-1 and S1-1b, by every way you named
| Way | S4-1: the yes shows what it is linked to |
|---|---|
| One link, or a field that names a record | **Cured.** By label and name, above the app's words, bound into the yes. Tested with the words naming the other order. |
| More than one hidden link | Cured: all are named in one sentence, and there is no yes. Only one is tested. |
| Hidden or renamed after the yes was shown | Cured: names are read again at the press; nothing is done. Both tested. |
| A record that is made from another one | Cured in code, by links and names; the test is the workflow's, not an app's. |
| Own records only | A link to somebody else's record: no yes. One gap, should 1. |
| A total in what is made | Nothing is written by it. One the person may not read is left out and never given a value. |
| A name or a count in a refusal | None. It says which field or link, never the name, an ID or how many. The app gets its one answer "nothing here", also for a wrong ID in a field. |

| Way | S1-1b: a total over linked records |
|---|---|
| Sum, count, smallest, largest; filter; period | **Cured.** The whole total is taken, link too. Tested through Customize, which does allow such a rule. |
| A link that is not shown, or a list that is ticked and its rows not | Makes no difference: the answer comes from the design, never from a role's ticks. |
| Own records only | The same. |
| A calculation over such a total | Cured: it is followed to the total. |
| A total of totals, of clocked time, of booked time, of what a button made | Customize refuses all four in a rule on saving. |
| A total over a record's own lines | Rightly free, and tested. |
| Through a starting value | **Open: S1-1c.** |

## 2. The shoulds that were ordered
| Should | Done | Test |
|---|---|---|
| Asks of a key that is ended at once lapse | Yes: ended by itself, or by a new key. One that runs out by plan leaves them. | Yes, all three; control |
| An ID in a field is looked up when asked | Yes, with the same check as a link | Yes: unknown, of another type, no ID at all; control |
| A move that got an approval or steps later | The old ask lapses, a new one moves nothing past the approval | Approval: yes. Steps: not tested, but they are in the text the ask is tied to, so it lapses too |
| Closed asks do not count for a shared record | Yes | Yes, waiting and after a no |
| A colleague's line leaves "Nobody has checked it" | Yes, and Undo leaves the draft alone | Yes, both |
| The sentence in the owner's yes | Yes | None. Fine for a sentence |
| An index for an act by its trail row | Yes | None needed |

## 3. The controls changed since
Each breaks one thing, and the step it names turns red by it.
- **The two without dollar signs** (`an-ask-outlives-its-app`, `a-stolen-key-goes-on-asking`): only the marked text got shorter; what is broken is the same.
- **Two steps more:** `a-link-that-is-not-told` also reddens the order line, where the number of the order is then missing; `a-yes-to-what-was-not-read` also reddens the renamed record, where the yes then goes through. Both are their own reason. So does `an-app-ticks-the-box` for the total.
- **New:** `a-total-lets-it-through`, `an-id-that-nobody-looks-up`: own reason.
- `undo-over-a-person` and `an-ask-outlives-its-app` follow lines that moved.
- One is loose: the second step of `a-link-that-is-not-told` expects "It makes: Sales order line", which is any red that prints this page. Better the sentence that is missing.
- That the runner accepted them I have from the record.

## 4. Rights, by the snapshot
**Nothing new or wider for any login.** The grants in migration 0404 are word for word those of bccdf71e3a. New, and for nobody to run directly: `program_act_lines_theirs` and `program_named_fields`. New: one column (`asked_with`, which key asked), its tie to the keys, one reason ("key ended"), one index. No new table, no new login. `program_unchecked` says one thing more to the same callers. Everything is still closed; nothing in the parts that start or open the door changed.

## 5. What the webstore's C6 and C8 wait for
- **S1-1b is there. They should still wait for S1-1c:** there a stranger would use it.
- **Where to ask:** `gateIds(design)` in `packages/canonical-model/src/app-alone.ts`. It is not exported yet; the word `export` is all it takes. The compiler asks it for each field and each link of the form. For links it asks `linkIsMoreThanAName` (`link-start.ts`) too, as `aloneActs` does.
- **Not** `releasedAloneActs`, and not `program_alone` in the database: they know only acts that a role for an app was given, so for a form they would answer with nothing. And not `aloneActs` alone: the form's one exception (what its named step asks for) needs the gate by itself.
- Today `gateIds` says nothing of starting values, not even of the first place; that stands in `proofFields`, which a form would not ask. That is why the cure belongs in `gateIds`.

## 6. What the cures made worse
- T-1, above. Nothing else that does harm.
- An app that asks for orders now has to be given contacts to read as well. It is said in the record and on the page for programmers; the owner should be told when ticking the role.
- About 45 ms more for each question. With 100 a day for an app that is nothing.

## Shoulds
1. **From one hidden record to another.** For a person who sees only their own records, two links to other people's records are both told as "hidden". If an act on a saved record moved such a link from one to the other, no change would be shown and the yes would be there. An app cannot set a link of a saved record, so today only a link that an act or a starting value moves could do it. Say "changed, and you may not see to what", and give no yes to an app's ask.
2. **A read of the links that fails** is taken as "no links" (`linksOf`, `read?.`). A link that the app named is still told; one that the platform filled in is left out in silence. Refuse the review instead.
3. **An ID of which the design does not say what it names** (the place of a goods receipt) is shown as an ID with a plain warning, and is not looked up at the ask. Honest, but the person cannot judge it. Say in the design what these fields name; then both follow by themselves.

## For the joiner
- Main has `test/unit/named-records.test.ts`: take main's file whole.
- 0404 exchanges one place in `shared_of_one_company` (0401) now as well. If a later batch writes that function whole, the installation stops with a sentence: carry the line over, do not take the check out.
- 0404 lands after 0408 to 0412: `program_guard_tables()` has to run after those tables are there and cover them.
- The check of who asks (`workflow_proposals_asker_check`) names seven things for an app now, with `asked_with`. The third kind has to leave them all empty.
- The count of classified controls (2,698) and the CI lists have to be worked out anew.

## Not read or not verified
- Nothing was run: no test, no control, no database.
- An ask that is being put in at the very moment its key is ended. The locks look right; I did not follow it for every kind of transaction, and it is not tested.
- An app's ask for a button that makes one record from another: not tried by the builders either.
- Of the webstore only its design (sections 8 and 16) and my own reads of it.
