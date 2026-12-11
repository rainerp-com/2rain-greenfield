-- INV-BOOKS-RECEIVE (INV-VALUATION P3 = X22 lane 1; docs/design-notes/INV-VALUATION.md §2.3,
-- design read amendments 2, 12-14). In an enrolled company a confirmed goods receipt freezes its
-- actual cost on the receipt facts and books Dr inventory asset / Cr receipt clearing (GRNI) in the
-- stock transaction, through the one ledger_write_entry call per transaction. ledger_write_entry is
-- not replaced: this migration makes ledger_claimed_origins real for stock origins instead.
-- Unknown cost and mixed currencies refuse (X22 A12, amendment 12). A closed ledger day or an
-- inactive designated account commits stock and holds the journal (X22 Q2); a held receipt is
-- released once by stock_release_hold. A full reversal mirrors the stored entry penny for penny.

-- Outcomes: the one decision per stock transaction, now with money.
ALTER TABLE platform.stock_accounting_outcomes DROP CONSTRAINT stock_accounting_outcomes_disposition_check,
  ADD COLUMN currency_code text REFERENCES platform.ledger_currencies(currency_code),
  ADD COLUMN known_minor bigint, ADD COLUMN entry_id uuid, ADD COLUMN hold_reason text,
  ADD COLUMN mirror_of uuid, ADD COLUMN movement_ids uuid[],
  ADD CHECK (disposition IN ('neutralTransfer','posted','held','zeroValue')),
  ADD CHECK ((disposition='neutralTransfer')=(currency_code IS NULL) AND (currency_code IS NULL)=(known_minor IS NULL)
    AND (currency_code IS NULL)=(movement_ids IS NULL)),
  ADD CHECK ((disposition='posted')=(entry_id IS NOT NULL) AND (disposition='held')=(hold_reason IS NOT NULL)),
  ADD CHECK (hold_reason IN ('ledgerClosed','missingMap')),
  ADD CHECK ((disposition='zeroValue')=(known_minor=0)),
  ADD FOREIGN KEY (tenant_id,environment_id,entry_id,company_id,currency_code)
    REFERENCES platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code),
  ADD FOREIGN KEY (tenant_id,environment_id,company_id,mirror_of) REFERENCES platform.stock_accounting_outcomes;
CREATE UNIQUE INDEX stock_outcome_one_entry ON platform.stock_accounting_outcomes (tenant_id,environment_id,entry_id)
  WHERE entry_id IS NOT NULL;
-- One full mirror per original receipt.
CREATE UNIQUE INDEX stock_outcome_one_mirror ON platform.stock_accounting_outcomes (tenant_id,environment_id,company_id,mirror_of)
  WHERE mirror_of IS NOT NULL;

-- A receipt fact in an enrolled company is valued; every other legacy effect stays quantity-only.
DO $$ DECLARE c text; BEGIN
  SELECT conname INTO STRICT c FROM pg_constraint WHERE conrelid='platform.inventory_movement_facts'::regclass
    AND contype='c' AND pg_get_constraintdef(oid) LIKE '%transferOut%';
  EXECUTE format('ALTER TABLE platform.inventory_movement_facts DROP CONSTRAINT %I',c); END $$;
ALTER TABLE platform.inventory_movement_facts
  ADD CHECK ((effect='issue' AND reversal_of_movement_id IS NULL AND quantity_delta<0)
    OR (effect='return' AND reversal_of_movement_id IS NOT NULL AND quantity_delta>0)
    OR (effect='receipt' AND disposition IN ('quantityOnly','complete') AND cost_object_record_id IS NULL AND quantity_delta<>0)
    OR (effect IN ('shipment','adjustment','count','correction','transferIn','transferOut') AND disposition='quantityOnly'
      AND cost_object_record_id IS NULL AND (quantity_delta<>0 OR effect IN ('count','correction'))));

