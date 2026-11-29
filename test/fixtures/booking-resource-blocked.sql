-- X20 design proof. Installed only in the two resource-block scenarios.
-- booking_apply has already fenced the release. The solver also runs as a
-- snapshot read, so this helper takes no lock and uses the calling snapshot.
CREATE FUNCTION north_star_internal.x20_resource_blocked(d platform.booking_resources)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE r uuid; predicate jsonb; storage jsonb; rel name; col name; blocked boolean; BEGIN
  SELECT release_id INTO STRICT r FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id)=(d.tenant_id,d.environment_id);
  predicate:=north_star_internal.booking_projection(d.tenant_id,d.environment_id,r,'operationCatalogPayload')
    ->'resourceBlocks'->d.entity_id;
  IF predicate IS NULL THEN RETURN false; END IF;
  storage:=north_star_internal.booking_projection(d.tenant_id,d.environment_id,r,'storageTargetPayload');
  SELECT entity->>'physicalTableName',field->>'physicalName' INTO STRICT rel,col
    FROM jsonb_array_elements(storage->'entities') entity
    CROSS JOIN LATERAL jsonb_array_elements(entity->'columns') field
    WHERE entity->>'entityId'=d.entity_id AND entity->>'lifecycle'='active'
      AND field->>'canonicalFieldId'=predicate->>'fieldId';
  EXECUTE format('SELECT $4 ? %I::text FROM north_star_module.%I
    WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL',col,rel)
    INTO STRICT blocked USING d.tenant_id,d.environment_id,d.record_id,predicate->'values';
  IF blocked IS NULL THEN RAISE EXCEPTION 'booking.invalidResourceBlock'; END IF;
  RETURN blocked;
END $$;

-- New holds and new pins land here after endpoint locks, authorization and
-- receipt lookup. A refusal rolls back the proposed change in the real writer.
CREATE FUNCTION north_star_internal.x20_check_insert() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.booking_resources; BEGIN
  SELECT * INTO STRICT d FROM platform.booking_resources WHERE resource_key=NEW.resource_key;
  IF north_star_internal.x20_resource_blocked(d) THEN
    RAISE EXCEPTION 'booking.resourceBlocked';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER x20_check_insert BEFORE INSERT ON platform.booking_commitments
  FOR EACH ROW WHEN (NEW.binding->>'operation'='hold')
  EXECUTE FUNCTION north_star_internal.x20_check_insert();

-- Feed the existing whole-window solver (including its speculative auto-pick)
-- an unavailable interval for each blocked member, without creating a booking.
ALTER FUNCTION north_star_internal.booking_unit_occupancy(uuid[],timestamptz)
  RENAME TO x20_committed_occupancy;
CREATE FUNCTION north_star_internal.booking_unit_occupancy(unit_keys uuid[], decision timestamptz)
RETURNS TABLE(unit_key uuid, win tstzrange) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT * FROM north_star_internal.x20_committed_occupancy(unit_keys,decision)
  UNION ALL
  SELECT d.resource_key,tstzrange(decision,NULL,'[)') FROM platform.booking_resources d
    WHERE d.resource_key=ANY(unit_keys) AND north_star_internal.x20_resource_blocked(d)
$$;
REVOKE ALL ON FUNCTION north_star_internal.x20_resource_blocked(platform.booking_resources),
  north_star_internal.x20_check_insert(),north_star_internal.booking_unit_occupancy(uuid[],timestamptz) FROM PUBLIC;
