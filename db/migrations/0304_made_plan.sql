-- MADE-PLAN-1, part 1 (docs/execution/packets/MADE-PLAN-1.md): how many each record has finished.
--
-- The plan for made parts counts what a record still has to make as on the way. What it finished stands
-- in stock already (0288), so without this the same goods would count twice. Numbers only, never a cost;
-- the caller asks the person's right to read those records first.

CREATE FUNCTION north_star_internal.stock_finished_by(c uuid,entity text,records uuid[])
RETURNS TABLE(record_id uuid,finished numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT r,north_star_internal.stock_finished(c,entity,r) FROM unnest(records) r
$$;
REVOKE ALL ON FUNCTION north_star_internal.stock_finished_by(uuid,text,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_finished_by(uuid,text,uuid[]) TO north_star_module_runtime;
