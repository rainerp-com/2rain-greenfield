Verdict: REVISE
5765668ae0d98cd49124218f3f40edc04122b03f

Read with git only; nothing was run. RULE ZERO holds: a general finder, list, buttons and steps; no bank, trade or paper by name; without the part nothing shows. The shape is right (a match of parts, kept totals with a CHECK, one table beside the row). Four things must change before the database is built.

## Musts

**1. The guarantee "one entry per transaction" refuses the design's own examples. More than "one class" is missing.**
- *A customer's payment and a fee.* Line 497.50, invoice 500.00: payment 500.00 and fee 2.50 are two entries. `ledger_entry_planned` (newest text 0407) knows an invoice (debit receivable), a payment to a supplier (payable against cash, two lines) and a bill with its arrival. A customer's payment (cash against receivable) is no class: `ledger.oneEntryPerTransaction`. The same for one line that pays invoices of two customers (two payments).
- *The undo.* Payment void and fee turned back are two opposites. `ledger_plan_mirrors` (0273) takes only customers' invoices and slips, and a plan with mirrors accepts nothing else. `ledger_mirrors_complete` also wants all on the day of the press, while the design turns the fee back "on its own day", as `bank_reverse_post` does today.
- *A fee alone.* 497.50 matched with a payment that is already there writes one entry, so there is no plan, and the four conditions of the consequence are never asked.
- **Cure.** Name every class: (a) a customer's payment, exactly two lines, cash debit and receivable credit, its number series in the plan, with the rows it locks; (b) the consequence; (c) the undo of a payment, either side, and of a consequence, with one stated rule for the day. What a consequence must have (its match or its use, each naming the other) is checked at commit for every such entry, planned or not. Red tests first: 497.50 on a customer's invoice, two customers on one line, and the undo of both.

**2. A payment that was voided is still offered, and a matched one can be voided from its own page.**
- `bank_open_lines` and the unmatched source leave out only voided deposits and taken-back line posts. A voided payment stays open with +500.00, and its opposite with -500.00. After this design's own undo, line 500.00 finds the invoice (open again) AND the dead payment: it always asks. If the invoice was paid another way meanwhile, the dead payment is the only answer, the name agrees, and it books by itself against money that never came.
- `bank_receipt_void_guard` looks at deposits only. So the void of a matched payment on its own page leaves a live match on a dead entry.
- **Cure.** (a) An entry that was undone, for whatever reason, and its opposite are no candidates and net out in open lines, figures and outstanding items, as `bank_entry_netted_as_of` does for deposits. (b) An entry with a live part is not undone from elsewhere while its reconciliation is open or it has none: "Matched with the bank. Undo the match first." After a finished one it may be, on a later day, by the deposit rule of 0204 (a returned cheque). (c) Match and void take the same lock (`bank_receipt_lock` is there). Control: both at once.

**3. EXACT PROOF: (a) misses three rivals.**
- *Within the difference.* Allowed 2.50, line 497.50, invoices of 500.00 and 499.00 of one customer: only one "amount" is compared, yet both fit. Where a difference is allowed, every answer within it is a rival, and an answer to the cent beside one with a difference asks too.
- *The other lines.* Two lines of 850.00 on 2 and 4 May, one payment of 850.00: each line sees one answer. The proof must also hold from the entry's side: no other open line fits it in those days.
- *Papers beside entries.* An invoice of 500.00 and a payment of 500.00 of the same customer not yet used on it: matching the invoice makes a second payment. Say that open papers and open entries are counted together. Then it asks.
- **Cure.** Write (a) as: one possible answer among entries, papers, moves between own accounts and their sets, within the allowed difference, seen from the line and from each part. Three tests, each with the act that finds again after its locks.

