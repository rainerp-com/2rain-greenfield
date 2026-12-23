# BILLED-CHARGE-1: a charge on an issued invoice can no longer be changed, archived or billed again
YOUR ID: BILLED-CHARGE-1. Critical: money. Bug fix. Branch packet/BILLED-CHARGE-1, from the newest origin/packet/BATCH-263. Model claude-opus-5-6.
THE FAULT (read in the code, not yet run): `requireNotInvoiced` (packages/postgres-provider/src/docgen-invoiced-guard.ts) looks only at line tables billed by "Bill lines" with a declared lock. A record billed by COLLECT (docgen-collect.ts) has no such guard.
- A charge of USD 150.00 is collected and the invoice issued. Somebody archives the charge and presses the raise button again: the once-store lets an archived record go (docgen-capability-executor.ts, about 933-947), a new charge is made, Collect takes it as new. The customer is billed 300.00.
- The same charge is changed from 150.00 to 250.00 after Issue: the invoice says 150.00, the record 250.00, the rest is never billed and nobody is told.
READ FIRST: FIX-252.md and BATCH-263-NOTES.md in this folder; the X5-DOCGEN design note (3.1, A7, W2b, N7); docgen-collect.ts, docgen-invoiced-guard.ts, the once-store; every record kind Collect or "Bill time" can take (owner-built charges, time entries, stages); packets BILL-LINES-STAGE-1, RETURN-CREDIT-1, MERGE-RECORDS-1.
RULE
1. While a record is on an ISSUED invoice that is not voided, what the invoice was made from cannot change: quantity, price, currency, customer, company, date, item, tax code, and whether it is billable; and it cannot be archived. A note or another field that the invoice does not use may still change. The refusal names the invoice in words the person may read, and what to do: void the invoice, or credit it.
2. On a DRAFT invoice nothing is refused that works today; say in the record what the next press of Collect does with a changed or archived charge, and prove that it is billed once.
3. After the invoice is voided the record is free again, and is billed once more, once.
4. Under the write's own transaction and locks, against Issue at the same moment: one wins, the other is told; never both. Follow ADR-0093 and ADR-0094 point 9. One shared reader with the existing guard, no second one.
5. Every door: the form, a list edit, an import, an action's effect, a linked step, merge of customers, the assistant, a restore. No door is allowed past; where the platform itself must write (a void), say why.
6. It is a protection of money for everybody, not a choice: no new option, box, screen or right. A company that collects nothing sees no difference (prove it: same release digest, no migration of its data).
RED FIRST: both faults above, exactly, with the amounts on the invoices; then the race with Issue; the void; a note that may change; a time entry; the draft case. One control per protection (the archive, the changed amount, the lock against Issue, the freed record after a void).
If the fault does not reproduce, stop and say so with the test that shows it.
Also look for the same hole beside it (a stage billed, a unit's rent, a freight line, an expense) and list what you find with a reproduction; fix it here only when it is the same guard.
NUMBERS: no migration expected; if one is needed 0276. New PostgreSQL files: pack-postgres-shards, then regen-shared.
Push early and often to packet/BILLED-CHARGE-1. Push the code alone as `fix(BILLED-CHARGE-1): code final`; the review starts there. Then gates, controls red, record (at most 80 lines). No PR, never main, never force.

## Ruling after code review round 1 (ACCEPT at 264699060, 21:25Z)
Two small corrections in this same round, no new review: (1) refuse a stage move only when the record LEAVES a billed stage (a billed delivery at "Filed" may go on to "Stored"), with a test and a control for the stage rule; (2) name in the record that the customer's answer on a link (`platform.contact_decide`) moves a stage past this guard: open, a packet of its own. Then gates, your controls and the neighbouring suites, fill the record, push. A type taken off Collect and added back later: name it as a follow-up COLLECT-READD-1.
