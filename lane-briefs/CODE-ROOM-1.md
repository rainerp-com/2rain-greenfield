YOUR ID: CODE-ROOM-1
A ROOM OF ITS OWN FOR A COMPANY'S CODE: the process without logins. CRITICAL, DESIGN FIRST. Migration 0445 if any.

Read lane-briefs/BLOCKS-ROUND.md first; it holds for you whole.

WHY: ADR-0073 (A6) and ADR-0096 (point 10): before anyone outside the platform team can write code, it runs in a process that holds no login and cannot read another process's logins. Nobody built it. Rules, queries, drawings, calculations and workflows of a real company wait for it (`companyCodeHere`, packages/postgres-provider/src/serving-gateways.ts).
STANDS TODAY: the sandbox itself, its limits and its examples; the local demo runs it inside the program that holds the logins.
BUILD: company code runs in a separate process (or container of the same image) that gets only the program's bytes and its inputs, and gives back only its answer.
- No database login, no key, no file of another process, no network but the one channel to its caller. Prove each by a program that TRIES: environment, files, /proc, open handles, sockets, DNS, timing out, eating memory, forking, answering twice, answering for another company.
- One company's run never sees another's: decide between a fresh room for each run and a kept one, with figures.
- Time, memory, size and number of runs at once are limited for each company, so that one company's code cannot slow another's pages. The room dies: the caller says so in words, once-only holds, it comes up again.
- All callers go through ONE interface: saves, queries, drawings, workflow drafts and live runs, examples in Customize. With no room, company code is refused as today; it never falls back to running beside the logins.
- What it costs for each call against today, measured; the pages' speed budgets hold.
- How it is started, watched and updated on a real server, in the way our other processes are (compose files, health); no new software.
It stays closed: the switch `companyCodeHere` is not turned on for a real company by this lane. The account it needs on a server goes on the list for the owner.
DESIGN first with the threats line by line: who can reach what, before and after.

THE OWNER, 28 December 2026 (evening): asked "May one locked account run all the code a company writes?", answered "Yes, all of it". So ONE locked-down account on each server, without logins and without a way to the database, runs a company's rules, lookups, calculations, drawings and workflows. Write it into ADR-0073 (A6) and ADR-0096 (point 10) with this date. It is a yes to the account, not to opening: `companyCodeHere` and the closed kinds stay as they are until the owner has seen the one list of what opens.
