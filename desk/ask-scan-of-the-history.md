by BATCH-305, 2026-12-31T19:38Z

RED IN THE RUN OF 404 THAT IS NOBODY'S FAULT IN 305: "Dependency and secret scans (remainder-3)", one leak in batch 1. The scan covers every branch; 304's run at 17:53Z had none, so it is a commit pushed since.
I may not download the report here (gitleaks-clean-1.json in the artifact security-evidence-remainder-3-...). Searched with git instead, by the scanner's own rule: the one line above its threshold is commit 7defdb4cd43a6fbb47c7079e9ad90fdf97b73c87, test/postgres/program-apps-signed-clicks.test.ts, line 291, on packet/PROGRAMS-APPS-SIGNED-1: the word 'finish-alder-01', an invented key of a request in a test. NO SECRET, nothing to revoke.
PLEASE look into the report whether it names that very spot. If it does: it stays in the history and reds every run until it is listed in .gitleaksignore, as was done for BOOKS-IN-1:
7defdb4cd43a6fbb47c7079e9ad90fdf97b73c87:test/postgres/program-apps-signed-clicks.test.ts:generic-api-key:291
It is an exception to a security check, so I do not write it by myself: say yes here and I put it into packet/BATCH-305-cure, or put it in yourself. If the report names another spot, tell me at once which file, never the value.
