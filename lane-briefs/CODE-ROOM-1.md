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

THE READ OF THE DESIGN: REVISE at 4ec79337c (29 December, 02:20Z). Full text: `git show origin/claude/review-CODE-ROOM-1-design`. The direction is right. Take all seven cures and all "take along"; write them into the design in short words and build. NO second read of the design; the read of the code asks for each by its test. RULINGS:
- 1 comes first: compile in a room that runs nothing; the examples go through the ordinary run; the caller judges and stores what the compile gave.
- 7. On GitHub's runners the tests load the AppArmor profile that we ship, for this one program, inside the throw-away machine of that job only. No repository setting is touched and no other job changes. A missing wall is red there, never skipped. Name this change to ci.yml at the top of the record.
- 5. "The room is not there" is an error of its own and never the program's fault.
- 6. Places are kept for saves; the figures stand in the record with the measurement.
- The owner's list gets what the read says is missing, each step in plain words: the shared group, the unit file, the two kinds of server where it will not start, the named owner and deputy, and what stays open.
- The owner's yes of 28 December goes into both ADRs as told before.
Then CODE FINAL CODE-ROOM-1 when the gates of what you touched are green.


## THE CODE READ, 29 December: REVISE at 1549fa4e4: two cures and the ten small ones, then done
The whole read: claude/review-CODE-ROOM-1-code. The walls hold; the shipped service would not start on common servers.
1. The two shared-memory settings that need Linux 6.9 may fail quietly on an older one, and only then: the keeper has already refused a service without a memory limit, and that limit covers this memory. The proof at start says which of the two ways holds. The guide keeps 5.14.
2. The unit file gets PrivateTmp=yes, and one test in ci.yml, in the job that loads the profile, starts THE SHIPPED FILE itself on a clean account and runs `staff room-check`: red when it does not listen.
3. The ten small ones of the read, all. A caller that goes away ends its room, with a test for that caller. "No room" while an upgrade is staged is a wait, never a refusal. The list for the owner gets the step that sets CODE_ROOM_SOCKET and restarts.
4. My ruling on test:integration: on a machine without root the wall tests are SKIPPED BY NAME with one line that says why; where CODE_ROOM_TEST=unit is set (GitHub) a missing wall stays red. A laptop that cannot make rooms must not be red for ever.
Push CODE FINAL AGAIN CODE-ROOM-1; the same reader looks at the changed lines only.


## SECOND READ, 29 December: ACCEPT at ac37cbb60 (claude/review-CODE-ROOM-1-code-2). Words and one notice, then BUILT; no new read
1. The guide: step 4 also right for Ubuntu 22.04 and Debian 12 (take the `AppArmorProfile=` line out); no login file may be readable to the new account; the command line of the demo is never used on a signed-in database.
2. An upgrade that waits for a room is told to the owner of the business where failed upgrades are told today, not only in the log.
3. The two cases that drop out when a machine has no swap or no Ubuntu restriction print their name and "not tried", and are red on GitHub like the others.
Push BUILT CODE-ROOM-1.
