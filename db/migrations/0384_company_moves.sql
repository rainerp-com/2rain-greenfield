-- INTERCO-STOCK-1: goods go from one of your own companies to another, at cost, both or neither.
--
-- One press makes and posts an ordinary stock adjustment in each company. One row here ties them. In books that
-- keep stock the sending company gives up the cents its own issue would give up (stock_ship_relief) and the
-- receiving one takes exactly those: due-from / stock here, stock / due-to there, on the pair's own accounts
-- (0185), which the combined report takes out again. Where neither keeps stock in its books only pieces move.
-- An undo is a row of its own that names the one it takes back: two exact mirrors.
--   Locks, all of them before the first movement, which takes one key for the whole environment: every stock key of
--   both companies (the caller, in the serializer's order); release and policy; the two companies' own records; both
--   draft documents; the item rows by ID; both stock period rows; both books rows (platform.ledger_companies). Of
--   two companies always the lower ID first. Only then half one and half two.
--   One moment: both documents carry the instant of the yes, and it is one day in both companies or nothing moves.
--   A cost that comes after the move (a bill's price, freight) stays with the company that sent the goods.
-- No role, permission, ledger role, account or grant on a table.
CREATE TABLE platform.stock_company_moves (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, move_id uuid NOT NULL,
  request_digest text NOT NULL CHECK (request_digest ~ '^[0-9a-f]{64}$'),
  principal_id uuid NOT NULL,
  from_company_id uuid NOT NULL, to_company_id uuid NOT NULL,
  from_transaction_id uuid NOT NULL, to_transaction_id uuid NOT NULL,
  -- [{line, item, unit, quantity, number, from, to, fromLine, toLine, minor, fromMovement, toMovement}]
  lines jsonb NOT NULL CHECK (jsonb_typeof(lines)='array' AND jsonb_array_length(lines) BETWEEN 1 AND 100),
  in_books boolean NOT NULL, currency_code text REFERENCES platform.ledger_currencies, amount_minor bigint,
  undoes uuid,
  -- The moment of the yes: both documents, both entries.
  effective_at timestamptz NOT NULL CHECK (isfinite(effective_at)),
  written_xact xid8 NOT NULL DEFAULT pg_current_xact_id(),
  PRIMARY KEY (tenant_id,environment_id,move_id),
  -- A move is taken back once.
  UNIQUE (tenant_id,environment_id,undoes),
  UNIQUE (tenant_id,environment_id,from_company_id,from_transaction_id),
  UNIQUE (tenant_id,environment_id,to_company_id,to_transaction_id),
  CHECK (from_company_id<>to_company_id AND from_transaction_id<>to_transaction_id AND undoes IS DISTINCT FROM move_id),
  CHECK (in_books=(currency_code IS NOT NULL) AND in_books=(amount_minor IS NOT NULL) AND (amount_minor IS NULL OR amount_minor>=0)),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id),
  FOREIGN KEY (tenant_id,environment_id,undoes) REFERENCES platform.stock_company_moves(tenant_id,environment_id,move_id)
);
CREATE INDEX stock_company_moves_newest ON platform.stock_company_moves(tenant_id,environment_id,effective_at DESC);
ALTER TABLE platform.stock_company_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.stock_company_moves FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.stock_company_moves FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.stock_company_moves
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.stock_company_moves
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- Open here, or not: the installer's stored word, with the owner's ruling (0277). No word is no.
CREATE FUNCTION north_star_internal.stock_company_moves_open() RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce('companyMoves'=ANY(north_star_internal.staff_open_change_kinds(
    north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())),false)
$$;

-- THE one place that says who may do this in a company: exactly the rights there are, asked in each of the two.
-- To post a stock document (which takes stock out and brings it in), to read it back, and intercompany_post; a live
-- company, the pinned release, today's policy, and a person: no assistant, robot or automation, whoever it works for.
-- Every door of this file asks it. Whether a company may let a role of its own do
-- this is a question for the owner (record, first lines): it would be asked here, and it is not.
CREATE FUNCTION north_star_internal.stock_company_move_right(released uuid,fence bigint,epoch text,operation text,entity text,c uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.stock_part_person(c) IS NOT NULL
    AND platform.ledger_report_access(c,released,fence,epoch)
    AND north_star_internal.ledger_may_intercompany(c)
    AND north_star_internal.stock_difference_permitted(released,operation,entity,c)
$$;

-- The stock movements of one posted document, as the stock itself has them.
CREATE FUNCTION north_star_internal.stock_company_move_rows(released uuid,c uuid,tx uuid)
RETURNS TABLE(line text,movement uuid,item uuid,unit text,place uuid,quantity numeric,number text,reverses uuid)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE ent jsonb; cols jsonb; numbered text; back text; BEGIN
  SELECT v INTO STRICT ent FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
    'northstar.compiler:projection-family.storage-target')->'entities') v WHERE v ? 'factStorage';
  cols:=ent#>'{factStorage,fieldColumns}';
  SELECT min(k->>'physicalName') FILTER (WHERE k->>'canonicalFieldId' LIKE '%:field.inventory\_movement\_tracking\_number'),
    min(k->>'physicalName') FILTER (WHERE k->>'canonicalFieldId' LIKE '%:field.inventory\_movement\_reversal\_of\_movement\_id')
    INTO numbered,back FROM jsonb_array_elements(ent->'columns') k;
  RETURN QUERY EXECUTE format('SELECT m.%I::text,m.record_id,m.%I::uuid,m.%I::text,m.%I::uuid,m.%I::numeric,%s,m.%I::uuid
      FROM north_star_module.%I m WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($1,$2,$3) AND m.archived_at IS NULL
        AND m.%I::text=''inventoryTransaction'' AND m.%I::text=$4',
      cols->>'sourceLine',cols->>'itemId',cols->>'unitId',cols->>'locationId',cols->>'quantityDelta',
      CASE WHEN numbered IS NULL THEN 'NULL::text' ELSE format('m.%I::text',numbered) END,back,
      ent->>'physicalTableName',cols->>'sourceType',cols->>'sourceId')
    USING north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,tx::text; END $$;

-- What an amount depends on, for a person who may not see it: the movements of these goods there, and the costs added
-- to them. It says that something changed, never what.
CREATE FUNCTION north_star_internal.stock_company_move_unseen(c uuid,tx uuid,items uuid[]) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH at AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e)
  SELECT encode(sha256(convert_to(jsonb_build_object(
    'movements',(SELECT jsonb_agg(m.movement_id ORDER BY m.movement_id) FROM at JOIN platform.inventory_movement_facts m
      ON (m.tenant_id,m.environment_id,m.company_id)=(at.t,at.e,c) WHERE m.transaction_id<>tx AND m.item_id=ANY(items)),
    'costs',(SELECT jsonb_agg(DISTINCT s.addition_id) FROM at JOIN platform.stock_cost_shares s ON (s.tenant_id,s.environment_id,s.company_id)=(at.t,at.e,c)
      WHERE s.item_id=ANY(items)))::text,'UTF8')),'hex')
$$;

