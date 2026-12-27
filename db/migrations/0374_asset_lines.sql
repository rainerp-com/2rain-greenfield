-- ASSET-LINES-1. Two machines on one bill are two purchases. A journal line is what
-- "Put asset in service" takes, and the plan added the lines of one role up: two
-- loaders of 14,400.00 were one line of 28,800.00 and could only become one machine.
--
-- On a supplier's bill each line on a fixed asset account is a journal line of its
-- own: its amount with its own tax that nobody claims back. The line's ID is its
-- qualifier, as a tax's is on the line of a tax, so the journal, its digest and the
-- mirror of a void say which line it came from. Every other plan is returned as it
-- came, to the byte. No entry already posted is read or changed.
-- A line may say which account of its kind it goes to (BILL-ACCOUNT-1): each
-- leg takes the lines of its own account only.
-- No table, column, grant, role or account.

-- 0326's plan, whole, under a name of its own: one leg for each role and mark.
ALTER FUNCTION north_star_internal.open_item_post_counter_plan(jsonb,uuid,uuid,jsonb,jsonb) RENAME TO open_item_post_marked_plan;

CREATE FUNCTION north_star_internal.open_item_post_counter_plan(binding jsonb, company uuid, item_id uuid, facts jsonb, components jsonb)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE plan jsonb := north_star_internal.open_item_post_marked_plan(binding,company,item_id,facts,components);
  asset constant text := 'northstar.ledger:role.fixed_asset'; minor smallint; legs jsonb := '[]'; leg jsonb; part record; parts bigint; BEGIN
  -- A bill only: what lowers an asset account, and what a customer is billed, stays one leg.
  IF (binding#>>'{item,direction}', binding#>>'{item,side}') IS DISTINCT FROM ('payable','debit')
     OR NOT binding->'item' ? 'lines'
     OR NOT EXISTS (SELECT FROM jsonb_array_elements(plan->'legs') l WHERE l->>'roleId'=asset) THEN RETURN plan; END IF;
  SELECT c.minor_unit INTO STRICT minor FROM platform.ledger_currencies c WHERE c.currency_code=plan->>'currency';
  FOR leg IN SELECT value FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(value,n) ORDER BY n LOOP
    IF leg->>'roleId' <> asset THEN legs := legs || jsonb_build_array(leg); CONTINUE; END IF;
    parts := 0;
    FOR part IN SELECT l->>'lineId' AS line,(l->>'base')::numeric + coalesce((SELECT sum((p->>'nonRecoverable')::numeric)
          FROM jsonb_array_elements(coalesce(facts->'allocations','[]')) p WHERE p->>'lineId'=l->>'lineId'),0) AS amount
        FROM jsonb_array_elements(facts->'lines') l WHERE l->>'role'=asset AND coalesce(l->>'account',leg->>'accountId')=leg->>'accountId'
        ORDER BY l->>'lineId' COLLATE "C" LOOP
      CONTINUE WHEN part.amount = 0;
      parts := parts + north_star_internal.ledger_minor_units(part.amount,minor);
      legs := legs || jsonb_build_array(leg || jsonb_build_object('qualifier',part.line,
        'amount',north_star_internal.ledger_minor_units(part.amount,minor)::text)); END LOOP;
    -- The shares are the cost, to the cent, or nothing is posted.
    IF parts IS DISTINCT FROM (leg->>'amount')::bigint THEN RAISE EXCEPTION 'openItemPost.unbalanced'; END IF; END LOOP;
  plan := (plan - 'postingDigest') || jsonb_build_object('legs',legs);
  RETURN plan || jsonb_build_object('postingDigest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;
REVOKE ALL ON FUNCTION north_star_internal.open_item_post_counter_plan(jsonb,uuid,uuid,jsonb,jsonb)
  FROM PUBLIC,north_star_runtime,north_star_module_runtime;
