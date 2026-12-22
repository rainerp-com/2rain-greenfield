-- CONTRACT-DRAFT-1 (review round 2, B1). A signed receipt named the record by its
-- page title, also when the sign link never disclosed that field, so the customer
-- could download a name nobody chose to show. The receipt now carries the title
-- only when the link discloses it, and the record's ID otherwise.
-- Receipts already stored are sealed and immutable: nothing here touches them, and
-- voiding one still copies its own parties. No role, permission or grant.
-- Number provisional: integration renumbers it.

-- TRUE only when every field that can be this record type's title is in the sign
-- link's disclosed list. The caption (0116 contact_record_caption) uses one of the
-- titles read here, so a type with several record pages cannot slip one past.
CREATE FUNCTION platform.signature_title_disclosed(app jsonb,link jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(bool_and(coalesce((link #> '{purpose,disclosedFieldIds}') ? (display->>'field'),false)),false)
    FROM jsonb_array_elements(app->'surfaces') surface,jsonb_array_elements(app->'queries') governing,
      jsonb_array_elements(surface #> '{composition,fields}') display
    WHERE surface->>'surfaceRole'='record' AND surface->>'lifecycle'='active'
      AND governing->>'queryId'=surface #>> '{dataSource,targetId}' AND governing->>'lifecycle'='active'
      AND governing #>> '{sourceEntity,targetId}'=link->>'entityId'
      AND display->>'columnId'=surface #>> '{composition,presentation,header,title}'
$$;
REVOKE ALL ON FUNCTION platform.signature_title_disclosed(jsonb,jsonb) FROM PUBLIC;

-- 0130's function whole; only the record's name (parties) differs. The draft and
-- the commit both build the receipt here, so they stay equal.
CREATE OR REPLACE FUNCTION platform.signature_sign_body(g platform.contact_grants,o platform.signature_obligations,c platform.signature_challenges,
  cer platform.contact_ceremonies,capture text,occurred text,outcome uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE app jsonb:=platform.document_app(g.tenant_id,g.environment_id,g.release_id); link jsonb; slot jsonb; signer jsonb;
  v platform.document_versions; blob_length integer; served timestamptz; root text; a platform.contact_accounts; caption text; key bytea; parties jsonb; BEGIN
  SELECT value INTO link FROM jsonb_array_elements(app->'customerLinks') WHERE value->>'definitionId'=g.definition_id;
  slot:=platform.signature_slot(app,o.field_id);
  SELECT value INTO signer FROM jsonb_array_elements(slot->'signers') WHERE (value->>'position')::int=c.position;
  SELECT * INTO v FROM platform.document_versions x WHERE (x.tenant_id,x.environment_id,x.version_id)=(g.tenant_id,g.environment_id,o.version_id);
  SELECT b.byte_length INTO blob_length FROM platform.document_blobs b WHERE (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=
    (g.tenant_id,g.environment_id,g.company_id::text,o.digest);
  SELECT x.occurred_at INTO served FROM platform.contact_access_events x WHERE x.event_id=c.disclose_event_id;
  SELECT r.content_hash INTO root FROM platform.tenant_releases r WHERE (r.tenant_id,r.environment_id,r.release_id)=(g.tenant_id,g.environment_id,g.release_id);
  SELECT * INTO a FROM platform.contact_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(g.tenant_id,g.environment_id,g.company_id,g.account_id);
  SELECT k.public_key INTO key FROM platform.contact_credentials k WHERE k.credential_id=cer.credential_id;
  caption:=coalesce(platform.contact_record_caption(g.tenant_id,g.environment_id,g.company_id,a.contact_type,a.contact_id,g.release_id),a.contact_id::text);
  IF slot IS NULL OR signer IS NULL OR v.version_id IS NULL OR blob_length IS NULL OR served IS NULL OR key IS NULL THEN RETURN NULL; END IF;
  parties:=platform.signature_parties(g.tenant_id,g.environment_id,g.company_id,g.entity_id,g.record_id,g.release_id);
  IF NOT platform.signature_title_disclosed(app,link) THEN
    parties:=jsonb_set(parties,'{record,displayId}',to_jsonb(g.record_id::text)); END IF;
  RETURN parties || jsonb_build_object(
    'schema','northstar.signature-receipt/v1','receiptId',outcome::text,'kind','signed','occurredAt',occurred,
    'slot',jsonb_build_object('fieldId',o.field_id,'label',slot->>'label','position',c.position,'pointerRevision',o.pointer_revision),
    'document',jsonb_build_object('versionId',o.version_id::text,'sha256',o.digest,'byteLength',blob_length,'fileName',v.file_name,
      'templateId',v.generated_source->>'templateId','templateRevisionId',v.generated_source->>'revisionId','releaseRoot',root,
      'servedAt',platform.signature_time_text(served)),
    'consent',(slot->'consent')||jsonb_build_object('sha256',o.consent_digest),
    'signer',jsonb_build_object('kind','contact','principalId',a.account_id::text,'displayName',caption,'roleId',signer->>'roleId',
      'roleLabel',signer->>'label','capacityLabel',signer->>'capacityLabel','onBehalfOf',caption),
    'capture',jsonb_build_object('kind','typedName','value',capture,'sha256',encode(sha256(convert_to(capture,'UTF8')),'hex')),
    'authentication',jsonb_build_object('method','webauthn-passkey','userVerified',true,'credentialId',cer.credential_id,
      'credentialPublicKey',platform.signature_b64u(key),'intent',convert_from(c.intent,'UTF8'),
      'authenticatorData',platform.signature_b64u(cer.authenticator_data),'clientDataJSON',platform.signature_b64u(cer.client_data_json),
      'signature',platform.signature_b64u(cer.assertion_signature)),
    'issuedVia',jsonb_build_object('grantId',g.grant_id::text,'definitionId',g.definition_id),
    'reason',NULL,'voids',NULL); END $$;
