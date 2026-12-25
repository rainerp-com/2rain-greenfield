Verdict: ACCEPT
ce5e751ba1e2e20f322c3096ba34015683c0ed0e

# Round 2 (the difference since 1f5d09b07)

Reading only: no test, control or page was run. All three blocking points are answered and no new wrong amount was found. The record is still open, as agreed; what must change in it is listed below. `M` is `db/migrations/0304_tax_customer_proofs.sql`.

## What round 1 asked

| Point | State | Where |
|---|---|---|
| B1, a sign the paper cannot print | done | `tax-settings.ts:911`: "№ 4471", the long hyphen and "ł" are refused by name, "Nº 4471" is taken. Control `t5-sign-the-paper-lacks`. The table itself still takes such a sign, but nothing except this form writes it. |
| B2, a typed credit keeps its codes | done, as ruled | M, `tax_party_exemptions`: only side `debit` gives an exemption; review, assessment and post all use it. The review says "This customer has a proof for Tax B from 2026-01-01: “Paper 9”. ... type a code without it." (`tax-proofs.ts:71`). The draft page says nothing on a credit. The case in `document-tax-issue.test.ts` is 11.32 again. Controls `t5-credit-keeps-its-codes`, `t5-credit-is-told`. |
| B3, a control for the call in the post | done | `t5-the-post-asks` removes the `PERFORM`; the new test changes the reason between assessment and post and expects no entry. |
| Ruling: a caller's exemption without a proof | done | M, `tax_require_proofs`: the post refuses a `party` exemption that no proof gives with exactly that reason, also on supplier bills and typed credits. A caller who repeats a real proof is refused as a duplicate (0296). |
| 1, the reason changes at the same total | done | M, `tax_plan_with_proofs`: the proofs are in the digest, in preview and post alike. A bill without a proof keeps its plan and digest byte for byte. Control `t5-other-reason-asked-again`. Not on a type without posting, see below. |
| 2, search | done | It says when there are more customers, and finds archived ones. The form for a new proof still offers only live ones. |
| 3, merge | done | Free from the day after the last day, by the company's own calendar; the sentence says so. |
| 4, lock order | done | M, `tax_put_proof`: proof lock, then customer. |
| 5, 6, 7 | done | The form says that a proof covers everything sold; the history says "taken back from its first day"; a person without the right to read the bill gets nothing, with a control. A proof entered while a merge is confirmed is still without a test; by reading it is right. |

**Tests and controls.** 27 controls, each text exactly once, each named test exists; 305 controls on files of this lane match once. One was removed, `t5-proof-of-the-caller`: its refusal moved to the post, and `t5-books-ask-again` now covers it with two tests. No other test asks for less. No new role, right or reader. RULE J: nothing is refused on a guess.

## Smaller, not blocking

1. **A typed credit is silent about a proof that has ended** (`tax-proofs.ts:91`, only those that count). Paper 4471 is valid to 31 January. The January invoice of 100.00 was issued at 110.00. In February a credit is typed with code BOTH and no tax date: 114.00, and no word of the proof. The amount follows your ruling, but here the warning is worth most: 4.00 too much. Drop the filter for a credit and add "until 2026-01-31" to the sentence.
2. **A type without posting has no post.** There the reason can change unseen at the same total, and an exemption from a caller would not be refused. No page or assistant can send one: the program sends only what is typed on the lines. Write it under Limits.
3. **The record, when it is filled in:** "A credit with codes typed on it ... takes the proof of the tax date" is no longer true; the order of the locks is now the other way round; there is one more new function; the digest belongs in the list of what `open_item_post` and `open_item_post_preview` got; the five `@@` places.

## Crossings for batch 272

By reading, `packet/BATCH-272-try2` (cb3b81794) holds the code of this lane as it stands here; only the last control lines and the tour list (ce5e751ba) are missing. `packet/BATCH-272` (11fd989a5) has T7A, T8, JOB-MARK-1 and T4A, not T5.

