-- ADOPT-3. The consent grant knows whether the person agreed to a step
-- of a set or to the ordinary button. Bind every paper to exactly that
-- grant's attempt. The consume trigger in 0105 compares it to the caller
-- and still rejects a different attempt, mode, company actor or context.
-- No new function or right. Preserve the guards of 0506 and 0521.
DO $migration$
DECLARE
  body text;
  pair text[];
BEGIN
  body := pg_catalog.pg_get_functiondef(
    'platform.open_item_adopt_groups(uuid,integer[],uuid,bigint,text,uuid,text,text)'::regprocedure);
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    ['yes platform.open_item_adopt_yeses;', 'yes platform.open_item_adopt_yeses; approved platform.ledger_approval_grants;'],
    ['IF clock_timestamp() >= yes.ends_at THEN',
     'SELECT g.* INTO approved FROM platform.ledger_approval_grants g
    WHERE (g.tenant_id,g.environment_id,g.grant_id,g.principal_id,g.operation_id,g.release_id)
        = (t,e,yes.grant_id,yes.principal_id,yes.operation_id,yes.release_id)
      AND g.consumed_at IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION ''openItemAdopt.yesUnavailable''; END IF;
  IF clock_timestamp() >= yes.ends_at THEN'],
    ['request_key, input, channel)', 'request_key, input, channel, grant_mode, attempt_id, attempt_bound)'],
    ['channel);
    UPDATE platform.open_item_approval_grants a SET consumed_at',
     'channel, approved.grant_mode, approved.attempt_id, approved.attempt_bound);
    UPDATE platform.open_item_approval_grants a SET consumed_at']
  ] LOOP
    IF length(body) - length(replace(body, pair[1], '')) IS DISTINCT FROM length(pair[1]) THEN
      RAISE EXCEPTION 'Older papers in a set cannot locate the original grant binding';
    END IF;
    body := replace(body, pair[1], pair[2]);
  END LOOP;
  EXECUTE body;
END
$migration$;
