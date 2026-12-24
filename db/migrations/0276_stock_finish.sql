-- MAKE-STOCK-1. What an order made goes into stock at what the order cost.
--
-- An owner-built document (documentStock/v9) receives finished goods and names
-- the order they were made on. It states no price. Its goods come in at 0.00
-- through the ordinary receipt, which writes no entry, and in the same
-- transaction what the order gathered is put on them as 0261's value-only
-- facts, with ONE balanced entry:
--   debit  inventory asset
--   credit the cost of sales and expense accounts that hold the order's cost,
--          by the part these goods take, with their own members.
-- So no new account, role or clearing balance: what stays on those accounts is
-- the order's work in progress, shown as a figure and posted nowhere.
--
-- What counts is a closed list: parts taken from stock for the order and put
-- back (never the item it makes), supplier bills whose lines name it, with
-- their voids and credits, and a later cost of those parts (0261). Everything
-- else that names the order is shown as not counted and stays where it is.
--
-- The part: each account's balance on the order x finished now / the number
-- the person says that cost was for (all still to finish, when not said), half
-- up to the cent; the last goods take exactly the rest.
--
-- The undo is a document that sends the goods back out of that finish, whole:
-- the exact mirror of the entry, refused once stock of the item left.
--
-- While goods of an order stand in stock, a cost that went into them is not
-- taken a second time: no void or credit of its bill, and no "Add cost to
-- stock" from it, brings the account below zero. Parts put back and a later
-- cost of the parts are never refused: the order's page names what did not go
-- into the finished goods.
--
-- Finish and undo ask for two rights a person already has or has not: to
-- receive goods on this document type, and "Add cost to stock" on a bill type.
--
-- Two tables, append-only, closed to every runtime role. Wrapped, body
-- unchanged under a new name: inventory_document_cost_read (0251),
-- stock_books_reconcile (0261). Replaced
-- whole from their last live bodies: stock_enable_document_books,
-- inventory_valued_route, inventory_return_basis, inventory_sent_back_movements
-- and the two dispatchers of 0250, stock_check_document (0258),
-- stock_cost_receipts (0261). `ledger_write_entry` is untouched.

-- An addition out of an order's cost has no one journal line it came from.
ALTER TABLE platform.stock_cost_additions ALTER COLUMN source_entry_id DROP NOT NULL, ALTER COLUMN source_line_number DROP NOT NULL;
ALTER TABLE platform.stock_cost_additions DROP CONSTRAINT stock_cost_additions_split_check;
ALTER TABLE platform.stock_cost_additions ADD CONSTRAINT stock_cost_additions_split_check
  CHECK (split IN ('value','quantity','typed','gathered')),
  ADD CONSTRAINT stock_cost_additions_source_check
  CHECK ((split='gathered')=(source_entry_id IS NULL) AND (source_entry_id IS NULL)=(source_line_number IS NULL));

-- Which goods were finished on which order, how many, and the cost they took (none when it came to nothing).
CREATE TABLE platform.stock_finishes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, movement_id uuid NOT NULL,
  transaction_id uuid NOT NULL, order_entity_id text NOT NULL, order_record_id uuid NOT NULL, item_id uuid NOT NULL,
  quantity numeric NOT NULL CHECK (quantity>0), planned numeric NOT NULL CHECK (planned>0),
  addition_id uuid, recorded_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,movement_id),
  UNIQUE (tenant_id,environment_id,company_id,transaction_id),
  FOREIGN KEY (tenant_id,environment_id,company_id) REFERENCES platform.stock_accounting_companies,
  FOREIGN KEY (tenant_id,environment_id,company_id,movement_id) REFERENCES platform.inventory_movement_facts,
  FOREIGN KEY (tenant_id,environment_id,company_id,addition_id) REFERENCES platform.stock_cost_additions
);
CREATE INDEX stock_finishes_order ON platform.stock_finishes (tenant_id,environment_id,company_id,order_entity_id,order_record_id);
-- Where that cost came from: one row for each account it stood on. They add up to the addition and to its entry.
CREATE TABLE platform.stock_finish_sources (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, addition_id uuid NOT NULL,
  position integer NOT NULL CHECK (position>0), account_id uuid NOT NULL, role_id text NOT NULL, members jsonb NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor<>0),
  PRIMARY KEY (tenant_id,environment_id,company_id,addition_id,position),
  FOREIGN KEY (tenant_id,environment_id,company_id,addition_id) REFERENCES platform.stock_cost_additions,
  FOREIGN KEY (tenant_id,environment_id,company_id,account_id) REFERENCES platform.ledger_accounts(tenant_id,environment_id,company_id,account_id)
);
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['stock_finishes','stock_finish_sources'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_module_runtime',tab);
    EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable()',tab); END LOOP; END $$;

-- ---- What an order holds --------------------------------------------------

-- Every posted line that names one record on an ordinary cost of sales or expense account, and how much of it is
-- cost of what the record makes. The list of sources is closed:
--   a stock posting: the parts taken for the record and put back, never the item it makes (`made`): a finished
--     unit sold on the same record is that sale's cost;
--   a supplier bill, its void and its credit;
--   a later cost of the parts (0261), and what left such a bill for stock; not one of the made item;
--   the finishes themselves and their undos.
-- Anything else, such as a journal or a rule's entry, counts nothing and is shown with its number.
CREATE FUNCTION north_star_internal.stock_finish_lines(c uuid,entity text,record uuid,made uuid[])
RETURNS TABLE(entry_number bigint,source_type text,source_id uuid,day date,account_id uuid,role_id text,code text,label text,members jsonb,currency text,net numeric,counted numeric)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH named AS (SELECT x.entry_id,x.entry_number,x.accounting_date AS day,x.source_type_id,x.record_id,x.reason_code,l.account_id,l.role_id,a.account_code,a.label,
      s.members,l.currency_code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS net
    FROM platform.ledger_dimension_sets s
    JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)=(s.tenant_id,s.environment_id,s.company_id,s.set_id)
    JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.entry_id)=(l.tenant_id,l.environment_id,l.entry_id)
    JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND s.members @> jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',entity,'recordId',record::text))
      AND l.role_id=a.kind_role_id AND a.kind_role_id IN ('northstar.ledger:role.cost_of_sales','northstar.ledger:role.expense','northstar.ledger:role.other_expense')
      AND NOT EXISTS (SELECT FROM platform.ledger_origin_accounts o WHERE (o.tenant_id,o.environment_id,o.company_id,o.account_id)=
        (l.tenant_id,l.environment_id,l.company_id,l.account_id))
    GROUP BY 1,2,3,4,5,6,7,8,9,10,11,12)
  SELECT n.entry_number,n.source_type_id,n.record_id,n.day,n.account_id,n.role_id,n.account_code,n.label,n.members,n.currency_code,n.net,CASE
      WHEN n.source_type_id='northstar.stock:transaction' THEN coalesce((SELECT -sum(k.minor_delta) FROM platform.inventory_movement_facts m
          JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.cost_object_entity_id,m.cost_object_record_id,k.currency)=
              (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.record_id,entity,record,n.currency_code)
            AND m.effect IN ('issue','return') AND m.item_id<>ALL(made)),0)
      WHEN d.addition_id IS NOT NULL THEN CASE WHEN d.split='gathered' OR n.role_id<>'northstar.ledger:role.cost_of_sales' OR NOT EXISTS (
          SELECT FROM platform.stock_cost_shares h WHERE (h.tenant_id,h.environment_id,h.company_id,h.addition_id)=(d.tenant_id,d.environment_id,d.company_id,d.addition_id)
            AND h.item_id=ANY(made)) THEN n.net ELSE 0 END
      WHEN n.reason_code IN ('openItem.issue','openItem.void') AND EXISTS (SELECT FROM platform.ledger_lines p WHERE (p.tenant_id,p.environment_id,p.company_id,p.entry_id,p.role_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id,'northstar.ledger:role.payable')) THEN n.net
      ELSE 0 END
    FROM named n LEFT JOIN platform.stock_cost_additions d ON (d.tenant_id,d.environment_id,d.company_id,d.entry_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,n.entry_id)
$$;

-- The same per account: what the record holds that finished goods may take.
CREATE FUNCTION north_star_internal.stock_finish_held(c uuid,entity text,record uuid,made uuid[])
RETURNS TABLE(account_id uuid,role_id text,code text,label text,members jsonb,currency text,net numeric,last_day date)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT account_id,role_id,code,label,members,currency,sum(counted),max(day) FILTER (WHERE counted<>0)
    FROM north_star_internal.stock_finish_lines(c,entity,record,made) GROUP BY 1,2,3,4,5,6 HAVING count(*) FILTER (WHERE counted<>0)>0
$$;

-- The cents a finish put on one received line; nothing for any other line, or once it is undone.
CREATE FUNCTION north_star_internal.stock_finish_minor(c uuid,movement uuid) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(sum(s.share_minor),0) FROM platform.stock_cost_shares s JOIN platform.stock_cost_additions a USING (tenant_id,environment_id,company_id,addition_id)
    WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,movement)
      AND a.split='gathered'
$$;

