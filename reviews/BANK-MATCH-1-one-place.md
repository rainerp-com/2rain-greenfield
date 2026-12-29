Verdict: REVISE
99ccc7f5cd9c09ae55303532845452cd2705a6ec

Read with git only. The shape is right and CURRENCY-1's four asks are in. Four sentences are missing; with them all three lanes may build, and no further read of this section is needed.

## What must change
**1. A use taken back has no place that says so.** Class d wants an entry "which names the rows taken back", and the check at commit wants every consequence's uses to "stand and name it back". But a journal entry has one record and no list; the row beside the use is append-only, one per application, and already names the FIRST entry; and after the undo the use does not stand. So the check refuses every undo, or proves nothing. Also "undone once" cannot be asked of the entry: one loss covers three bills, bill 1 is taken back today and bill 2 tomorrow.
**Cure.** One more column, CURRENCY-1's: `undo_entry`, empty at first, set once and never changed. Class d is held to the row, not to the entry: every row taken back in this act of that paying paper has its `undo_entry` set to this entry, the entry is their stored cents turned round, and a row is undone once. The check says "stand" for class b and "are taken back" for class d. `bank_match_sets` holds the undo entry in the same way.

**2. Class a leaves out the most usual customer's payment.** It asks for a debit of cash. A customer's payment may also go to undeposited funds (the offered default in `linked-document-draft.ts`), and be banked later. USD 1,000.00 by cheque, issued and used in one press with a loss of 30.00, is two entries: refused with `ledger.oneEntryPerTransaction`.
**Cure.** "Debit cash or undeposited funds."

**3. A write-off or credit in another currency can miss by a cent, and then refuses.** Invoice USD 333.33 at 1.35 carries 450.00. USD 0.01 is paid; what is left, 333.32, carries 449.99. A credit of 333.32 at the paper's rate is 449.98. The use then has a gain or loss of 0.01, so the press writes two entries, and a credit note is in no class.
**Cure** (here and in CURRENCY-1, section 2): a credit that is issued and used in one press takes its home cents from what the paper lets go, not from the rate. Then no consequence arises and no class is needed. This also holds for the write-off with tax of TAX-ENDS-1.

**4. The order of locks leaves out `bank_receipt_lock`,** which section 2 makes shared by match and void. Today it is taken AFTER the writer's counter (0199 says so). A match that takes it before writing a fee waits for the counter while a void holds the counter and waits for it: the database ends one of the two.
**Cure.** "...the entries; `bank_receipt_lock`, by entry; the totals, last", and whether an entry is dead is asked again after it.

## May they build on it?
- **CURRENCY-1:** yes, with 1 to 3. In its own page it changes one line: the undo is of the day of the press, not of the first entry. That is right: the payment's void is of that day too, and a finished month keeps its figures.
- **DUE-PARTS-1:** yes. "Payable only once it stands on the paper's own control account" closes the hole.
- **TAX-ENDS-1:** yes, with 3. No third reason is right.
- **The card:** right. No row while it takes home money only, and refused before money is asked for otherwise.

One sentence to add, not a must: a press that turns entries back writes no new ones (0273 accepts nothing beside its opposites). So "undo and match anew" in one press works only where the undo writes no entry; otherwise two presses.

## The other three musts of the first read
- Must 1, classes and the undo's day: in, with points 1 and 2 above.
- Must 2, dead entries and the void of a matched payment: in, whole.
- Must 3, rivals from both sides, papers beside entries, within the difference: in, with four parts said openly.
