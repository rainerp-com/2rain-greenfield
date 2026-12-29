# LINES-AT-ONCE-1 — a record with its lines, made at once from given values

Status: BUILT (gates green in lane; full CI rides the orchestrator batch)
CI tier: pull request
Branch `packet/LINES-AT-ONCE-1` from `packet/BATCH-286` d13877511. **No migration, grant, right, role or change kind: nothing for the owner to say yes to.** Critical by content: once only, rights, company separation.

**RULE ZERO. Which blocks make this, and can a company build the same in Customize without us?** It is no page and no block but one writer behind them. It makes a record of ANY type with any kinds of lines, by the types' own creates. A company makes the type, its lines, starting values, rules and programs in Customize, by hand or by the assistant's drafts, and the writer reads that design as it stands: changing or taking off a part changes what it does. No code or test helper outside the tests names the type it is proven on.

## Found first
The brief says the editor saves in one go. It does not: it presses one create after another (`saveMode: 'sequential'`), and a line that fails leaves the header. What it shares with every writer is the operation gateway; that is the path widened, inside the one transaction that lists of steps already use (`commitConfirmedSteps`). The editor is unchanged.

## What it does (`runtime/src/record-with-lines.ts`, `postgres-provider/src/record-with-lines.ts`)
- **Look** (`look`): the whole run, undone at its end. Answers what would be made with worked-out sums, what differs, what the form fills in, and a mark of exactly that, links the design fills in included; or every doubt with line and column; or the record that is there already.
- **Press** (`make`): the same run under a lock. It is kept only if it came out as the mark says; else nothing is made and the new look comes back.
- **Checked as typed**: every record through its type's own create in the gateway. What the form writes by itself comes from the editor's own functions, which moved to `typed-values.ts`.
- **Given values are data.** A column the person may not write, or that is not there, is a doubt. A worked-out figure or a system number is compared, never written. No text is cut: a date with a time goes through the file import's own reading (`dateTimeCell`) and the create's (`parseCivil`), so a zone on a time of the place's clock is a doubt; a moment kept in UTC is written whole; a number too long for a computer's number is asked as text.
- **Links** by ID, or by a name or code that finds exactly one record (`record-by-name.ts`, taken out of the file import, which uses it too). A company's own unique text field counts as a code here.
- **Prices and starting values**: the given one stays, ours stands beside it. Left out, ours is taken, and it stands on the card as filled in, with its lines.
- **A draft**: it presses creates only. A create that has a review or a template of its own is refused in words.

## Once only, and the four points of the design's read
1. **Same key or source, other content**: "This was made already, from other values: …" with what differs from what stands there now, links too (the first 20, and that there are more), where the person may open it.
2. **A key is one person's in one company**; somebody else's tells nothing. A source is the company's.
3. **Nobody can take a source beforehand.** The record's ID comes from the person's own key, never from the source. The source gives the create its key alone, and that is not believed: the ID of the request, which only the server gives, carries a proof that this writer made the record, and which content. An ordinary create placed under the source's key is passed over (test and control).
4. **Rules are in the mark**: every value a rule or program read (`rule-reads.ts`, two lines in the interpreter) and the release. A change of that alone is said as such. The mark is keyed by the host, so nobody can try values against it; after a restart, or on another host, a person reads the look again.
A source whose record was archived may come again (200 times).

## First user: the assistant
A create in `erp_plan` may carry `lines`: one step, alone in its plan, one card with every line, one yes. Differences stand among the card's reasons, and then no setting of an AI employee says yes for a person. Every number that differs is on the card at once; of the others 20 lines in all, and the rest under "And 7 more". The model gets 20 and how many it does not. Each line counts as an act: with the record, more than ten are a bulk. After a lost answer the assistant looks once more by the same key, and asks again before it plans anew.

**What would open.** The local host with the assistant on has the writer: one yes there can make a record with up to 500 lines, where a plan had 12 steps and could stop halfway. No new right, kind, posting or sending. The signed-in host stays WITHOUT it: its assistant hears no word of `lines`, neither in the tool, the example nor a hint, and adds a record and its lines step by step as before. Opening it there is the owner's yes, later: hand `recordWithLines` to `staffChat`, and the words come by themselves.

## Measured (4 cores, other tests beside it)
| Lines | Look | Press |
|---|---|---|
| 500 | 11 s | 11 s |
| 500, a rule on each | 14 s | 14 s |
| 50, a program on each | 20 s | 20 s |
A program runs in a process of its own, up to 0.4 s a line: so at most 50 such lines at once, said in words. Each transaction has 60 seconds. One look or press runs at a time on each host (`one-at-a-time.ts`): the next waits 9.5 seconds holding no connection and is then told so, and that nothing of its own began. A press holds the number series of its type that long; a second press about the same source waits 9.5 seconds and is then told that somebody is making it.

