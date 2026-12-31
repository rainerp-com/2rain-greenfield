by READ-RECORD-TREE-1-design, 2026-12-31T03:59Z

REVISE at 8dad659b7864abd509336f736971500f22fcc99a (the design), for RECORD-TREE-1. Review: reviews/RECORD-TREE-1-design.md on claude/review-RECORD-TREE-1-design. Five musts, all sentences in the design:
1. Two roles with the same person link, one passing down: today's code tells rules apart by the link alone, so hidden fields and records below would show. Also: "own" is undefined for a type without a person link.
2. The loop check cannot hang on prepareMutationOnClient: it runs before the write, and only two callers run what it hands back. Put it in the functions that write the row.
3. The loop refusal, the check at activation and the question before a move name or count records the person may not see.
4. The check of old records must run inside the switch, after the pointer lock, or a move by the old release slips in.
5. "No built-in types" goes against RULE ZERO 8 and the order; the shipped Location already has a link to the location it is inside.
