# CHANGE-COUNT-5 — count prepared bills and goods held for a line

Status: BUILT
CI tier: pull request

## For the owner

Before a company ends a price rule or a button that takes goods, somebody has
to know what still rests on it. One count says how many prepared bills stand
that nobody issued yet. A bill that carries several charges counts once. The
other says how many pieces of goods are held for a record by one of its own
moves. Where the records and the evidence disagree, there is no number at all,
never a zero.

## What it is made of

Two counts of CHANGE-COUNT-4 and CHANGE-COUNT-5. They read the design of the
release in force and name no record type, page or trade. The order link of a
held piece may lead to lines of any type.

- `change_prepared_binding` (0557): which price rules and which paper belong
  to one button, in one release. No login may run it.
- `change_prepared_work` (0557): how many prepared papers stand in one
  company. No login may run it.
- `change_reserved_work` (0558): how many holds of goods one record type has in
  one company, each with the move that made it and the balance that is left.
  No login may run it.

No table, trigger, right or sign-in is added. Nothing calls these counts yet.
Whoever calls them first has to prove access to the whole scope and count again
under the lock of the release.

## Checks

prepared-bills-release (6 cases) and line-stock-hold (9 cases) pass on the
joined code. Twelve controls, six for each, stand in the two control lists.
