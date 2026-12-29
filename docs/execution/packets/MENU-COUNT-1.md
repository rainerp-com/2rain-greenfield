# MENU-COUNT-1: a menu entry shows how many rows a view holds

Status: CODE FINAL, 29 December 2026; waits for its one independent read (rights, company separation)
CI tier: pull request
Branch `packet/MENU-COUNT-1` from `packet/BATCH-288` 238ff6f816. Critical by content: rights, company separation.

**Grants: none. Migration, table, right, login, package: none.** Nothing is stored; each count runs as the person.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The menu entry gets one setting;
what is counted is a list or view the company has or makes. The tests stand on types a company made; no code names one.

**What a company gets.** Customize, "Show how many in the menu", for any entry, its own or a ready one: which list or saved view is counted, and
whether 0 is shown. Changed and taken off the same way, by hand and by the assistant. Up to 12 entries.

## How it works
- **One new change kind, `declareMenuCount`** (no kind touches a menu entry, so none could be widened), one optional key
  `menuCounts`; a design without it keeps its bytes. Reader 293 and shards 859 and 860 are provisional.
- **The count is the one of a first page** (`shownPart`): the person's rights, company, own records, no view that a
  field hidden from them narrows. No second way to count was made.
- **After the page** its script asks `/?menuCounts` once for all entries. A number that is not theirs to see, that failed or
  took over 2 seconds is not in the answer, and nothing says which. The page says only "this menu asks", and only where
  this person's menu has a counted entry.
- **Kept for 20 seconds** (note, point 1): the next page brings the numbers with it and asks none. Kept for one person,
  sign-in, company, design and state of the rights; any other finds nothing. Whatever the person presses, in any
  window, takes it away. What the assistant's panel reads by itself on each page is no press.
- **Fresh:** after a press answered in place, each minute while the page is in view, at once on coming back to it. No
  answer takes the old number away. Asking by the clock is no activity to the sign-in: it ends when it is due.
- **The numbers wait, not the save** (note, point 2): the whole program counts one menu at a time, one number after the
  other, at most 6 seconds for one menu; before each it lets a running press go first. A menu waits up to 60 seconds.
- "99+" above 99, the full number on hover and for a screen reader; "12+" with the reason where a list says not all is shown.

## Refused, and said
- Refused: a view, a list or an entry taken away while a number leans on it, with what to do first.
- Said to the approver: what is counted; a counted view that keeps other rows now; a role that no longer sees the number,
  whichever change took it. For a list of an engine's rows no role is named: the design does not name its rights.

## Measured (sandbox, 4 cores, server and callers on the same machine, 6 connections as in the real sign-in)
Ten entries, ten different counts, over one list of 200,000 records with nine views (another of 200,000 beside it):
| | ms, median (longest) |
|---|---|
| the page itself | 62 to 81 (95) |
| ten numbers, one person, after the page | 2,250 to 3,100 (3,250) |
| the same ten over two records | 627 (696) |
| a save alone | 55 to 62 (103) |
| a save beside 20 people asking at once | 64 (93) |
| their numbers | 34,400 (59,300), all of them there |

With two menus at a time a save took 75 (140) against 49, so it is one. **What that costs:** 20 people at once over such
a list wait up to a minute, and somebody else's change is then told later than a minute (small lists: some 12 s, reckoned).

## Tests
- PostgreSQL: `menu-count` 7 (rights, own records, a hidden field, another company, from page to page, zero, a table gone
  or held, one connection), `menu-count-clicks` 4 (Chromium: set, changed, taken off; the minute, the background, the press).
- Unit: `declare-menu-count-customize` 8, `menu-count-memory` 4. **Controls**, two: `menu-count-older-right-shown`,
  `menu-count-other-company-shown`.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16, Chromium), on the final program
- Types (both halves), eslint and prettier on touched files, `regen-shared --check`, boundaries, controls validated and
  the two run red and restored: green.
- PostgreSQL, all green: the two new files (11), and what shares the changed code: `first-page` and `first-page-clicks`
  (16), `find-and-notice-clicks` and `page-budget` (7).
- Unit, compiler, integration, the 346 files that reach the change: 4,673 passed, 6 red: 4 cured, 2 (speed) green alone.
- Architecture, 55 files: red are four that want a real Docker (`matrix ...`; `test-lock-observability` did not end here) and
  `ci-checkout` "a job whose tests name an older commit", red on the base here too (short history).
- **Pinned again on purpose:** customer B's three digests of what Customize offers (compared kind by kind: only the new kind
  and two shorter examples, of `declareKeptWhile` and `declareKeptLinks`, which pay for it; its release did not move), and
  seven golden pages (only the page's script differs).
- **Not run:** the full run, the other PostgreSQL files, `check-records.sh` (short history), a real model, the real sign-in.

## Limits
- What is kept is kept in one program. Were there several, a press in one leaves a number up to 20 seconds old in another.
- The entries under the account button have no number; one in a folded group is seen once the group is opened.

## Test it yourself
1. Customize, "Show how many in the menu", an entry, one of your views, Draft change, Approve, Activate now.
2. Open any page: the number comes a moment later. Make a record of the view: one more. Remove the view: refused, and why. With a role
   that has no right to that list: no number.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"MENU-COUNT-1","base":"238ff6f81609a0b03b1ad725302dd4e7b1db6f01","head":"69d43ad0d460b9788ca5eaf0b61a3d08fde91515","changedPaths":[".github/workflows/ci.yml","apps/web/src/app-server.ts","apps/web/src/menu-count.ts","apps/web/src/surface-client.ts","apps/web/src/surface-launcher.ts","apps/web/src/surface-runtime.ts","docs/execution/audits/AI-COVERAGE.md","docs/execution/packets/MENU-COUNT-1.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/menu-count.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/role-reads.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/customization/src/apply.ts","packages/customization/src/apply/declare-menu-count.ts","packages/customization/src/apply/shared.ts","packages/customization/src/change-kinds/declare-kept-links.ts","packages/customization/src/change-kinds/declare-kept-while.ts","packages/customization/src/change-kinds/declare-menu-count.ts","packages/customization/src/change-kinds/index.ts","packages/customization/src/change-member.ts","packages/customization/src/menu-count-words.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/staff-review-kinds.ts","scripts/run-matrix.sh","test/agent/build-eval-cases.ts","test/architecture/general-blocks.baseline.json","test/architecture/repository-hygiene.test.ts","test/evidence/MENU-COUNT-1.expected-red.json","test/fixtures/change-kinds.json","test/fixtures/company-rule-pins.json","test/fixtures/g2/language-conformance/decisions/MENU-COUNT-1.json","test/fixtures/section-blocks-s1/golden-renders.json","test/helpers/block-pairs.ts","test/helpers/kinds-without-fields.json","test/helpers/menu-count-fixture.ts","test/helpers/part-pairs-parts.ts","test/helpers/reachability-producers.ts","test/helpers/staff-kind-fields.json","test/postgres/menu-count-clicks.test.ts","test/postgres/menu-count.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/declare-menu-count-customize.test.ts","test/unit/design-writes.test.ts","test/unit/line-host.test.ts","test/unit/menu-count-memory.test.ts"]}
```
