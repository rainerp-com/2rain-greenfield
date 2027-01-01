-- STOCK-REASON-1 (docs/execution/packets/STOCK-REASON-1.md): whether a company asks why its stock is corrected by hand.
--
-- The setting is there since 0015 (inventory_posting_configurations.adjustment_reason_requirement) and the posting reads it.
-- Until now only the installer could say it. Here the owner seat (0244) says it for one company, on and off again.
-- It changes what is asked from now on and nothing that was written.
-- No table, role, permission or table grant. Two functions may be called, by the pages' login alone (north_star_runtime).

-- Who and when: one more part in the history of the stock settings (0306). Its rows are only added. The setting itself stays
-- where the posting reads it, so a company without a row here is asked as it was set up.
ALTER TABLE platform.stock_part_switches DROP CONSTRAINT stock_part_switches_part_check;
ALTER TABLE platform.stock_part_switches ADD CONSTRAINT stock_part_switches_part_check
  CHECK (part IN ('lotExpiry','pickList','correctionReason'));

-- The set-up compares every stored setting with what the installer asks for, at each start and after each change of version.
-- This one is the company's own to choose, so the installer's word is only how a customer's first company begins; 0502 copies it for a further one.
DO $do$ DECLARE said text; was constant text := $a$
       AND configuration.adjustment_reason_requirement = requested_adjustment_reason_requirement$a$; BEGIN
  said := pg_catalog.pg_get_functiondef('platform.provision_inventory_scope(uuid,uuid,uuid,text,text,text,time,text,smallint,text,integer,text,text,text,text,text,numeric,numeric,numeric,numeric,numeric)'::regprocedure);
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'STOCK-REASON-1: provision_inventory_scope is not the text this change was written for'; END IF;
  EXECUTE replace(said, was, ''); END $do$;

-- What the settings page shows: each company the reader works in that keeps stock, whether it asks, and for the owner who
-- changed it and when, newest first.
CREATE FUNCTION platform.stock_reasons_shown() RETURNS TABLE(company uuid, asks boolean, changes jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c.legal_entity_id, c.adjustment_reason_requirement='codeAndNarrative',
    CASE WHEN platform.stock_tracking_owner() THEN coalesce((SELECT jsonb_agg(jsonb_build_object('asks',h.turned_on,'by',h.name,'at',h.changed_at) ORDER BY h.change_no DESC)
      FROM (SELECT s.turned_on,s.changed_at,s.change_no,a.display_name AS name FROM platform.stock_part_switches s
          LEFT JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(s.tenant_id,s.environment_id,s.principal_id)
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.part)=(c.tenant_id,c.environment_id,c.legal_entity_id,'correctionReason')
        ORDER BY s.change_no DESC LIMIT 20) h),'[]') END
    FROM platform.inventory_posting_configurations c
    WHERE (c.tenant_id,c.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND (platform.stock_tracking_owner() OR north_star_internal.stock_part_person(c.legal_entity_id) IS NOT NULL)
$$;

-- The one governed write: true when it changed something. It takes the row of the live version alone, as a go-live does. A
-- posting shares that row before it reads this setting, and until it ends (0111), so none is posted half under the one
-- answer and half under the other. It waits two seconds for whoever is saving and then gives up; others wait for its moment.
-- updated_at stays: it says when a company began, and the oldest one is the first.
CREATE FUNCTION platform.stock_reason_set(c uuid, ask boolean) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET lock_timeout='2s' AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  wanted text:=CASE WHEN ask THEN 'codeAndNarrative' ELSE 'codeOnly' END; BEGIN
  IF NOT platform.stock_tracking_owner() THEN RAISE EXCEPTION 'stockReason.ownerOnly' USING ERRCODE='42501'; END IF;
  IF ask IS NULL OR north_star_internal.tax_company_live(c,false) IS NOT TRUE THEN RAISE EXCEPTION 'stockReason.companyUnknown'; END IF;
  PERFORM 1 FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e) FOR UPDATE;
  UPDATE platform.inventory_posting_configurations p SET adjustment_reason_requirement=wanted,revision=p.revision+1
    WHERE (p.tenant_id,p.environment_id)=(t,e) AND p.legal_entity_id=c AND p.adjustment_reason_requirement<>wanted;
  IF NOT FOUND THEN
    IF NOT EXISTS (SELECT FROM platform.inventory_posting_configurations p WHERE (p.tenant_id,p.environment_id,p.legal_entity_id)=(t,e,c))
      THEN RAISE EXCEPTION 'stockReason.noStock'; END IF;
    RETURN false; END IF;
  INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,turned_on,principal_id)
    VALUES(t,e,c,'correctionReason',NULL,ask,nullif(current_setting('north_star.principal_id',true),'')::uuid);
  RETURN true; END $$;

REVOKE ALL ON FUNCTION platform.stock_reasons_shown(),platform.stock_reason_set(uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stock_reasons_shown(),platform.stock_reason_set(uuid,boolean) TO north_star_runtime;
