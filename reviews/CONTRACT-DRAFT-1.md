Verdict: ACCEPT
97755115c23c795d0443a7d725cc2501fffe89f6

Round 3 of this packet (second review of the fix round). Read: the packet's own commits after 708551000 (a50f4e0d9, 28f56dc5b, b0116bda9, c313ecfec, 47978ac7b, e30a8b934, 97755115c), what the four merges changed by hand, and the net difference from SIGNED-MOVE-1 9a8c86da4. Nothing was run.
In short: the one blocking defect is closed at the cause. Nothing blocks. The points for the joins below matter, above all the one for BOOKED-STAGES-1.

## The earlier defects
- **B1 (the receipt gave the record's name, chosen or not): closed.** `signature_sign_body` now writes the record's ID as `displayId` unless the sign link's disclosed list holds the title field. The draft and the commit both build the receipt there, so they stay equal. It is the only caller of `signature_parties`, and no other stored text in the receipt carries the title.
  - Every doubt goes to the safe side: no record page, a title with no field, a link without a list, or a type with several pages of which one title is not shown all give the ID.
  - Old designs: the rule reads the release the link was issued under, so it holds for sign links that are already live. A link that prints the title keeps it on the receipt.
  - Sealed receipts: nothing updates `signature_outcomes`. A void still copies the names of the receipt it voids, so voiding an older receipt repeats its name. The customer already holds that name; the record says so.
- **What the receipt names: closed.** One sentence (`RECEIPT_NAMES`) is read by the author and, for every new signature slot from any form or the assistant, by the approver. I compared it with the receipt field by field: company, kind of record, customer as staff wrote them, typed name, who voided and why. The rest is the document name, the slot name, "signs as", the consent (all told elsewhere), IDs, times and passkey data.
- **Unprintable field name: closed** in every template form and the assistant, table columns included. The renderer and the drafter use the same test. The heading and text of an ordinary template (not a contract) are still refused only at Generate PDF.
- **"Can be edited only in the first stage": corrected**, see the first note.
- Round 1's points (number chosen or none, no default for "signs as", fixed currency, leaves the company) are unchanged in code since 708551000.

## The migration, line by line (0232 here)
- `signature_sign_body` was last defined in 0130; 0138 to 0231 do not touch it. Compared by text: one new variable, and `parties` built, corrected and then joined. Every other line is the same, including the refusal when a part is missing. No open packet branch redefines it.
- `CREATE OR REPLACE` keeps owner and rights: not SECURITY DEFINER, EXECUTE taken from PUBLIC in 0130. `search_path` is stated again.
- `signature_title_disclosed` is new: reads its two arguments only, fixed `search_path`, EXECUTE taken from PUBLIC, called only inside functions of the same owner. It looks at the same pages and queries as `contact_record_caption`, without that function's extra conditions, so it can only withhold more.
- No table, no GRANT, no role, no lock, no change to stored rows. The snapshot difference is these two functions and the owner's own EXECUTE.
- A signing that is half way during the upgrade is refused and can be pressed again; nothing is stored.

## Every value that reaches the customer
| Path | What it shows | Chosen, and told to the approver |
|---|---|---|
| PDF | company, heading, text, chosen fields, number if chosen | yes |
| PDF title and stored file name | document name, number if chosen | yes |
| Download names in the browser | two fixed names | nothing of the record |
| Signing page | slot, signer label, "signs as", consent | yes |
| Receipt | as above | yes, now |
| Error texts | fixed sentences, no field, name or reason | nothing of the record |

## What is signed, stored and billed
- Signing checks again, under locks: the link is live, this session read this exact version, the record's revision and printed lines are the printed ones, the slot is open, the consent words are the stored ones, the passkey belongs to the invited account.
- Second use, a newer version, a voided signature, another customer, another company: refused as before. This round changed nothing there.
- Changing terms after signing: before the waiting action, any edit raises the revision and the action refuses. After it, the edit limit of SIGNED-MOVE-1 holds. Two ways stay open and are listed there as owner choices: a LATER action that itself fills in fields, and a staff-approved change in a later stage.
- Billing does not compare with the signed amounts. The author reads that in both the form and the sentences; the approver does not.

## Rights
None granted. The PostgreSQL test gives the rights by SQL and says so; the record names DOC-GRANTS-1 for real companies.

## Tests and controls
- Red-first test is genuine: it signs, reads the stored bytes through the customer's own function, packs and opens the ZIP. Name absent and ID present when not chosen; name present when chosen; the first receipt is read again after the right for Name is given and is unchanged.
- All 15 controls: the `original` occurs once, the named test exists, the mutation removes what it names. The five new ones are genuine. SIGNED-MOVE-1's and the S2/S3 ones name 0231 and occur once.
- No older control on 0130 pointed into the replaced function, so none went dead.
- Nothing older is weakened: against 9a8c86da4 the tests only gain. `signature-slot-form` got stricter. The classified count went up by the one new SQL entry.

## Merges
By hand only lists, shard numbers, the classified count, the file name of SIGNED-MOVE-1's migration and the seven entries that name it. A unit test listed twice by a merge was removed later. SIGNED-MOVE-1's 0231 and `guard-move.ts` are byte for byte the accepted ones. No product rule changed.

## Not blocking
1. `contractSentences`: "can no longer be edited, unless a later action takes the record back" leaves out a later action that asks for values (SIGNED-MOVE-1's N3). Add "or fills in fields itself".
2. The assistant still fills in "Authorized representative" when it leaves "signs as" out, and its instructions do not mention the choice. The approver reads the words, the person who asked is not asked. Make it say or ask. The older Customize form shows the same words as a visible default. Claim 7 (same bytes from the assistant) is true only with the words given or that default.
3. No test for a type with two record pages of which one title is shown; the code gives the ID.
4. The approver is not told that signed amounts are not compared with billed prices.
5. Older, listed in the record: an empty optional amount, or a chosen number that is empty or too long, stops the PDF with a general error.

## Join notes
**DOC-GRANTS-1 (cc2ab43ba)**
- Safe together now on the point that held it: with the owner's new rights, the customer sees the chosen fields, the company name, and what the receipt sentence lists.
- `render.ts` joins without a clash. Keep all of it: its "A person with the right can" and "Access change" lines, and this packet's number, "signs as" and receipt lines. "Exactly these fields" describes the link; the receipt sentence must stay beside it.
- Clash: the classified count. Both carry a 0231. Its migration touches no signature function.

**APPROVAL-FORM-2 (80cc687ae)**
- Clashes: `package.json`, `scripts/run-matrix.sh`, `ai-builder-parity.test.ts` (keep both sets of rows). Its 0231 AND 0232 both collide with the ones here.
- Shard 203 would hold 570 s of its journey plus 480 s here (signed-move, contract-draft): move one.
- Meaning: its form asks for no values, so an approval put on the waiting action is allowed. An approval with values on that action is refused by the compiler; on a LATER action it can change signed terms (note 1).

**BOOKED-STAGES-1 (fd22f7b36; prepared join fb7cf8481)**
- **An approved price can be changed without a new approval.** Its stages are Quote, Approved, Contracted. The old lock closed editing after Quote. The new one starts at Contracted, so a record can be edited while Approved: approve 1,450, change it to 1,000, print, let the customer sign, press Contract. With a contract the form also leaves out its sentence "can still be edited after it is approved". That lane must either close Approved (Revise exists for changes) or say it to the author and the approver, with a test.
- `ContractChoice` needs `number` and `signsAs`; `booked-record-draft.test.ts:598` pins the old sentence, and the lines above it expect the old lock.
- It still names `0227_signed_move_guard` in seven entries. Further clashes: `ci.yml`, `package.json`, `run-matrix.sh`, the classified count, S2 and S3.
- The consent control on the gate that runs (`bs1-any-consent`) is only there. Without BOOKED-STAGES-1 no staff form offers a contract; the fragment here has no host yet.

**Integrator**
- Order: SIGNED-MOVE-1, this packet, then BOOKED-STAGES-1. Rename 0231 and 0232 and re-point eight entries for the first and one (`contract-receipt-names-record`) for the second. Capture the snapshot again.
- A later migration that restates `signature_sign_body` must keep the disclosed check.
- An older program refuses a release with a contract without a number. Mind it before a rollback.
- A review asked for before the join and not yet approved may have to be asked again, because the approver's text changed.

## Not verified
Nothing was run; all counts are the lane's. Full CI, a real passkey in `contract-draft`, and the snapshot were not checked by running.
