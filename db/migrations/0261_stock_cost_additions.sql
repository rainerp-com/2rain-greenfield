-- FREIGHT-COST-1. A cost that arrives after the goods (freight, duty, a
-- broker's fee) becomes part of what the goods cost, in a company that keeps
-- stock in the books. One confirmed act takes an amount an issued supplier bill
-- charged to an expense account and spreads it over received lines:
--   * what is still in stock goes up in value (debit inventory asset);
--   * what is already gone goes to cost of sales, on the record it was taken
--     for when the take named one;
--   * the expense account the bill charged is credited, with its own members.
-- So no new account, role or clearing balance: a bill whose cost is never
-- spread stays the expense it is today.
--
-- One costing method. What is left of an added cent is worked out by the
-- moving average the stock facts already follow: each take relieves its share
-- of what is on hand, a return brings its share back. The stocked cents are
-- stored as a value-only fact (`stock_cost_shares`) that every later replay
-- and relief reads at its own place in book order. Stored movements and their
-- cents never change.
--
-- The undo is the writer's exact mirror. It is refused while stock of an item
-- that took cents left after the addition, because those cents went with it
-- (the rule receipts already follow, 0165), while a posting of these items
-- waits, and when on its own day or any day since the books held less of an
-- item than the cents that would leave.
--
-- Tables: three, append-only, closed to every runtime role. Wrapped, body
-- unchanged under a new name: inventory_book_history, inventory_value_costs,
-- stock_books_reconcile (0258). Replaced whole, for the added cents:
-- stock_ship_relief and stock_book_merge (0258), stock_books_send_back (0248),
-- stock_books_receive_whole (0164) and the claims view (0251). Three triggers: on movement facts, on stock
-- decisions and on journal entries; and 0245's own, that a robot adds no cost. `ledger_write_entry` is untouched.

CREATE TABLE platform.stock_cost_additions (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, addition_id uuid NOT NULL,
  undoes uuid, release_id uuid NOT NULL, operation_id text NOT NULL,
  source_entity_id text NOT NULL, source_record_id uuid NOT NULL,
  source_entry_id uuid NOT NULL, source_line_number integer NOT NULL,
  currency_code text NOT NULL, minor_scale smallint NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor<>0 AND (amount_minor>0)=(undoes IS NULL)),
  split text NOT NULL CHECK (split IN ('value','quantity','typed')),
  entry_id uuid NOT NULL, accounting_date date NOT NULL,
  principal_id uuid NOT NULL, invocation_id uuid NOT NULL UNIQUE,
  recorded_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,addition_id),
  UNIQUE (tenant_id,environment_id,entry_id),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.stock_accounting_companies,
  FOREIGN KEY (tenant_id,environment_id,company_id,undoes) REFERENCES platform.stock_cost_additions,
  FOREIGN KEY (tenant_id,environment_id,source_entry_id,company_id,currency_code)
    REFERENCES platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code),
  FOREIGN KEY (tenant_id,environment_id,entry_id,company_id,currency_code)
    REFERENCES platform.ledger_entries(tenant_id,environment_id,entry_id,company_id,currency_code)
);
-- An addition is undone once.
CREATE UNIQUE INDEX stock_cost_undone_once ON platform.stock_cost_additions (tenant_id,environment_id,company_id,undoes)
  WHERE undoes IS NOT NULL;
CREATE INDEX stock_cost_additions_source ON platform.stock_cost_additions
  (tenant_id,environment_id,company_id,source_entry_id,source_line_number);
-- One received line's part. `stocked_minor` is the value-only fact: it stands
-- in the book of `item_id`, the item the goods are kept as now, right after the last movement there was.
CREATE TABLE platform.stock_cost_shares (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  addition_id uuid NOT NULL, movement_id uuid NOT NULL, item_id uuid NOT NULL,
  share_minor bigint NOT NULL, stocked_minor bigint NOT NULL,
  effective_at timestamptz NOT NULL, recorded_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,addition_id,movement_id),
  CHECK (abs(stocked_minor)<=abs(share_minor) AND share_minor::numeric*stocked_minor>=0),
  FOREIGN KEY (tenant_id,environment_id,company_id,addition_id) REFERENCES platform.stock_cost_additions,
  FOREIGN KEY (tenant_id,environment_id,company_id,movement_id) REFERENCES platform.inventory_movement_facts
);
CREATE INDEX stock_cost_shares_item ON platform.stock_cost_shares (tenant_id,environment_id,company_id,item_id,effective_at,recorded_at);
CREATE INDEX stock_cost_shares_movement ON platform.stock_cost_shares (tenant_id,environment_id,company_id,movement_id);
-- The claim on the protected stock account, good only in the writing transaction (X22 4.3: one table per issuer).
CREATE TABLE platform.stock_cost_claims (
  claimed_xact xid8 PRIMARY KEY DEFAULT pg_current_xact_id(),
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, release_id uuid NOT NULL,
  original_entry_id uuid, inputs_digest text NOT NULL CHECK (inputs_digest ~ '^[0-9a-f]{64}$'),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.stock_accounting_companies
);
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['stock_cost_additions','stock_cost_shares','stock_cost_claims'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_module_runtime',tab);
    EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable()',tab); END LOOP; END $$;
-- Adding a cost to stock or taking it out posts a journal under a person's name: never a robot's (0245).
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.stock_cost_additions
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- 0251's view, plus this one issuer.
CREATE OR REPLACE VIEW north_star_internal.ledger_claimed_origins AS
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.stock_books_claims
  UNION ALL
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.bill_clearing_claims WHERE reason_code<>'stock.return'
  UNION ALL
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.supplier_credit_claims WHERE reason_code<>'stock.takeBack'
  UNION ALL
  SELECT tenant_id, environment_id, company_id, release_id, claimed_xact, original_entry_id, inputs_digest
    FROM platform.stock_cost_claims;
REVOKE ALL ON north_star_internal.ledger_claimed_origins FROM PUBLIC, north_star_runtime;

CREATE FUNCTION north_star_internal.stock_cost_standing(c uuid,addition uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.stock_cost_additions a WHERE (a.tenant_id,a.environment_id,a.company_id,a.addition_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,addition) AND a.undoes IS NULL)
    AND NOT EXISTS (SELECT FROM platform.stock_cost_additions u WHERE (u.tenant_id,u.environment_id,u.company_id,u.undoes)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,addition))
$$;

-- An item and every item its stock was merged into (MERGE-RECORDS-1), in this company.
CREATE FUNCTION north_star_internal.stock_cost_items(c uuid,item uuid) RETURNS SETOF uuid
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH RECURSIVE chain(id) AS (SELECT item UNION SELECT i.item_id FROM chain
    JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.item_id,o.effect)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,chain.id,'mergeOut')
    JOIN platform.inventory_movement_facts i ON (i.tenant_id,i.environment_id,i.company_id,i.transaction_id,i.effect)=
      (o.tenant_id,o.environment_id,o.company_id,o.transaction_id,'mergeIn'))
  SELECT id FROM chain
$$;

