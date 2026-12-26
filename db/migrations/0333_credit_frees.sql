-- CREDIT-FREES-1: a credit that takes back the whole of a billed line may say that the
-- work on it is billed again. It then sets the mark a void sets (released_at, 0082), so
-- every button and engine finds the work unbilled. Nothing here writes to the books.
-- No role, permission, account or table grant. Provisional number.
CREATE TABLE platform.open_item_freed_lines (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  -- The bill line that was set free, its bill, and the credit that said so.
  line_id uuid NOT NULL, item_id uuid NOT NULL, credit_id uuid NOT NULL,
  company_id uuid NOT NULL,
  -- Every issued credit that made the line whole, this one included: without
  -- any one of them the line is billed again as it was.
  credits uuid[] NOT NULL CHECK (credit_id = ANY (credits)),
  -- Live lines on the same work that stood beside it then (a later share is refused, a
  -- correction of the hours is not): they are no second bill of it.
  beside uuid[] NOT NULL,
  recorded_by uuid NOT NULL, recorded_by_name text,
  freed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- The company's own day, or without its calendar the UTC day.
  recorded_on date NOT NULL, own_day boolean NOT NULL,
  invocation_id uuid NOT NULL,
  -- Set once, when one of its credits is void: the line is billed again.
  taken_back_at timestamptz, taken_back_xact xid8,
  CHECK ((taken_back_at IS NULL) = (taken_back_xact IS NULL)),
  PRIMARY KEY (tenant_id,environment_id,line_id,credit_id),
  FOREIGN KEY (tenant_id,environment_id,line_id)
    REFERENCES platform.open_item_supplied_lines (tenant_id,environment_id,line_id),
  FOREIGN KEY (tenant_id,environment_id,invocation_id)
    REFERENCES platform.trust_action_invocations (tenant_id,environment_id,invocation_id)
    DEFERRABLE INITIALLY DEFERRED
);
CREATE UNIQUE INDEX open_item_freed_lines_live ON platform.open_item_freed_lines
  (tenant_id,environment_id,line_id) WHERE taken_back_at IS NULL;
CREATE INDEX open_item_freed_lines_credits ON platform.open_item_freed_lines USING gin (credits);
CREATE INDEX open_item_freed_lines_item ON platform.open_item_freed_lines (tenant_id,environment_id,item_id);
ALTER TABLE platform.open_item_freed_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.open_item_freed_lines FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped_open_item_freed_lines ON platform.open_item_freed_lines USING (
  tenant_id = nullif(current_setting('north_star.tenant_id',true),'')::uuid AND
  environment_id = nullif(current_setting('north_star.environment_id',true),'')::uuid);
-- No table grant to anyone: only the functions below touch it.
REVOKE ALL ON platform.open_item_freed_lines FROM PUBLIC;
CREATE FUNCTION north_star_internal.open_item_freed_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND OLD.taken_back_at IS NULL AND NEW.taken_back_xact = pg_current_xact_id()
     AND to_jsonb(NEW) - 'taken_back_at' - 'taken_back_xact' = to_jsonb(OLD) - 'taken_back_at' - 'taken_back_xact' THEN
    RETURN NEW; END IF;
  RAISE EXCEPTION 'openItem.freedImmutable'; END $$;
CREATE TRIGGER open_item_freed_lines_forward BEFORE UPDATE OR DELETE ON platform.open_item_freed_lines
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.open_item_freed_forward();
CREATE TRIGGER open_item_freed_lines_no_truncate BEFORE TRUNCATE ON platform.open_item_freed_lines
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.open_item_freed_forward();
-- 0245's rule for whoever is recorded as the person: never a robot.
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF recorded_by ON platform.open_item_freed_lines
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('recorded_by');