-- What a record makes: the item it names now and every item of a finish of it that still stands, merged ones along. Taken
-- or sold on the same record, they are never a part of it, also after the record names another item.
CREATE FUNCTION north_star_internal.stock_finish_kinds(c uuid,entity text,record uuid,item uuid) RETURNS uuid[]
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT array_agg(DISTINCT i) FROM (SELECT item AS id UNION SELECT f.item_id FROM platform.stock_finishes f
      WHERE (f.tenant_id,f.environment_id,f.company_id,f.order_entity_id,f.order_record_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity,record)
        AND NOT EXISTS (SELECT FROM platform.inventory_movement_facts b WHERE (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=
          (f.tenant_id,f.environment_id,f.company_id,f.movement_id))) x CROSS JOIN LATERAL north_star_internal.stock_cost_items(c,x.id) i
$$;

-- How many of a record's goods are finished: what went in, less what was taken out of it again.
CREATE FUNCTION north_star_internal.stock_finished(c uuid,entity text,record uuid) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(sum(f.quantity+coalesce((SELECT sum(b.quantity_delta) FROM platform.inventory_movement_facts b
      WHERE (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=(f.tenant_id,f.environment_id,f.company_id,f.movement_id)),0)),0)
    FROM platform.stock_finishes f WHERE (f.tenant_id,f.environment_id,f.company_id,f.order_entity_id,f.order_record_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,entity,record)
$$;

-- The two rights a finish and its undo ask for, both held already or not: to put goods into stock on this
-- document type, and to add a cost to stock on the bill type the design names. And who may not read what
-- items cost is told no figure here either (0261).
CREATE FUNCTION north_star_internal.stock_finish_may(c uuid,released uuid,finish text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH ops AS MATERIALIZED (SELECT o FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'lifecycle'='active'),
  act AS (SELECT o FROM ops WHERE o->>'operationId'=finish),
  adds AS (SELECT ops.o FROM ops JOIN act ON ops.o->>'operationId'=act.o#>>'{documentPosting,gathers,addCost}' WHERE ops.o#>>'{stockCost,act}'='add')
  SELECT coalesce((SELECT north_star_internal.ledger_may(c,act.o->>'permissionId',act.o#>>'{documentPosting,header,entity}')
      AND north_star_internal.ledger_may(c,adds.o->>'permissionId',adds.o#>>'{stockCost,entityId}') FROM act CROSS JOIN adds),false)
    AND north_star_internal.stock_cost_right(c,released)
$$;

-- What one order makes and how many, as it stands: its own link and field, named by the finish action.
CREATE FUNCTION north_star_internal.stock_finish_order(plan jsonb,route jsonb,c uuid,record uuid,OUT entity text,OUT item uuid,OUT planned numeric)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE head jsonb; item_col text; planned_col text; BEGIN
  SELECT r->>'targetEntityId' INTO entity FROM jsonb_array_elements(plan->'relations') r WHERE r->>'relationId'=route#>>'{block,roles,costObject}';
  SELECT e INTO head FROM jsonb_array_elements(plan->'entities') e WHERE e->>'entityId'=entity;
  SELECT r#>>'{relationColumn,physicalName}' INTO item_col FROM jsonb_array_elements(plan->'relations') r
    WHERE r->>'relationId'=route#>>'{block,gathers,item}' AND r->>'sourceEntityId'=entity;
  SELECT k->>'physicalName' INTO planned_col FROM jsonb_array_elements(head->'columns') k WHERE k->>'canonicalFieldId'=route#>>'{block,gathers,quantity}';
  IF item_col IS NULL OR planned_col IS NULL THEN RAISE EXCEPTION 'stockFinish.unavailable'; END IF;
  EXECUTE format('SELECT %I,%I FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4) AND archived_at IS NULL',
    item_col,planned_col,head->>'physicalTableName') INTO item,planned USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,record; END $$;

-- What names the record and is not counted, entry by entry, so that a person reads what stays where it is.
CREATE FUNCTION north_star_internal.stock_finish_other(c uuid,entity text,record uuid,made uuid[]) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  -- Number and amount of an entry are read with the right to read journals; without it, only that there is one.
  SELECT CASE WHEN count(*)=0 THEN '[]' WHEN NOT north_star_internal.ledger_may_read(c) THEN '"withheld"' ELSE
    jsonb_agg(jsonb_build_object('entry',n,'currency',currency,'scale',minor_unit,'amount',amount::text) ORDER BY n,currency) END FROM (
    SELECT l.entry_number AS n,l.currency,u.minor_unit,sum(l.net-l.counted) AS amount FROM north_star_internal.stock_finish_lines(c,entity,record,made) l
      JOIN platform.ledger_currencies u ON u.currency_code=l.currency GROUP BY 1,2,3 HAVING sum(l.net-l.counted)<>0 ORDER BY 1 LIMIT 20) x
$$;

-- How many items of the record's own parts list were taken less than its lines need; nothing to say without such lines.
CREATE FUNCTION north_star_internal.stock_finish_short(released uuid,c uuid,entity text,record uuid) RETURNS integer
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  plan jsonb:=north_star_internal.inventory_stock_plan(t,e,released); host jsonb; line jsonb; parent_col text; item_col text; needed_col text; found integer; total integer:=0; BEGIN
  FOR host IN SELECT DISTINCT o#>'{lineStock,host}' FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'lifecycle'='active' AND o#>>'{lineStock,host,entity}'=entity LOOP
    SELECT x INTO line FROM jsonb_array_elements(plan->'entities') x WHERE x->>'entityId'=host->>'lineEntity';
    SELECT r#>>'{relationColumn,physicalName}' INTO parent_col FROM jsonb_array_elements(plan->'relations') r WHERE r->>'relationId'=host->>'lines';
    SELECT r#>>'{relationColumn,physicalName}' INTO item_col FROM jsonb_array_elements(plan->'relations') r WHERE r->>'relationId'=host->>'item';
    SELECT k->>'physicalName' INTO needed_col FROM jsonb_array_elements(line->'columns') k WHERE k->>'canonicalFieldId'=host->>'quantity';
    EXECUTE format('SELECT count(*) FROM (SELECT l.%1$I AS item,sum(l.%2$I) AS needed FROM north_star_module.%3$I l
        WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%4$I)=($1,$2,$3,$4) AND l.archived_at IS NULL AND l.%1$I IS NOT NULL GROUP BY 1) n
      WHERE n.needed>coalesce((SELECT -sum(m.quantity_delta) FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id,
        m.cost_object_entity_id,m.cost_object_record_id)=($1,$2,$3,n.item,$5,$4) AND m.effect IN (''issue'',''return'')),0)',
      item_col,needed_col,line->>'physicalTableName',parent_col) INTO found USING t,e,c,record,entity;
    total:=total+found; END LOOP;
  RETURN total; END $$;

-- What finishing `quantity` on `day` would do, worked out from the stored facts alone. The review shows it;
-- the write works it out again under its locks and refuses when the digest differs.
CREATE FUNCTION north_star_internal.stock_finish_plan(released uuid,operation text,c uuid,record uuid,made uuid,quantity numeric,used numeric,day date) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  stock jsonb:=north_star_internal.inventory_stock_plan(t,e,released); route jsonb; ord record; books platform.ledger_companies; asset uuid;
  finished numeric; remaining numeric; divisor numeric; kinds uuid[]; missing integer; other jsonb; latest date; currencies text[]; held numeric; amount numeric; accounts jsonb; legs jsonb; scale smallint; plan jsonb; BEGIN
  SELECT asset_account INTO asset FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF NOT FOUND THEN RAISE EXCEPTION 'stockFinish.noStockBooks'; END IF;
  SELECT v INTO route FROM jsonb_array_elements(stock#>'{documentStock,operations}') v WHERE v->>'operationId'=operation AND v#>'{block,gathers}' IS NOT NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockFinish.unavailable'; END IF;
  SELECT * INTO ord FROM north_star_internal.stock_finish_order(stock,route,c,record);
  IF ord.item IS NULL THEN RAISE EXCEPTION 'stockFinish.itemMissing'; END IF;
  IF ord.item<>made THEN RAISE EXCEPTION 'stockFinish.otherItem'; END IF;
  IF coalesce(ord.planned,0)<=0 THEN RAISE EXCEPTION 'stockFinish.quantityMissing'; END IF;
  kinds:=north_star_internal.stock_finish_kinds(c,ord.entity,record,ord.item); finished:=north_star_internal.stock_finished(c,ord.entity,record);
  remaining:=ord.planned-finished;
  IF remaining<=0 THEN RAISE EXCEPTION 'stockFinish.allDone: %',trim_scale(ord.planned); END IF;
  IF quantity>remaining THEN RAISE EXCEPTION 'stockFinish.tooMany: %',trim_scale(remaining); END IF;
  -- For how many the cost so far was: as the person says, or all that are still to finish.
  divisor:=coalesce(used,remaining);
  IF divisor<quantity OR divisor>remaining THEN RAISE EXCEPTION 'stockFinish.usedFor: % %',trim_scale(quantity),trim_scale(remaining); END IF;
  -- Parts taken for the order whose cost is not in the journal yet, or stands there without the order's name.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,c,ord.entity,record)
        AND m.effect IN ('issue','return') AND m.item_id<>ALL(kinds) AND (o.disposition IS NULL OR (o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,m.transaction_id))))) THEN RAISE EXCEPTION 'stockFinish.partsWait'; END IF;
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
      LEFT JOIN platform.stock_accounting_releases r USING (tenant_id,environment_id,company_id,transaction_id)
      JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.role_id)=(t,e,c,coalesce(o.entry_id,r.entry_id),'northstar.ledger:role.cost_of_sales')
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.cost_object_entity_id,m.cost_object_record_id)=(t,e,c,ord.entity,record) AND m.effect='issue' AND m.item_id<>ALL(kinds)
        AND l.dimension_set_id IS NULL AND coalesce((SELECT sum(b.quantity_delta) FROM platform.inventory_movement_facts b
          WHERE (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta) THEN
    RAISE EXCEPTION 'stockFinish.partsUnnamed'; END IF;
  IF north_star_internal.stock_cost_waiting(c,ARRAY[made]) THEN RAISE EXCEPTION 'stockFinish.itemWaits'; END IF;
  SELECT array_agg(DISTINCT h.currency) FILTER (WHERE h.net<>0),max(h.last_day),coalesce(sum(h.net),0) INTO currencies,latest,held
    FROM north_star_internal.stock_finish_held(c,ord.entity,record,kinds) h;
  IF cardinality(currencies)>1 THEN RAISE EXCEPTION 'stockFinish.currencies: %',array_to_string(currencies,', '); END IF;
  IF currencies IS NULL OR held<=0 THEN RAISE EXCEPTION 'stockFinish.noCost'; END IF;
  -- Tax on a bill that names the record: whether it belongs in the cost is not decided here (owner, accountant).
  IF EXISTS (SELECT FROM north_star_internal.stock_finish_lines(c,ord.entity,record,kinds) l JOIN platform.document_tax_assessments x
      ON (x.tenant_id,x.environment_id,x.company_id,x.document_entity_id,x.record_id)=(t,e,c,l.source_type,l.source_id) WHERE x.tax_total<>0
      GROUP BY l.source_type,l.source_id HAVING sum(l.counted)<>0) THEN RAISE EXCEPTION 'stockFinish.taxed'; END IF;
  IF day<latest THEN RAISE EXCEPTION 'stockFinish.beforeCost: %',latest; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN RAISE EXCEPTION 'stockFinish.closed: % %',day,books.closed_through; END IF;
  SELECT minor_unit INTO STRICT scale FROM platform.ledger_currencies WHERE currency_code=currencies[1];
  -- Each account by itself, half up on its size: the last goods take exactly what each still holds.
  WITH part AS (SELECT h.*,round(h.net*quantity/divisor) AS share FROM north_star_internal.stock_finish_held(c,ord.entity,record,kinds) h WHERE h.net<>0)
  SELECT coalesce(sum(share),0),jsonb_agg(jsonb_build_object('code',code,'label',label,'held',net::text,'share',share::text) ORDER BY code COLLATE "C",members::text COLLATE "C"),
      jsonb_agg(jsonb_build_object('accountId',account_id,'roleId',role_id,'side',CASE WHEN share>0 THEN 'C' ELSE 'D' END,'amount',abs(share)::bigint)
        ||north_star_internal.ledger_dimension_split(members) ORDER BY code COLLATE "C",members::text COLLATE "C") FILTER (WHERE share<>0)
    INTO amount,accounts,legs FROM part;
  IF amount<0 THEN RAISE EXCEPTION 'stockFinish.noCost'; END IF;
  IF amount>0 THEN legs:=jsonb_build_array(jsonb_build_object('accountId',asset,'roleId','northstar.ledger:role.inventory_asset','side','D','amount',amount::bigint))||legs;
  ELSE legs:='[]'; END IF;
  missing:=north_star_internal.stock_finish_short(released,c,ord.entity,record);
  other:=north_star_internal.stock_finish_other(c,ord.entity,record,kinds);
  plan:=jsonb_build_object('act','finish','company',c,'entity',ord.entity,'record',record,'item',made,'quantity',trim_scale(quantity)::text,
    'planned',trim_scale(ord.planned)::text,'finished',trim_scale(finished)::text,'remaining',trim_scale(remaining)::text,'usedFor',trim_scale(divisor)::text,'short',missing,'other',other,'currency',currencies[1],'scale',scale,
    'held',held::text,'amount',amount::text,'left',(held-amount)::text,'date',day,'accounts',accounts,'legs',legs);
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- What the person wrote on the document for how many the cost so far was; nothing when the field is empty or not there.
CREATE FUNCTION north_star_internal.stock_finish_used(released uuid,operation text,c uuid,document uuid) RETURNS numeric
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  plan jsonb:=north_star_internal.inventory_stock_plan(t,e,released); block jsonb; head jsonb; col text; used numeric; BEGIN
  SELECT v->'block' INTO block FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE v->>'operationId'=operation;
  IF block#>>'{gathers,usedFor}' IS NULL THEN RETURN NULL; END IF;
  SELECT x INTO STRICT head FROM jsonb_array_elements(plan->'entities') x WHERE x->>'entityId'=block#>>'{header,entity}';
  SELECT k->>'physicalName' INTO STRICT col FROM jsonb_array_elements(head->'columns') k WHERE k->>'canonicalFieldId'=block#>>'{gathers,usedFor}';
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id)=($1,$2,$3,$4)',col,head->>'physicalTableName')
    INTO used USING t,e,c,document;
  RETURN used; END $$;

-- What taking the goods of one finish out again would do, and why it may not. `own` is the document that
-- does it: its own movements stand already when the write asks.
CREATE FUNCTION north_star_internal.stock_finish_undo_plan(c uuid,original uuid,quantity numeric,day date,own uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  f platform.stock_finishes; a platform.stock_cost_additions; books platform.ledger_companies; earliest date; plan jsonb; BEGIN
  SELECT * INTO f FROM platform.stock_finishes x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,original);
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF quantity IS DISTINCT FROM f.quantity THEN RAISE EXCEPTION 'stockFinish.undoWhole: %',trim_scale(f.quantity); END IF;
  -- Goods of this item that went elsewhere since and are not back, for instance out on hire: which of them are
  -- these is not known, so the undo would take somebody else's from the shelf.
  IF (SELECT sum(m.quantity_delta) FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
        ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(t,e,c,f.movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id,m.location_id)=(t,e,c,o.item_id,o.location_id)
        AND m.effect IN ('transferIn','transferOut') AND (m.effective_at,m.recorded_at)>(o.effective_at,o.recorded_at))<0 THEN RAISE EXCEPTION 'stockFinish.movedSince'; END IF;
  SELECT * INTO a FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.addition_id)=(t,e,c,f.addition_id);
  IF a.addition_id IS NOT NULL THEN
    IF NOT north_star_internal.stock_cost_standing(c,a.addition_id) THEN RAISE EXCEPTION 'stockFinish.undone'; END IF; END IF;
  -- A cost put on these goods later would stay behind on other goods of the item.
  IF EXISTS (SELECT FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(t,e,c,f.movement_id)
      AND s.addition_id IS DISTINCT FROM f.addition_id AND north_star_internal.stock_cost_standing(c,s.addition_id)) THEN RAISE EXCEPTION 'stockFinish.costAdded'; END IF;
  IF a.addition_id IS NOT NULL THEN
    -- The cents went along with a merge, or with stock that left since.
    IF EXISTS (SELECT FROM platform.stock_cost_shares s JOIN platform.inventory_movement_facts m
          ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(s.tenant_id,s.environment_id,s.company_id,s.item_id)
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,a.addition_id) AND m.effect='mergeOut'
          AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)) THEN RAISE EXCEPTION 'stockFinish.merged'; END IF;
    IF EXISTS (SELECT FROM platform.stock_cost_shares s JOIN platform.inventory_movement_facts m
          ON (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(s.tenant_id,s.environment_id,s.company_id,s.item_id)
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,a.addition_id) AND m.transaction_id IS DISTINCT FROM own
          AND m.effect NOT IN ('transferIn','transferOut') AND m.reversal_of_movement_id IS NULL AND m.quantity_delta<0
          AND (m.effective_at,m.recorded_at)>(s.effective_at,s.recorded_at)
          AND coalesce((SELECT sum(r.quantity_delta) FROM platform.inventory_movement_facts r
            WHERE (r.tenant_id,r.environment_id,r.company_id,r.reversal_of_movement_id)=(t,e,c,m.movement_id)),0)<-m.quantity_delta) THEN
      RAISE EXCEPTION 'stockFinish.stockLeft'; END IF;
    IF EXISTS (SELECT FROM platform.inventory_movement_facts m LEFT JOIN platform.stock_accounting_outcomes o USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,f.item_id) AND m.transaction_id IS DISTINCT FROM own AND m.effect NOT IN ('transferIn','transferOut')
          AND (m.disposition<>'complete' OR o.disposition IS NULL OR (o.disposition='held' AND NOT EXISTS (SELECT FROM platform.stock_accounting_releases x
            WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,m.transaction_id))))) THEN RAISE EXCEPTION 'stockFinish.itemWaits'; END IF;
    -- Not before the day it went in, nor before the day the last goods that took a part were back in the books.
    SELECT greatest(a.accounting_date,max(b.day)) INTO earliest FROM platform.stock_cost_shares s
      CROSS JOIN LATERAL north_star_internal.stock_cost_booked(c,s.item_id) b
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,a.addition_id) AND b.reverses IS NOT NULL
        AND b.reverses<>f.movement_id AND (b.effective_at,b.recorded_at)>(s.effective_at,s.recorded_at);
    IF day<earliest THEN RAISE EXCEPTION 'stockFinish.undoEarlier: %',earliest; END IF;
    IF north_star_internal.stock_cost_lowest(c,f.item_id,day)<a.amount_minor THEN RAISE EXCEPTION 'stockFinish.undoLeavesLess'; END IF; END IF;
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF books.closed_through IS NOT NULL AND day<=books.closed_through THEN RAISE EXCEPTION 'stockFinish.closed: % %',day,books.closed_through; END IF;
  plan:=jsonb_build_object('act','undo','company',c,'entity',f.order_entity_id,'record',f.order_record_id,'item',f.item_id,'quantity',trim_scale(f.quantity)::text,
    'addition',a.addition_id,'entry',a.entry_id,'currency',a.currency_code,'scale',a.minor_scale,'amount',coalesce(a.amount_minor,0)::text,'date',day,
    'accounts',(SELECT coalesce(jsonb_agg(jsonb_build_object('code',k.account_code,'label',k.label,'share',CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END::text) ORDER BY l.line_number),'[]')
      FROM platform.ledger_lines l JOIN platform.ledger_accounts k USING (tenant_id,environment_id,company_id,account_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,c,a.entry_id) AND l.dimension_set_id IS NOT NULL));
  RETURN plan||jsonb_build_object('digest',encode(sha256(convert_to(plan::text,'UTF8')),'hex')); END $$;

