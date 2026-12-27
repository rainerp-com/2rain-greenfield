-- ROLE-SHARED-1: two ticks of a role of one company, and the one wall they go
-- through. A press on a record every company shares, or on the company itself,
-- stays denied to such a role unless its tick names that very door; then the
-- press names a company, and the tick must be held in that company. Asked here
-- again, in the transaction that writes. Neither tick grants an engine's right
-- (`bank_reconcile`, `recognition_run`): those would open far more than its door. The owner's yes of 26 December 2026:
-- a role may add customers and suppliers; a role may book the month's due costs
-- and prepare the bank match. Each is off until a company ticks it.
-- No table, and nothing granted to a database role but EXECUTE on two functions.

-- Whether the person of this request holds this tick in this live company.
-- Held in THAT company: a role held everywhere passes by its ordinary right.
-- Never an AI employee or a robot: a tick is for a person who presses.
CREATE FUNCTION north_star_internal.role_press_held(tick text,company uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  p uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; mark text; BEGIN
  mark:=CASE tick WHEN 'addParties' THEN 'adds_parties' WHEN 'prepareMonth' THEN 'prepares_month' END;
  IF mark IS NULL OR company IS NULL OR p IS NULL OR platform.is_ai_employee(t,e,p)
     OR EXISTS (SELECT FROM platform.standing_robots b WHERE (b.tenant_id,b.environment_id,b.principal_id)=(t,e,p)) THEN RETURN false; END IF;
  RETURN EXISTS (SELECT FROM platform.current_policy_memberships m
      JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
      JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
     WHERE (m.tenant_id,m.environment_id,m.principal_id)=(t,e,p) AND m.legal_entity_id=company
       AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
       AND (g.permission_id,g.resource_id)=('northstar.roles:permission.'||mark,'northstar.roles:scope.'||mark))
    AND north_star_internal.ledger_company_live(company,false) IS NOT NULL; END $$;

-- Whether that person gets through by the tick alone. Who holds the engine's
-- right in this company and reads every company's record got here before the
-- tick was there; nothing is narrowed for them.
CREATE FUNCTION north_star_internal.role_press_only(tick text,company uuid,permission text,resource text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT (north_star_internal.ledger_may(company,permission,resource) AND EXISTS (
      SELECT FROM platform.current_policy_memberships m
        JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
        JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
       WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),
           north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid)
         AND m.legal_entity_id IS NULL AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
         AND g.permission_id LIKE '%:permission.legal\_entity\_read' AND g.resource_id LIKE '%:entity.legal\_entity'))
    AND north_star_internal.role_press_held(tick,company)
$$;

-- The companies a person may press for under a tick, for the page that names
-- one before the yes: its id, code and name, and nothing else of it.
CREATE FUNCTION platform.role_press_companies(tick text) RETURNS TABLE (company uuid,code text,name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE master jsonb; BEGIN
  SELECT v INTO STRICT master FROM jsonb_array_elements(north_star_internal.ledger_release_storage()->'entities') v WHERE v ? 'legalEntityMaster';
  RETURN QUERY EXECUTE format('SELECT c.record_id,c.%I::text,c.%I::text FROM north_star_module.%I c
      WHERE c.tenant_id=$1 AND c.environment_id=$2 AND north_star_internal.role_press_held($3,c.record_id) ORDER BY 3,2,1',
    (SELECT x->>'physicalName' FROM jsonb_array_elements(master->'columns') x WHERE split_part(x->>'canonicalFieldId',':field.',2)='legal_entity_code'),
    (SELECT x->>'physicalName' FROM jsonb_array_elements(master->'columns') x WHERE split_part(x->>'canonicalFieldId',':field.',2)='legal_entity_name'),
    master->>'physicalTableName')
    USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),tick; END $$;