1. **Number.** T4A is 0308 there, so T5 becomes 0309 or later. It must come after both T7A and T4A, because its file holds the last text of the six shared functions. Take the file of try2, not this lane's. Its controls and comments that say 0304 or 0305 move with it. After the move, look for controls of T4A and T7A that sit in a text that T5's file replaces; on try2 I found none.
2. **`open_item_post_preview`, `open_item_post`:** `tax_plan_with_proofs` goes around the plan in both. T7A's `printedTax` is added outside it, in the preview only, so that both digests agree. Try2 is right.
3. **`open_item_assess_tax`:** `tax_issue_exemptions` before both ways on. Try2 is right.
4. **T4A with T5, the main one.** The rule answers BOTH, the proof takes tax B away. It works because both sides read the answered codes: in the database T4A's wrapper `open_item_post_facts`, in the program `billProofs` after `#byTaxRules`. If the second order is lost, the blank code finds no proof: the review says nothing of it, and on a type without posting it shows 114.00, which is then refused at every yes because the bill is 110.00. A rule cannot stand on a credit (compile refuses it), so B2 has no crossing with T4A.
5. **T8** counts what was issued: `exemption_scope='party'`, the base under "without this tax". A typed credit of 114.00 against a 110.00 invoice gives back 4.00 of tax B there, which is what was booked.
6. **JOB-MARK-1** restates the outer `platform.open_item_post`, the plan of the months and the writer of entries. Nothing of T5 is in them.
7. **Snapshot:** made again, never merged.

**The test that proves it** is `test/postgres/batch-272-rules-proofs.test.ts` on try2. Two lines without a typed code, 1,000.00 (rule: BOTH) and 100.00 (rule: ONLY-A), customer with a proof for tax B:
- review and bill 1,210.00: tax A 110.00, tax B 0.00 with 1,000.00 not taxed; entry 1,210.00 = 1,100.00 + 110.00; the kept rules still say BOTH and ONLY-A;
- the same bill for another customer 1,250.00; the credit after rule and proof have changed 1,210.00; the report ties.

It must be joined together with T5. Two cases are worth adding: the same on a type **without** posting, where the program's order decides the reviewed amount (100.00: review and bill 110.00, not 114.00), and the paper, which should show the reason of the rule and "Tax B: not charged on 1,000.00. Paper 4471" together.

## Not verified
Nothing was run. The new controls have not been seen red by me. CI is pending.

# Round 1 (at 1f5d09b07, verdict then: REVISE)

SALES-TAX-T5, full review against base b07ff7aaa. Reading only: no test, control or page was run. The core is right: one database function answers for the review, the assessment and the post; an issued bill keeps its own reason; a credit that names invoice lines follows its invoice. Two things block, both small. A third is the unfinished record. `M` is `db/migrations/0304_tax_customer_proofs.sql`.

## Blocking

**B1. A proof with a sign the PDF cannot print makes every invoice issued with it unprintable, for good** (`apps/web/src/tax-settings.ts`, `proofProposal`; M, CHECK on `proof`).
The form and the table refuse only control characters. The paper prints the proof through `safeDocumentPdfText` (`document-template-sources.ts:441`), which refuses the whole document (422) when one sign is outside the built-in font. The reason is frozen with the bill, so correcting the proof later does not help.
- Example: the clerk pastes "№ 4471", "Paper 4471‑B" with the long hyphen of a PDF, or a Polish name. Ten invoices of 110.00 are issued. None can be printed or sent. Each must be voided and issued again under a new number. A credit of one copies the same reason and cannot be printed either.
- Repair: ask `unprintableInPdf` (`canonical-model/src/documents.ts:107`) in `proofProposal`, and name the sign, as contracts and document templates already do: "The printed document cannot show the character “№”. Write it another way."
- Test: "№ 4471" is refused by that sentence; "Nº 4471" is taken. One control.

