Verdict: REVISE
2e185492aa1c0ca5a43f1c24741e56f37a4312a6

Independent review, round 3 (rounds 1 and 2 are kept as `.r1.md` and `.r2.md`). Range: 972595809, 2aa52e79d, f8788630c, 84747da9b, cdc21e493, 3c6775d22, 8555b7f45 and 2e185492a. The tip had not moved when I finished. Nothing foreign was merged since round 2: the branch still carries RETURN-CREDIT-1 b30e1ad74, and that join is owed.

Both defects of round 2 are cured as the ruling words them, and the money holds. One defect remains: round 2's defect 1, for a rental rule with several prices. The fix is one line, and the branch needs another commit for the join anyway.

## Blocking

**Under a price rule with several prices (day, week, four weeks), typed words that name another machine stay on the invoice, and nothing says so.** `open-item-capability-executor.ts`, `keepTypedWords` (`says`); `billing-generate.ts`, `replacedCharge`.
- The rule is now: where the button writes nothing, look at the whole billed record; where it writes something, compare only its words. For Generate with two or more prices the button does write, but only which rates it used and why (`timeChargeWords`). Those words never name the record. So they are "the same" when the record bills another machine, and nothing else is asked: `bills` is only the quantity.
- Scenario, by ordinary pages: a hire "Loader 7" with day, week and four-week prices. Generate drafts 1,000.00. The person types "Loader 7, first four weeks". The hire is corrected to Loader 8, same dates and prices. Issue refuses and says to use the button again. Generate drafts the line again with "Loader 7, first four weeks" and no note. Issue succeeds: invoice, PDF and customer link name the wrong machine.
- Run: the real `writeSuppliedDraft` of this SHA on a stand-in database. One price: line blank, words quoted. Several prices, same steps: "Loader 7, first four weeks" stored, nothing said. That Generate really drafts the line again after such an edit is from reading; the lane's one-price test shows the same path.
- Fairness: the ruling says "where the button wrote nothing", so its letter is met, and the record lists "a typed addition that only another text of the record contradicts stays". For "Lamp" with a serial number that is a fair limit. Here the button says nothing at all about what is hired, which is why the one-price rule was put on the list. Round 2 (and so the ruling) named only the one-price case. Several prices are the usual rental rule, and the lane's own new test types "First four weeks, tower 3" on one.
- Fix: `says` may count only words that name what is billed. Let the supplier state it (required, like `replaces`): yes for Bill lines and Collect, no for Generate. "Bill what was taken" writes only quantity and slip, so no there too, if simple. Not for Bill time: its claim keeps no revision, so every press would drop the words.
- Tests: the one-price test of `invoice-words-charges` once more on a rule with several prices: another name, another linked record; and a stage or a form saved as it was keeps the words. One control that lets rate words count as naming.

## 1. Round 2's defects
- **Defect 1, a button that writes nothing: cured** for Bill lines, a name not found or not readable, Collect and one-price rules. Any text, link, number, date or choice of the billed row that changed blanks the line and quotes the words; a stage, a yes/no or the line's place does not. A revision without a change document counts as a change, which is the safe side.
- **Defect 2, "Ready to bill": cured.** The list shows the press's notes beside the amount, escaped; who may not read invoice lines gets the sentence without the words.
- **Small ones: cured.** No name in a field that must be unique, and the preview says so. "Drafted anew" and "went with the lines that were taken off it" are two sentences, and equal words are not quoted.
- **My own model.** The packet's real writer, claim record, change check and sentences on a stand-in database; the oracle is mine and does not use the packet's rules. Random orders of draft, type (two text fields), clear, change the source (ten kinds of change), change an amount by hand, take a line off, remove the source, switch the button between words and none, draft again. Five kinds of button, about 75,000 presses. No words of another thing kept, none lost unsaid, no line missing or double, every amount right. With the new comparison taken out, the same model reports 1,558 cases, so it can see the defect. For slips, time and charges the oracle knew only what those buttons compare; the case above was tried by itself.
- Issue, void and credit were not in the model; that code is unchanged since round 2. After a void or credit a line is drafted without a predecessor, so it gets the button's words.

## 2. Who sees a name
Right as in round 2. The new code copies no new value into a line. A quote goes only to who may read the invoice's lines, on the list too. Texts of the billed record are compared inside the database; no value comes back.

## 3. Issued invoices
Their words are stored on the line. Nothing in this range writes an issued line. A renamed or merged item does not change them.

