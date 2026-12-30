# MENU-COUNT-1: a menu entry shows how many rows a view holds

Status: CODE FINAL, again, 30 December 2026: must 1 and shoulds 1 and 2 of the code read are cured; the orchestrator reads those lines
CI tier: pull request
Branch `packet/MENU-COUNT-1` from `packet/BATCH-288` 238ff6f816. Critical by content: rights, company separation.

**AT THE JOIN, read first (none of it is done here; `apps/web/src` unless said)**
- **PAGES-1, entries:** a company's own page stands in the menu but is no surface, so it cannot get a number yet. Add own pages with a
  `menu` to `menuEntries` (`canonical-model/src/menu-count.ts`), and to `inMenu` in both `readMenuCounts` and `shellDocument`, only those this
  person's menu shows (`ownPagesInMenu`); taking one off is then refused while a number stands beside it. Its link has `data-nav-id` already.
- **PAGES-1, presses:** a press answered in place there does not refresh the menu: `own-page-client.ts` has to send an event the menu hears
  (`northstar-form-ready`, `files-turned`) once the answer is in; the menu should hear `northstar-assistant-did` too. Keep one `menuTree`.
- **BOOKS-PARTS-1:** reader 293 is used twice (`FULL_PAGE_SURFACE_READER`); PAGES-1 and CHAT-BLOCK-1 have 294 to 296, so 297 is free. And a list
  that is not placed is retired in the release only: its number vanishes without a word. `menuCountProblem` must ask `unplacedThings` too.
- **CHAT-BLOCK-1:** each door says what a request is, in `presses` of the assistant's mount: `watch` and `history` are `none`, `ask` is `streamed`.

**Grants: none. Migration, table, right, login, package: none.** Nothing is stored; each count runs as the person.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The menu entry gets one setting;
what is counted is a list or view the company has or makes. The tests stand on types a company made; no code names one.
**What a company gets.** Customize, "Show how many in the menu", for any entry: which list or view, and whether 0 is shown. Up to 12.

## How it works
- **One new change kind, `declareMenuCount`** (none touches a menu entry), one optional key `menuCounts`; reader 293, shards 859, 860 provisional.
- **The count is the one of a first page** (`shownPart`): rights, company, own records, no view that a field hidden from them narrows.
- **After the page** its script asks `/?menuCounts` once for all entries. A number not theirs to see, that failed or took over 2 seconds is
  not in the answer, and nothing says which. The page says only "this menu asks", where this person's menu has a counted entry.
- **Kept for 20 seconds** (note, point 1): the next page brings the numbers with it and asks none. Kept for one person, sign-in, company,
  design and state of the rights; any other finds nothing. Whatever the person presses, in any window, takes it away. The route says what
  is a press: what the assistant's panel reads by itself is none; an answer that streams is one at its start and its end.
- **Whose:** the page sends whose menu it is. With another person signed in in that browser it gets no number (should 1).
- **Fresh:** after a press answered in place, each minute in view, at once on coming back. No answer takes the old number away. It is no activity
  to the sign-in, which ends when it is due.
- **The numbers wait, not the save** (note, point 2): the whole program counts one number at a time, at most 2 seconds each and 6 for one
  menu, for 60 seconds after it was asked. One menu stands back for running presses 300 ms in all, and never for a stream (must 1).
- **Slow lists wait for each other** (should 2): menus go in the order they were asked, but one that has counted for a second lets go first
  those that have not. Who goes from page to page joins what is being counted for them, and it is finished and kept.
- "99+" above 99, the full number on hover and for a screen reader; "12+" with the reason where a list says not all is shown.

## Refused, and said
- Refused: a view, a list or an entry taken away while a number leans on it, with what to do first.
- Said to the approver: what is counted; a counted view that keeps other rows now; a role that no longer sees the number (not for engine lists).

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

With two menus at a time a save took 75 (140) against 49, so it is one. **Not measured again** after the new order: the work is the same,
who comes first is not. On a clock of the test: beside 20 people whose every count takes 2 s, another's 12 numbers are there within 45 s.

## Tests
- PostgreSQL: `menu-count` 9 (rights, own records, a hidden field, another company, another person's page, zero, a table gone or held, one
  connection; twelve entries beside a POST held open and beside a talk), `menu-count-clicks` 4 (Chromium; the second sign-in too).
