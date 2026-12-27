-- PICK-LIST-1: which records a company's pick list is made of: for a record type the stages whose open lines are
-- picked, the field that says by when, and which link says where a unit it books is kept.
--
-- Stands on 0306 and behind the same closed word, `pickList`, and only where the owner added the list to the company.
-- Without a row the page is as it was. The server checks the type, stages and field against the live design before it
-- asks; the table only names them, and every read of a record asks that record's own rights. No role, permission or
-- table grant. Append-only: the newest row of a type counts, one that is not `picked` takes the type off.
CREATE TABLE platform.pick_list_sources (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  entity_id text NOT NULL CHECK (char_length(entity_id) BETWEEN 3 AND 180),
  -- Empty: the type has no stages.
  stages text[] NOT NULL CHECK (cardinality(stages)<=100 AND array_position(stages,NULL) IS NULL),
  -- NULL: every open one, whatever the day.
  day_field text CHECK (char_length(day_field) BETWEEN 3 AND 180),
  -- For a type of booked unit the link that says where it is kept, or 'off': not on this list.
  unit_places jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(unit_places)='object' AND octet_length(unit_places::text)<=8192),
  picked boolean NOT NULL,
  principal_id uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  change_no bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX pick_list_sources_newest ON platform.pick_list_sources(tenant_id,environment_id,company_id,entity_id,change_no DESC);
ALTER TABLE platform.pick_list_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.pick_list_sources FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.pick_list_sources FROM PUBLIC,north_star_runtime;
CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.pick_list_sources
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.stock_part_row_kept();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.pick_list_sources
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- What the list of a company is made of, for a person who works there.
CREATE FUNCTION platform.pick_list_sources_on(c uuid) RETURNS TABLE(entity_id text,stages text[],day_field text,unit_places jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT s.entity_id,s.stages,s.day_field,s.unit_places FROM (SELECT DISTINCT ON (x.entity_id) x.* FROM platform.pick_list_sources x
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      ORDER BY x.entity_id,x.change_no DESC) s
    WHERE s.picked AND EXISTS (SELECT FROM platform.stock_parts_on(c) p WHERE p.part='pickList')
      AND north_star_internal.stock_part_person(c) IS NOT NULL ORDER BY s.entity_id
$$;
CREATE FUNCTION platform.pick_list_source_set(c uuid,named text,picked_in text[],by_day text,kept_at jsonb,turn_on boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT north_star_internal.stock_part_open('pickList') THEN RAISE EXCEPTION 'stockLot.notOpen'; END IF;
  IF NOT platform.stock_tracking_owner() THEN RAISE EXCEPTION 'stockLot.ownerOnly'; END IF;
  IF NOT north_star_internal.tax_company_live(c,false) THEN RAISE EXCEPTION 'stockLot.companyUnknown'; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_parts_on(c) p WHERE p.part='pickList') THEN RAISE EXCEPTION 'pickList.notAdded'; END IF;
  INSERT INTO platform.pick_list_sources(tenant_id,environment_id,company_id,entity_id,stages,day_field,unit_places,picked,principal_id)
    SELECT north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,named,
      CASE WHEN turn_on THEN picked_in ELSE '{}' END,CASE WHEN turn_on THEN by_day END,
      CASE WHEN turn_on THEN kept_at ELSE '{}' END,turn_on,
      nullif(current_setting('north_star.principal_id',true),'')::uuid
    WHERE turn_on OR EXISTS (SELECT FROM platform.pick_list_sources_on(c) s WHERE s.entity_id=named); END $$;
REVOKE ALL ON FUNCTION platform.pick_list_sources_on(uuid),platform.pick_list_source_set(uuid,text,text[],text,jsonb,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.pick_list_sources_on(uuid),platform.pick_list_source_set(uuid,text,text[],text,jsonb,boolean) TO north_star_runtime;