## 4. Nothing right was broken; the controls
- Bill time: a line whose time is now part of a longer one counts as drafted anew. If two old lines become one, the second is quoted as "gone". Harmless.
- All 23 controls find their text exactly once and remove what they name. So do all 197 controls of the repository on the files this round touched.
- **One gap:** both tests of a changed LINK write it by SQL without a change document, so they pass by the rule "a revision nobody told of". Taking the links out of `describedFields` would turn no test red. The code is right (my model changes links with a document). Change the link through the real operation in one of them.

## Not blocking
1. "1 line does not say what is billed ... Type the words on the draft" is still said for a line whose typed words were kept (listed).
2. A period that is drafted again with another end is quoted as "taken off", though a new line stands for it. The words are quoted, so nothing is lost.
3. Listed and still true: words of a line taken off by hand are gone unsaid; "007" and "7" are the same when words are kept.

## 5. Join notes (trial merges with RETURN-CREDIT-1 c3f93c66d, which holds most of BATCH-260, and with PART-FOR-JOB-1 9a92a6bd8)
**New, in no note yet**
- **The stage's own kind is not enough at one place.** `#suppliedFence` first compares the source's revision and only in a second loop asks the stage (`hold`). For Bill lines the source is the order's line, so the stage is found in the second loop. For Collect the source is the record itself: a stage move raises its revision, and the first loop has already said "changed ... use the button again". Ask the hold before `source` for the same record. The refusal also stops at the first bad line: to let `edited`, `removed` and `header` speak first on the whole draft, go through all lines before choosing.
- **The old migration stays beside the new one.** Git reports rename against rename and leaves both `0255_supplied_quantity_claims.sql` and `0260_...`. Delete 0255. They are no longer equal: 0260 returns `credits` where this branch's 0255 returns `credited_unmeasured`, and the merged code reads only `credits`.
- **Readers.** RETURN-CREDIT-1 now holds 174 (operation), 175 and 176 (surface). 169 merges in silently; it becomes the next number above the highest of any family, 177 today.
- **Shards** 271 and 272 are taken by RETURN-CREDIT-1 (it goes to 275).

**In the notes, checked against the merged code**
- `suppliedLineStates` in `asDrafted` (`unbilled-lines-read.ts`) has no `claims`: git is silent, the typecheck is not. Pass `suppliedClaims(view, drafted)`. An empty stand-in compiles, and then every corrected line counts as no longer as drafted: Cancel, the list of unbilled lines and the words before Issue would be wrong.
- `surface-runtime.ts`: still true. The branch on `openItem.lineSourceChanged` answers with `stoppedOfDraft` and never shows `error.sentence`. Sentence first, then only the words on stage and cancellation. `session.ts` gives the assistant only this packet's sentence.
- `covered.add` is `unitId` in all three places on RETURN-CREDIT-1's tip: done. A line withdrawn from a cancelled order quotes its words as gone: right.
- `billing-generate.ts`: keep `replacedCharge` and `chargesFromHandOver`. `open-item-capability-executor.ts`: keep `told`, then this branch's `const mutation = new PostgresTrustService(` without `await`.
- `lineBillingMember` takes an object `{ total, states }` now: add `words` to it; the taken button passes none. The same clash in `lineBillingDiscounts`, `ai-draft.ts` and `ai-draft-kinds.ts`: `whenStates` AND `billWords`.
- `g16-linked-reads-s2.test.ts` names files by place: keep both blocks and correct the numbers.
- The extra key `said` in a claim's first source disturbs none of the functions in migrations 0253 to 0260: they ask for `recordId`, `entityId` or `entries`.
- PART-FOR-JOB-1: conflicts only in shared lists, `plain-refusals.ts`, `record-additions.ts`, `component-registry.ts`, `app-server.ts` and `open-item-capability-executor.ts`; I found no clash with the words.
- MERGE-RECORDS-1, ONE-DOOR-1 and TOTALS-KEPT-1: the notes stand. New with this round: a write that raises a billed line's revision without a change document also costs typed words where the button names nothing. They are quoted, so it is loud.

## Not verified
Nothing ran on PostgreSQL or in a browser; the lane's gates were still running. My stand-in repeats three SQL comparisons as I read them, so the SQL itself was only read. The controls were counted and read, not run red. The merges were tried as text and not typechecked. The race of a merge against a press, and two people at once, are read only.
