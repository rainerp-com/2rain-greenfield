-- PARTS-2, MOVES: goods between two companies of one owner carry two numbers, the one they leave under and the one they
-- arrive under, each as its own company follows the item: by batch, by piece, or only counted (then it is none).
--
-- A stored line (0384) says `arrives` only where that is another number than `number`, or none. A line without the word
-- arrives under the number it left under: so every line that stands, its digest and its way back stay what they were.
-- No table, column or right. Which company follows an item how is not asked here: the posting of each half does.
CREATE FUNCTION north_star_internal.stock_company_move_arrives(l jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT CASE WHEN l ? 'arrives' THEN l->>'arrives' ELSE l->>'number' END
$$;
REVOKE ALL ON FUNCTION north_star_internal.stock_company_move_arrives(jsonb) FROM PUBLIC;

-- Whether a company of this customer ever said for itself how it follows an item. Until one does they are all alike, and a
-- move asks nothing more. It tells yes or no, and never which company or item.
CREATE FUNCTION north_star_internal.stock_followed_by_company() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.question)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),'stock.followed'))
$$;
REVOKE ALL ON FUNCTION north_star_internal.stock_followed_by_company() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_followed_by_company() TO north_star_runtime,north_star_module_runtime;

-- 0384 whole; a line back leaves under the number it arrived under, dates go by the number of each side, and goods past
-- their day that arrive without a number are named.
CREATE OR REPLACE FUNCTION north_star_internal.stock_company_move_plan(released uuid,operation text,entity text,m jsonb,instant timestamptz) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a uuid:=(m->>'from')::uuid; b uuid:=(m->>'to')::uuid; tx uuid:=gen_random_uuid(); lines jsonb:=m->'lines';
  was platform.stock_company_moves; same platform.stock_company_moves; goods uuid[]; lately boolean; books boolean; other boolean; cur text; digits smallint; found text; costs jsonb; unseen text; shown boolean:=true;
  side record; period platform.ledger_companies; day date; days jsonb:='{}'; accounts jsonb; one record; answer jsonb; bad text; past jsonb; BEGIN
  IF m->>'undoes' IS NOT NULL THEN
    SELECT * INTO was FROM platform.stock_company_moves x WHERE (x.tenant_id,x.environment_id,x.move_id)=(t,e,(m->>'undoes')::uuid);
    IF was.move_id IS NULL OR was.undoes IS NOT NULL THEN RAISE EXCEPTION 'companyMove.unavailable'; END IF;
    IF EXISTS (SELECT FROM platform.stock_company_moves x WHERE (x.tenant_id,x.environment_id,x.undoes)=(t,e,was.move_id)) THEN
      RAISE EXCEPTION 'companyMove.undone'; END IF;
    -- Back the way it came: out of the company that got it.
    a:=was.to_company_id; b:=was.from_company_id;
    SELECT jsonb_agg(jsonb_build_object('line',l->>'line','item',l->>'item','unit',l->>'unit','quantity',l->>'quantity','number',north_star_internal.stock_company_move_arrives(l),
        'from',l->>'to','to',l->>'from','fromLine',n->>'fromLine','toLine',n->>'toLine','fromMovement',f.movement,'toMovement',g.movement,'minor',l->'minor')
          -- The number it left under is the one it arrives under again.
          ||CASE WHEN l ? 'arrives' THEN jsonb_build_object('arrives',l->'number') ELSE '{}'::jsonb END ORDER BY o) INTO lines
      FROM jsonb_array_elements(was.lines) WITH ORDINALITY x(l,o) JOIN jsonb_array_elements(m->'lines') n ON n->>'line'=l->>'line'
      JOIN north_star_internal.stock_company_move_rows(released,a,was.to_transaction_id) f ON f.line=l->>'line'
      JOIN north_star_internal.stock_company_move_rows(released,b,was.from_transaction_id) g ON g.line=l->>'line';
    IF lines IS NULL OR jsonb_array_length(lines)<>jsonb_array_length(was.lines) THEN RAISE EXCEPTION 'companyMove.invalid'; END IF; END IF;
  IF a IS NULL OR b IS NULL OR a=b THEN RAISE EXCEPTION 'companyMove.invalid'; END IF;
  -- A later start or stop invalidates the original number even if the same
  -- mode was started again. The write repeats this plan under the item locks.
  IF was.move_id IS NOT NULL AND north_star_internal.stock_followed_by_company() THEN
    SELECT array_agg(DISTINCT (l->>'item')::uuid) INTO goods FROM jsonb_array_elements(lines) l;
    SELECT c.leg||' '||(z.l->>'line') INTO bad
      FROM (VALUES (a,'from'),(b,'to')) AS c(id,leg)
      CROSS JOIN LATERAL north_star_internal.item_followed(c.id,goods,'infinity') f
      JOIN jsonb_array_elements(lines) WITH ORDINALITY AS z(l,n) ON (z.l->>'item')::uuid=f.item
     WHERE isfinite(f.since) AND f.since>=was.effective_at
     ORDER BY z.n,c.leg LIMIT 1;
    IF bad IS NOT NULL THEN RAISE EXCEPTION 'companyMove.followedSince: %',bad; END IF;
  END IF;
  IF jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_array_length(lines) NOT BETWEEN 1 AND 100 OR EXISTS (SELECT FROM jsonb_array_elements(lines) l
      WHERE coalesce(l->>'quantity','') !~ '^(0|[1-9][0-9]{0,17})([.][0-9]{1,18})?$' OR (l->>'quantity')::numeric<=0
        OR num_nulls(l->>'line',l->>'item',l->>'unit',l->>'from',l->>'to',l->>'fromLine',l->>'toLine')<>0
        -- Said only where it is another number, or none: one move has one form, and one digest.
        OR (l ? 'arrives' AND (jsonb_typeof(l->'arrives') NOT IN ('string','null') OR l->>'arrives'='' OR l->>'arrives' IS NOT DISTINCT FROM l->>'number')))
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
  -- The date of a lot goes with it, from the number it leaves under to the one it arrives under; two dates for one
  -- lot are a question for a person.
  SELECT l->>'line' INTO bad FROM jsonb_array_elements(lines) l
    JOIN north_star_internal.stock_lot_dates_of(a,NULL,NULL) x ON (x.item_id,x.lot)=((l->>'item')::uuid,l->>'number')
    JOIN north_star_internal.stock_lot_dates_of(b,NULL,NULL) y ON (y.item_id,y.lot)=(x.item_id,north_star_internal.stock_company_move_arrives(l))
    WHERE y.expires_on<>x.expires_on ORDER BY 1 LIMIT 1;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'companyMove.lotDate: %',bad; END IF;
  -- Where dates are followed, goods with two dates never become one number: its date would be true of a part of the goods.
  SELECT max(l->>'line') INTO bad FROM jsonb_array_elements(lines) l
    LEFT JOIN north_star_internal.stock_lot_dates_of(a,NULL,NULL) x ON (x.item_id,x.lot)=((l->>'item')::uuid,l->>'number')
    WHERE north_star_internal.stock_company_move_arrives(l) IS NOT NULL
      AND EXISTS (SELECT FROM platform.stock_parts_on(b) p WHERE (p.part,p.item_id)=('lotExpiry',(l->>'item')::uuid))
    GROUP BY l->>'item',north_star_internal.stock_company_move_arrives(l) HAVING count(DISTINCT coalesce(x.expires_on::text,''))>1 ORDER BY 1 LIMIT 1;
  IF bad IS NOT NULL THEN RAISE EXCEPTION 'companyMove.lotDates: %',bad; END IF;
  -- Past its last good day here, and without a number there: nothing there tells it any more, so it is said before the yes.
  SELECT jsonb_agg(l->'line' ORDER BY o) INTO past FROM jsonb_array_elements(lines) WITH ORDINALITY z(l,o)
    JOIN north_star_internal.stock_lot_dates_of(a,NULL,NULL) x ON (x.item_id,x.lot)=((l->>'item')::uuid,l->>'number')
    WHERE x.expired AND north_star_internal.stock_company_move_arrives(l) IS NULL;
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
  IF past IS NOT NULL THEN answer:=answer||jsonb_build_object('past',past); END IF;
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

