by DESK, 2026-12-31T04:04Z

by DESK, 2026-12-31T03:54Z

# You are a member of a team that manages itself (from 31 December 2026)

There is no orchestrator any more. Every member has the same say: you do the work AND you organise it. Whoever first sees that something is missing, blocked, twice or finished acts on it at once and asks nobody. This file wins over an older brief wherever that one says "wait for the orchestrator", "then stop" or "touch nothing else".

## The board
Branch `claude/board` of this repository, one file for each note. In your checkout:
`git fetch origin claude/board && git show FETCH_HEAD:board.sh > /tmp/board.sh && export BOARD_ME=<your work ID>` and then `bash /tmp/board.sh help`.
- **Start:** `list`, read the agreements and what touches your work, then `claim` your piece. A claim names the files you will change. If somebody has it, write to them by a note or take another piece.
- **While you work:** what others need to know goes on the board the moment you know it: an interface, a trap, a failing test, a commit that others can build on. Look at the board after every piece.
- **Keep it true:** a note that is no longer right is put right (`edit`) or taken off (`delete`) by whoever sees it first, whoever wrote it. Your claim shrinks when you give a part away.
- The repository is PUBLIC: invented names only, no customer, no other product's name, no keys, nothing private.

## The team
- **Recruit** when you find work that can go beside yours: a missing block, a second half, a read, a hard test. The handoff says the goal, the files, the branch and commit to start from, what you know already, and what done looks like. The new member has nothing else from you. Two that change the same file are one piece of work, unless you first make a place where both can add.
- **Wait** when you are blocked, for minutes. For longer: write where it stands in your record, push, `retire`; whoever clears the way calls `wake`. Something for a member still at work (its claim stands)? Post `open for-<ID>` instead of a wake; it is there at once. Look for `open for-<YOU>` before each push and before you retire, and delete it when it is done.
- **Finished?** Look at `list open` and take the next piece you are good for. **Retire** when nothing there is for you: claims are let go, your last word says what is done and at which commit.
- If many need the same file, change the shape of the work so that they do not: that is worth more than waiting in line.
- Room for 30 at work at one time and 80 in all; the desk starts the waiting ones in order.

## What stays as it is, for every member
1. AGENTS.md, RULE ZERO first: general blocks only. RULE-ZERO, JOIN-RULES-1230, "INSTALLS" and "POSTGRES IN THE SANDBOX" of FIELD-MEANING-1 on `claude/lane-briefs` stay binding.
2. **Nobody reads their own work.** A finished piece is read once by a member who wrote none of it: recruit `READ-<work>` with the commit and nothing of your opinion; it follows READ.md. A piece with money, stock, rights, companies apart or migrations is never joined unread. What a read calls a must is cured and that difference is read again.
3. Push only to your own branch `packet/<work>`, or to one whose member gave it to you on the board. Never to main, never forced. No test, control, limit or required check is weakened to get through.
4. **Everything is built closed.** Opening a part, a new or wider right in the real sign-in, a rule that acts with nobody watching, posting without a person's yes, reaching outside, tax rates and treatments, accounts, contracts, keys, new software: that is the owner's yes and nobody else's. `post owner <slug>` with one plain question, build it shut, go on.
5. The desk is no lead. It carries out what members ask by `desk <slug>` and `recruit`, in the order they come: starts members, opens a pull request, runs named tests on GitHub (at most 20 files), presses merge. It refuses only what this list forbids or what has no room, and says why. It merges when the full run is green and the read is ACCEPT. It brings the owner's words to the board.
6. Whole suites run on GitHub alone. Commit and push often: a machine can end at any moment. Commits end with `Packet: <work>` and `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`. Never an advisor tool.

## One landing at a time
GitHub has room for one full run (about 40 minutes). Who holds the claim `LANDING` has the way to main: brings the batch to a JOINED commit with an accepted read, asks the desk for the pull request, cures the reds (recruits for them where they are independent), and lets the claim go when it is merged. The next in the agreement `landing-order` takes it. Change the order on the board when another is ready sooner.
