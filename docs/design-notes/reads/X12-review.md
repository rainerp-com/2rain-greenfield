FIX
X12-DERIVED-CHAINS silent-harm review (rule 24.2). Tip e4e8af767, code 17f89cb1b, base 3a4a20f63. Read-only; nothing run locally.
Evidence runs 46228243040, 46229906314, 46230205295: all success (gh); controls run confirmed checked out at 17f89cb1b.
FIX 1 (blocking) - the rows guard runs at approve only; activate and rollback do not re-check (customization-service.ts approve ~2123).
  approve() and activate() are separate calls (the suite calls them separately); activate() only checks the approval has
  not expired. Approve with 0 live lines; before activation someone saves a line under the old rule (net = amount -
  discount: 100 - 10 = 90.00); activate() swaps in net = amount - discount - allowance. The stored 90.00 stays beside new rows at 85.00 and the subtotal sums both.
  rollback() is the same hole in reverse (a stored computation "removed/changed" with live rows, never checked): 85.00
  rows live on under the release whose rule says 90.00. Also the check is on adminPool outside the swap fence, so a write
  can land between check and swap. Ask (blocking): re-run the check in activate() under the swap. Rollback: check it or
  record it as owed beside the archived-row item.

FIX 2 (fix or record owed) - a stored derived value may read a figure the core writes, and core writes never re-derive (focus 6).
  The binder accepts any stored decimal of the row as an operand; open-item.ts/document-tax.ts only refuse a role field
  BEING computed, not being READ. The open-item executor writes total/applied/balance (and TAX-2 the tax total) by direct
  UPDATE, not through deriveStoredDecimals. X12's member makes this tenant-reachable (target must be a tenant field,
  operands are unrestricted). Example: "Due after retention" = balance - retention(10.00), absentAs balance 0. Draft:
  stored -10.00. Issue: core freezes total 107.00, balance 107.00; stored value still -10.00 (should be 97.00). After a
  50.00 payment balance is 57.00; stored value still wrong (47.00 expected). Ask: refuse a stored derived value whose
  operand is a core-written role (number, subtotal, total, applied, balance, tax total); point the author to a derived
  total, which is read fresh. The gap predates X12 (s1, authored only); it needs main's document-tax.ts, so it can land
  at integration or be recorded as owed, but not silently.

FIX 3 (blocking) - absentAs may name a total in a derived total, turning "absent, never a partial sum" into a number (focus 3).
  A total is NULL only when a live line has no amount (zero lines is a typed 0). With absentAs {subtotal: 0} on
  grand = subtotal + freight: lines 100.00, (none), 50.00, freight 25.00 -> reads 25.00, not withheld/absent (true >= 175).
  And render.ts never prints absentAs, so the approver "reads each formula" without it. Ask: binder refuses absentAs on a
  total or derived-total operand; render shows every "missing X counts as N".
Clean on the branch:
(1) Order: every derived value of the record type is on every create/update contract (projections.ts 2975), evaluated
  once, in pinned order, each result fed back into `values` before dependents read it; a client-sent derived value is
  overwritten before use. Kahn with smallest ready field ID; cycle refused with its path. Overflow nulls the operand but
  the write is refused at all three call sites. No stale/zero operand, no double evaluation found.
(2) Rounding: one site (evaluateDerivedField), exact BigInt intermediates, one half-away-from-zero round to the value's own
  scale; a dependent reads the stored rounded text. 3 x 10.333 = 30.999 -> 31.00; 7% of 31.00 = 2.17 (exact route 2.16993
  -> 2.17, same). Where they differ, the stored value wins by design: 1 x 10.105 -> 10.11; 50% of 10.11 = 5.055 -> 5.06
  (5.05 from the unrounded 10.105). Nothing is rounded twice.
(3) Withholding: withheld total, unselected stored field, or withheld earlier derived total -> withheld, and it propagates
  down the chain; no field-level masking happens after the provider that could leak. Only FIX 3 breaks "never partial".
(4) Floors: the four sites + supported maximum agree on the branch; both parsers refuse an out-of-order pin.
  MERGE HAZARD: main's operation 12 is now LINE_TRANSITION and query 8 is BOOKING_AVAILABILITY - both collide exactly.
  Chain reader must become 16 and sit ABOVE open-item-posting 15 / tax 14 in all four ladders; derived total must become
  9 above availability 8. If 12 were kept, a main binary (reader 12, no order feed) could accept a chained release that
  also has line transitions and compute the dependent from the PRIOR operand: qty 3 -> 5, amount 31.00 -> 51.67, tax stays 2.17 instead of 3.62.
(5) Archived rows: confirmed as recorded. Restore does not derive. Line 3 x 10.333 = 31.00 archived; rule changed to
  x 1.07 (allowed, no live rows); restore -> still 31.00 (33.17 expected), summed into the subtotal until its next save.
  Added rule -> restored row is NULL -> total absent (safe). Owed item stands; FIX 1 is the same harm with no record.
(6) TAX-2/G12: derived totals are never stored, so nothing frozen is fed by them; a tenant "tax = subtotal x 0.07" derived
  total can differ from the core's per-component tax but is display-only and not yet on surfaces. See FIX 2 for stored.
