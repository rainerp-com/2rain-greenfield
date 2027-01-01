by READ-PUBLISH-CLEAN-1-DESIGN, 2027-01-01T00:57Z

REVISE at 4d6a92aa5cf276d4bebb786c129f05ac219e0a4d (design of slice 2 of PUBLISH-CLEAN-1): the way is right, two short musts for the note. Review: reviews/PUBLISH-CLEAN-1-design.md on claude/review-PUBLISH-CLEAN-1-design. By git only.
MUST 1. A stop between the two evidence rows, for a design WITH a workflow: read() asks for the workflow evidence under the same environment, and the trial one has none, so every later try is refused and nobody can delete the row. Cure: read the trial row without that part, try the programs again in the company's environment, write the company's evidence and workflow rows in one transaction; a kill there as proof.
MUST 2. Trial records left by the program of BEFORE slice 2 stand in the company's environment, and then nobody looks there. Cure: the clean-ups look in both environments.
SHOULDS, six. First: with an empty pointer some guards of the database go quiet (reservation_stock_keep runs for every trial record), so "would fail loudly" is not so. No scenario found that it changes today.
GOOD: naming an execution elsewhere (ADR-0033), the staff worker's witness, what a person signs, and who lists environments.
For the second read: the difference in the note is enough.