-- The movements of these items in the frozen book order (0258's key), transfers left out: they change
-- no value. What a merge takes out of one item stands before what it brings into the other.
CREATE FUNCTION north_star_internal.stock_cost_movements(c uuid,items uuid[])
RETURNS TABLE(n bigint,movement_id uuid,item_id uuid,quantity numeric,reverses uuid,effect text,merged text)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT row_number() OVER (ORDER BY m.effective_at,m.recorded_at,
      (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE "C",
      (CASE WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END),
      m.effect='mergeIn',m.source_line_id,m.effect COLLATE "C",m.movement_id),
    m.movement_id,m.item_id,m.quantity_delta,m.reversal_of_movement_id,m.effect,
    CASE WHEN m.effect IN ('mergeOut','mergeIn') THEN m.transaction_id::text||m.location_id::text END
  FROM platform.inventory_movement_facts m
  WHERE (m.tenant_id,m.environment_id,m.company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AND m.item_id=ANY(items)
    AND m.effect NOT IN ('transferIn','transferOut')
$$;

-- Where `share` cents added to one received line are now, by the moving average: `stays` in stock (and
-- under which item it `stands`: goods of a merged item are followed into the item that stayed), and what
-- each take still out carries. Whole numbers at 60 decimals: the last unit out takes exactly the rest,
-- and a full return brings back exactly what went. Goods that go back to the supplier leave at their own
-- receipt's cents and take nothing of this along, so when nothing is held afterwards the rest is gone
-- too: with the goods still out, each unit alike.
CREATE FUNCTION north_star_internal.stock_cost_trace(c uuid,receipt uuid,item uuid,share numeric) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE quantum constant numeric:=1000000000000000000; fine constant numeric:=('1'||repeat('0',60))::numeric;
  items uuid[]:=ARRAY(SELECT north_star_internal.stock_cost_items(c,item)); held numeric[]:=array_fill(0::numeric,ARRAY[cardinality(items)]);
  stays numeric[]:=held; m record; seen boolean:=false; q numeric; part numeric; rest numeric; units numeric; own integer; at integer;
  ids uuid[]:='{}'; whose integer[]:='{}'; went numeric[]:='{}'; took numeric[]:='{}'; back numeric[]:='{}'; restored numeric[]:='{}';
  pairs text[]:='{}'; moved numeric[]:='{}'; BEGIN
  FOR m IN SELECT * FROM north_star_internal.stock_cost_movements(c,items) x ORDER BY x.n LOOP
    q:=trunc(m.quantity*quantum); own:=array_position(items,m.item_id);
    IF m.movement_id=receipt THEN stays[own]:=stays[own]+share*fine; seen:=true;
    ELSIF m.effect='mergeIn' THEN
      at:=array_position(pairs,m.merged);
      IF at IS NOT NULL THEN stays[own]:=stays[own]+moved[at]; END IF;
    ELSIF m.reverses IS NULL AND q<0 THEN
      IF held[own]+q<0 THEN RAISE EXCEPTION 'stockCost.notBooked'; END IF;
      part:=div(stays[own]*(-q),held[own]); stays[own]:=stays[own]-part;
      IF m.effect='mergeOut' THEN pairs:=pairs||m.merged; moved:=moved||part;
      ELSE ids:=ids||m.movement_id; whose:=whose||own; went:=went||(-q); took:=took||part; back:=back||0::numeric; restored:=restored||0::numeric; END IF;
    ELSIF m.reverses IS NOT NULL THEN
      at:=array_position(ids,m.reverses);
      IF at IS NOT NULL THEN
        back[at]:=back[at]+q; part:=div(took[at]*back[at],went[at])-restored[at];
        restored[at]:=restored[at]+part; stays[own]:=stays[own]+part; END IF; END IF;
    held[own]:=held[own]+q;
    IF held[own]=0 AND stays[own]>0 THEN
      rest:=stays[own]; units:=(SELECT sum(w-b) FROM unnest(whose,went,back) x(i,w,b) WHERE i=own);
      IF coalesce(units,0)=0 THEN RAISE EXCEPTION 'stockCost.notBooked'; END IF;
      FOR i IN 1..cardinality(ids) LOOP CONTINUE WHEN whose[i]<>own OR went[i]=back[i];
        -- Counted anew from what is still out, so that a later return brings its own part of the rest only.
        went[i]:=went[i]-back[i]; part:=div(rest*went[i],units); took[i]:=took[i]-restored[i]+part;
        rest:=rest-part; units:=units-went[i]; back[i]:=0; restored[i]:=0; END LOOP;
      stays[own]:=0; END IF; END LOOP;
  IF NOT seen THEN RAISE EXCEPTION 'stockCost.receiptUnavailable'; END IF;
  IF (SELECT count(*) FROM unnest(stays) v WHERE v>0)>1 THEN RAISE EXCEPTION 'stockCost.notBooked'; END IF;
  RETURN jsonb_build_object('stays',(SELECT sum(v)::text FROM unnest(stays) v),
    'stands',coalesce((SELECT i FROM unnest(items,stays) x(i,v) WHERE v>0),item),
    'gone',coalesce((SELECT jsonb_agg(jsonb_build_object('movement',i,'part',(t-r)::text))
    FROM unnest(ids,took,restored) x(i,t,r) WHERE t-r>0),'[]')); END $$;

-- Whole cents by largest remainder; equal remainders go to the earlier key.
CREATE FUNCTION north_star_internal.stock_cost_allocate(total numeric,weights numeric[]) RETURNS numeric[]
LANGUAGE sql IMMUTABLE STRICT SET search_path=pg_catalog,pg_temp AS $$
  WITH w AS (SELECT v,i,sum(v) OVER () AS whole FROM unnest(weights) WITH ORDINALITY x(v,i)),
  f AS (SELECT i,div(total*v,whole) AS base,mod(total*v,whole) AS rest FROM w),
  r AS (SELECT i,base,row_number() OVER (ORDER BY rest DESC,i) AS rank,total-sum(base) OVER () AS open FROM f)
  SELECT array_agg(base+CASE WHEN rank<=open THEN 1 ELSE 0 END ORDER BY i) FROM r
$$;

-- Who may read what items cost: COST-HIDDEN-1's one rule. Every read the release's own item cost query
-- ("Inventory value") is worked out from, all of them in one same company or in every company. A release
-- without that query shows a cost to nobody.
CREATE FUNCTION north_star_internal.stock_cost_right(c uuid,released uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH catalog AS MATERIALIZED (SELECT q,i FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.query-catalog')->'queries') WITH ORDINALITY x(q,i)),
  cost AS (SELECT q FROM catalog WHERE q->>'queryType'='get' AND q->>'lifecycle'='active' AND q->>'sourceEntityId' LIKE '%:entity.item'
    AND q#>'{readModel,resultFields}' ? 'average_cost' ORDER BY i LIMIT 1),
  reads AS (SELECT q->>'queryId' AS id FROM cost UNION SELECT r.v->>'targetId' FROM cost,jsonb_each(q#>'{readModel,queries}') r(k,v)),
  needs AS MATERIALIZED (SELECT r.id,k.q->>'permissionId' AS permission,k.q->>'sourceEntityId' AS resource
    FROM reads r LEFT JOIN catalog k ON k.q->>'queryId'=r.id),
  companies AS (SELECT c AS id UNION SELECT m.legal_entity_id FROM platform.current_policy_memberships m
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
      nullif(current_setting('north_star.principal_id',true),'')::uuid) AND m.revoked_at IS NULL AND m.legal_entity_id IS NOT NULL)
  SELECT EXISTS (SELECT FROM needs) AND EXISTS (SELECT FROM companies o WHERE NOT EXISTS (
    SELECT FROM needs n WHERE n.permission IS NULL OR NOT north_star_internal.ledger_may(o.id,n.permission,n.resource)))
$$;

-- The stock actions whose stored costs this person may read (0225's rule), none without that right.
CREATE FUNCTION north_star_internal.stock_cost_readable(c uuid,released uuid) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(array_agg(v->>'operationId'),'{}') FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(
      north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released)#>'{documentStock,operations}') v
    WHERE north_star_internal.inventory_valued_route(v->>'operationId',c,released) IS NOT NULL AND north_star_internal.stock_cost_right(c,released)
$$;

-- Whether this person may read, in THIS company, what every line one addition went to costs.
CREATE FUNCTION north_star_internal.stock_cost_told(c uuid,released uuid,addition uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH may AS MATERIALIZED (SELECT north_star_internal.stock_cost_readable(c,released) AS ops)
  SELECT cardinality(may.ops)>0 AND NOT EXISTS (SELECT FROM platform.stock_cost_shares s
      JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,addition)
        AND m.effect='receive' AND m.operation_id<>ALL(may.ops)) FROM may
$$;

-- Received lines a cost may be added to: valued, booked, not reversed, and
-- with a cost this person may read.
CREATE FUNCTION north_star_internal.stock_cost_receipts(c uuid,released uuid)
RETURNS TABLE(movement_id uuid,item_id uuid,unit text,quantity numeric,currency text,minor numeric,day date,entry_day date,
  entry_number bigint,effective_at timestamptz,transaction_id uuid,source_line_id uuid)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH may AS MATERIALIZED (SELECT north_star_internal.stock_cost_readable(c,released) AS ops)
  SELECT m.movement_id,m.item_id,m.base_unit_id,m.quantity_delta,k.currency,k.minor_delta,m.business_day,x.accounting_date,
      x.entry_number,m.effective_at,m.transaction_id,m.source_line_id
    FROM may CROSS JOIN platform.inventory_movement_facts m
    JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=
      (m.tenant_id,m.environment_id,m.company_id,coalesce(o.entry_id,r.entry_id))
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND m.effect IN ('receipt','receive') AND m.reversal_of_movement_id IS NULL AND m.disposition='complete' AND m.quantity_delta>0
      AND CASE WHEN m.effect='receive' THEN m.operation_id=ANY(may.ops) ELSE cardinality(may.ops)>0 END
      AND (o.disposition='zeroValue' OR x.entry_id IS NOT NULL)
      AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts b WHERE (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=
        (m.tenant_id,m.environment_id,m.company_id,m.movement_id))
$$;

-- The expense lines of one issued bill that a cost can come from, and what is
-- left of each. The bill posts one journal line per account AND record it was
-- for (0188), so a charge is its journal line, never its account.
CREATE FUNCTION north_star_internal.stock_cost_sources(c uuid,entity text,record uuid)
RETURNS TABLE(entry_id uuid,line_number integer,day date,currency text,account_id uuid,role_id text,code text,label text,
  amount bigint,used bigint,members jsonb)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT x.entry_id,l.line_number,x.accounting_date,l.currency_code,l.account_id,l.role_id,a.account_code,a.label,l.amount,
      coalesce((SELECT sum(z.amount_minor) FROM platform.stock_cost_additions z
        WHERE (z.tenant_id,z.environment_id,z.company_id,z.source_entry_id,z.source_line_number)=
          (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)),0)::bigint,s.members
    FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,company_id,entry_id)
    JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
    JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
    LEFT JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
      (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
    WHERE (x.tenant_id,x.environment_id,x.company_id,x.source_type_id,x.record_id,x.reason_code)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity,record,'openItem.issue')
      AND north_star_internal.fixed_asset_entry_stands(c,x.entry_id)
      AND l.side='D' AND l.role_id=a.kind_role_id AND r.control_subledger_id IS NULL
      AND a.kind_role_id IN ('northstar.ledger:role.expense','northstar.ledger:role.other_expense')
      AND NOT EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id,o.environment_id,o.company_id,o.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id))
$$;

-- A typed amount in the currency's own decimals, above zero or zero; never rounded.
CREATE FUNCTION north_star_internal.stock_cost_minor(value text,scale smallint) RETURNS bigint
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE parts text[]:=regexp_match(btrim(coalesce(value,'')),'^([0-9]{1,13})(?:[.]([0-9]+))?$'); BEGIN
  IF parts IS NULL OR char_length(coalesce(parts[2],''))>scale THEN
    RAISE EXCEPTION 'stockCost.amountInvalid: %',left(coalesce(value,''),40); END IF;
  RETURN (parts[1]||rpad(coalesce(parts[2],''),scale,'0'))::bigint; END $$;

-- Every movement of these items must be valued and in the books: otherwise what the books hold of them cannot be stated.
CREATE FUNCTION north_star_internal.stock_cost_waiting(c uuid,items uuid[]) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.stock_accounting_outcomes o
        USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
        AND m.item_id=ANY(items) AND m.effect NOT IN ('transferIn','transferOut') AND (m.disposition<>'complete' OR o.disposition IS NULL
          OR (o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(m.tenant_id,m.environment_id,m.company_id,m.transaction_id)))))
$$;

-- What adding a cost would do, worked out from the stored facts alone. The
-- review shows it; the write works it out again under its locks and refuses
-- when the digest differs.
CREATE FUNCTION north_star_internal.stock_cost_plan(released uuid,c uuid,entity text,record uuid,args jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  coarse constant numeric:=100000000000000000000; whole constant numeric:=10000000000000000000000000000000000000000;
  b platform.stock_accounting_companies; books platform.ledger_companies; src record; wanted uuid[]; typed jsonb:='{}'; pair text;
  split text:=args->>'split'; amount bigint; scale smallint; day date; r record; lines jsonb:='[]'; weights numeric[]:='{}'; shares numeric[];
  trace jsonb; stocked bigint; stocked_total bigint:=0; exact numeric; n integer:=0; units text[]; charged integer; cost uuid;
  named jsonb; gone jsonb; jobs jsonb:='[]'; parts numeric[]; legs jsonb:='[]'; traces jsonb:='{}'; stands text; plan jsonb; BEGIN
  SELECT * INTO b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN RAISE EXCEPTION 'stockCost.noStockBooks'; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  -- Tax on the bill: whether it belongs in the cost is not decided here (owner, accountant).
  IF EXISTS (SELECT FROM platform.document_tax_assessments a WHERE (a.tenant_id,a.environment_id,a.company_id,a.document_entity_id,a.record_id)=
      (t,e,c,entity,record) AND a.tax_total<>0) THEN RAISE EXCEPTION 'stockCost.taxed'; END IF;
  SELECT count(*) INTO charged FROM north_star_internal.stock_cost_sources(c,entity,record);
  IF charged=0 THEN RAISE EXCEPTION 'stockCost.nothingCharged'; END IF;
  IF charged>1 AND args->>'charge' IS NULL THEN RAISE EXCEPTION 'stockCost.chargeNeeded'; END IF;
  SELECT * INTO src FROM north_star_internal.stock_cost_sources(c,entity,record) s WHERE args->>'charge' IS NULL OR s.line_number::text=args->>'charge';
  IF NOT FOUND THEN RAISE EXCEPTION 'stockCost.chargeNeeded'; END IF;
  SELECT minor_unit INTO STRICT scale FROM platform.ledger_currencies WHERE currency_code=src.currency;
  amount:=north_star_internal.stock_cost_minor(args->>'amount',scale);
  IF amount=0 THEN RAISE EXCEPTION 'stockCost.amountInvalid: %',args->>'amount'; END IF;
  IF amount>src.amount-src.used THEN RAISE EXCEPTION 'stockCost.moreThanLeft: %',src.amount-src.used; END IF;
  IF split IS NULL OR split NOT IN ('value','quantity','typed') THEN RAISE EXCEPTION 'stockCost.splitNeeded'; END IF;
  -- `receipts`: received lines, comma-separated; with a typed split each is `line=amount`.
  FOREACH pair IN ARRAY string_to_array(coalesce(args->>'receipts',''),',') LOOP
    pair:=btrim(pair);
    IF pair !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(=[0-9.]+)?$' OR (split='typed')<>(position('=' IN pair)>0) THEN
      RAISE EXCEPTION 'stockCost.receiptUnavailable'; END IF;
    IF typed ? split_part(pair,'=',1) THEN RAISE EXCEPTION 'stockCost.receiptRepeated'; END IF;
    typed:=typed||jsonb_build_object(split_part(pair,'=',1),split_part(pair,'=',2)); END LOOP;
  SELECT array_agg(k::uuid) INTO wanted FROM jsonb_object_keys(typed) k;
  IF wanted IS NULL THEN RAISE EXCEPTION 'stockCost.receiptNeeded'; END IF;
  IF cardinality(wanted)>200 THEN RAISE EXCEPTION 'stockCost.tooMany'; END IF;
  day:=src.day;
  FOR r IN SELECT * FROM north_star_internal.stock_cost_receipts(c,released) x WHERE x.movement_id=ANY(wanted)
      ORDER BY x.effective_at,x.transaction_id,x.source_line_id,x.movement_id LOOP
    IF r.currency<>src.currency THEN RAISE EXCEPTION 'stockCost.otherCurrency: %',r.currency; END IF;
    n:=n+1; day:=greatest(day,coalesce(r.entry_day,r.day)); units:=units||r.unit;
    weights:=weights||CASE split WHEN 'value' THEN r.minor WHEN 'quantity' THEN trunc(r.quantity*1000000000000000000)
      ELSE north_star_internal.stock_cost_minor(typed->>r.movement_id::text,scale)::numeric END;
    lines:=lines||jsonb_build_object('movement',r.movement_id,'item',r.item_id,'unit',r.unit,'quantity',trim_scale(r.quantity)::text,
      'day',r.day,'entry',r.entry_number,'cost',r.minor::text); END LOOP;
  IF n<>cardinality(wanted) THEN RAISE EXCEPTION 'stockCost.receiptUnavailable'; END IF;
  IF split='quantity' AND (SELECT count(DISTINCT u) FROM unnest(units) u)>1 THEN RAISE EXCEPTION 'stockCost.unitsDiffer'; END IF;
  IF split='typed' THEN
    IF (SELECT sum(w) FROM unnest(weights) w)<>amount THEN
      RAISE EXCEPTION 'stockCost.typedTotal: %',(SELECT sum(w) FROM unnest(weights) w); END IF;
    shares:=weights;
  ELSE
    IF (SELECT sum(w) FROM unnest(weights) w)=0 THEN RAISE EXCEPTION 'stockCost.noValue'; END IF;
    shares:=north_star_internal.stock_cost_allocate(amount,weights); END IF;
  IF north_star_internal.stock_cost_waiting(c,ARRAY(SELECT north_star_internal.stock_cost_items(c,(l->>'item')::uuid) FROM jsonb_array_elements(lines) l)) THEN
    RAISE EXCEPTION 'stockCost.notBooked'; END IF;
  FOR i IN 1..n LOOP
    stocked:=0; stands:=lines#>>ARRAY[(i-1)::text,'item'];
    IF shares[i]>0 THEN
      trace:=north_star_internal.stock_cost_trace(c,(lines#>>ARRAY[(i-1)::text,'movement'])::uuid,(lines#>>ARRAY[(i-1)::text,'item'])::uuid,shares[i]);
      -- Half up on the exact share, after dropping the last digits of its 60.
      exact:=div((trace->>'stays')::numeric+coarse/2,coarse);
      stocked:=div(2*exact+whole,2*whole); stands:=trace->>'stands';
      SELECT traces||coalesce(jsonb_object_agg(g->>'movement',((g->>'part')::numeric+coalesce((traces->>(g->>'movement'))::numeric,0))::text),'{}')
        INTO traces FROM jsonb_array_elements(trace->'gone') g; END IF;
    stocked_total:=stocked_total+stocked;
    lines:=jsonb_set(lines,ARRAY[(i-1)::text],(lines->(i-1))||jsonb_build_object('share',shares[i]::text,'stocked',stocked::text,'stands',stands)); END LOOP;
  -- What is gone, on the record each take named when its action counts costs there (0202).
  IF amount>stocked_total THEN
    SELECT cost_account INTO cost FROM platform.stock_cost_of_sales_accounts WHERE (tenant_id,environment_id,company_id)=(t,e,c);
    IF NOT FOUND THEN RAISE EXCEPTION 'stockCost.noCostOfSales'; END IF;
    SELECT jsonb_agg(jsonb_build_object('entity',g.entity,'record',g.record,'part',g.part::text) ORDER BY g.entity COLLATE "C" NULLS FIRST,g.record),
        array_agg(g.part ORDER BY g.entity COLLATE "C" NULLS FIRST,g.record) INTO jobs,parts FROM (
      SELECT CASE WHEN tagged THEN m.cost_object_entity_id END AS entity,CASE WHEN tagged THEN m.cost_object_record_id END AS record,
          sum(z.carried::numeric) AS part
        FROM jsonb_each_text(traces) z(taken,carried) JOIN platform.inventory_movement_facts m
          ON (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(t,e,c,z.taken::uuid)
        CROSS JOIN LATERAL (SELECT m.effect='issue' AND m.cost_object_record_id IS NOT NULL AND EXISTS (
          SELECT FROM platform.inventory_document_grants g
            CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,g.release_id)#>'{documentStock,operations}') v
            WHERE (g.tenant_id,g.environment_id,g.company_id,g.transaction_id)=(t,e,c,m.transaction_id)
              AND v->>'operationId'=g.operation_id AND v#>'{block,costObjectLink}' IS NOT NULL) AS tagged) named
        GROUP BY 1,2) g;
    IF jobs IS NULL THEN RAISE EXCEPTION 'stockCost.notBooked'; END IF;
    parts:=north_star_internal.stock_cost_allocate(amount-stocked_total,parts);
    SELECT jsonb_agg((j-'part')||jsonb_build_object('amount',parts[i]::text) ORDER BY i) INTO jobs FROM jsonb_array_elements(jobs) WITH ORDINALITY x(j,i); END IF;
  IF stocked_total>0 THEN legs:=legs||jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
    'side','D','amount',stocked_total); END IF;
  SELECT legs||coalesce(jsonb_agg(jsonb_build_object('accountId',cost,'roleId','northstar.ledger:role.cost_of_sales','side','D',
      'amount',(j->>'amount')::bigint)||CASE WHEN j->>'record' IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('costObject',
        jsonb_build_object('dimensionId','costObject','entityId',j->>'entity','recordId',j->>'record')) END ORDER BY i),'[]') INTO legs
    FROM jsonb_array_elements(jobs) WITH ORDINALITY x(j,i) WHERE j->>'amount'<>'0';
  legs:=legs||(jsonb_build_object('accountId',src.account_id,'roleId',src.role_id,'side','C','amount',amount)||
    CASE WHEN src.members IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(src.members) END);
  -- In the period of the bill, or of the goods when they came later. Never into a closed month.
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN
    RAISE EXCEPTION 'stockCost.closed: % %',day,books.closed_through; END IF;
  plan:=jsonb_build_object('company',c,'entity',entity,'record',record,'entry',src.entry_id,'line',src.line_number,'account',src.code,
    'accountLabel',src.label,'currency',src.currency,'scale',scale,'amount',amount::text,'charged',src.amount::text,'used',src.used::text,
    'split',split,'date',day,'lines',lines,'stocked',stocked_total::text,'gone',jobs,'legs',legs);
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- An item's units and cents in this company's books now, the added cents with the goods' own.
CREATE FUNCTION north_star_internal.stock_cost_pool(c uuid,item uuid,OUT units numeric,OUT minor numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(sum(m.quantity_delta),0),coalesce(sum(k.minor_delta),0)+coalesce((SELECT sum(s.stocked_minor) FROM platform.stock_cost_shares s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item)),0)
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item)
      AND m.disposition='complete'
$$;

-- One item's movements with the day each counts in the books: its journal's, or its release's when it
-- waited; the goods' own when it moved no money.
CREATE FUNCTION north_star_internal.stock_cost_booked(c uuid,item uuid)
RETURNS TABLE(day date,minor numeric,reverses uuid,effective_at timestamptz,recorded_at timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(x.accounting_date,north_star_internal.ledger_business_day(c,m.effective_at)),k.minor_delta,m.reversal_of_movement_id,m.effective_at,m.recorded_at
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=
      (m.tenant_id,m.environment_id,m.company_id,coalesce(o.entry_id,r.entry_id))
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item) AND m.effect NOT IN ('transferIn','transferOut')
$$;

-- The least the books held of one item at the end of `since` or of any day after it, the added cents included.
CREATE FUNCTION north_star_internal.stock_cost_lowest(c uuid,item uuid,since date) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH changes AS (SELECT b.day,b.minor FROM north_star_internal.stock_cost_booked(c,item) b
    UNION ALL SELECT a.accounting_date,s.stocked_minor
      FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item)),
  days AS (SELECT sum(sum(minor)) OVER (ORDER BY greatest(day,since)) AS held FROM changes GROUP BY greatest(day,since))
  SELECT coalesce(min(held),0) FROM days
$$;

-- What undoing one addition would do, and why it may not.
CREATE FUNCTION north_star_internal.stock_cost_undo_plan(c uuid,entity text,record uuid,addition uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.stock_cost_additions; books platform.ledger_companies; undone date; plan jsonb; BEGIN
  SELECT * INTO a FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.addition_id,x.source_entity_id,x.source_record_id)=
    (t,e,c,addition,entity,record) AND x.undoes IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockCost.additionUnavailable'; END IF;
  IF NOT north_star_internal.stock_cost_standing(c,addition) THEN RAISE EXCEPTION 'stockCost.alreadyUndone'; END IF;
  -- Merged into another part since: the cents went along, and nothing brings them back.
  IF EXISTS (SELECT FROM platform.stock_cost_shares s JOIN platform.inventory_movement_facts m
        ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(s.tenant_id,s.environment_id,s.company_id,s.item_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition) AND s.stocked_minor<>0
        AND m.effect='mergeOut' AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)) THEN
    RAISE EXCEPTION 'stockCost.mergedSince'; END IF;
  -- Cents that went into stock leave only while no stock of that item left after them.
  IF EXISTS (SELECT FROM platform.stock_cost_shares s JOIN platform.inventory_movement_facts m
        ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(s.tenant_id,s.environment_id,s.company_id,s.item_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition) AND s.stocked_minor<>0
        AND m.effect NOT IN ('transferIn','transferOut') AND m.reversal_of_movement_id IS NULL AND m.quantity_delta<0
        AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)
        AND coalesce((SELECT sum(r.quantity_delta) FROM platform.inventory_movement_facts r
          WHERE (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta) THEN
    RAISE EXCEPTION 'stockCost.stockLeftSince'; END IF;
  -- What came back since but waits for the books is not in the stock account yet.
  IF north_star_internal.stock_cost_waiting(c,ARRAY(SELECT s.item_id FROM platform.stock_cost_shares s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition))) THEN RAISE EXCEPTION 'stockCost.notBooked'; END IF;
  -- On the day of the cost; when stock went out with it and came back since, on the day it was all
  -- back in the books: before that day the stock account needs those cents.
  SELECT greatest(a.accounting_date,max(b.day)) INTO undone FROM platform.stock_cost_shares s
    CROSS JOIN LATERAL north_star_internal.stock_cost_booked(c,s.item_id) b
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition) AND s.stocked_minor<>0
      AND b.reverses IS NOT NULL AND (b.effective_at,b.recorded_at)>(s.effective_at,s.recorded_at);
  -- Goods sent back to the supplier since left at their own cost, so on some day the rest may have been
  -- worth less than these cents, even when goods or another cost that came later hide it now.
  IF EXISTS (SELECT FROM (SELECT s.item_id,sum(s.stocked_minor) AS added FROM platform.stock_cost_shares s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition) AND s.stocked_minor<>0 GROUP BY s.item_id) z
      WHERE north_star_internal.stock_cost_lowest(c,z.item_id,undone)<z.added) THEN
    RAISE EXCEPTION 'stockCost.undoLeavesLess'; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF books.closed_through IS NOT NULL AND undone<=books.closed_through THEN
    RAISE EXCEPTION 'stockCost.closed: % %',undone,books.closed_through; END IF;
  plan:=jsonb_build_object('addition',addition,'entry',a.entry_id,'currency',a.currency_code,'scale',a.minor_scale,'amount',a.amount_minor::text,
    'date',undone,'stocked',(SELECT sum(s.stocked_minor)::text FROM platform.stock_cost_shares s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition)));
  -- The stocked part is a cost: it follows from the addition, so the digest need not carry it to somebody it is withheld from.
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to((plan-'stocked')::text,'UTF8')),'hex')); END $$;

