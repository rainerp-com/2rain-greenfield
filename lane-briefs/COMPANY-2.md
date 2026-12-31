# COMPANY-2: a company of the owner's is set up whole, the design first

A business can have several companies of its own. Today a second one can hold no stock, its business clock can be set by nobody, and with it the first page ends in an error (doors 4, 33 and 34 in `docs/design-notes/fit/WHOLE.md` on `origin/claude/fit-whole`; section A.10 is the plan, `PARTS.json` the walk that proves it). That was read at an older main.
**Read first, all binding:** `AGENTS.md`; from `origin/claude/lane-briefs`, folder `lane-briefs`: `RULE-ZERO.md`, `OWNER-RULES-1225.md`, `CI-RULES-1227.md`, and from `FIELD-MEANING-1.md` the parts INSTALLS, POSTGRES IN THE SANDBOX, TEST DATABASE SIZE; `docs/architecture/posting-kernel-guarantees.md`.
**Branch:** new, `packet/COMPANY-2`, from `origin/main`. If it exists: stop. Later it joins on top of BATCH-298, 303 and 304, which are not on main: look with git at what they change in your files and say it in the design; do not merge them.

## 1. What is still true (one page, RUN on PostgreSQL)
Make a second company in each way that exists (form, file, own button, assistant, workflow, restore from the archive) and say for each: can it take goods in, book at 00:30 on its own day, is the first page whole, who sees it at once. The program as it is on main today, with file and line.

## 2. The first page (build it now)
Door 34 alone: with a second company the first page opens, in the last company used, else the main one. Its tests. No right, no migration. If it needs one, it goes into the design instead.

## 3. The design (`docs/execution/packets/COMPANY-2-design.md`, at most 150 lines)
One database function that sets a company up, called by the write itself, in its transaction, on every way: the clock first, then the stock row; only what is lacking is added; if it fails, there is no company. Older companies without it get it at the upgrade. Say exactly:
- each function: its login, what it takes, what it refuses, its locks; what two presses at the same moment do, a stop in the middle, a restore, a company of which stock stands already;
- **the clock:** which day and place it begins with, from where, who may change it and from which day on; that no day of money or stock moves that stands already;
- **companies stay apart:** what the new one can never read or take from the others;
- **who may make one and who sees it.** Two answers, both designed, for the owner has not chosen yet: (a) as today, whoever may see all companies sees the new one at once; (b) only the people ticked when it is made. Build nothing that decides it. Say what each costs and how one goes over to the other;
- what of this changes for people who work today, and what stays closed until the owner opens it: in plain sentences, with one example each. A right that somebody loses counts too;
- the slices, the tests, and which of the five areas (money, stock, permissions, company separation, migrations) each touches.
No trade, document type or company known by name. What is general here for any type that needs a set-up of its own is said, and not built.

## 4. Hand in
Push after every part to your own branch, never force. No pull request, no run on GitHub, no advisor tool, no other agents. Invented names only, the repository is public. Mark RUN, READ, NOT CHECKED. Before the end for section 2: its files and neighbours, both type checks (`NODE_OPTIONS=--max-old-space-size=7000`), eslint, prettier, `regen-shared --check`, `scripts/check-expected-red.sh`. The first eight lines of the design are for the owner, in plain words. The last commit is `DESIGN COMPANY-2` or `STOPPED COMPANY-2: <plain reason>`. An independent read follows; another lane builds.
