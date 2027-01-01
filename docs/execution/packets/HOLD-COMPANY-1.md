# HOLD-COMPANY-1 follows a released hold in its company

Status: BUILT, hosted checks and independent read pending
CI tier: pull request

## For the owner

When a receipt has just been released from a hold, that receipt still has to
wait for the hold to be voided. A receipt or a hold with the same ID at another
company can no longer make it wait. This applies to review and use.

## How it works

Use the company already read from the paper at review and held by the
operation on use. Both the archived link and the live hold have to be in that
company. The release still supplies the exact record types and links. The
hold value reader also receives the company and hold type to distinguish
identical IDs.

The same company scopes the record held for, the posted target readback,
the amounts used and the invoice date on the credit review. Issue and void
share the credit and invoice locks in record order, keeping both types in
case of equal IDs and checking the stored invoice link after locking. Void
also checks the paper's own stage and credits only in its company. No new
grant, database change or posting rule.

## Evidence

The existing signed-in held-money proof checks refusal before voiding and
the balance that stays owed. Two synthetic rows are copied into another
company by the fixture. An archived line there names a different receipt
here, and an open hold there has the ID that is voided here. Reviews proceed
in both cases. The copies are absent during the intervening void, which
still requires a unique source. The invoice proof keeps a copy of a live
credit elsewhere after the original is voided and then voids its own invoice.
Each new control drops one company condition. The earlier controls keep
their intended refusal checks with the additional argument.