-- An instant inside one business day of the company, for a writer that dates by instants.
CREATE FUNCTION north_star_internal.stock_cost_instant(c uuid,day date) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE at timestamptz; BEGIN
  FOR i IN 0..47 LOOP
    at:=(day::timestamp AT TIME ZONE 'UTC')+make_interval(hours=>12+CASE WHEN i%2=0 THEN i/2 ELSE -(i+1)/2 END);
    IF north_star_internal.ledger_business_day(c,at)=day THEN RETURN at; END IF; END LOOP;
  RAISE EXCEPTION 'ledger.dateBasisRefused'; END $$;

-- The locks both acts take before they read anything they rely on: the items
-- (as every stock posting does, ascending), then the company's books row, so
-- no stock posting of these items and no journal of this company runs beside.
CREATE FUNCTION north_star_internal.stock_cost_lock(released uuid,c uuid,items uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  storage jsonb:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target'); tab text; BEGIN
  SELECT i->>'physicalTableName' INTO STRICT tab FROM jsonb_array_elements(storage->'entities') f JOIN jsonb_array_elements(storage->'entities') i
    ON i->>'entityId'=split_part(f->>'entityId',':',1)||':entity.item' WHERE f ? 'factStorage';
  EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id)=($1,$2) AND record_id=ANY($3)
    ORDER BY record_id FOR NO KEY UPDATE) held',tab) USING t,e,items;
  PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR NO KEY UPDATE; END $$;

