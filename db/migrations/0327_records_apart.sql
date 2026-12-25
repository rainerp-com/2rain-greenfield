-- RECORD-FOLLOWS-2 (docs/execution/packets/RECORD-FOLLOWS-2.md): two buttons may make one type of
-- record from the same one: a delivery and a collection of one order, in one list. Each tells its
-- own apart by a choice it writes, and then its record answers for the button itself: source_table
-- holds the button's own ID, where 0274 keeps '' (all of the record), '*' or a line table.
-- docgen_raised_repeats is 0274's text with one case more, after '*' (one made for each linked
-- record still answers for whatever is made from it): where either of two is told apart like that,
-- they are the same thing only when one button made both. So what the first button made before it
-- told its own apart ('') stays that button's, and is in nobody else's way.
-- The index docgen_raised_records_once stays as it is: it holds different texts apart already.
-- No row is changed, no right added or widened, no signature changed.
CREATE OR REPLACE FUNCTION north_star_internal.docgen_raised_repeats(one platform.docgen_raised_records,
  two platform.docgen_raised_records) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (one.tenant_id, one.environment_id, one.legal_entity_id, one.source_record_id, one.target_entity_id)
      = (two.tenant_id, two.environment_id, two.legal_entity_id, two.source_record_id, two.target_entity_id)
    AND one.target_record_id <> two.target_record_id
    AND CASE
      WHEN '*' IN (coalesce(one.source_table, ''), coalesce(two.source_table, '')) THEN true
      WHEN one.source_table = one.operation_id OR two.source_table = two.operation_id
        THEN one.operation_id = two.operation_id
      WHEN one.source_line_id IS NOT NULL OR two.source_line_id IS NOT NULL
        THEN one.source_line_id IS NOT DISTINCT FROM two.source_line_id
      WHEN one.source_table IS NOT NULL AND two.source_table IS NOT NULL
        THEN one.source_table = two.source_table OR '' IN (one.source_table, two.source_table)
      WHEN one.operation_id = two.operation_id THEN true
      ELSE EXISTS (SELECT FROM (VALUES (one.source_table, one.operation_id), (two.source_table, two.operation_id))
          unknown(source_table, operation_id)
        WHERE unknown.source_table IS NULL AND NOT EXISTS (SELECT
          FROM platform.active_release_pointers p,
            jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(p.release_id,
              'northstar.compiler:projection-family.surface-manifest')->'documentGenerations', '[]'::jsonb)) g
          WHERE (p.tenant_id, p.environment_id) = (one.tenant_id, one.environment_id)
            AND g->>'operationId' = unknown.operation_id)) END
$$;
