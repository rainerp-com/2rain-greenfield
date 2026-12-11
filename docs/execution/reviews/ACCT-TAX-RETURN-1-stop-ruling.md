# Orchestrator ruling (2026-12-11): ACCT-TAX-RETURN-1 STOP (amendment 5 / amendment 18)

Lane STOP: built-in Sales and Purchasing documents write no tax evidence and no disposition, so they are absent from
the return and cannot be counted generically from the tax read.

Ruling (advisor-checked):
1. The count of issued money documents with no journal entry is ONE shared Books piece, built once from the released
   declarations by canonical ID (amendment 5: never naming Sales, Purchasing or any first-party entity). It is not a
   tax-lane job. It is built with or right after ACCT-STATEMENTS-1 and then used by statements, the tax return and close.
2. No statement and no return is mounted for people until that count includes documents that write no disposition.
   ACCT-TAX-RETURN-1 is already unmounted and lands after statements, so this costs no time.
3. A fixed caveat sentence in place of the count is NOT acceptable (that is the silent understatement the read names).
4. Amendment 18, answered: the gap is CLOSED, not only made visible. Built-in Sales and Purchasing documents must post
   to the books. That is a new Critical writer, so it gets its own design packet (ACCT-DOC-POSTING-DESIGN) and design
   read before any build; it is not folded into the report slices.
5. ACCT-TAX-RETURN-1 stays out of every train until its Critical review is ruled and its follow-up round (mount on
   the statements' generic report form + the shared count) is done. Its Critical review starts now; the STOP blocks
   mounting, not the review.