-- A held outcome is released once, on a confirmed open day. The original effective instant stays on the facts.
CREATE TABLE platform.stock_accounting_releases (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, transaction_id uuid NOT NULL,
  currency_code text NOT NULL, entry_id uuid NOT NULL, accounting_instant timestamptz NOT NULL,
  released_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,environment_id,company_id,transaction_id),
  UNIQUE (tenant_id,environment_id,entry_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,transaction_id) REFERENCES platform.stock_accounting_outcomes,
  FOREIGN KEY (tenant_id,environment_id,entry_id,company_id,currency_code)
    REFERENCES platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code)
);
-- What the supplier has yet to bill: one clearing entitlement per booked receipt movement, retired
-- by its mirror. GRNI on the ledger equals their sum (X22 A7; P14 claims them at bill match).
CREATE TABLE platform.stock_clearing_entitlements (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, movement_id uuid NOT NULL,
  transaction_id uuid NOT NULL, entry_id uuid NOT NULL, account_id uuid NOT NULL, currency_code text NOT NULL,
  minor_delta bigint NOT NULL CHECK (minor_delta<>0), retires_movement_id uuid,
  asset_line integer NOT NULL CHECK (asset_line>=1),
  PRIMARY KEY (tenant_id,environment_id,company_id,movement_id),
  UNIQUE (tenant_id,environment_id,company_id,retires_movement_id),
  CHECK ((retires_movement_id IS NULL)=(minor_delta>0)),
  FOREIGN KEY (tenant_id,environment_id,company_id,movement_id) REFERENCES platform.inventory_movement_facts,
  FOREIGN KEY (tenant_id,environment_id,company_id,retires_movement_id) REFERENCES platform.stock_clearing_entitlements,
  FOREIGN KEY (tenant_id,environment_id,company_id,account_id) REFERENCES platform.ledger_origin_accounts,
  FOREIGN KEY (tenant_id,environment_id,entry_id,company_id,currency_code)
    REFERENCES platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code)
);
-- The stock adapter's claim on a designated account, valid only in the writing transaction.
CREATE TABLE platform.stock_books_claims (
  claimed_xact xid8 PRIMARY KEY DEFAULT pg_current_xact_id(),
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, transaction_id uuid NOT NULL,
  release_id uuid NOT NULL, original_entry_id uuid, inputs_digest text NOT NULL CHECK (inputs_digest ~ '^[0-9a-f]{64}$'),
  FOREIGN KEY (tenant_id,environment_id,company_id,transaction_id) REFERENCES platform.stock_accounting_obligations
);
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['stock_accounting_releases','stock_clearing_entitlements','stock_books_claims'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_module_runtime',tab);
    EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable()',tab); END LOOP; END $$;

CREATE OR REPLACE VIEW north_star_internal.ledger_claimed_origins AS
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.stock_books_claims;
REVOKE ALL ON north_star_internal.ledger_claimed_origins FROM PUBLIC, north_star_runtime;

CREATE FUNCTION north_star_internal.stock_rational_of(x numeric) RETURNS jsonb
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('n',div(n,g)::text,'d',div(d,g)::text) FROM (SELECT n,d,gcd(n,d) AS g FROM
    (SELECT trunc(x*d) AS n,d FROM (SELECT ('1'||repeat('0',scale(x)))::numeric AS d) s) f) r
$$;

-- The inputs digest ledger_write_entry computes for the same arguments (0103), so a claim names one entry.
CREATE FUNCTION north_star_internal.stock_books_digest(c uuid,currency text,instant timestamptz,legs jsonb,provenance jsonb)
RETURNS text LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT encode(sha256(convert_to(jsonb_build_object('company',c,'kind','posting','currency',currency,
    'accountingDate',to_char(north_star_internal.ledger_business_day(c,instant),'YYYY-MM-DD'),
    'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('n',n,'accountId',(l->>'accountId')::uuid,'roleId',l->>'roleId',
      'qualifier',l->'qualifier','side',l->>'side','amount',(l->>'amount')::bigint) ORDER BY n)
      FROM jsonb_array_elements(legs) WITH ORDINALITY x(l,n)),'[]'),
    'provenance',provenance)::text,'UTF8')),'hex')
$$;

