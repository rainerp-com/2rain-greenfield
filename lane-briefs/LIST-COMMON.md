# LIST: what an engine can refuse, opened by hand (shared part of three lanes)

Piece SAY of the plan (`PLAN.md` on `claude/behave-plan`), its steps 1 and 2 of the recipe and what can be known without the new contract. The owner said on 30 December 2026: "Build the whole plan. All 21 pieces in order, behind the bank and books work". You write lists and tables only: **no product code, no test, nothing for `main`**. A later lane writes each act as blocks from your list, so a must you miss makes the check a lie. That is the one thing that counts here.

**Read first:** `AGENTS.md` (RULE ZERO), sections 1 and 8 of `lane-briefs/BEHAVE-1.md`, `PLAN.md` sections 1 and 2, `READ.md` sections "The refusal list" and 2.2, "The recipe" in `docs/design-notes/behave/PROOF.md`, and `acts/correct-stock.json` with its `.tsv` as the example. Base: `origin/main` f8fca1f721; take `docs/design-notes/behave/` over from `claude/behave-plan` by file.

## For each of your acts
1. Write its act file and run `refusals.mjs`. Follow the act to the end, in TypeScript and SQL, up to where another act begins; say where and why.
2. **Open every refusal yourself.** The script was wrong on more than half of what it sorted alone in six engines. Sort each: **must** (a value the act cannot do without, or is refused when given), **moment** (what is stored just now), **guard** (books balance, once only, companies apart, rights, history), **set-up** (a value that has to be filled in on another page or record; name the page and who may). A refusal that several acts share is opened once and then referred to. In doubt between guard and must: must, with a note.
3. For each **must** and **set-up**: the value, under which other answers or amounts it holds, who gives it (a box on which form, marked or not; or what fills it, and whether that can find nothing), the code and the sentence a person reads, and its name at the gateway where people press if it differs there.
4. **The choices** hidden in the code (an `if` on a setting, a mode, an optional argument): each a choice, a guard or nothing. Then those a very small and a very large business would want and that are not there: a plain list, no design.
5. Who may press it, in which stage, which right is asked, also inside; what it does to money, stock, bookings or rights.
6. **Faults of today** you meet: something asked for that no box gives, a box nothing uses, a must that is not marked, a dead end. With `file:line` and one example a person can follow. Prove the two worst on PostgreSQL.

## Seeing that it is right
After each engine draw 30 of its refusals with a fixed seed, open them again as if you had not seen them, and count how many you sort differently; more than two: go through that engine again. Compare with the existing tests of the engine: each refusal a test names must stand in your list.

## What you hand in
`docs/design-notes/behave/acts/<engine>/`: one `.json` and one `.tsv` for each act; `docs/design-notes/behave/acts/<engine>.md`, at most 120 lines: first ten lines in plain words for the owner, then the table of musts and set-ups for all acts, the choices, the faults. Your minutes for each act by `date -u`, written as it happens. Mark `RAN`, `READ` with `file:line`, `NOT CHECKED`. Wishes for `refusals.mjs` go into your text; do not change the script. Push only to your own branch, after each act, never force; no pull request, no run on GitHub, no advisor tool, no other agents. The repository is public: invented names only. The last commit is `DONE <LANE>` or `STOPPED <LANE>: <plain reason>`.