-- What a move does, worked out in full or refused by name. `m` is {from, to, lines} or {undoes, lines}, the lines
-- of an undo naming only their two new line IDs. It writes nothing: what leaves is valued on trial rows that
-- are taken back, by the function that values a shipment, an issue and a shortage.
CREATE FUNCTION north_star_internal.stock_company_move_plan(released uuid,operation text,entity text,m jsonb,instant timestamptz) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a uuid:=(m->>'from')::uuid; b uuid:=(m->>'to')::uuid; tx uuid:=gen_random_uuid(); lines jsonb:=m->'lines';
  was platform.stock_company_moves; same platform.stock_company_moves; goods uuid[]; lately boolean; books boolean; other boolean; cur text; digits smallint; found text; costs jsonb; unseen text; shown boolean:=true;
  side record; period platform.ledger_companies; day date; days jsonb:='{}'; accounts jsonb; one record; answer jsonb; bad text; BEGIN
  IF m->>'undoes' IS NOT NULL THEN
    SELECT * INTO was FROM platform.stock_company_moves x WHERE (x.tenant_id,x.environment_id,x.move_id)=(t,e,(m->>'undoes')::uuid);
    IF was.move_id IS NULL OR was.undoes IS NOT NULL THEN RAISE EXCEPTION 'companyMove.unavailable'; END IF;
    IF EXISTS (SELECT FROM platform.stock_company_moves x WHERE (x.tenant_id,x.environment_id,x.undoes)=(t,e,was.move_id)) THEN
      RAISE EXCEPTION 'companyMove.undone'; END IF;
    -- Back the way it came: out of the company that got it.
    a:=was.to_company_id; b:=was.from_company_id;
    SELECT jsonb_agg(jsonb_build_object('line',l->>'line','item',l->>'item','unit',l->>'unit','quantity',l->>'quantity','number',l->'number',
        'from',l->>'to','to',l->>'from','fromLine',n->>'fromLine','toLine',n->>'toLine','fromMovement',f.movement,'toMovement',g.movement,'minor',l->'minor')
        ORDER BY o) INTO lines
      FROM jsonb_array_elements(was.lines) WITH ORDINALITY x(l,o) JOIN jsonb_array_elements(m->'lines') n ON n->>'line'=l->>'line'
      JOIN north_star_internal.stock_company_move_rows(released,a,was.to_transaction_id) f ON f.line=l->>'line'
      JOIN north_star_internal.stock_company_move_rows(released,b,was.from_transaction_id) g ON g.line=l->>'line';
    IF lines IS NULL OR jsonb_array_length(lines)<>jsonb_array_length(was.lines) THEN RAISE EXCEPTION 'companyMove.invalid'; END IF; END IF;
  IF a IS NULL OR b IS NULL OR a=b THEN RAISE EXCEPTION 'companyMove.invalid'; END IF;
  IF jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_array_length(lines) NOT BETWEEN 1 AND 100 OR EXISTS (SELECT FROM jsonb_array_elements(lines) l
      WHERE coalesce(l->>'quantity','') !~ '^(0|[1-9][0-9]{0,17})([.][0-9]{1,18})?$' OR (l->>'quantity')::numeric<=0
        OR num_nulls(l->>'line',l->>'item',l->>'unit',l->>'from',l->>'to',l->>'fromLine',l->>'toLine')<>0)
    OR (SELECT count(DISTINCT l->>'line')+count(DISTINCT l->>'fromLine')+count(DISTINCT l->>'toLine') FROM jsonb_array_elements(lines) l)<>3*jsonb_array_length(lines)
    THEN RAISE EXCEPTION 'companyMove.invalid'; END IF;
  -- Goods between two companies may carry sales tax; how is not decided. Going back changes nothing about that.
  IF was.move_id IS NULL THEN
    found:=north_star_internal.companies_taxed(a,b,NULL,NULL);
    IF found IS NOT NULL THEN RAISE EXCEPTION 'companyMove.tax: %',CASE found WHEN 'first' THEN 'from' WHEN 'second' THEN 'to' ELSE 'from to' END; END IF; END IF;
  books:=EXISTS (SELECT FROM platform.stock_accounting_companies x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,a));
  other:=EXISTS (SELECT FROM platform.stock_accounting_companies x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,b));
  IF books<>other THEN RAISE EXCEPTION 'companyMove.oneInBooks: %',CASE WHEN books THEN 'from' ELSE 'to' END; END IF;
  IF was.move_id IS NOT NULL AND was.in_books<>books THEN RAISE EXCEPTION 'companyMove.booksSince'; END IF;
  -- The date of a lot goes with it; two dates for one lot are a question for a person.
  SELECT l->>'line' INTO bad FROM jsonb_array_elements(lines) l
    JOIN north_star_internal.stock_lot_dates_of(a,NULL,NULL) x ON (x.item_id,x.lot)=((l->>'item')::uuid,l->>'number')
    JOIN north_star_internal.stock_lot_dates_of(b,NULL,NULL) y ON (y.item_id,y.lot)=(x.item_id,x.lot)
    WHERE y.expires_on<>x.expires_on ORDER BY 1 LIMIT 1;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'companyMove.lotDate: %',bad; END IF;
  -- The newest move of any of these goods the same way: one more since the review is a change, so that a second form
  -- for the same goods is read again and never sends them twice unseen.
  IF was.move_id IS NULL THEN
    SELECT array_agg((l->>'item')::uuid) INTO goods FROM jsonb_array_elements(lines) l;
    SELECT x.* INTO same FROM platform.stock_company_moves x WHERE (x.tenant_id,x.environment_id,x.from_company_id,x.to_company_id)=(t,e,a,b) AND x.undoes IS NULL
      AND NOT EXISTS (SELECT FROM platform.stock_company_moves z WHERE (z.tenant_id,z.environment_id,z.undoes)=(t,e,x.move_id))
      AND EXISTS (SELECT FROM jsonb_array_elements(x.lines) y WHERE (y->>'item')::uuid=ANY(goods)) ORDER BY x.effective_at DESC,x.move_id DESC LIMIT 1; END IF;
  -- Told beside it, and no part of what is agreed to: it is over in a few minutes.
  lately:=coalesce(same.effective_at>instant-interval '15 minutes',false);
  answer:=jsonb_build_object('from',a,'to',b,'undoes',was.move_id,'books',books,'before',same.move_id);
  IF NOT books THEN
    SELECT jsonb_agg(l||jsonb_build_object('minor',NULL) ORDER BY o) INTO lines FROM jsonb_array_elements(lines) WITH ORDINALITY x(l,o);
    RETURN answer||jsonb_build_object('lines',lines,'withheld',false,'lately',lately,'digest',encode(sha256(convert_to((answer||jsonb_build_object('lines',
      (SELECT jsonb_agg(l-'fromLine'-'toLine' ORDER BY o) FROM jsonb_array_elements(lines) WITH ORDINALITY x(l,o))))::text,'UTF8')),'hex')); END IF;
  FOR side IN SELECT * FROM (VALUES ('from',a),('to',b)) s(name,c) LOOP
    SELECT * INTO period FROM platform.ledger_companies x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,side.c);
    day:=north_star_internal.ledger_business_day(side.c,instant);
    IF period.books_start IS NULL OR day<period.books_start THEN RAISE EXCEPTION 'companyMove.beforeBooks: %',side.name; END IF;
    IF day<=period.closed_through THEN RAISE EXCEPTION 'companyMove.closed: % % %',side.name,day,period.closed_through; END IF;
    days:=days||jsonb_build_object(side.name,day); END LOOP;
  -- Owed here in one month and there in another, together they would not come to nothing.
  IF days->>'from'<>days->>'to' THEN RAISE EXCEPTION 'companyMove.days: % %',days->>'from',days->>'to'; END IF;
  -- This pair's own accounts: what the receiver owes the sender, and what the receiver owes it. An undo writes
  -- on the accounts of the entries it takes back, which are the same: a designation is never changed.
  SELECT jsonb_build_object('from',jsonb_build_object('stock',s.account_id,'stockCode',s.account_code,'stockName',s.label,'pair',p.account_id,'pairCode',p.account_code,'pairName',p.label),
      'to',jsonb_build_object('stock',v.account_id,'stockCode',v.account_code,'stockName',v.label,'pair',q.account_id,'pairCode',q.account_code,'pairName',q.label)),
      s.active AND v.active AND p.active AND q.active INTO accounts,other
    FROM platform.ledger_intercompany_accounts d
    JOIN platform.ledger_intercompany_accounts r ON (r.tenant_id,r.environment_id,r.company_id,r.counterparty_company_id)=(t,e,b,a)
    JOIN platform.stock_accounting_companies x ON (x.tenant_id,x.environment_id,x.company_id)=(t,e,a)
    JOIN platform.stock_accounting_companies y ON (y.tenant_id,y.environment_id,y.company_id)=(t,e,b)
    JOIN platform.ledger_accounts s ON (s.tenant_id,s.environment_id,s.company_id,s.account_id)=(t,e,a,x.asset_account)
    JOIN platform.ledger_accounts v ON (v.tenant_id,v.environment_id,v.company_id,v.account_id)=(t,e,b,y.asset_account)
    JOIN platform.ledger_accounts p ON (p.tenant_id,p.environment_id,p.company_id,p.account_id)=(t,e,a,CASE WHEN was.move_id IS NULL THEN d.due_from_account_id ELSE d.due_to_account_id END)
    JOIN platform.ledger_accounts q ON (q.tenant_id,q.environment_id,q.company_id,q.account_id)=(t,e,b,CASE WHEN was.move_id IS NULL THEN r.due_to_account_id ELSE r.due_from_account_id END)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.counterparty_company_id)=(t,e,a,b);
  IF accounts IS NULL OR (was.move_id IS NULL AND NOT other) THEN RAISE EXCEPTION 'companyMove.noAccounts'; END IF;
  -- Costs follow one after the other, in both companies: what is dated ahead there would come before these goods.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts z JOIN jsonb_array_elements(lines) l ON (l->>'item')::uuid=z.item_id
      WHERE (z.tenant_id,z.environment_id)=(t,e) AND z.company_id IN (a,b) AND z.effective_at>greatest(instant,clock_timestamp())) THEN
    RAISE EXCEPTION 'companyMove.later'; END IF;
  shown:=north_star_internal.stock_difference_costs_read(a,released) AND north_star_internal.stock_difference_costs_read(b,released);
  IF was.move_id IS NOT NULL THEN
    cur:=was.currency_code;
    -- A cost that was added later, or that a bill brought, took its share by what was here and what was gone: with
    -- the goods back it would stand where it does not belong. Taken back first, by name.
    SELECT CASE WHEN g.company_id=a THEN 'from' ELSE 'to' END||' '||(l->>'line') INTO bad FROM jsonb_array_elements(lines) l
      JOIN platform.stock_cost_shares h ON (h.tenant_id,h.environment_id,h.item_id)=(t,e,(l->>'item')::uuid) AND h.company_id IN (a,b)
      JOIN platform.stock_cost_additions g USING (tenant_id,environment_id,company_id,addition_id)
      WHERE g.recorded_at>=was.effective_at AND north_star_internal.stock_cost_standing(g.company_id,g.addition_id) ORDER BY 1 LIMIT 1;
    IF bad IS NOT NULL THEN RAISE EXCEPTION 'companyMove.costSince: %',bad; END IF;
    <<still_here>> BEGIN
      PERFORM north_star_internal.stock_require_receipt_returnable(t,e,a,was.to_transaction_id);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM<>'stockAccounting.receiptInUse' THEN RAISE; END IF;
      -- The first line whose goods took part in a cost that left the company since.
      SELECT l->>'line' INTO bad FROM jsonb_array_elements(lines) l JOIN platform.inventory_movement_facts f
          ON (f.tenant_id,f.environment_id,f.company_id,f.movement_id)=(t,e,a,(l->>'fromMovement')::uuid)
        WHERE EXISTS (SELECT FROM platform.inventory_movement_facts z WHERE (z.tenant_id,z.environment_id,z.company_id,z.item_id)=(t,e,a,f.item_id)
          AND z.quantity_delta<0 AND z.effect<>'transferOut' AND (z.effective_at,z.recorded_at)>=(f.effective_at,f.recorded_at)) ORDER BY 1 LIMIT 1;
      RAISE EXCEPTION 'companyMove.leftSince: %',coalesce(bad,lines#>>'{0,line}'); END;
    unseen:='undo';
  ELSE
    <<work>> BEGIN
      INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
          source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
          location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,basis_digest,unvalued_quantity_delta)
        SELECT t,e,a,gen_random_uuid(),tx,operation,entity,tx,entity,(l->>'fromLine')::uuid,1,'adjustment','complete',(l->>'item')::uuid,(l->>'from')::uuid,l->>'unit',
          -(l->>'quantity')::numeric,instant,greatest(instant,date_trunc('milliseconds',clock_timestamp())),s.d,repeat('0',64),'{"n":"0","d":"1"}'
          FROM (SELECT x.value,(days->>'from')::date FROM jsonb_array_elements(lines) x) s(l,d);
      cur:=north_star_internal.stock_ship_relief(t,e,a,tx);
      PERFORM north_star_internal.stock_require_append(t,e,a,tx);
      SELECT jsonb_build_object('currency',cur,'unseen',north_star_internal.stock_company_move_unseen(a,tx,(SELECT array_agg((l->>'item')::uuid) FROM jsonb_array_elements(lines) l)),
          'minor',jsonb_object_agg(f.source_line_id,(-k.minor_delta)::text)) INTO costs
        FROM platform.inventory_movement_facts f JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE (f.tenant_id,f.environment_id,f.company_id,f.transaction_id)=(t,e,a,tx);
      RAISE EXCEPTION USING ERRCODE='P8304',MESSAGE='companyMove.tried',DETAIL=costs::text;
    EXCEPTION WHEN SQLSTATE 'P8304' THEN GET STACKED DIAGNOSTICS found=PG_EXCEPTION_DETAIL; costs:=found::jsonb;
      WHEN raise_exception THEN
        IF SQLERRM NOT IN ('stockAccounting.costHoldRefused','stockAccounting.costOrder','stockAccounting.beforeFunding') THEN RAISE; END IF;
        -- Else somebody moved the same goods between the yes and now.
        RAISE EXCEPTION 'companyMove.%',CASE WHEN SQLERRM='stockAccounting.costHoldRefused' THEN 'costUnknown' ELSE 'changed' END; END;
    cur:=costs->>'currency'; unseen:=costs->>'unseen';
    SELECT jsonb_agg(l||jsonb_build_object('minor',costs#>>ARRAY['minor',l->>'fromLine']) ORDER BY o) INTO lines FROM jsonb_array_elements(lines) WITH ORDINALITY x(l,o);
    IF EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE l->>'minor' IS NULL OR (l->>'minor')::numeric<0) THEN RAISE EXCEPTION 'companyMove.costUnknown'; END IF;
    -- One currency on both sides. Nothing is converted.
    IF EXISTS (SELECT FROM jsonb_array_elements(lines) l CROSS JOIN LATERAL north_star_internal.stock_item_currencies(b,(l->>'item')::uuid,tx) y WHERE y<>cur)
      OR EXISTS (SELECT FROM platform.ledger_balances z WHERE (z.tenant_id,z.environment_id,z.company_id)=(t,e,b) AND z.currency_code<>cur
        AND NOT EXISTS (SELECT FROM platform.ledger_balances w WHERE (w.tenant_id,w.environment_id,w.company_id,w.currency_code)=(t,e,b,cur)))
      THEN RAISE EXCEPTION 'companyMove.currency'; END IF; END IF;
  SELECT minor_unit INTO STRICT digits FROM platform.ledger_currencies WHERE currency_code=cur;
  answer:=answer||jsonb_build_object('lines',lines,'currency',cur,'scale',digits,'days',days,'accounts',accounts,
    'amount',(SELECT sum((l->>'minor')::numeric)::text FROM jsonb_array_elements(lines) l));
  -- A person who reads no costs says yes to which movements there are, never to a code an amount can be guessed from.
  -- The IDs the press gives its two documents' lines are no part of what was read: every look has its own.
  RETURN answer||jsonb_build_object('withheld',NOT shown,'lately',lately,'digest',encode(sha256(convert_to(
    CASE WHEN shown THEN jsonb_set(answer,'{lines}',(SELECT jsonb_agg(l-'fromLine'-'toLine' ORDER BY o) FROM jsonb_array_elements(lines) WITH ORDINALITY x(l,o)))
      ELSE jsonb_set(answer-'amount','{lines}',(SELECT jsonb_agg(l-'minor'-'fromLine'-'toLine' ORDER BY o) FROM jsonb_array_elements(lines) WITH ORDINALITY x(l,o)))
      ||jsonb_build_object('unseen',unseen) END::text,'UTF8')),'hex')); END $$;

-- Both rights, one refusal: a company that is not yours is a company that is not there.
CREATE FUNCTION north_star_internal.stock_company_move_admit(released uuid,fence bigint,epoch text,operation text,entity text,m jsonb,OUT a uuid,OUT b uuid)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF m->>'undoes' IS NOT NULL THEN
    SELECT x.to_company_id,x.from_company_id INTO a,b FROM platform.stock_company_moves x WHERE (x.tenant_id,x.environment_id,x.move_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),(m->>'undoes')::uuid);
  ELSE a:=(m->>'from')::uuid; b:=(m->>'to')::uuid; END IF;
  IF a IS NULL OR b IS NULL OR north_star_internal.stock_company_move_right(released,fence,epoch,operation,entity,a) IS NOT TRUE
    OR north_star_internal.stock_company_move_right(released,fence,epoch,operation,entity,b) IS NOT TRUE THEN RAISE EXCEPTION 'companyMove.unavailable'; END IF;
  IF NOT north_star_internal.stock_company_moves_open() THEN RAISE EXCEPTION 'companyMove.notOpen'; END IF;
  IF a=b THEN RAISE EXCEPTION 'companyMove.sameCompany'; END IF; END $$;