-- The finish an action is, or takes back.
CREATE FUNCTION north_star_internal.stock_finish_of(released uuid,operation text) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(v#>>'{block,receiveOperation}',v->>'operationId') FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(
    north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released)#>'{documentStock,operations}') v WHERE v->>'operationId'=operation
$$;

-- The one question the review and the locked re-read ask, for a person who may read what the action needs (0101).
CREATE FUNCTION north_star_internal.stock_finish_review(operation text,c uuid,released uuid,original uuid,document uuid,record uuid,made uuid,quantity numeric,at timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF north_star_internal.inventory_valued_route(operation,c,released) IS NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)) THEN RAISE EXCEPTION 'stockFinish.noStockBooks'; END IF;
  IF NOT north_star_internal.stock_finish_may(c,released,north_star_internal.stock_finish_of(released,operation)) THEN RAISE EXCEPTION 'stockFinish.costRight'; END IF;
  IF original IS NOT NULL THEN RETURN north_star_internal.stock_finish_undo_plan(c,original,quantity,north_star_internal.ledger_business_day(c,at),NULL)-'entry'; END IF;
  RETURN north_star_internal.stock_finish_plan(released,operation,c,record,made,quantity,north_star_internal.stock_finish_used(released,operation,c,document),
    north_star_internal.ledger_business_day(c,at))-'legs'; END $$;

