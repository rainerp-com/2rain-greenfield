# LINES-AT-ONCE-1 — a record with its lines, made at once from given values

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/LINES-AT-ONCE-1` from `packet/BATCH-286` d13877511. **No migration, grant, right, role or change kind: nothing for the owner to say yes to.** Critical by content: once only, rights, company separation.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** It is no page and no block but one writer behind them. It makes a record of ANY type with any kinds of lines, by the types' own creates. A company makes the type, its lines, starting values, rules and programs in Customize, by hand or by the assistant's drafts, and the writer reads that design as it stands: changing or taking off a part changes what it does. No code or test helper outside the tests names the type it is proven on.

## Found first
The brief says the editor saves in one go. It does not: it presses one create after another (`saveMode: 'sequential'`), and a line that fails leaves the header. What it shares with every writer is the operation gateway; that is the path widened, inside the one transaction that lists of steps already use (`commitConfirmedSteps`). The editor is unchanged.

## What it does (`runtime/src/record-with-lines.ts`, `postgres-provider/src/record-with-lines.ts`)
- **Look** (`look`): the whole run, undone at its end. Answers what would be made with worked-out sums, what differs, what the form fills in, and a mark of exactly that; or every doubt with line and column; or the record that is there already.
- **Press** (`make`): the same run under a lock. It is kept only if it came out as the mark says; else nothing is made and the new look comes back.
- **Checked as typed**: every record through its type's own create in the gateway. What the form writes by itself comes from the editor's own functions, which moved to `typed-values.ts`.
- **Given values are data.** A column the person may not write, or that is not there, is a doubt. A worked-out figure or a system number is compared, never written.
- **Links** by ID, or by a name or code that finds exactly one record (`record-by-name.ts`, taken out of the file import, which uses it too). A company's own unique text field counts as a code here.
- **Prices and starting values**: the given one stays, ours stands beside it. Left out, ours is taken.
- **A draft**: it presses creates only. A create that has a review or a template of its own is refused in words.

## Once only, and the four points of the design's read
1. **Same key or source, other content**: "This was made already, from other values: …" with what differs from what stands there now (the first 20), where the person may open it.
2. **A key is one person's in one company**; somebody else's tells nothing. A source is the company's.
3. **Nobody can take a source beforehand.** The record's ID comes from the person's own key, never from the source. The source gives the create its key alone, and that is not believed: the ID of the request, which only the server gives, carries a proof that this writer made the record, and which content. An ordinary create placed under the source's key is passed over (test and control).
4. **Rules are in the mark**: every value a rule or program read (`rule-reads.ts`, two lines in the interpreter) and the release. A change of that alone is said as such. The mark is keyed by the host, so nobody can try values against it; after a restart, or on another host, a person reads the look again.
A source whose record was archived may come again (200 times).

## First user: the assistant
A create in `erp_plan` may carry `lines`: one step, alone in its plan, one card with every line, one yes. Differences stand among the card's reasons, and then no setting of an AI employee says yes for a person. The words of the tools grew by 4 bytes. **This is not behind a closed kind**: where the assistant is on, it could make a record and its lines before, step by step; now it can do it whole. For the reader to weigh.

## Measured (4 cores, other tests beside it)
| Lines | Look | Press |
|---|---|---|
| 500 | 11 s | 11 s |
| 500, a rule on each | 14 s | 14 s |
| 50, a program on each | 20 s | 20 s |
A program runs in a process of its own, up to 0.4 s a line: so at most 50 such lines at once, said in words. Each transaction has 60 seconds. A press holds the number series of its type that long; a second press about the same source waits 9.5 seconds and is then told that somebody is making it.

## Limits and what is left out
- Reading files, outside systems and baskets; adding lines to a record that is there; lines of lines; a screen of its own.
- A link the form only suggests is left empty. A linked record's own values that only the editor copies (`defaultFrom`) are not copied; the assistant reads and gives them, as before.
- The file import finds a code only where the type's own lookup knows it, as before.

## Controls (7)
`given-record-placed-by-hand`, `-other-company`, `-right`, `-not-as-read`, `-rule-read`, `-whole`, `-two-presses`. MOVE-IN-1 `mi1-bill-second-page` and one of G15-PRICE-DATES follow text that moved; their claims are the same.

## Gates
Node 22.22.2, PostgreSQL 16, in the sandbox.
- **PostgreSQL, 0 failed, 0 skipped:** on the final code `record-with-lines` 7, `-people` 6, `-assistant` 6; `-rules` 3 and `-customize` 3 one edit earlier (the refusal of a create that needs a confirmation). Neighbours, before the last edits, which touch the writer alone: `file-import` 10, `-rights` 9, `-changed` 5, `-clicks` 1, `staff-file-import` 1, `opening-bills` 21, `price-lists` 6, `logic-block-record` 1. (The numbers count each file's outer test too.)
- **Assistant:** `operations-agent` 20, `assistant-endpoint` 29, `booking-slot-assistant` 1. **Web contract:** 94.
- **Unit and integration, every file that reads a changed one (2,271 tests).** Two reds, both the same on the base: `company-rule` "no word, form or choice changes for customer B" (the drafter's pinned prompt, not touched here) and `link-set-later` "only the listed doors mint a confirmation grant" (the order of its second list). `compile-perf-combined` ran out of time beside five other runs and passed alone.
- **One guard's list grew:** `g16-linked-reads-s2` names every reader of change documents. The writer reads two IDs there and no value; the test now holds it to that. It gives out no confirmation: a create that needs one is refused.
- **Architecture, whole folder:** red only what this sandbox cannot do (no real Docker, user root): `dependency-boundaries` 3 (the matrix guard and stale containers), `repository-hygiene` 1 (busy at the deadline), `test-lock-observability` 2 (recording a lease). **For the orchestrator to run.**
- Types: `rest` clean; `postgres` has two errors that the base has too (`workflow-record-created-approval.test.ts` 665, 666). eslint and prettier on touched files, `regen-shared --check`, `check-expected-red`: green. All 7 controls run red and restored.
- **Not verified:** hosted CI; a real model writing `lines` (no model was called); the card in a browser; more than two people pressing at once. `packet/BATCH-286` says STOP still, so its later commits are not merged here.
- One push (670a14dd5) went out with `check-expected-red` red and a broken text in `tools.ts`; the next (d63671892) cured both.

## Test it yourself
1. In the local demo with the assistant on: "Make a sales order for (a customer) with ten lines: …". One card shows all ten; say yes; the order stands as a draft.
2. Ask again with a customer that does not exist: no card, and the answer names it.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/record-with-lines.test.ts` (90 seconds): the "done when" of the brief is its first two parts; the second company is in `record-with-lines-people.test.ts`.
