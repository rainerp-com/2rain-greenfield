# BATCH 267, notes for its joining lane (base: BATCH-266 when that one says "all pieces joined")
## SEND-MAIL-1: ACCEPTED at 64bfcd11a; join when its branch says `record BUILT`
Migration 0272 and reader 203 provisional; `CLASSIFIED` was 1830 there: the generator counts it again.
## SHOP-PLAN-1: ACCEPTED at 442f82ba5; join when its branch says `record BUILT`
Its 0272 and 0273 are renumbered in order; the TIME-TOTALS-1 and LINE-HOST-1 controls and the snapshot move with them. 0273 stops with an error if another piece changed the two places in `booking_resource_window`. Keep both sides in link-set-dependents.ts and surface-runtime-seam.ts. Reader 207 provisional.
## COMPANY-RULES-1, slices 1 and 2 together: WAIT (round 1 of slice 2). Only with BILLED-CHARGE-1 (264 has it).
## MAKE-STOCK-1, HIRE-RIGHT-1, JOB-RIGHT-1: WAIT
## PAIRS-1 (0a8c70cf6), PROOF-1 (da8335625), then PAIRS-FIX-1: all three ACCEPTED; PAIRS-FIX-1 when its branch says `record BUILT`
PAIRS-1 and PROOF-1 are tests, helpers and lists. Shards 304 and 305 clash: pack again; the evidence download needs one more step in ci.yml (PROOF-1's record). Keep PAIRS-FIX-1's version of the control `pairs-lost-connection-named`. Its migration is renumbered with the two APPROVAL-FORM-2 controls. After the join run PAIRS-1's list once more on the joined tree: new parts of 265 and 266 add orders.
