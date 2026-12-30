-- EXPLAIN-1: how the lines and the balances that reports ask of the books (0387, 0417) join. While PostgreSQL has no
-- numbers yet of the entries and the accounts, it expects one of each: it then pairs every entry with every account and
-- goes over all lines of the company for each pair, which took 2.0 s for 928 lines, and longer than a statement may
-- take for a year. Joined by their keys alone, as the functions of 0404 are, the same lines take 0.02 s; with such
-- numbers nothing is lost. Settings of the two functions alone: no text, answer, right or grant changes. A later
-- migration that states one of them anew takes its setting away, and has to state it too.
ALTER FUNCTION north_star_internal.ledger_source_lines(uuid, uuid, bigint, text, date, date) SET enable_nestloop = off;
ALTER FUNCTION north_star_internal.ledger_source_balances(uuid, uuid, bigint, text, date) SET enable_nestloop = off;