-- The one journal of an addition or its undo, claimed for the stock account.
CREATE FUNCTION north_star_internal.stock_cost_journal(released uuid,c uuid,id uuid,cur text,day date,legs jsonb,original uuid,reason text)
RETURNS uuid LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE at timestamptz:=north_star_internal.stock_cost_instant(c,day); prov jsonb:=jsonb_build_object('sourceTypeId','northstar.stock:costAddition',
    'recordId',id,'sourceHeaderRevision',1,'sourceLineSetVersion',1,'ruleId','stockCost/v1','ruleVersion',1,'reasonCode',reason); BEGIN
  INSERT INTO platform.stock_cost_claims(tenant_id,environment_id,company_id,release_id,original_entry_id,inputs_digest)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,released,original,
      north_star_internal.ledger_entry_digest(c,'posting',cur,day,legs,prov));
  RETURN north_star_internal.ledger_write_entry(released,c,'posting',jsonb_build_object('instant',
    to_char(at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),cur,CASE WHEN original IS NULL THEN legs END,prov,original); END $$;

CREATE FUNCTION north_star_internal.stock_cost_add(released uuid,operation text,c uuid,entity text,record uuid,args jsonb,
  digest text,invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  who uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; plan jsonb; id uuid:=gen_random_uuid(); entry uuid; at timestamptz; BEGIN
  PERFORM north_star_internal.stock_cost_lock(released,c,ARRAY(SELECT DISTINCT i FROM platform.inventory_movement_facts m
    CROSS JOIN LATERAL north_star_internal.stock_cost_items(c,m.item_id) i
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)
      AND m.movement_id::text=ANY(SELECT btrim(split_part(p,'=',1)) FROM unnest(string_to_array(coalesce(args->>'receipts',''),',')) p)));
  plan:=north_star_internal.stock_cost_plan(released,c,entity,record,args);
  IF digest IS DISTINCT FROM plan->>'digest' THEN RAISE EXCEPTION 'stockCost.reviewChanged'; END IF;
  at:=date_trunc('milliseconds',clock_timestamp());
  entry:=north_star_internal.stock_cost_journal(released,c,id,plan->>'currency',(plan->>'date')::date,plan->'legs',NULL,'stock.costAdded');
  INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,release_id,operation_id,source_entity_id,
      source_record_id,source_entry_id,source_line_number,currency_code,minor_scale,amount_minor,split,entry_id,accounting_date,
      principal_id,invocation_id,recorded_at)
    VALUES(t,e,c,id,released,operation,entity,record,(plan->>'entry')::uuid,(plan->>'line')::integer,plan->>'currency',
      (plan->>'scale')::smallint,(plan->>'amount')::bigint,plan->>'split',entry,(plan->>'date')::date,who,invocation,at);
  INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,
      effective_at,recorded_at)
    SELECT t,e,c,id,(l->>'movement')::uuid,(l->>'stands')::uuid,(l->>'share')::bigint,(l->>'stocked')::bigint,p.effective_at,greatest(at,p.recorded_at)
      FROM jsonb_array_elements(plan->'lines') l CROSS JOIN LATERAL north_star_internal.stock_cost_place(c,(l->>'stands')::uuid) p;
  RETURN jsonb_build_object('id',id,'entry',entry,'amount',plan->>'amount','currency',plan->>'currency'); END $$;

-- The end of an item's book: after its last movement and its last added cost.
CREATE FUNCTION north_star_internal.stock_cost_place(c uuid,item uuid,OUT effective_at timestamptz,OUT recorded_at timestamptz)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT max(x.effective_at),max(x.recorded_at) FROM (
    SELECT m.effective_at,m.recorded_at FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item)
    UNION ALL SELECT s.effective_at,s.recorded_at FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item)) x
$$;

CREATE FUNCTION north_star_internal.stock_cost_undo(released uuid,operation text,c uuid,entity text,record uuid,addition uuid,
  digest text,invocation uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  who uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; a platform.stock_cost_additions; plan jsonb; legs jsonb;
  id uuid:=gen_random_uuid(); entry uuid; at timestamptz; BEGIN
  PERFORM north_star_internal.stock_cost_lock(released,c,ARRAY(SELECT DISTINCT s.item_id FROM platform.stock_cost_shares s
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition)));
  plan:=north_star_internal.stock_cost_undo_plan(c,entity,record,addition);
  IF digest IS DISTINCT FROM plan->>'digest' THEN RAISE EXCEPTION 'stockCost.reviewChanged'; END IF;
  SELECT * INTO STRICT a FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.addition_id)=(t,e,c,addition);
  -- The legs exactly as the writer mirrors them, for the claim's digest.
  SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
      'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
      CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END ORDER BY l.line_number) INTO legs
    FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
      ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,c,a.entry_id);
  at:=date_trunc('milliseconds',clock_timestamp());
  entry:=north_star_internal.stock_cost_journal(released,c,id,a.currency_code,(plan->>'date')::date,legs,a.entry_id,'stock.costUndone');
  INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,undoes,release_id,operation_id,source_entity_id,
      source_record_id,source_entry_id,source_line_number,currency_code,minor_scale,amount_minor,split,entry_id,accounting_date,
      principal_id,invocation_id,recorded_at)
    VALUES(t,e,c,id,addition,released,operation,entity,record,a.source_entry_id,a.source_line_number,a.currency_code,a.minor_scale,
      -a.amount_minor,a.split,entry,(plan->>'date')::date,who,invocation,at);
  INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,
      effective_at,recorded_at)
    SELECT t,e,c,id,s.movement_id,s.item_id,-s.share_minor,-s.stocked_minor,p.effective_at,greatest(at,p.recorded_at)
      FROM platform.stock_cost_shares s CROSS JOIN LATERAL north_star_internal.stock_cost_place(c,s.item_id) p
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,addition);
  RETURN jsonb_build_object('id',id,'entry',entry,'amount',plan->>'amount','currency',plan->>'currency'); END $$;

-- Whoever writes a movement: an arrival that carries an added cost is not void
-- before that cost is taken out (its goods may go back to the supplier, by
-- another action: they leave at their own cents and the cost stays on the rest,
-- never on none, see the outcome guard), nothing is posted into the book before an
-- added cost that already counted what was there, and nothing that leaves is
-- dated before the day of an added cost it would carry: that cost is not in the
-- stock account yet (the rule of `stockAccounting.beforeFunding`, 0169).
CREATE FUNCTION north_star_internal.stock_cost_movement_guard() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE cost platform.stock_cost_additions; BEGIN
  IF NEW.reversal_of_movement_id IS NOT NULL AND EXISTS (SELECT FROM platform.stock_cost_shares s
      JOIN platform.inventory_movement_facts o USING (tenant_id,environment_id,company_id,movement_id)
      WHERE o.operation_id=NEW.operation_id AND (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.reversal_of_movement_id)
        AND north_star_internal.stock_cost_standing(NEW.company_id,s.addition_id)) THEN RAISE EXCEPTION 'stockCost.receiptHasCost'; END IF;
  IF EXISTS (SELECT FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.item_id) AND (s.effective_at,s.recorded_at)>(NEW.effective_at,NEW.recorded_at)) THEN
    RAISE EXCEPTION 'stockAccounting.costOrder'; END IF;
  -- Only for an item with such cents: a company without books has no accounting day to ask for.
  IF NEW.quantity_delta<0 AND EXISTS (SELECT FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=
      (NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.item_id) AND s.stocked_minor<>0) THEN
    SELECT a.* INTO cost FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.item_id)
        AND s.stocked_minor<>0 AND a.accounting_date>north_star_internal.ledger_business_day(NEW.company_id,NEW.effective_at)
        AND north_star_internal.stock_cost_standing(NEW.company_id,a.addition_id)
      ORDER BY a.accounting_date DESC,a.addition_id LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'stockCost.beforeCost: % %',cost.accounting_date,coalesce((SELECT north_star_internal.stock_cost_names(
        NEW.company_id,p.release_id,cost.source_entity_id,ARRAY[cost.source_record_id])->>cost.source_record_id::text
      FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(NEW.tenant_id,NEW.environment_id)),''); END IF; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER stock_cost_movement_guard BEFORE INSERT ON platform.inventory_movement_facts
  FOR EACH ROW WHEN (NEW.effect NOT IN ('transferIn','transferOut')) EXECUTE FUNCTION north_star_internal.stock_cost_movement_guard();

-- However goods leave, an added cost never stays behind on none: asked when the posting's cents are decided.
CREATE FUNCTION north_star_internal.stock_cost_outcome_guard() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM (SELECT DISTINCT m.item_id FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.transaction_id)
          AND m.quantity_delta<0 AND EXISTS (SELECT FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=
            (m.tenant_id,m.environment_id,m.company_id,m.item_id))) i
      CROSS JOIN LATERAL north_star_internal.stock_cost_pool(NEW.company_id,i.item_id) p WHERE p.minor<0 OR (p.units=0 AND p.minor<>0)) THEN
    RAISE EXCEPTION 'stockCost.returnLeavesCost'; END IF;
  RETURN NULL; END $$;
CREATE TRIGGER stock_cost_outcome_guard AFTER INSERT ON platform.stock_accounting_outcomes
  FOR EACH ROW WHEN (NEW.disposition<>'neutralTransfer') EXECUTE FUNCTION north_star_internal.stock_cost_outcome_guard();

-- A bill whose cost is in stock is not voided before that cost is taken out again.
CREATE FUNCTION north_star_internal.stock_cost_source_guard() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF EXISTS (SELECT FROM platform.ledger_entries x JOIN platform.stock_cost_additions a
        ON (a.tenant_id,a.environment_id,a.company_id,a.source_entry_id)=(x.tenant_id,x.environment_id,x.company_id,x.entry_id)
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id)
        AND (x.entry_id=NEW.reverses_entry_id OR (NEW.reason_code='openItem.void' AND x.reason_code='openItem.issue'
          AND (x.source_type_id,x.record_id)=(NEW.source_type_id,NEW.record_id)))
        AND north_star_internal.stock_cost_standing(NEW.company_id,a.addition_id)) THEN RAISE EXCEPTION 'stockCost.sourceInUse'; END IF;
  RETURN NEW; END $$;
CREATE TRIGGER stock_cost_source_guard BEFORE INSERT ON platform.ledger_entries
  FOR EACH ROW WHEN (NEW.reverses_entry_id IS NOT NULL OR NEW.reason_code='openItem.void')
  EXECUTE FUNCTION north_star_internal.stock_cost_source_guard();