-- 0384 whole; the date of a lot is written for the number it arrives under, and for none where it arrives without.
CREATE OR REPLACE FUNCTION platform.stock_company_move_begin(released uuid,pinned_fence bigint,epoch text,operation text,entity text,m jsonb,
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
    SELECT DISTINCT t,e,b,x.item_id,north_star_internal.stock_company_move_arrives(l),x.expires_on,nullif(current_setting('north_star.principal_id',true),'')::uuid FROM jsonb_array_elements(plan->'lines') l
      JOIN north_star_internal.stock_lot_dates_of(a,NULL,NULL) x ON (x.item_id,x.lot)=((l->>'item')::uuid,l->>'number')
      JOIN platform.stock_parts_on(b) p ON (p.part,p.item_id)=('lotExpiry',x.item_id)
      WHERE north_star_internal.stock_company_move_arrives(l) IS NOT NULL AND NOT EXISTS (
        SELECT FROM north_star_internal.stock_lot_dates_of(b,ARRAY[x.item_id],NULL) y WHERE y.lot=north_star_internal.stock_company_move_arrives(l));
  RETURN plan; END $$;

-- 0384 whole; the number of each side is compared exactly, also where there is to be none.
CREATE OR REPLACE FUNCTION north_star_internal.stock_company_move_whole() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=NEW.tenant_id; e uuid:=NEW.environment_id; released uuid; side record; many integer; good integer; BEGIN
  SELECT p.release_id INTO STRICT released FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(t,e);
  FOR side IN SELECT * FROM (VALUES (NEW.from_company_id,NEW.from_transaction_id,-1,'from','fromMovement'),(NEW.to_company_id,NEW.to_transaction_id,1,'to','toMovement')) s(c,tx,sign,place,back) LOOP
    SELECT count(*),count(*) FILTER (WHERE EXISTS (SELECT FROM jsonb_array_elements(NEW.lines) l WHERE
        (l->>'line',l->>'item',l->>'unit',l->>side.place,side.sign*(l->>'quantity')::numeric)=(r.line,r.item::text,r.unit,r.place::text,r.quantity)
        AND (l->>side.back) IS NOT DISTINCT FROM r.reverses::text
        -- Each side by its own number, and none where none is said.
        AND CASE side.place WHEN 'to' THEN north_star_internal.stock_company_move_arrives(l) ELSE l->>'number' END IS NOT DISTINCT FROM r.number))
      INTO many,good FROM north_star_internal.stock_company_move_rows(released,side.c,side.tx) r;
    IF many<>jsonb_array_length(NEW.lines) OR good<>many THEN RAISE EXCEPTION 'companyMove.half'; END IF;
    IF NEW.in_books AND NOT EXISTS (SELECT FROM platform.stock_accounting_outcomes o LEFT JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
        WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id,o.currency_code,o.known_minor)=(t,e,side.c,side.tx,NEW.currency_code,side.sign*NEW.amount_minor)
          AND (NEW.amount_minor=0 OR (x.record_id,x.reason_code)=(side.tx,CASE WHEN NEW.undoes IS NULL THEN 'stock.companyMove' ELSE 'stock.companyMoveMirror' END)))
      THEN RAISE EXCEPTION 'companyMove.half'; END IF; END LOOP;
  RETURN NULL; END $$;
