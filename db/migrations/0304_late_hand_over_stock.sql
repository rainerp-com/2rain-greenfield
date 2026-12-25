-- HIRE-FAULTS-2: a hand-over that was taken back is recorded again after the agreed hours are over.
--
-- The clock marks such a booking "no show" and its Hand over still takes the real time (0292). What
-- stock already says of its unit is asked for that hand-over like for any other after a take-back;
-- 0293 left the marked booking out of the answer, so the button was refused. Read only, and only
-- where a role's release corrects stock. CREATE OR REPLACE keeps the grants.

-- 0293 whole, with the marked booking.
CREATE OR REPLACE FUNCTION north_star_internal.booking_owner_stock(own platform.booking_owner_cursors,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp SET timezone='UTC' AS $$
  SELECT jsonb_agg(jsonb_build_object('bookingId',f.booking_id,'corrected',s.corrected,'steps',s.steps,
      'uses',(SELECT coalesce(jsonb_agg(jsonb_build_object('evidenceId',u.evidence_id,'start',u.effective_start,'end',u.effective_end) ORDER BY u.effective_start),'[]')
        FROM north_star_internal.booking_current_evidence(f) u WHERE u.evidence_kind='use' AND NOT u.voided AND u.resource_key=f.resource_key)) ORDER BY f.booking_id)
    FROM platform.booking_commitments f JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
    CROSS JOIN LATERAL (SELECT jsonb_agg(jsonb_build_object('out',x.is_out,'at',x.at) ORDER BY x.nth) AS steps,
        EXISTS (SELECT FROM platform.inventory_document_grants a WHERE a.consumed_at IS NOT NULL AND a.reviewed ? 'custody'
          AND (a.tenant_id,a.environment_id,a.reviewed#>>'{custody,bookingId}')=(f.tenant_id,f.environment_id,f.booking_id::text)
          AND (a.source_entity_id,a.source_record_id)=(d.entity_id,d.record_id)
          AND (a.reviewed->'custody' ? 'corrects' OR EXISTS (SELECT FROM platform.booking_use_revisions v WHERE
            (v.tenant_id,v.environment_id,v.booking_id)=(f.tenant_id,f.environment_id,f.booking_id) AND v.evidence_kind='use' AND v.voided))) AS corrected
      FROM north_star_internal.booking_stock_steps(f.tenant_id,f.environment_id,f.booking_id) x WHERE (x.entity_id,x.record_id)=(d.entity_id,d.record_id)) s
    WHERE (f.tenant_id,f.environment_id,f.owner_key)=(own.tenant_id,own.environment_id,own.owner_key) AND f.parent_id IS NULL AND f.group_id IS NULL
      -- HIRE-FAULTS-2: one the clock marked when its hours were over still goes out.
      AND f.state IN ('confirmed','noShow','inUse','returned') AND s.steps IS NOT NULL
      AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.booking_projection(own.tenant_id,own.environment_id,r,'operationCatalogPayload')->'operations') op
        WHERE op->>'lifecycle'='active' AND op#>>'{booking,operation}'='correctActuals' AND NOT op->'booking' ? 'records' AND op->'booking' ? 'stock'
          AND op#>>'{booking,slotId}'=f.slot_id AND op#>>'{booking,ownerEntity}'=own.entity_id)
$$;
