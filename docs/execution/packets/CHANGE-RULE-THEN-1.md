# CHANGE-RULE-THEN-1 — what a record was posted from stays until it is taken back

Status: BUILT
CI tier: pull request

## For the owner

A ticket with lines of 10 and 20 was posted for 30. The company then lets its rule
post the fee instead. Until now a line of that old ticket could be changed to 15,
and the books still said 30. So it was after a step back to an earlier version, and
with the hours behind a posted cost once their calculation ended. Now the ticket answers "This record is
posted. Take its reverse step before changing it." After that step it is free
again. A ticket posted by the new rule is held by what the new rule read and by
nothing else.

After a step back to a version without the rule, "Undo" now says that it would leave
the books as they are, and asks for the rule to be brought back first.

A calculation that an issued bill or a posted paper takes an amount from cannot be
ended. Those papers have no reverse step that would let it go.

## What it is made of

Before a record is made, edited, moved on, put away or brought back, before one of
its links is set and before a line goes to another record, the release that made
its entry is asked what it had frozen, by the same two lists as the release in
force. A link that follows another one is asked too. It works on every record type
with a posting rule, and the code names none. While an entry stands, stored
amounts are not worked out again, but on the lines, the parts of a set and the
totals that the reverse step itself works out: the kernel reverses the entry right
after it and reads no line for that. This
record also covers CHANGE-RULE-SOURCE-1, CHANGE-RULE-LINES-1 (a replaced rule
keeps its line table) and CHANGE-RULE-HOLD-1 (an ended rule asks for the company
of the write).

- `posting_rule_source` (0559): the rule that made an entry, found by the one
  receipt of its own write. Only the posting step asks it. No login may run it.
- `platform.posting_rule_step` (changed in place in 0559): an edit of a posted
  record is checked against that rule and no longer against today's. Its
  rights, its posting and its reversal are untouched.
- `posting_rule_types` (0560): which record types a posting rule ever posted.
- `posting_rule_standing` (0560): which entries stand for some records, and under
  which release each was made.
- `posting_rule_then` (0560): the rule, formulas and calculations of one
  release, as far as they say what it read for one record type.

Two logins may run the three functions of 0560: `north_star_module_runtime`, which
saves records, and `north_star_program`, which saves what a connected app may do
by itself. The app's login is refused without a live call, and sees only entries
of the company of that call, but `posting_rule_types` tells it which record types
have entries in any company. They give record types, IDs, releases and design: no
amount, day, account or person. No table, trigger, sign-in or opening is added. If the release of an entry cannot be
proved, the record and its lines are held whole until its reverse step.

## Checks

posting-rule-then goes the four roads on made-up record types, each up to the
reversal, with a changed link, a followed link, a moved line and a changed rate
among them. posting-rule-then-sets takes an entry back with another number of
sets, and one that lost its receipt. live-change-posting has the namesake in another company and the
kernel's own check, program-app-do the app's login, live-read-s1 the papers that
keep their calculation. Thirteen controls, one for each way it could fail.

## Known and left open

- The refusal names a field, also to somebody who may not read it, as today.
- On an issued bill a calculation that is replaced, not ended, is not asked (older).
- A customer's answer on a link (`contact_decide`) does not meet this guard once no
  rule is left on its type.
- No test sends a connected app to a line of a posted record.
- An amount that nobody posted stays on a posted record though its lines change.
- A reverse step that asks for a value is refused where the record's own formula
  over it changes, where the release is proved. Older, and so under a rule in force.

## Test it yourself

1. In Customize, give a type of record with lines a rule that posts its total.
2. Post a record, then replace the rule by one that posts another amount.
3. Change a line of the posted record: it is refused. Take the reverse step and
   change it again: it is saved.
