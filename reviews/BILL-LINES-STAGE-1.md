Verdict: ACCEPT
b0b75501ce656cbf4f2bbbf26feb6f3c00c7882f

Round 3, short read (rounds 1 and 2: 98531b003 and 37f34647b, kept as .r1.md and .r2.md on the laptop). Read: 1e69d7705, 6dd7776a2 and b0b75501c, without the merge of packet/BATCH-258. Run: `stoppedSources` with node on 20 drafts of my own (catalog parser stubbed), and a count of every control's `original`. No database.

**In short:** both defects are cured, nothing that was right is broken, both controls are genuine. No blocking defect. Three odd corners and two join notes are listed below; none of them bills anything twice by a button.

## 1. The two defects
**A draft of which only a part is lost: cured.** The words are decided per button. Seen for lines without a stage beside approved time, lines and time with different stages (with and without a way back), a hand-typed line, and collected records. By reading, the named press does what is said: `docgen-bill.ts` and `docgen-time.ts` take off what is outside its stages, `docgen-collect.ts` takes off a record that left its stages, and all three save this also when they draft nothing. The same button cannot bill that part again in that stage: a live button's stages cannot be changed, and two buttons for the same lines and invoice type are refused. "Type an invoice by hand" is said only for the part that is lost.
**A refusal for another reason: cured.** The changed or removed line comes first with its own button, then the cancellation. In the review of Issue the ledger's reason now stands first too.

**Corners where the sentence does not quite reach its end (not blocking):**
- **Collected draft, A cancelled and B only closed.** The words say: press "Collect" to take A off, then "Reopen" B, then issue. "Collect" takes B off as well, because B is not in its stage at that moment. The press says a line was removed, but the invoice then goes out without B until "Collect" is pressed again. Fix in one line: say the move first ("Reopen", then "Collect"). By reading, that order works for lines and time as well.
- **Cancelled record, and the line that was changed or taken off is the only one.** "Press “Bill lines” first, then issue this draft" leaves an empty draft, which Issue refuses. The press itself says that nothing more is billed and to type by hand, so the person is not lost.
- **One record lost, the other not shown to this person.** The draft is called dead, though it may be freed once the hidden record is back in its stage. Who types all of it by hand could bill the hidden record a second time later. Rare; leave the hidden record out of "dead".

## 2. Broken by the change?
Nothing found. Cancel still asks the same comparison (`asDrafted` is the old code moved out of `billedNow`). A button for another type of invoice is rightly no longer named. Lines of Generate charges carry no stage and stay as they were. The old assertions of the PostgreSQL file are kept; its design was only moved into a shared helper, by reading.

## 3. Controls
`bls-freed-draft-called-dead` takes away the press, so every such draft is dead again; `bls-refusal-reason-hidden` takes away the refusal's own reason. Each removes the protection its test asks for. All 18 `original` texts occur exactly once. Not run.

## Join notes (batch 260)
Tried with `git merge-tree` against RETURN-CREDIT-1 c6c548481, INVOICE-WORDS-1 972595809 and BATCH-259 eb86cf374. The record now has all that round 2 listed. Still lacking, both with INVOICE-WORDS-1:
- **Its good sentence is always hidden, and git reports no conflict.** `surface-runtime.ts` merges clean. This packet's branch on `openItem.lineSourceChanged` returns before `plainRefusalSentence` is asked, and after a refusal `stoppedSources` now never answers empty. So "“Oak door” was changed by hand ..." is never shown. By hand: show `error.sentence` first and pass on only the words about stages and cancellation, not "Something this draft bills ..." or the customer and currency, or the page says the same thing twice.
- **A refusal for the stage cannot be told from a changed source.** Its `#suppliedFence` words the stage as `{ kind: 'source' }`: "What it was billed from changed ... Use “Bill lines” again to draft it as it is now, then issue". In a stage that is not billed that is untrue, and the assistant (`session.ts`, `#failedStepText`) says it without this packet's words. Give the stage its own kind there, worded by `billStop` or `stageRoute`; then "the stage first only when it is the reason" can be decided.

Conflicts by hand: RETURN-CREDIT-1 and INVOICE-WORDS-1 as listed in round 2 (`docgen-bill.ts`, `document-generation-draft.ts`, `linked-document-draft.ts`, `customize-screen.ts`, `component-registry.ts`, `app-server.ts`, `ai-draft-kinds.ts`, `surface-composition.ts`, `composed-application-runtime.ts`; INVOICE-WORDS-1 also `ai-draft.ts`) and the shard files. BATCH-259: `surface-composition.ts` and the shard files. `unbilled-lines-read.ts` never conflicts: the record's notes (b), (c) and `suppliedClaims` must be done from the list.

## Not verified
Nothing was run on PostgreSQL or in a browser: the 17 tests, the 18 controls and the gates are the lane's word. What each press takes off is from reading. The read behind a collected draft, and a changed customer or currency, has no database test, as the record says itself.