-- What a record's page says of its goods: how many are finished, what still stands on it, and what is not counted.
-- Nothing for a record that makes nothing, or a person who may not read what items cost.
CREATE FUNCTION north_star_internal.stock_finish_standing(released uuid,entity text,record uuid,c uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb:=north_star_internal.inventory_stock_plan(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),released);
  route jsonb; ord record; kinds uuid[]; BEGIN
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v JOIN jsonb_array_elements(plan->'relations') r
    ON r->>'relationId'=v#>>'{block,roles,costObject}' WHERE v#>'{block,gathers}' IS NOT NULL AND r->>'targetEntityId'=entity ORDER BY v->>'operationId' LIMIT 1;
  IF NOT FOUND OR NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)) THEN RETURN NULL; END IF;
  SELECT * INTO ord FROM north_star_internal.stock_finish_order(plan,route,c,record);
  IF ord.item IS NULL OR ord.planned IS NULL THEN RETURN NULL; END IF;
  IF NOT north_star_internal.stock_cost_right(c,released) THEN RETURN jsonb_build_object('status','withheld'); END IF;
  kinds:=north_star_internal.stock_finish_kinds(c,entity,record,ord.item);
  RETURN jsonb_build_object('status','available','planned',trim_scale(ord.planned)::text,'finished',trim_scale(north_star_internal.stock_finished(c,entity,record))::text,
    'held',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency,'scale',minor_unit,'amount',amount::text) ORDER BY currency),'[]') FROM (
      SELECT h.currency,u.minor_unit,sum(h.net) AS amount FROM north_star_internal.stock_finish_held(c,entity,record,kinds) h
        JOIN platform.ledger_currencies u ON u.currency_code=h.currency GROUP BY 1,2 HAVING sum(h.net)<>0) x),
    'other',north_star_internal.stock_finish_other(c,entity,record,kinds)); END $$;

-- ---- The write ------------------------------------------------------------

-- The end of the receipt of finished goods: one line, in at nothing, takes the reviewed part of the order's cost.
CREATE FUNCTION north_star_internal.stock_finish_book(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; m platform.inventory_movement_facts; plan jsonb; id uuid; entry uuid; at timestamptz; BEGIN
  SELECT * INTO STRICT m FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,a.transaction_id);
  IF m.quantity_delta<=0 OR (SELECT y.disposition FROM platform.stock_accounting_outcomes y WHERE (y.tenant_id,y.environment_id,y.company_id,y.transaction_id)=
      (t,e,c,a.transaction_id)) IS DISTINCT FROM 'zeroValue' THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  IF NOT north_star_internal.stock_finish_may(c,a.release_id,a.operation_id) THEN RAISE EXCEPTION 'stockFinish.costRight'; END IF;
  plan:=north_star_internal.stock_finish_plan(a.release_id,a.operation_id,c,m.cost_object_record_id,m.item_id,m.quantity_delta,
    north_star_internal.stock_finish_used(a.release_id,a.operation_id,c,a.source_record_id),north_star_internal.ledger_business_day(c,m.effective_at));
  IF plan->>'digest' IS DISTINCT FROM a.reviewed->>'gathered' THEN RAISE EXCEPTION 'stockFinish.reviewChanged'; END IF;
  at:=date_trunc('milliseconds',clock_timestamp());
  IF plan->>'amount'<>'0' THEN
    id:=gen_random_uuid();
    entry:=north_star_internal.stock_cost_journal(a.release_id,c,id,plan->>'currency',(plan->>'date')::date,plan->'legs',NULL,'stock.finished');
    INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,release_id,operation_id,source_entity_id,
        source_record_id,currency_code,minor_scale,amount_minor,split,entry_id,accounting_date,principal_id,invocation_id,recorded_at)
      VALUES(t,e,c,id,a.release_id,a.operation_id,a.source_entity_id,a.source_record_id,plan->>'currency',(plan->>'scale')::smallint,
        (plan->>'amount')::bigint,'gathered',entry,(plan->>'date')::date,a.principal_id,a.invocation_id,at);
    INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,effective_at,recorded_at)
      SELECT t,e,c,id,m.movement_id,m.item_id,(plan->>'amount')::bigint,(plan->>'amount')::bigint,p.effective_at,greatest(at,p.recorded_at)
        FROM north_star_internal.stock_cost_place(c,m.item_id) p;
    INSERT INTO platform.stock_finish_sources(tenant_id,environment_id,company_id,addition_id,position,account_id,role_id,members,amount_minor)
      SELECT t,e,c,id,n-1,(l->>'accountId')::uuid,l->>'roleId',north_star_internal.ledger_dimension_join(l->'costObject',l->'dimensions'),
          CASE l->>'side' WHEN 'C' THEN 1 ELSE -1 END*(l->>'amount')::bigint
        FROM jsonb_array_elements(plan->'legs') WITH ORDINALITY x(l,n) WHERE n>1; END IF;
  INSERT INTO platform.stock_finishes(tenant_id,environment_id,company_id,movement_id,transaction_id,order_entity_id,order_record_id,item_id,quantity,planned,addition_id,recorded_at)
    VALUES(t,e,c,m.movement_id,a.transaction_id,m.cost_object_entity_id,m.cost_object_record_id,m.item_id,m.quantity_delta,(plan->>'planned')::numeric,id,at); END $$;

-- The mirror, before the goods leave the books: they then leave at the nothing they came in at.
CREATE FUNCTION north_star_internal.stock_finish_unbook(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; plan jsonb; legs jsonb; place record; id uuid:=gen_random_uuid(); entry uuid; at timestamptz; BEGIN
  IF NOT north_star_internal.stock_finish_may(c,a.release_id,north_star_internal.stock_finish_of(a.release_id,a.operation_id)) THEN RAISE EXCEPTION 'stockFinish.costRight'; END IF;
  plan:=north_star_internal.stock_finish_undo_plan(c,(a.reviewed->>'originalTransaction')::uuid,
    (SELECT -sum(m.quantity_delta) FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,a.transaction_id)),
    north_star_internal.ledger_business_day(c,(a.reviewed->>'effectiveAt')::timestamptz),a.transaction_id);
  IF plan->>'digest' IS DISTINCT FROM a.reviewed->>'gathered' THEN RAISE EXCEPTION 'stockFinish.reviewChanged'; END IF;
  IF plan->>'addition' IS NULL THEN RETURN; END IF;
  -- The legs exactly as the writer mirrors them, for the claim's digest.
  SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
      'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
      CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END ORDER BY l.line_number) INTO legs
    FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
      ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(t,e,c,(plan->>'entry')::uuid);
  at:=date_trunc('milliseconds',clock_timestamp());
  entry:=north_star_internal.stock_cost_journal(a.release_id,c,id,plan->>'currency',(plan->>'date')::date,legs,(plan->>'entry')::uuid,'stock.finishUndone');
  INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,undoes,release_id,operation_id,source_entity_id,
      source_record_id,currency_code,minor_scale,amount_minor,split,entry_id,accounting_date,principal_id,invocation_id,recorded_at)
    VALUES(t,e,c,id,(plan->>'addition')::uuid,a.release_id,a.operation_id,a.source_entity_id,a.source_record_id,plan->>'currency',(plan->>'scale')::smallint,
      -(plan->>'amount')::bigint,'gathered',entry,(plan->>'date')::date,a.principal_id,a.invocation_id,at);
  -- The cost goes out before the goods do: a moment without goods and with a value locks the item for good. Its place
  -- is right before this undo's own goods, and after everything else of the item: a fact in that very millisecond counts too.
  SELECT m.item_id,m.effective_at,m.recorded_at-interval '1 millisecond' AS recorded_at INTO STRICT place FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,a.transaction_id);
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.item_id)=(t,e,c,place.item_id)
        AND m.transaction_id<>a.transaction_id AND (m.effective_at,m.recorded_at)>=(place.effective_at,place.recorded_at))
    OR EXISTS (SELECT FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.item_id)=(t,e,c,place.item_id)
        AND (s.effective_at,s.recorded_at)>=(place.effective_at,place.recorded_at)) THEN RAISE EXCEPTION 'stockFinish.undoMoment'; END IF;
  INSERT INTO platform.stock_cost_shares(tenant_id,environment_id,company_id,addition_id,movement_id,item_id,share_minor,stocked_minor,effective_at,recorded_at)
    SELECT t,e,c,id,s.movement_id,s.item_id,-s.share_minor,-s.stocked_minor,place.effective_at,place.recorded_at
      FROM platform.stock_cost_shares s WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,(plan->>'addition')::uuid);
  INSERT INTO platform.stock_finish_sources(tenant_id,environment_id,company_id,addition_id,position,account_id,role_id,members,amount_minor)
    SELECT t,e,c,id,s.position,s.account_id,s.role_id,s.members,-s.amount_minor FROM platform.stock_finish_sources s
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=(t,e,c,(plan->>'addition')::uuid); END $$;

