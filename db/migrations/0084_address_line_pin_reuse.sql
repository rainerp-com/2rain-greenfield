-- Only a worker holding the destination claim can adopt an existing pin.
-- The worker verifies the destination's active release, owner and address
-- revision in this transaction before asking for reuse or reserving quota.
CREATE INDEX address_geocodes_digest ON platform.address_geocodes
  (tenant_id, environment_id, company_id, installation_id, source_digest)
  WHERE state IN ('working', 'ready');

CREATE FUNCTION platform.address_reuse_line_pin(scope_company uuid, scope_installation uuid,
  scope_outbox uuid, scope_field text, scope_claim uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  job platform.address_geocodes%ROWTYPE;
  source platform.address_geocodes%ROWTYPE; BEGIN
  PERFORM north_star_internal.address_require_read_committed();
  IF NOT north_star_internal.address_member(scope_company) THEN RETURN 'stale'; END IF;
  SELECT * INTO job FROM platform.address_geocodes g
   WHERE (g.tenant_id,g.environment_id,g.company_id,g.installation_id,g.outbox_id,g.field_id,g.claim_id,g.principal_id) =
     (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company,
      scope_installation,scope_outbox,scope_field,scope_claim,north_star_internal.address_principal())
     AND g.state = 'working' FOR UPDATE;
  IF NOT FOUND THEN RETURN 'stale'; END IF;
  -- Serialize the cache check with the attempt and quota reservation that
  -- follow it. A concurrent worker can then see the provider call in flight.
  PERFORM pg_advisory_xact_lock(hashtextextended(concat_ws('/','address-geocode',
    job.tenant_id,job.environment_id,job.company_id,job.installation_id,job.source_digest),0));
  SELECT * INTO source FROM platform.address_geocodes g
   WHERE (g.tenant_id,g.environment_id,g.company_id,g.installation_id,g.source_digest) =
         (job.tenant_id,job.environment_id,job.company_id,job.installation_id,job.source_digest)
     AND g.state='ready' AND g.expires_at > clock_timestamp()
   ORDER BY g.expires_at DESC LIMIT 1;
  IF FOUND THEN
    UPDATE platform.address_geocodes g SET state='ready', reason=NULL, claim_id=NULL,
      latitude=source.latitude, longitude=source.longitude, precision=source.precision,
      expires_at=source.expires_at
     WHERE (g.tenant_id,g.environment_id,g.company_id,g.installation_id,g.outbox_id,g.field_id) =
           (job.tenant_id,job.environment_id,job.company_id,job.installation_id,job.outbox_id,job.field_id);
    RETURN 'reused'; END IF;
  IF EXISTS (SELECT FROM platform.address_geocodes g
     WHERE (g.tenant_id,g.environment_id,g.company_id,g.installation_id,g.source_digest) =
           (job.tenant_id,job.environment_id,job.company_id,job.installation_id,job.source_digest)
       AND g.state='working' AND g.claim_id <> scope_claim AND g.attempts > 0
       AND g.available_at > clock_timestamp()) THEN
    UPDATE platform.address_geocodes g SET state='queued', claim_id=NULL,
      available_at=clock_timestamp() + interval '1 second'
     WHERE (g.tenant_id,g.environment_id,g.company_id,g.installation_id,g.outbox_id,g.field_id) =
           (job.tenant_id,job.environment_id,job.company_id,job.installation_id,job.outbox_id,job.field_id);
    RETURN 'waiting'; END IF;
  RETURN 'call'; END $$;
REVOKE ALL ON FUNCTION platform.address_reuse_line_pin(uuid,uuid,uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.address_reuse_line_pin(uuid,uuid,uuid,text,uuid) TO north_star_runtime;