**B2. A credit typed by hand follows today's proof, and a person cannot answer otherwise** (M, `tax_item_proofs`; `open-item-capability-executor.ts:2306`).
Proofs are asked for every type with direction receivable, also for a credit type that names no invoice (`effect` = credit, tax date typed on it). The lane's brief says "a credit follows its invoice, not today's proof". The record lists this as a limit, but the base was right here and the lane makes it wrong.
- Example: invoice of 15 January, 114.00, no proof. In February the customer hands in Paper 9, valid from 1 January, and it is entered so. The clerk credits the January invoice by hand: 100.00, code BOTH, tax date 15 January. On the base: 114.00. Now: 110.00. 4.00 of tax B stays owed by the customer and stays on the tax account. No code or field on the credit can bring it back. This is the usual moment for a correction.
- The other way round, a person can already answer: for an invoice issued with the proof, type the code that the invoice shows (ONLY-A).
- Repair: ask proofs only where the bill charges (`item->>'side'` = 'debit' in `tax_item_proofs`; `binding.tax.effect === 'charge'` in the executor). For a typed credit the review should still say that the customer has a proof, for example: "This credit names no invoice. It gives back the taxes of the codes on its lines. If the invoice was issued without Tax B, type a code without it." Without that sentence a 110.00 invoice could be credited with 114.00 unnoticed.
- If the orchestrator prefers the present way, a way out is needed, and "is not charged" is the wrong word on a credit.
- Test: this example gives 114.00; ONLY-A gives 110.00; the sentence is in the review. The case in `document-tax-issue.test.ts` (10.61) changes with it. One control.

**B3. The record is unfinished, and one call has no control.**
- `docs/execution/packets/SALES-TAX-T5.md` still holds `@@LISTS@@`, `@@CONTROLS@@`, `@@NODE@@`, `@@GATES@@` and `@@NOT@@`. The status line says that gates are running, so this may only be the next commit.
- `t5-books-ask-again` changes the inside of `tax_require_proofs`, and its test calls that function directly. If the line `PERFORM ... tax_require_proofs` in `open_item_post` is lost, nothing goes red. That line is the easiest thing to lose at the join. Add a test that fails without the call (evidence changed between assessment and post in one transaction, or the stored text of `open_item_post` asked for the call), and one control.

## Smaller points

1. **The reason can change between the review and the yes.** `postingDigest` covers amounts, not reasons. Reviewed: "Paper 4471", 110.00. Meanwhile it is taken back and "Paper 5" is entered for the same day. The yes issues 110.00 and prints "Paper 5". No money is wrong. On a type without posting only the total is compared, so two taxes of equal rate could even change places. Carry the proofs in the confirmed arguments, or name it as a limit.
2. **"No proof of a customer with this name" can be untrue** (`tax-settings.ts`, `shownProofs`). The search takes the first 25 customers and drops `more`. With 60 customers named "... Works", the 26th looks as if it had no proof. Archived customers are never found. Say "There are more customers. Type more of the name."
3. **Ending a proof does not always free the merge** (M, `tax_proof_stands`). With yesterday as last day the stored end is today, and `effective_to >= today` still refuses, with the same sentence "End it on the page Sales tax". Say in the sentence that the merge works from the second day after the last day.
4. **Lock order.** `tax_put_proof` holds the customer row and then waits for the proof lock; an issue holds the proof lock. A list of steps that issues and then changes the customer in one transaction can deadlock with it. PostgreSQL ends one of the two, so nothing wrong is stored. Take the proof lock before `tax_customer_live`.
5. A proof covers everything sold to the customer; one line cannot be taxed all the same. Say so on the form and under Limits.
6. In the history a proof taken back reads "last day entered". It should say "taken back".
7. Untested: a person who may not read the bill gets nothing from `document_tax_proofs`; a proof entered while the merge is confirmed. By reading both are right.

## Read and found right