-- The companies this person may move goods between: none, unless there are two and it is open here.
CREATE FUNCTION platform.stock_company_move_companies(released uuid,fence bigint,epoch text,operation text,entity text) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN cardinality(found)>1 THEN found ELSE '{}' END FROM (SELECT coalesce(array_agg(c.legal_entity_id ORDER BY c.legal_entity_id),'{}') AS found
    FROM platform.inventory_posting_configurations c WHERE (c.tenant_id,c.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND north_star_internal.stock_company_moves_open() AND north_star_internal.stock_company_move_right(released,fence,epoch,operation,entity,c.legal_entity_id)) x
$$;

-- What is read before the yes. The cents only for a person who may read what items cost in both companies.
CREATE FUNCTION platform.stock_company_move_review(released uuid,fence bigint,epoch text,operation text,entity text,m jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE plan jsonb; BEGIN
  PERFORM north_star_internal.stock_company_move_admit(released,fence,epoch,operation,entity,m);
  plan:=north_star_internal.stock_company_move_plan(released,operation,entity,m,date_trunc('milliseconds',clock_timestamp()));
  RETURN CASE WHEN plan->'withheld'='true'::jsonb THEN jsonb_set(plan-'amount','{lines}',(SELECT jsonb_agg(l-'minor' ORDER BY o)
    FROM jsonb_array_elements(plan->'lines') WITH ORDINALITY x(l,o))) ELSE plan END; END $$;

-- The yes, first part. The caller holds every stock key. Release, policy and the two companies' own records are held
-- here, and the moment of the move is taken, after which both drafts are made. The same press again gets its answer.
CREATE FUNCTION platform.stock_company_move_hold(released uuid,pinned_fence bigint,epoch text,operation text,entity text,m jsonb,move uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); a uuid; b uuid; BEGIN
  PERFORM FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,pinned_fence) FOR SHARE;
  IF NOT FOUND OR epoch IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e) THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  SELECT x.a,x.b INTO a,b FROM north_star_internal.stock_company_move_admit(released,pinned_fence,epoch,operation,entity,m) x;
  IF north_star_internal.ledger_company_live(least(a,b),true) IS NULL OR north_star_internal.ledger_company_live(greatest(a,b),true) IS NULL
    THEN RAISE EXCEPTION 'companyMove.unavailable'; END IF;
  RETURN jsonb_build_object('from',a,'to',b,'at',to_char(date_trunc('milliseconds',clock_timestamp()) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'replayed',EXISTS (SELECT FROM platform.stock_company_moves x WHERE (x.tenant_id,x.environment_id,x.move_id)=(t,e,move)
      AND x.request_digest=north_star_internal.stock_company_move_asked(m,x.from_transaction_id,x.to_transaction_id))); END $$;
-- What one press asked for, by whom: a second press under its key has to be the same.
CREATE FUNCTION north_star_internal.stock_company_move_asked(m jsonb,from_tx uuid,to_tx uuid) RETURNS text
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT encode(sha256(convert_to(jsonb_build_object('who',current_setting('north_star.principal_id',true),'asked',m,'from',from_tx,'to',to_tx)::text,'UTF8')),'hex')
$$;

-- The yes, second part, with both drafts made and before the first movement: everything the two postings and their
-- entries wait for is taken now. Then the whole is worked out again, and what differs from what was read moves
-- nothing. Writes the row, and the date of a lot that the receiving company has none for.
CREATE FUNCTION platform.stock_company_move_begin(released uuid,pinned_fence bigint,epoch text,operation text,entity text,m jsonb,
  move uuid,from_tx uuid,to_tx uuid,seen text,instant timestamptz) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a uuid; b uuid; c uuid; plan jsonb; storage jsonb; item_table text; period_table text; items uuid[]; BEGIN
  SELECT x.a,x.b INTO a,b FROM north_star_internal.stock_company_move_admit(released,pinned_fence,epoch,operation,entity,m) x;
  IF instant IS NULL OR instant>clock_timestamp() OR instant<date_trunc('milliseconds',transaction_timestamp()) THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  storage:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  SELECT i->>'physicalTableName' INTO STRICT item_table FROM jsonb_array_elements(storage->'entities') f
    JOIN jsonb_array_elements(storage->'entities') i ON i->>'entityId'=split_part(f->>'entityId',':',1)||':entity.item' WHERE f ? 'factStorage';
  SELECT p->>'physicalTableName' INTO STRICT period_table FROM jsonb_array_elements(storage->'entities') p WHERE p ? 'periodLock';
  SELECT array_agg(DISTINCT (l->>'item')::uuid) INTO items FROM jsonb_array_elements(CASE WHEN m->>'undoes' IS NULL THEN m->'lines' ELSE
    (SELECT x.lines FROM platform.stock_company_moves x WHERE (x.tenant_id,x.environment_id,x.move_id)=(t,e,(m->>'undoes')::uuid)) END) l;
  EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id)=($1,$2) AND record_id=ANY($3)
    ORDER BY record_id FOR NO KEY UPDATE) held',item_table) USING t,e,items;
  FOREACH c IN ARRAY ARRAY[least(a,b),greatest(a,b)] LOOP
    EXECUTE format('SELECT count(*) FROM (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3)
      AND archived_at IS NULL FOR NO KEY UPDATE) held',period_table) USING t,e,c; END LOOP;
  FOREACH c IN ARRAY ARRAY[least(a,b),greatest(a,b)] LOOP
    PERFORM FROM platform.ledger_companies x WHERE (x.tenant_id,x.environment_id,x.company_id)=(t,e,c) FOR NO KEY UPDATE; END LOOP;
  plan:=north_star_internal.stock_company_move_plan(released,operation,entity,m,instant);
  IF seen IS DISTINCT FROM plan->>'digest' THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  INSERT INTO platform.stock_company_moves(tenant_id,environment_id,move_id,request_digest,principal_id,from_company_id,to_company_id,
      from_transaction_id,to_transaction_id,lines,in_books,currency_code,amount_minor,undoes,effective_at)
    VALUES(t,e,move,north_star_internal.stock_company_move_asked(m,from_tx,to_tx),nullif(current_setting('north_star.principal_id',true),'')::uuid,a,b,from_tx,to_tx,
      plan->'lines',(plan->>'books')::boolean,plan->>'currency',(plan->>'amount')::bigint,(plan->>'undoes')::uuid,instant);
  INSERT INTO platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,lot,expires_on,principal_id)
    SELECT DISTINCT t,e,b,x.item_id,x.lot,x.expires_on,nullif(current_setting('north_star.principal_id',true),'')::uuid FROM jsonb_array_elements(plan->'lines') l
      JOIN north_star_internal.stock_lot_dates_of(a,NULL,NULL) x ON (x.item_id,x.lot)=((l->>'item')::uuid,l->>'number')
      JOIN platform.stock_parts_on(b) p ON (p.part,p.item_id)=('lotExpiry',x.item_id)
      WHERE NOT EXISTS (SELECT FROM north_star_internal.stock_lot_dates_of(b,ARRAY[x.item_id],NULL) y WHERE y.lot=x.lot);
  RETURN plan; END $$;

