# CI rules since 27 December 2026 (PR 383 is on main, 34ad0c2a4)
1. A record that lands by pull request says `CI tier: pull request`, from its first commit. No run is pasted in later, no commit only to cite one.
2. A pull request that is not finished is a DRAFT: it starts no full run. It is made ready when the work is final and the quick checks are green.
3. After a red full run: let it finish, cure EVERY red, push ONCE, without merging main in between. If only tests, helpers, controls or records changed, only what they can touch runs again. A new base means a full run.
4. The merge queue runs everything, as before. Lanes still open no pull request themselves unless their brief says so.
