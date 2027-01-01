-- PARTS-1. The program login can call program_act_write itself. Re-read the
-- contract of the exact release pinned by program_act_open. A signed list of
-- field IDs never tells us the approved value, or which answers are away.
-- Only the owner of the writer calls this. No program receives these values.
CREATE FUNCTION north_star_internal.program_keeps_parts(a platform.connection_acts, given jsonb)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce((
    SELECT NOT EXISTS (
      SELECT FROM jsonb_array_elements(o #> '{inputContract,absentInputs}') box
       WHERE CASE
         WHEN box ? 'options' THEN EXISTS (
           SELECT FROM jsonb_array_elements(box->'options') answer
            WHERE answer->>'optionId' = given->>(box->>'fieldId'))
         -- The ordinary writer has already replaced equivalent input (such
         -- as 1.00) with the approved filler. Omission and JSON null differ.
         WHEN a.makes AND box ? 'fill' THEN
           box #>> '{fill,kind}' IS DISTINCT FROM 'fixed' OR
           box #>> '{fill,value}' IS NULL OR
           given->(box->>'fieldId') IS DISTINCT FROM box #> '{fill,value}'
         -- No filler on a create, or any absent field or link on an edit.
         ELSE given ? coalesce(box->>'fieldId', box->>'relationId') END)
      FROM jsonb_array_elements(north_star_internal.workflow_release_projection(
        a.tenant_id, a.environment_id, a.release_id, 'operation-catalog')->'operations') o
     WHERE o->>'operationId' = a.operation AND o->>'lifecycle' = 'active'
       AND o #>> '{alone,entityId}' = a.record_type AND (o #>> '{alone,makes}')::boolean = a.makes
       AND jsonb_typeof(o->'inputContract') = 'object'
  ), false)
$$;
REVOKE ALL ON FUNCTION north_star_internal.program_keeps_parts(platform.connection_acts, jsonb) FROM PUBLIC;

-- Keep the original checks and grants of 0469. This insert is applied once
-- to exactly one position in the live writer or the migration refuses.
DO $$
DECLARE
  body text := pg_catalog.pg_get_functiondef('platform.program_act_write(uuid,bigint,jsonb)'::regprocedure);
  at_write text := 'FOR id, v IN SELECT * FROM jsonb_each_text(given) LOOP';
  guard text := $guard$IF north_star_internal.program_keeps_parts(a, given) IS NOT TRUE THEN
    RAISE EXCEPTION 'program.beyondTheAct' USING ERRCODE = '42501'; END IF;
  $guard$; BEGIN
  IF length(body) - length(replace(body, at_write, '')) IS DISTINCT FROM length(at_write) THEN
    RAISE EXCEPTION 'program_act_write changed before the check for parts'; END IF;
  EXECUTE replace(body, at_write, guard || at_write); END $$;