-- Asked by the posting of a half before it writes: the row of this very transaction names this document and company.
CREATE FUNCTION north_star_internal.stock_check_company_move(c uuid,move uuid,tx uuid,grant_key uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.stock_company_moves x WHERE (x.tenant_id,x.environment_id,x.move_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),move)
      AND x.written_xact=pg_current_xact_id() AND (c,tx) IN ((x.from_company_id,x.from_transaction_id),(x.to_company_id,x.to_transaction_id))
      AND (NOT x.in_books OR grant_key IS NOT NULL)) THEN RAISE EXCEPTION 'companyMove.changed'; END IF; END $$;

-- What is booked never leaves. The commit asks it of every movement (0221, 0352); a review asks it here, of movements
-- it has written and takes back, so that a person reads the refusal before the yes and not after it.
CREATE FUNCTION north_star_internal.stock_company_move_booked(c uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); ent jsonb; one jsonb; BEGIN
  SELECT v INTO STRICT ent FROM platform.active_release_pointers p CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
    'northstar.compiler:projection-family.storage-target')->'entities') v WHERE (p.tenant_id,p.environment_id)=(t,e) AND v ? 'factStorage';
  FOR one IN EXECUTE format('SELECT to_jsonb(m) FROM north_star_module.%I m WHERE (m.tenant_id,m.environment_id,m.legal_entity_id)=($1,$2,$3)
      AND m.%I::text=''inventoryTransaction'' AND m.%I::text=$4',ent->>'physicalTableName',ent#>>'{factStorage,fieldColumns,sourceType}',ent#>>'{factStorage,fieldColumns,sourceId}')
    USING t,e,c,tx::text LOOP
    PERFORM north_star_internal.booking_stock_keep(one,to_regclass(format('north_star_module.%I',ent->>'physicalTableName'))); END LOOP; END $$;

-- THE one place that lets a second entry into a transaction of a move (the writer refuses it otherwise): read from the
-- stored row, the company is the second of its two, in order; the first one's half is booked; and this transaction
-- holds both books rows, or the question does not wait but ends it.
CREATE FUNCTION north_star_internal.stock_company_move_second(move uuid,c uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); x platform.stock_company_moves; held integer; BEGIN
  SELECT * INTO x FROM platform.stock_company_moves v WHERE (v.tenant_id,v.environment_id,v.move_id)=(t,e,move) AND v.written_xact=pg_current_xact_id();
  IF NOT FOUND OR c IS DISTINCT FROM greatest(x.from_company_id,x.to_company_id) OR NOT EXISTS (SELECT FROM platform.stock_accounting_outcomes o
      WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,least(x.from_company_id,x.to_company_id),
        CASE WHEN x.from_company_id<x.to_company_id THEN x.from_transaction_id ELSE x.to_transaction_id END)) THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  SELECT count(*) INTO held FROM (SELECT FROM platform.ledger_companies b WHERE (b.tenant_id,b.environment_id)=(t,e)
    AND b.company_id IN (x.from_company_id,x.to_company_id) FOR NO KEY UPDATE NOWAIT) rows;
  IF held<>2 THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  PERFORM set_config('north_star.ledger_entry_written','',true); END $$;