-- Whether a customer or supplier is this company's alone, so that a change of
-- it shows nowhere else. It is when no other company uses it, and this company
-- does: a record of its own names it, or a press of its own added it. One that
-- nobody uses yet may be meant for anybody. Used means: a record of a company,
-- or one that no company owns, names it or one of its addresses by a link or by
-- its stored id, in the archive too; an engine keeps something of it for a
-- company; a sign-in is linked to it; somebody pressed for it by a tick.
CREATE FUNCTION north_star_internal.party_of_one_company(party uuid,company uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  storage jsonb:=north_star_internal.ledger_release_storage(); ids uuid[]:=ARRAY[party]; more uuid[]; own text[]; one record;
  elsewhere boolean; ours boolean:=false; here boolean; BEGIN
  -- Its own roles and addresses are a part of it.
  SELECT coalesce(array_agg(r->>'sourceEntityId'),'{}') INTO own FROM jsonb_array_elements(storage->'relations') r
    WHERE r->>'ownership'='parentScopedChild' AND split_part(r->>'targetEntityId',':entity.',2)='party';
  FOR one IN SELECT n->>'physicalTableName' AS tab,r#>>'{relationColumn,physicalName}' AS col FROM jsonb_array_elements(storage->'relations') r
      JOIN jsonb_array_elements(storage->'entities') n ON n->>'entityId'=r->>'sourceEntityId'
      WHERE r->>'ownership'='parentScopedChild' AND split_part(r->>'targetEntityId',':entity.',2)='party' LOOP
    EXECUTE format('SELECT array_agg(record_id) FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3',one.tab,one.col)
      INTO more USING t,e,party;
    ids:=ids||coalesce(more,'{}'); END LOOP;
  -- Every column that can hold a record's id, as `namingColumns` of the merge.
  FOR one IN SELECT n->>'physicalTableName' AS tab,n ? 'legalEntity' AS owned,string_agg(CASE WHEN c.uuid
        THEN format('%I=ANY($3)',c.col) ELSE format('%I::text=ANY($4)',c.col) END,' OR ') AS names
      FROM jsonb_array_elements(storage->'entities') n CROSS JOIN LATERAL (
        SELECT x->>'physicalName' AS col,x->>'postgresqlType'='uuid' AS uuid FROM jsonb_array_elements(n->'columns') x
         WHERE x#>>'{fieldContract,fieldKind}'='textFieldType'
           AND coalesce(substring(x->>'postgresqlType' FROM '^varchar\((\d+)\)$')::integer,36)>=36
        UNION SELECT r#>>'{relationColumn,physicalName}',r#>>'{relationColumn,postgresqlType}'='uuid' FROM jsonb_array_elements(storage->'relations') r
         WHERE r->>'sourceEntityId'=n->>'entityId' AND (split_part(r->>'targetEntityId',':entity.',2)='party' OR r->>'targetEntityId'=ANY(own))) c
     WHERE n->>'entityId'<>ALL(own) GROUP BY n->>'entityId',n->>'physicalTableName',n ? 'legalEntity' LOOP
    EXECUTE format('SELECT coalesce(bool_or(%1$s),false),coalesce(bool_or(NOT (%1$s)),false) FROM north_star_module.%2$I
        WHERE tenant_id=$1 AND environment_id=$2 AND record_id<>ALL($3) AND $5 IS NOT NULL AND (%3$s)',
        CASE WHEN one.owned THEN 'legal_entity_id IS DISTINCT FROM $5' ELSE 'true' END,one.tab,one.names)
      INTO elsewhere,here USING t,e,ids,ids::text[],company;
    IF elsewhere THEN RETURN false; END IF;
    ours:=ours OR here; END LOOP;
  IF EXISTS (SELECT FROM (
        SELECT a.company_id AS c FROM platform.contact_accounts a WHERE (a.tenant_id,a.environment_id,a.contact_id)=(t,e,party)
        UNION ALL SELECT s.company_id FROM platform.signature_outcomes s WHERE (s.tenant_id,s.environment_id,s.contact_id)=(t,e,party)
        UNION ALL SELECT k.company_id FROM platform.connection_links k WHERE (k.tenant_id,k.environment_id,k.record_id)=(t,e,party)
        UNION ALL SELECT b.company_id FROM platform.billing_list_assignments b WHERE (b.tenant_id,b.environment_id,b.customer_id)=(t,e,party::text)
        UNION ALL SELECT x.company_id FROM platform.tax_customer_proofs x WHERE (x.tenant_id,x.environment_id,x.customer_id)=(t,e,party)
        UNION ALL SELECT s.company_id FROM platform.customer_statement_captures s WHERE (s.tenant_id,s.environment_id,s.party_id)=(t,e,party)
        UNION ALL SELECT m.company_id FROM platform.document_emails m WHERE (m.tenant_id,m.environment_id)=(t,e) AND party IN (m.counterparty_id,m.record_id)
        UNION ALL SELECT l.company_id FROM platform.communication_record_links l WHERE (l.tenant_id,l.environment_id,l.record_id)=(t,e,party)
        UNION ALL SELECT l.company_id FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.counterparty_party_id)=(t,e,party)) used
      WHERE used.c IS DISTINCT FROM company)
    OR EXISTS (SELECT FROM platform.staff_record_links l WHERE (l.tenant_id,l.environment_id,l.record_id)=(t,e,party) AND l.unlinked_at IS NULL)
    THEN RETURN false; END IF;
  SELECT coalesce(bool_or(i.policy_inputs#>>'{legalEntityId,value}'<>company::text),false),
      coalesce(bool_or(i.policy_inputs#>>'{legalEntityId,value}'=company::text AND split_part(d.action_id,':operation.',2)='party_create'),false)
    INTO elsewhere,here FROM platform.trust_business_change_documents d JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
    WHERE (d.tenant_id,d.environment_id,d.record_id)=(t,e,party::text) AND split_part(d.record_type,':entity.',2)='party'
      AND i.policy_inputs#>>'{legalEntityId,representation}'='VALUE';
  RETURN NOT elsewhere AND (ours OR here); END $$;

-- The fields of a contact this design uses as the address of its emails. Who
-- may send papers could else first change where they go. A role fills such a
-- field when it adds the contact, and never corrects it.
CREATE FUNCTION north_star_internal.party_email_fields() RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(array_agg(DISTINCT m->>'addressFieldId'),'{}') FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(coalesce(platform.document_app(p.tenant_id,p.environment_id,p.release_id)->'documentEmails','[]')) m
   WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) AND m ? 'addressFieldId'
$$;

-- The door itself: one write of a contact under the tick, in the transaction
-- that writes it. What it may touch stands here and nowhere else in the
-- database; the gateway refuses the same before, and the page asks for less.
-- One more address or role on a contact that stands there is a correction.
CREATE FUNCTION platform.role_party_press(company uuid,operation text,record uuid,party uuid,fields text[],kind text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  press text:=split_part(operation,':operation.',2); may text[]; storage jsonb; owner uuid; tab text; col text; ids text[]; more text[]; BEGIN
  PERFORM platform.lock_current_policy_epoch(t,e);
  IF NOT north_star_internal.role_press_held('addParties',company) THEN RAISE EXCEPTION 'rolePress.denied'; END IF;
  may:=CASE press WHEN 'party_create' THEN ARRAY['party_number','party_name','party_contact_summary']
    WHEN 'party_update' THEN ARRAY['party_name','party_contact_summary']
    WHEN 'party_role_create' THEN ARRAY['party_role_kind','party_role_status']
    WHEN 'party_address_create' THEN ARRAY['party_address_label','party_address_recipient','party_address_street','party_address_city',
      'party_address_region','party_address_postal_code','party_address_country']
    WHEN 'party_address_update' THEN ARRAY['party_address_label','party_address_recipient','party_address_street','party_address_city',
      'party_address_region','party_address_postal_code','party_address_country'] END;
  IF may IS NULL OR record IS NULL THEN RAISE EXCEPTION 'rolePress.denied'; END IF;
  IF EXISTS (SELECT FROM unnest(fields) f WHERE split_part(f,':field.',2)<>ALL(may)) THEN RAISE EXCEPTION 'rolePress.field'; END IF;
  -- A worker can be linked to a sign-in and a salesperson earns: not theirs to make.
  IF press='party_role_create' AND coalesce(split_part(kind,':option.',2),'') NOT IN ('customer','supplier') THEN RAISE EXCEPTION 'rolePress.kind'; END IF;
  IF press='party_update' AND fields && north_star_internal.party_email_fields() THEN RAISE EXCEPTION 'rolePress.email'; END IF;
  IF press='party_create' THEN RETURN; END IF;
  storage:=north_star_internal.ledger_release_storage();
  owner:=CASE press WHEN 'party_update' THEN record ELSE party END;
  IF press='party_address_update' THEN
    SELECT n->>'physicalTableName',r#>>'{relationColumn,physicalName}' INTO STRICT tab,col FROM jsonb_array_elements(storage->'relations') r
      JOIN jsonb_array_elements(storage->'entities') n ON n->>'entityId'=r->>'sourceEntityId' WHERE split_part(r->>'relationId',':relation.',2)='party_address_party';
    EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',col,tab) INTO owner USING t,e,record; END IF;
  IF owner IS NULL THEN RAISE EXCEPTION 'rolePress.denied'; END IF;
  -- The lock on which a merge meets every writer that stores an id as text
  -- (record-merge-lock.ts): another company's first order for this contact, or
  -- for one of its addresses, is either seen here or waits for this change.
  ids:=ARRAY[owner::text];
  FOR tab,col IN SELECT n->>'physicalTableName',r#>>'{relationColumn,physicalName}' FROM jsonb_array_elements(storage->'relations') r
      JOIN jsonb_array_elements(storage->'entities') n ON n->>'entityId'=r->>'sourceEntityId'
      WHERE r->>'ownership'='parentScopedChild' AND split_part(r->>'targetEntityId',':entity.',2)='party' LOOP
    EXECUTE format('SELECT array_agg(record_id::text) FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3',tab,col)
      INTO more USING t,e,owner;
    ids:=ids||coalesce(more,'{}'); END LOOP;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.record.merge:'||t::text||':'||e::text||':'||named.id,0))
    FROM (SELECT x AS id FROM unnest(ids) x ORDER BY x) named;
  SELECT n->>'physicalTableName' INTO STRICT tab FROM jsonb_array_elements(storage->'entities') n WHERE split_part(n->>'entityId',':entity.',2)='party';
  -- And the row, for whoever names it by a link. Held until the write commits.
  EXECUTE format('SELECT record_id FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL FOR NO KEY UPDATE',tab)
    INTO owner USING t,e,owner;
  IF owner IS NULL THEN RAISE EXCEPTION 'rolePress.denied'; END IF;
  IF NOT north_star_internal.party_of_one_company(owner,company) THEN RAISE EXCEPTION 'rolePress.usedElsewhere'; END IF; END $$;

-- For the page: the same question before the yes, answered to who may press.
-- `kept`: the fields it may not correct.
CREATE FUNCTION platform.role_party_correctable(company uuid,party uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN north_star_internal.role_press_held('addParties',company) AND north_star_internal.party_of_one_company(party,company)
    THEN jsonb_build_object('kept',to_jsonb(north_star_internal.party_email_fields())) END
$$;
REVOKE ALL ON FUNCTION north_star_internal.role_press_held(text,uuid),north_star_internal.role_press_only(text,uuid,text,text),
  north_star_internal.party_of_one_company(uuid,uuid),north_star_internal.party_email_fields(),platform.role_press_companies(text),platform.role_party_correctable(uuid,uuid),
  platform.role_party_press(uuid,text,uuid,uuid,text[],text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.role_press_companies(text),platform.role_party_correctable(uuid,uuid),
  platform.role_party_press(uuid,text,uuid,uuid,text[],text) TO north_star_runtime;

-- From 0199: a statement is started and matched under the tick too.
CREATE OR REPLACE FUNCTION north_star_internal.bank_apply_head(grant_key uuid, capability text, permission text, released uuid,
  expected_fence bigint, operation text, request_key uuid, channel text, policy_version text, input jsonb, keys text[],
  OUT company uuid, OUT invocation uuid, OUT locked text)
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE stored bigint; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object'
     OR (input->'arguments') - keys <> '{}' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, capability, released, expected_fence, operation,
    request_key, input, channel);
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(), released, expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked := platform.lock_current_policy_epoch(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id());
  IF NOT north_star_internal.ledger_may(company, permission, 'northstar.ledger:capability.bank')
     -- ROLE-SHARED-1: the tick opens these two steps and no other.
     AND NOT (capability IN ('northstar.ledger:capability.bank_statement', 'northstar.ledger:capability.bank_match')
       AND north_star_internal.role_press_held('prepareMonth', company))
    THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  stored := north_star_internal.ledger_company_live(company, true);
  IF stored IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN
    RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN
    RAISE EXCEPTION 'ledger.staleRevision'; END IF; END $$;

-- From 0204.
CREATE OR REPLACE FUNCTION platform.bank_apply_match(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; head record; r platform.bank_reconciliations; m jsonb; s platform.bank_statement_lines;
  l record; matched integer := 0; unmatched integer := 0; n integer; deposit_state text; released_entry uuid;
  reversal uuid; pair_entry uuid; ticked boolean; BEGIN
  SELECT * INTO head FROM north_star_internal.bank_apply_head(grant_key, 'northstar.ledger:capability.bank_match',
    'northstar.ledger:permission.bank_reconcile', released, expected_fence, operation, request_key, channel,
    policy_version, input, ARRAY['reconciliationId','reconciliationRevision','match','unmatch','bankAccountId','currency']);
  PERFORM north_star_internal.bank_known_entries(head.company, input->'arguments'->'match', 'bank.entryUnknown');
  args := north_star_internal.bank_resolve(head.company, input->'arguments', 'match');
  IF jsonb_typeof(coalesce(args->'match', '[]')) <> 'array' OR jsonb_typeof(coalesce(args->'unmatch', '[]')) <> 'array'
     OR jsonb_array_length(coalesce(args->'match', '[]')) + jsonb_array_length(coalesce(args->'unmatch', '[]'))
        NOT BETWEEN 1 AND 500
     OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(args->'match', '[]')) x WHERE jsonb_typeof(x) IS DISTINCT FROM 'object'
       OR x - 'statementLine' - 'entryId' - 'lineNumber' <> '{}'
       OR coalesce(x->>'statementLine', '') !~ '^[1-9][0-9]{0,8}$' OR jsonb_typeof(x->'statementLine') <> 'number'
       OR coalesce(x->>'lineNumber', '') !~ '^[1-9][0-9]{0,8}$' OR jsonb_typeof(x->'lineNumber') <> 'number'
       OR coalesce(x->>'entryId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(args->'unmatch', '[]')) x
       WHERE jsonb_typeof(x) <> 'number' OR x::text !~ '^[1-9][0-9]{0,8}$') THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  r := north_star_internal.bank_open_reconciliation(head.company, args);
  IF r.state <> 'open' THEN RAISE EXCEPTION 'bank.reconciliationLocked'; END IF;
  -- ROLE-SHARED-1: by the tick a person takes back only what they matched
  -- themselves, and never a line whose fee or interest is in the books.
  ticked := north_star_internal.role_press_only('prepareMonth', head.company,
    'northstar.ledger:permission.bank_reconcile', 'northstar.ledger:capability.bank');
  -- Every line is asked before the first one changes.
  SELECT min(x::text::integer) INTO n FROM jsonb_array_elements(coalesce(args->'unmatch', '[]')) x
    JOIN platform.bank_reconciliation_matches y ON (y.tenant_id, y.environment_id, y.reconciliation_id, y.statement_line)
      = (t, e, r.reconciliation_id, x::text::integer) AND y.live
    WHERE ticked AND (EXISTS (SELECT FROM platform.bank_line_posts p WHERE (p.tenant_id, p.environment_id, p.reconciliation_id,
          p.statement_line, p.entry_id) = (t, e, r.reconciliation_id, y.statement_line, y.entry_id) AND p.live)
      OR NOT EXISTS (SELECT FROM platform.bank_reconciliation_events v
        WHERE (v.tenant_id, v.environment_id, v.reconciliation_id, v.invocation_id, v.action) = (t, e, r.reconciliation_id, y.invocation_id, 'match')
          AND v.principal_id = nullif(current_setting('north_star.principal_id', true), '')::uuid));
  IF n IS NOT NULL THEN RAISE EXCEPTION 'bank.notYourMatch: %', n; END IF;
  FOR n IN SELECT x::text::integer FROM jsonb_array_elements(coalesce(args->'unmatch', '[]')) x LOOP
    UPDATE platform.bank_reconciliation_matches x SET live = false, unmatch_invocation_id = head.invocation
      WHERE (x.tenant_id, x.environment_id, x.reconciliation_id, x.statement_line) = (t, e, r.reconciliation_id, n) AND x.live
      RETURNING x.entry_id INTO released_entry;
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.notMatched: %', n; END IF;
    -- The line's posted fee or interest is reversed, never left behind (M1).
    IF EXISTS (SELECT FROM platform.bank_line_posts p
        WHERE (p.tenant_id, p.environment_id, p.reconciliation_id, p.statement_line, p.entry_id)
          = (t, e, r.reconciliation_id, n, released_entry) AND p.live) THEN
      IF reversal IS NOT NULL THEN RAISE EXCEPTION 'bank.onePostedLinePerStep'; END IF;
      reversal := north_star_internal.bank_reverse_post(released, r.company_id, released_entry, head.invocation); END IF;
    unmatched := unmatched + 1; END LOOP;
  FOR m IN SELECT x FROM jsonb_array_elements(coalesce(args->'match', '[]')) x LOOP
    SELECT * INTO s FROM platform.bank_statement_lines x
      WHERE (x.tenant_id, x.environment_id, x.reconciliation_id, x.line_number)
        = (t, e, r.reconciliation_id, (m->>'statementLine')::integer);
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.statementLineUnavailable: %', m->>'statementLine'; END IF;
    -- The journal line, in this reconciliation's company and on its account only.
    SELECT x.accounting_date, x.currency_code, CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END AS signed INTO l
      FROM platform.ledger_lines j JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
      WHERE (j.tenant_id, j.environment_id, j.entry_id, j.line_number) = (t, e, (m->>'entryId')::uuid, (m->>'lineNumber')::integer)
        AND (j.company_id, j.account_id) = (r.company_id, r.bank_account_id);
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.entryUnavailable'; END IF;
    -- A deposit's own row, shared with its void (FOR UPDATE there): a void and a
    -- match of the same deposit cannot both commit. A voided deposit's entries
    -- (the deposit and its mirror) are not matched while they net as of this
    -- statement's end (ACCOUNTING-WIRING-2, 1d: a deposit on this statement
    -- that is voided after its end is matched; its void is then the next
    -- period's open line). Review fix (ruling B i): a pair that nets is
    -- matched when this step matches both of its entries (the statement shows
    -- the deposit and its return); either alone is refused.
    deposit_state := NULL; pair_entry := NULL;
    SELECT x.state, CASE WHEN x.entry_id = (m->>'entryId')::uuid THEN x.void_entry_id ELSE x.entry_id END
      INTO deposit_state, pair_entry FROM platform.bank_deposits x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, r.company_id)
        AND (x.entry_id = (m->>'entryId')::uuid OR x.void_entry_id = (m->>'entryId')::uuid) FOR SHARE;
    IF deposit_state = 'voided'
       AND north_star_internal.bank_entry_netted_as_of(r.company_id, (m->>'entryId')::uuid, r.period_end)
       AND NOT EXISTS (SELECT FROM jsonb_array_elements(coalesce(args->'match', '[]')) y
         WHERE y->>'entryId' = pair_entry::text) THEN
      RAISE EXCEPTION 'bank.depositVoided'; END IF;
    -- A reversed statement-line post and its reversal net to zero.
    IF EXISTS (SELECT FROM platform.bank_line_posts p
        WHERE (p.tenant_id, p.environment_id, p.company_id) = (t, e, r.company_id) AND NOT p.live
          AND (m->>'entryId')::uuid IN (p.entry_id, p.reversal_entry_id)) THEN
      RAISE EXCEPTION 'bank.entryReversed'; END IF;
    IF l.currency_code <> r.currency_code THEN RAISE EXCEPTION 'bank.currencyMismatch'; END IF;
    IF l.accounting_date > r.period_end THEN RAISE EXCEPTION 'bank.entryAfterPeriod'; END IF;
    IF l.signed <> s.amount THEN RAISE EXCEPTION 'bank.amountMismatch: statement %, journal %', s.amount, l.signed; END IF;
    IF EXISTS (SELECT FROM platform.bank_reconciliation_matches x
        WHERE (x.tenant_id, x.environment_id, x.company_id, x.entry_id, x.entry_line)
          = (t, e, r.company_id, (m->>'entryId')::uuid, (m->>'lineNumber')::integer) AND x.live) THEN
      RAISE EXCEPTION 'bank.entryAlreadyMatched'; END IF;
    IF EXISTS (SELECT FROM platform.bank_reconciliation_matches x
        WHERE (x.tenant_id, x.environment_id, x.reconciliation_id, x.statement_line) = (t, e, r.reconciliation_id, s.line_number)
          AND x.live) THEN RAISE EXCEPTION 'bank.statementLineMatched: %', s.line_number; END IF;
    INSERT INTO platform.bank_reconciliation_matches (tenant_id, environment_id, company_id, reconciliation_id,
        statement_line, entry_id, entry_line, invocation_id)
      VALUES (t, e, r.company_id, r.reconciliation_id, s.line_number, (m->>'entryId')::uuid,
        (m->>'lineNumber')::integer, head.invocation);
    matched := matched + 1; END LOOP;
  UPDATE platform.bank_reconciliations x SET revision = x.revision + 1
    WHERE (x.tenant_id, x.environment_id, x.reconciliation_id) = (t, e, r.reconciliation_id);
  PERFORM north_star_internal.bank_event(r.company_id, r.reconciliation_id, 'match', NULL,
    jsonb_build_object('match', coalesce(args->'match', '[]'), 'unmatch', coalesce(args->'unmatch', '[]'))
      || CASE WHEN reversal IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reversalEntryId', reversal) END, head.invocation);
  RETURN north_star_internal.bank_textual(jsonb_build_object('invocationId', head.invocation, 'policyVersion', 'northstar.current-policy/' || head.locked,
    'revision', (input->>'expectedRevision')::bigint, 'changes', jsonb_build_array(jsonb_build_object('fact',
      'reconciliation', 'old', jsonb_build_object('revision', r.revision), 'new', jsonb_build_object(
        'revision', r.revision + 1, 'matched', matched, 'unmatched', unmatched)
        || CASE WHEN reversal IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('reversalEntryId', reversal) END)))); END $$;

-- From 0204.
CREATE OR REPLACE FUNCTION platform.bank_match_review(company uuid, released uuid, pinned_fence bigint, arguments jsonb)
RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb; r platform.bank_reconciliations; BEGIN
  IF NOT north_star_internal.bank_may_read(company, released, pinned_fence,
      'northstar.ledger:permission.bank_reconcile')
     -- ROLE-SHARED-1: who may match by the tick reads what can be matched.
     AND NOT (north_star_internal.role_press_held('prepareMonth', company) AND EXISTS (SELECT FROM platform.active_release_pointers p
       WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence))) THEN RETURN NULL; END IF;
  IF jsonb_typeof(arguments) IS DISTINCT FROM 'object'
     OR arguments - 'bankAccountId' - 'currency' - 'match' - 'unmatch' <> '{}'
     OR coalesce(jsonb_typeof(arguments->'match'), 'array') <> 'array' THEN RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  <<resolved>> BEGIN
    PERFORM north_star_internal.bank_known_entries(company, arguments->'match', 'bank.entryUnknown');
    args := north_star_internal.bank_resolve(company, arguments - 'unmatch', 'match');
    SELECT * INTO r FROM platform.bank_reconciliations x
      WHERE (x.tenant_id, x.environment_id, x.company_id, x.reconciliation_id::text, x.state)
        = (t, e, company, args->>'reconciliationId', 'open');
    IF NOT FOUND THEN RAISE EXCEPTION 'bank.reconciliationUnavailable'; END IF;
  EXCEPTION WHEN raise_exception THEN
    RETURN jsonb_build_object('refused', split_part(SQLERRM, ':', 1))
      || CASE WHEN position(':' IN SQLERRM) > 0
           THEN jsonb_build_object('detail', btrim(substr(SQLERRM, position(':' IN SQLERRM) + 1))) ELSE '{}' END; END resolved;
  RETURN jsonb_build_object('reconciliationId', r.reconciliation_id, 'revision', r.revision, 'currency', r.currency_code,
    'minorUnit', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = r.currency_code),
    'periodEnd', to_char(r.period_end, 'YYYY-MM-DD'),
    'lines', (WITH candidate AS (SELECT u.line_number AS statement_line,
          jsonb_build_object('entryNumber', o.entry_number, 'lineNumber', o.line_number,
            'date', to_char(o.accounting_date, 'YYYY-MM-DD'), 'amount', o.amount,
            'reference', north_star_internal.bank_entry_reference(r.company_id, o.entry_id),
            'returnedWith', d.pair_number) AS c,
          abs(o.accounting_date - u.statement_date) AS distance, o.entry_number AS number, o.line_number AS line
        FROM platform.bank_statement_lines u
        JOIN (SELECT b.entry_id, b.line_number, b.amount, b.entry_number, b.accounting_date
            FROM north_star_internal.bank_open_lines(r) b
          -- A voided deposit and its void that net as of the statement end
          -- are no open lines, but are matched together (ruling B i).
          UNION ALL SELECT j.entry_id, j.line_number, CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END,
              x.entry_number, x.accounting_date
            FROM platform.bank_deposits dd
            JOIN platform.ledger_lines j ON (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.currency_code)
                = (dd.tenant_id, dd.environment_id, dd.company_id, r.bank_account_id, r.currency_code)
              AND j.entry_id IN (dd.entry_id, dd.void_entry_id)
            JOIN platform.ledger_entries x ON (x.tenant_id, x.environment_id, x.entry_id) = (j.tenant_id, j.environment_id, j.entry_id)
            WHERE (dd.tenant_id, dd.environment_id, dd.company_id) = (t, e, r.company_id) AND dd.state = 'voided'
              AND x.accounting_date <= r.period_end
              AND north_star_internal.bank_entry_netted_as_of(r.company_id, j.entry_id, r.period_end)) o
          ON o.amount = u.amount
        -- A voided deposit's entry that nets as of the statement end, and the
        -- entry number of the other one (its pair): offered only when the
        -- statement also carries an unmatched line of the opposite amount (the
        -- bank shows the deposit and its return), to be matched together.
        LEFT JOIN LATERAL (SELECT v.entry_number AS pair_number FROM platform.bank_deposits x
            JOIN platform.ledger_entries v ON (v.tenant_id, v.environment_id, v.entry_id)
              = (x.tenant_id, x.environment_id, CASE WHEN x.entry_id = o.entry_id THEN x.void_entry_id ELSE x.entry_id END)
            WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, r.company_id) AND x.state = 'voided'
              AND o.entry_id IN (x.entry_id, x.void_entry_id)
              AND north_star_internal.bank_entry_netted_as_of(r.company_id, o.entry_id, r.period_end)) d ON true
        WHERE (u.tenant_id, u.environment_id, u.reconciliation_id) = (t, e, r.reconciliation_id)
          AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
            WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line) = (t, e, r.reconciliation_id, u.line_number)
              AND m.live)
          AND (d.pair_number IS NULL OR EXISTS (SELECT FROM platform.bank_statement_lines w
            WHERE (w.tenant_id, w.environment_id, w.reconciliation_id) = (t, e, r.reconciliation_id) AND w.amount = -u.amount
              AND NOT EXISTS (SELECT FROM platform.bank_reconciliation_matches m
                WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line) = (t, e, r.reconciliation_id, w.line_number)
                  AND m.live))))
      SELECT coalesce(jsonb_agg(jsonb_build_object('line', s.line_number,
        'date', to_char(s.statement_date, 'YYYY-MM-DD'), 'amount', s.amount, 'description', s.description,
        'match', (SELECT jsonb_build_object('entryNumber', x.entry_number, 'lineNumber', m.entry_line)
          FROM platform.bank_reconciliation_matches m JOIN platform.ledger_entries x
            ON (x.tenant_id, x.environment_id, x.entry_id) = (m.tenant_id, m.environment_id, m.entry_id)
          WHERE (m.tenant_id, m.environment_id, m.reconciliation_id, m.statement_line) = (t, e, r.reconciliation_id, s.line_number)
            AND m.live),
        'candidates', (SELECT coalesce(jsonb_agg(p.c ORDER BY p.distance, p.number, p.line), '[]')
          FROM (SELECT * FROM candidate q WHERE q.statement_line = s.line_number
            ORDER BY q.distance, q.number, q.line LIMIT 5) p),
        -- Review fix (L7): how many candidates there are, not only the 5 shown.
        'candidateCount', (SELECT count(*) FROM candidate q WHERE q.statement_line = s.line_number))
        ORDER BY s.line_number), '[]')
      FROM platform.bank_statement_lines s
      WHERE (s.tenant_id, s.environment_id, s.reconciliation_id) = (t, e, r.reconciliation_id)),
    'typed', (SELECT coalesce(jsonb_agg(jsonb_build_object('statementLine', x->'statementLine',
        'entry', (SELECT jsonb_build_object('entryNumber', v.entry_number, 'lineNumber', j.line_number,
            'date', to_char(v.accounting_date, 'YYYY-MM-DD'), 'amount', CASE j.side WHEN 'D' THEN j.amount ELSE -j.amount END,
            'reference', north_star_internal.bank_entry_reference(r.company_id, j.entry_id),
            -- A voided deposit's entry that nets: the entry number of its pair,
            -- which the same step must match (ruling B i).
            'returnedWith', (SELECT w.entry_number FROM platform.bank_deposits d
                JOIN platform.ledger_entries w ON (w.tenant_id, w.environment_id, w.entry_id)
                  = (d.tenant_id, d.environment_id, CASE WHEN d.entry_id = j.entry_id THEN d.void_entry_id ELSE d.entry_id END)
                WHERE (d.tenant_id, d.environment_id, d.company_id) = (t, e, r.company_id) AND d.state = 'voided'
                  AND j.entry_id IN (d.entry_id, d.void_entry_id)
                  AND north_star_internal.bank_entry_netted_as_of(r.company_id, j.entry_id, r.period_end)))
          FROM platform.ledger_lines j JOIN platform.ledger_entries v USING (tenant_id, environment_id, entry_id)
          WHERE (j.tenant_id, j.environment_id, j.company_id, j.account_id, j.entry_id::text, j.line_number::text)
            = (t, e, r.company_id, r.bank_account_id, x->>'entryId', x->>'lineNumber'))) ORDER BY n), '[]')
      FROM jsonb_array_elements(coalesce(args->'match', '[]')) WITH ORDINALITY AS y(x, n))); END $$;

