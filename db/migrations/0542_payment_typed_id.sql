-- PAYMENT-TYPED-ID-1. A payment and a bill can have the same UUID in two
-- different document types. Only the operation read from the pinned release
-- can establish that distinction. Leave the original two-input predicate
-- strict for any reader without that evidence.
DO $migration$ DECLARE
  body text;
  previous text := $old$lower(app->>'source') <> lower(lead_input->>'recordId')$old$;
  typed text := $new$(lower(app->>'source') <> lower(lead_input->>'recordId') OR (
      op#>>'{openItem,bindingVersion}' = 'openItem.issueApply/v2'
      AND op#>>'{openItem,apply,bindingVersion}' = 'openItem.apply/v1'
      AND op#>>'{openItem,apply,source,side}' = 'credit'
      AND op#>>'{openItem,apply,target,side}' = 'debit'
      AND op#>>'{openItem,apply,source,direction}' = op#>>'{openItem,apply,target,direction}'
      AND op#>>'{openItem,issue,item,entityId}' = op#>>'{openItem,apply,target,entityId}'
      AND nullif(op#>>'{openItem,apply,source,entityId}', '') <> nullif(op#>>'{openItem,apply,target,entityId}', '')
    ))$new$;
  pair text[]; BEGIN
  SELECT p.prosrc INTO STRICT body FROM pg_catalog.pg_proc p
    WHERE p.oid = 'north_star_internal.open_item_target_shape(jsonb,jsonb)'::regprocedure;
  IF length(body) - length(replace(body,previous,'')) IS DISTINCT FROM length(previous) THEN
    RAISE EXCEPTION 'Expected one application identity check'; END IF;
  EXECUTE format('CREATE FUNCTION north_star_internal.open_item_target_shape(lead_input jsonb, leg_input jsonb, op jsonb)
    RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS %L', replace(body,previous,typed));
  REVOKE ALL ON FUNCTION north_star_internal.open_item_target_shape(jsonb,jsonb,jsonb)
    FROM PUBLIC, north_star_runtime, north_star_module_runtime;
  -- Both the consumer and the deferred verifier have already resolved op
  -- from the release of the grant. Neither accepts it from a caller.
  FOREACH pair SLICE 1 IN ARRAY ARRAY[
    ['platform.open_item_consume_leg(uuid,uuid,text,uuid,bigint,text,uuid,jsonb,text)',
      'north_star_internal.open_item_target_shape(lead.input, input)'],
    ['north_star_internal.open_item_verify_target(platform.open_item_approval_grants)',
      'north_star_internal.open_item_target_shape(issue.input, leg.input)']
  ] LOOP
    body := pg_catalog.pg_get_functiondef(pair[1]::regprocedure);
    IF length(body) - length(replace(body,pair[2],'')) IS DISTINCT FROM length(pair[2]) THEN
      RAISE EXCEPTION 'Expected one application shape check in %', pair[1]; END IF;
    EXECUTE replace(body,pair[2],left(pair[2],-1) || ', op)'); END LOOP; END $migration$;
