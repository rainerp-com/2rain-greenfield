-- STANDING-YES-1, slice 3: goods that move, slips and drafts of bills by a standing yes
-- (docs/execution/packets/STANDING-YES-1-kernel.md). Three things change in what stood before, each at one
-- place of its text: who answers for a stock document that nobody pressed, which rights count under such a yes,
-- and that a movement of stock says in which transaction it was written. A person's posting takes the same way
-- as before and leaves the same rows.

-- Which rows of the kernel this very transaction wrote. Never by xmin: that misses what is written under a savepoint.
ALTER TABLE platform.inventory_movement_facts ADD COLUMN written_xact xid8 NOT NULL DEFAULT pg_current_xact_id();
CREATE INDEX inventory_movement_facts_written ON platform.inventory_movement_facts (written_xact);
-- Empty, `human_id` means what it always meant: this person said yes. Filled, nobody did: the act stands on this
-- use of a standing yes, and `human_id` is the owner who answers for it.
ALTER TABLE platform.inventory_document_grants ADD COLUMN standing_ask uuid;
-- Under which lease a proposal was taken, for the check at the commit; the lease itself ends with the count.
ALTER TABLE platform.standing_yes_asks ADD COLUMN used_lease uuid;

-- The right, under a standing yes: in the signed list, for a read or for this very act, and the holder has it in
-- this company today. Nobody else gets anything from it.
CREATE FUNCTION north_star_internal.standing_may(company uuid, permission text, resource text, actor uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(current_setting('north_star.standing_work',true),'') LIKE 'ask:%' AND EXISTS (
    SELECT FROM north_star_internal.standing_open_here(false) a
      JOIN platform.standing_yes_asks q ON (q.tenant_id,q.environment_id,q.authority_id,q.proposal_id)
        =(a.tenant_id,a.environment_id,a.authority_id,north_star_internal.standing_ask_named(current_setting('north_star.standing_work',true)))
      CROSS JOIN jsonb_array_elements(a.allowed) x
     WHERE a.asker IS NOT NULL AND a.company_id=company AND a.robot_principal_id=coalesce(actor,a.robot_principal_id)
       AND (x->>'permission',x->>'resource')=(standing_may.permission,standing_may.resource)
       AND (x->>'operation' IS NULL OR x->>'operation'=a.act OR q.pairs IS NULL OR q.pairs @> jsonb_build_array(jsonb_build_object('operation',x->>'operation')))
       AND EXISTS (SELECT FROM north_star_internal.standing_live_grants(a.tenant_id,a.environment_id,a.holder_principal_id,company,standing_may.permission,standing_may.resource))) $$;
-- The same where some roles are left out: the holder has it by another one.
CREATE FUNCTION north_star_internal.standing_may_but(company uuid, permission text, resource text, actor uuid, excluded jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.standing_may(company,permission,resource,actor) AND EXISTS (SELECT FROM north_star_internal.standing_open_here(false) a,
      LATERAL north_star_internal.standing_live_grants(a.tenant_id,a.environment_id,a.holder_principal_id,standing_may_but.company,standing_may_but.permission,standing_may_but.resource) h
      WHERE NOT (coalesce(excluded,'[]') ? h.role_key)) $$;
-- The same for the pages' own questions, under such a lease.
CREATE FUNCTION platform.standing_ask_may(company uuid, permission text, resource text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ SELECT coalesce(north_star_internal.standing_may(company,permission,resource),false) $$;
-- The same for what asks only that somebody works in this company.
CREATE FUNCTION north_star_internal.standing_works_in(company uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(current_setting('north_star.standing_work',true),'') LIKE 'ask:%'
    AND EXISTS (SELECT FROM north_star_internal.standing_open_here(false) a WHERE a.asker IS NOT NULL AND a.company_id=company) $$;
-- The companies of whoever answers, and whether they hold a right in another one than that of the yes.
CREATE FUNCTION north_star_internal.standing_holds_in(company uuid, permission text, resource text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(current_setting('north_star.standing_work',true),'') LIKE 'ask:%' AND EXISTS (
    SELECT FROM north_star_internal.standing_open_here(false) a WHERE a.asker IS NOT NULL
      AND EXISTS (SELECT FROM north_star_internal.standing_live_grants(a.tenant_id,a.environment_id,a.holder_principal_id,company,standing_holds_in.permission,standing_holds_in.resource))) $$;
CREATE FUNCTION north_star_internal.standing_companies() RETURNS SETOF uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT m.legal_entity_id FROM north_star_internal.standing_open_here(false) a
    JOIN platform.current_policy_memberships m ON (m.tenant_id,m.environment_id,m.principal_id)=(a.tenant_id,a.environment_id,a.holder_principal_id)
   WHERE coalesce(current_setting('north_star.standing_work',true),'') LIKE 'ask:%' AND a.asker IS NOT NULL
     AND m.revoked_at IS NULL AND m.legal_entity_id IS NOT NULL $$;

-- Who answers for an invocation, at the commit: whoever said yes for somebody else; else the person who did it;
-- else, and only for the use of a standing yes that this very transaction took, the owner who signed it, with the
-- lease of that use. That it was counted as well is asked by `standing_yes_kept`.
CREATE FUNCTION north_star_internal.invocation_answers(i platform.trust_action_invocations) RETURNS TABLE (person uuid, ask uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(i.approving_human_id,CASE WHEN i.execution_principal_kind='HUMAN' THEN i.execution_principal_id END),NULL::uuid
   WHERE i.approving_human_id IS NOT NULL OR i.execution_principal_kind='HUMAN'
  UNION ALL
  SELECT a.holder_principal_id,q.used_lease FROM platform.standing_authorities a
    JOIN platform.standing_yes_asks q USING (tenant_id,environment_id,authority_id)
    JOIN platform.workflow_proposals p USING (tenant_id,environment_id,proposal_id)
   WHERE i.approving_human_id IS NULL AND i.execution_principal_kind='AUTOMATION'
     AND (a.tenant_id,a.environment_id,a.authority_id,a.robot_principal_id,a.holder_principal_id)=(i.tenant_id,i.environment_id,i.delegation_id,i.execution_principal_id,i.delegating_principal_id)
     AND a.asker IS NOT NULL AND p.taken_xid=pg_current_xact_id() AND q.used_lease IS NOT NULL
     AND q.pairs @> jsonb_build_array(jsonb_build_object('operation',i.action_id)) $$;

-- A grant names a robot in one case: under the lease that its own standing yes has now. It is read without a
-- lock: the grant is written on a connection of its own while the act may hold that row.
CREATE FUNCTION north_star_internal.standing_grant_of_an_ask() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.standing_yes_asks q JOIN platform.standing_authorities a USING (tenant_id,environment_id,authority_id)
      WHERE (q.tenant_id,q.environment_id,q.lease_token,q.state)=(NEW.tenant_id,NEW.environment_id,NEW.standing_ask,'leased') AND q.lease_until>clock_timestamp()
        AND (a.robot_principal_id,a.holder_principal_id,a.state)=(NEW.principal_id,NEW.human_id,'live') AND a.asker IS NOT NULL
        AND a.company_id::text=coalesce(to_jsonb(NEW)->>'company_id',a.company_id::text)
        AND a.allowed @> jsonb_build_array(jsonb_build_object('operation',NEW.operation_id)))
    THEN RAISE EXCEPTION 'standing.notAPerson'; END IF;
  RETURN NEW; END $$;
DROP TRIGGER standing_never_a_person ON platform.inventory_document_grants;
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id, human_id ON platform.inventory_document_grants
  FOR EACH ROW WHEN (NEW.standing_ask IS NULL) EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id', 'human_id');
CREATE TRIGGER standing_grant_of_an_ask BEFORE INSERT ON platform.inventory_document_grants
  FOR EACH ROW WHEN (NEW.standing_ask IS NOT NULL) EXECUTE FUNCTION north_star_internal.standing_grant_of_an_ask();
CREATE FUNCTION platform.inventory_attest_document(g uuid,t uuid,e uuid,p uuid,h uuid,r uuid,f bigint,op text,c uuid,entity text,record uuid,
  revision bigint,digest text,ch text,image jsonb,ask uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO platform.inventory_document_grants(grant_id,tenant_id,environment_id,principal_id,human_id,release_id,fence,
    operation_id,company_id,source_entity_id,source_record_id,source_revision,line_digest,channel,reviewed,standing_ask)
    VALUES(g,t,e,p,h,r,f,op,c,entity,record,revision,digest,ch,image,ask) ON CONFLICT(grant_id) DO NOTHING $$;

DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- `take` keeps under which lease it took the proposal.
    ('platform.standing_yes_take(uuid,text,text)', 'UPDATE platform.standing_yes_asks q SET stood=before,pairs=', 'UPDATE platform.standing_yes_asks q SET used_lease=q.lease_token,stood=before,pairs='),
    -- The one place at the commit of a stock document.
    ('north_star_internal.inventory_document_receipt()', 'AND i.channel=NEW.channel AND NEW.human_id=coalesce(i.approving_human_id,
      CASE WHEN i.execution_principal_kind=''HUMAN'' THEN i.execution_principal_id END)', 'AND i.channel=NEW.channel AND EXISTS (SELECT FROM north_star_internal.invocation_answers(i) w
      WHERE (w.person,w.ask) IS NOT DISTINCT FROM (NEW.human_id,NEW.standing_ask))'),
    -- The rights: each gets the one arm more, and no other word.
    ('north_star_internal.ledger_may(uuid,text,text)', 'SELECT company IS NOT NULL AND EXISTS (SELECT FROM platform.current_policy_memberships m', 'SELECT north_star_internal.standing_may(company,permission,resource) OR company IS NOT NULL AND EXISTS (SELECT FROM platform.current_policy_memberships m'),
    ('north_star_internal.stock_read_held(uuid,jsonb,text)', 'SELECT EXISTS (SELECT FROM platform.current_policy_memberships member', 'SELECT north_star_internal.standing_may(c,need->>''permissionId'',need->>''resourceId'') OR EXISTS (SELECT FROM platform.current_policy_memberships member'),
    ('north_star_internal.inventory_valued_route_reads(text,uuid,uuid)', 'jsonb_array_elements(route->''reads'') need WHERE NOT EXISTS (', 'jsonb_array_elements(route->''reads'') need WHERE NOT north_star_internal.standing_may(c,need->>''permissionId'',need->>''resourceId'') AND NOT EXISTS ('),
    ('platform.business_calendar_read(uuid)', 'IF company IS NULL OR NOT EXISTS (', 'IF company IS NULL OR NOT north_star_internal.standing_works_in(company) AND NOT EXISTS ('),
    ('north_star_internal.booking_require_permission(uuid,uuid,uuid,uuid,text,text,jsonb)', 'BEGIN
  IF NOT EXISTS (', 'BEGIN
  IF NOT north_star_internal.standing_may_but(company,permission,resource,actor,excluded_roles) AND NOT EXISTS ('),
    ('north_star_internal.time_holds(uuid,uuid,uuid,uuid,text,text,jsonb)', 'SELECT permission IS NOT NULL AND EXISTS (', 'SELECT permission IS NOT NULL AND north_star_internal.standing_may_but(company,permission,resource,actor,excluded_roles) OR permission IS NOT NULL AND EXISTS ('),
    ('platform.docgen_target_permitted(uuid,text,text)', 'SELECT EXISTS (', 'SELECT north_star_internal.standing_may(company,permission,resource) OR EXISTS ('),
    -- What things cost is asked in every company where somebody works: under a standing yes, where its owner does.
    ('north_star_internal.stock_cost_right(uuid,uuid)', 'AND m.revoked_at IS NULL AND m.legal_entity_id IS NOT NULL)', 'AND m.revoked_at IS NULL AND m.legal_entity_id IS NOT NULL
      UNION SELECT north_star_internal.standing_companies())'),
    ('north_star_internal.stock_cost_right(uuid,uuid)', 'NOT north_star_internal.ledger_may(o.id,n.permission,n.resource)', 'NOT (north_star_internal.ledger_may(o.id,n.permission,n.resource) OR o.id<>c AND north_star_internal.standing_holds_in(o.id,n.permission,n.resource))')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'standing yes: % no longer asks what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace)
      AND (p.proname IN ('standing_may','standing_may_but','standing_ask_may','standing_works_in','standing_holds_in','standing_companies','invocation_answers','standing_grant_of_an_ask')
        OR p.proname='inventory_attest_document' AND p.pronargs=16) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.inventory_attest_document(uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,text,uuid,bigint,text,text,jsonb,uuid) TO north_star_approval_issuer;
GRANT EXECUTE ON FUNCTION platform.standing_ask_may(uuid,text,text) TO north_star_runtime;

INSERT INTO north_star_internal.erasing_columns (schema_name,table_name,column_name,answer)
  VALUES ('platform','standing_yes_asks','used_lease','none'),('platform','inventory_document_grants','standing_ask','none');