-- What the tick may book: months of spread costs that are due, and nothing
-- else. Ending a cost early books months that are not due; a move of revenue is
-- not a cost. Either is refused by name, in the review and in the run.
CREATE FUNCTION north_star_internal.role_month_plan(company uuid,plan jsonb) RETURNS void
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT north_star_internal.role_press_only('prepareMonth',company,'northstar.ledger:permission.recognition_run','northstar.ledger:capability.books') THEN RETURN; END IF;
  IF plan ? 'ends' THEN RAISE EXCEPTION 'rolePress.costEnd'; END IF;
  IF EXISTS (SELECT FROM jsonb_array_elements(plan->'rows') r JOIN platform.ledger_recognition_schedule s
      ON (s.tenant_id,s.environment_id,s.schedule_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),(r->>'scheduleId')::uuid)
     WHERE NOT north_star_internal.ledger_recognition_is_cost(s.role_id)) THEN RAISE EXCEPTION 'rolePress.revenue'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.role_month_plan(uuid,jsonb) FROM PUBLIC;

-- 0152's access for one run of the due months: the engine's right, or the tick.
CREATE FUNCTION north_star_internal.ledger_month_access(company uuid,released uuid,expected_fence bigint,OUT policy_epoch text,OUT revision bigint)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE tenant uuid:=north_star_internal.trusted_tenant_id(); environment uuid:=north_star_internal.trusted_environment_id(); BEGIN
  PERFORM FROM platform.active_release_pointers p
    WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(tenant,environment,released,expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  policy_epoch:=platform.lock_current_policy_epoch(tenant,environment);
  IF NOT north_star_internal.ledger_may(company,'northstar.ledger:permission.recognition_run','northstar.ledger:capability.books')
     AND NOT north_star_internal.role_press_held('prepareMonth',company) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  revision:=north_star_internal.ledger_company_live(company,true);
  IF revision IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END $$;
REVOKE ALL ON FUNCTION north_star_internal.ledger_month_access(uuid,uuid,bigint) FROM PUBLIC;

-- From 0326.
CREATE OR REPLACE FUNCTION platform.ledger_apply_recognition_run(grant_key uuid, released uuid, expected_fence bigint,
  operation text, request_key uuid, channel text, policy_version text, input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  args jsonb := input->'arguments'; company uuid; day date; currency text; invocation uuid; locked text; stored bigint;
  plan jsonb; run uuid := gen_random_uuid(); entry uuid; map_version bigint; ends uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input - 'recordId' - 'expectedRevision' - 'arguments' <> '{}'
     OR coalesce(input->>'recordId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number'
     OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(args) IS DISTINCT FROM 'object' OR args - 'date' - 'currency' - 'digest' - 'ends' <> '{}'
     OR (args ? 'ends' AND coalesce(args->>'ends', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
     OR jsonb_typeof(args->'date') IS DISTINCT FROM 'string' OR jsonb_typeof(args->'currency') IS DISTINCT FROM 'string'
     OR coalesce(args->>'currency', '') !~ '^[A-Z]{3}$'
     OR jsonb_typeof(args->'digest') IS DISTINCT FROM 'string' OR coalesce(args->>'digest', '') !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  company := (input->>'recordId')::uuid;
  day := north_star_internal.ledger_civil_date(args->>'date');
  currency := args->>'currency';
  ends := (args->>'ends')::uuid;
  invocation := north_star_internal.ledger_consume_grant(grant_key, 'northstar.ledger:capability.ledger_recognition_run',
    released, expected_fence, operation, request_key, input, channel);
  SELECT a.policy_epoch, a.revision INTO locked, stored
    FROM north_star_internal.ledger_month_access(company, released, expected_fence) a;
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/' || locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  IF stored IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  IF day > north_star_internal.ledger_business_day(company, clock_timestamp()) THEN
    RAISE EXCEPTION 'recognition.futureDate'; END IF;
  -- The rest is booked on the day it is confirmed, never on a day of choice.
  IF ends IS NOT NULL AND day <> north_star_internal.ledger_business_day(company, clock_timestamp()) THEN
    RAISE EXCEPTION 'recognition.previewChanged'; END IF;
  -- Serialize runs, credit records and reversals of this company and
  -- currency: every row, in key order, before the due set is read again.
  PERFORM FROM platform.ledger_recognition_schedule s
    WHERE (s.tenant_id, s.environment_id, s.company_id, s.currency_code) = (t, e, company, currency)
    ORDER BY s.schedule_id FOR UPDATE;
  plan := north_star_internal.ledger_recognition_plan(company, currency, day, ends);
  PERFORM north_star_internal.role_month_plan(company, plan);
  IF plan->>'digest' IS DISTINCT FROM args->>'digest' THEN RAISE EXCEPTION 'recognition.previewChanged'; END IF;
  IF jsonb_array_length(plan->'rows') = 0 THEN RAISE EXCEPTION 'recognition.nothingDue'; END IF;
  IF plan->>'earlierOpen' IS NOT NULL THEN RAISE EXCEPTION 'recognition.earlierPeriodOpen: %', plan->>'earlierOpen'; END IF;
  SELECT m.version INTO map_version FROM platform.ledger_account_maps m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,company);
  entry := north_star_internal.ledger_write_entry(released, company, 'recognition',
    jsonb_build_object('instant', north_star_internal.ledger_recognition_instant(company, day)), currency,
    (SELECT jsonb_agg(jsonb_build_object('accountId', l->>'accountId', 'roleId', l->>'roleId', 'qualifier', NULL,
       'side', l->>'side', 'amount', l->>'amount') || CASE WHEN l ? 'costObject' THEN jsonb_build_object('costObject', l->'costObject')
       ELSE '{}'::jsonb END || CASE WHEN l ? 'dimensions' THEN jsonb_build_object('dimensions', l->'dimensions') ELSE '{}'::jsonb END ORDER BY n) FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l, n)),
    jsonb_build_object('sourceTypeId', 'northstar.ledger:source.recognition_run', 'recordId', run,
      'sourceHeaderRevision', 1, 'sourceLineSetVersion', 0, 'ruleId', CASE WHEN EXISTS (SELECT FROM jsonb_array_elements(plan->'legs') l
          WHERE north_star_internal.ledger_recognition_is_cost(l->>'roleId'))
        THEN 'northstar.ledger:rule.recognition_by_months' ELSE 'northstar.ledger:rule.recognition_by_days' END,
      'ruleVersion', 1, 'mapVersion', map_version, 'recognizedThrough', to_char(day, 'YYYY-MM-DD'),
      'reasonCode', CASE WHEN ends IS NULL THEN 'recognition.run' ELSE 'recognition.end' END), NULL);
  INSERT INTO platform.ledger_recognition_runs (tenant_id, environment_id, company_id, run_id, currency_code, action,
      run_date, entry_id, confirmed_digest, principal_id, invocation_id, ends_record_id)
    VALUES (t, e, company, run, currency, 'run', day, entry, plan->>'digest',
      nullif(current_setting('north_star.principal_id', true), '')::uuid, invocation, ends);
  -- Reductions first (restores, then new ones), so a recognition reads them.
  INSERT INTO platform.ledger_recognition_reductions (tenant_id, environment_id, company_id, schedule_id, credit_record_id,
      sequence, run_id, amount_minor, revenue_account_id)
    SELECT t, e, company, (r->>'scheduleId')::uuid, (r->>'creditId')::uuid, (r->>'sequence')::integer, run,
      CASE r->>'kind' WHEN 'reduce' THEN (r->>'amount')::bigint ELSE -(r->>'amount')::bigint END, (r->>'revenueAccountId')::uuid
    FROM jsonb_array_elements(plan->'rows') WITH ORDINALITY x(r, n) WHERE r->>'kind' IN ('restore','reduce') ORDER BY n;
  INSERT INTO platform.ledger_recognition_postings (tenant_id, environment_id, company_id, schedule_id, sequence, run_id,
      effect, revenue_account_id, amount_minor)
    SELECT t, e, company, (r->>'scheduleId')::uuid, (r->>'sequence')::integer, run,
      CASE r->>'kind' WHEN 'recognize' THEN 1 ELSE -1 END, (r->>'revenueAccountId')::uuid, (r->>'amount')::bigint
    FROM jsonb_array_elements(plan->'rows') WITH ORDINALITY x(r, n) WHERE r->>'kind' IN ('undo','recognize') ORDER BY n;
  RETURN jsonb_build_object('invocationId', invocation, 'policyVersion', 'northstar.current-policy/' || locked,
    'revision', stored, 'changes', jsonb_build_array(jsonb_build_object('fact', 'recognitionRun',
      'old', NULL, 'new', run::text))); END $$;

-- From 0294.
CREATE OR REPLACE FUNCTION platform.ledger_recognition_review(company uuid, released uuid, pinned_fence bigint, currency text, through date,
  ends uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); plan jsonb;
  revision bigint; today date; chosen text := currency; day date := through; latest platform.ledger_recognition_runs;
  spread jsonb := '{}'; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p
      WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence) = (t, e, released, pinned_fence)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  revision := north_star_internal.ledger_company_live(company, false);
  IF NOT (north_star_internal.ledger_may(company, 'northstar.ledger:permission.recognition_run', 'northstar.ledger:capability.books')
       OR north_star_internal.role_press_held('prepareMonth', company))
     OR revision IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  today := north_star_internal.ledger_business_day(company, clock_timestamp());
  IF ends IS NOT NULL THEN
    day := today;
    SELECT min(s.currency_code) INTO chosen FROM platform.ledger_recognition_schedule s
      WHERE (s.tenant_id, s.environment_id, s.company_id, s.record_id) = (t, e, company, ends)
        AND north_star_internal.ledger_recognition_is_cost(s.role_id);
    IF chosen IS NULL THEN RAISE EXCEPTION 'recognition.costEndUnavailable'; END IF; END IF;
  IF chosen IS NULL THEN
    SELECT min(s.currency_code) INTO chosen FROM (SELECT DISTINCT x.currency_code FROM platform.ledger_recognition_schedule x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company)) s
      WHERE EXISTS (SELECT FROM north_star_internal.ledger_recognition_due(company, s.currency_code, coalesce(day, today)));
    IF chosen IS NULL THEN SELECT min(x.currency_code) INTO chosen FROM platform.ledger_recognition_schedule x
      WHERE (x.tenant_id, x.environment_id, x.company_id) = (t, e, company); END IF;
    IF chosen IS NULL THEN RAISE EXCEPTION 'recognition.nothingScheduled'; END IF; END IF;
  IF day IS NULL THEN
    plan := north_star_internal.ledger_recognition_plan(company, chosen, today);
    -- The last day of the earliest open month with recognition due.
    day := CASE WHEN plan->>'earlierOpen' IS NULL THEN today ELSE
      north_star_internal.ledger_recognition_add_months(north_star_internal.ledger_civil_date(plan->>'earlierOpen')
        - (extract(day FROM north_star_internal.ledger_civil_date(plan->>'earlierOpen'))::integer - 1), 1) - 1 END; END IF;
  plan := north_star_internal.ledger_recognition_plan(company, chosen, day, ends);
  PERFORM north_star_internal.role_month_plan(company, plan);
  SELECT * INTO latest FROM platform.ledger_recognition_runs r
    WHERE (r.tenant_id, r.environment_id, r.company_id, r.action) = (t, e, company, 'run')
      AND NOT EXISTS (SELECT FROM platform.ledger_recognition_runs v
        WHERE (v.tenant_id, v.environment_id, v.company_id, v.reverses_run_id) = (r.tenant_id, r.environment_id, r.company_id, r.run_id))
    ORDER BY r.run_number DESC LIMIT 1;
  -- ROLE-SHARED-1: by the tick no figure of revenue, of the run before neither.
  IF north_star_internal.role_press_only('prepareMonth', company, 'northstar.ledger:permission.recognition_run', 'northstar.ledger:capability.books')
     AND EXISTS (SELECT FROM platform.ledger_lines l JOIN platform.ledger_core_roles c ON c.role_id = l.role_id
       WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, latest.entry_id) AND c.role_class = 'income') THEN latest := NULL; END IF;
  IF EXISTS (SELECT FROM platform.ledger_recognition_schedule s WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company)
      AND north_star_internal.ledger_recognition_is_cost(s.role_id)) THEN
    spread := jsonb_build_object(
      'minorUnit', (SELECT c.minor_unit FROM platform.ledger_currencies c WHERE c.currency_code = chosen),
      'costs', (SELECT coalesce(jsonb_agg(jsonb_build_object('number', north_star_internal.ledger_recognition_bill_number(s.record_id),
          'month', to_char(s.period_month, 'YYYY-MM'), 'period', s.period_index, 'of', s.period_count, 'amount', r->>'amount')
          ORDER BY north_star_internal.ledger_recognition_bill_number(s.record_id), s.record_id, s.period_index, s.line_id), '[]')
        FROM jsonb_array_elements(plan->'rows') r
        JOIN platform.ledger_recognition_schedule s ON (s.tenant_id, s.environment_id, s.schedule_id) = (t, e, (r->>'scheduleId')::uuid)
        WHERE north_star_internal.ledger_recognition_is_cost(s.role_id)),
      'spreads', (SELECT coalesce(jsonb_agg(jsonb_build_object('recordId', b.record_id, 'currency', b.currency_code,
          'number', north_star_internal.ledger_recognition_bill_number(b.record_id), 'months', b.months, 'last', b.last,
          'minorUnit', b.minor_unit, 'amount', b.amount::text) ORDER BY b.last, b.record_id), '[]')
        FROM (SELECT s.record_id, s.entity_id, s.currency_code, c.minor_unit, count(DISTINCT s.period_month) AS months,
            to_char(max(s.period_month), 'YYYY-MM') AS last, sum(s.amount_minor)::bigint AS amount
          FROM platform.ledger_recognition_schedule s JOIN platform.ledger_currencies c USING (currency_code)
          WHERE (s.tenant_id, s.environment_id, s.company_id) = (t, e, company) AND s.amount_minor > 0
            AND north_star_internal.ledger_recognition_is_cost(s.role_id)
            AND north_star_internal.ledger_recognition_void_day(t, e, s.entity_id, s.record_id) IS NULL
            AND coalesce((SELECT sum(p.effect) FROM platform.ledger_recognition_postings p
              WHERE (p.tenant_id, p.environment_id, p.schedule_id) = (t, e, s.schedule_id)), 0) = 0
          GROUP BY s.record_id, s.entity_id, s.currency_code, c.minor_unit) b)); END IF;
  RETURN plan || spread || jsonb_build_object('revision', revision, 'today', to_char(today, 'YYYY-MM-DD'),
    'latestRun', CASE WHEN latest.run_id IS NULL THEN NULL ELSE jsonb_build_object('runId', latest.run_id,
      'date', to_char(latest.run_date, 'YYYY-MM-DD'), 'currency', latest.currency_code,
      'ended', (SELECT north_star_internal.ledger_recognition_bill_number(s.record_id) FROM platform.ledger_recognition_schedule s
        WHERE (s.tenant_id, s.environment_id, s.company_id, s.record_id) = (t, e, company, latest.ends_record_id) LIMIT 1),
      'legs', (SELECT coalesce(jsonb_agg(jsonb_build_object('code', a.account_code, 'label', a.label, 'side', l.side,
        'amount', l.amount::text) ORDER BY l.line_number), '[]') FROM platform.ledger_lines l
        JOIN platform.ledger_accounts a ON (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (l.tenant_id, l.environment_id, l.company_id, l.account_id)
        WHERE (l.tenant_id, l.environment_id, l.company_id, l.entry_id) = (t, e, company, latest.entry_id))) END,
    'legs', (SELECT coalesce(jsonb_agg(l || jsonb_build_object('code', a.account_code,
      'label', a.label) ORDER BY n), '[]') FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l, n)
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,company,(l->>'accountId')::uuid))); END $$;

