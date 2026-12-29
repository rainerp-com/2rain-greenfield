# MENU-COUNT-1: a menu entry shows how many rows a view holds

Status: BUILDING
CI tier: pull request
Branch `packet/MENU-COUNT-1` from `packet/BATCH-288` 238ff6f816. Critical by content: rights, company separation.

**Grants: none. Migration, table, right, login, package: none.** Nothing is stored; each count runs as the person.
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The menu entry gets one setting;
what is counted is a list or saved view the company has or makes. No code names a list, page or type. The tests stand
on types a company made (jobs, rounds, machines).

## What a company gets
Customize, "Show how many in the menu", for every entry of the menu, its own and the ready ones: which list or saved
view is counted, and whether 0 is shown. The menu then says "Machines 3". Changed and taken off the same way, by hand
and by the assistant (one input for both). Up to 12 entries.

## How it works
- **One new change kind, `declareMenuCount`**, one optional key `menuCounts`; a design without it keeps its bytes.
  Reader 293 and shards 859 and 860 are provisional. No kind that exists touches an entry of the menu, so none could be widened.
- **The count is the one of a first page** (`shownPart`): the person's rights, company, own records, no view that a
  field hidden from them narrows. No second way to count was made.
- **After the page:** the page is drawn without a number; its script asks `/?menuCounts` once for all entries. A number
  that is not theirs to see, that failed or took over 2 seconds is not in the answer, and nothing says which it was.
  The page says only "this menu asks", and only where this person's menu has a counted entry.
- **Kept for 20 seconds** (note, point 1): the next page brings the numbers with it and asks none. Kept for one person,
  sign-in, company, design and state of the rights; any other finds nothing. Whatever the person presses, in any
  window, takes it away. What the assistant's panel reads by itself on each page is no press.
- **Fresh:** after a press answered in place, each minute while the page is in view, at once on coming back to it. A
  refresh without an answer takes the old number away. Asking by the clock does not keep a sign-in open: only a press
  counts as activity there, and that rule is untouched.
- **The numbers wait, not the save** (note, point 2): the whole program counts one menu at a time, one number after the
  other, at most 6 seconds for one menu; before each it lets a running press go first. A menu waits up to 60 seconds.
- "99+" above 99, the full number on hover and for a screen reader; "12+" with the reason where the list itself says that
  not all is shown.

## Refused, and said
- Refused: a view, a list or an entry taken away while a number leans on it ("The menu shows beside “Rounds” how many
  are in “Jobs”, in a way that would no longer be there. Take that number off, or count something else, first.").
- Said to the approver: what is counted; a counted view that keeps other rows now; a role that no longer sees the number,
  whichever change took it (right gone, or a field hidden that the view goes by). Rows an engine gives have rights of
  their own that the design does not name, so for those lists no role is named.

## Measured (sandbox, 4 cores, server and callers on the same machine, 6 connections as in the real sign-in)
Ten entries, ten different counts, over two lists of 200,000 records:
| | ms, median (longest) |
|---|---|
| the page itself | 62 to 81 (95) |
| ten numbers, one person, after the page | 2,250 to 3,100 (3,250) |
| the same ten over two records | 627 (696) |
| a save alone | 55 to 62 (103) |
| a save beside 20 people asking at once | 64 (93) |
| their numbers | 34,400 (59,300), all of them there |

With two menus at a time a save took 75 (140) against 49, so it is one. **What that costs:** 20 people who open the
menu in the same second over such lists wait up to a minute, and somebody else's change is then told later than a minute.
Over small lists 20 people wait some 12 seconds at most (20 times 0.6, reckoned, not measured).

## Tests
- PostgreSQL: `menu-count` 7 (rights, own records, a hidden field, another company, nothing counted from page to page,
  zero, a table that is gone and one that is held, one connection), `menu-count-clicks` 4 (Chromium: set, changed and
  taken off in Customize; the minute, the background, no answer; the own press).
- Unit: `declare-menu-count-customize` 8, `menu-count-memory` 4.
- **Controls** (`MENU-COUNT-1.expected-red.json`), two: `menu-count-older-right-shown`, `menu-count-other-company-shown`.

## Limits
- What is kept is kept in the program that serves the page. Were there several, a press in one would leave a number up to
  20 seconds old in another.
- The entries under the account button are no entries of the menu, and have no number. In a folded group the number
  is seen once it is opened.
- A list whose first view leaves rows out can be counted by its views only, as on a first page.

## Test it yourself
1. Customize, "Show how many in the menu", an entry of yours, choose one of your views, Draft change, Approve, Activate.
2. Open any page: the number comes a moment later. Make a record that belongs to the view: it is one more.
3. Take the right to that list from a role and sign in with it: no number. Remove the view in Customize: refused, with the reason.