-- Books one stock decision: claim, one writer call, entitlements. Fresh legs come from stored components;
-- a mirror passes only the original entry and the writer copies its stored lines.
CREATE FUNCTION north_star_internal.stock_books_write(r uuid,c uuid,tx uuid,cur text,instant timestamptz,
  original uuid,reason text,revision bigint) RETURNS uuid
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  b platform.stock_accounting_companies; legs jsonb; prov jsonb; entry uuid; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',revision,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',reason);
  IF original IS NULL THEN
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,leg->>'side' DESC) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      CROSS JOIN LATERAL (VALUES (jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset','side','D','amount',k.minor_delta::bigint)),
        (jsonb_build_object('accountId',b.clearing_account,'roleId','northstar.ledger:role.accrued_liability','side','C','amount',k.minor_delta::bigint))) v(leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0;
  ELSE
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
      'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ORDER BY l.line_number) INTO legs
      FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,original,cur); END IF;
  IF legs IS NULL THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,tx,r,original,north_star_internal.stock_books_digest(c,cur,instant,legs,prov));
  entry:=north_star_internal.ledger_write_entry(r,c,'posting',jsonb_build_object('instant',to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    cur,CASE WHEN original IS NULL THEN legs END,prov,original);
  -- GRNI entitlements: a fresh receipt opens one per movement; a mirror retires the originals.
  INSERT INTO platform.stock_clearing_entitlements(tenant_id,environment_id,company_id,movement_id,transaction_id,entry_id,
    account_id,currency_code,minor_delta,retires_movement_id,asset_line)
    SELECT t,e,c,m.movement_id,tx,entry,coalesce(o.account_id,b.clearing_account),cur,
      coalesce(-o.minor_delta,k.minor_delta::bigint),o.movement_id,
      coalesce(o.asset_line,2*row_number() OVER (ORDER BY m.source_line_id)-1)
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      LEFT JOIN platform.stock_clearing_entitlements o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0
      ORDER BY m.source_line_id;
  IF original IS NOT NULL AND EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
      USING (tenant_id,environment_id,company_id,movement_id) WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur)
      AND k.minor_delta<>0 AND NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(t,e,c,m.movement_id) AND x.retires_movement_id IS NOT NULL))
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN entry; END $$;