-- A cost that went into finished goods is taken once: while goods finished on a record stand, no entry brings
-- what the record holds on an account below zero. Asked when the transaction ends, of every line that lowers
-- it, whoever wrote it. Parts put back are the one exception: they are never refused, and the record's page
-- shows what they took.
CREATE FUNCTION north_star_internal.stock_finish_held_guard() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE f record; BEGIN
  FOR f IN SELECT x.order_entity_id,x.order_record_id,array_agg(DISTINCT i) AS made FROM platform.ledger_dimension_sets s
      CROSS JOIN LATERAL jsonb_array_elements(s.members) m
      JOIN platform.stock_finishes x ON (x.tenant_id,x.environment_id,x.company_id,x.order_entity_id,x.order_record_id::text)=
        (s.tenant_id,s.environment_id,s.company_id,m->>'entityId',m->>'recordId')
      CROSS JOIN LATERAL north_star_internal.stock_cost_items(NEW.company_id,x.item_id) i
      WHERE (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,NEW.dimension_set_id)
        AND m->>'dimensionId'='costObject' AND x.addition_id IS NOT NULL AND north_star_internal.stock_cost_standing(NEW.company_id,x.addition_id) GROUP BY 1,2 LOOP
    CONTINUE WHEN EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.entry_id)=(NEW.tenant_id,NEW.environment_id,NEW.entry_id)
      AND x.source_type_id='northstar.stock:transaction');
    IF EXISTS (SELECT FROM north_star_internal.stock_finish_held(NEW.company_id,f.order_entity_id,f.order_record_id,f.made) h
        WHERE (h.account_id,h.currency)=(NEW.account_id,NEW.currency_code) GROUP BY h.account_id HAVING sum(h.net)<0)
      -- An entry that counts nothing here took nothing from it.
      AND EXISTS (SELECT FROM north_star_internal.stock_finish_lines(NEW.company_id,f.order_entity_id,f.order_record_id,f.made) l
        JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_number)=(NEW.tenant_id,NEW.environment_id,NEW.company_id,l.entry_number)
        WHERE x.entry_id=NEW.entry_id AND l.account_id=NEW.account_id AND l.counted<0) THEN
      RAISE EXCEPTION 'stockFinish.costInStock'; END IF; END LOOP;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER stock_finish_held_guard AFTER INSERT ON platform.ledger_lines DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.side='C' AND NEW.dimension_set_id IS NOT NULL) EXECUTE FUNCTION north_star_internal.stock_finish_held_guard();

-- ---- The document ---------------------------------------------------------