-- Books one half: its facts, its cents and its entry, in the transaction that posts it. What leaves must be worth
-- exactly the cents of the row; what comes takes them as its cost, whatever the company has of the item.
CREATE FUNCTION platform.stock_finish_company_move(g uuid,inv uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_legacy_grants; x platform.stock_company_moves; ent jsonb; cols jsonb; header_table text; image jsonb; c uuid; sign integer; live boolean;
  capability text:=current_setting('north_star.creation_action',true); row_image jsonb; line jsonb; want jsonb; n integer:=0; digits smallint; whole numeric; cur text;
  instant timestamptz; day date; pair platform.ledger_intercompany_accounts; asset uuid; total bigint; pairs bigint; ids uuid[]; legs jsonb; prov jsonb; entry uuid;
  source platform.stock_accounting_outcomes; before uuid; BEGIN
  SELECT approval.* INTO a FROM platform.inventory_legacy_grants approval JOIN platform.active_release_pointers p USING (tenant_id,environment_id,release_id,fence)
    WHERE (approval.tenant_id,approval.environment_id,approval.grant_id,approval.principal_id)=(t,e,g,nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND approval.attested_at>=clock_timestamp()-interval '15 minutes' FOR SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  image:=a.reviewed; c:=a.company_id; instant:=(image->>'effectiveAt')::timestamptz;
  IF image->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e) OR image->>'effect' IS DISTINCT FROM 'adjustment'
    OR (image->>'transaction')::uuid IS DISTINCT FROM tx OR image->>'companyMove' IS NULL
    OR north_star_internal.stock_company_move_right(a.release_id,a.fence,image->>'policyVersion',a.operation_id,image->>'entity',c) IS NOT TRUE
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=a.operation_id AND op#>>'{effect,capability,targetId}'=capability)
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  PERFORM north_star_internal.stock_check_company_move(c,(image->>'companyMove')::uuid,tx,g);
  SELECT * INTO STRICT x FROM platform.stock_company_moves v WHERE (v.tenant_id,v.environment_id,v.move_id)=(t,e,(image->>'companyMove')::uuid);
  IF NOT x.in_books THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  sign:=CASE WHEN c=x.from_company_id THEN -1 ELSE 1 END; cur:=x.currency_code;
  IF instant IS DISTINCT FROM x.effective_at THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  IF c=greatest(x.from_company_id,x.to_company_id) THEN PERFORM north_star_internal.stock_company_move_second(x.move_id,c); END IF;
  SELECT v INTO STRICT ent FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,'northstar.compiler:projection-family.storage-target')->'entities') v
    WHERE v ? 'factStorage';
  SELECT v->>'physicalTableName' INTO STRICT header_table FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
    'northstar.compiler:projection-family.storage-target')->'entities') v WHERE v->>'entityId'=image->>'entity';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision)=($1,$2,$3,$4,$5)
    AND archived_at IS NULL)',header_table) INTO live USING t,e,c,(image->>'record')::uuid,(image->>'revision')::bigint+1;
  IF NOT live THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  cols:=ent#>'{factStorage,fieldColumns}';
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,c,tx,ent->>'physicalTableName',capability,g,inv);
  FOR row_image IN EXECUTE format('SELECT to_jsonb(m) FROM north_star_module.%I m WHERE (tenant_id,environment_id,legal_entity_id)=($1,$2,$3) AND %I=$4',
      ent->>'physicalTableName',image->>'transactionColumn') USING t,e,c,tx LOOP
    line:=image->'lines'->(row_image->>(cols->>'sourceLine'));
    SELECT l INTO want FROM jsonb_array_elements(x.lines) l WHERE l->>'line'=row_image->>(cols->>'sourceLine');
    IF line IS NULL OR want IS NULL OR row_image->>'archived_at' IS NOT NULL OR
      (row_image->>(cols->>'sourceType'),row_image->>(cols->>'sourceId'),(row_image->>(cols->>'sourceRevision'))::bigint,row_image->>(cols->>'postingRole'),
       row_image->>(cols->>'itemId'),row_image->>(cols->>'locationId'),row_image->>(cols->>'unitId'),(row_image->>(cols->>'quantityDelta'))::numeric,
       (row_image->>(ent#>>'{factStorage,businessPeriod,effectiveAtColumn}'))::timestamptz,row_image->>(image->>'lineColumn'),row_image->>(image->>'reversalColumn')) IS DISTINCT FROM
      (image->>'sourceType',image->>'sourceId',(image->>'revision')::bigint,image->>'roleOption',line->>'item',line->>'location',line->>'unit',(line->>'quantity')::numeric,
       instant,line->>'transactionLine',line->>'reversal')
      OR (line->>'item',line->>'unit',line->>'location',(line->>'quantity')::numeric,line->>'record',line->>'reversal') IS DISTINCT FROM
        (want->>'item',want->>'unit',want->>CASE WHEN sign<0 THEN 'from' ELSE 'to' END,sign*(want->>'quantity')::numeric,
         want->>CASE WHEN sign<0 THEN 'fromLine' ELSE 'toLine' END,want->>CASE WHEN sign<0 THEN 'fromMovement' ELSE 'toMovement' END)
      THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
    INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
      source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
      location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,basis_digest,unvalued_quantity_delta)
    VALUES(t,e,c,(row_image->>'record_id')::uuid,tx,a.operation_id,image->>'entity',(image->>'record')::uuid,
      image->>'lineEntity',(line->>'record')::uuid,(image->>'revision')::bigint,'adjustment','complete',(line->>'item')::uuid,(line->>'location')::uuid,
      line->>'unit',(line->>'quantity')::numeric,instant,(row_image->>(cols->>'recordedAt'))::timestamptz,(row_image->>'business_period')::date,
      (line->>'reversal')::uuid,encode(sha256(convert_to(jsonb_build_object('grant',g,'line',line)::text,'UTF8')),'hex'),'{"n":"0","d":"1"}'::jsonb);
    image:=jsonb_set(image,'{lines}',(image->'lines')-(row_image->>(cols->>'sourceLine'))); n:=n+1; END LOOP;
  IF n<>jsonb_array_length(x.lines) OR image->'lines'<>'{}'::jsonb THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  SELECT minor_unit INTO STRICT digits FROM platform.ledger_currencies WHERE currency_code=cur; whole:=('1'||repeat('0',digits))::numeric;
  IF x.undoes IS NOT NULL THEN
    -- The exact opposite of what the first half was worth here.
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,m.movement_id,k.currency,k.minor_scale,-k.minor_delta,jsonb_build_object('n',(-(k.covered_quantity_delta->>'n')::numeric)::text,'d',k.covered_quantity_delta->'d'),
        k.unit_cost,jsonb_build_object('n',(-(k.value_delta->>'n')::numeric)::text,'d',k.value_delta->'d')
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    IF EXISTS (SELECT FROM (SELECT DISTINCT m.item_id FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) i
        CROSS JOIN LATERAL north_star_internal.stock_cost_pool(c,i.item_id) p WHERE p.units<0 OR p.minor<0 OR (p.units=0 AND p.minor<>0))
      THEN RAISE EXCEPTION 'companyMove.leftSince: %',x.lines#>>'{0,line}'; END IF;
    SELECT o.* INTO STRICT source FROM platform.stock_company_moves w JOIN platform.stock_accounting_outcomes o ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=
        (t,e,c,CASE WHEN sign<0 THEN w.to_transaction_id ELSE w.from_transaction_id END) WHERE (w.tenant_id,w.environment_id,w.move_id)=(t,e,x.undoes);
    before:=source.entry_id;
  ELSIF sign<0 THEN
    IF north_star_internal.stock_ship_relief(t,e,c,tx) IS DISTINCT FROM cur THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  ELSE
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,m.movement_id,cur,digits,v.minor,north_star_internal.stock_rational_of(m.quantity_delta),
        jsonb_build_object('n',div(v.minor*1000000000000000000,v.g)::text,'d',div(v.u*whole,v.g)::text),north_star_internal.stock_rational_of(v.minor/whole)
      FROM platform.inventory_movement_facts m JOIN jsonb_array_elements(x.lines) l ON (l->>'toLine')::uuid=m.source_line_id
        CROSS JOIN LATERAL (SELECT (l->>'minor')::numeric AS minor,trunc(m.quantity_delta*1000000000000000000) AS u,
          gcd((l->>'minor')::numeric*1000000000000000000,trunc(m.quantity_delta*1000000000000000000)*whole) AS g) v
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx); END IF;
  -- To the cent, line by line, on this side as in the row; the other side is held to the same row.
  IF EXISTS (SELECT FROM platform.inventory_movement_facts m JOIN jsonb_array_elements(x.lines) l ON (l->>CASE WHEN sign<0 THEN 'fromLine' ELSE 'toLine' END)::uuid=m.source_line_id
      LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND (k.currency,k.minor_delta) IS DISTINCT FROM (cur,sign*(l->>'minor')::numeric))
    THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  SELECT sum(k.minor_delta),count(*) FILTER (WHERE k.minor_delta<>0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,pairs,ids
    FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  IF total IS DISTINCT FROM sign*x.amount_minor THEN RAISE EXCEPTION 'companyMove.changed'; END IF;
  INSERT INTO platform.stock_accounting_obligations VALUES(t,e,c,tx);
  IF pairs=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,source.transaction_id,ids);
    RETURN; END IF;
  SELECT * INTO STRICT pair FROM platform.ledger_intercompany_accounts d WHERE (d.tenant_id,d.environment_id,d.company_id,d.counterparty_company_id)=
    (t,e,c,CASE WHEN sign<0 THEN x.to_company_id ELSE x.from_company_id END);
  SELECT b.asset_account INTO STRICT asset FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c);
  day:=north_star_internal.ledger_business_day(c,instant);
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',(a.reviewed->>'revision')::bigint+1,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',CASE WHEN x.undoes IS NULL THEN 'stock.companyMove' ELSE 'stock.companyMoveMirror' END);
  IF before IS NULL THEN
    -- Two lines for each movement, the debit first: owed by the other company against stock, or stock against owed to it.
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,leg->>'side' DESC) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      CROSS JOIN LATERAL (VALUES
        (jsonb_build_object('accountId',asset,'roleId','northstar.ledger:role.inventory_asset','side',CASE WHEN sign<0 THEN 'C' ELSE 'D' END,'amount',abs(k.minor_delta)::bigint)),
        (jsonb_build_object('accountId',CASE WHEN sign<0 THEN pair.due_from_account_id ELSE pair.due_to_account_id END,
          'roleId',CASE WHEN sign<0 THEN 'northstar.ledger:role.other_current_asset' ELSE 'northstar.ledger:role.other_current_liability' END,
          'side',CASE WHEN sign<0 THEN 'D' ELSE 'C' END,'amount',abs(k.minor_delta)::bigint))) v(leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND k.minor_delta<>0;
  ELSE
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount)
        ORDER BY l.line_number) INTO legs FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,before,cur); END IF;
  IF legs IS NULL THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,tx,a.release_id,before,north_star_internal.ledger_entry_digest(c,'posting',cur,day,legs,prov));
  entry:=north_star_internal.ledger_write_entry(a.release_id,c,'posting',jsonb_build_object('instant',to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    cur,CASE WHEN before IS NULL THEN legs END,prov,before);
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,entry_id,mirror_of,movement_ids)
    VALUES(t,e,c,tx,'posted',cur,total,entry,source.transaction_id,ids); END $$;