-- Decide and write the books for a valued receipt transaction whose facts are already inserted.
CREATE FUNCTION north_star_internal.stock_books_receive(a platform.inventory_legacy_grants,tx uuid,costs jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; image jsonb:=a.reviewed;
  instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz; revision bigint:=(a.reviewed->>'revision')::bigint+1;
  b platform.stock_accounting_companies; books platform.ledger_companies; cur text; scale smallint; total bigint;
  original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[]; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  -- Valued facts append in the frozen seven-key order (X9 rule, INVENTORY_DOCUMENT_COST_ORDER).
  IF EXISTS (SELECT FROM platform.inventory_movement_facts x JOIN platform.inventory_movement_facts m
      ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(x.tenant_id,x.environment_id,x.company_id,x.item_id)
      AND m.basis_digest IS NOT NULL AND m.transaction_id<>tx
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)
      AND (m.effective_at,m.recorded_at)>(x.effective_at,x.recorded_at))
    THEN RAISE EXCEPTION 'stockAccounting.costOrder'; END IF;
  IF NOT EXISTS (SELECT FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)
      AND reversal_of_movement_id IS NOT NULL) THEN
    SELECT min(v->>'currency'),count(DISTINCT v->>'currency') INTO cur,total FROM jsonb_each(costs) x(k,v);
    SELECT minor_unit INTO scale FROM platform.ledger_currencies WHERE currency_code=cur;
    IF total<>1 OR scale IS NULL THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
    -- One rounding per document and cur, half up on magnitude; residual cents by largest remainder, then line.
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
      minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT t,e,c,movement_id,cur,scale,floor_minor+CASE WHEN rank<=residual THEN 1 ELSE 0 END,
      north_star_internal.stock_rational_of(q),north_star_internal.stock_rational_of(u),north_star_internal.stock_rational_of(q*u)
      FROM (SELECT *,row_number() OVER (ORDER BY exact-floor_minor DESC,source_line_id) AS rank,
          round(sum(exact) OVER ())-sum(floor_minor) OVER () AS residual
        FROM (SELECT m.movement_id,m.source_line_id,m.quantity_delta AS q,(costs->m.movement_id::text->>'unitCost')::numeric AS u,
            m.quantity_delta*(costs->m.movement_id::text->>'unitCost')::numeric*('1'||repeat('0',scale))::numeric AS exact,
            trunc(m.quantity_delta*(costs->m.movement_id::text->>'unitCost')::numeric*('1'||repeat('0',scale))::numeric) AS floor_minor
          FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) lines) ranked;
  ELSE
    -- A full mirror of exactly one booked receipt: every original movement, its exact quantity, nothing else.
    SELECT min(o.transaction_id::text)::uuid INTO original FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,original);
    IF source.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases
        WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,original)) THEN RAISE EXCEPTION 'stockAccounting.heldReversal'; END IF;
    IF source.disposition IS NULL OR source.disposition='neutralTransfer' THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    IF EXISTS (SELECT FROM (SELECT o.movement_id,o.quantity_delta,o.disposition,o.effect FROM platform.inventory_movement_facts o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,original)) o
        FULL JOIN (SELECT m.reversal_of_movement_id,m.quantity_delta,m.item_id FROM platform.inventory_movement_facts m
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) m ON m.reversal_of_movement_id=o.movement_id
        WHERE o.movement_id IS NULL OR m.reversal_of_movement_id IS NULL OR m.quantity_delta<>-o.quantity_delta
          OR o.disposition<>'complete' OR o.effect<>'receipt')
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    cur:=source.currency_code;
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
      minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT t,e,c,m.movement_id,k.currency,k.minor_scale,-k.minor_delta,
      jsonb_build_object('n',(-(k.covered_quantity_delta->>'n')::numeric)::text,'d',k.covered_quantity_delta->'d'),k.unit_cost,
      jsonb_build_object('n',(-(k.value_delta->>'n')::numeric)::text,'d',k.value_delta->'d')
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    original:=coalesce(source.entry_id,(SELECT r.entry_id FROM platform.stock_accounting_releases r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,source.transaction_id))); END IF;
  SELECT coalesce(sum(k.minor_delta),0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations VALUES(t,e,c,tx);
  IF total=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,source.transaction_id,ids);
    RETURN; END IF;
  -- The writer's closed-through row, FOR SHARE, decides open or held under the lock the writer itself takes.
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF books.closed_through IS NOT NULL AND north_star_internal.ledger_business_day(c,instant)<=books.closed_through THEN held:='ledgerClosed';
  ELSIF (SELECT count(*) FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c) AND active
      AND account_id IN (b.asset_account,b.clearing_account))<>2 THEN held:='missingMap'; END IF;
  IF held IS NULL THEN
    entry:=north_star_internal.stock_books_write(a.release_id,c,tx,cur,instant,original,
      CASE WHEN original IS NULL THEN 'stock.receipt' ELSE 'stock.receiptMirror' END,revision); END IF;
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,hold_reason,mirror_of,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN held IS NULL THEN 'posted' ELSE 'held' END,cur,total,entry,held,source.transaction_id,ids); END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_check_fresh(c uuid,effect text,grant_key uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.stock_accounting_companies b WHERE (tenant_id,environment_id,company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
    AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(b.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op ? 'stockBinding'
      AND north_star_internal.stock_route_permitted(b.release_id,op,c))) THEN
    IF effect IS DISTINCT FROM 'transfer' AND effect IS DISTINCT FROM 'receipt' THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
    IF grant_key IS NULL THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF; END IF; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.stock_movement_complete() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; c uuid:=NEW.legal_entity_id; BEGIN
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF NOT FOUND THEN PERFORM north_star_internal.ledger_require_writer(); END IF;
  PERFORM pg_advisory_xact_lock_shared(north_star_internal.stock_cutover_key(t,e,c));
  IF EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts m
      JOIN platform.stock_accounting_obligations b USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_posts p USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.inventory_legacy_grants a USING (tenant_id,environment_id,company_id,grant_id)
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
        'northstar.compiler:projection-family.storage-target')->'entities') ent
      WHERE ent->>'physicalTableName'=p.movement_table AND ent ? 'factStorage'
        AND (m.quantity_delta,m.item_id,m.base_unit_id,m.location_id)=(
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,quantityDelta}'))::numeric,
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,itemId}'))::uuid,
          to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,unitId}'),
          (to_jsonb(NEW)->>(ent#>>'{factStorage,fieldColumns,locationId}'))::uuid)
        AND (m.tenant_id,m.environment_id,m.company_id,m.movement_id,m.business_day)=(t,e,c,NEW.record_id,NEW.business_period)
        AND to_regclass(format('north_star_module.%I',p.movement_table))=coalesce(pg_partition_root(TG_RELID),TG_RELID)
        AND p.written_xact=pg_current_xact_id()
        AND ((m.effect IN ('transferIn','transferOut') AND m.disposition='quantityOnly' AND o.disposition='neutralTransfer')
          OR (m.effect='receipt' AND m.disposition='complete' AND o.disposition IN ('posted','held','zeroValue')
            AND m.movement_id=ANY(o.movement_ids)
            AND (SELECT count(*) FROM platform.inventory_cost_components k WHERE
              (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,m.movement_id,o.currency_code))=1)))
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  RETURN NULL; END $$;

CREATE OR REPLACE FUNCTION platform.stock_finish_legacy(g uuid,inv uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_legacy_grants; route jsonb; storage jsonb; ent jsonb; cols jsonb; row_image jsonb;
  header_table text; source_live boolean; image jsonb; line jsonb; source_key text; effect text; n integer:=0; enrolled boolean;
  valued boolean; costs jsonb:='{}'; movement uuid; BEGIN
  SELECT approval.* INTO a FROM platform.inventory_legacy_grants approval JOIN platform.active_release_pointers p
    USING (tenant_id,environment_id,release_id,fence)
    WHERE (approval.tenant_id,approval.environment_id,approval.grant_id,approval.principal_id)=
      (t,e,g,nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND approval.attested_at>=clock_timestamp()-interval '15 minutes' FOR SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  image:=a.reviewed;
  IF image->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  SELECT op INTO route FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
    'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=a.operation_id
      AND op->>'lifecycle'='active' AND op#>>'{stockBinding,bindingVersion}'='stockAccounting/v1'
      AND op#>>'{stockBinding,effect}'=image->>'effect' AND op#>>'{stockBinding,familyId}'=image->>'entity'
      AND op#>>'{effect,capability,targetId}'=current_setting('north_star.creation_action',true);
  IF route IS NULL OR NOT north_star_internal.stock_route_permitted(a.release_id,route,a.company_id) OR (image->>'transaction')::uuid IS DISTINCT FROM tx OR jsonb_typeof(image->'lines') IS DISTINCT FROM 'object'
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  effect:=route#>>'{stockBinding,effect}';
  PERFORM north_star_internal.stock_check_fresh(a.company_id,effect,g);
  SELECT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,a.company_id)) INTO enrolled;
  valued:=enrolled AND effect='receipt';
  -- Before any fact: an unknown cost or an unknown currency would produce a cost hold (X22 A12).
  IF valued AND EXISTS (SELECT FROM jsonb_each(image->'lines') x(k,v) WHERE v->>'reversal' IS NULL AND (v->>'costStatus' IS DISTINCT FROM 'known'
      OR v->>'unitCost' IS NULL OR (v->>'unitCost')::numeric<0
      OR NOT EXISTS (SELECT FROM platform.ledger_currencies WHERE currency_code=v->>'currency')))
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  storage:=north_star_internal.ledger_release_projection(a.release_id,'northstar.compiler:projection-family.storage-target');
  SELECT v->>'physicalTableName' INTO STRICT header_table FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId'=route#>>'{stockBinding,familyId}';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision)=($1,$2,$3,$4,$5)
    AND archived_at IS NULL)',header_table) INTO source_live USING t,e,a.company_id,(image->>'record')::uuid,(image->>'revision')::bigint+1;
  IF NOT source_live THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  SELECT v INTO STRICT ent FROM jsonb_array_elements(storage->'entities') v WHERE v ? 'factStorage';
  cols:=ent#>'{factStorage,fieldColumns}';
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,a.company_id,tx,ent->>'physicalTableName',route#>>'{effect,capability,targetId}',g,inv);
  FOR row_image IN EXECUTE format('SELECT to_jsonb(m) FROM north_star_module.%I m WHERE
    (tenant_id,environment_id,legal_entity_id) = ($1,$2,$3) AND %I=$4',ent->>'physicalTableName',image->>'transactionColumn')
    USING t,e,a.company_id,tx LOOP
    source_key:=row_image->>(cols->>'sourceLine'); line:=image->'lines'->source_key;
    IF line IS NULL OR row_image->>'archived_at' IS NOT NULL OR
      (row_image->>(cols->>'sourceType'),row_image->>(cols->>'sourceId'),(row_image->>(cols->>'sourceRevision'))::bigint,
       row_image->>(cols->>'postingRole'),row_image->>(cols->>'itemId'),row_image->>(cols->>'locationId'),row_image->>(cols->>'unitId'),
       (row_image->>(cols->>'quantityDelta'))::numeric,(row_image->>(ent#>>'{factStorage,businessPeriod,effectiveAtColumn}'))::timestamptz,
       row_image->>(image->>'lineColumn'),row_image->>(image->>'reversalColumn')) IS DISTINCT FROM
      (image->>'sourceType',image->>'sourceId',(image->>'revision')::bigint,image->>'roleOption',line->>'item',line->>'location',
       line->>'unit',(line->>'quantity')::numeric,(image->>'effectiveAt')::timestamptz,line->>'transactionLine',line->>'reversal')
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    movement:=(row_image->>'record_id')::uuid;
    IF valued AND line->>'reversal' IS NULL THEN
      costs:=costs||jsonb_build_object(movement,jsonb_build_object('unitCost',line->>'unitCost','currency',line->>'currency')); END IF;
    INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
      source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
      location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,
      basis_digest,unvalued_quantity_delta)
    VALUES(t,e,a.company_id,movement,tx,a.operation_id,image->>'entity',(image->>'record')::uuid,
      image->>'lineEntity',(line->>'record')::uuid,(image->>'revision')::bigint,
      CASE WHEN effect<>'transfer' THEN effect WHEN (line->>'quantity')::numeric<0 THEN 'transferOut' ELSE 'transferIn' END,
      CASE WHEN valued THEN 'complete' ELSE 'quantityOnly' END,(line->>'item')::uuid,(line->>'location')::uuid,line->>'unit',(line->>'quantity')::numeric,
      (image->>'effectiveAt')::timestamptz,(row_image->>(cols->>'recordedAt'))::timestamptz,(row_image->>'business_period')::date,
      (line->>'reversal')::uuid,
      CASE WHEN valued THEN encode(sha256(convert_to(jsonb_build_object('grant',g,'line',line)::text,'UTF8')),'hex') END,
      CASE WHEN valued THEN '{"n":"0","d":"1"}'::jsonb END);
    image:=jsonb_set(image,'{lines}',(image->'lines')-source_key);
    n:=n+1; END LOOP;
  IF n=0 OR image->'lines'<>'{}'::jsonb THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  IF enrolled THEN
    IF NOT EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id,c.environment_id,c.company_id)=(t,e,a.company_id)
      AND north_star_internal.ledger_business_day(a.company_id,(image->>'effectiveAt')::timestamptz)>=c.books_start)
      THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
    IF valued THEN PERFORM north_star_internal.stock_books_receive(a,tx,costs); RETURN; END IF;
    IF effect<>'transfer' OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE
      (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,a.company_id,tx)
      GROUP BY m.source_line_id,m.item_id,m.base_unit_id HAVING count(*)<>2 OR sum(m.quantity_delta)<>0
        OR count(DISTINCT m.location_id)<>2 OR count(m.reversal_of_movement_id)<>0)
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    INSERT INTO platform.stock_accounting_obligations VALUES(t,e,a.company_id,tx);
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition)
      VALUES(t,e,a.company_id,tx,'neutralTransfer'); END IF; END $$;