-- The approved line, the stored rows and the movement agree: one fresh line, of the order the document names, at
-- nothing. A price stated anywhere, or a second line, is another document than the one this action confirms.
CREATE FUNCTION north_star_internal.inventory_gathered_movements(a platform.inventory_document_grants,tx uuid,facts jsonb) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb; route jsonb; movement jsonb; cols jsonb; child jsonb; cost jsonb; reversal_column text; parent_col text; quantity_col text;
  line jsonb:=a.reviewed#>'{lines,0}'; fact jsonb:=facts->0; matched bigint; stored bigint; BEGIN
  plan:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
    v->>'operationId'=a.operation_id AND v#>>'{block,header,entity}'=a.source_entity_id;
  IF route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v9' OR route#>>'{block,effect}' IS DISTINCT FROM 'receive'
    OR jsonb_array_length(facts)<>1 OR jsonb_array_length(a.reviewed->'lines')<>1 OR line ?| ARRAY['unitCost','currency','originalMovementId']
    OR a.reviewed ?| ARRAY['originalRecord','originalTransaction','partReturn','custody','sendBack','takeBack','merge'] OR a.reviewed->>'effect' IS DISTINCT FROM 'receive'
    OR NOT a.reviewed ?& ARRAY['costDigest','figuresDigest','gathered'] OR NOT a.reviewed @> '{"stockJournal":true}'
    OR a.book_plan IS NULL OR encode(sha256(convert_to(a.book_plan,'UTF8')),'hex') IS DISTINCT FROM a.reviewed->>'figuresDigest'
    OR (fact ? 'cost_plan' AND fact->>'cost_plan' IS DISTINCT FROM a.book_plan) OR (SELECT count(*) FROM jsonb_object_keys(a.book_plan::jsonb))<>1
    THEN RETURN false; END IF;
  -- Known, whole and worth nothing: the cost is put on it afterwards, in the same transaction.
  cost:=a.book_plan::jsonb->(line->>'id');
  IF cost->>'disposition' IS DISTINCT FROM 'complete' OR cost->'coverageReason' IS DISTINCT FROM 'null'::jsonb OR cost->'unvaluedQuantityDelta' IS DISTINCT FROM '{"n":"0","d":"1"}'::jsonb
    OR jsonb_array_length(cost->'components') IS DISTINCT FROM 1 OR (cost#>>'{components,0,minorDelta}')::numeric IS DISTINCT FROM 0
    OR (cost#>>'{components,0,valueDelta,n}')::numeric IS DISTINCT FROM 0 OR (cost#>>'{components,0,unitCost,n}')::numeric IS DISTINCT FROM 0
    OR (cost#>>'{components,0,coveredQuantityDelta,n}')::numeric IS DISTINCT FROM (line->>'quantity')::numeric*(cost#>>'{components,0,coveredQuantityDelta,d}')::numeric
    THEN RETURN false; END IF;
  IF NOT EXISTS (SELECT FROM jsonb_array_elements(plan->'relations') r WHERE r->>'relationId'=route#>>'{block,roles,costObject}' AND r->>'ownership'='reference'
      AND r->>'sourceEntityId' IN (a.source_entity_id,a.reviewed->>'lineEntity') AND r->>'targetEntityId'=a.reviewed->>'costEntity') THEN RETURN false; END IF;
  SELECT r#>>'{relationColumn,physicalName}' INTO STRICT parent_col FROM jsonb_array_elements(plan->'relations') r
    WHERE r->>'relationId'=route#>>'{block,lines,relation}' AND r->>'ownership'='parentScopedChild'
      AND r->>'sourceEntityId'=a.reviewed->>'lineEntity' AND r->>'targetEntityId'=a.source_entity_id;
  SELECT x INTO STRICT child FROM jsonb_array_elements(plan->'entities') x WHERE x->>'entityId'=a.reviewed->>'lineEntity';
  SELECT k->>'physicalName' INTO STRICT quantity_col FROM jsonb_array_elements(child->'columns') k WHERE k->>'canonicalFieldId'=route#>>'{block,roles,quantity}';
  -- Every live line of the document is this one, as it was read.
  EXECUTE format('SELECT count(*) FILTER (WHERE l.record_id::text=$5 AND l.revision::text=$6 AND l.%I=$7),count(*) FROM north_star_module.%I l
    WHERE (l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)=($1,$2,$3,$4) AND l.archived_at IS NULL',quantity_col,child->>'physicalTableName',parent_col)
    INTO matched,stored USING a.tenant_id,a.environment_id,a.company_id,a.source_record_id,line->>'id',line->>'revision',(line->>'quantity')::numeric;
  IF matched<>1 OR stored<>1 THEN RETURN false; END IF;
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  SELECT col->>'physicalName' INTO STRICT reversal_column FROM jsonb_array_elements(movement->'columns') col
    WHERE col->>'canonicalFieldId'=plan#>>'{documentStock,members,reversalField}';
  EXECUTE format('SELECT count(*) FROM north_star_module.%I m
    JOIN jsonb_to_recordset($1) x(movement_id uuid,reversal_of_movement_id uuid,source_line_id uuid,source_line_entity_id text,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date) ON m.record_id=x.movement_id AND m.business_period=x.business_day
    JOIN jsonb_array_elements($2->''lines'') l ON l->>''id''=x.source_line_id::text
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id) = ($3,$4,$5) AND m.archived_at IS NULL
      AND m.%I=''documentStock'' AND m.%I::text=$6 AND m.%I::text=l->>''id'' AND m.%I=$7
      AND m.%I::text=x.item_id::text AND m.%I::text=x.location_id::text AND m.%I=x.base_unit_id AND m.%I=x.quantity_delta
      AND m.%I=x.recorded_at AND m.%I=x.effective_at AND m.%I=$8 AND m.%I IS NULL AND x.reversal_of_movement_id IS NULL
      AND (x.item_id::text,x.location_id::text,x.base_unit_id,x.cost_object_record_id::text) =
          (l->>''itemId'',l->>''locationId'',l->>''unitId'',l->>''costId'')
      AND (l->>''quantity'')::numeric>0 AND x.quantity_delta=(l->>''quantity'')::numeric
      AND x.source_line_entity_id=$2->>''lineEntity'' AND x.cost_object_entity_id=$2->>''costEntity''
      AND x.effective_at=($2->>''effectiveAt'')::timestamptz',
    movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId',cols->>'sourceLine',cols->>'sourceRevision',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}',cols->>'postingRole',reversal_column)
    INTO matched USING facts,a.reviewed,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,plan#>>'{documentStock,members,movement,receive}';
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched=1 AND stored=1; END $$;

-- 0250 whole, plus finished goods. The confirmed document's own mark chooses the comparison and the booking;
-- a document that gathers and lacks the mark is refused by the comparison it is given to.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_reviewed_movements(a platform.inventory_document_grants,tx uuid,facts jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN a.reviewed ?| ARRAY['sendBack','takeBack'] THEN north_star_internal.inventory_sent_back_movements(a,tx,facts)
    WHEN a.reviewed ? 'gathered' THEN north_star_internal.inventory_gathered_movements(a,tx,facts)
    ELSE north_star_internal.inventory_reviewed_movements_v7(a,tx,facts) END
$$;

ALTER FUNCTION north_star_internal.stock_book_document(platform.inventory_document_grants) RENAME TO stock_book_document_v8;
CREATE FUNCTION north_star_internal.stock_book_document(a platform.inventory_document_grants) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF a.reviewed ?| ARRAY['sendBack','takeBack'] THEN
    -- Finished goods leave with their cost taken off first; without that mark they are refused.
    IF EXISTS (SELECT FROM platform.stock_finishes f WHERE (f.tenant_id,f.environment_id,f.company_id,f.transaction_id::text)=
        (a.tenant_id,a.environment_id,a.company_id,a.reviewed->>'originalTransaction')) THEN PERFORM north_star_internal.stock_finish_unbook(a);
    ELSIF a.reviewed ? 'gathered' THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    PERFORM north_star_internal.stock_book_document_v8(a); RETURN; END IF;
  IF NOT a.reviewed ? 'gathered' THEN PERFORM north_star_internal.stock_book_document_v8(a); RETURN; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(a.tenant_id,a.environment_id,a.company_id)) THEN
    RAISE EXCEPTION 'stockFinish.noStockBooks'; END IF;
  -- The receipt itself, at nothing: its lines state no price, so the currency is the one its cost was frozen in.
  a.reviewed:=jsonb_set(a.reviewed,'{lines,0,currency}',a.book_plan::jsonb#>ARRAY[a.reviewed#>>'{lines,0,id}','components','0','currency']);
  PERFORM north_star_internal.stock_book_document_v8(a);
  PERFORM north_star_internal.stock_finish_book(a); END $$;

-- ---- Restated whole, for the new receiving document -----------------------

-- 0250 whole, plus the action that puts finished goods into stock.
CREATE OR REPLACE FUNCTION north_star_internal.stock_enable_document_books(c uuid, op text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  r uuid; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  SELECT release_id INTO STRICT r FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id)=(t,e) FOR SHARE;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies
    WHERE (tenant_id,environment_id,company_id)=(t,e,c))
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,r)#>'{documentStock,operations}') v
      WHERE v->>'operationId'=op AND (
        (v#>>'{block,bindingVersion}' IN ('documentStock/v5','documentStock/v9') AND v#>>'{block,costing}'='actual'
          AND v#>>'{block,effect}'='receive')
        OR (v#>>'{block,bindingVersion}'='documentStock/v8' AND v#>>'{block,costing}'='actual'
          AND v#>>'{block,effect}' IN ('sendBack','takeBack'))
        OR (v#>>'{block,costing}'='movingAverage' AND v#>>'{block,effect}' IN ('issue','return')
          AND EXISTS (SELECT FROM platform.stock_cost_of_sales_accounts
            WHERE (tenant_id,environment_id,company_id)=(t,e,c)))))
    THEN RAISE EXCEPTION 'stockAccounting.unavailable'; END IF;
  INSERT INTO platform.stock_document_routes VALUES(t,e,c,r,op) ON CONFLICT DO NOTHING; END $function$;

-- 0250 whole, plus the action that puts finished goods into stock.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_valued_route(op text, c uuid, r uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); route jsonb; BEGIN
  SELECT v INTO route FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,p.release_id)#>'{documentStock,operations}') v
    WHERE (p.tenant_id,p.environment_id,p.release_id)=(t,e,r) AND v->>'operationId'=op AND (v#>>'{block,costing}'='movingAverage'
     OR (v#>>'{block,bindingVersion}' IN ('documentStock/v5','documentStock/v9') AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}'='receive')
     OR (v#>>'{block,bindingVersion}'='documentStock/v8' AND v#>>'{block,costing}'='actual' AND v#>>'{block,effect}' IN ('sendBack','takeBack')));
  IF route IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need WHERE NOT EXISTS (
    SELECT FROM platform.current_policy_memberships member JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(t,e,nullif(current_setting('north_star.principal_id',true),'')::uuid)
    AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
    AND g.revoked_at IS NULL AND (g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId'))) THEN RETURN NULL; END IF;
  RETURN route; END $function$;

-- 0250 whole: finished goods can be sent back out of their finish.
CREATE OR REPLACE FUNCTION north_star_internal.inventory_return_basis(op text, c uuid, record uuid, return_record uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  plan jsonb; route jsonb; issue jsonb; basis jsonb; BEGIN
  SELECT north_star_internal.inventory_stock_plan(t,e,release_id) INTO plan FROM platform.active_release_pointers
    WHERE (tenant_id,environment_id)=(t,e);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE v->>'operationId'=op
    AND v#>>'{block,effect}' IN ('return','sendBack','takeBack');
  SELECT v INTO issue FROM jsonb_array_elements(plan#>'{documentStock,operations}') v
    WHERE CASE route#>>'{block,effect}'
      WHEN 'sendBack' THEN v->>'operationId'=route#>>'{block,receiveOperation}' AND v#>>'{block,bindingVersion}' IN ('documentStock/v5','documentStock/v9')
      WHEN 'takeBack' THEN v->>'operationId'=route#>>'{block,sendBackOperation}' AND v#>>'{block,effect}'='sendBack'
      ELSE v->>'operationId'=route#>>'{block,issueOperation}' AND v#>>'{block,effect}'='issue' END;
  IF issue IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(route->'reads') need WHERE NOT EXISTS (
    SELECT FROM platform.current_policy_memberships member JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
    JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
    WHERE (member.tenant_id,member.environment_id,member.principal_id)=(t,e,nullif(current_setting('north_star.principal_id',true),'')::uuid)
    AND (member.legal_entity_id IS NULL OR member.legal_entity_id=c) AND member.revoked_at IS NULL AND role.revoked_at IS NULL
    AND g.revoked_at IS NULL AND (g.permission_id,g.resource_id)=(need->>'permissionId',need->>'resourceId'))) THEN RETURN NULL; END IF;
  -- SUPPLIER-CREDIT-1: read as an issue's lines are: what the original moved, and
  -- how much of it is gone, both as positive amounts once negated by the reader.
  IF route#>>'{block,effect}' IN ('sendBack','takeBack') THEN
    RETURN (SELECT jsonb_agg(f||north_star_internal.inventory_back_position(t,e,c,f,route#>>'{block,header,entity}',return_record) ORDER BY n)
      FROM jsonb_array_elements(north_star_internal.inventory_back_basis(t,e,c,issue->>'operationId',issue#>>'{block,header,entity}',record))
        WITH ORDINALITY x(f,n)); END IF;
  basis:=north_star_internal.inventory_issue_basis(t,e,c,issue->>'operationId',issue#>>'{block,header,entity}',record);
  -- RETURN-PART-1: a return with its own lines reads what is back so far beside
  -- each movement. Its own posted quantity is stated apart, so a retry after a
  -- later return reads exactly what this return posted.
  IF route#>>'{block,bindingVersion}'='documentStock/v7' THEN
    RETURN (SELECT jsonb_agg(f||jsonb_build_object('returned_quantity',back.quantity,'own_quantity',(
        SELECT m.quantity_delta FROM platform.inventory_movement_facts m JOIN platform.inventory_document_grants own
          USING (tenant_id,environment_id,company_id,transaction_id)
        WHERE (m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id,m.effect)=(t,e,c,(f->>'movement_id')::uuid,'return')
          AND own.consumed_at IS NOT NULL AND (own.source_entity_id,own.source_record_id)=(route#>>'{block,header,entity}',return_record))) ORDER BY n)
      FROM jsonb_array_elements(basis) WITH ORDINALITY x(f,n)
      CROSS JOIN LATERAL north_star_internal.stock_returned(t,e,c,(f->>'movement_id')::uuid,ARRAY['return']) back); END IF;
  -- The locked re-read authorizes replay of this return, and withholds a second
  -- return document. The unique source index also protects direct writes.
  IF EXISTS (SELECT FROM platform.inventory_document_grants prior WHERE
    (prior.tenant_id,prior.environment_id,prior.company_id)=(t,e,c) AND prior.consumed_at IS NOT NULL
    AND prior.reviewed ? 'originalTransaction' AND (prior.reviewed->>'originalTransaction')::uuid=(basis#>>'{0,transaction_id}')::uuid
    AND (prior.source_entity_id,prior.source_record_id) IS DISTINCT FROM (route#>>'{block,header,entity}',return_record))
    THEN RETURN NULL; END IF;
  RETURN basis; END $function$;

CREATE OR REPLACE FUNCTION north_star_internal.inventory_sent_back_movements(a platform.inventory_document_grants, tx uuid, facts jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE plan jsonb; route jsonb; arrival jsonb; taking boolean:=a.reviewed ? 'takeBack'; movement jsonb; cols jsonb; reversal_column text; matched bigint; stored bigint; BEGIN
  plan:=north_star_internal.inventory_stock_plan(a.tenant_id,a.environment_id,a.release_id);
  SELECT v INTO route FROM jsonb_array_elements(plan#>'{documentStock,operations}') v WHERE
    v->>'operationId'=a.operation_id AND v#>>'{block,header,entity}'=a.source_entity_id;
  SELECT v INTO arrival FROM jsonb_array_elements(plan#>'{documentStock,operations}') v
    WHERE CASE WHEN taking THEN v->>'operationId'=route#>>'{block,sendBackOperation}' AND v#>>'{block,effect}'='sendBack'
      ELSE v->>'operationId'=route#>>'{block,receiveOperation}' AND v#>>'{block,bindingVersion}' IN ('documentStock/v5','documentStock/v9') END;
  IF route#>>'{block,bindingVersion}' IS DISTINCT FROM 'documentStock/v8' OR route#>>'{block,effect}' IS DISTINCT FROM (CASE WHEN taking THEN 'takeBack' ELSE 'sendBack' END)
    OR arrival IS NULL OR NOT a.reviewed @> jsonb_build_object('effect','receive','partReturn',true,CASE WHEN taking THEN 'takeBack' ELSE 'sendBack' END,true)
    OR a.reviewed ?& ARRAY['sendBack','takeBack']
    OR NOT a.reviewed ?& ARRAY['originalTransaction','originalRecord','costDigest','figuresDigest'] OR a.reviewed ? 'custody'
    OR a.book_plan IS NULL OR encode(sha256(convert_to(a.book_plan,'UTF8')),'hex') IS DISTINCT FROM a.reviewed->>'figuresDigest'
    THEN RETURN false; END IF;
  IF (SELECT count(*)>0 AND count(*)=count(DISTINCT x.reversal_of_movement_id) AND count(*)=count(src.movement_id) IS TRUE
      FROM jsonb_to_recordset(facts) x(reversal_of_movement_id uuid,source_line_id uuid,item_id uuid,location_id uuid,
          cost_object_entity_id text,cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz)
        LEFT JOIN jsonb_to_recordset(north_star_internal.inventory_back_basis(a.tenant_id,a.environment_id,a.company_id,
            arrival->>'operationId',arrival#>>'{block,header,entity}',(a.reviewed->>'originalRecord')::uuid))
          src(movement_id uuid,transaction_id uuid,source_line_id uuid,item_id uuid,location_id uuid,cost_object_entity_id text,
            cost_object_record_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,recorded_at timestamptz)
          ON src.transaction_id=(a.reviewed->>'originalTransaction')::uuid
            AND (x.reversal_of_movement_id,x.source_line_id,x.item_id,x.location_id,x.cost_object_entity_id,x.cost_object_record_id,x.base_unit_id)=
              (src.movement_id,src.source_line_id,src.item_id,src.location_id,src.cost_object_entity_id,src.cost_object_record_id,src.base_unit_id)
            AND (x.quantity_delta<0) IS DISTINCT FROM taking AND (src.quantity_delta<0) IS NOT DISTINCT FROM taking
            AND abs(x.quantity_delta)<=abs(src.quantity_delta)
            AND (x.effective_at,x.recorded_at)>(src.effective_at,src.recorded_at)) IS NOT TRUE
    THEN RETURN false; END IF;
  SELECT ent INTO STRICT movement FROM jsonb_array_elements(plan->'entities') ent WHERE ent->>'entityId'=plan#>>'{documentStock,members,movementEntity}';
  cols:=movement#>'{factStorage,fieldColumns}';
  SELECT col->>'physicalName' INTO STRICT reversal_column FROM jsonb_array_elements(movement->'columns') col
    WHERE col->>'canonicalFieldId'=plan#>>'{documentStock,members,reversalField}';
  EXECUTE format('SELECT count(*) FROM north_star_module.%I m
    JOIN jsonb_to_recordset($1) x(movement_id uuid,reversal_of_movement_id uuid,source_line_id uuid,source_line_entity_id text,cost_object_entity_id text,
      cost_object_record_id uuid,item_id uuid,location_id uuid,base_unit_id text,quantity_delta numeric,effective_at timestamptz,
      recorded_at timestamptz,business_day date) ON m.record_id=x.movement_id AND m.business_period=x.business_day
    JOIN jsonb_array_elements($2->''lines'') l ON l->>''id''=x.source_line_id::text
    WHERE (m.tenant_id,m.environment_id,m.legal_entity_id) = ($3,$4,$5) AND m.archived_at IS NULL
      AND m.%I=''documentStock'' AND m.%I::text=$6 AND m.%I::text=l->>''id'' AND m.%I=$7
      AND m.%I::text=x.item_id::text AND m.%I::text=x.location_id::text AND m.%I=x.base_unit_id AND m.%I=x.quantity_delta
      AND m.%I=x.recorded_at AND m.%I=x.effective_at AND m.%I=$8 AND m.%I::uuid IS NOT DISTINCT FROM x.reversal_of_movement_id
      AND (x.item_id::text,x.location_id::text,x.base_unit_id,x.cost_object_record_id::text) =
          (l->>''itemId'',l->>''locationId'',l->>''unitId'',l->>''costId'')
      AND (l->>''quantity'')::numeric>0 AND x.quantity_delta=(l->>''quantity'')::numeric*$9
      AND x.reversal_of_movement_id::text=l->>''originalMovementId''
      AND x.source_line_entity_id=$2->>''lineEntity'' AND x.cost_object_entity_id=$2->>''costEntity''
      AND x.effective_at=($2->>''effectiveAt'')::timestamptz',
    movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId',cols->>'sourceLine',cols->>'sourceRevision',
    cols->>'itemId',cols->>'locationId',cols->>'unitId',cols->>'quantityDelta',cols->>'recordedAt',
    movement#>>'{factStorage,businessPeriod,effectiveAtColumn}',cols->>'postingRole',reversal_column)
    INTO matched USING facts,a.reviewed,a.tenant_id,a.environment_id,a.company_id,tx::text,a.source_revision,
      plan#>>ARRAY['documentStock','members','movement',CASE WHEN taking THEN 'takeBack' ELSE 'sendBack' END],CASE WHEN taking THEN 1 ELSE -1 END;
  EXECUTE format('SELECT count(*) FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND %I=''documentStock'' AND %I::text=$4 AND archived_at IS NULL',movement->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    INTO stored USING a.tenant_id,a.environment_id,a.company_id,tx::text;
  RETURN matched>0 AND matched=stored AND matched=jsonb_array_length(facts) AND matched=jsonb_array_length(a.reviewed->'lines'); END $function$;

-- 0258 whole, plus the lock a finish takes first.
CREATE OR REPLACE FUNCTION north_star_internal.stock_check_document(c uuid, g uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  -- A finish, or its undo, writes the journal from what the journal holds. The company's row is taken whole
  -- before the first movement: two that shared it first and wanted it whole later would wait for each other.
  IF EXISTS (SELECT FROM platform.inventory_document_grants a WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
      AND a.reviewed ? 'gathered') THEN
    PERFORM FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c) FOR NO KEY UPDATE; END IF;
  IF EXISTS (SELECT FROM platform.stock_accounting_companies
      WHERE (tenant_id,environment_id,company_id)=(t,e,c)) AND NOT EXISTS (
    SELECT FROM platform.inventory_document_grants a JOIN platform.stock_document_routes r
      USING (tenant_id,environment_id,company_id,release_id,operation_id)
    WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
      AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
      AND a.consumed_at IS NULL AND a.reviewed @> '{"stockJournal":true}'
      AND a.reviewed ? 'costDigest'
      AND north_star_internal.inventory_valued_route(a.operation_id,c,a.release_id) IS NOT NULL)
    AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a
      CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.inventory_stock_plan(t,e,a.release_id)#>'{documentStock,operations}') v
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
        AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
        AND a.consumed_at IS NULL AND a.reviewed ? 'custody' AND NOT a.reviewed ? 'stockJournal'
        AND v->>'operationId'=a.operation_id AND v#>>'{block,effect}'='transfer')
    AND NOT EXISTS (SELECT FROM platform.inventory_document_grants a
      WHERE (a.tenant_id,a.environment_id,a.company_id,a.grant_id)=(t,e,c,g)
        AND a.principal_id=nullif(current_setting('north_star.principal_id',true),'')::uuid
        AND a.consumed_at IS NULL AND a.reviewed ? 'merge' AND a.reviewed ? 'costDigest' AND a.reviewed @> '{"stockJournal":true}')
    THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF; END $function$;

-- 0261 whole: the page that spreads a later cost shows what finished goods cost, not the nothing they came in at.
CREATE OR REPLACE FUNCTION north_star_internal.stock_cost_receipts(c uuid, released uuid)
 RETURNS TABLE(movement_id uuid, item_id uuid, unit text, quantity numeric, currency text, minor numeric, day date, entry_day date, entry_number bigint, effective_at timestamp with time zone, transaction_id uuid, source_line_id uuid)
 LANGUAGE sql
 STABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  WITH may AS MATERIALIZED (SELECT north_star_internal.stock_cost_readable(c,released) AS ops)
  SELECT m.movement_id,m.item_id,m.base_unit_id,m.quantity_delta,k.currency,k.minor_delta+north_star_internal.stock_finish_minor(c,m.movement_id),m.business_day,x.accounting_date,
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
$function$;

-- 0261's check of the books, with one more: the sources of a finish add up to it, and are the lines its entry wrote.
ALTER FUNCTION north_star_internal.stock_books_reconcile(uuid) RENAME TO stock_books_reconcile_additions;
CREATE FUNCTION north_star_internal.stock_books_reconcile(c uuid) RETURNS TABLE(currency_code text,fact_minor bigint,
  asset_minor bigint,held_minor bigint,entitlement_minor bigint,clearing_minor bigint,first_movement uuid,difference bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH wrong AS (SELECT a.currency_code AS code,(array_agg(h.movement_id ORDER BY h.movement_id))[1] AS movement
    FROM platform.stock_cost_additions a JOIN platform.stock_cost_shares h USING (tenant_id,environment_id,company_id,addition_id)
    WHERE (a.tenant_id,a.environment_id,a.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AND a.split='gathered'
      AND (a.amount_minor IS DISTINCT FROM (SELECT sum(s.amount_minor) FROM platform.stock_finish_sources s WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=
          (a.tenant_id,a.environment_id,a.company_id,a.addition_id))
        OR EXISTS (SELECT FROM (SELECT s.account_id,sum(s.amount_minor) AS amount FROM platform.stock_finish_sources s WHERE (s.tenant_id,s.environment_id,s.company_id,s.addition_id)=
            (a.tenant_id,a.environment_id,a.company_id,a.addition_id) GROUP BY 1) s
          FULL JOIN (SELECT l.account_id,sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) AS amount FROM platform.ledger_lines l
            WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id)=(a.tenant_id,a.environment_id,a.company_id,a.entry_id) AND l.dimension_set_id IS NOT NULL GROUP BY 1) l
          USING (account_id) WHERE s.amount IS DISTINCT FROM l.amount)) GROUP BY 1)
  SELECT r.currency_code,r.fact_minor,r.asset_minor,r.held_minor,r.entitlement_minor,r.clearing_minor,coalesce(r.first_movement,w.movement),r.difference
    FROM north_star_internal.stock_books_reconcile_additions(c) r LEFT JOIN wrong w ON w.code=r.currency_code ORDER BY r.currency_code
$$;

-- The page of a posted finish shows what the goods cost.
ALTER FUNCTION north_star_internal.inventory_document_cost_read(text,uuid,uuid,text,uuid,bigint) RENAME TO inventory_document_cost_read_movements;
REVOKE ALL ON FUNCTION north_star_internal.inventory_document_cost_read_movements(text,uuid,uuid,text,uuid,bigint) FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE FUNCTION north_star_internal.inventory_document_cost_read(entity text,c uuid,r uuid,q text,record uuid,revision bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH read AS MATERIALIZED (SELECT north_star_internal.inventory_document_cost_read_movements(entity,c,r,q,record,revision) AS facts),
  done AS (SELECT f.movement_id,f.quantity,a.amount_minor,a.minor_scale FROM read CROSS JOIN LATERAL jsonb_array_elements(
      CASE jsonb_typeof(read.facts) WHEN 'array' THEN read.facts ELSE '[]' END) x
    JOIN platform.stock_finishes f ON (f.tenant_id,f.environment_id,f.company_id,f.movement_id::text)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,x->>'movement_id')
    JOIN platform.stock_cost_additions a ON (a.tenant_id,a.environment_id,a.company_id,a.addition_id)=(f.tenant_id,f.environment_id,f.company_id,f.addition_id))
  SELECT CASE WHEN EXISTS (SELECT FROM done) THEN (SELECT jsonb_agg(CASE WHEN d.movement_id IS NULL THEN x ELSE jsonb_set(x,'{components,0}',(x#>'{components,0}')
      ||jsonb_build_object('minorDelta',d.amount_minor::text,'valueDelta',north_star_internal.stock_rational_of(d.amount_minor::numeric/power(10::numeric,d.minor_scale)),
        'unitCost',north_star_internal.stock_rational_of(d.amount_minor::numeric/power(10::numeric,d.minor_scale)/d.quantity))) END ORDER BY n)
      FROM jsonb_array_elements(read.facts) WITH ORDINALITY y(x,n) LEFT JOIN done d ON d.movement_id::text=x->>'movement_id') ELSE read.facts END FROM read
$$;
REVOKE ALL ON FUNCTION north_star_internal.inventory_document_cost_read(text,uuid,uuid,text,uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.inventory_document_cost_read(text,uuid,uuid,text,uuid,bigint) TO north_star_module_runtime;

REVOKE ALL ON FUNCTION north_star_internal.stock_finish_kinds(uuid,text,uuid,uuid),north_star_internal.stock_finish_lines(uuid,text,uuid,uuid[]),north_star_internal.stock_finish_held(uuid,text,uuid,uuid[]),
  north_star_internal.stock_finish_minor(uuid,uuid),north_star_internal.stock_finished(uuid,text,uuid),north_star_internal.stock_finish_may(uuid,uuid,text),
  north_star_internal.stock_finish_other(uuid,text,uuid,uuid[]),north_star_internal.stock_finish_short(uuid,uuid,text,uuid),
  north_star_internal.stock_finish_order(jsonb,jsonb,uuid,uuid),north_star_internal.stock_finish_plan(uuid,text,uuid,uuid,uuid,numeric,numeric,date),
  north_star_internal.stock_finish_used(uuid,text,uuid,uuid),north_star_internal.stock_finish_of(uuid,text),
  north_star_internal.stock_finish_undo_plan(uuid,uuid,numeric,date,uuid),north_star_internal.stock_finish_book(platform.inventory_document_grants),
  north_star_internal.stock_finish_unbook(platform.inventory_document_grants),north_star_internal.stock_finish_held_guard(),
  north_star_internal.inventory_gathered_movements(platform.inventory_document_grants,uuid,jsonb),
  north_star_internal.stock_books_reconcile(uuid),north_star_internal.stock_books_reconcile_additions(uuid),
  north_star_internal.stock_book_document(platform.inventory_document_grants) FROM PUBLIC,north_star_runtime,north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.stock_finish_review(text,uuid,uuid,uuid,uuid,uuid,uuid,numeric,timestamptz),
  north_star_internal.stock_finish_standing(uuid,text,uuid,uuid) FROM PUBLIC,north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_finish_review(text,uuid,uuid,uuid,uuid,uuid,uuid,numeric,timestamptz),
  north_star_internal.stock_finish_standing(uuid,text,uuid,uuid) TO north_star_module_runtime;

-- ---- A link added later ----------------------------------------------------

-- A link added to a record type that is kept per company, to one that is not (an item), could never go live: adding its
-- foreign key reads both tables as the storage login, which sees the rows of the first and none of the second. This asks
-- the same question over every row, for every tenant, and answers one boolean; the caller holds both tables' locks.
CREATE FUNCTION north_star_internal.module_links_unmatched(source text,source_columns text[],target text,target_columns text[])
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
DECLARE unmatched boolean; BEGIN
  IF source IS NULL OR target IS NULL OR cardinality(source_columns) IS DISTINCT FROM cardinality(target_columns) OR coalesce(cardinality(source_columns),0)=0
    OR array_position(source_columns,NULL) IS NOT NULL OR array_position(target_columns,NULL) IS NOT NULL
    OR (SELECT count(*) FROM pg_catalog.pg_class r JOIN pg_catalog.pg_namespace n ON n.oid=r.relnamespace
      WHERE n.nspname='north_star_module' AND r.relname IN (source,target) AND r.relkind IN ('r','p'))<>(CASE WHEN source=target THEN 1 ELSE 2 END)
    THEN RAISE EXCEPTION 'module.unknownTable'; END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I s WHERE %s AND NOT EXISTS (SELECT FROM north_star_module.%I t WHERE %s))',source,
    (SELECT string_agg(format('s.%I IS NOT NULL',c),' AND ' ORDER BY n) FROM unnest(source_columns) WITH ORDINALITY x(c,n)),target,
    (SELECT string_agg(format('t.%I=s.%I',b,a),' AND ' ORDER BY n) FROM unnest(source_columns,target_columns) WITH ORDINALITY x(a,b,n))) INTO unmatched;
  RETURN unmatched; END $$;
REVOKE ALL ON FUNCTION north_star_internal.module_links_unmatched(text,text[],text,text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.module_links_unmatched(text,text[],text,text[]) TO north_star_module_materializer;