-- 0280's text whole; only the last condition is longer: a released line comes back in the
-- transaction that took it back above, and in no other way.
CREATE OR REPLACE FUNCTION north_star_internal.open_item_supplied_forward() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'UPDATE' AND NEW.earned_through IS NOT DISTINCT FROM OLD.earned_through
     AND NEW.consume_once = OLD.consume_once AND NEW.header_fence = OLD.header_fence
     AND NEW.hold IS NOT DISTINCT FROM OLD.hold AND NEW.declaration_digest IS NOT DISTINCT FROM OLD.declaration_digest
     AND NEW.quantity_line_id IS NOT DISTINCT FROM OLD.quantity_line_id
     AND NEW.origin_line_id IS NOT DISTINCT FROM OLD.origin_line_id
     AND NEW.quantity IS NOT DISTINCT FROM OLD.quantity AND NEW.amount_minor IS NOT DISTINCT FROM OLD.amount_minor
     AND (NEW.share_line_id, NEW.share_from, NEW.share_percent, NEW.share_agreed_minor, NEW.share_minor, NEW.share_deposit_agreed_minor, NEW.share_deposit_minor)
       IS NOT DISTINCT FROM (OLD.share_line_id, OLD.share_from, OLD.share_percent, OLD.share_agreed_minor, OLD.share_minor, OLD.share_deposit_agreed_minor, OLD.share_deposit_minor)
     AND (NEW.tenant_id, NEW.environment_id, NEW.legal_entity_id, NEW.item_id, NEW.line_id, NEW.line_revision,
          NEW.counterparty_id, NEW.currency, NEW.supplier, NEW.supply_key, NEW.sources, NEW.use_fences, NEW.invocation_id,
          NEW.supplied_at)
       = (OLD.tenant_id, OLD.environment_id, OLD.legal_entity_id, OLD.item_id, OLD.line_id, OLD.line_revision,
          OLD.counterparty_id, OLD.currency, OLD.supplier, OLD.supply_key, OLD.sources, OLD.use_fences, OLD.invocation_id,
          OLD.supplied_at)
     AND (OLD.issued_at IS NULL OR NEW.issued_at = OLD.issued_at)
     AND (OLD.released_at IS NULL OR NEW.released_at = OLD.released_at
       OR (NEW.released_at IS NULL AND OLD.issued_at IS NOT NULL AND EXISTS (SELECT FROM platform.open_item_freed_lines f
         WHERE (f.tenant_id, f.environment_id, f.line_id) = (OLD.tenant_id, OLD.environment_id, OLD.line_id)
           AND f.taken_back_xact = pg_current_xact_id()))) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'openItem.suppliedImmutable'; END $$;

