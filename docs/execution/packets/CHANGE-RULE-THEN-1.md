# CHANGE-RULE-THEN-1 — what a record was posted from stays until it is taken back

Status: BUILT
CI tier: pull request

## For the owner

A ticket with lines of 10 and 20 was posted for 30. The company then lets its
rule post the fee instead. Until now a line of that old ticket could be changed
to 15, so the lines said 35 and the books still said 30, and nobody was told.
The same could happen after a step back to an earlier version, and with the
hours behind a posted cost once their calculation ended. Now the ticket answers
"This record is posted. Take its reverse step before changing it." After that
step it is free again. A ticket posted by the new rule is held by what the new
rule read and by nothing else.

After a step back to a version without the rule, "Undo" would have left the
books as they are. It now says so and asks for the rule to be brought back first.

A calculation that an issued bill or a posted paper takes an amount from cannot
be ended. Those papers have no reverse step that would let it go.

## What it is made of

Before a record is made, edited, moved on, put away or brought back, before one
of its links is set and before a line goes to another record, the release that
made its entry is asked what it had frozen, by the same two lists as the release
in force. It works on every record type with a posting rule, and the code names
none. While such an entry stands, stored amounts are not worked out again. This
record also covers CHANGE-RULE-HOLD-1, CHANGE-RULE-SOURCE-1 and
CHANGE-RULE-LINES-1.

- `posting_rule_source` (0558): the rule that made an entry, found by the one
  receipt of its own write. Only the posting step asks it. No login may run it.
- `platform.posting_rule_step` (changed in place in 0558): an edit of a posted
  record is checked against that rule and no longer against today's. Its
  rights, its posting and its reversal are untouched.
- `posting_rule_types` (0559): which record types a posting rule ever posted.
- `posting_rule_standing` (0559): which entries stand for some records of one
  company, and under which release each was made.
- `posting_rule_then` (0559): the rule, formulas and calculations of one
  release, as far as they say what it read for one record type.

Two logins may run the three functions of 0559: `north_star_module_runtime`, which
saves records, and `north_star_program`, which saves what a connected app may do by
itself. The app's login is refused without a live call, and sees only entries of
the company of that call. They give record types, IDs, releases and design: no
amount, day, account or person. No table, index, trigger, sign-in or opening is
added. If the release of an entry cannot be proved, the record and its lines are
held whole.

A rule that reads lines keeps its line table when it is replaced
(CHANGE-RULE-LINES-1), and an ended rule asks for the company of the write
(CHANGE-RULE-HOLD-1).

## Checks

posting-rule-then goes the four roads on made-up record types, each up to the
reversal, with a changed link and a moved line among them. live-change-posting has
the namesake in another company and the kernel's own check, program-app-do the
app's login, live-read-s1 the papers that keep their calculation. Eight controls,
one for each way it could fail without a word.

## Known and left open

- The refusal names a field. Somebody who may not read that field learns its
  name, as with the guard for the design in force.
- An issued bill is held by today's design. A calculation that is replaced, not
  ended, by another one on the same field is older than this work and not asked.

## Test it yourself

1. In Customize, give a type of record with lines a rule that posts its total.
2. Post a record, then replace the rule by one that posts another amount.
3. Change a line of the posted record: it is refused. Take the reverse step and
   change it again: it is saved.