-- From 0301, with the two ticks.
CREATE OR REPLACE FUNCTION north_star_internal.staff_choice_grants(definition jsonb,role jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH ticks AS (
    SELECT coalesce(role->'choices','[]'::jsonb) AS t
     WHERE jsonb_typeof(role->'applicationPermissions')='array' AND jsonb_typeof(role->'choices')='array'
  ), active AS (
    SELECT n->>'entityId' AS id FROM jsonb_array_elements(coalesce(definition->'entities','[]')) n
     WHERE n->>'lifecycle' IS DISTINCT FROM 'retired'
  ), read AS (
    SELECT DISTINCT p #>> '{resource,targetId}' AS id FROM jsonb_array_elements(coalesce(definition->'permissions','[]')) p
      JOIN active ON active.id=p #>> '{resource,targetId}'
     WHERE p->>'action'='read' AND p->>'lifecycle' IS DISTINCT FROM 'retired'
       AND role->'applicationPermissions' ? (p->>'permissionId')
  ), opened AS (
    SELECT id,north_star_internal.staff_record_mark(id) AS mark FROM active CROSS JOIN ticks
     WHERE t ? north_star_internal.staff_record_tick(id)
  ), pairs(permission,resource) AS (
    SELECT mark,id FROM opened
    UNION SELECT 'northstar.roles:permission.stock_cost_unseen','northstar.roles:scope.stock-cost' FROM ticks WHERE t ? 'takeStock'
    -- ROLE-SHARED-1: a role that may not see contacts whole adds none.
    UNION SELECT 'northstar.roles:permission.adds_parties','northstar.roles:scope.adds_parties' FROM ticks WHERE t ? 'addParties' AND t ? 'customers'
    UNION SELECT 'northstar.roles:permission.prepares_month','northstar.roles:scope.prepares_month' FROM ticks WHERE t ? 'prepareMonth'
    UNION SELECT 'northstar.documents:permission.'||action,'northstar.documents:resource.attachments'
      FROM ticks CROSS JOIN (VALUES ('openFiles','view'),('openFiles','download'),('addFiles','upload')) d(tick,action) WHERE t ? tick
    UNION SELECT replace(read.id,':entity.',':permission.document_attach_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'addFiles'
    UNION SELECT g.permission,g.resource FROM ticks CROSS JOIN LATERAL north_star_internal.staff_report_grants(definition,
        ARRAY(SELECT id FROM read UNION SELECT id FROM opened),
        ARRAY(SELECT split_part(id,':entity.',1)||':field.'||field FROM opened CROSS JOIN unnest(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']) field
          WHERE field LIKE split_part(id,':entity.',2)||'\_%'),false) g WHERE t ? 'reportFigures'
      -- Of a type opened by a tick alone, only the fields the tick shows.
      AND (g.resource NOT LIKE '%:field.%' OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(definition->'fields','[]')) f
          JOIN read ON read.id=f #>> '{entity,targetId}' WHERE f->>'fieldId'=g.resource)
        OR split_part(g.resource,':field.',2)=ANY(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C"),'[]'::jsonb) FROM pairs
$$;

-- From 0352.
CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps')),
      ('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps')),
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices')),
      -- ROLE-SHARED-1: each of the two waits for a yes of its own beside it.
      ('rolePartiesAdd',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "addParties")')),
      ('roleMonthPrepare',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "prepareMonth")'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set. CLOCK-FIX-1: nor a credit for
    -- corrected time, which only "Correct time" writes. SMALL-GAPS-275: nor the list of what is
    -- ready to bill. START-UNDO-1: nor a button that undoes a press.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || exists(@.mark) || exists(@.moments)
        || @.kind == "unusedTime" || @.kind == "correctedTime"
        || @.kind == "ready" || @.kind == "takeBack")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && @.maximumLifetimeHours > 24)')
$$;
