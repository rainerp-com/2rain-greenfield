-- PAYMENT-LINE-CLOCK-1. Unapplying a payment puts its application rows away.
-- The existing writer has the consumed grant, the release and the exact rows
-- archived in this transaction. Its locks hold clock-in behind this decision.
-- Ask 0525's private question here without giving either login a new right.
DO $migration$ DECLARE body text; pair text[]; BEGIN
  body := pg_catalog.pg_get_functiondef('platform.open_item_settle(uuid,uuid)'::regprocedure);
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    [$old$  -- Nobody here has another currency: nothing carries a rate, nothing more is read, and a use that
  -- is not in order is told in the words of before.
  IF NOT EXISTS (SELECT FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id) = (t, e)) THEN RETURN; END IF;$old$,
     $new$  -- A payment being taken off a paper must answer for its clocks even in the home currency.
  IF NOT EXISTS (SELECT FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id) = (t, e))
    AND NOT EXISTS (SELECT FROM platform.open_item_approval_grants a
      WHERE (a.tenant_id, a.environment_id, a.grant_id) = (t, e, grant_key)
        AND a.capability_id = 'northstar.openitem:capability.open_item_unapply') THEN RETURN; END IF;$new$],
    [$old$    WHERE u.source = paying AND u.fresh AND u.archived <> applying;
  IF n <> cardinality(ids) THEN RAISE EXCEPTION 'ledger.settlementDiverged'; END IF;$old$,
     $new$    WHERE u.source = paying AND u.fresh AND u.archived <> applying
    HAVING applying OR count(DISTINCT u.company) = 1;
  IF n IS DISTINCT FROM cardinality(ids) THEN RAISE EXCEPTION 'ledger.settlementDiverged'; END IF;
  IF NOT applying THEN
    PERFORM north_star_internal.require_clocks_stopped(binding#>>'{application,entityId}', company, ids);
    IF NOT EXISTS (SELECT FROM platform.currency_setups s WHERE (s.tenant_id, s.environment_id) = (t, e))
      THEN RETURN; END IF; END IF;$new$]
  ] LOOP
    IF length(body)-length(replace(body,pair[1],'')) IS DISTINCT FROM length(pair[1]) THEN
      RAISE EXCEPTION 'Payment line clock guard cannot locate the settlement check'; END IF;
    body := replace(body,pair[1],pair[2]); END LOOP;
  EXECUTE body; END $migration$;
