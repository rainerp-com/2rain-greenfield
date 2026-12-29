# MENU-COUNT-1: a menu entry shows how many rows a view holds

Status: DESIGN
CI tier: pull request
Branch `packet/MENU-COUNT-1` from `packet/BATCH-288` 238ff6f816. Critical by content: rights, company separation.

**Grants: none. Migration, table, right, login: none.** (Nothing is stored; the count runs as the person.)
**RULE ZERO. Which blocks make this, and can a company build the same without us?** The menu entry gets one
setting, the counted thing is a saved view the company has or makes. No code names a list, page or type.

## What exists
- A first page shows "Number of records: list, view" as a card (`shownPart`, `surface-runtime.ts`): the person's own
  rights, company, own-records roles, no view that a hidden field narrows. It is the one way to count a view; this
  packet calls it and adds no second one.
- The menu has numbers in two places a company cannot set: the start page's queues and the list that calls for a
  person. The entries of the menu itself (`navigationLink`) have none. No change kind touches an entry of the menu.

## The change kind: `declareMenuCount`
- `entry` (a page the menu leads to: a list, a view page, a worklist, the start page), `counts` (a list, or one of its
  views, by the same words a first page uses; empty takes the number off), `zero` (show 0).
- Stored as one optional key `menuCounts`, one row for each entry; a design without it keeps its bytes. New reader rung.
- In Customize: "Show how many in the menu", one choice for each entry, its own views first. By hand and by the
  assistant the same input. Closed in the real sign-in: it stands on "waits for a review of its own" and in both lists.
- The approver reads: which entry, which view, zero or not, that each person sees the number of what they may open
  themselves, and that it gives nobody a right.

## The read
- `GET /?menuCounts` (with the company the menu stands in) answers all entries at once as JSON:
  `{ "<entry>": { count, shown, title } }`. One that may not be seen, failed or took too long is simply not in the
  answer; the two cannot be told apart.
- The page says nothing about which entry has a number. It carries one mark, "this menu asks", and only when an entry
  this person has in their menu is counted.
- The entry must be in the person's own menu, and the counted list theirs to open; else nothing is counted.
- The company is the one the menu's links carry; without one, the one the list itself would open in.
- Three counts at a time, 2 seconds for each (`withinTime`: the statement ends with it). Two entries with one view
  ask once.
- "99+" above 99, the full number on hover and for a screen reader. A list that says "not all is shown to you" says
  so here too ("12+", the reason on hover).

## Fresh
- After the page is drawn; after a press answered in place; every 60 seconds while the page is in view; at once when
  it comes back into view. Nothing runs in the background. A refresh that brings no number takes the old one away.

## Refused, in words
- An entry or a view that is not listed; the same as now; taking off what is not there.
- A view, a list or an entry taken away while a number leans on it: "The menu shows beside “Repairs” how many are in
  “Jobs, Urgent”, which would no longer be there. Take that number off first."
- Not refused, said to the approver: the counted view is changed (the number changes with it); a role loses the right
  to the counted list (its people no longer see the number).

## Undo, two at once, once-only
Take it off, or roll the release back: no record is touched. Two changes of one entry: the later draft is on another
release and is refused as every change is. Reads only, so nothing can happen twice.

## Left out
Sums, colours by a limit, the entries under the account button, a sound or a message. A number for a folded group.