- **Which day.** The typed tax date, else the invoice date, the same expression in review, assessment and post. First and last day both count. A last day before the first is refused in the form, the function and the table. Two proofs for one tax cannot share a day. A proof is only ever shortened.
- **Whose proof.** Company, customer record type, customer and tax are all matched; the customer comes from the stored bill. A company ends and reads only its own proofs. The history shows only the own company's.
- **One of two taxes.** 100.00 with a proof for B: 10.00, 0.00, 110.00. Only taxes in the codes of this bill, in the version of that day, are passed on, so "exemption unmatched" cannot arise.
- **Doors.** Page, assistant, steps, prepared bills, Generate charges, the 28-day bill, repeating invoices and shares all end at the same Issue. There is no second path to an assessment. Only the hand-made invoice is tested with a proof; that is enough, because the drafting code knows nothing of proofs.
- **Ends between review and yes.** The total differs, so nothing is issued. An issue under way holds the company's proof lock; the change waits.
- **Typed by hand.** A reason on a line wins for that line. A proof brought by the caller is refused, and the post asks again.
- **Issued bills.** The reason text is stored with the bill and printed from there. A later change, a rename or a merge changes nothing. Voids mirror it.
- **Credits of invoice lines** never ask for a proof (0297): 110.00 and 114.00 as issued.
- **Merge.** Refused while a proof counts or is still to count. Customer row locks make the two wait for each other.
- **Rights.** Entering needs the right for tax numbers of that company, reading the right to read them. On a bill the text rides on the right to issue or read that bill; the paper prints it anyway. The runtime roles cannot read the table. No new role or permission.
- **Restated functions.** All six were compared with their last text (0296, 0297): only the stated words were added, no guard was lost.
- **Others.** A company without proofs leaves `tax_item_proofs` at the first question. No release or reader changes. The page and the notice on drafts exist only in the local demo.
- **Nothing built in.** No place, rate, kind of customer or reason is in the code. RULE J: nothing is refused on a guess.
- **Controls.** All 22 match exactly once and name real tests. The 299 controls on files of this lane match once, and no older control still points at a replaced text.

## Crossings for the join (BATCH-272)

| Shared text | What must stand in the last text |
|---|---|
| `open_item_post_preview` | T7A's text, with `tax_with_proofs(...)` around `exemptions` in the call of `tax_compute_document`. T7A's printed figures come after it. |
| `open_item_assess_tax` | T7A's text, with `exemptions := tax_issue_exemptions(...)` before both ways on (printed tax and ordinary), after the return for `fromInvoice`. |
| `open_item_post` | T7A's text, with `exemption_scope='line'` in the line check and the `PERFORM tax_require_proofs`, also for supplier bills: there it refuses any proof. |
| `tax_subject_state`, `tax_review`, `tax_confirm` | T4A's `putRule` and T5's `putProof`, `endProof` side by side; both in the company check; four ID names in `tax_review`; the split by table under `exclusion_violation`. |
| Two CHECK lists of actions | One list with `putRule`, `putProof`, `endProof`. |
| `open_item_post_facts` | T4A's wrapper; T5 reads the answered codes from it. Nothing to change. |
| Executor | `billProofs` after `#byTaxRules`, so that it gets the answered codes. Otherwise a blank code finds no proof, and a type without posting is reviewed with 114.00 and refused at 110.00 every time. |
| `tax_compute_credit` | T7A restates it: the control `t5-credit-follows-its-invoice` must move from 0297 to that file. |
| T8 | A proof is `exemption_scope='party'` with the base in `exempt_base`. "Not taxed" must count it once per tax. |

- The try on `packet/BATCH-272-try2` (`2d7f54ded`) already has rows 1 to 5 and the executor right, by reading. B1 to B3 are to be added there.
- The snapshot of this lane also holds about 30 functions and checks of other lanes (clock, stock, staff roles), because the one on the base was old. Make it again at the join; never merge it by hand.
- Joint test worth having: a line whose code a rule answered, for a customer with a proof for B: 110.00 in the review and on the bill.

## Not verified
No test, control or gate was run; CI is pending. Speed of the page with 100 proofs (it reads each name by itself) was not measured.
