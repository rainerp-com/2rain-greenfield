-- PARTS-2-FOLLOWED: how an item is followed is an answer of one company, from a day on (0503). Provisional number.
--
-- Goods can have left before a company began to follow their item, and come back after it. They come in under the
-- number the person gives; the design of a return has no box for it, so it is kept here, beside the return, until the
-- return is posted. The confirmed review names it, and the movement carries it. The newest row of a line counts.
CREATE TABLE platform.stock_back_numbers (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  -- The return, and the line of the original whose goods come back.
  return_id uuid NOT NULL, line_id uuid NOT NULL,
  number text NOT NULL CHECK (char_length(btrim(number)) BETWEEN 1 AND 160),
  principal_id uuid NOT NULL, given_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  change_no bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX stock_back_numbers_newest ON platform.stock_back_numbers(tenant_id,environment_id,company_id,return_id,line_id,change_no DESC);
ALTER TABLE platform.stock_back_numbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.stock_back_numbers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.stock_back_numbers FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.stock_back_numbers
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.stock_part_row_kept();
SELECT north_star_internal.erasing_answer('stock_back_numbers',NULL,false,'the number of the thing itself','','','','number');

-- Kept in the transaction that prepares the return, by the engine that wrote it under the person's right.
CREATE FUNCTION north_star_internal.stock_back_number_set(c uuid,return_record uuid,original_line uuid,given text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO platform.stock_back_numbers(tenant_id,environment_id,company_id,return_id,line_id,number,principal_id)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,return_record,original_line,given,
      nullif(current_setting('north_star.principal_id',true),'')::uuid)
$$;
-- Of a return: the number each line was given, and the movement that brought it in once it is posted.
CREATE FUNCTION north_star_internal.stock_back_numbers(c uuid,return_record uuid) RETURNS TABLE(line uuid,number text,movement uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(g.line_id,m.source_line_id),g.number,m.movement_id FROM (SELECT DISTINCT ON (n.line_id) n.line_id,n.number FROM platform.stock_back_numbers n
      WHERE (n.tenant_id,n.environment_id,n.company_id,n.return_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,return_record)
      ORDER BY n.line_id,n.change_no DESC) g
    FULL JOIN (SELECT x.source_line_id,x.movement_id FROM platform.inventory_movement_facts x
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.source_record_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,return_record)
        AND x.reversal_of_movement_id IS NOT NULL) m ON m.source_line_id=g.line_id
$$;
-- When the goods of these lines moved first.
CREATE FUNCTION north_star_internal.stock_lines_moved(c uuid,lines uuid[]) RETURNS TABLE(line uuid,recorded_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT m.source_line_id,min(m.recorded_at) FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND m.source_line_id=ANY(lines) AND m.reversal_of_movement_id IS NULL GROUP BY 1
$$;
REVOKE ALL ON FUNCTION north_star_internal.stock_back_number_set(uuid,uuid,uuid,text),north_star_internal.stock_back_numbers(uuid,uuid),
  north_star_internal.stock_lines_moved(uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_back_number_set(uuid,uuid,uuid,text),north_star_internal.stock_back_numbers(uuid,uuid),
  north_star_internal.stock_lines_moved(uuid,uuid[]) TO north_star_module_runtime;

-- No program writes a new table but through its functions (0469). It stands behind the last migration that makes one.
SELECT north_star_internal.program_guard_tables();
