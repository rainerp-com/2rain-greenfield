-- MERGE-RECORDS-1 (docs/design-notes/MERGE-RECORDS.md).
--
-- 1. "Merged into" is one change of the duplicate's own archive document. This
--    index finds those few documents among all of them.
-- 2. The archive guard, for a merge only, also refuses what the application's
--    record types cannot show: a colleague's sign-in linked to the record, a
--    running clock on it, a customer sign-in, a connected system that keeps it,
--    and prices agreed for it. An ordinary archive is judged exactly as before.
-- No table, role, permission, table grant or EXECUTE grant.

CREATE INDEX trust_change_documents_merged ON platform.trust_business_change_documents
  (tenant_id,environment_id,record_type,record_id) WHERE changes @> '[{"fieldId":"mergedInto"}]'::jsonb;

-- 0088 whole, plus the merge's own refusals, named.
CREATE OR REPLACE FUNCTION north_star_internal.require_record_archivable(entity text,record uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM north_star_internal.booking_require_isolation();
  IF EXISTS (SELECT FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
    WHERE f.tenant_id=north_star_internal.trusted_tenant_id() AND f.environment_id=north_star_internal.trusted_environment_id()
      AND ((d.entity_id,d.record_id)=(entity,record) OR (o.entity_id,o.record_id)=(entity,record))
      AND f.state IN ('hold','confirmed','inUse')) THEN RAISE EXCEPTION 'booking.activeAllocation'; END IF;
  IF EXISTS (SELECT FROM platform.booking_class_members m JOIN platform.booking_resources u ON u.resource_key=m.unit_key
    WHERE (u.tenant_id,u.environment_id,u.entity_id,u.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'booking.classMemberActive'; END IF;
  IF current_setting('north_star.merging_record',true) IS DISTINCT FROM record::text THEN RETURN; END IF;
  IF EXISTS (SELECT FROM platform.staff_record_links l WHERE (l.tenant_id,l.environment_id,l.entity_id,l.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND l.unlinked_at IS NULL)
    THEN RAISE EXCEPTION 'merge.staffLink'; END IF;
  IF EXISTS (SELECT FROM platform.time_entry_heads h WHERE (h.tenant_id,h.environment_id,h.entity_id,h.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record) AND h.ended_at IS NULL)
    THEN RAISE EXCEPTION 'merge.runningClock'; END IF;
  IF EXISTS (SELECT FROM platform.contact_accounts a WHERE (a.tenant_id,a.environment_id,a.contact_type,a.contact_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.contactAccount'; END IF;
  IF EXISTS (SELECT FROM platform.connection_links c WHERE (c.tenant_id,c.environment_id,c.entity_id,c.record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),entity,record))
    THEN RAISE EXCEPTION 'merge.connection'; END IF;
  IF EXISTS (SELECT FROM platform.billing_list_assignments b WHERE (b.tenant_id,b.environment_id,b.customer_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),record::text))
    THEN RAISE EXCEPTION 'merge.agreedPrices'; END IF; END $$;
