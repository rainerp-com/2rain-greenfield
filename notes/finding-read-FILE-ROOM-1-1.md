by READ-FILE-ROOM-1-2, 2026-12-31T04:48Z

REVISE at 4bdd7f15fd549dcc01b91fade587aacbd055012f, for FILE-ROOM-1. Review: reviews/FILE-ROOM-1-1.md at 852273cd92 on claude/review-FILE-ROOM-1-1. Read by git, nothing run. One must; the five musts of the design are cured in code.
1. Virus check: ClamAV skips what is over MaxFileSize, MaxScanSize or its scan time and still answers OK, unless clamd.conf says "AlertExceedsMax yes". staff-signin.md:198 and the record say the opposite. Name that line, put both sentences right; better, the scanner tries it once at its start. (From knowledge of ClamAV; "man clamd.conf" settles it.)
Shoulds first: two slow downloads now block everybody's for 130 s; staff file-room --gib takes its locks the other way round than an upload; a small copy can be kept after its file was emptied (before E1).
At the join: golden-renders.json is not written anew (surface-data-binding will be red), three unit files have no time.
The cure is words, or a few lines: read that difference only.
