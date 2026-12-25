Verdict: REVISE
1f5d09b07a549e14e3cb654669ba927ced4d4409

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