-- At commit, whatever wrote the row: both documents stand, line by line the same goods with opposite sign, and in
-- books the same cents and an entry in each company for them. Half a move is no move.
CREATE FUNCTION north_star_internal.stock_company_move_whole() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; released uuid; side record; many integer; good integer; BEGIN
  SELECT p.release_id INTO STRICT released FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  FOR side IN SELECT * FROM (VALUES (NEW.from_company_id,NEW.from_transaction_id,-1,'from','fromMovement'),(NEW.to_company_id,NEW.to_transaction_id,1,'to','toMovement')) s(c,tx,sign,place,back) LOOP
    SELECT count(*),count(*) FILTER (WHERE EXISTS (SELECT FROM jsonb_array_elements(NEW.lines) l WHERE
        (l->>'line',l->>'item',l->>'unit',l->>side.place,side.sign*(l->>'quantity')::numeric)=(r.line,r.item::text,r.unit,r.place::text,r.quantity)
        AND (l->>side.back) IS NOT DISTINCT FROM r.reverses::text AND coalesce(l->>'number','')=
          CASE WHEN l->>'number' IS NULL THEN '' ELSE coalesce(r.number,'') END))
      INTO many,good FROM north_star_internal.stock_company_move_rows(released,side.c,side.tx) r;
    IF many<>jsonb_array_length(NEW.lines) OR good<>many THEN RAISE EXCEPTION 'companyMove.half'; END IF;
    IF NEW.in_books AND NOT EXISTS (SELECT FROM platform.stock_accounting_outcomes o LEFT JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
        WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id,o.currency_code,o.known_minor)=(t,e,side.c,side.tx,NEW.currency_code,side.sign*NEW.amount_minor)
          AND (NEW.amount_minor=0 OR (x.record_id,x.reason_code)=(side.tx,CASE WHEN NEW.undoes IS NULL THEN 'stock.companyMove' ELSE 'stock.companyMoveMirror' END)))
      THEN RAISE EXCEPTION 'companyMove.half'; END IF; END LOOP;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER stock_company_move_whole AFTER INSERT ON platform.stock_company_moves
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_company_move_whole();

-- What one move did, by itself or by either of its documents. Who holds both companies reads all of it. Who
-- holds one reads of its own document only that it was moved between companies, and never which other.
CREATE FUNCTION platform.stock_company_move_read(released uuid,fence bigint,epoch text,operation text,entity text,move uuid,document uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); x platform.stock_company_moves; own uuid; shown boolean; BEGIN
  SELECT * INTO x FROM platform.stock_company_moves v WHERE (v.tenant_id,v.environment_id)=(t,e)
    AND CASE WHEN document IS NULL THEN v.move_id=move ELSE document IN (v.from_transaction_id,v.to_transaction_id) END;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF north_star_internal.stock_company_move_right(released,fence,epoch,operation,entity,x.from_company_id) IS NOT TRUE
    OR north_star_internal.stock_company_move_right(released,fence,epoch,operation,entity,x.to_company_id) IS NOT TRUE THEN
    own:=CASE document WHEN x.from_transaction_id THEN x.from_company_id WHEN x.to_transaction_id THEN x.to_company_id END;
    RETURN CASE WHEN own IS NOT NULL AND north_star_internal.stock_part_person(own) IS NOT NULL AND north_star_internal.stock_difference_permitted(released,operation,entity,own) THEN
      jsonb_build_object('own',CASE own WHEN x.from_company_id THEN 'from' ELSE 'to' END,'undo',x.undoes IS NOT NULL) END; END IF;
  shown:=NOT x.in_books OR (north_star_internal.stock_difference_costs_read(x.from_company_id,released) AND north_star_internal.stock_difference_costs_read(x.to_company_id,released));
  RETURN jsonb_build_object('move',x.move_id,'from',x.from_company_id,'to',x.to_company_id,'fromDocument',x.from_transaction_id,'toDocument',x.to_transaction_id,
      'at',x.effective_at,'books',x.in_books,'undoes',x.undoes,'withheld',NOT shown,
      'undoneBy',(SELECT z.move_id FROM platform.stock_company_moves z WHERE (z.tenant_id,z.environment_id,z.undoes)=(t,e,x.move_id)),
      'lines',(SELECT jsonb_agg(CASE WHEN shown THEN l ELSE l-'minor' END ORDER BY o) FROM jsonb_array_elements(x.lines) WITH ORDINALITY y(l,o)))
    ||CASE WHEN shown AND x.in_books THEN jsonb_build_object('currency',x.currency_code,'amount',x.amount_minor::text,
        'scale',(SELECT k.minor_unit FROM platform.ledger_currencies k WHERE k.currency_code=x.currency_code),
        'entries',(SELECT coalesce(jsonb_object_agg(CASE o.company_id WHEN x.from_company_id THEN 'from' ELSE 'to' END,n.entry_number),'{}')
          FROM platform.stock_accounting_outcomes o JOIN platform.ledger_entries n USING (tenant_id,environment_id,company_id,entry_id)
          WHERE (o.tenant_id,o.environment_id)=(t,e) AND (o.company_id,o.transaction_id) IN ((x.from_company_id,x.from_transaction_id),(x.to_company_id,x.to_transaction_id)))) ELSE '{}'::jsonb END; END $$;

-- Whether this very press moved something: told only to the person who pressed, also when a right went away since.
-- Nothing of the move is told here.
CREATE FUNCTION platform.stock_company_move_did(move uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.stock_company_moves x WHERE (x.tenant_id,x.environment_id,x.move_id,x.principal_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),move,nullif(current_setting('north_star.principal_id',true),'')::uuid))
$$;

