-- SIGN-SLOT-CUSTOMIZE slice S2 (design note docs/design-notes/SIGN-SLOT-CUSTOMIZE.md
-- section 8): the stored consent floor, the live-invitation count, and record lines
-- that tell staff which consent revision a line is under and whether its invitation
-- is still live. Request signature refuses a retired slot and names a stored consent
-- collision instead of returning the generic refusal.
--
-- Every new reader takes tenant and environment from the session
-- (platform.document_identity()), never from a parameter [A6], and returns NULL, not 0,
-- when the session has none [K10]. Liveness is computed from columns only [K1]: these
-- readers never call contact_live_grant or contact_recipient, which lock the contact
-- account and set north_star.principal_id to the issuer.

-- The live sign grant of an obligation at its pointer, from columns: not revoked,
-- unexpired at `observed`, the account generation and the contact realm unchanged,
-- and issued under the live release pointer. NULL when there is none.
CREATE FUNCTION platform.signature_live_grant(o platform.signature_obligations,observed timestamptz)
RETURNS uuid LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT g.grant_id FROM platform.contact_grants g
    JOIN platform.contact_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id,a.generation)=
      (g.tenant_id,g.environment_id,g.company_id,g.account_id,g.generation)
    JOIN platform.active_release_pointers p ON (p.tenant_id,p.environment_id,p.release_id,p.fence)=
      (g.tenant_id,g.environment_id,g.release_id,g.fence)
    JOIN platform.contact_realms r ON (r.tenant_id,r.environment_id,r.restore_generation,r.origin)=
      (g.tenant_id,g.environment_id,g.restore_generation,g.audience)
    WHERE g.obligation_id=o.obligation_id AND g.pointer_revision=o.pointer_revision
      AND (g.tenant_id,g.environment_id,g.company_id)=(o.tenant_id,o.environment_id,o.company_id)
      AND g.revoked_at IS NULL AND observed IS NOT NULL AND observed>=g.issued_at AND observed<g.expires_at
    ORDER BY g.issued_at DESC,g.grant_id LIMIT 1
$$;

-- The highest stored revision of a consent across locales, in the session's tenant
-- and environment; 0 when none is stored, NULL when the session has no identity.
CREATE FUNCTION platform.consent_revision_floor(consent text) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN i.tenant_id IS NULL OR i.environment_id IS NULL THEN NULL ELSE
    (SELECT coalesce(max(x.revision),0) FROM platform.consent_text_revisions x
      WHERE (x.tenant_id,x.environment_id,x.consent_id)=(i.tenant_id,i.environment_id,consent)) END
    FROM platform.document_identity() i
$$;

-- Sign invitations still waiting for a contact: open obligations with a live grant
-- [K2] (a signed grant stays live for its receipt page and is not waiting).
CREATE FUNCTION platform.live_sign_invitation_count() RETURNS integer
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN i.tenant_id IS NULL OR i.environment_id IS NULL THEN NULL ELSE
    (SELECT count(*)::integer FROM (SELECT platform.staff_observed_time() AS at) clock,platform.signature_obligations o
      WHERE (o.tenant_id,o.environment_id)=(i.tenant_id,i.environment_id) AND o.status='open'
        AND platform.signature_live_grant(o,clock.at) IS NOT NULL) END
    FROM platform.document_identity() i
$$;

