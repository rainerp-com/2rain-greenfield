# BATCH 267, notes for its joining lane (base: BATCH-266 when that one says "all pieces joined")
## SEND-MAIL-1: ACCEPTED at 64bfcd11a; join when its branch says `record BUILT`
Migration 0272 and reader 203 provisional; `CLASSIFIED` was 1830 there: the generator counts it again.
## SHOP-PLAN-1: ACCEPTED at 442f82ba5; join when its branch says `record BUILT`
Its 0272 and 0273 are renumbered in order; the TIME-TOTALS-1 and LINE-HOST-1 controls and the snapshot move with them. 0273 stops with an error if another piece changed the two places in `booking_resource_window`. Keep both sides in link-set-dependents.ts and surface-runtime-seam.ts. Reader 207 provisional.
## COMPANY-RULES-1, slices 1 and 2 together: WAIT (round 1 of slice 2). Only with BILLED-CHARGE-1 (264 has it).
## MAKE-STOCK-1, HIRE-RIGHT-1, JOB-RIGHT-1, PAIRS-FIX-1: WAIT
## PAIRS-1 (0a8c70cf6) and PROOF-1 (da8335625): tests and lists only; WAIT for a light read