-- The newest moves between companies this person holds.
CREATE FUNCTION platform.stock_company_moves_recent(released uuid,fence bigint,epoch text,operation text,entity text) RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH mine AS MATERIALIZED (SELECT platform.stock_company_move_companies(released,fence,epoch,operation,entity) AS held)
  SELECT coalesce(array_agg(x.move_id ORDER BY x.effective_at DESC,x.move_id),'{}') FROM (SELECT v.move_id,v.effective_at FROM platform.stock_company_moves v,mine
    WHERE (v.tenant_id,v.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND v.from_company_id=ANY(mine.held) AND v.to_company_id=ANY(mine.held) ORDER BY v.effective_at DESC,v.move_id LIMIT 20) x
$$;

-- The other account of a half and its kind, for the check of the stock books; no row for any other document.
CREATE FUNCTION north_star_internal.stock_company_move_counter(c uuid,tx uuid) RETURNS TABLE(account uuid,role text)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN owed THEN d.due_from_account_id ELSE d.due_to_account_id END,
      CASE WHEN owed THEN 'northstar.ledger:role.other_current_asset' ELSE 'northstar.ledger:role.other_current_liability' END
    FROM platform.stock_company_moves x
    -- An undo stands on the accounts of what it takes back: the first sender's due-from, the first receiver's due-to.
    CROSS JOIN LATERAL (SELECT (c=x.from_company_id)=(x.undoes IS NULL) AS owed,CASE c WHEN x.from_company_id THEN x.to_company_id ELSE x.from_company_id END AS other) s
    JOIN platform.ledger_intercompany_accounts d ON (d.tenant_id,d.environment_id,d.company_id,d.counterparty_company_id)=(x.tenant_id,x.environment_id,c,s.other)
    WHERE (x.tenant_id,x.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND (c,tx) IN ((x.from_company_id,x.from_transaction_id),(x.to_company_id,x.to_transaction_id))
$$;

-- 0348 whole; the other line of a move between two companies is the pair's own account.
CREATE OR REPLACE FUNCTION north_star_internal.stock_books_reconcile_movements(c uuid)
 RETURNS TABLE(currency_code text, fact_minor bigint, asset_minor bigint, held_minor bigint, entitlement_minor bigint, clearing_minor bigint, first_movement uuid, difference bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY WITH
  facts AS (SELECT coalesce(k.currency,o.currency_code) AS code,o.known_minor,cardinality(o.movement_ids) AS expected_count,o.returns_of,m.movement_id,
      m.effect='receive' AND m.reversal_of_movement_id IS NULL AS actual_receipt,m.quantity_delta,m.item_id,m.base_unit_id,m.source_record_id,m.source_entity_id,
      CASE WHEN m.effect='receive' AND m.reversal_of_movement_id IS NULL THEN
        o.mirror_of IS NOT NULL OR m.movement_id<>ALL(o.movement_ids) OR k.currency IS DISTINCT FROM o.currency_code OR NOT EXISTS (
          SELECT FROM platform.inventory_document_grants a
          WHERE (a.tenant_id,a.environment_id,a.company_id,a.transaction_id)=(t,e,c,m.transaction_id)
            AND north_star_internal.stock_receipt_line_matches(a,m)
            AND north_star_internal.inventory_cost_matches(a,m))
        ELSE false END AS changed_cost,
      CASE WHEN m.effect IN ('issue','return') THEN 'shipment' WHEN m.effect='receive' THEN 'receipt' ELSE m.effect END AS effect,m.transaction_id,m.source_line_id,m.reversal_of_movement_id AS reverses,m.effective_at,m.recorded_at,
      k.minor_delta::bigint AS minor,coalesce(o.entry_id,x.entry_id) AS entry,(o.disposition='held' AND x.entry_id IS NULL) AS unbooked
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    JOIN (SELECT y.* FROM platform.stock_accounting_outcomes y WHERE y.currency_code IS NOT NULL) o USING (tenant_id,environment_id,company_id,transaction_id)
    LEFT JOIN platform.stock_accounting_releases x USING (tenant_id,environment_id,company_id,transaction_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)),
  -- Mirrors copy the original ledger ordering, even when their own line
  -- identifiers sort differently. Zero-value lines never have journal pairs.
  issued AS (SELECT f.movement_id,f.entry,f.minor,
      2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.effect='shipment' AND f.reverses IS NULL AND f.minor<>0),
  -- COUNT-BOOKS-1: two lines for each difference, the debit first.
  differences AS (SELECT f.movement_id,f.entry,f.minor,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS credit_line
    FROM facts f WHERE f.effect IN ('count','correction','adjustment') AND f.reverses IS NULL AND f.minor<>0),
  -- RETURN-PART-1: a part return has its own lines, in its own order.
  parts AS (SELECT f.movement_id,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS asset_line
    FROM facts f WHERE f.returns_of IS NOT NULL AND f.minor<>0),
  -- What came back of one issued movement is worth its share of the issue's cents.
  unshared AS (SELECT i.movement_id FROM facts i JOIN facts back ON back.reverses=i.movement_id AND back.code=i.code
    WHERE i.effect='shipment' AND i.reverses IS NULL GROUP BY i.movement_id,i.minor,i.quantity_delta
    HAVING bool_or(back.returns_of IS NOT NULL) AND sum(back.minor) IS DISTINCT FROM
      north_star_internal.stock_part_minor(-i.minor,-i.quantity_delta,0,sum(back.quantity_delta))),
  -- Also compare the reverse direction. A component that shrinks to
  -- zero (or disappears) must not make its journal disappear from the check.
  -- Matched nonzero pairs below plus the exact line count exclude extra legs.
  -- A held component contributes to both the fact and the held amount.
  -- Compare against the independent decision even before a journal exists.
  document_totals AS (
    SELECT f.transaction_id,f.entry,f.code,
      count(*) FILTER (WHERE f.minor<>0) AS pairs,
      count(f.minor)<>max(f.expected_count) OR sum(f.minor) IS DISTINCT FROM max(f.known_minor) AS damaged
    FROM facts f WHERE f.effect IN ('shipment','mergeOut','mergeIn','count','correction','adjustment') OR EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)
      OR f.actual_receipt GROUP BY f.transaction_id,f.entry,f.code),
  books AS (SELECT l.currency_code AS code,
      sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.kind_role_id='northstar.ledger:role.inventory_asset') AS asset,
      sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END) FILTER (WHERE a.account_id IN
        (SELECT b.clearing_account FROM platform.stock_accounting_companies b WHERE (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
         UNION SELECT r.clearing_account_id FROM platform.stock_clearing_entitlements r WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c))) AS clearing
    FROM platform.ledger_lines l JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c) GROUP BY l.currency_code),
  -- Live entitlements: every entitlement less those a mirror has retired (a held mirror retires at once).
  rights AS (SELECT r.currency_code AS code,sum(r.amount_minor) FILTER (WHERE x.movement_id IS NULL) AS minor
    FROM platform.stock_clearing_entitlements r LEFT JOIN platform.stock_clearing_retirements x USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (r.tenant_id,r.environment_id,r.company_id)=(t,e,c) GROUP BY r.currency_code),
  -- SUPPLIER-CREDIT-1: goods sent back out of a receipt have their own journal,
  -- in their own order. Their settlement names them.
  sent AS (SELECT f.movement_id,2*row_number() OVER (PARTITION BY f.transaction_id ORDER BY f.source_line_id) AS clearing_line
    FROM facts f JOIN north_star_internal.stock_sent_back(c) s ON s.movement_id=f.movement_id WHERE f.minor<>0),
  -- What is gone of one receipt line never passes its cents, and is all of them
  -- once every unit is gone.
  unshared_receipts AS (SELECT coalesce(o.reverses,o.movement_id) AS receipt_movement FROM north_star_internal.stock_sent_back(c) s
    JOIN facts f ON f.movement_id=s.movement_id JOIN facts o ON o.movement_id=f.reverses JOIN facts r ON r.movement_id=coalesce(o.reverses,o.movement_id)
    CROSS JOIN LATERAL (SELECT r.minor+north_star_internal.bill_price_on(c,r.movement_id) AS minor) worth
    GROUP BY 1,worth.minor,r.quantity_delta HAVING -sum(f.minor) NOT BETWEEN 0 AND worth.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta
      OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-worth.minor)),
  -- A booked movement whose entitlement, asset line or clearing line is not its stored component: the
  -- entitlement amount, the asset line (role, amount, side) and the clearing line (account, amount, side),
  -- in the movement's own entry; a mirror movement also needs the retirement of the entitlement it reverses.
  wrong AS (SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f WHERE f.effect='receipt' AND f.minor<>0 AND NOT f.unbooked
    AND NOT EXISTS (SELECT FROM north_star_internal.stock_sent_back(c) s WHERE s.movement_id=f.movement_id)
    AND NOT EXISTS (SELECT FROM platform.stock_clearing_entitlements r JOIN platform.ledger_lines l
      ON (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number-1)
      JOIN platform.ledger_lines g
      ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.line_number)=(r.tenant_id,r.environment_id,r.company_id,f.entry,r.original_line_number)
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(f.reverses,f.movement_id))
        AND r.amount_minor=abs(f.minor) AND r.currency_code=f.code
        AND (NOT f.actual_receipt OR (r.quantity=f.quantity_delta
          AND (r.transaction_id,r.source_entity_id,r.source_record_id,r.source_line_id,r.item_id,r.base_unit_id)=
            (f.transaction_id,f.source_entity_id,f.source_record_id,f.source_line_id,f.item_id,f.base_unit_id)))
        AND (f.reverses IS NOT NULL OR r.original_entry_id=f.entry)
        AND (f.reverses IS NULL OR EXISTS (SELECT FROM platform.stock_clearing_retirements x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.movement_id,x.reversal_movement_id)=(t,e,c,r.movement_id,f.movement_id)))
        AND l.role_id='northstar.ledger:role.inventory_asset' AND l.amount=abs(f.minor) AND l.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND g.account_id=r.clearing_account_id AND g.amount=abs(f.minor) AND g.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.changed_cost OR (f.effect='shipment' AND f.minor IS NULL)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect='shipment' AND f.returns_of IS NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM issued i CROSS JOIN platform.stock_accounting_companies b
      JOIN platform.stock_cost_of_sales_accounts s USING(tenant_id,environment_id,company_id)
      JOIN platform.stock_books_claims claim USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines a USING(tenant_id,environment_id,company_id)
      JOIN platform.ledger_lines x USING(tenant_id,environment_id,company_id,entry_id,currency_code)
      WHERE (b.tenant_id,b.environment_id,b.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND i.movement_id=coalesce(f.reverses,f.movement_id)
        AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL THEN i.entry END
        AND i.minor=CASE WHEN f.reverses IS NULL THEN f.minor ELSE -f.minor END
        AND (a.entry_id,a.currency_code,a.line_number,a.account_id,a.amount)=(f.entry,f.code,i.asset_line,b.asset_account,abs(f.minor))
        AND a.role_id='northstar.ledger:role.inventory_asset' AND a.side=CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END
        AND (x.line_number,x.account_id,x.amount)=(i.asset_line-1,s.cost_account,abs(f.minor))
        AND x.role_id='northstar.ledger:role.cost_of_sales' AND x.side=CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END)
    UNION ALL
    -- A booked part: debit stock, credit cost of sales, on the accounts and the
    -- record of the line it puts back, for its own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.returns_of IS NOT NULL AND f.minor<>0 AND NOT f.unbooked AND NOT EXISTS (
      SELECT FROM parts p JOIN issued i ON i.movement_id=f.reverses
      JOIN platform.stock_books_claims claim ON (claim.tenant_id,claim.environment_id,claim.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND claim.original_entry_id IS NULL
      JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line)
      JOIN platform.ledger_lines x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code,x.line_number)=
        (t,e,c,f.entry,f.code,p.asset_line-1)
      JOIN platform.ledger_lines oa ON (oa.tenant_id,oa.environment_id,oa.company_id,oa.entry_id,oa.currency_code,oa.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line)
      JOIN platform.ledger_lines ox ON (ox.tenant_id,ox.environment_id,ox.company_id,ox.entry_id,ox.currency_code,ox.line_number)=
        (t,e,c,i.entry,f.code,i.asset_line-1)
      WHERE p.movement_id=f.movement_id AND (a.side,a.amount,x.side,x.amount)=('D',f.minor,'C',f.minor)
        AND (a.account_id,a.role_id,x.account_id,x.role_id)=(oa.account_id,oa.role_id,ox.account_id,ox.role_id)
        AND x.dimension_set_id IS NOT DISTINCT FROM ox.dimension_set_id)
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    WHERE f.effect IN ('count','correction','adjustment') AND (f.minor IS NULL OR (f.minor<>0 AND NOT EXISTS (
      SELECT FROM differences o JOIN platform.stock_accounting_companies b ON (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
      JOIN platform.stock_books_claims claim ON (claim.tenant_id,claim.environment_id,claim.company_id,claim.transaction_id)=(t,e,c,f.transaction_id)
        AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL AND NOT north_star_internal.stock_opening_booked(c,f.transaction_id) THEN o.entry END
      JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
        (t,e,c,f.entry,f.code,o.credit_line-CASE WHEN o.minor>0 THEN 1 ELSE 0 END)
      JOIN platform.ledger_lines x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code,x.line_number)=
        (t,e,c,f.entry,f.code,o.credit_line-CASE WHEN o.minor>0 THEN 0 ELSE 1 END)
      WHERE o.movement_id=coalesce(f.reverses,f.movement_id) AND o.minor=CASE WHEN f.reverses IS NULL THEN f.minor ELSE -f.minor END
        AND (a.account_id,a.role_id,a.side,a.amount)=(b.asset_account,'northstar.ledger:role.inventory_asset',CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END,abs(f.minor))
        AND NOT EXISTS (SELECT FROM north_star_internal.stock_company_move_counter(c,f.transaction_id) z WHERE z.account<>x.account_id)
        AND (x.role_id,x.side,x.amount)=(coalesce((SELECT z.role FROM north_star_internal.stock_company_move_counter(c,f.transaction_id) z),
          CASE WHEN north_star_internal.stock_opening_booked(c,f.transaction_id)
          THEN 'northstar.ledger:role.opening_balance' ELSE 'northstar.ledger:role.stock_differences' END),CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END,abs(f.minor)))))
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f JOIN unshared u ON u.movement_id=f.movement_id
    UNION ALL
    -- Goods sent back, or in again: the stock account against the clearing
    -- account their receipt was booked on, for their own frozen cents.
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN north_star_internal.stock_sent_back(c) s ON s.movement_id=f.movement_id JOIN facts o ON o.movement_id=f.reverses
    WHERE f.minor IS NOT NULL AND (EXISTS (SELECT FROM unshared_receipts u WHERE u.receipt_movement=coalesce(o.reverses,o.movement_id))
      OR s.clearing_minor IS DISTINCT FROM -f.minor OR s.quantity IS DISTINCT FROM -f.quantity_delta
      OR (f.minor<>0 AND NOT EXISTS (
        SELECT FROM sent p JOIN platform.stock_clearing_entitlements r
          ON (r.tenant_id,r.environment_id,r.company_id,r.movement_id)=(t,e,c,coalesce(o.reverses,o.movement_id))
        JOIN platform.stock_accounting_companies b ON (b.tenant_id,b.environment_id,b.company_id)=(t,e,c)
        JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line-1)
        JOIN platform.ledger_lines g ON (g.tenant_id,g.environment_id,g.company_id,g.entry_id,g.currency_code,g.line_number)=
          (t,e,c,f.entry,f.code,p.clearing_line)
        WHERE p.movement_id=f.movement_id AND s.receipt_movement=f.reverses AND s.account_id=r.clearing_account_id
          AND (a.account_id,a.role_id,a.side,a.amount)=(b.asset_account,'northstar.ledger:role.inventory_asset',CASE WHEN f.minor<0 THEN 'C' ELSE 'D' END,abs(f.minor))
          AND (g.account_id,g.side,g.amount)=(r.clearing_account_id,CASE WHEN f.minor<0 THEN 'D' ELSE 'C' END,abs(f.minor)))))),
  -- Prefer the exact discrepant movement to a document-level discrepancy.
  -- Only fall back to the affected document if no broken pair can be named.
  problems AS (
    SELECT * FROM wrong
    UNION ALL
    SELECT f.code,f.movement_id,f.effective_at,f.recorded_at FROM facts f
    JOIN document_totals z ON z.transaction_id=f.transaction_id
    WHERE (z.damaged OR (z.entry IS NOT NULL AND z.pairs*2<>(SELECT count(*) FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,z.entry,z.code))))
      AND NOT EXISTS (SELECT FROM wrong w JOIN facts related ON related.movement_id=w.movement_id
        WHERE related.transaction_id=f.transaction_id)),
  codes AS (SELECT f.code FROM facts f UNION SELECT b.code FROM books b UNION SELECT r.code FROM rights r)
  SELECT cur.code,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)::bigint,
    coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)::bigint,
    coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0)::bigint,
    coalesce((SELECT r.minor FROM rights r WHERE r.code=cur.code),0)::bigint,
    coalesce((SELECT b.clearing FROM books b WHERE b.code=cur.code),0)::bigint,
    (SELECT w.movement_id FROM problems w WHERE w.code=cur.code ORDER BY w.effective_at,w.recorded_at,w.movement_id LIMIT 1),
    (coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code),0)
      -coalesce((SELECT b.asset FROM books b WHERE b.code=cur.code),0)
      -coalesce((SELECT sum(f.minor) FROM facts f WHERE f.code=cur.code AND f.unbooked),0))::bigint
    FROM codes cur ORDER BY cur.code; END $function$;

