# INVOICE-WORDS-1 — An invoice drafted from other records says what is billed, and a person may correct those words

Status: BUILT (joined by batch 261; that run and what followed it: BATCH-261.md)
CI tier: full https://github.com/rainerp-com/2rain-greenfield/actions/runs/51420974503
Branch `packet/INVOICE-WORDS-1`; it holds RETURN-CREDIT-1 44688576d (its review round 5 done; BILL-TAKEN-1 included) and packet/BATCH-260 bbdf07244. Money: Critical (Issue's fence); no amount changes. **No migration, permission, role or grant of its own.** Surface reader rung **184**: 180 is FREIGHT-COST-1's and 181 to 183 RETURN-CREDIT-1's, as joined in batch 261. Shards as the script packs them.

## What existed, what was missing, what this builds
- Existed: a drafted line carried text only from a declared `copy`, which neither the Customize form nor the AI drafter could declare; Bill time and rated charges wrote their own. Issue compared only the line's revision, so any edit was refused, by its key alone.
- Built, no new change kind: an optional `words` on a billing button (`declareDocumentGeneration`, Bill lines and Collect): the row's own text, else the name and code of the record it links to, into one text field of the invoice line. Generic: any owner-built record, no industry named.
- Shared: `packages/postgres-provider/src/supplied-line-words.ts` (**`editsSinceClaim`** tells corrected words from a changed claim, for the fence, all suppliers and Ready to bill) and `keepTypedWords` inside the one writer. `claims`, `replaces` and `said` are required there, so a supplier that forgets them does not compile.

## Claims
1. A drafted line says what is billed, as a copy of that moment: on the draft, the issued invoice, its PDF and the customer's link. A long text is cut at a word with "...". Time, charges and what was taken speak as before.
2. The form and the assistant offer "Words on the invoice line", filled in with what fits, changeable, or none. The preview and the approver's text say it.
3. Issue accepts a line on which only words changed. The proof is the line's own change history: every revision since drafting must have a change document, and none may touch another field. The published design decides which fields are words (`wordFieldIds`): a text that a check, formula, tax code, posting role, filter or unknown reader reads, or that a button COPIES (a unit, a serial number, an order number), is part of what is billed. An amount changed and changed back is still refused.
4. Every refusal of the fence names the line and the way out ("Use “Bill lines” again to put back what is billed"), only to a person who may read the invoice's lines; the message key stays `openItem.lineSourceChanged`.
5. Pressing again keeps typed words only while the button would still say the same: same amount, account, tax and copied values, same numbers and earned day of the billed row, and the same words as it wrote then. Otherwise the line gets fresh words and the press quotes the typed ones, to those who may read the invoice's lines. **A button that writes no words on a line** (none chosen, a name not found or not readable, every button live before this packet, a rule of one price) cannot tell that way: there they stay only while no text, link, number, date or choice of the billed row changed since the line was drafted, by its change history; its stage, a yes/no and its place do not count. A line of what was taken keeps them by its slip line, while the goods it names on the order are as they were. Bill lines, Collect, Bill time and Generate charges share this one rule. Words of a line that was only taken off (goods back, line removed) are quoted once, as gone.
6. A name the person pressing may not read is not copied, and the press says so. Only text fields can be chosen, so never an amount, a cost or a pay rate.
7. A draft made by a button with words is named "Acme · CAD 140.00 on 2026-12-22", only in the field that names the invoice type. If there is none, another button fills it, or no two invoices may share it, it gets no name; preview and approver's text say which. It never names the billed record, which a reader of invoices may not be allowed to open.
8. Published designs keep their bytes and digests. An owner adds, changes or removes words of a live button under Customize, "Words on the invoice line of a button you already have"; the assistant can too. Its open drafts get them at the next press; issued invoices never change.
9. Corrected words, on a line or on the draft itself, do not keep a record off "Ready to bill". The list shows what each press said beside its amount, quoted words included; who may not read prices and invoices does not see the list at all.

## Review round 1 (REVISE at cf3daa0d2), answered
- **B1**, true: claim 5. A word carried to a new line also lost its origin, so a later press dropped it unsaid; the claim now keeps a digest of what the button said (`sources[0].said`, no migration).
- **B2**, true: claim 7. The compiler writes the field (`draftNameFieldId`); an authored one is refused.
- Ruling 3: copied values are claims. Notes 1, 4, 5 and 7: done; note 6: copied values are tested, another role or tax code is not. Note 2 (the name keeps the first amount) and note 3 (the first text is suggested) stay: a stored name states the day it was made; the brief asks for the line's own text first.
- Join: BILL-TAKEN-1's migration follows BATCH-258's as 0255; `takenDescription` alone fills a taken line.

## Review round 2 (REVISE at 85f3ad750), answered
- **Defect 1**, true, red first for Bill lines (a button without words, a name not readable), Collect and Generate: claim 5. The ruling names texts, links, numbers and dates; a choice ("Red") counts too, because a person can describe it. An internal note counts as a text: losing words with a quote is the safe side.
- **Defect 2**, true, red first on the page: claim 9.
- Its notes 1 and 2: done; notes 3 to 7 listed below. Ruling 4's test (corrected words, goods back, the line taken off: quoted once, truthfully) stands in `bill-taken-credits`.

## Review round 3 (REVISE at 2e185492a), answered; part 1
- **The defect**, true, red first on PostgreSQL (`invoice-words-rates`): under a rule of several prices "Loader 7, first four weeks" stayed on the charge of Loader 8. Each supplier now states whether its words NAME what is billed (`ReplacedLine.names`, required): Bill lines and Collect yes; Generate charges and Bill what was taken no, so there the record itself is compared. Bill time as before.
- **The same harm by another way, found by that test:** an exchanged unit leaves the hire's own record as it was. The service-use provider answers whether the same thing is still out since the line was drafted (`serviceUseSameThings`, from `booking_owner_usage`; no migration, no right). A return keeps the words.
- **A changed link** has its own test by a real action with history (`invoice-words-other-link`), red when links leave the comparison.

## Review round 4 (ACCEPT of part 1 at c20747de6; the join reads right), a finishing lane, no new behaviour
- The order of reasons at Issue is confirmed: what a person did to the invoice, then a stage, then a source that moved. Two tests more in `bill-stages`: a line edited by hand, and a changed customer, each together with a cancelled order, read on the page and followed to an issued invoice. The product needed no change.
- **Found by the architecture suite, which no earlier round ran whole:** two lists did not know this packet. The map of blocks (`test/helpers/block-pairs.ts`) now names what the words of a button connect, and `draftNameFieldId` is a reviewed part of the language (`decisions/INVOICE-WORDS-1.json`). Both would have been red on GitHub.

## Decisions, one line each
- Only buttons with words name their drafts, so older designs, and "Bill what was taken", behave as before. Two texts named alike are suggested as words only when one is the first text of its line; two "Serial" fields are not.
- A field one button copies into is a claim for every button of that invoice type. `docgen-time.ts`: the length limit of the time text was always 240; it now uses the field's real length.

## Not done, listed
- A line with corrected words that was taken off by hand comes back with the button's words, unsaid. A copied serial "007" that becomes "7" counts as the same when words are kept (`keepTypedWords`); Issue tells them apart.
- Bill time names the first and last day only: a middle day that moves keeps the words. Where a button does write words, a typed addition that only another text of the record contradicts stays.
- Words stay when only the header of the billed row, or the name of the product it links to, was changed: the billed row is what is compared. Drafts of Bill time, Generate charges and Bill what was taken still have no name before their number.
- The customer and currency of an invoice cannot be changed on the pages: the test of that refusal writes the customer in the database.
- An earned day that stands on the record's header, not its line, is not compared when words are kept. "Type the words on the draft" is still said for a line whose typed words were kept.
- Two bookings on one hire, the first cancelled after the draft, at the same quantity: the words about it stay (a follow-up). A booking for a class that gets its unit after the draft reads as another unit: words quoted, not lost. Two items of one name and no code are not told apart by Bill lines and Collect.

## Controls (`test/evidence/INVOICE-WORDS-1.expected-red.json`, 29)
- **Round 4, on the joined tree:** 16 of 16 red for their own reason and restored: `-stage-before-change`, `-corrected-still-drafted`, `-line-named-to-readers-only`, `-amount-is-a-claim`, `-every-revision-told`, `-removed-line-said`, `-rule-reads-it`, `-sentence-on-the-page`, `-reader-rung`, `-field-filled-once`, `-fresh-when-the-button-says-another`, `-a-copy-is-a-claim`, `-name-in-its-own-field`; `bls-refusal-reason-hidden`, `taken-line-total-listed`, `s3b-issue-fence`. All 5,908 controls of the tree validate.
- Round 3's lane ran the same ones red on the join, `s3b-issue-fence` excepted; the last one first showed that a test of Collect leaned on another's records: two tests now bill a customer of their own.
- Rounds 2 and 3, red and restored: `-rates-name-nothing`, `-exchanged-unit`, `-another-link`, `-slip-names-nothing`, `-silent-button-cannot-tell`, `-taken-line-by-its-slip`, `-taken-off-said-truly`, `-stage-is-no-change`, `-list-says-the-notes`, `-unique-name-not-given`, `-correction-not-lost`, `-carried-words-still-typed`, `-other-numbers-same-amount`, `-unreadable-name`, `-corrected-is-not-touched`, `-kept-for-the-same-claim-only`. Each control has now run red at least once.

## Gates of round 4, on the joined tree (sandbox PostgreSQL 16 en_US.UTF-8, Node 22.22.2)
- PostgreSQL, 21 files, 168 tests, 0 failed: `invoice-words` 19, `-rates` 1, `-charges` 1, `-link` 1, `-other-link` 1; `bill-stages` 22, `merge-owed` 6, `merge-credits-owed` 1; `bill-taken` 23, `-credits` 12, `-credits-walk` 2, `-drafts` 1; `time-billing` 12, `-invoice-type` 1; `ready-to-bill` 13, `-refusals` 8; `billing-drafts` 8, `docgen-bill` 21, `return-credit-one-draft` 9, `-rest-whole` 5; clicked `owner-clicks-bill-stages` 1. They ran at bb7b3d8df or before it; since then only shard numbers, records and the two lists above changed.
- Unit 1 to 3: 1,208, 1,186 and 1,350 passed, 0 failed. Walkthroughs 482, compiler 237 (1 skipped), integration 475 (2 skipped), 0 failed.
- Architecture: 412 of 421 in the whole run; with the two lists put right, three more pass, run again by themselves. The six left need a real Docker or a user who is not root; the same six are red on packet/RETURN-CREDIT-1 without this packet.
- `tsc`, eslint and prettier on touched files, `regen-shared --check`: clean.
- **Round 3's lane, on the join 24c500730:** 51 PostgreSQL files, 269 tests passed, 3 clicked files red. `owner-clicks-sale` and `-unit-exchange` met a 15 s page timeout beside other runs; alone on a8b9b9fc1 both are green. `owner-clicks-add-boxes` was red on plain packet/BATCH-260 bbdf07244 too; corrected there in 19e9d2733, which is not in this branch. Agent and compiler: 351 passed.
- **Not run:** hosted CI, the full matrix. The gates of rounds 1 to 3, part 1, are in this file's history.

## The join (review round 3, part 2)
- **Migration:** this branch's copy `0255_supplied_quantity_claims.sql` is deleted; RETURN-CREDIT-1's is the one (0262 in batch 261). Database snapshots are RETURN-CREDIT-1's, unchanged.
- **Which refusal speaks at Issue** (`#suppliedFence`, `LINE_REFUSAL_ORDER`): all lines are looked at first. What a person did to the invoice (a value edited, a line taken off, the customer) comes first; then a stage that is not billed, for Collect too, named with the way back, to who may read such records; then a source that moved. Booking cursors are compared last, because a refused one can end the transaction. BILL-LINES-STAGE-1's words about the stage and the cancellation follow the sentence; a stage is said once, by the words that name the record. The assistant says the same sentence. `asDrafted` gets the real `suppliedClaims`: a line with corrected words still stands on its draft for Cancel, the unbilled list and Issue.
- **A merge against a press**, on two connections and in both orders, both waiting for the customer: no circle; the press drafts, the merge asks to be looked at again (`merge-owed`). `lineBillingMember` takes `{ total, states, words }`; `draftLineBilling` the stages, then the words.
- Two controls re-pointed at moved text: `bls-refusal-reason-hidden`, `taken-line-total-listed`; `bill-stages`' test of a line taken off by hand expects this packet's sentence, as BATCH-260-NOTES rules.
- **For the integrator:** a write that raises a billed line's revision without a change document (a refresh of stored totals) makes Issue refuse corrected words, and costs typed ones, quoted, where the button names nothing. Look at the readers by hand at the join in 261: no git conflict shows two alike.

## Test it yourself
1. In Customize, "Bill lines on an invoice": choose an order type and leave "Words on the invoice line" as filled in. Read the preview, approve, go live.
2. On an order with two products press Bill lines. Open the draft from the invoice list by its name: each line says its product and code.
3. Correct one line's words, save, press Bill lines again: "Nothing new to bill", and your words stay. Change that product on the order and press again: the new words, and yours quoted.
4. On another draft change an amount and press Issue: the page names the line and says to use Bill lines again.
5. Or watch it (2 minutes): `ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/invoice-words.test.ts`
