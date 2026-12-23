-- DELIVER-UNIT-1: a list whose step hands over or takes back a unit that is
-- stock is reviewed as every list is (STEPS-1): the whole list runs in a
-- transaction that can never commit (0105: the marker's deferred fence raises
-- at COMMIT). Its stock needs an approval row, and nobody has said yes yet. One
-- written beforehand by the issuer's own login would stay when the trial is
-- undone, so inside that transaction, and only there, this function writes the
-- row itself, as 0268 does for the booking: it goes back with everything else.
--
-- 0099's body, its only earlier definition, with the block marked
-- DELIVER-UNIT-1. CREATE OR REPLACE keeps the grants: no role may do anything
-- new, and stock that is kept still needs the issuer's approval. What the
-- trial moves comes in a setting of that transaction, because the function's
-- arguments name it by its digest only; the movements are compared with it as
-- ever (`inventory_finish_document`).
CREATE OR REPLACE FUNCTION platform.inventory_lock_document_grant(g uuid,r uuid,f bigint,op text,c uuid,entity text,
  record uuid,revision bigint,digest text,ch text,h uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE tried jsonb := nullif(current_setting('north_star.tried_unit_stock',true),'')::jsonb; BEGIN
  -- DELIVER-UNIT-1: a person's own review, in its own rehearsal, without an approval.
  IF tried ? 'custody' AND ch='UI' AND EXISTS (SELECT FROM platform.record_writer_attempts m
      WHERE m.transaction_id=pg_current_xact_id_if_assigned() AND m.mode='rehearsal'
        AND (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),
          north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid)
        AND m.principal_id=h) THEN
    INSERT INTO platform.inventory_document_grants(grant_id,tenant_id,environment_id,principal_id,human_id,release_id,fence,
      operation_id,company_id,source_entity_id,source_record_id,source_revision,line_digest,channel,reviewed)
      VALUES(g,north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),h,h,r,f,op,c,entity,record,
        revision,digest,ch,tried) ON CONFLICT(grant_id) DO NOTHING; END IF;
  PERFORM FROM platform.inventory_document_grants a WHERE
    (a.grant_id,a.tenant_id,a.environment_id,a.principal_id,a.release_id,a.fence,a.operation_id,a.company_id,
     a.source_entity_id,a.source_record_id,a.source_revision,a.line_digest,a.channel,a.human_id)=
    (g,north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
     nullif(current_setting('north_star.principal_id',true),'')::uuid,r,f,op,c,entity,record,revision,digest,ch,h);
  IF NOT FOUND THEN RAISE EXCEPTION 'inventory.documentApprovalRequired'; END IF;
  IF NOT EXISTS (SELECT FROM platform.inventory_document_grants spent WHERE
    (spent.tenant_id,spent.environment_id,spent.company_id,spent.source_entity_id,spent.source_record_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity,record) AND spent.consumed_at IS NOT NULL)
  THEN PERFORM FROM platform.inventory_document_grants a WHERE a.grant_id=g FOR UPDATE; END IF; END $$;
