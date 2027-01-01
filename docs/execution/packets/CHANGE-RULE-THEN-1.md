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

A calculation that an issued bill or a posted paper takes an amount from cannot
be ended. Those papers have no reverse step that would let it go.

## What it is made of

The guard that stands before every write asks the release that made the entry
what it had frozen, by the same two lists as the release in force. It works on
every record type with a posting rule, and the code names none. This record also
covers CHANGE-RULE-HOLD-1, CHANGE-RULE-SOURCE-1 and CHANGE-RULE-LINES-1.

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
- Index `ledger_entries_rule_posts` (0559): finds those types without reading
  the journal.

The three functions of 0559 may be run by `north_star_module_runtime`, the login
that saves records. They give record types, IDs, releases and design: no amount,
day, account or person. No table, trigger, sign-in or opening is added. If the
release of an entry cannot be proved, the record and its lines are held whole.

A rule that reads lines keeps its line table when it is replaced
(CHANGE-RULE-LINES-1), and an ended rule asks for the company of the write
(CHANGE-RULE-HOLD-1).

## Checks

posting-rule-then goes the three roads on made-up record types, each up to the
reversal. Without the guard the first line change goes through. live-change-posting
has the namesake in another company, live-read-s1 the papers that keep their
calculation. Five controls, one for each way it could fail without a word.

## Test it yourself

1. In Customize, give a type of record with lines a rule that posts its total.
2. Post a record, then replace the rule by one that posts another amount.
3. Change a line of the posted record: it is refused. Take the reverse step and
   change it again: it is saved.