-- Setup authority only, like enrolment: release one held receipt on a confirmed open accounting instant,
-- from its stored facts. The released operation with its own grant is owed (INV-VALUATION P6A).
CREATE FUNCTION north_star_internal.stock_release_hold(c uuid,tx uuid,at timestamptz) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  o platform.stock_accounting_outcomes; original uuid; r uuid; entry uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- X22 A8/A13: the obligation, then the writer's closed-through row inside ledger_write_entry.
  PERFORM FROM platform.stock_accounting_obligations WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx) FOR UPDATE;
  SELECT * INTO o FROM platform.stock_accounting_outcomes WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx);
  IF o.disposition IS DISTINCT FROM 'held' OR EXISTS (SELECT FROM platform.stock_accounting_releases
      WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)) THEN RAISE EXCEPTION 'stockAccounting.notHeld'; END IF;
  SELECT release_id INTO STRICT r FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
  IF o.mirror_of IS NOT NULL THEN
    SELECT coalesce(s.entry_id,x.entry_id) INTO original FROM platform.stock_accounting_outcomes s
      LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.transaction_id)=(t,e,c,o.mirror_of);
    IF original IS NULL THEN RAISE EXCEPTION 'stockAccounting.notHeld'; END IF; END IF;
  entry:=north_star_internal.stock_books_write(r,c,tx,o.currency_code,at,original,'stock.release',1);
  INSERT INTO platform.stock_accounting_releases(tenant_id,environment_id,company_id,transaction_id,currency_code,entry_id,accounting_instant)
    VALUES(t,e,c,tx,o.currency_code,entry,at);
  RETURN entry; END $$;