## Limits and what is left out
- Reading files, outside systems and baskets; adding lines to a record that is there; lines of lines; a screen of its own.
- A link the form only suggests is left empty. A linked record's own values that only the editor copies (`defaultFrom`) are not copied; the assistant reads and gives them, as before.
- The file import finds a code only where the type's own lookup knows it, as before.

## Controls (9)
`given-record-placed-by-hand`, `-other-company`, `-right`, `-not-as-read`, `-rule-read`, `-whole`, `-two-presses` (now on two servers, since one server lets them in one by one), `-link-filled`, `-bulk`. MOVE-IN-1 `mi1-bill-second-page` and one of G15-PRICE-DATES follow text that moved; their claims are the same.

## Gates
Node 22.22.2, PostgreSQL 16, in the sandbox.
- **THE CODE READ, 29 December** (REVISE at 20a91054b, `claude/review-LINES-AT-ONCE-1-code`): B1 to B5 and the three small ones are cured; where they changed what is written here, it is written above. Whole files, 0 failed, 0 skipped, unless said:
  - `record-with-lines` 8, `-people` 6, `-rules` 8 (the links and the moments are there), `-assistant` 8, `-customize` 3; `staff-chat` 1 (B2 on the signed-in host), `staff-chat-browser` 1 (the card opened in Chromium); `assistant-endpoint` 32 (both hosts, the card, the lost answer), `operations-agent` 20; `one-at-a-time` 3.
  - Neighbours: `file-import` 10, `-rights` 9, `-changed` 5, `staff-file-import` 1, `record-import` 1, `link-start` 14, `-fill` 1, `-import` 1, `-rights` 6. Unit, integration and compiler files that name a changed file: 481, one red that the base has too (`link-set-later`, below).
  - All 9 controls run red and restored. 500 lines now: look 8 s, press 7 s; with a rule each 11 and 12 s.
  - Beside the read: a given link or text whose line cannot stand without it no longer hides the differences of the other lines; the same moment sent again is no difference; the terminal (`agent`) shows the reasons too.
  - Architecture, whole folder: the same 6 reds as below and no other (`dependency-boundaries` hangs without a Docker, so it ran by itself with the stand-in: 23 of 26). Neighbours of the assistant: `booking-slot-assistant` 1. Types, eslint, prettier, `regen-shared --check`, `check-expected-red`: as below.
- Before the read:
- **PostgreSQL, 0 failed, 0 skipped:** on the final code `record-with-lines` 7, `-people` 6, `-assistant` 6; `-rules` 3 and `-customize` 3 one edit earlier (the refusal of a create that needs a confirmation). Neighbours, before the last edits, which touch the writer alone: `file-import` 10, `-rights` 9, `-changed` 5, `-clicks` 1, `staff-file-import` 1, `opening-bills` 21, `price-lists` 6, `logic-block-record` 1. (The numbers count each file's outer test too.)
- **Assistant:** `operations-agent` 20, `assistant-endpoint` 29, `booking-slot-assistant` 1. **Web contract:** 94.
- **Unit and integration, every file that reads a changed one (2,271 tests).** Two reds, both the same on the base: `company-rule` "no word, form or choice changes for customer B" (the drafter's pinned prompt, not touched here) and `link-set-later` "only the listed doors mint a confirmation grant" (the order of its second list). `compile-perf-combined` ran out of time beside five other runs and passed alone.
- **One guard's list grew:** `g16-linked-reads-s2` names every reader of change documents. The writer reads two IDs there and no value; the test now holds it to that. It gives out no confirmation: a create that needs one is refused.
- **Architecture, whole folder:** red only what this sandbox cannot do (no real Docker, user root): `dependency-boundaries` 3 (the matrix guard and stale containers), `repository-hygiene` 1 (busy at the deadline), `test-lock-observability` 2 (recording a lease). **For the orchestrator to run.**
- Types: `rest` clean; `postgres` has two errors that the base has too (`workflow-record-created-approval.test.ts` 665, 666). eslint and prettier on touched files, `regen-shared --check`, `check-expected-red`: green. All 7 controls run red and restored.
- **Not verified:** hosted CI; a real model writing `lines` (no model was called); a card with real lines in a browser (its list of more reasons was opened there); more than two people pressing at once. `packet/BATCH-286` says STOP still, so its later commits are not merged here.
- One push (670a14dd5) went out with `check-expected-red` red and a broken text in `tools.ts`; the next (d63671892) cured both.

## Test it yourself
1. In the local demo with the assistant on: "Make a sales order for (a customer) with ten lines: …". One card shows all ten; say yes; the order stands as a draft.
2. Ask again with a customer that does not exist: no card, and the answer names it.
3. `PATH=/tmp/fakebin:$PATH ICU_TIMEZONE_FILES_DIR=$PWD/zone-data/icu node --import tsx --test test/postgres/record-with-lines.test.ts` (90 seconds): the "done when" of the brief is its first two parts; the second company is in `record-with-lines-people.test.ts`.
