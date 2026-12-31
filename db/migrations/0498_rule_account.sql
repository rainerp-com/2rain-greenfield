-- RULE-ACCOUNT-1 (docs/execution/packets/RULE-ACCOUNT-1.md). Provisional number.
-- One way of finding the account of a kind, for a paper and for a posting rule of a company:
--   the account that is named for the kind, the currency's own first;
--   else the only active account of the kind that takes this currency;
--   else none, with those there are to choose between. Never a guess between two.
-- Until now a rule read the named ones alone, and nothing in the application could name one, so no rule of a company
-- ever booked. ADR-0093 section 2 has a map of names so that an entry never lands where nobody chose; an only account
-- leaves nothing to choose.
-- No table, right, login or grant. ledger_account_for is new and of the inside alone. Two functions change in the text
-- that stands: open_item_post_account_plan asks it at the place where it had these same two readings, and
-- posting_rule_step in place of its one.

-- `named`: whether somebody named it. `choices`: where none is named, the accounts that fit, by code; one of them is
-- the account, more are a question. A tax has no only account: its rate says which (`component`), so it is named or none.
CREATE FUNCTION north_star_internal.ledger_account_for(company uuid, kind text, component text, currency text)
RETURNS TABLE (account uuid, named boolean, choices uuid[])
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
    WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id) = (t, e, company, kind)
      AND b.qualifier IS NOT DISTINCT FROM component
      AND (b.currency_code = currency OR b.currency_code IS NULL)
    ORDER BY b.currency_code NULLS LAST LIMIT 1;
  named := account IS NOT NULL;
  IF NOT named AND component IS NULL THEN
    SELECT array_agg(a.account_id ORDER BY a.account_code) INTO choices FROM platform.ledger_accounts a
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.kind_role_id) = (t, e, company, kind) AND a.active
        -- CURRENCY-1: a bank account in another currency is no choice.
        AND north_star_internal.currency_fits(a, (SELECT c.home_currency FROM platform.ledger_companies c
          WHERE (c.tenant_id, c.environment_id, c.company_id) = (t, e, company)), currency);
    IF cardinality(choices) = 1 THEN account := choices[1]; END IF; END IF;
  RETURN NEXT; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_account_for(uuid, text, text, text) FROM PUBLIC;

-- The refusals of a paper, the cash a person picked and the account in between stay where they stand.
DO $do$ DECLARE
  said text := pg_catalog.pg_get_functiondef('north_star_internal.open_item_post_account_plan(jsonb,uuid,uuid,jsonb,jsonb)'::regprocedure);
  was constant text := $a$        SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id)=(t,e,company,leg.role_id)
            AND b.qualifier IS NOT DISTINCT FROM leg.qualifier
            AND (b.currency_code=currency OR b.currency_code IS NULL)
          ORDER BY b.currency_code NULLS LAST LIMIT 1; END IF;
      IF account IS NULL AND leg.qualifier IS NULL THEN
        SELECT array_agg(a.account_id ORDER BY a.account_id) INTO candidates FROM platform.ledger_accounts a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.kind_role_id)=(t,e,company,leg.role_id) AND a.active
            -- CURRENCY-1: a bank account in another currency is no choice for this paper.
            AND north_star_internal.currency_fits(a, period.home_currency, currency);
$a$; BEGIN
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'RULE-ACCOUNT-1: open_item_post_account_plan is not the text this change was written for'; END IF;
  EXECUTE replace(said, was, $b$        SELECT f.account, f.choices INTO account, candidates
          FROM north_star_internal.ledger_account_for(company, leg.role_id, leg.qualifier, currency) f; END IF;
      IF account IS NULL AND leg.qualifier IS NULL THEN
$b$); END $do$;

-- A rule: two are named to the person with their codes, so that somebody can say which. As for a paper (0226), an
-- account that is set aside for another company is used where it is named and never by itself.
DO $do$ DECLARE
  said text := pg_catalog.pg_get_functiondef('platform.posting_rule_step(uuid,text,text,uuid)'::regprocedure);
  was constant text := $a$      -- Only the company's explicit designation, the currency's first; never a default account.
      IF NOT accounts ? (leg->>'roleId') THEN
        account := NULL;
        SELECT b.account_id INTO account FROM platform.ledger_account_bindings b
          WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id) = (t, e, doc.company, leg->>'roleId')
            AND b.qualifier IS NULL AND (b.currency_code = doc.currency OR b.currency_code IS NULL)
          ORDER BY b.currency_code NULLS LAST LIMIT 1;
        IF account IS NULL THEN RAISE EXCEPTION 'postingRule.roleUnmapped: %', leg->>'roleId'; END IF;
$a$; BEGIN
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'RULE-ACCOUNT-1: posting_rule_step is not the text this change was written for'; END IF;
  EXECUTE replace(said, was, $b$      -- As a paper finds it (0498): named, else the only active one of its kind; never a guess between two.
      IF NOT accounts ? (leg->>'roleId') THEN
        DECLARE pick record; BEGIN
        SELECT f.* INTO pick FROM north_star_internal.ledger_account_for(doc.company, leg->>'roleId', NULL, doc.currency) f;
        IF cardinality(pick.choices) > 1 THEN
          RAISE EXCEPTION 'postingRule.roleAmbiguous: %|%|%', leg->>'roleId', cardinality(pick.choices),
            (SELECT string_agg(a.account_code || ' ' || a.label, ', ' ORDER BY a.account_code) FROM platform.ledger_accounts a
              WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, doc.company) AND a.account_id = ANY (pick.choices[1:5])); END IF;
        IF pick.account IS NULL THEN RAISE EXCEPTION 'postingRule.roleUnmapped: %|%', leg->>'roleId', doc.currency; END IF;
        IF NOT pick.named AND EXISTS (SELECT FROM platform.ledger_intercompany_accounts d
            WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, doc.company)
              AND pick.account IN (d.due_from_account_id, d.due_to_account_id)) THEN
          RAISE EXCEPTION 'postingRule.roleSetAside: %', leg->>'roleId'; END IF;
        account := pick.account; END;
$b$); END $do$;
