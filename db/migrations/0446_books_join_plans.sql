-- EXPLAIN-1: how the lines and the balances that reports ask of the books (0387, 0417) join. While PostgreSQL has no
-- numbers yet of the entries and the accounts, it expects one of each: it then pairs every entry with every account and
-- goes over all lines of the company for each pair, which took 2.0 s for 928 lines, and longer than a statement may
-- take for a year. Joined by their keys alone, as the functions of 0404 are, the same lines take 0.02 s; with such
-- numbers nothing is lost. Settings of the two functions alone: no text, answer, right or grant changes. A later
-- migration that states one of them anew takes its setting away, and has to state it too.
ALTER FUNCTION north_star_internal.ledger_source_lines(uuid, uuid, bigint, text, date, date) SET enable_nestloop = off;
ALTER FUNCTION north_star_internal.ledger_source_balances(uuid, uuid, bigint, text, date) SET enable_nestloop = off;

-- BATCH-296: whether an entry is matched whole (0429) is asked for every entry of a press. Its lines were looked for by
-- "this entry or one in that list", which no index answers: all lines of the company were read for each entry, so 500
-- lines of a card took 17 s where CARD-1 had measured 0.3 s. The same entries, named first; the same answer.
CREATE OR REPLACE FUNCTION north_star_internal.bank_shown(company uuid, entry uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT bool_and(coalesce(k.matched, 0) = CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END) FROM platform.ledger_lines j
    LEFT JOIN platform.bank_entry_totals k ON (k.tenant_id, k.environment_id, k.entry_id, k.entry_line) = (j.tenant_id, j.environment_id, j.entry_id, j.line_number)
    WHERE (j.tenant_id, j.environment_id, j.company_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
      AND j.entry_id = ANY (ARRAY(SELECT $2 UNION SELECT d.entry_id FROM platform.bank_deposit_items i JOIN platform.bank_deposits d
          ON (d.tenant_id, d.environment_id, d.deposit_id) = (i.tenant_id, i.environment_id, i.deposit_id)
        WHERE (i.tenant_id, i.environment_id, i.company_id, i.entry_id) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1, $2) AND i.live))
      AND north_star_internal.bank_has_lines($1, j.account_id)
$$;
