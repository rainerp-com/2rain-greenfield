-- BATCH-278: LOST-SAYS-1 and KIND-COUNT-1. Since 0352 the diary of a thing is taken with the row of each
-- kind it counts for. A list of steps on two things of one kind took them one after the other: the first
-- thing, the kind, the second; a hand-over takes its rows by key in one go, and the two could cross. So a
-- list asks for all its things at once: the rows 0352 names for each, in one statement, by key.
-- It locks and decides nothing. No table, no right for a person, no role.
CREATE FUNCTION platform.lock_records_allocations(entities text[],records uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  IF cardinality(entities) IS DISTINCT FROM cardinality(records) THEN RAISE EXCEPTION 'listDiaries.unbound'; END IF;
  PERFORM FROM platform.booking_resources d
   WHERE d.tenant_id=t AND d.environment_id=e
     AND ((d.entity_id,d.record_id) IN (SELECT a.entity,a.record FROM unnest(entities,records) a(entity,record)) OR EXISTS
       (SELECT FROM unnest(entities,records) a(entity,record)
         JOIN platform.booking_owner_cursors o ON (o.tenant_id,o.environment_id,o.entity_id,o.record_id)=(t,e,a.entity,a.record)
         JOIN platform.booking_commitments f USING (tenant_id,environment_id,owner_key)
         WHERE f.resource_key=d.resource_key AND f.state IN ('hold','confirmed','inUse'))
       -- The kinds of the things they have booked, and of the things themselves.
       OR d.resource_key=ANY(ARRAY(SELECT m.class_key FROM unnest(entities,records) a(entity,record)
         JOIN platform.booking_owner_cursors o ON (o.tenant_id,o.environment_id,o.entity_id,o.record_id)=(t,e,a.entity,a.record)
         JOIN platform.booking_commitments f USING (tenant_id,environment_id,owner_key)
         JOIN platform.booking_class_members m ON m.unit_key=f.resource_key
         WHERE f.state IN ('hold','confirmed','inUse')))
       OR EXISTS (SELECT FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
         WHERE m.class_key=d.resource_key AND (u.tenant_id,u.environment_id)=(t,e)
           AND (u.entity_id,u.record_id) IN (SELECT a.entity,a.record FROM unnest(entities,records) a(entity,record))))
   ORDER BY d.resource_key FOR UPDATE OF d; END $$;
REVOKE ALL ON FUNCTION platform.lock_records_allocations(text[],uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.lock_records_allocations(text[],uuid[]) TO north_star_runtime;
