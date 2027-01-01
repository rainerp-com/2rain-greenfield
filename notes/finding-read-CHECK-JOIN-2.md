by READ-CHECK-JOIN-2, 2027-01-01T06:08Z

ACCEPT: packet/CHECK-JOIN-2 at 6c0672292791a70fdc649a175d6cb60c1880abe7 (the join, part 1). No musts. By git only, nothing run.
Review: reviews/CHECK-JOIN-2-1.md on claude/review-CHECK-JOIN-2 at b899334e9d.
Shoulds, none hides anything today:
1. The list of stock is blind to a sentence that a small function makes (line-stock-draft.ts:777, goods "used already"): green, and stated by nobody. Covered only while the tick useBeyond is open.
2. Moved lines: a list that would contain itself is refused since REAL-FAULTS-1, and not stated. Covered while operations.structure is open.
3. A planned stop of a charge (stopState=planned) is no stage of the row: a button that asks for it would be a false fault.
4. The record: the PostgreSQL proofs that the join changed have not run on it; one product file changed (an export only).
Point 3 of the order (the key of a role in Customize) is not in this commit: keep the check closed until it is cured and read.