-- The independent check (X22 "Proving stock and books agree", I4 as X22:108). Facts and components
-- only on one side; every inventory-asset and designated clearing account on the other.
CREATE FUNCTION north_star_internal.stock_books_reconcile(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY WITH
  facts AS (SELECT k.currency AS code,m.movement_id,m.effective_at,m.recorded_at,k.minor_delta::bigint AS minor,o.disposition,
      (o.disposition='held' AND x.entry_id IS NULL) AS unbooked
    FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)),
  books AS (SELECT l.currency_code AS code,
      sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.kind_role_id='northstar.ledger:role.inventory_asset') AS asset,
      sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.account_id IN
        (SELECT b.clearing_account FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
         UNION SELECT r.account_id FROM platform.stock_clearing_entitlements r WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c))) AS clearing
    FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c) GROUP BY l.currency_code),
  rights AS (SELECT r.currency_code AS code,sum(r.minor_delta) AS minor FROM platform.stock_clearing_entitlements r
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c) GROUP BY r.currency_code),
  -- A booked movement whose stored component is not its own asset line, amount and side.
  wrong AS (SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f WHERE f.minor<>0 AND NOT f.unbooked
    AND NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements r JOIN platform.ledger_lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=(r.tenant_id,r.environment_id,r.company_id,r.entry_id,r.asset_line)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,f.movement_id)
        AND l.role_id='northstar.ledger:role.inventory_asset' AND l.amount=abs(f.minor) AND l.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END)),
  codes AS (SELECT f.code FROM facts f UNION SELECT b.code FROM books b UNION SELECT r.code FROM rights r)
  SELECT cur.code,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)::bigint,
    coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)::bigint,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0)::bigint,
    coalesce((SELECT r.minor FROM rights r WHERE r.code=cur.code),0)::bigint,
    coalesce((SELECT b.clearing FROM books b WHERE b.code=cur.code),0)::bigint,
    (SELECT w.movement_id FROM wrong w WHERE w.code=cur.code ORDER BY w.effective_at,w.recorded_at,w.movement_id LIMIT 1),
    (coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)
      -coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)
      -coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0))::bigint
    FROM codes cur ORDER BY cur.code; END $$;

