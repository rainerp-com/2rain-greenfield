Verdict: ACCEPT
e838c1f83e8338db2362cfb5be829785686aa621

Code review, round 1. Read: this packet's own changes on LEDGER-ENTRIES-1, and what LEDGER-ENTRIES-1 did after its ACCEPT (up to 4e26e9f7d).
Reading only: I ran no test, and there is no finished GitHub run of this head.

## Is this a safe and finished base for both trial lanes?
**Yes, for the press and for the undo.** The press writes a unit out at cost and an issued invoice, both or neither. The undo writes their two
opposite entries on one day, both posted or nothing. Neither lane has to touch the kernel. What each lane still builds is its own caller:
- both follow the header of entry-plan.ts; test/helpers/mirror-undo-world.ts is a whole undo that can be copied;
- Lane B's list has no step that voids or puts back. It widens its steps and calls the same door. The header says so;
- the caller must show mirrorRefusalSentence. Without it a person reads a technical word;
- the time on the put-back must be the moment of the press. If the same item moved since the review, the person reviews again.
Condition: join it with a green GitHub run. The lane's gates are from its sandbox only.

## Blocking defects
None found.

## The five design changes and the rulings
1. Two posted mirrors or nothing: a deferred check at commit counts posted mirrors only. A closed today or an inactive stock account is refused at the
   door before anything is written, with the account or the date named. Alone, a put-back is still held as before.
2. One day: compared at commit, and it must be the day of the press.
3. An entry undone already does not make the plan speak; the operation says its own words (openItem.recordChanged, openItem.applied).
4. The writer compares the original's ID, its document and its kind. A credit note, a supplier's bill and a carry-in are refused.
5. A slip held and released later is found by the entry of its release.
0273 leaves ledger_write_entry, ledger_plan_entries and the two single undos alone. The branch without mirrors is 0272's text.

## Worked by hand
- 9,400.00 and 11,300.00: void 4000 D 1,130,000 / 1100 C 1,130,000; put-back 1200 D 940,000 / 5000 C 940,000 (cents). Every account is back.
- Two people: the second waits at the stock key, then meets a changed invoice revision. If he skipped the locks, the invoice row is asked for and he
  reads "try again". Two unique keys stand behind that.
- A slip released between the door and the posting: the door counted one entry, so no plan stands and the old guard refuses the second mirror.
- A plan of new entries and one of mirrors refuse each other in both orders. An older program never calls the door; the new column has a default.

## The small rest of LEDGER-ENTRIES-1
Done as ruled: the warning for an action's own posting rule, the open draft locked first with the sources of its lines, the true wording, and the
three missing controls. The named item now stands on no slip line, so its control is genuine.

## Notes, not blocking
1. When the door counts fewer than two entries it checks nothing. Example: the invoice was issued at zero, and the cost account is inactive. The press
   voids the invoice and the put-back is held, as by the two buttons. Only one entry is concerned, so no half of a pair. Say it in the header.
2. A list locks the open draft and may then withdraw a stale line of it. Somebody who edits that very line holds the line first and wants the draft
   (ADR-0094 point 9). The database ends one of them; nothing is written and the list says "try again". Bill by hand already has this order. The
   sentence "no row of a record is left to wait for" is not true for that line.
3. The merged part is tested with a stand-in, as the record says. One undo after a real merge would close it.
4. A refusal by the old guard inside the put-back arrives as INVENTORY_POSTING_STORAGE_REJECTED. Only a caller that forgot the door meets it.

## Controls
29 new and five re-pointed. Every mutated text stands exactly once at this head, every kill is named, and by reading each one removes what it
says. The lock classes, the commit check, the day, the kind of the original and the once-only rule each have their own.

## Join notes
- Migrations 0272 and 0273: about a dozen open packets also use 0272, and EVERY-LINKED-1 and MANY-MAKERS-1 use 0273. LEDGER-ENTRIES-1 goes first and
  0273 must stay behind it. Evidence files, the guarantees and the records name both files.
- A later packet that changes which entries a plan accepts starts from 0273; one that changes the writer starts from 0272.
- Counters: controls 1861, the schema snapshot, shards in ci.yml, the unit list in package.json.

## Not verified
The count of controls; the peak size of the test database; a real merge before an undo; the trial's hidden examples, which I did not open.
