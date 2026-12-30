Verdict: ACCEPT
4b249caa46d03ed63284075463e9c514348a8714

Fourth read of DOOR-2: the difference from a64f8f412d. Git only; nothing was run. "Tested" means that I read the test. RULE ZERO holds: no page, and no type or field known by name.

## Musts
None.

## 1. The two musts of the last read
**S1-1c, a starting value carries an app's tick into a colleague's record: cured.** `gateIds` and `proofFields` take the places from the design's own starting rules (`startingValues`, `startingValueReads`), the list by which the platform reads them. There is no list of names.

| Way | Now |
|---|---|
| "Checked" starts from the first, second or third place, and a rule on saving reads it | All three kept from the app. Tested, through Customize |
| A link that starts from another record's link, and a rule asks whether it is filled in | The same, all three places. Tested |
| The same where a move or a button waits for it | The same. Tested at a move, with a rule put into the design by hand |
| A set lowest value, a mark-up table, the price on a price list as a source | Kept back; in the same list. Not tested by themselves |
| A source that itself starts from another record, or is a total or a calculation | Followed until nothing new is found. In code, not tested |
| A rule that reads through a link that was itself filled in | The links it may be filled in from count too. In code, not tested |
| A rule on what stands beside the value ("comes from", "looked up") | Counts as a rule on the value |

The test turns red for its own reason. The new control `door-2-a-start-lets-it-through` leaves only the first place, and the test stops at "place 2"; that was exactly the fault. The older controls that redden it too stop at "place 1", each by what it breaks.

**T-1, the test that was written over: cured.** `named-records.test.ts` is the same as on main, byte for byte. The new test has its own file, unchanged, and stands once in each of the three lists.

## 2. The shoulds of the last read
| Should | Now |
|---|---|
| From one hidden record to another shows no change | In the record, not built |
| A read of the links that fails counts as "no links" | In the record, not built |
| The place of a goods receipt is not named by the design | In the record, not built |
| More than one hidden link | Tested: both links are told, neither record by its name |
| The loose expectation of the control on a link | Now "the number of the order is missing" |
| Steps that a move got later | Only half: should 2 below |

All three that are not built may wait: an app cannot set a link of a saved record, the second needs a read that fails, and the third is said to the person in plain words.

## 3. Does the cure bring anything wrong
- **No right is wider.** The difference has no migration, no snapshot change, no function, login or table. Everything stays closed.
- **A person can write all that they could.** Only what an app does alone, and the words of its role, go by this.
- **An app can write less:** a field that others start from in the second or third place is a person's now, also where nobody waits for it, as the first place was already. If such a field must be filled in, the app asks for the whole act. That is the safe side.
- **No other company's data:** it reads the design, no records.

## 4. What the waiting pieces need
**C6 and C8 can go on.** `gateIds(design)` is exported from `packages/canonical-model/src/app-alone.ts` and now answers by itself for starting values. `linkIsMoreThanAName` is exported from `link-start.ts`. The form asks the first for each field and each link, the second for each link. Two things `gateIds` does not say, and the form has to settle for itself:
- **The lists behind a price.** The record says so. The simplest: no form for strangers on a type that a price is looked up in.
- **Which record is read, two links away.** A rule "a visit is saved only when the customer of its job is Cleared" keeps "Cleared" back, but not the link from the job to its customer. The same holds for a starting value that goes one link further. No false tick comes of it: the customer that is read really is cleared. But a stranger could say whose job it is. Let a form for strangers set no link that such a rule or starting value goes through, except the ones the platform sets.

## 5. Does the record say what is true
Yes, as far as reading shows it, with one sentence to correct: "a move that got steps later" (should 2). What it says it left out is left out as it says.

## Shoulds
1. **`fills` holds fields that the platform does not fill.** It is worked out as "a proof, and not the app's to write", so what others start from stands in it now from every place; the first place did before. `program_act_write` takes any value for a field in `fills` on a new record. Through the door an app is still refused. Only an answering part that is taken over could write "Checked" that way, on a new draft, and the owner's table says that it cannot touch another field. Put into `fills` only what a rule writes on this very record.
2. **"Steps later" is tested with the steps of an approval** (two approvers, one after the other), not with other steps that a move does. By the code the old ask lapses there too, since those steps are part of what the ask is tied to. Say in the record which steps were tried.

Neither needs another round before the join.

## For the joiner
- `named-records.test.ts`: nothing to choose, it is main's file.
- Still true from the last read: the exchanged place in `shared_of_one_company`, `program_guard_tables()` after the tables of 0408 to 0412, the check with the kinds of asker, and the counts and CI lists worked out anew.
- `gateIds` is now shared by the door and the site. Whoever adds a new way to work out or fill in a value adds it there, or both open together.

## Not verified
- No test, control or run by me; that ten controls on this file and the PostgreSQL files passed, and that the shipped application comes out the same, I have from the record.
- The nine architecture tests that need Docker have not run on this head; the full run has to show them.