**4. THE ONE PLACE: take over what CURRENCY-1 asks, and one point for parts.** CURRENCY-1 (fb55395e5f, section 4) builds on this section. As written here, the two do not fit.
- *"One per act" is too few.* A payment in USD that also came 2.50 short has a fee and an exchange loss; ticked rows pay in several currencies. **Cure:** one for each act, reason and paying paper.
- *"Mirrored" is wrong for a use taken back.* One exchange entry covers three bills and one is taken back: the opposite of the whole undoes too much. **Cure:** the undo is an entry for the rows taken back, from their stored cents; condition 1 says "written or taken back in this transaction". A bank difference stays a whole opposite, because a set is undone whole.
- *"Each application has its row".* As written, every online card payment goes to review from CURRENCY-1 (wave 2) until PAY-ONLINE-1 (wave 4): 500.00 is paid and the invoice stays open. **Cure:** the check asks for a row only where a paper carries a rate, a part or a share of tax. No row means home money, whole paper.
- *DUE-PARTS-1 "no entry" is not true yet.* The order gives a held-back part its own account: 9,000.00 due, 1,000.00 on another account. A payment always goes against the ordinary one. Put on the held part, it leaves 1,000.00 there and -1,000.00 on the other. **Cure, one sentence:** a part can be paid only once it stands on the paper's own control account; what makes it due books that move, before the use. Then "no entry" holds.

## Does the shape hold for all four?
Yes, with must 4.
- **Matching:** needs no column.
- **Currencies:** home cents of both papers; the last use takes the rest; parts taken back in between still end at zero.
- **Parts:** two rows for one paper in one press; no reader of the row keys on source and target together. The home share is worked out on the whole paper, as CURRENCY-1 says.
- **Tax:** a write-off's share is a leg of the credit. Add: money that comes later (420.00 gives 400.00 and 20.00) and tax in money taken in advance are legs of a paper of their own, not of the use. Otherwise `settlement.tax` is a third reason.

**Readers of the row:** none breaks, because the row keeps source, target and amount. **Cash basis:** invoice 500.00 with a fee of 2.50 gives income 500.00 and cost 2.50, together the 497.50 of the bank. Two duties: `when-paid-ways` goes red on `bank.difference` and its undo, so this lane answers "by its lines"; `settlement.exchange` stands on receivable or payable without a paper, so CURRENCY-1 answers for the check of open papers.
**The card:** right as it stands (one whole invoice, one currency; it uses up an apply grant), and PAY-ONLINE-1 is the right moment.

## The rest of what could cost money
- **The wall:** right. The second waits, then the CHECK refuses. The net sum lets +500.00 and -2.50 stand on one line.
- **Finished reconciliation:** 200.00 of an entry of 500.00 matched, 300.00 outstanding, books 500.00: the difference stays 0.00.
- **Closed months:** the difference has the line's day, so a closed month refuses. Right.
- **Own accounts:** one entry, one part on each line. Two people on the two lines: the second is refused by the line's total. Counted once.
- **Own companies:** the pair writer writes one entry in each company and needs both rights. Right, but see "can wait".
- **Speed:** 200 open entries and up to four parts is 19,900 pairs to look up: under a second is realistic.

## Shoulds
1. **Say how large a rival set may be,** for example four parts. A customer with 40 open invoices has a chance set for nearly any amount, so with no bound nothing of a large customer is ever exact, not even an invoice named by number and to the cent.
2. **Order of locks with BANK-LINES-1:** company, the account's row, the reconciliation, then the papers and the plan. The section leaves the first ones out. A match takes the account's row (two in ID order for own money), so a line is not withdrawn beside it. Undo and new match in one press are one statement on the totals, or two people can wait for each other.
3. **Parts point at `line_id`** (BANK-LINES-1 gives it and `bank_line_bound`). Say what a match without a reconciliation means for "no entry after the statement's end".
4. **The kept `amount`** comes from the stored line and entry line, never from the caller. The allowed difference and its account are read again in the act.
5. **For the owner's list:** whoever has `bank_reconcile` could so far book a fee or interest; now also a difference on the account the company named, up to its limit.
6. **"The finder is built with this design":** it is not on the branch at this commit; only the record is.

## Is it too big? What can wait
Yes for one full run. Three steps, each useful alone:
1. Parts, wall, readers, difference, undo (musts 1 and 2). It carries the money.
2. The finder, a payment from papers, exact proof, booking by itself (closed).
3. Money between own accounts, then own companies on both sides. **Own companies can wait longest:** two books, two rights, two reconciliations, and no "done when" of the brief needs it.

## Its questions
1. Equal amount under another name: yes, it asks. With the bound of should 1.
2. Payment and fee as two entries of one act: yes. The payment stays an ordinary one, and cash basis reads both rightly. It needs must 1.
3. A table beside the row: yes. CURRENCY-1 makes it; no design of a company changes.