-- The document type of an operation that issues or voids, with its release's storage.
CREATE FUNCTION north_star_internal.open_item_note_of(released uuid,operation text)
RETURNS TABLE (note jsonb,storage jsonb)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(op#>'{openItem,issue,item}',op#>'{openItem,item}'),
      north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target')
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op
    WHERE op->>'operationId' = operation $$;

-- The bill lines a credit names, by its own live lines.
CREATE FUNCTION north_star_internal.open_item_credit_named(released uuid,operation text,credit uuid) RETURNS uuid[]
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE n record; own jsonb; named uuid[]; BEGIN
  SELECT * INTO n FROM north_star_internal.open_item_note_of(released,operation);
  IF n.note IS NULL OR NOT n.note ? 'credits' THEN RETURN '{}'; END IF;
  own := north_star_internal.open_item_credit_names(n.storage,n.note#>>'{lines,entityId}');
  EXECUTE format('SELECT array_agg(DISTINCT l.%I) FROM north_star_module.%I l
      WHERE (l.tenant_id,l.environment_id,l.%I)=($1,$2,$3) AND l.archived_at IS NULL',
    own#>>ARRAY['at',n.note#>>'{credits,lineRelationId}'],own->>'table',own#>>ARRAY['at',n.note#>>'{lines,relationId}'])
    INTO named USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),credit;
  RETURN coalesce(named,'{}'); END $$;

-- The billed lines that this credit, with the issued credits before it, takes back whole:
-- a live claim, named by a line that a person wrote. A line made by the button for time
-- not used or corrected (it is supplied itself) says what is due again without this; goods
-- that are all back leave nothing to bill.
CREATE FUNCTION north_star_internal.open_item_credit_whole(note jsonb,storage jsonb,credit uuid)
RETURNS TABLE (line_id uuid,item_id uuid,company uuid,credits uuid[],earlier numeric)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  own jsonb; billed jsonb; one jsonb; head jsonb; line jsonb; named uuid[]; mine jsonb; found jsonb; taken jsonb := '[]'; BEGIN
  IF note IS NULL OR NOT note ? 'credits' THEN RETURN; END IF;
  own := north_star_internal.open_item_credit_names(storage,note#>>'{lines,entityId}');
  EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''credit'',$3,''line'',l.%1$I,''amount'',l.%2$I)),''[]''),
        array_agg(l.%1$I) FILTER (WHERE NOT EXISTS (SELECT FROM platform.open_item_supplied_lines m
          WHERE (m.tenant_id,m.environment_id,m.line_id)=($1,$2,l.record_id) AND m.released_at IS NULL))
      FROM north_star_module.%3$I l WHERE (l.tenant_id,l.environment_id,l.%4$I)=($1,$2,$3) AND l.archived_at IS NULL',
    own#>>ARRAY['at',note#>>'{credits,lineRelationId}'],own#>>ARRAY['at',note#>>'{lines,amountFieldId}'],
    own->>'table',own#>>ARRAY['at',note#>>'{lines,relationId}']) INTO mine,named USING t,e,credit;
  IF named IS NULL THEN RETURN; END IF;
  taken := mine;
  FOR one IN SELECT c FROM jsonb_array_elements(note#>'{credits,creditors}') c LOOP
    head := north_star_internal.open_item_credit_names(storage,one->>'entityId');
    line := north_star_internal.open_item_credit_names(storage,one#>>'{lines,entityId}');
    EXECUTE format('SELECT coalesce(jsonb_agg(jsonb_build_object(''credit'',h.record_id,''line'',l.%I,''amount'',l.%I)),''[]'')
        FROM north_star_module.%I h JOIN north_star_module.%I l
          ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)
        WHERE (h.tenant_id,h.environment_id)=($1,$2) AND l.%I = ANY ($4) AND h.record_id <> $3
          AND h.archived_at IS NULL AND l.archived_at IS NULL AND h.%I = ANY ($5)',
      line#>>ARRAY['at',one->>'lineRelationId'],line#>>ARRAY['at',one#>>'{lines,amountFieldId}'],
      head->>'table',line->>'table',line#>>ARRAY['at',one#>>'{lines,relationId}'],
      line#>>ARRAY['at',one->>'lineRelationId'],head#>>ARRAY['at',one->>'stateFieldId'])
      INTO found USING t,e,credit,named,ARRAY(SELECT jsonb_array_elements_text(one->'live'));
    taken := taken || found; END LOOP;
  billed := north_star_internal.open_item_credit_names(storage,note#>>'{credits,invoice,lines,entityId}');
  RETURN QUERY EXECUTE format('SELECT s.line_id,s.item_id,s.legal_entity_id,k.credits,k.earlier
      FROM platform.open_item_supplied_lines s
      JOIN north_star_module.%I b ON (b.tenant_id,b.environment_id,b.record_id)=(s.tenant_id,s.environment_id,s.line_id)
      CROSS JOIN LATERAL (SELECT sum((x->>''amount'')::numeric) AS amount,array_agg(DISTINCT (x->>''credit'')::uuid) AS credits,
          coalesce(sum((x->>''amount'')::numeric) FILTER (WHERE (x->>''credit'')::uuid<>$5),0) AS earlier
        FROM jsonb_array_elements($4) x WHERE (x->>''line'')::uuid=s.line_id) k
      WHERE (s.tenant_id,s.environment_id)=($1,$2) AND s.line_id=ANY($3) AND s.issued_at IS NOT NULL AND s.released_at IS NULL
        AND b.%I>0 AND k.amount>=b.%2$I
        AND (s.quantity_line_id IS NULL
          OR (SELECT o.quantity_out FROM north_star_internal.stock_line_out(s.legal_entity_id,ARRAY[s.quantity_line_id]) o)>0)
      ORDER BY 1',billed->>'table',billed#>>ARRAY['at',note#>>'{credits,invoice,lines,amountFieldId}'])
    USING t,e,named,taken,credit; END $$;

-- What the question before the Issue is about: which lines, and what earlier credits took of them.
CREATE FUNCTION platform.open_item_credit_due(released uuid,operation text,record uuid,company uuid)
RETURNS TABLE (line_id uuid,item_id uuid,earlier numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT w.line_id,w.item_id,w.earlier FROM north_star_internal.open_item_note_of(released,operation) n
    CROSS JOIN LATERAL north_star_internal.open_item_credit_whole(n.note,n.storage,record) w
    WHERE w.company = open_item_credit_due.company $$;

-- The days a charge of a rate rule is for, as `coverSpans` reads them: time stored without
-- its days counts for every day up to its end.
CREATE FUNCTION north_star_internal.billing_days_kind(occurrence text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT substring(occurrence FROM '^\["(?:pct","\[\\")?(time|fee)\\?"') $$;
CREATE FUNCTION north_star_internal.billing_line_days(l platform.billing_charge_lines) RETURNS tstzmultirange
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN l.covers IS NOT NULL THEN (SELECT range_agg(tstzrange((c->>0)::timestamptz,(c->>1)::timestamptz)) FROM jsonb_array_elements(l.covers) c)
    WHEN north_star_internal.billing_days_kind(l.occurrence)='time' THEN tstzmultirange(tstzrange(NULL,l.period_end))
    ELSE tstzmultirange(tstzrange(l.period_start,l.period_end)) END $$;

-- Whether the design this press drafted by still bills this part of this price rule. A version
-- that is stored and no longer bound to an invoice bills nothing.
CREATE FUNCTION north_star_internal.billing_part_drafted(released uuid,plan text,part text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.surface-manifest')->'billingPlans') p
      CROSS JOIN LATERAL jsonb_array_elements(p->'components') k
    WHERE p->>'id'=plan AND p#>'{bindings,drafts}' IS NOT NULL AND k->>'id'=part) $$;

-- Every other live line, on a draft or issued, whenever it was supplied, that bills the work
-- this line billed. A charge of a rate rule: the same record and days, by the same part of the
-- rule or by another rule; also by another part, or on the record's lines (or the record of the
-- line), where the design that drafted it no longer bills the part itself: a new version of the
-- rule, or a rule that moved. Clocked time: a shared entry. Goods: the same slip line, or the same
-- order line while it has less out than was billed. All else: the same record line.
-- A credit made by a button bills nothing.
CREATE FUNCTION north_star_internal.open_item_same_work(line uuid) RETURNS TABLE (line_id uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH s AS (SELECT * FROM platform.open_item_supplied_lines o WHERE (o.tenant_id,o.environment_id,o.line_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),line)),
  charge AS (SELECT cs.service_entity,cs.service_record,cs.plan_id,cs.plan_digest,l.component_id,l.occurrence,
      north_star_internal.billing_line_days(l) AS days,s.sources,s.tenant_id,s.environment_id,s.legal_entity_id FROM s
      JOIN platform.billing_charge_lines l USING (tenant_id,environment_id,line_id)
      JOIN platform.billing_charge_sets cs USING (tenant_id,environment_id,charge_set_id)),
  -- The live charges for the same days: of the record, of its lines (their sources name it), and
  -- of the record a line belongs to.
  met AS (SELECT n.line_id,cs.plan_id=c.plan_id AS rule,l.component_id=c.component_id AS part,cs.plan_digest=c.plan_digest AS version,
        o.here,(l.occurrence LIKE '["pct"%')=(c.occurrence LIKE '["pct"%') AS alike,cs.invocation_id
      FROM charge c CROSS JOIN LATERAL (
        SELECT a.charge_set_id,true AS here FROM platform.billing_charge_sets a
          WHERE (a.tenant_id,a.environment_id,a.legal_entity_id,a.service_entity,a.service_record)
            =(c.tenant_id,c.environment_id,c.legal_entity_id,c.service_entity,c.service_record)
        UNION SELECT a.charge_set_id,false FROM jsonb_array_elements(c.sources) x
          JOIN platform.billing_charge_sets a ON (a.tenant_id,a.environment_id,a.legal_entity_id,a.service_entity,a.service_record)
            =(c.tenant_id,c.environment_id,c.legal_entity_id,x->>'entityId',(x->>'recordId')::uuid)
          WHERE a.service_record<>c.service_record
        UNION SELECT a.charge_set_id,false FROM platform.open_item_supplied_lines u
          JOIN platform.billing_charge_lines b ON (b.tenant_id,b.environment_id,b.line_id)=(u.tenant_id,u.environment_id,u.line_id)
          JOIN platform.billing_charge_sets a ON (a.tenant_id,a.environment_id,a.charge_set_id)=(b.tenant_id,b.environment_id,b.charge_set_id)
          WHERE u.released_at IS NULL AND u.sources @> jsonb_build_array(jsonb_build_object('recordId',c.service_record::text))
            AND (u.tenant_id,u.environment_id,u.legal_entity_id)=(c.tenant_id,c.environment_id,c.legal_entity_id)
            AND a.service_record<>c.service_record) o
      JOIN platform.billing_charge_sets cs ON (cs.tenant_id,cs.environment_id,cs.charge_set_id)=(c.tenant_id,c.environment_id,o.charge_set_id)
      JOIN platform.billing_charge_lines l ON (l.tenant_id,l.environment_id,l.charge_set_id)=(cs.tenant_id,cs.environment_id,cs.charge_set_id)
      JOIN platform.open_item_supplied_lines n ON (n.tenant_id,n.environment_id,n.line_id)=(l.tenant_id,l.environment_id,l.line_id)
      WHERE n.released_at IS NULL AND n.line_id<>line
        -- A reading or a fee for a hand-over is for no days: its own key says which one it is.
        AND CASE WHEN num_nulls(north_star_internal.billing_days_kind(c.occurrence),north_star_internal.billing_days_kind(l.occurrence))=0 THEN north_star_internal.billing_line_days(l) && c.days
          ELSE l.occurrence=c.occurrence END),
  -- A design is read once for all it drafted, and only where the names do not tell.
  replaced AS MATERIALIZED (SELECT i.release_id FROM platform.trust_action_invocations i JOIN charge c
        ON (i.tenant_id,i.environment_id)=(c.tenant_id,c.environment_id)
      WHERE i.invocation_id IN (SELECT m.invocation_id FROM met m WHERE m.alike AND NOT (m.rule AND (m.part OR m.version)) AND (m.rule OR NOT m.here))
      GROUP BY i.release_id,c.plan_id,c.component_id
      HAVING NOT north_star_internal.billing_part_drafted(i.release_id,c.plan_id,c.component_id))
  SELECT m.line_id FROM met m WHERE CASE WHEN m.rule AND m.part THEN true
      WHEN m.rule AND m.version OR NOT m.alike THEN false
      WHEN m.here AND NOT m.rule THEN true
      ELSE EXISTS (SELECT FROM platform.trust_action_invocations i JOIN replaced r USING (release_id)
        WHERE (i.tenant_id,i.environment_id,i.invocation_id)
          =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),m.invocation_id)) END
  UNION
  -- Found record by record through the indexes on sources and origins (0159, 0262), never
  -- by looking through all that was ever billed.
  SELECT n.line_id FROM s CROSS JOIN LATERAL jsonb_array_elements(s.sources) x
    CROSS JOIN LATERAL (
      SELECT a.* FROM platform.open_item_supplied_lines a WHERE a.released_at IS NULL
        AND a.sources @> jsonb_build_array(jsonb_build_object('recordId',x->>'recordId'))
      UNION ALL SELECT a.* FROM platform.open_item_supplied_lines a WHERE a.released_at IS NULL
        AND a.sources @> jsonb_build_array(jsonb_build_object('recordId',s.origin_line_id::text)) AND s.origin_line_id IS NOT NULL
      UNION ALL SELECT a.* FROM platform.open_item_supplied_lines a WHERE a.released_at IS NULL
        AND (a.tenant_id,a.environment_id,a.legal_entity_id)=(s.tenant_id,s.environment_id,s.legal_entity_id)
        AND a.origin_line_id IN ((x->>'recordId')::uuid,s.origin_line_id)) n
    WHERE NOT EXISTS (SELECT FROM charge) AND n.line_id<>line
      AND (n.tenant_id,n.environment_id,n.legal_entity_id)=(s.tenant_id,s.environment_id,s.legal_entity_id)
      AND left(n.supply_key,11)<>'["$unused",' AND left(n.supply_key,13)<>'["$timeback",'
      AND CASE WHEN s.quantity_line_id IS NOT NULL THEN
          n.quantity_line_id=s.quantity_line_id
          OR (n.quantity_line_id IS NULL AND n.sources @> jsonb_build_array(jsonb_build_object('recordId',s.origin_line_id::text)))
          OR (n.origin_line_id=s.origin_line_id AND s.quantity>(SELECT o.quantity_out
            FROM north_star_internal.stock_line_out(s.legal_entity_id,ARRAY[s.quantity_line_id]) o))
        ELSE n.origin_line_id::text=x->>'recordId'
          OR EXISTS (SELECT FROM jsonb_array_elements(n.sources) y WHERE y->>'recordId'=x->>'recordId'
            AND CASE WHEN x ? 'entries' OR y ? 'entries' THEN x ? 'entries' AND y ? 'entries'
              AND EXISTS (SELECT FROM jsonb_object_keys(x->'entries') k WHERE y->'entries' ? k) ELSE true END) END $$;

-- The locks of both presses, in the order every press that bills takes them. First the
-- coverage rows Generate holds: the record's own, then its units by ID.
CREATE FUNCTION platform.open_item_credit_coverage(released uuid,operation text,record uuid,company uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); named uuid[]; BEGIN
  named := north_star_internal.open_item_credit_named(released,operation,record);
  PERFORM FROM platform.billing_service_coverage c
    JOIN (SELECT x->>'recordId' AS id,bool_or(cs.service_record::text=x->>'recordId' AND jsonb_array_length(s.sources)>1) AS unit
        FROM platform.open_item_supplied_lines s
        JOIN platform.billing_charge_lines l USING (tenant_id,environment_id,line_id)
        JOIN platform.billing_charge_sets cs USING (tenant_id,environment_id,charge_set_id)
        CROSS JOIN LATERAL jsonb_array_elements(s.sources) x
        WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.line_id=ANY(named) GROUP BY 1) r ON r.id=c.service_record::text
    WHERE (c.tenant_id,c.environment_id,c.legal_entity_id)=(t,e,company)
    ORDER BY r.unit,c.service_record,c.plan_id COLLATE "C" FOR UPDATE OF c; END $$;
-- Last, after every document row: the origin keys (0262), all of them in one order.
CREATE FUNCTION platform.open_item_credit_origins(released uuid,operation text,record uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); named uuid[]; BEGIN
  named := north_star_internal.open_item_credit_named(released,operation,record);
  PERFORM north_star_internal.open_item_lock_origins(ARRAY(
    SELECT s.origin_line_id::text FROM platform.open_item_supplied_lines s
      WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.line_id=ANY(named)
    UNION SELECT x->>'recordId' FROM platform.open_item_supplied_lines s,jsonb_array_elements(s.sources) x
      WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.line_id=ANY(named))); END $$;

-- The answer at a credit, in the issue confirmed in THIS transaction. The lines it takes
-- back whole are exactly those the person was shown, whatever was answered: a part that
-- became the whole in between was never asked about.
CREATE FUNCTION platform.open_item_credit_free(grant_key uuid,record uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; n record; shown uuid[]; whole uuid[]; company_day date; person text; company uuid; freed integer; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_issue'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  -- A step of another press or an older client says nothing: the lines stay billed.
  IF g.input#>'{arguments,dueLines}' IS NULL THEN RETURN 0; END IF;
  SELECT * INTO n FROM north_star_internal.open_item_note_of(g.release_id,g.operation_id);
  shown := ARRAY(SELECT x::uuid FROM jsonb_array_elements_text(g.input#>'{arguments,dueLines}') x ORDER BY 1);
  SELECT coalesce(array_agg(w.line_id ORDER BY w.line_id),'{}'),min(w.company::text)::uuid INTO whole,company
    FROM north_star_internal.open_item_credit_whole(n.note,n.storage,record) w;
  IF whole <> shown THEN RAISE EXCEPTION 'openItem.creditDueChanged'; END IF;
  IF g.input#>>'{arguments,again}' IS DISTINCT FROM 'bill' THEN RETURN 0; END IF;
  IF cardinality(whole) = 0 THEN RAISE EXCEPTION 'openItem.creditDueChanged'; END IF;
  SELECT a.display_name INTO person FROM platform.staff_accounts a WHERE (a.tenant_id,a.environment_id,a.principal_id)=(t,e,g.human_id);
  company_day := north_star_internal.open_item_send_today(t,e,company);
  INSERT INTO platform.open_item_freed_lines
    (tenant_id,environment_id,line_id,item_id,credit_id,company_id,credits,beside,recorded_by,recorded_by_name,recorded_on,own_day,invocation_id)
    SELECT t,e,w.line_id,w.item_id,record,w.company,w.credits,ARRAY(SELECT b.line_id FROM north_star_internal.open_item_same_work(w.line_id) b
          WHERE b.line_id<>ALL(whole)),g.human_id,person,
        coalesce(company_day,(clock_timestamp() AT TIME ZONE 'UTC')::date),company_day IS NOT NULL,g.invocation_id
      FROM north_star_internal.open_item_credit_whole(n.note,n.storage,record) w;
  UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
    WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.line_id=ANY(whole) AND s.issued_at IS NOT NULL AND s.released_at IS NULL;
  GET DIAGNOSTICS freed = ROW_COUNT;
  IF freed <> cardinality(whole) THEN RAISE EXCEPTION 'openItem.creditDueChanged'; END IF;
  RETURN freed; END $$;

-- What bills the work of the lines this credit set free, whichever way it came to: billed
-- again, or taken back by another void. "gone": on a draft that somebody removed, or a
-- removed line of one, which the next press would clear away. Read, never locked.
CREATE FUNCTION north_star_internal.open_item_freed_billed(note jsonb,storage jsonb,credit uuid)
RETURNS TABLE (line_id uuid,item_id uuid,issued boolean,gone boolean)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  head jsonb; line jsonb; one record; BEGIN
  IF note IS NULL OR NOT note ? 'credits' THEN RETURN; END IF;
  head := north_star_internal.open_item_credit_names(storage,note#>>'{credits,invoice,entityId}');
  line := north_star_internal.open_item_credit_names(storage,note#>>'{credits,invoice,lines,entityId}');
  FOR one IN SELECT DISTINCT n.line_id,n.item_id,n.issued_at IS NOT NULL AS stands
      FROM platform.open_item_freed_lines f CROSS JOIN LATERAL north_star_internal.open_item_same_work(f.line_id) w
      JOIN platform.open_item_supplied_lines n ON (n.tenant_id,n.environment_id,n.line_id)=(f.tenant_id,f.environment_id,w.line_id)
      WHERE (f.tenant_id,f.environment_id)=(t,e) AND f.taken_back_at IS NULL AND f.credits @> ARRAY[credit]
        AND w.line_id<>ALL(f.beside) ORDER BY 1 LOOP
    line_id := one.line_id; item_id := one.item_id; issued := one.stands; gone := false;
    -- A line that this type of bill does not hold stands: nothing is judged by a guess.
    IF NOT one.stands THEN
      EXECUTE format('SELECT h.archived_at IS NOT NULL OR l.archived_at IS NOT NULL FROM north_star_module.%I h JOIN north_star_module.%I l
          ON (h.tenant_id,h.environment_id,h.record_id)=(l.tenant_id,l.environment_id,l.%I)
          WHERE (l.tenant_id,l.environment_id,l.record_id)=($1,$2,$3)',
        head->>'table',line->>'table',line#>>ARRAY['at',note#>>'{credits,invoice,lines,relationId}'])
        INTO gone USING t,e,one.line_id;
      gone := coalesce(gone,false); END IF;
    RETURN NEXT; END LOOP; END $$;

-- Asked before the void of a credit locks those drafts, and again behind the origin keys.
CREATE FUNCTION platform.open_item_credit_billed_since(released uuid,operation text,record uuid,company uuid)
RETURNS TABLE (line_id uuid,item_id uuid,issued boolean,gone boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT b.* FROM north_star_internal.open_item_note_of(released,operation) n
    CROSS JOIN LATERAL north_star_internal.open_item_freed_billed(n.note,n.storage,record) b
    WHERE EXISTS (SELECT FROM platform.open_item_freed_lines f WHERE (f.tenant_id,f.environment_id,f.company_id)
      =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),open_item_credit_billed_since.company)
        AND f.taken_back_at IS NULL AND f.credits @> ARRAY[record]) ORDER BY 1 $$;

-- In the void confirmed in THIS transaction: what the credit set free is billed as it was.
CREATE FUNCTION platform.open_item_credit_take_back(grant_key uuid,record uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  g platform.open_item_approval_grants; n record; freed uuid[]; drafted uuid[]; back integer; BEGIN
  SELECT * INTO g FROM platform.open_item_approval_grants a WHERE (a.tenant_id,a.environment_id,a.grant_id)=(t,e,grant_key);
  IF NOT FOUND OR g.consumed_xact IS DISTINCT FROM pg_current_xact_id()
     OR g.capability_id <> 'northstar.openitem:capability.open_item_void'
     OR g.input->>'recordId' IS DISTINCT FROM record::text THEN RAISE EXCEPTION 'openItem.supplyUnbound'; END IF;
  freed := ARRAY(SELECT f.line_id FROM platform.open_item_freed_lines f
    WHERE (f.tenant_id,f.environment_id)=(t,e) AND f.taken_back_at IS NULL AND f.credits @> ARRAY[record] ORDER BY 1);
  IF cardinality(freed) = 0 THEN RETURN 0; END IF;
  SELECT * INTO n FROM north_star_internal.open_item_note_of(g.release_id,g.operation_id);
  SELECT array_agg(b.line_id) FILTER (WHERE b.gone),count(*) FILTER (WHERE NOT b.gone) INTO drafted,back
    FROM north_star_internal.open_item_freed_billed(n.note,n.storage,record) b;
  IF back > 0 THEN RAISE EXCEPTION 'openItem.creditVoidBilledAgain'; END IF;
  UPDATE platform.open_item_supplied_lines s SET released_at = clock_timestamp()
    WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.line_id=ANY(drafted) AND s.issued_at IS NULL AND s.released_at IS NULL;
  UPDATE platform.open_item_freed_lines f SET taken_back_at = clock_timestamp(),taken_back_xact = pg_current_xact_id()
    WHERE (f.tenant_id,f.environment_id)=(t,e) AND f.taken_back_at IS NULL AND f.line_id=ANY(freed);
  <<claim>> BEGIN
    UPDATE platform.open_item_supplied_lines s SET released_at = NULL
      WHERE (s.tenant_id,s.environment_id)=(t,e) AND s.line_id=ANY(freed) AND s.released_at IS NOT NULL;
    GET DIAGNOSTICS back = ROW_COUNT;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'openItem.creditVoidBilledAgain'; END;
  IF back <> cardinality(freed) THEN RAISE EXCEPTION 'openItem.creditVoidBilledAgain'; END IF;
  RETURN back; END $$;

-- A press on clocked time that read the time as free while a void took it back: its key
-- names the entries of that press, so no index stops it. The lock is the record's (0262).
CREATE FUNCTION north_star_internal.open_item_time_taken_back() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.open_item_supplied_lines s
      JOIN platform.open_item_freed_lines f USING (tenant_id,environment_id,line_id)
      CROSS JOIN LATERAL jsonb_array_elements(s.sources) x CROSS JOIN LATERAL jsonb_array_elements(NEW.sources) y
      WHERE (s.tenant_id,s.environment_id,s.legal_entity_id)=(NEW.tenant_id,NEW.environment_id,NEW.legal_entity_id)
        AND s.sources @> jsonb_build_array(jsonb_build_object('recordId',NEW.sources->0->>'recordId'))
        AND s.released_at IS NULL AND s.line_id<>NEW.line_id AND f.taken_back_at IS NOT NULL
        AND x->>'recordId'=y->>'recordId' AND x ? 'entries' AND y ? 'entries' AND NOT y ? 'corrects'
        AND EXISTS (SELECT FROM jsonb_object_keys(x->'entries') k WHERE y->'entries' ? k)) THEN
    RAISE EXCEPTION 'openItem.supplyDuplicate'; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER open_item_time_taken_back AFTER INSERT ON platform.open_item_supplied_lines
  FOR EACH ROW WHEN (NEW.sources->0 ? 'entries' AND NEW.consume_once)
  EXECUTE FUNCTION north_star_internal.open_item_time_taken_back();

-- For documents a page already read under the viewer's own rights: which bill lines a credit
-- set free, or which of a bill's lines a credit did.
CREATE FUNCTION platform.open_item_freed_of(companies uuid[],documents uuid[])
RETURNS TABLE (credit_id uuid,item_id uuid,line_id uuid,recorded_by text,recorded_on text,taken_back boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT f.credit_id,f.item_id,f.line_id,f.recorded_by_name,f.recorded_on || CASE WHEN f.own_day THEN '' ELSE ' (UTC)' END,
      f.taken_back_at IS NOT NULL
    FROM platform.open_item_freed_lines f
    WHERE (f.tenant_id,f.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND f.company_id=ANY(companies) AND (f.credit_id=ANY(documents) OR f.item_id=ANY(documents)) ORDER BY 1,3 $$;

-- For the button that bills a share again: what of a deposit belonged to a share that a
-- credit set free. It may have been taken off that bill, and the button proposes it anew.
CREATE FUNCTION platform.open_item_freed_deposits(company uuid,lines uuid[])
RETURNS TABLE (share_line_id uuid,item_id uuid,deposit_minor bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.share_line_id,s.item_id,s.share_deposit_minor FROM platform.open_item_supplied_lines s
    JOIN platform.open_item_freed_lines f USING (tenant_id,environment_id,line_id)
    WHERE (s.tenant_id,s.environment_id,s.legal_entity_id)
        =(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company)
      AND s.share_line_id=ANY(lines) AND s.share_deposit_minor>0 AND f.taken_back_at IS NULL ORDER BY f.freed_at,s.line_id $$;

DO $access$ DECLARE routine text; BEGIN
  FOREACH routine IN ARRAY ARRAY['north_star_internal.open_item_freed_forward()','north_star_internal.open_item_note_of(uuid,text)',
      'north_star_internal.open_item_credit_named(uuid,text,uuid)','north_star_internal.billing_days_kind(text)',
      'north_star_internal.billing_line_days(platform.billing_charge_lines)',
      'north_star_internal.billing_part_drafted(uuid,text,text)',
      'north_star_internal.open_item_same_work(uuid)','north_star_internal.open_item_credit_whole(jsonb,jsonb,uuid)',
      'north_star_internal.open_item_freed_billed(jsonb,jsonb,uuid)','north_star_internal.open_item_time_taken_back()',
      'platform.open_item_credit_coverage(uuid,text,uuid,uuid)','platform.open_item_credit_origins(uuid,text,uuid)',
      'platform.open_item_credit_due(uuid,text,uuid,uuid)','platform.open_item_credit_free(uuid,uuid)',
      'platform.open_item_credit_billed_since(uuid,text,uuid,uuid)','platform.open_item_credit_take_back(uuid,uuid)',
      'platform.open_item_freed_of(uuid[],uuid[])','platform.open_item_freed_deposits(uuid,uuid[])'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',routine); END LOOP; END $access$;
GRANT EXECUTE ON FUNCTION platform.open_item_credit_coverage(uuid,text,uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_credit_origins(uuid,text,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_credit_due(uuid,text,uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_credit_free(uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_credit_billed_since(uuid,text,uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_credit_take_back(uuid,uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_freed_of(uuid[],uuid[]) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.open_item_freed_deposits(uuid,uuid[]) TO north_star_runtime;
