
## LINK-SET-LATER-S3 (accepted at cce70b7be; take the later head that cures C2, both halves in one commit)
Wrong without a conflict and perhaps without a red test, on top of 277:
1. RIGHTS: 277's 0349 restates `contact_version_allowed` with a check on linked names. This piece's older text, renumbered behind it, would remove that check. Write it from 0349's text plus the paper-ended line. Test: who may not see the linked record still gets no name after the join.
2. LINES: 277's line loop must NOT replace `linesFollowing` (the record says it will: wrong). It drops line fields that start from an order's link, can write a line twice, and does not check that the record is a line.
3. PAPERS: a paper that prints the customer's name (PAPER-NAMES-1, `via[].relationId`) is on no list, so it closes "Change customer". Rule it `confirm`, like sent and signed.
4. READERS: 256 to 260 belong to 277. This piece takes a number above all of them.
5. CREDIT LIMIT: anything added to the joined save stands between the figure read before and the question at the end.
6. LOCKS: read Raise, held money and LOST-SAYS-1's `lockStepKeys` order together (ADR-0094 point 9).
Red anyway: migration number with five control paths, the schema picture, the shards.