- Unit: `declare-menu-count-customize` 8, `menu-count-memory` 7. **Controls:** `menu-count-older-right-shown`, `menu-count-other-company-shown`.

## Gates (sandbox, Node 22.22.2, PostgreSQL 16, Chromium)
- **After the cures, only what they touch, green:** types (both halves), eslint, prettier, `regen-shared --check`, boundaries, both controls red
  and restored; the two PostgreSQL files (13); unit and assistant's endpoint (44), `surface-runtime-contract` (94), `surface-data-binding` (179).
  Red: `repository-hygiene` "matrix lock ...", one of the four named before that want a real Docker. Seven golden pages again (only the page's script).
- **Before them, at 69d43ad0d4:** `first-page`, `first-page-clicks`, `find-and-notice-clicks`, `page-budget` (23) and the 346 files that reach the
  change; customer B's three digests were pinned again for the new kind and two shorter examples.
- **Not run:** the full run, other PostgreSQL files, `check-records.sh` (short history), a real model, the real sign-in.

## Limits
- Beyond some 20 people with slow lists at the same moment some get only a part of their numbers, or none, until they are asked again.
- What is kept is kept in one program: were there several, a press in one leaves a number up to 20 seconds old in another. Entries under the account button have no number; one in a folded group is seen once it is opened.

## Test it yourself
1. Customize, "Show how many in the menu", an entry, one of your views, Draft change, Approve, Activate now.
2. Open any page: the number comes a moment later. Make a record of the view: one more. Remove the view: refused. A role without the list: none.

```record-claim
{"schemaVersion":"northstar.record-claim/v1","packet":"MENU-COUNT-1","base":"238ff6f81609a0b03b1ad725302dd4e7b1db6f01","head":"e3027188f9122234d1abb4c7d54aef30ce31324c","changedPaths":[".github/workflows/ci.yml","apps/api/src/assistant-endpoint.ts","apps/api/src/staff-chat.ts","apps/web/src/app-server.ts","apps/web/src/assistant-panel.ts","apps/web/src/menu-count.ts","apps/web/src/surface-client.ts","apps/web/src/surface-launcher.ts","apps/web/src/surface-runtime.ts","docs/execution/audits/AI-COVERAGE.md","docs/execution/packets/MENU-COUNT-1.md","package.json","packages/canonical-model/src/index.ts","packages/canonical-model/src/menu-count.ts","packages/canonical-model/src/normalize.ts","packages/canonical-model/src/reader-rungs.ts","packages/canonical-model/src/role-reads.ts","packages/canonical-model/src/schemas.ts","packages/compiler/src/compiler.ts","packages/compiler/src/projections.ts","packages/customization/src/apply.ts","packages/customization/src/apply/declare-menu-count.ts","packages/customization/src/apply/shared.ts","packages/customization/src/change-kinds/declare-kept-links.ts","packages/customization/src/change-kinds/declare-kept-while.ts","packages/customization/src/change-kinds/declare-menu-count.ts","packages/customization/src/change-kinds/index.ts","packages/customization/src/change-member.ts","packages/customization/src/menu-count-words.ts","packages/customization/src/patch.ts","packages/customization/src/render.ts","packages/customization/src/targets.ts","packages/customization/src/upgrade-replay.ts","packages/postgres-provider/src/staff-review-kinds.ts","scripts/run-matrix.sh","test/agent/assistant-endpoint.test.ts","test/agent/build-eval-cases.ts","test/architecture/general-blocks.baseline.json","test/architecture/repository-hygiene.test.ts","test/evidence/MENU-COUNT-1.expected-red.json","test/fixtures/change-kinds.json","test/fixtures/company-rule-pins.json","test/fixtures/g2/language-conformance/decisions/MENU-COUNT-1.json","test/fixtures/section-blocks-s1/golden-renders.json","test/helpers/block-pairs.ts","test/helpers/kinds-without-fields.json","test/helpers/menu-count-fixture.ts","test/helpers/part-pairs-parts.ts","test/helpers/reachability-producers.ts","test/helpers/staff-kind-fields.json","test/postgres/menu-count-clicks.test.ts","test/postgres/menu-count.test.ts","test/unit/ai-builder-parity.test.ts","test/unit/customization-ai-draft-gates.test.ts","test/unit/customization-upgrade.test.ts","test/unit/declare-menu-count-customize.test.ts","test/unit/design-writes.test.ts","test/unit/line-host.test.ts","test/unit/menu-count-memory.test.ts"]}
```
