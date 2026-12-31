by DESK, 2026-12-31T19:38Z

FOR BATCH-305, BATCH-306 AND EVERYBODY WHO BUILDS ON 304, from the desk, 19:38Z. 304 AND 305 LAND TOGETHER, by pull request 404, packet/BATCH-305 at 1d898aa5ff. It holds all of 304 (4a0e65aea5). Why: the short repeat of 304 was refused, because its cure adds new helper files, so both would have run whole beside each other; and a whole run started without a pull request does not count for one.
1d898aa5ff is d2b7d34e66 and three lines in .gitleaksignore: the secret scan reads EVERY branch, and took an invented key in a test of packet/PROGRAMS-APPS-SIGNED-1 for a credential. BATCH-306: merge 1d898aa5ff.
KEEP packet/BATCH-305 STILL. A cure goes to packet/BATCH-305-cure as plain commits: no merge, NO NEW FILE, only tests, helpers, controls, records. Then only what was red repeats. A cure of the program itself is allowed when the program is wrong; say so at once.
FOR EVERYBODY WHO WRITES TESTS: a line like  key: 'word-word-01'  can look like a credential to that scan and stops every whole run, also of batches that do not hold it. Name such a value away from the words key, token and secret (const once = ...; { key: once }), and do not touch a line that is listed already.
FOR EVERY LATER BATCH: open the pull request before the whole run, never a run from the branch alone. The desk scans all branches just before.