-- The added cents of a company, as the replay reads them beside the movements.
CREATE FUNCTION north_star_internal.stock_cost_facts(c uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_agg(jsonb_build_object('id',s.addition_id::text||':'||s.movement_id::text,'addition',s.addition_id,'movement',s.movement_id,
      'item',s.item_id,'effectiveAt',to_char(s.effective_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'recordedAt',to_char(s.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),'currency',a.currency_code,
      'minorScale',a.minor_scale,'minorDelta',s.stocked_minor::text) ORDER BY s.effective_at,s.recorded_at,s.addition_id,s.movement_id)
    FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND s.stocked_minor<>0
$$;

-- The two reads of the book, each with the added cents beside the facts. With none, their answer is byte for byte as before.
ALTER FUNCTION north_star_internal.inventory_book_history(text,uuid,uuid) RENAME TO inventory_book_history_movements;
REVOKE ALL ON FUNCTION north_star_internal.inventory_book_history_movements(text,uuid,uuid) FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE FUNCTION north_star_internal.inventory_book_history(op text,c uuid,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT book||CASE WHEN added IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('additions',added) END
    FROM north_star_internal.inventory_book_history_movements(op,c,r) book CROSS JOIN LATERAL (
      SELECT CASE WHEN book IS NOT NULL THEN north_star_internal.stock_cost_facts(c) END) x(added)
$$;
REVOKE ALL ON FUNCTION north_star_internal.inventory_book_history(text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.inventory_book_history(text,uuid,uuid) TO north_star_module_runtime;

-- For the value page: nothing of an item with a withheld cost, not even that a cost was added.
ALTER FUNCTION north_star_internal.inventory_value_costs(uuid,uuid) RENAME TO inventory_value_costs_movements;
REVOKE ALL ON FUNCTION north_star_internal.inventory_value_costs_movements(uuid,uuid) FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE FUNCTION north_star_internal.inventory_value_costs(c uuid,r uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT book||CASE WHEN added IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('additions',added) END
    FROM north_star_internal.inventory_value_costs_movements(c,r) book CROSS JOIN LATERAL (
      SELECT jsonb_agg(f) FROM jsonb_array_elements(north_star_internal.stock_cost_facts(c)) f WHERE book IS NOT NULL AND NOT EXISTS (
        SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,(f->>'item')::uuid)
          AND book->'withheld' ? m.movement_id::text)) x(added)
$$;
REVOKE ALL ON FUNCTION north_star_internal.inventory_value_costs(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.inventory_value_costs(uuid,uuid) TO north_star_module_runtime;

-- The independent check: the facts now hold the added cents too, and each
-- addition is compared with its own journal entry.
ALTER FUNCTION north_star_internal.stock_books_reconcile(uuid) RENAME TO stock_books_reconcile_movements;
CREATE FUNCTION north_star_internal.stock_books_reconcile(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH added AS (SELECT a.addition_id,a.currency_code AS code,a.amount_minor,a.entry_id,sum(s.stocked_minor)::bigint AS stocked,
      sum(s.share_minor)::bigint AS shared,(array_agg(s.movement_id ORDER BY s.effective_at,s.recorded_at,s.movement_id))[1] AS movement,
      (SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE l.role_id='northstar.ledger:role.inventory_asset'),0)
        FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(a.tenant_id,a.environment_id,a.company_id,a.entry_id)) AS booked
    FROM platform.stock_cost_additions a LEFT JOIN platform.stock_cost_shares s USING (tenant_id,environment_id,company_id,addition_id)
    WHERE (a.tenant_id,a.environment_id,a.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
    GROUP BY a.tenant_id,a.environment_id,a.company_id,a.addition_id,a.currency_code,a.amount_minor,a.entry_id),
  per AS (SELECT code,sum(stocked)::bigint AS minor,(array_agg(movement) FILTER (WHERE stocked IS DISTINCT FROM booked OR shared IS DISTINCT FROM amount_minor))[1] AS wrong
    FROM added GROUP BY code)
  SELECT r.currency_code,r.fact_minor+coalesce(p.minor,0),r.asset_minor,r.held_minor,r.entitlement_minor,r.clearing_minor,
      coalesce(r.first_movement,p.wrong),r.difference+coalesce(p.minor,0)
    FROM north_star_internal.stock_books_reconcile_movements(c) r LEFT JOIN per p ON p.code=r.currency_code ORDER BY r.currency_code
$$;

-- 0258 whole; only the item's book reads the added cents too (`book`, and the
-- distinct-movement count that leaves them out).
CREATE OR REPLACE FUNCTION north_star_internal.stock_ship_relief(t uuid,e uuid,c uuid,tx uuid) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE quantum constant numeric:=1000000000000000000; pools jsonb; cur text; minor_digits smallint;
  document boolean; valid boolean; expected bigint; written bigint; denom numeric; shared_d numeric:=1; BEGIN
  IF t IS DISTINCT FROM north_star_internal.trusted_tenant_id() OR e IS DISTINCT FROM north_star_internal.trusted_environment_id()
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;

  document:=EXISTS (SELECT FROM platform.inventory_movement_facts
    WHERE (tenant_id,environment_id,company_id,transaction_id,effect)=(t,e,c,tx,'issue'));
  -- Include every affected item's history across locations. A neutral transfer cannot fund
  -- relief. Any missing evidence, unbooked dependency or mixed currency refuses the document.
  WITH demand AS (
    SELECT item_id,min(base_unit_id) AS unit,-sum(quantity_delta) AS needed,count(*) AS lines,
      count(DISTINCT base_unit_id)=1 AND bool_and(effect=CASE WHEN document THEN 'issue' ELSE 'shipment' END AND disposition='complete'
        AND quantity_delta<0 AND reversal_of_movement_id IS NULL) AS fresh
    FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)
    GROUP BY item_id
  ), book AS (
    SELECT m.item_id,m.movement_id,m.quantity_delta,k.currency,k.minor_scale,k.minor_delta,
      m.effect IN ('transferIn','transferOut') AS transfer,
      m.base_unit_id=d.unit AND CASE WHEN m.effect IN ('transferIn','transferOut')
        THEN m.disposition='quantityOnly' AND o.disposition='neutralTransfer' AND k.movement_id IS NULL
        ELSE m.effect IN ('receipt','shipment','issue','return','receive','mergeOut','mergeIn') AND m.disposition='complete'
          AND k.covered_quantity_delta=north_star_internal.stock_rational_of(m.quantity_delta)
          AND k.minor_delta*m.quantity_delta>=0 AND k.currency=o.currency_code AND k.minor_scale=lc.minor_unit
          AND m.movement_id=ANY(o.movement_ids)
          AND (o.disposition='posted' OR (o.disposition='zeroValue' AND (k.minor_delta=0 OR m.effect IN ('mergeOut','mergeIn')))
            OR (o.disposition='held' AND r.entry_id IS NOT NULL AND r.currency_code=k.currency)) END AS funded,
      false AS added,m.disposition<>'quantityOnly' AS valued,m.effective_at AS k1,m.recorded_at AS k2,
      (CASE WHEN m.effect='receipt' THEN 'goodsReceipt' WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN 'documentStock' ELSE m.effect END) COLLATE "C" AS k3,
      (CASE WHEN m.effect IN ('issue','return','receive','mergeOut','mergeIn') THEN m.transaction_id ELSE m.source_record_id END) AS k4,m.source_line_id AS k5,
      m.effect COLLATE "C" AS k6
    FROM platform.inventory_movement_facts m JOIN demand d ON d.item_id=m.item_id
    LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.ledger_currencies lc ON lc.currency_code=k.currency
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.transaction_id<>tx
    UNION ALL
    -- FREIGHT-COST-1: the cents added to received lines, each at its own place.
    SELECT s.item_id,s.movement_id,0,a.currency_code,a.minor_scale,s.stocked_minor,false,a.minor_scale=lc.minor_unit,true,true,
      s.effective_at,s.recorded_at,'stockCost' COLLATE "C",s.addition_id,s.movement_id,'cost' COLLATE "C"
    FROM platform.stock_cost_shares s JOIN demand d ON d.item_id=s.item_id
    JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
    JOIN platform.ledger_currencies lc ON lc.currency_code=a.currency_code
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c)
  ), history AS (
    SELECT *,sum(quantity_delta) FILTER (WHERE valued) OVER book_order AS running_q,
      sum(minor_delta) OVER book_order AS running_minor
    FROM book WINDOW book_order AS (PARTITION BY item_id ORDER BY k1,k2,k3 COLLATE "C",k4,k5,k6 COLLATE "C",movement_id)
  ), balances AS (
    SELECT item_id,min(currency) AS currency,min(minor_scale) AS digits,
      sum(quantity_delta) AS available,sum(minor_delta) AS capacity,
      count(*) FILTER (WHERE NOT added)=count(DISTINCT movement_id) FILTER (WHERE NOT added) AND count(DISTINCT currency)=1
        AND coalesce(sum(quantity_delta) FILTER (WHERE transfer),0)=0
        AND bool_and(funded IS TRUE AND (transfer OR (running_q>=0 AND running_minor>=0
          AND (running_q<>0 OR running_minor=0))) IS TRUE) AS complete
    FROM history GROUP BY item_id
  )
  SELECT jsonb_agg(jsonb_build_object('item',d.item_id,'qty',trunc(b.available*quantum),
      'capacity',b.capacity,'exhausted',d.needed=b.available)),min(b.currency),min(b.digits),sum(d.lines),
    count(DISTINCT b.currency)=1 AND bool_and((d.fresh AND b.complete AND b.capacity>=0 AND d.needed<=b.available) IS TRUE)
    INTO pools,cur,minor_digits,expected,valid
    FROM demand d LEFT JOIN balances b USING(item_id);
  IF valid IS NOT TRUE OR cur IS NULL OR minor_digits IS NULL THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;

  -- The common denominator makes both the half-up target and every remainder
  -- comparison exact. Bound its size before products approach numeric's limit.
  FOR denom IN SELECT DISTINCT p.qty FROM jsonb_to_recordset(pools) p(qty numeric,exhausted boolean)
      WHERE NOT p.exhausted LOOP
    shared_d:=lcm(shared_d,denom);
    IF length(shared_d::text)>32768 THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF; END LOOP;

  -- As in allocateRelief, exhausted items each return exactly their remaining cents.
  -- The open items share one round. Skip a row when its item's capacity is spent.
  WITH exact AS (
    SELECT m.movement_id,m.source_line_id,m.quantity_delta,p.item,p.capacity,
      CASE WHEN p.exhausted THEN p.item END AS bucket,
      CASE WHEN p.exhausted THEN p.qty ELSE shared_d END AS divisor,
      p.capacity*quantum AS unit_n,p.qty*('1'||repeat('0',minor_digits))::numeric AS value_d,
      trunc(m.quantity_delta*quantum)*p.capacity AS value_n,p.qty
    FROM platform.inventory_movement_facts m
    JOIN jsonb_to_recordset(pools) p(item uuid,qty numeric,capacity numeric,exhausted boolean) ON p.item=m.item_id
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
  ), shares AS (
    SELECT *,div(-value_n,qty) AS base_minor,mod(-value_n,qty)*div(divisor,qty) AS remainder_n,
      gcd(unit_n,value_d) AS unit_g,gcd(value_n,value_d) AS value_g
    FROM exact
  ), candidates AS (
    SELECT *,remainder_n>0 AND row_number() OVER (PARTITION BY item ORDER BY remainder_n DESC,source_line_id)
      <=capacity-sum(base_minor) OVER (PARTITION BY item) AS eligible,
      div(2*sum(remainder_n) OVER (PARTITION BY bucket)+divisor,2*divisor) AS residual
    FROM shares
  ), ranked AS (
    SELECT *,row_number() OVER (PARTITION BY bucket ORDER BY eligible DESC,remainder_n DESC,source_line_id) AS rank
    FROM candidates
  ), calculated(movement_id,minor_delta,covered_quantity_delta,unit_cost,value_delta) AS (
    SELECT movement_id,-base_minor-CASE WHEN rank<=residual THEN 1 ELSE 0 END,
      north_star_internal.stock_rational_of(quantity_delta),
      jsonb_build_object('n',div(unit_n,unit_g)::text,'d',div(value_d,unit_g)::text),
      jsonb_build_object('n',div(value_n,value_g)::text,'d',div(value_d,value_g)::text)
    FROM ranked WHERE eligible OR rank>residual
  ), inserted AS (
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
      minor_delta,covered_quantity_delta,unit_cost,value_delta)
    SELECT t,e,c,movement_id,cur,minor_digits,minor_delta,covered_quantity_delta,unit_cost,value_delta
      FROM calculated WHERE NOT document RETURNING movement_id
  )
  -- Documents already froze the reviewed components. Compare every line to
  -- the same funded allocation used by shipments, without overwriting it.
  SELECT CASE WHEN document THEN (SELECT count(*) FROM calculated v JOIN platform.inventory_cost_components k
      ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id,k.currency)=(t,e,c,v.movement_id,cur)
      AND (k.minor_scale,k.minor_delta,k.covered_quantity_delta,k.unit_cost,k.value_delta)=
          (minor_digits,v.minor_delta,v.covered_quantity_delta,v.unit_cost,v.value_delta))
    ELSE (SELECT count(*) FROM inserted) END INTO written;
  IF written<>expected THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  RETURN cur; END $$;

-- 0258 whole, but for the added cents of the part that is merged away: they are in what leaves it.
CREATE OR REPLACE FUNCTION north_star_internal.stock_book_merge(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; tx uuid:=a.transaction_id;
  keep uuid:=(a.reviewed#>>'{merge,into}')::uuid; cur text; ids uuid[]; books platform.ledger_companies; day date; BEGIN
  IF a.book_plan IS NULL OR NOT a.reviewed @> '{"stockJournal":true}' THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF;
  SELECT min(k.currency),array_agg(m.movement_id ORDER BY m.source_line_id) INTO cur,ids FROM platform.inventory_movement_facts m
    LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  IF cur IS NULL OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      AND (m.disposition<>'complete' OR m.effect NOT IN ('mergeOut','mergeIn') OR m.item_id NOT IN (a.source_record_id,keep)
        OR north_star_internal.inventory_cost_matches(a,m) IS NOT TRUE))
    -- Every valued movement of either part is in this one currency, and none waits for its journal.
    OR EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.item_id IN (a.source_record_id,keep)
        AND (k.currency<>cur OR (o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases r
          WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,m.transaction_id)))))
    OR (SELECT (coalesce(sum(k.minor_delta),0)+coalesce((SELECT sum(s.stocked_minor) FROM platform.stock_cost_shares s
          WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=(t,e,c,a.source_record_id)),0),coalesce(sum(m.quantity_delta) FILTER (WHERE m.disposition='complete'),0))=(0,0)
      FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,a.source_record_id)) IS NOT TRUE
    THEN RAISE EXCEPTION 'stockAccounting.costHoldRefused'; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  SELECT north_star_internal.ledger_business_day(c,m.effective_at) INTO day FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) LIMIT 1;
  IF day<books.books_start OR day<=books.closed_through THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
    VALUES(t,e,c,tx,a.grant_id,pg_current_xact_id());
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,movement_ids)
    VALUES(t,e,c,tx,'zeroValue',cur,0,ids); END $$;

