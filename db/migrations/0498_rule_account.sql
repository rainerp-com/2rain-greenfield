-- RULE-ACCOUNT-1 (docs/execution/packets/RULE-ACCOUNT-1.md). Provisional number.
-- One way of finding the account of a kind, for a paper and for a posting rule of a company:
--   the account that is named for the kind, the currency's own first;
--   else the only active account of the kind that takes this currency;
--   else none, with those there are to choose between. Never a guess between two.
-- Until now a rule read the named ones alone, and nothing in the application could name one, so no rule of a company
-- ever booked. ADR-0093 section 2 has a map of names so that an entry never lands where nobody chose; an only account
-- leaves nothing to choose.
-- No table, right or login. Two functions are new: ledger_account_for, of the inside alone, and
-- ledger_account_name_read, which the application may call and which only reads. Two change in the text that stands: open_item_post_account_plan asks it at the place where it had these same two readings, and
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

-- What a person reads before they say which account is used: the account of this number, what stands for its kind now,
-- how many of its kind are in use, and the version of the names, which the act (0093, ledger_apply_map_put) compares.
-- It answers whoever may set up the books of this company, the right that act asks for, and nobody else (NULL).
CREATE FUNCTION platform.ledger_account_name_read(company uuid, code text, money text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  a platform.ledger_accounts; BEGIN
  IF north_star_internal.ledger_may(company, 'northstar.ledger:permission.books_configure', 'northstar.ledger:capability.books')
    IS NOT TRUE THEN RETURN NULL; END IF;
  SELECT * INTO a FROM platform.ledger_accounts x WHERE (x.tenant_id, x.environment_id, x.company_id, x.account_code) = (t, e, company, code);
  RETURN jsonb_build_object(
    'version', (SELECT m.version::text FROM platform.ledger_account_maps m WHERE (m.tenant_id, m.environment_id, m.company_id) = (t, e, company)),
    'account', CASE WHEN a.account_id IS NOT NULL THEN jsonb_build_object('id', a.account_id, 'code', a.account_code, 'label', a.label,
      'roleId', a.kind_role_id, 'active', a.active, 'takes', a.takes_currency,
      -- Written by the stock of the company alone: whatever else books there is refused.
      'kept', EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id, o.environment_id, o.company_id, o.account_id) = (t, e, company, a.account_id))) END,
    'inUse', (SELECT count(*) FROM platform.ledger_accounts x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.kind_role_id) = (t, e, company, a.kind_role_id) AND x.active),
    'named', (SELECT coalesce(jsonb_agg(jsonb_build_object('currency', b.currency_code, 'code', x.account_code, 'label', x.label)
        ORDER BY b.currency_code NULLS FIRST), '[]')
      FROM platform.ledger_account_bindings b JOIN platform.ledger_accounts x USING (tenant_id, environment_id, company_id, account_id)
      WHERE (b.tenant_id, b.environment_id, b.company_id, b.role_id) = (t, e, company, a.kind_role_id) AND b.qualifier IS NULL
        AND (money IS NULL OR b.currency_code IS NULL OR b.currency_code = money))); END $$;
REVOKE ALL ON FUNCTION platform.ledger_account_name_read(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.ledger_account_name_read(uuid, text, text) TO north_star_runtime;
