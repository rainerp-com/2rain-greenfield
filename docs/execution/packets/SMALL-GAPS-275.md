# SMALL-GAPS-275 — A second number at a move, a list to bill, two links compared, a customer still there

Status: BUILDING
CI tier: pending full
Branch `packet/SMALL-GAPS-275` from `packet/BATCH-274` 2d55460ef. PROOF-2 list: HIRE S41, MAKE 29, REPAIR S5 and S7. No question for the owner so far. No new right, role, ledger role, account or tax rule. All names and amounts are invented.

## 1. A second number, given by a move (HIRE S41)
- **Exists, reused:** the number engine of NUMBER-OWN-1 (one lock for each series, above the highest there is, archived records too, a series per company) and its form "Number by itself".
- **New:** the same form asks when: at the first save, or at one named action. A record can have one of each. The action gives the next number and writes it in its own save, with its history line. Going back keeps it; the action pressed again gives the next one.
- **Refused in words at the draft:** an action the database itself does (a customer's answer on a link, a posting), because it would skip the number; two numbers with the same letters on one type.
- **Doors:** page, assistant, a step of another record's action, a made record's first move, an approved request: all end in the one writer of moves.

## 2. Ready to bill (MAKE 29)
- **Exists, reused:** "Ready to bill" for price rules; what is left to bill of a record, as its bill button and the warning at a move read it (`unbilled-lines-read`), under the person's own rights.
- **New:** the owner names a bill button and the stages that mean done. The list then shows the records in those stages with something left to bill, the amount, the oldest first. Without the right to see prices: nothing is told.
- **Hours ahead of the plan:** first tried with what exists (a percent of two totals and a colour rule with the owner's own share). If it can be set up it is proved and nothing is built.

## 3. Two links of one record agree (REPAIR S5, S7)
- **Exists, reused:** the table of facts a move can wait for (FACTS-1) and "it stays so" of EVERY-LINKED-1, asked by every writer of a record.
- **New fact:** what this record links to over A links over B to the same record as this record does over C. Asked at the named action, and, where the owner ticks it, at every save that sets or changes one of the two links. A record without C (work for ourselves) or without A passes.
- **Old records** that differ already can still be edited; only a save that brings a difference is refused.
- **Doors:** page, file, assistant, another record's button, a link set later, a restored record. A merge of customers moves both links together.

## 4. The linked record is still active (REPAIR S7, HIRE S43)
- **Exists:** a rule on a yes/no of the customer (`proof2-hire-rhythm`), and a wait for a stage of a linked record. Neither sees that the linked record was archived or merged away.
- **New fact:** the linked record is not archived, asked through the link at the named action.

## Everything new
Closed in the real sign-in until its own review (`staff_member_closed_part`, one last text with all rows; the only migration expected, 0327). Company B: the same release bytes; only offers are added. Locks follow ADR-0094 point 9: the linked record is read FOR SHARE after the record's own row; the series lock is the last one taken.