-- 0164 whole (named so in 0248), its last look with the added cents: what freight brought in, a sale already took out.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_receive_whole(a platform.inventory_legacy_grants,tx uuid,costs jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; image jsonb:=a.reviewed;
  instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz; revision bigint:=(a.reviewed->>'revision')::bigint+1;
  b platform.stock_accounting_companies; books platform.ledger_companies; cur text; scale smallint; total bigint;
  original uuid; source platform.stock_accounting_outcomes; held text; entry uuid; ids uuid[]; carries boolean;
  shipping boolean:=image->>'effect'='shipment'; counter_account uuid; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF shipping THEN
    SELECT cost_account INTO STRICT counter_account FROM platform.stock_cost_of_sales_accounts
      WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  ELSE counter_account:=b.clearing_account; END IF;
  IF NOT EXISTS (SELECT FROM platform.inventory_movement_facts WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,tx)
      AND reversal_of_movement_id IS NOT NULL) THEN
    IF shipping THEN
      cur:=north_star_internal.stock_ship_relief(t,e,c,tx);
    ELSE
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
            FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) lines) ranked; END IF;
  ELSE
    -- A full mirror of exactly one booked transaction: every original movement, its exact quantity, nothing else.
    SELECT min(o.transaction_id::text)::uuid INTO original FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,original);
    IF source.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases
        WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,original)) THEN RAISE EXCEPTION 'stockAccounting.heldReversal'; END IF;
    IF source.disposition IS NULL OR source.disposition='neutralTransfer' THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    IF EXISTS (SELECT FROM (SELECT o.movement_id,o.quantity_delta,o.disposition,o.effect,o.item_id,o.location_id,o.base_unit_id,o.reversal_of_movement_id FROM platform.inventory_movement_facts o
          WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,original)) o
        FULL JOIN (SELECT m.reversal_of_movement_id,m.quantity_delta,m.item_id,m.location_id,m.base_unit_id,m.effect,
            count(*) OVER (PARTITION BY m.reversal_of_movement_id) AS copies FROM platform.inventory_movement_facts m
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) m ON m.reversal_of_movement_id=o.movement_id
        WHERE o.movement_id IS NULL OR m.reversal_of_movement_id IS NULL OR m.quantity_delta<>-o.quantity_delta
          OR o.disposition<>'complete' OR o.reversal_of_movement_id IS NOT NULL OR m.copies<>1
          OR (o.effect,o.item_id,o.location_id,o.base_unit_id) IS DISTINCT FROM (m.effect,m.item_id,m.location_id,m.base_unit_id))
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    IF NOT shipping THEN
      PERFORM north_star_internal.stock_require_receipt_returnable(t,e,c,original); END IF;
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
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=(t,e,c,source.transaction_id)));
    -- No receipt reversal may leave an already relieved pool in deficit, or
    -- strand asset value after its last unit. A shipment mirror restores the
    -- stored cents and units. Neither operation re-prices earlier movements.
    -- The added cents stand on the item's own line in stock_cost_shares, and a sale took its part of them inside its own cents.
    IF NOT shipping THEN
      SELECT bool_or(z.units=0 AND z.added<>0) INTO carries FROM (SELECT sum(m.quantity_delta) AS units,sum(k.minor_delta) AS minor,
          coalesce((SELECT sum(s.stocked_minor) FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions v USING (tenant_id,environment_id,company_id,addition_id)
            WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id,v.currency_code)=(t,e,c,m.item_id,cur)),0) AS added
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,k.currency)=(t,e,c,cur)
        AND m.item_id IN (SELECT x.item_id FROM platform.inventory_movement_facts x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx))
      GROUP BY m.item_id) z WHERE z.units<0 OR z.added+z.minor<0 OR (z.units=0 AND z.added+z.minor<>0); END IF;
    IF carries THEN RAISE EXCEPTION 'stockCost.voidLeavesCost'; END IF;
    IF carries IS NOT NULL THEN RAISE EXCEPTION 'stockAccounting.voidValue'; END IF;
    IF NOT shipping THEN
    -- X22 A8 (BILL-CLAIM amendment 3): the original entitlements FOR UPDATE, ascending, after the source
    -- entry and before closed-through, so a bill claiming them and this retirement serialize.
    PERFORM FROM platform.stock_clearing_entitlements r WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c)
      AND r.movement_id IN (SELECT m.reversal_of_movement_id FROM platform.inventory_movement_facts m
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx))
      ORDER BY r.movement_id FOR UPDATE; END IF; END IF;
  -- Check after all reads which can accept a hold release. At READ COMMITTED
  -- a release can become visible during relief; once read, it is immutable.
  -- Validate its day before any decision, including a zero-value decision.
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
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
      AND account_id IN (b.asset_account,counter_account))<>2 THEN held:='missingMap'; END IF;
  IF held IS NULL THEN
    entry:=north_star_internal.stock_books_write(a.release_id,c,tx,cur,instant,original,
      CASE WHEN shipping AND original IS NULL THEN 'stock.shipment'
           WHEN shipping THEN 'stock.shipmentMirror'
           WHEN original IS NULL THEN 'stock.receipt' ELSE 'stock.receiptMirror' END,revision); END IF;
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,hold_reason,mirror_of,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN held IS NULL THEN 'posted' ELSE 'held' END,cur,total,entry,held,source.transaction_id,ids);
  -- A mirror retires every original entitlement now, booked or held, so no bill can claim reversed goods.
  IF source.transaction_id IS NOT NULL AND NOT shipping THEN
    INSERT INTO platform.stock_clearing_retirements(tenant_id,environment_id,company_id,movement_id,reversal_movement_id,
      transaction_id,currency_code,reversal_entry_id)
      SELECT t,e,c,r.movement_id,m.movement_id,tx,cur,entry FROM platform.inventory_movement_facts m
        JOIN platform.stock_clearing_entitlements r ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,m.reversal_of_movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) ORDER BY r.movement_id;
    IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND k.minor_delta<>0
          AND NOT EXISTS (SELECT FROM platform.stock_clearing_retirements x
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.reversal_movement_id)=(t,e,c,m.movement_id)))
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF; END IF; END $$;