-- D9 / amendment 14: an enrolled company keeps negativeStock reject. Both sides take the cutover lock
-- before they read the other, so enrolment and a policy change cannot pass each other.
CREATE FUNCTION north_star_internal.stock_negative_policy() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF TG_TABLE_NAME='stock_accounting_companies' THEN
    IF EXISTS (SELECT FROM platform.inventory_posting_configurations p WHERE (p.tenant_id,p.environment_id,p.legal_entity_id)=
        (NEW.tenant_id,NEW.environment_id,NEW.company_id) AND p.negative_stock<>'reject')
      THEN RAISE EXCEPTION 'stockAccounting.negativePolicy'; END IF;
  ELSIF NEW.negative_stock<>'reject' THEN
    PERFORM pg_advisory_xact_lock_shared(north_star_internal.stock_cutover_key(NEW.tenant_id,NEW.environment_id,NEW.legal_entity_id));
    IF EXISTS (SELECT FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=
        (NEW.tenant_id,NEW.environment_id,NEW.legal_entity_id)) THEN RAISE EXCEPTION 'stockAccounting.negativePolicy'; END IF; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER stock_negative_policy BEFORE INSERT ON platform.stock_accounting_companies
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_negative_policy();
CREATE TRIGGER stock_negative_policy BEFORE INSERT OR UPDATE ON platform.inventory_posting_configurations
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_negative_policy();

REVOKE ALL ON FUNCTION north_star_internal.stock_rational_of(numeric),
  north_star_internal.stock_books_digest(uuid,text,timestamptz,jsonb,jsonb),
  north_star_internal.stock_books_write(uuid,uuid,uuid,text,timestamptz,uuid,text,bigint),
  north_star_internal.stock_books_receive(platform.inventory_legacy_grants,uuid,jsonb),
  north_star_internal.stock_release_hold(uuid,uuid,timestamptz),north_star_internal.stock_books_reconcile(uuid),
  north_star_internal.stock_negative_policy() FROM PUBLIC;