-- The office Record's Signatures section, with the consent each line is under, the
-- release and fence it was requested under, and whether its invitation is still
-- live. Columns miss one dead case, a changed contact on the record, so the line
-- also compares the record's contact now (signature_recipient_peek: no locks, no
-- set_config) with the grant account's contact.
DROP FUNCTION platform.signature_record_lines(uuid,text,uuid);
CREATE FUNCTION platform.signature_record_lines(co uuid,entity text,record_key uuid)
RETURNS TABLE(field_id text,definition_id text,status text,pointer_revision bigint,version_id uuid,file_name text,changed_since boolean,
  outcomes jsonb,can_download boolean,can_void boolean,consent_digest text,consent_revision integer,release_id uuid,fence bigint,
  invitation_live boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT o.field_id,o.definition_id,o.status,o.pointer_revision,o.version_id,v.file_name,
    NOT coalesce(platform.document_generated_allowed(v.generated_source,v.release_id,co::text,entity,record_key,true),false),
    (SELECT coalesce(jsonb_agg(jsonb_build_object('outcomeId',x.outcome_id,'kind',x.kind,'displayName',x.display_name,
      'occurredAt',platform.signature_time_text(x.occurred_at),'pointerRevision',x.pointer_revision,'versionId',x.version_id,
      'receiptSha256',x.receipt_sha256,'receipt',platform.signature_b64u(x.receipt),'voids',x.voids,'reason',x.reason,
      'seals',platform.signature_outcome_seals(x.outcome_id)) ORDER BY x.occurred_at,x.outcome_id),'[]')
      FROM platform.signature_outcomes x WHERE x.obligation_id=o.obligation_id),
    platform.document_granted(co::text,'northstar.documents:permission.download','northstar.documents:resource.attachments'),
    platform.document_granted(co::text,'northstar.documents:permission.void-signature','northstar.documents:resource.attachments'),
    o.consent_digest,c.revision,o.release_id,o.fence,
    coalesce(EXISTS(SELECT FROM platform.active_release_pointers p
      JOIN platform.contact_grants g ON g.grant_id=platform.signature_live_grant(o,clock.at)
      JOIN platform.contact_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=
        (g.tenant_id,g.environment_id,g.company_id,g.account_id)
      JOIN platform.signature_recipient_peek(o.tenant_id,o.environment_id,o.company_id,o.definition_id,o.record_id) r
        ON (r.contact_type,r.contact_id)=(a.contact_type,a.contact_id)
      WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(o.tenant_id,o.environment_id,o.release_id,o.fence)),false)
    FROM platform.document_identity() i
    CROSS JOIN (SELECT platform.staff_observed_time() AS at) clock
    JOIN platform.signature_obligations o USING(tenant_id,environment_id)
    JOIN platform.document_versions v ON (v.tenant_id,v.environment_id,v.version_id)=(o.tenant_id,o.environment_id,o.version_id)
    JOIN platform.consent_text_revisions c ON (c.tenant_id,c.environment_id,c.consent_digest)=(o.tenant_id,o.environment_id,o.consent_digest)
    WHERE (o.company_id,o.entity_id,o.record_id)=(co,entity,record_key)
      AND platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
      AND platform.document_fields(co::text,entity,'view') IS NOT NULL
      AND platform.document_record_revision(i.tenant_id,i.environment_id,platform.document_storage(i.tenant_id,i.environment_id),entity,co::text,record_key) IS NOT NULL
    ORDER BY o.field_id
$$;

-- Request signature (0130) with two S2 changes: a retired slot is refused in SQL
-- [A4], and a stored consent row with the slot's (consentId, revision), in any locale
-- [K6], whose words differ returns a named refusal (C12) instead of the terms.
CREATE OR REPLACE FUNCTION platform.signature_staff_terms(t uuid,e uuid,staff bytea,co uuid,definition text,record_key uuid,
  version_key uuid,action text,prior uuid,epoch uuid,request_key uuid,reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE actor uuid; actor_name text; observed timestamptz; peek record; binding record; a platform.contact_accounts;
  replay platform.contact_grants; publication platform.document_versions; o platform.signature_obligations; g platform.contact_grants;
  original platform.signature_outcomes; app jsonb; slot jsonb; link jsonb; release uuid; body jsonb; BEGIN
  observed:=platform.staff_observed_time();
  SELECT s.principal_id,acc.display_name INTO actor,actor_name FROM platform.staff_sessions s JOIN platform.staff_accounts acc
    USING(tenant_id,environment_id,principal_id) WHERE (s.tenant_id,s.environment_id,s.identity_digest)=(t,e,staff)
    AND acc.status='active' AND s.revoked_at IS NULL AND observed>=s.last_activity
    AND observed<least(s.absolute_deadline,s.last_activity+interval '30 minutes')
    AND (acc.decisions_after IS NULL OR observed>=acc.decisions_after) FOR SHARE OF s,acc;
  IF actor IS NULL OR action NOT IN ('request-signature','void-signature') OR NOT EXISTS(SELECT FROM platform.contact_realms r
    WHERE (r.tenant_id,r.environment_id,r.restore_generation)=(t,e,epoch) FOR SHARE) THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(request_key::text,0));
  IF action='void-signature' THEN
    IF prior IS NULL OR reason IS NULL OR length(btrim(reason)) NOT BETWEEN 1 AND 500 THEN RETURN NULL; END IF;
    SELECT * INTO original FROM platform.signature_outcomes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.outcome_id)=(t,e,co,prior);
    SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=original.obligation_id;
    IF original.outcome_id IS NULL OR o.record_id<>record_key OR o.definition_id<>definition THEN RETURN NULL; END IF;
    SELECT p.release_id INTO release FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
    PERFORM FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
    SELECT * INTO publication FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.version_id)=(t,e,original.version_id);
    IF platform.signature_lock_record(t,e,co,o.entity_id,o.record_id,publication.generated_source) IS NULL THEN RETURN NULL; END IF;
    SELECT * INTO o FROM platform.signature_obligations x WHERE x.obligation_id=original.obligation_id FOR UPDATE;
    PERFORM set_config('north_star.tenant_id',t::text,true),set_config('north_star.environment_id',e::text,true),
      set_config('north_star.principal_id',actor::text,true);
    -- Only the current, unvoided signature of a complete obligation can be voided.
    IF original.kind<>'signed' OR o.status<>'complete' OR original.pointer_revision<>o.pointer_revision
      OR EXISTS(SELECT FROM platform.signature_outcomes x WHERE x.voids=original.outcome_id)
      OR NOT platform.document_granted(co::text,'northstar.documents:permission.void-signature','northstar.documents:resource.attachments')
      OR NOT platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments')
      THEN RETURN NULL; END IF;
    body:=(convert_from(original.receipt,'UTF8')::jsonb - ARRAY['receiptId','occurredAt']) || jsonb_build_object('kind','voided',
      'signer',jsonb_build_object('kind','staff','principalId',actor::text,'displayName',actor_name,'roleId',NULL,'roleLabel',NULL,
        'capacityLabel',NULL,'onBehalfOf',NULL),'capture',NULL,'authentication',NULL,'issuedVia',NULL,'reason',btrim(reason),
      'voids',jsonb_build_object('receiptId',original.outcome_id::text,'receiptSha256',original.receipt_sha256));
    RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'definition',definition,'record',record_key,
      'outcome',original.outcome_id,'pointer',o.pointer_revision,'release',release,'restore',epoch,'receipt',body); END IF;
  -- Request signature: the recipient is learned without locks, then the
  -- account, release, policy, lines, company, header and obligation are locked
  -- in that order and the recipient is checked again under them.
  SELECT * INTO replay FROM platform.contact_grants x WHERE x.grant_id=request_key;
  IF prior IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO peek FROM platform.signature_recipient_peek(t,e,co,definition,record_key);
  IF peek.contact_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO a FROM platform.contact_accounts x WHERE
    (x.tenant_id,x.environment_id,x.company_id,x.contact_type,x.contact_id)=(t,e,co,peek.contact_type,peek.contact_id) FOR UPDATE;
  IF a.account_id IS NULL OR NOT EXISTS(SELECT FROM platform.contact_credentials k WHERE k.restore_generation=epoch
    AND (k.tenant_id,k.environment_id,k.company_id,k.account_id,k.generation)=(t,e,co,a.account_id,a.generation)) THEN RETURN NULL; END IF;
  SELECT p.release_id INTO release FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR SHARE;
  PERFORM FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
  app:=platform.document_app(t,e,release);
  SELECT value INTO link FROM jsonb_array_elements(app->'customerLinks') WHERE value->>'definitionId'=definition AND value #>> '{purpose,kind}'='sign';
  slot:=platform.signature_slot(app,link #>> '{purpose,fieldId}');
  SELECT * INTO publication FROM platform.document_versions v WHERE (v.tenant_id,v.environment_id,v.owner_scope,v.entity_id,v.record_id,v.version_id)=
    (t,e,co::text,link->>'entityId',record_key,version_key);
  -- S2 [A4]: a retired slot takes no new request, whatever its links say.
  IF slot IS NULL OR slot->>'lifecycle' IS NOT NULL OR publication.version_id IS NULL
    OR slot #>> '{source,templateId}' IS DISTINCT FROM link #>> '{purpose,templateId}'
    OR platform.signature_lock_record(t,e,co,link->>'entityId',record_key,publication.generated_source) IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO o FROM platform.signature_obligations x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entity_id,x.record_id,x.field_id)=
    (t,e,co,link->>'entityId',record_key,link #>> '{purpose,fieldId}') FOR UPDATE;
  SELECT * INTO binding FROM platform.contact_recipient(t,e,co,definition,record_key,actor);
  IF NOT FOUND OR (binding.contact_type,binding.contact_id,binding.release_id) IS DISTINCT FROM (peek.contact_type,peek.contact_id,release)
    -- A complete obligation needs a void first.
    OR (o.obligation_id IS NOT NULL AND o.status NOT IN ('open','voided'))
    OR NOT platform.document_granted(co::text,'northstar.documents:permission.view','northstar.documents:resource.attachments') THEN RETURN NULL; END IF;
  IF replay.grant_id IS NOT NULL AND (replay.tenant_id,replay.environment_id,replay.company_id,replay.issuer_id,replay.record_id,
    replay.definition_id,replay.version_id,replay.restore_generation,replay.obligation_id) IS DISTINCT FROM (t,e,co,actor,record_key,definition,version_key,epoch,o.obligation_id)
    THEN RETURN NULL; END IF;
  PERFORM set_config('north_star.principal_id',actor::text,true);
  g.tenant_id:=t; g.environment_id:=e; g.company_id:=co; g.entity_id:=binding.entity; g.record_id:=record_key;
  g.version_id:=version_key; g.digest:=publication.digest; g.release_id:=binding.release_id;
  IF NOT platform.contact_version_allowed(g,binding.link) THEN RETURN NULL; END IF;
  -- S2 C12 [K6]: the slot's (consentId, revision) was stored earlier with other words.
  IF EXISTS(SELECT FROM platform.consent_text_revisions x WHERE (x.tenant_id,x.environment_id,x.consent_id,x.revision)=
    (t,e,slot #>> '{consent,consentId}',(slot #>> '{consent,revision}')::integer)
    AND platform.signature_json(x.canonical_bytes) IS DISTINCT FROM slot->'consent') THEN
    RETURN jsonb_build_object('refusal','consent-revision-taken','revision',(slot #>> '{consent,revision}')::integer,
      'title',slot #>> '{consent,title}'); END IF;
  RETURN jsonb_build_object('action',action,'issuer',actor,'company',co,'contactType',binding.contact_type,'recipient',binding.contact_id,
    'recipientLabel',platform.contact_record_caption(t,e,co,binding.contact_type,binding.contact_id,binding.release_id),
    'recordLabel',platform.contact_record_caption(t,e,co,binding.entity,record_key,binding.release_id),'account',a.account_id,
    'generation',a.generation,'label',binding.link->>'label','definition',definition,'entity',binding.entity,'record',record_key,
    'version',publication.version_id,'file',publication.file_name,'digest',publication.digest,'release',binding.release_id,
    'fence',binding.fence,'hours',(binding.link->>'maximumLifetimeHours')::integer,'restore',epoch,
    'field',link #>> '{purpose,fieldId}','consent',slot->'consent','pointer',coalesce(o.pointer_revision,0)); END $$;

REVOKE ALL ON FUNCTION platform.signature_live_grant(platform.signature_obligations,timestamptz),
  platform.consent_revision_floor(text),platform.live_sign_invitation_count(),
  platform.signature_record_lines(uuid,text,uuid) FROM PUBLIC;
-- The Customize server (north_star_runtime) drafts revisions and warns on publish;
-- never the contact login.
GRANT EXECUTE ON FUNCTION platform.consent_revision_floor(text),platform.live_sign_invitation_count() TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.signature_record_lines(uuid,text,uuid) TO north_star_runtime;
