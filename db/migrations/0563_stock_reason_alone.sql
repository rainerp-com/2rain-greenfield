-- PICK-1 (docs/execution/packets/PICK-1.md): a third answer to "why is stock corrected?".
--
-- A company is asked nothing, or a reason and what happened (0514, 0528). Between the two there is now: a reason, and
-- words only if somebody has any. The posting needs nothing new for it: a code is enough there, as where nothing is asked,
-- so the setting it reads stays `codeOnly` and the answer is a row of the company's own (0528), as every part has one.
-- Nobody is asked anything else by this change. It can be chosen only where the installer opened it by name (`reasonAlone`).
-- No table, role, permission or table grant. Three functions may be called, by the pages' login alone.

-- What a company answers now: 'told', 'reason' or 'nothing'. The row counts only while it is the newest word about the
-- question, so a switch by 0514's own function, in an older program, still takes it back; and only while it is open.
CREATE FUNCTION north_star_internal.stock_reason_answer_of(t uuid, e uuid, c uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN p.adjustment_reason_requirement='codeAndNarrative' THEN 'told'
      WHEN n.part='northstar.stock:part.correction_reason_alone' AND n.state='begun'
        AND 'reasonAlone'=ANY(north_star_internal.staff_open_change_kinds(t,e)) THEN 'reason' ELSE 'nothing' END
    FROM platform.inventory_posting_configurations p LEFT JOIN LATERAL (SELECT r.part,r.state FROM platform.part_rows r
      WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c) AND r.thing_id IS NULL
        AND r.part IN ('northstar.stock:part.correction_reason','northstar.stock:part.correction_reason_alone')
      ORDER BY r.change_no DESC LIMIT 1) n ON true
    WHERE (p.tenant_id,p.environment_id,p.legal_entity_id)=(t,e,c)
$$;
CREATE FUNCTION platform.stock_reason_answer(c uuid) RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.stock_reason_answer_of(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
    WHERE platform.stock_tracking_owner() OR EXISTS (
      SELECT FROM platform.current_policy_memberships m JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
      WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
        nullif(current_setting('north_star.principal_id',true),'')::uuid)
        AND m.revoked_at IS NULL AND ro.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=c))
$$;

-- What the settings page shows, as 0514 told it with two answers. One change may have written two rows at one moment: what
-- ended, and what began. The one that began says what is answered since.
CREATE FUNCTION platform.stock_reason_answers() RETURNS TABLE(company uuid, answer text, alone_open boolean, changes jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c.legal_entity_id,north_star_internal.stock_reason_answer_of(c.tenant_id,c.environment_id,c.legal_entity_id),
    north_star_internal.stock_part_open('reasonAlone'),
    CASE WHEN platform.stock_tracking_owner() THEN coalesce((SELECT jsonb_agg(jsonb_build_object('answer',h.answer,'by',h.name,'at',h.changed_at) ORDER BY h.change_no DESC)
      FROM (SELECT x.answer,x.changed_at,x.change_no,a.display_name AS name FROM (SELECT DISTINCT ON (s.changed_at) s.tenant_id,s.environment_id,s.principal_id,s.changed_at,s.change_no,
              CASE WHEN s.state<>'begun' THEN 'nothing' WHEN s.part='northstar.stock:part.correction_reason' THEN 'told' ELSE 'reason' END AS answer
            FROM platform.part_rows s WHERE (s.tenant_id,s.environment_id,s.company_id)=(c.tenant_id,c.environment_id,c.legal_entity_id) AND s.thing_id IS NULL
              AND s.part IN ('northstar.stock:part.correction_reason','northstar.stock:part.correction_reason_alone')
            ORDER BY s.changed_at,s.state='begun' DESC,s.change_no DESC) x
          LEFT JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(x.tenant_id,x.environment_id,x.principal_id)
        ORDER BY x.change_no DESC LIMIT 20) h),'[]') END
    FROM platform.inventory_posting_configurations c
    WHERE (c.tenant_id,c.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND (platform.stock_tracking_owner() OR north_star_internal.stock_part_person(c.legal_entity_id) IS NOT NULL)
$$;

-- The governed write of any of the three: true when it changed something. The owner's seat, the company, the live version
-- taken alone and the setting of the posting are `stock_reason_set`, as it stands; this adds the row of the third answer.
CREATE FUNCTION platform.stock_reason_choose(c uuid, wanted text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET lock_timeout='2s' AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  at timestamptz; changed boolean; alone boolean; BEGIN
  IF wanted IS NULL OR wanted NOT IN ('nothing','reason','told') THEN RAISE EXCEPTION 'stockReason.companyUnknown'; END IF;
  IF wanted='reason' AND NOT north_star_internal.stock_part_open('reasonAlone') THEN RAISE EXCEPTION 'stockReason.notOpen'; END IF;
  changed:=platform.stock_reason_set(c,wanted='told');
  SELECT r.part='northstar.stock:part.correction_reason_alone' AND r.state='begun',r.changed_at INTO alone,at FROM platform.part_rows r
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c) AND r.thing_id IS NULL
      AND r.part IN ('northstar.stock:part.correction_reason','northstar.stock:part.correction_reason_alone') ORDER BY r.change_no DESC LIMIT 1;
  IF coalesce(alone,false)=(wanted='reason') THEN RETURN changed; END IF;
  -- Beside what was ended a moment ago it has that moment: the two are one change.
  INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,door,principal_id,changed_at)
    VALUES(t,e,c,'northstar.stock:part.correction_reason_alone',NULL,CASE WHEN wanted='reason' THEN 'begun' ELSE 'ending' END,
      (clock_timestamp() AT TIME ZONE 'UTC')::date,'owner',nullif(current_setting('north_star.principal_id',true),'')::uuid,
      CASE WHEN changed THEN at ELSE clock_timestamp() END);
  RETURN true; END $$;

-- A company that is added begins as the first one is set that day (0502), this answer too. Its row says whose yes it was.
DO $do$ DECLARE said text; was constant text := $a$    ON CONFLICT (tenant_id, environment_id, legal_entity_id) DO NOTHING;
  RETURN FOUND; END $a$; becomes constant text := $b$    ON CONFLICT (tenant_id, environment_id, legal_entity_id) DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
  IF north_star_internal.stock_reason_answer_of(t, e, first.legal_entity_id) = 'reason' THEN
    INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,door,principal_id,changed_at)
      SELECT t,e,company,r.part,NULL,'begun',(clock_timestamp() AT TIME ZONE 'UTC')::date,'carried',r.principal_id,clock_timestamp()
        FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.company_id,r.part)=(t,e,first.legal_entity_id,
          'northstar.stock:part.correction_reason_alone') AND r.thing_id IS NULL ORDER BY r.change_no DESC LIMIT 1; END IF;
  RETURN true; END $b$; BEGIN
  said := pg_catalog.pg_get_functiondef('north_star_internal.company_stock_begin(uuid,uuid,uuid)'::regprocedure);
  IF length(said) - length(replace(said, was, '')) IS DISTINCT FROM length(was) THEN
    RAISE EXCEPTION 'PICK-1: company_stock_begin is not the text this change was written for'; END IF;
  EXECUTE replace(said, was, becomes); END $do$;

REVOKE ALL ON FUNCTION north_star_internal.stock_reason_answer_of(uuid,uuid,uuid),platform.stock_reason_answer(uuid),
  platform.stock_reason_answers(),platform.stock_reason_choose(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stock_reason_answer(uuid),platform.stock_reason_answers(),
  platform.stock_reason_choose(uuid,text) TO north_star_runtime;