-- 0248 whole, but for the last look at what stays: the added cents count with the goods' own, so a cost
-- never stays behind on no goods.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_send_back(r uuid,c uuid,tx uuid,g uuid,instant timestamptz,revision bigint,billed_seen uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  b platform.stock_accounting_companies; books platform.ledger_companies; enrolled boolean; taking boolean; cur text; receipts uuid[];
  plan jsonb; legs jsonb; prov jsonb; total bigint; ids uuid[]; entry uuid; digest text; claim uuid; carries boolean; BEGIN
  SELECT * INTO b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  enrolled:=FOUND;
  -- An older snapshot would sum without the return or bill it waited for.
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'inventory.returnIsolation'; END IF;
  -- Each line undoes one stored movement, once, unchanged but for its quantity
  -- and by another action: a received one goes back, a sent-back one comes in.
  SELECT bool_and(m.quantity_delta>0) INTO taking FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  IF taking IS NULL OR EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND (o.effect IS DISTINCT FROM m.effect
        OR m.effect NOT IN ('receipt','receive') OR (o.reversal_of_movement_id IS NOT NULL) IS DISTINCT FROM taking
        OR o.disposition<>'complete' OR (m.quantity_delta>0) IS DISTINCT FROM taking OR (o.quantity_delta<0) IS DISTINCT FROM taking
        OR o.operation_id=m.operation_id OR (o.item_id,o.location_id,o.base_unit_id) IS DISTINCT FROM (m.item_id,m.location_id,m.base_unit_id)))
    OR EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      GROUP BY m.reversal_of_movement_id HAVING count(*)>1)
    THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  -- What came in: a return's own receipt when goods are taken in again.
  SELECT array_agg(coalesce(o.reversal_of_movement_id,o.movement_id)),min(k.currency) INTO receipts,cur FROM platform.inventory_movement_facts m
    JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
    LEFT JOIN platform.inventory_cost_components k ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(t,e,c,o.movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  IF enrolled THEN
    IF EXISTS (SELECT FROM platform.inventory_movement_facts o JOIN platform.stock_accounting_outcomes y USING(tenant_id,environment_id,company_id,transaction_id)
      WHERE (o.tenant_id,o.environment_id,o.company_id)=(t,e,c) AND o.movement_id=ANY(receipts) AND y.disposition='held' AND NOT EXISTS (
        SELECT FROM platform.stock_accounting_releases x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,o.transaction_id)))
      THEN RAISE EXCEPTION 'stockAccounting.returnHeld'; END IF;
    IF EXISTS (SELECT FROM platform.inventory_movement_facts o LEFT JOIN platform.stock_accounting_outcomes y USING(tenant_id,environment_id,company_id,transaction_id)
      WHERE (o.tenant_id,o.environment_id,o.company_id)=(t,e,c) AND o.movement_id=ANY(receipts) AND y.transaction_id IS NULL)
      THEN RAISE EXCEPTION 'stockAccounting.returnBeforeBooks'; END IF;
    -- A line received free opened no clearing row; its quantity is bounded below.
    IF EXISTS (SELECT FROM platform.stock_clearing_entitlements q WHERE (q.tenant_id,q.environment_id,q.company_id)=(t,e,c) AND q.movement_id=ANY(receipts)) THEN
      PERFORM FROM north_star_internal.bill_lock_receipts(c,cur,ARRAY(SELECT q.movement_id FROM platform.stock_clearing_entitlements q
        WHERE (q.tenant_id,q.environment_id,q.company_id)=(t,e,c) AND q.movement_id=ANY(receipts))); END IF; END IF;
  PERFORM FROM platform.inventory_movement_facts o WHERE (o.tenant_id,o.environment_id,o.company_id)=(t,e,c) AND o.movement_id=ANY(receipts)
    ORDER BY o.movement_id FOR NO KEY UPDATE;

  -- Every figure from here on is read after those locks.
  IF taking THEN
    IF EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND NOT EXISTS (SELECT FROM platform.stock_return_credits_due d WHERE (d.tenant_id,d.environment_id,d.company_id,d.movement_id)=(t,e,c,m.reversal_of_movement_id)))
      THEN RAISE EXCEPTION 'stockAccounting.takeBackUnbilled'; END IF;
    SELECT jsonb_object_agg(m.movement_id,jsonb_build_object('minor',north_star_internal.stock_live_part(d.quantity,d.amount_minor,
        coalesce(u.units,0),coalesce(u.minor,0),m.quantity_delta))) INTO plan
      FROM platform.inventory_movement_facts m JOIN platform.stock_return_credits_due d
        ON (d.tenant_id,d.environment_id,d.company_id,d.movement_id)=(t,e,c,m.reversal_of_movement_id)
      LEFT JOIN LATERAL (SELECT sum(x.quantity) AS units,sum(x.clearing_minor) AS minor FROM platform.stock_return_credit_uses x
        WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id)=(t,e,c,d.movement_id)) u ON true
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    IF EXISTS (SELECT FROM jsonb_each(plan) x(k,v) WHERE v->>'minor' IS NULL) THEN RAISE EXCEPTION 'stockAccounting.takeBackExceeds'; END IF;
  ELSE
    SELECT jsonb_object_agg(m.movement_id,jsonb_build_object('billed',p.booked AND p.billed,'bill',p.bill_claim,'minor',
        -CASE WHEN p.billed THEN north_star_internal.stock_live_part(p.units,p.minor,p.gone_units,p.gone_minor,-m.quantity_delta)
          ELSE north_star_internal.stock_unbilled_part(p.units-p.gone_units,p.minor-p.gone_minor,p.unit_minor_n,p.unit_minor_d,-m.quantity_delta) END)) INTO plan
      FROM platform.inventory_movement_facts m
      CROSS JOIN LATERAL north_star_internal.stock_receipt_position(t,e,c,m.reversal_of_movement_id,tx) p
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    IF billed_seen IS NULL AND EXISTS (SELECT FROM jsonb_each(plan) x(k,v) WHERE (v->>'billed')::boolean) THEN RAISE EXCEPTION 'stockAccounting.returnBilled'; END IF;
    -- A bill was issued or voided since the person looked: other words and other
    -- cents were confirmed.
    IF billed_seen IS NOT NULL AND EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
        AND (plan#>>ARRAY[m.movement_id::text,'billed'])::boolean IS DISTINCT FROM (m.reversal_of_movement_id=ANY(billed_seen)))
      THEN RAISE EXCEPTION 'stockAccounting.returnReview'; END IF;
    IF EXISTS (SELECT FROM jsonb_each(plan) x(k,v) WHERE v->>'minor' IS NULL) THEN RAISE EXCEPTION 'stockAccounting.returnExceeds'; END IF; END IF;

  -- The exact share of the original line, with those cents.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) THEN
    IF EXISTS (WITH due AS (SELECT * FROM north_star_internal.stock_back_components(t,e,c,tx,plan))
      SELECT FROM due FULL JOIN (SELECT k.* FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
            USING (tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) k USING (movement_id,currency)
        WHERE (k.minor_scale,k.minor_delta,k.covered_quantity_delta,k.unit_cost,k.value_delta) IS DISTINCT FROM
          (due.minor_scale,due.minor_delta,due.covered_quantity_delta,due.unit_cost,due.value_delta))
      THEN RAISE EXCEPTION 'stockAccounting.returnReview'; END IF;
  ELSE
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,
        minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,x.movement_id,x.currency,x.minor_scale,x.minor_delta,x.covered_quantity_delta,x.unit_cost,x.value_delta
        FROM north_star_internal.stock_back_components(t,e,c,tx,plan) x; END IF;
  -- The goods still here are worth nothing only when there are none, and never
  -- less than nothing: part of a receipt may have been used at an average.
  IF NOT taking THEN
    SELECT bool_or(z.added<>0) INTO carries FROM (SELECT sum(m.quantity_delta) AS units,sum(k.minor_delta) AS minor,
        coalesce((SELECT sum(s.stocked_minor) FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions v USING (tenant_id,environment_id,company_id,addition_id)
          WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id,v.currency_code)=(t,e,c,m.item_id,cur)),0) AS added
      FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND k.currency=cur
        AND m.item_id IN (SELECT x.item_id FROM platform.inventory_movement_facts x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx))
      GROUP BY m.item_id) z WHERE z.units<0 OR z.minor+z.added<0 OR (z.units=0 AND z.minor+z.added<>0);
    IF carries THEN RAISE EXCEPTION 'stockCost.returnLeavesCost'; END IF;
    IF carries IS NOT NULL THEN RAISE EXCEPTION 'stockAccounting.returnValue'; END IF; END IF;
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  -- Without stock in the books the goods move at their cost and nothing waits.
  IF NOT enrolled THEN RETURN; END IF;

  SELECT sum(k.minor_delta),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,ids
    FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR SHARE;
  IF books.closed_through IS NOT NULL AND north_star_internal.ledger_business_day(c,instant)<=books.closed_through
    THEN RAISE EXCEPTION 'stockAccounting.returnClosed'; END IF;
  -- An owner-built document's own confirmation stands behind its movement (0165).
  INSERT INTO platform.stock_accounting_obligations(tenant_id,environment_id,company_id,transaction_id,document_grant,document_xact)
    SELECT t,e,c,tx,d.grant_id,CASE WHEN d.grant_id IS NOT NULL THEN pg_current_xact_id() END FROM (SELECT) one
      LEFT JOIN platform.inventory_document_grants d ON (d.tenant_id,d.environment_id,d.company_id,d.transaction_id,d.grant_id)=(t,e,c,tx,g);
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',revision,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',CASE WHEN taking THEN 'stock.supplierTakeBack' ELSE 'stock.supplierReturn' END);
  IF total<>0 THEN
    -- One pair per line, on the accounts its receipt was booked on.
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,n) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      JOIN platform.inventory_movement_facts o ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,m.reversal_of_movement_id)
      JOIN platform.stock_clearing_entitlements q ON (q.tenant_id,q.environment_id,q.company_id,q.movement_id)=(t,e,c,coalesce(o.reversal_of_movement_id,o.movement_id))
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,q.clearing_account_id)
      CROSS JOIN LATERAL (VALUES (1,jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
          'side',CASE WHEN taking THEN 'D' ELSE 'C' END,'amount',abs(k.minor_delta)::bigint)),
        (2,jsonb_build_object('accountId',q.clearing_account_id,'roleId',a.kind_role_id,'side',CASE WHEN taking THEN 'C' ELSE 'D' END,'amount',abs(k.minor_delta)::bigint))) v(n,leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,k.currency)=(t,e,c,tx,cur) AND k.minor_delta<>0;
    IF legs IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(legs) l JOIN platform.ledger_accounts a
        ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(t,e,c,(l->>'accountId')::uuid) WHERE NOT a.active)
      THEN RAISE EXCEPTION 'stockAccounting.returnAccount'; END IF;
    digest:=north_star_internal.ledger_entry_digest(c,'posting',cur,north_star_internal.ledger_business_day(c,instant),legs,prov);
    INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
      VALUES(t,e,c,tx,r,NULL,digest);
    entry:=north_star_internal.ledger_write_entry(r,c,'posting',jsonb_build_object('instant',
      to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),cur,legs,prov,NULL); END IF;
  digest:=coalesce(digest,encode(sha256(convert_to(prov::text,'UTF8')),'hex'));
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,
      known_minor,entry_id,movement_ids)
    VALUES(t,e,c,tx,CASE WHEN total=0 THEN 'zeroValue' ELSE 'posted' END,cur,total,entry,ids);

  IF taking THEN
    INSERT INTO platform.supplier_credit_claims(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,inputs_digest)
      SELECT DISTINCT t,e,c,m.source_entity_id,m.source_record_id,'stock.takeBack',g,r,digest
        FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      RETURNING claim_id INTO STRICT claim;
    INSERT INTO platform.stock_return_credit_uses(tenant_id,environment_id,company_id,claim_id,movement_id,line_id,kind,currency_code,
        quantity,clearing_minor,credited_minor,difference_minor)
      SELECT t,e,c,claim,m.reversal_of_movement_id,m.source_line_id,'takeBack',cur,m.quantity_delta,k.minor_delta,0,0
        FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) ORDER BY m.source_line_id;
    RETURN; END IF;
  -- Goods received free have nothing to bill and nothing to credit.
  IF NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements q WHERE (q.tenant_id,q.environment_id,q.company_id)=(t,e,c) AND q.movement_id=ANY(receipts))
    THEN RETURN; END IF;
  INSERT INTO platform.bill_clearing_claims(tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id,release_id,inputs_digest)
    SELECT DISTINCT t,e,c,m.source_entity_id,m.source_record_id,'stock.return',g,r,digest
      FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
    RETURNING claim_id INTO STRICT claim;
  INSERT INTO platform.bill_clearing_settlements(tenant_id,environment_id,company_id,claim_id,movement_id,bill_line_id,currency_code,
      quantity,clearing_minor,line_cost_minor,price_variance_minor,tax_variance_minor)
    SELECT t,e,c,claim,q.movement_id,m.source_line_id,cur,-m.quantity_delta,-k.minor_delta,-k.minor_delta,0,0
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      JOIN platform.stock_clearing_entitlements q ON (q.tenant_id,q.environment_id,q.company_id,q.movement_id)=(t,e,c,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND NOT (plan#>>ARRAY[m.movement_id::text,'billed'])::boolean
      ORDER BY m.source_line_id;
  INSERT INTO platform.stock_return_credits_due(tenant_id,environment_id,company_id,movement_id,transaction_id,claim_id,
      receipt_movement_id,bill_claim_id,source_line_entity_id,source_line_id,clearing_account_id,currency_code,quantity,amount_minor)
    SELECT t,e,c,m.movement_id,tx,claim,q.movement_id,(plan#>>ARRAY[m.movement_id::text,'bill'])::uuid,m.source_line_entity_id,m.source_line_id,
        q.clearing_account_id,cur,-m.quantity_delta,-k.minor_delta
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      JOIN platform.stock_clearing_entitlements q ON (q.tenant_id,q.environment_id,q.company_id,q.movement_id)=(t,e,c,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND (plan#>>ARRAY[m.movement_id::text,'billed'])::boolean
      ORDER BY m.source_line_id; END $$;


-- ---- What a person reaches ------------------------------------------------
-- Two operations on an issued bill's own record, each with its own permission
-- (given by name only), its own confirmation and its own trust receipt.

-- Whether this person may read a record of the type: the query its create reads back, never another of the type,
-- such as its bookings. With no create, the only plain one; not to be told apart is not readable.
CREATE FUNCTION north_star_internal.stock_cost_reads(c uuid,released uuid,entity text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH made AS (SELECT DISTINCT o->>'readBackQueryId' AS query FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') o
      WHERE o#>>'{effect,kind}'='createRecordEffect' AND o#>>'{effect,entity,targetId}'=entity AND o->>'lifecycle' IS DISTINCT FROM 'retired'),
    plain AS (SELECT q->>'permissionId' AS permission FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.query-catalog')->'queries') q
      WHERE q->>'sourceEntityId'=entity AND q->>'queryType'='get' AND NOT q ? 'readModel' AND q->>'lifecycle' IS DISTINCT FROM 'retired'
        AND (NOT EXISTS (SELECT FROM made) OR q->>'queryId' IN (SELECT query FROM made)))
  SELECT coalesce((SELECT bool_and(north_star_internal.ledger_may(c,permission,entity)) FROM plain
    HAVING count(*)=1 AND (SELECT count(*) FROM made)<=1),false)
$$;
-- Its column of a field.
CREATE FUNCTION north_star_internal.stock_cost_texts(released uuid,entity text,field text,ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE found_at jsonb; words jsonb; BEGIN
  SELECT jsonb_build_object('tab',h->>'physicalTableName','col',k->>'physicalName') INTO found_at
    FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target')->'entities') h
    CROSS JOIN LATERAL jsonb_array_elements(h->'columns') k WHERE h->>'entityId'=entity AND k->>'canonicalFieldId'=field;
  IF found_at IS NULL THEN RETURN '{}'; END IF;
  EXECUTE format('SELECT jsonb_object_agg(record_id,%I::text) FILTER (WHERE %I IS NOT NULL) FROM north_star_module.%I
    WHERE (tenant_id,environment_id)=($1,$2) AND record_id=ANY($3)',found_at->>'col',found_at->>'col',found_at->>'tab') INTO words
    USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),ids;
  RETURN coalesce(words,'{}'); END $$;

-- Records of one type as this person may read them: the type's label and the number or name of each; nothing otherwise.
CREATE FUNCTION north_star_internal.stock_cost_names(c uuid,released uuid,entity text,ids uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE app jsonb; numbered text; label text; words jsonb; BEGIN
  IF NOT north_star_internal.stock_cost_reads(c,released,entity) THEN RETURN '{}'; END IF;
  app:=platform.document_app(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released);
  SELECT f->>'fieldId' INTO numbered FROM jsonb_array_elements(app->'fields') f WHERE f#>>'{entity,targetId}'=entity
    AND f->'numbering' IS NOT NULL AND f->'numbering'<>'null'::jsonb ORDER BY 1 LIMIT 1;
  SELECT h->>'label' INTO label FROM jsonb_array_elements(app->'entities') h WHERE h->>'entityId'=entity LIMIT 1;
  words:=north_star_internal.stock_cost_texts(released,entity,coalesce(numbered,replace(entity,':entity.',':field.')||'_name'),ids);
  RETURN (SELECT coalesce(jsonb_object_agg(r,btrim(coalesce(label,'')||' '||coalesce(words->>r::text,''))),'{}') FROM unnest(ids) r); END $$;

-- The product and the arrival of each received line, in words, as far as this person may read either.
CREATE FUNCTION north_star_internal.stock_cost_words(c uuid,released uuid,movements uuid[]) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  item text; items jsonb:='{}'; documents jsonb:='{}'; kind record; BEGIN
  SELECT split_part(f->>'entityId',':',1)||':entity.item' INTO STRICT item FROM jsonb_array_elements(
    north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target')->'entities') f WHERE f ? 'factStorage';
  IF north_star_internal.stock_cost_reads(c,released,item) THEN
    items:=north_star_internal.stock_cost_texts(released,item,replace(item,':entity.',':field.')||'_name',ARRAY(SELECT DISTINCT m.item_id
      FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.movement_id=ANY(movements))); END IF;
  FOR kind IN SELECT m.source_entity_id AS entity,array_agg(DISTINCT m.source_record_id) AS records FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.movement_id=ANY(movements) GROUP BY 1 LOOP
    documents:=documents||north_star_internal.stock_cost_names(c,released,kind.entity,kind.records); END LOOP;
  RETURN (SELECT coalesce(jsonb_object_agg(m.movement_id,jsonb_build_object('item',items->>m.item_id::text,
      'document',documents->>m.source_record_id::text)),'{}') FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c) AND m.movement_id=ANY(movements)); END $$;

-- The record a journal line was booked on: nothing when it named none, null when this person may not read it.
CREATE FUNCTION north_star_internal.stock_cost_charged_on(c uuid,released uuid,members jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce((SELECT jsonb_build_object('on',north_star_internal.stock_cost_names(c,released,m->>'entityId',ARRAY[(m->>'recordId')::uuid])->>(m->>'recordId'))
    FROM jsonb_array_elements(members) m WHERE m->>'dimensionId'='costObject'),'{}'::jsonb)
$$;

-- The operation of a live release, the bill's company and revision, and this
-- person's own right there. Unknown, foreign and forbidden read the same.
CREATE FUNCTION north_star_internal.stock_cost_target(released uuid,operation text,record uuid,locking boolean,
  OUT act text,OUT entity text,OUT company uuid,OUT revision bigint)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); op jsonb; head jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,released)) THEN
    RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  SELECT o INTO op FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o
    WHERE o->>'operationId'=operation AND o->>'lifecycle'='active' AND o->>'confirmation'='humanRequired'
      AND o#>>'{stockCost,bindingVersion}'='stockCost/v1'
      AND o#>>'{effect,capability,targetId}'='northstar.ledger:capability.ledger_stock_cost_'||(o#>>'{stockCost,act}');
  act:=op#>>'{stockCost,act}'; entity:=op#>>'{stockCost,entityId}';
  SELECT h INTO head FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.storage-target')->'entities') h WHERE h->>'entityId'=entity AND h ? 'legalEntity';
  IF op IS NULL OR head IS NULL OR record IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  EXECUTE format('SELECT legal_entity_id,%I FROM north_star_module.%I WHERE (tenant_id,environment_id,%I)=($1,$2,$3) AND %I IS NULL %s',
      head#>>'{optimisticRevision,column}',head->>'physicalTableName',head#>>'{recordIdentity,column}',head#>>'{archive,archivedAtColumn}',
      CASE WHEN locking THEN 'FOR SHARE' ELSE '' END) INTO company,revision USING t,e,record;
  IF company IS NULL OR NOT north_star_internal.ledger_may(company,op->>'permissionId',entity) THEN RAISE EXCEPTION 'ledger.unavailable'; END IF; END $$;

CREATE FUNCTION platform.stock_cost_company(released uuid,operation text,record uuid) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE at record; BEGIN
  SELECT * INTO at FROM north_star_internal.stock_cost_target(released,operation,record,false);
  RETURN at.company;
EXCEPTION WHEN raise_exception THEN RETURN NULL; END $$;

-- What the page offers and, with inputs, what the act would do. Reads only.
CREATE FUNCTION platform.stock_cost_review(released uuid,operation text,record uuid,args jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  at record; found_ids uuid[]; answer jsonb; plan jsonb; BEGIN
  SELECT * INTO at FROM north_star_internal.stock_cost_target(released,operation,record,false);
  answer:=jsonb_build_object('act',at.act);
  IF at.act='add' THEN
    answer:=answer||jsonb_build_object('sources',(SELECT coalesce(jsonb_agg(jsonb_build_object('line',s.line_number,'code',s.code,'label',s.label,'currency',s.currency,
        'scale',m.minor_unit,'amount',s.amount::text,'left',(s.amount-s.used)::text)||north_star_internal.stock_cost_charged_on(at.company,released,s.members)
        ORDER BY s.code,s.line_number),'[]')
      FROM north_star_internal.stock_cost_sources(at.company,at.entity,record) s JOIN platform.ledger_currencies m ON m.currency_code=s.currency));
    IF args IS NULL THEN
      -- The last 100 arrivals' lines, newest first.
      WITH lines AS (SELECT * FROM north_star_internal.stock_cost_receipts(at.company,released) r
        ORDER BY r.effective_at DESC,r.transaction_id,r.source_line_id LIMIT 101)
      SELECT array_agg(l.movement_id),answer||jsonb_build_object('receipts',coalesce(jsonb_agg(jsonb_build_object('movement',l.movement_id,
          'quantity',trim_scale(l.quantity)::text,'unit',l.unit,'currency',l.currency,'cost',l.minor::text,'day',l.day,'scale',m.minor_unit)
          ORDER BY l.effective_at DESC,l.transaction_id,l.source_line_id),'[]'))
        INTO found_ids,answer FROM lines l JOIN platform.ledger_currencies m ON m.currency_code=l.currency;
      RETURN answer||jsonb_build_object('words',north_star_internal.stock_cost_words(at.company,released,coalesce(found_ids,'{}')),
        -- Arrivals some of whose goods went back to the supplier are not offered; the page says so.
        'partlyBack',north_star_internal.stock_cost_right(at.company,released) AND EXISTS (SELECT FROM platform.inventory_movement_facts m
          JOIN platform.inventory_movement_facts b ON (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,at.company) AND m.effect IN ('receipt','receive') AND m.reversal_of_movement_id IS NULL
          GROUP BY m.movement_id,m.quantity_delta HAVING -sum(b.quantity_delta)<m.quantity_delta)); END IF;
    plan:=north_star_internal.stock_cost_plan(released,at.company,at.entity,record,args);
    RETURN answer||jsonb_build_object('plan',plan-'legs','words',north_star_internal.stock_cost_words(at.company,released,
      ARRAY(SELECT (l->>'movement')::uuid FROM jsonb_array_elements(plan->'lines') l))); END IF;
  answer:=answer||jsonb_build_object('additions',(SELECT coalesce(jsonb_agg(jsonb_build_object('addition',a.addition_id,'currency',a.currency_code,
      'scale',a.minor_scale,'amount',a.amount_minor::text,'date',a.accounting_date,'entry',x.entry_number,'lines',(SELECT count(*) FROM platform.stock_cost_shares s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,at.company,a.addition_id)))||(
        SELECT jsonb_build_object('code',s.code,'label',s.label)||north_star_internal.stock_cost_charged_on(at.company,released,s.members)
          FROM north_star_internal.stock_cost_sources(at.company,at.entity,record) s WHERE (s.entry_id,s.line_number)=(a.source_entry_id,a.source_line_number)) ORDER BY x.entry_number DESC),'[]')
    FROM platform.stock_cost_additions a JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id)=(a.tenant_id,a.environment_id,a.entry_id)
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.source_entity_id,a.source_record_id)=(t,e,at.company,at.entity,record)
      AND north_star_internal.stock_cost_standing(at.company,a.addition_id)));
  IF args IS NULL THEN RETURN answer; END IF;
  IF coalesce(args->>'addition','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'stockCost.additionUnavailable'; END IF;
  plan:=north_star_internal.stock_cost_undo_plan(at.company,at.entity,record,(args->>'addition')::uuid);
  -- What the goods carry of it is a cost; the amount is the bill's own.
  RETURN answer||jsonb_build_object('plan',CASE WHEN north_star_internal.stock_cost_told(at.company,released,(args->>'addition')::uuid)
    THEN plan ELSE plan-'stocked' END); END $$;

-- The common head of both acts: the shape, the consumed confirmation, the
-- pinned release, the locked policy epoch, the person's right, a live company
-- and the confirmed revision of the bill.
CREATE FUNCTION north_star_internal.stock_cost_head(which text,grant_key uuid,released uuid,expected_fence bigint,operation text,
  request_key uuid,channel text,policy_version text,input jsonb,keys text[],OUT company uuid,OUT entity text,OUT record uuid,
  OUT invocation uuid,OUT policy text,OUT revision bigint)
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); at record; locked text; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  IF jsonb_typeof(input) IS DISTINCT FROM 'object' OR input-'recordId'-'expectedRevision'-'arguments'<>'{}'
     OR coalesce(input->>'recordId','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     OR jsonb_typeof(input->'expectedRevision') IS DISTINCT FROM 'number' OR (input->>'expectedRevision') !~ '^[1-9][0-9]{0,17}$'
     OR jsonb_typeof(input->'arguments') IS DISTINCT FROM 'object' OR (input->'arguments')-keys<>'{}'
     OR EXISTS (SELECT FROM jsonb_each(input->'arguments') a WHERE jsonb_typeof(a.value) NOT IN ('string','null')) THEN
    RAISE EXCEPTION 'ledger.invalidOperation'; END IF;
  record:=(input->>'recordId')::uuid;
  invocation:=north_star_internal.ledger_consume_grant(grant_key,'northstar.ledger:capability.ledger_stock_cost_'||which,released,
    expected_fence,operation,request_key,input,channel);
  PERFORM FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,expected_fence) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  locked:=platform.lock_current_policy_epoch(t,e);
  IF policy_version IS DISTINCT FROM 'northstar.current-policy/'||locked THEN RAISE EXCEPTION 'ledger.stalePolicy'; END IF;
  SELECT * INTO at FROM north_star_internal.stock_cost_target(released,operation,record,true);
  IF at.act IS DISTINCT FROM which OR north_star_internal.ledger_company_live(at.company,true) IS NULL THEN RAISE EXCEPTION 'ledger.unavailable'; END IF;
  IF at.revision IS DISTINCT FROM (input->>'expectedRevision')::bigint THEN RAISE EXCEPTION 'ledger.staleRevision'; END IF;
  company:=at.company; entity:=at.entity; revision:=at.revision; policy:='northstar.current-policy/'||locked; END $$;

CREATE FUNCTION platform.ledger_apply_stock_cost_add(grant_key uuid,released uuid,expected_fence bigint,operation text,request_key uuid,
  channel text,policy_version text,input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE h record; done jsonb; BEGIN
  SELECT * INTO h FROM north_star_internal.stock_cost_head('add',grant_key,released,expected_fence,operation,request_key,channel,policy_version,input,
    ARRAY['charge','amount','receipts','split','typed','digest']);
  done:=north_star_internal.stock_cost_add(released,operation,h.company,h.entity,h.record,
    jsonb_strip_nulls((input->'arguments')-'digest'-'typed'),input#>>'{arguments,digest}',h.invocation);
  RETURN jsonb_build_object('invocationId',h.invocation,'policyVersion',h.policy,'revision',h.revision,'changes',jsonb_build_array(
    jsonb_build_object('fact','stockCostAdded','old',NULL,'new',done->>'id'),
    jsonb_build_object('fact','stockCostMinor','old',NULL,'new',(done->>'currency')||' '||(done->>'amount')))); END $$;

CREATE FUNCTION platform.ledger_apply_stock_cost_undo(grant_key uuid,released uuid,expected_fence bigint,operation text,request_key uuid,
  channel text,policy_version text,input jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE h record; done jsonb; BEGIN
  SELECT * INTO h FROM north_star_internal.stock_cost_head('undo',grant_key,released,expected_fence,operation,request_key,channel,policy_version,input,
    ARRAY['addition','digest']);
  IF coalesce(input#>>'{arguments,addition}','') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RAISE EXCEPTION 'stockCost.additionUnavailable'; END IF;
  done:=north_star_internal.stock_cost_undo(released,operation,h.company,h.entity,h.record,(input#>>'{arguments,addition}')::uuid,
    input#>>'{arguments,digest}',h.invocation);
  RETURN jsonb_build_object('invocationId',h.invocation,'policyVersion',h.policy,'revision',h.revision,'changes',jsonb_build_array(
    jsonb_build_object('fact','stockCostUndone','old',input#>>'{arguments,addition}','new',done->>'id'))); END $$;

REVOKE ALL ON FUNCTION platform.stock_cost_company(uuid,text,uuid),platform.stock_cost_review(uuid,text,uuid,jsonb),
  platform.ledger_apply_stock_cost_add(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_stock_cost_undo(uuid,uuid,bigint,text,uuid,text,text,jsonb) FROM PUBLIC,north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.stock_cost_company(uuid,text,uuid),platform.stock_cost_review(uuid,text,uuid,jsonb),
  platform.ledger_apply_stock_cost_add(uuid,uuid,bigint,text,uuid,text,text,jsonb),
  platform.ledger_apply_stock_cost_undo(uuid,uuid,bigint,text,uuid,text,text,jsonb) TO north_star_runtime;

DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace='north_star_internal'::regnamespace
      AND (p.proname LIKE 'stock\_cost\_%' OR p.proname LIKE 'stock\_books\_reconcile%') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,north_star_runtime,north_star_module_runtime',f); END LOOP; END $$;
