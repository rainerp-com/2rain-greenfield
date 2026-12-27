-- CANCELLED-ASKS-1: a customer's page asks for no answer and no signature that would be refused.
-- Two readers restated from their last text; what is decided or signed, and by whom, is unchanged.

-- 0295's page of one link. New: 'over', where the record moved on (it was cancelled, or answered
-- another way) and this link stored no answer. `contact_decide` refuses there already.
CREATE OR REPLACE FUNCTION platform.contact_task(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid) RETURNS TABLE(task jsonb)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; observed timestamptz; decides boolean; stands text; zone text;
  beside jsonb; given platform.contact_decisions; asks text; BEGIN
  SELECT * INTO s FROM platform.contact_sessions WHERE (tenant_id,environment_id,handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN; END IF;
  decides:=EXISTS(SELECT FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks') l
    WHERE l->>'definitionId'=g.definition_id AND l #>> '{purpose,kind}'='decide');
  IF decides OR g.readable_days IS NOT NULL THEN
    zone:=platform.contact_zone(g);
    IF decides AND g.readable_days IS NOT NULL THEN
      SELECT * INTO given FROM platform.contact_decisions d WHERE
        (d.tenant_id,d.environment_id,d.company_id,d.definition_id,d.entity_id,d.record_id,d.version_id)=
        (g.tenant_id,g.environment_id,g.company_id,g.definition_id,g.entity_id,g.record_id,g.version_id); END IF;
    IF NOT decides OR given.account_id=g.account_id THEN asks:=NULL;
    ELSIF given.decision_id IS NOT NULL THEN asks:='elsewhere';
    ELSIF g.overtaken_at IS NOT NULL THEN asks:='overtaken';
    ELSIF NOT platform.contact_grant_answers(g,observed) THEN asks:='past';
    ELSE
      stands:=platform.contact_version_stands(g);
      asks:=CASE WHEN stands='changed' THEN 'changed'
        WHEN stands IS NULL AND NOT EXISTS(SELECT FROM platform.contact_decisions x WHERE
          (x.tenant_id,x.environment_id,x.company_id,x.definition_id,x.entity_id,x.record_id,x.version_id)=
          (g.tenant_id,g.environment_id,g.company_id,g.definition_id,g.entity_id,g.record_id,g.version_id)) THEN 'over'
        WHEN stands='waiting' AND NOT platform.contact_passkey_today(g,s.authenticated_at) THEN 'passkey' END; END IF;
    beside:=jsonb_strip_nulls(jsonb_build_object('asks',asks,'open',CASE WHEN stands='waiting' AND asks IS NULL THEN true END,
      'until',CASE WHEN platform.contact_grant_of_days(g) THEN platform.contact_moment(g.expires_at,zone) END));
    IF g.readable_days IS NOT NULL THEN
      beside:=beside||jsonb_strip_nulls(jsonb_build_object('sent',platform.contact_day(g.issued_at,zone),
        'answerUntil',platform.contact_moment(g.answers_until,zone),
        'newer',platform.contact_day(platform.contact_newer_sent(g),zone)));
      IF given.account_id=g.account_id THEN
        beside:=beside||jsonb_build_object('outcome',given.outcome,'answered',platform.contact_day(given.decided_at,zone)); END IF; END IF; END IF;
  RETURN QUERY SELECT value||CASE WHEN beside IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('link',beside) END FROM platform.tenant_release_projection_links p
    JOIN platform.tenant_release_chunk_links c USING(tenant_id,environment_id,release_id,projection_instance_id)
    JOIN platform.release_artifact_blobs b ON b.content_hash=c.chunk_hash AND b.artifact_kind='projectionChunk',
    jsonb_array_elements((convert_from(b.canonical_bytes,'UTF8')::jsonb)->'contactTasks') value
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(g.tenant_id,g.environment_id,g.release_id)
      AND p.projection_family_id='northstar.compiler:projection-family.documents' AND value->>'definitionId'=g.definition_id; END $$;

-- 0130's context of one sign link. New: an open one says 'changed' where `contact_sign` refuses
-- it already, by the same check: the record was cancelled or changed since the paper was made.
CREATE OR REPLACE FUNCTION platform.contact_signature_context(t uuid,e uuid,handle bytea,epoch uuid,expected_grant uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE s platform.contact_sessions; g platform.contact_grants; o platform.signature_obligations; observed timestamptz;
  link jsonb; slot jsonb; signer jsonb; BEGIN
  SELECT * INTO s FROM platform.contact_sessions x WHERE (x.tenant_id,x.environment_id,x.handle_digest)=(t,e,handle);
  IF NOT FOUND OR s.grant_id IS DISTINCT FROM expected_grant THEN RETURN NULL; END IF;
  g:=platform.contact_live_grant(s.grant_id,epoch);
  observed:=platform.staff_observed_time();
  IF g.grant_id IS NULL OR g.obligation_id IS NULL OR observed IS NULL OR observed<s.authenticated_at OR observed>=s.expires_at THEN RETURN NULL; END IF;
  SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=g.obligation_id;
  SELECT value INTO link FROM jsonb_array_elements(platform.document_app(t,e,g.release_id)->'customerLinks') WHERE value->>'definitionId'=g.definition_id;
  slot:=platform.signature_slot(platform.document_app(t,e,g.release_id),o.field_id);
  SELECT value INTO signer FROM jsonb_array_elements(slot->'signers') WHERE value->>'position'=link #>> '{purpose,position}';
  RETURN jsonb_build_object('grantId',g.grant_id::text,'obligationId',o.obligation_id::text,'pointerRevision',o.pointer_revision,
    'position',(link #>> '{purpose,position}')::int,'versionId',o.version_id::text,'pdfSha256',o.digest,'consentDigest',o.consent_digest,
    'status',CASE WHEN o.status='open' AND NOT EXISTS(SELECT FROM platform.document_versions v
      WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id,v.digest)=
        (g.tenant_id,g.environment_id,g.company_id::text,g.entity_id,g.record_id,g.version_id,g.digest)
        AND platform.document_generated_allowed(v.generated_source,v.release_id,g.company_id::text,g.entity_id,g.record_id,true))
      THEN 'changed' ELSE o.status END,'consent',slot->'consent','slotLabel',slot->>'label','signerLabel',signer->>'label',
    'capacityLabel',signer->>'capacityLabel'); END $$;