-- 0309 whole; of a move between two companies only who reads costs in both sees amounts.
CREATE OR REPLACE FUNCTION platform.stock_difference_read(released uuid,expected_fence bigint,read_query text,c uuid,entity text,record uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); a platform.inventory_legacy_grants; tx uuid; answer jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,expected_fence))
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'queries') q
      WHERE q->>'queryId'=read_query AND north_star_internal.stock_route_permitted(released,
        jsonb_build_object('readBackQueryId',read_query,'permissionId',q->>'permissionId','stockBinding',jsonb_build_object('familyId',entity)),c)) THEN RETURN NULL; END IF;
  SELECT g.* INTO a FROM platform.inventory_legacy_grants g JOIN platform.inventory_legacy_posts p USING (tenant_id,environment_id,company_id,grant_id)
    WHERE (g.tenant_id,g.environment_id,g.company_id)=(t,e,c) AND (g.reviewed->>'entity',g.reviewed->>'record')=(entity,record::text)
      AND g.reviewed->>'effect' IN ('count','correction','adjustment');
  IF NOT FOUND THEN RETURN NULL; END IF;
  tx:=(a.reviewed->>'transaction')::uuid;
  answer:=jsonb_build_object('bookedOn',north_star_internal.ledger_business_day(c,(a.reviewed->>'effectiveAt')::timestamptz),
    -- Only a count was counted: asked for no moment, the calendar refuses, and nothing at all was said of an adjustment.
    'countedOn',CASE WHEN a.reviewed ? 'countedAt' THEN north_star_internal.ledger_business_day(c,(a.reviewed->>'countedAt')::timestamptz) END,
    'opening',coalesce(a.reviewed->'opening'='true'::jsonb,false));
  IF NOT north_star_internal.stock_difference_costs_read(c,released)
    -- The cents of a move between two companies are the cost of both.
    OR EXISTS (SELECT FROM platform.stock_company_moves x WHERE (x.tenant_id,x.environment_id)=(t,e) AND (c,tx) IN ((x.from_company_id,x.from_transaction_id),(x.to_company_id,x.to_transaction_id))
      AND NOT north_star_internal.stock_difference_costs_read(CASE c WHEN x.from_company_id THEN x.to_company_id ELSE x.from_company_id END,released))
    THEN RETURN answer||'{"withheld":true}'; END IF;
  RETURN answer||jsonb_build_object(
    'entry',(SELECT x.entry_number FROM platform.stock_accounting_outcomes o JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
      WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,tx)),
    'by',(SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id,s.principal_id)=(t,a.human_id) LIMIT 1),
    'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('line',l.key,'item',l.value->>'item','quantity',trim_scale(m.quantity_delta)::text,'currency',k.currency,
        'scale',k.minor_scale,'minor',k.minor_delta::text,'stated',a.reviewed#>ARRAY['foundCosts',l.value->>'record']) ORDER BY m.source_line_id)
      FROM jsonb_each(a.reviewed->'lines') l JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.source_line_id::text)=
          (t,e,c,tx,l.value->>'record') JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)),'[]')); END $$;

REVOKE ALL ON FUNCTION north_star_internal.stock_company_moves_open(),north_star_internal.stock_company_move_right(uuid,bigint,text,text,text,uuid),
  north_star_internal.stock_company_move_rows(uuid,uuid,uuid),north_star_internal.stock_company_move_plan(uuid,text,text,jsonb,timestamptz),
  north_star_internal.stock_company_move_unseen(uuid,uuid,uuid[]),
  north_star_internal.stock_company_move_admit(uuid,bigint,text,text,text,jsonb),north_star_internal.stock_check_company_move(uuid,uuid,uuid,uuid),
  north_star_internal.stock_company_move_whole(),north_star_internal.stock_company_move_asked(jsonb,uuid,uuid),north_star_internal.stock_company_move_second(uuid,uuid),north_star_internal.stock_company_move_booked(uuid,uuid),north_star_internal.stock_company_move_counter(uuid,uuid),
  platform.stock_company_move_companies(uuid,bigint,text,text,text),platform.stock_company_move_review(uuid,bigint,text,text,text,jsonb),
  platform.stock_company_move_hold(uuid,bigint,text,text,text,jsonb,uuid),platform.stock_company_move_begin(uuid,bigint,text,text,text,jsonb,uuid,uuid,uuid,text,timestamptz),platform.stock_finish_company_move(uuid,uuid,uuid),
  platform.stock_company_move_read(uuid,bigint,text,text,text,uuid,uuid),platform.stock_company_moves_recent(uuid,bigint,text,text,text),platform.stock_company_move_did(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stock_company_move_companies(uuid,bigint,text,text,text),platform.stock_company_move_review(uuid,bigint,text,text,text,jsonb),
  platform.stock_company_move_hold(uuid,bigint,text,text,text,jsonb,uuid),platform.stock_company_move_begin(uuid,bigint,text,text,text,jsonb,uuid,uuid,uuid,text,timestamptz),platform.stock_finish_company_move(uuid,uuid,uuid),
  platform.stock_company_move_read(uuid,bigint,text,text,text,uuid,uuid),platform.stock_company_moves_recent(uuid,bigint,text,text,text),platform.stock_company_move_did(uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_check_company_move(uuid,uuid,uuid,uuid),north_star_internal.stock_company_move_booked(uuid,uuid) TO north_star_module_runtime;
