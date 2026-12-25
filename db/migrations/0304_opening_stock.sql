-- MOVE-IN-1: stock a business already had when its books start, for a company that keeps stock in its books.
--
-- A count of the type "Opening inventory" brings items in at what a person says one costs: debit Inventory, credit
-- opening balance equity, one `opening` entry dated the day before the books start (ADR-0093 section 8, as 0155
-- does for open bills). Its movements stand at the end of that day, so whatever is dated later comes after them
-- and the average cost starts from here.
--   Only before anything else moved: another movement of the item anywhere in the company refuses it. The same
--   item counted at two places is two openings, each at its own cost.
--   Undone by the count's own reversal, while no other movement of its items followed: the exact mirror, same day.
-- Closed until the installer opens it by its own word, `openingStock`. No role, permission or table grant. Of the
-- three new functions of the application login two ask the document's own permission and one tells only a day.
-- `opening_bills_read` serves the page of open bills, whose posting is 0155's.

CREATE FUNCTION north_star_internal.stock_opening_open(t uuid,e uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce('openingStock'=ANY(north_star_internal.staff_open_change_kinds(t,e)),false)
$$;

-- The account open bills are booked against too (0155): the company's choice for the role, else its one active account.
CREATE FUNCTION north_star_internal.stock_opening_account(c uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); chosen uuid; found uuid[]; BEGIN
  SELECT b.account_id INTO chosen FROM platform.ledger_account_bindings b JOIN platform.ledger_accounts x USING (tenant_id,environment_id,company_id,account_id)
    WHERE (b.tenant_id,b.environment_id,b.company_id,b.role_id,x.kind_role_id)=(t,e,c,'northstar.ledger:role.opening_balance','northstar.ledger:role.opening_balance')
      AND b.qualifier IS NULL AND b.currency_code IS NULL AND x.active;
  IF chosen IS NOT NULL THEN RETURN chosen; END IF;
  SELECT array_agg(account_id) INTO found FROM platform.ledger_accounts
    WHERE (tenant_id,environment_id,company_id,kind_role_id)=(t,e,c,'northstar.ledger:role.opening_balance') AND active;
  IF found IS NULL THEN RAISE EXCEPTION 'stockOpening.noAccount'; END IF;
  IF cardinality(found)>1 THEN RAISE EXCEPTION 'stockOpening.manyAccounts'; END IF;
  RETURN found[1]; END $$;

-- Whether one stock transaction was booked as opening stock, or took one back.
CREATE FUNCTION north_star_internal.stock_opening_booked(c uuid,tx uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.inventory_legacy_posts p JOIN platform.inventory_legacy_grants g USING (tenant_id,environment_id,company_id,grant_id)
    WHERE (p.tenant_id,p.environment_id,p.company_id,p.transaction_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,tx) AND g.reviewed->'opening'='true'::jsonb)
$$;

-- The last instant of the day before the books start, in the company's own calendar.
CREATE FUNCTION north_star_internal.stock_opening_instant(c uuid) RETURNS timestamptz
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); start date; cal record; instant timestamptz; BEGIN
  SELECT books_start INTO start FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  IF start IS NULL THEN RAISE EXCEPTION 'stockAccounting.beforeBooks'; END IF;
  SELECT v.time_zone AS zone,v.business_day_boundary AS boundary INTO STRICT cal
    FROM north_star_internal.business_calendar_at(t,e,c,start::timestamp AT TIME ZONE 'UTC') v;
  instant:=((start+cal.boundary) AT TIME ZONE cal.zone)-interval '1 millisecond';
  IF north_star_internal.ledger_business_day(c,instant)<>start-1 THEN RAISE EXCEPTION 'stockOpening.day'; END IF;
  RETURN instant; END $$;

-- When a count is opening stock, the instant it is booked at; else null. `source`: the count it takes back.
CREATE FUNCTION platform.stock_opening_at(c uuid,source uuid) RETURNS timestamptz
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c)) THEN RETURN NULL; END IF;
  IF source IS NULL THEN
    IF NOT north_star_internal.stock_opening_open(t,e) THEN RETURN NULL; END IF;
  ELSIF NOT EXISTS (SELECT FROM platform.inventory_legacy_grants g JOIN platform.inventory_legacy_posts p USING (tenant_id,environment_id,company_id,grant_id)
      WHERE (g.tenant_id,g.environment_id,g.company_id)=(t,e,c) AND g.reviewed->>'record'=source::text AND g.reviewed->'opening'='true'::jsonb) THEN RETURN NULL; END IF;
  RETURN north_star_internal.stock_opening_instant(c); END $$;

-- The day opening stock is booked on, reached and open, under the lock the ledger's writer takes itself.
CREATE FUNCTION north_star_internal.stock_opening_day(c uuid,instant timestamptz) RETURNS date
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE books platform.ledger_companies; BEGIN
  SELECT * INTO STRICT books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) FOR SHARE;
  IF instant IS DISTINCT FROM north_star_internal.stock_opening_instant(c) THEN RAISE EXCEPTION 'stockDifference.changed'; END IF;
  IF instant>clock_timestamp() THEN RAISE EXCEPTION 'stockOpening.notReached: %',books.books_start-1; END IF;
  IF books.cutover_sealed_at IS NOT NULL THEN RAISE EXCEPTION 'stockOpening.sealed'; END IF;
  IF books.books_start-1<=books.closed_through THEN RAISE EXCEPTION 'stockDifference.closed: % %',books.books_start-1,books.closed_through; END IF;
  RETURN books.books_start-1; END $$;

-- Nothing but opening stock ever moved these items in this company, at any place. Every posting of the company holds
-- its stock period row to the commit, so one that came first is seen here.
CREATE FUNCTION north_star_internal.stock_opening_alone(c uuid,tx uuid,undo boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); item uuid; BEGIN
  SELECT m.item_id INTO item FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id)=(t,e,c)
      AND m.item_id IN (SELECT x.item_id FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx))
      AND m.transaction_id<>tx AND NOT north_star_internal.stock_opening_booked(c,m.transaction_id)
    ORDER BY m.item_id LIMIT 1;
  IF item IS NOT NULL THEN RAISE EXCEPTION '%',CASE WHEN undo THEN 'stockOpening.followed: ' ELSE 'stockOpening.moved: ' END||item; END IF; END $$;

-- The frozen cents of every line: quantity times the cost a person stated, half up to a cent. Its one currency.
CREATE FUNCTION north_star_internal.stock_opening_value(c uuid,tx uuid,stated jsonb) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  cur text; other text; f record; digits smallint; u numeric; given jsonb; used integer:=0; BEGIN
  FOR f IN SELECT m.* FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)
      ORDER BY m.source_line_id LOOP
    IF f.quantity_delta<=0 THEN RAISE EXCEPTION 'stockOpening.onlyAdds'; END IF;
    given:=stated->f.source_line_id::text; used:=used+1;
    IF given IS NULL THEN RAISE EXCEPTION 'stockOpening.costNeeded'; END IF;
    IF jsonb_typeof(given->'unitCost') IS DISTINCT FROM 'string' OR given->>'unitCost' !~ '^[0-9]{1,12}([.][0-9]{1,6})?$' THEN
      RAISE EXCEPTION 'stockDifference.costInvalid'; END IF;
    other:=given->>'currency'; digits:=NULL; SELECT minor_unit INTO digits FROM platform.ledger_currencies WHERE currency_code=other;
    IF digits IS NULL THEN RAISE EXCEPTION 'stockDifference.costInvalid'; END IF;
    IF EXISTS (SELECT FROM north_star_internal.stock_item_currencies(c,f.item_id,tx) x WHERE x<>other) THEN
      RAISE EXCEPTION 'stockDifference.otherCurrency: %',(SELECT string_agg(x,' or ' ORDER BY x) FROM north_star_internal.stock_item_currencies(c,f.item_id,tx) x); END IF;
    IF cur<>other THEN RAISE EXCEPTION 'stockDifference.currencies'; END IF;
    cur:=other; u:=(given->>'unitCost')::numeric;
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
      VALUES(t,e,c,f.movement_id,other,digits,round(f.quantity_delta*u*('1'||repeat('0',digits))::numeric),north_star_internal.stock_rational_of(f.quantity_delta),
        north_star_internal.stock_rational_of(u),north_star_internal.stock_rational_of(f.quantity_delta*u)); END LOOP;
  -- A cost for a line that is not there is a review of something else.
  IF used<>(SELECT count(*) FROM jsonb_object_keys(coalesce(stated,'{}'))) THEN RAISE EXCEPTION 'stockDifference.changed'; END IF;
  RETURN cur; END $$;

-- 0299 whole, plus opening stock: its own word and its own account.
CREATE OR REPLACE FUNCTION north_star_internal.stock_check_fresh(c uuid, effect text, grant_key uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$ BEGIN
  IF effect='opening' THEN
    IF NOT north_star_internal.stock_opening_open(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) THEN
      RAISE EXCEPTION 'stockOpening.notOpen'; END IF;
    PERFORM north_star_internal.stock_opening_account(c);
    IF grant_key IS NULL THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
    RETURN; END IF;
  IF effect IN ('count','correction','adjustment') AND EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=
      (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)) THEN
    IF NOT north_star_internal.stock_differences_open(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) THEN
      RAISE EXCEPTION 'stockDifference.notOpen'; END IF;
    PERFORM north_star_internal.stock_difference_account(c);
    IF grant_key IS NULL THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
    RETURN; END IF;
  IF EXISTS (SELECT FROM platform.stock_accounting_companies b WHERE (tenant_id,environment_id,company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
    AND EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(b.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op ? 'stockBinding'
      AND north_star_internal.stock_route_permitted(b.release_id,op,c))) THEN
    IF NOT (effect IS NOT DISTINCT FROM 'shipment' AND EXISTS (SELECT FROM platform.stock_cost_of_sales_accounts
        WHERE (tenant_id,environment_id,company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c))) THEN
      IF effect IS DISTINCT FROM 'transfer' AND effect IS DISTINCT FROM 'receipt' THEN RAISE EXCEPTION 'stockAccounting.valuedRefused'; END IF; END IF;
    IF grant_key IS NULL THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF; END IF; END $function$;

-- 0299 whole, plus opening stock: its other line is opening balance equity.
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
    GROUP BY 1,r.minor,r.quantity_delta HAVING -sum(f.minor) NOT BETWEEN 0 AND r.minor OR -sum(f.quantity_delta) NOT BETWEEN 0 AND r.quantity_delta
      OR (sum(f.quantity_delta)=-r.quantity_delta AND sum(f.minor)<>-r.minor)),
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
        AND claim.original_entry_id IS NOT DISTINCT FROM CASE WHEN f.reverses IS NOT NULL THEN o.entry END
      JOIN platform.ledger_lines a ON (a.tenant_id,a.environment_id,a.company_id,a.entry_id,a.currency_code,a.line_number)=
        (t,e,c,f.entry,f.code,o.credit_line-CASE WHEN o.minor>0 THEN 1 ELSE 0 END)
      JOIN platform.ledger_lines x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id,x.currency_code,x.line_number)=
        (t,e,c,f.entry,f.code,o.credit_line-CASE WHEN o.minor>0 THEN 0 ELSE 1 END)
      WHERE o.movement_id=coalesce(f.reverses,f.movement_id) AND o.minor=CASE WHEN f.reverses IS NULL THEN f.minor ELSE -f.minor END
        AND (a.account_id,a.role_id,a.side,a.amount)=(b.asset_account,'northstar.ledger:role.inventory_asset',CASE WHEN f.minor>0 THEN 'D' ELSE 'C' END,abs(f.minor))
        AND (x.role_id,x.side,x.amount)=(CASE WHEN EXISTS (SELECT FROM platform.ledger_entries y WHERE
            (y.tenant_id,y.environment_id,y.company_id,y.entry_id)=(t,e,c,f.entry) AND y.reason_code IN ('stock.opening','stock.openingMirror'))
          THEN 'northstar.ledger:role.opening_balance' ELSE 'northstar.ledger:role.stock_differences' END,CASE WHEN f.minor>0 THEN 'C' ELSE 'D' END,abs(f.minor)))))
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

-- 0299 whole, plus opening stock: every line at the cost a person stated, against opening balance equity, as
-- an opening entry of the day before the books start; taken back by the mirror of the same day.
CREATE OR REPLACE FUNCTION north_star_internal.stock_book_difference(a platform.inventory_legacy_grants,tx uuid,shown boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=a.tenant_id; e uuid:=a.environment_id; c uuid:=a.company_id; b platform.stock_accounting_companies; instant timestamptz:=(a.reviewed->>'effectiveAt')::timestamptz;
  account uuid; cur text; back bigint; facts bigint; original uuid; source platform.stock_accounting_outcomes; total bigint; pairs bigint; ids uuid[]; legs jsonb; prov jsonb; entry uuid; day date;
  opening boolean:=coalesce(a.reviewed->'opening'='true'::jsonb,false); kind text; BEGIN
  SELECT * INTO STRICT b FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  kind:=CASE WHEN opening THEN 'opening' ELSE 'posting' END;
  day:=CASE WHEN opening THEN north_star_internal.stock_opening_day(c,instant) ELSE north_star_internal.stock_difference_day(c,instant) END;
  account:=CASE WHEN opening THEN north_star_internal.stock_opening_account(c) ELSE north_star_internal.stock_difference_account(c) END;
  SELECT count(*),count(m.reversal_of_movement_id) INTO facts,back FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  -- Counted, and nothing is different.
  IF facts=0 THEN RETURN; END IF;
  IF opening THEN PERFORM north_star_internal.stock_opening_alone(c,tx,back>0); END IF;
  IF back=0 THEN
    cur:=CASE WHEN opening THEN north_star_internal.stock_opening_value(c,tx,coalesce(a.reviewed->'foundCosts','{}'))
      ELSE north_star_internal.stock_difference_value(c,tx,coalesce(a.reviewed->'foundCosts','{}')) END;
    IF a.reviewed->>'differenceDigest' IS DISTINCT FROM (CASE WHEN shown THEN north_star_internal.stock_difference_digest(c,tx,account)
      ELSE north_star_internal.stock_difference_unseen(c,tx,account) END) THEN RAISE EXCEPTION 'stockDifference.changed'; END IF;
  ELSE
    -- A whole mirror of one booked document: every difference of it, its exact quantity, nothing else.
    SELECT min(o.transaction_id::text)::uuid INTO original FROM platform.inventory_movement_facts m JOIN platform.inventory_movement_facts o
      ON (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    SELECT * INTO source FROM platform.stock_accounting_outcomes WHERE (tenant_id,environment_id,company_id,transaction_id)=(t,e,c,original);
    IF source.disposition IS NULL OR source.disposition NOT IN ('posted','zeroValue')
        -- An opening is taken back as one, on its own day, and nothing else is.
        OR north_star_internal.stock_opening_booked(c,original)<>opening OR EXISTS (SELECT FROM
        (SELECT * FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,original)) o
        FULL JOIN (SELECT *,count(*) OVER (PARTITION BY x.reversal_of_movement_id) AS copies FROM platform.inventory_movement_facts x
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.transaction_id)=(t,e,c,tx)) m ON m.reversal_of_movement_id=o.movement_id
        WHERE o.movement_id IS NULL OR m.movement_id IS NULL OR m.quantity_delta<>-o.quantity_delta OR m.copies<>1 OR o.reversal_of_movement_id IS NOT NULL
          OR o.effect NOT IN ('count','correction','adjustment') OR o.disposition<>'complete'
          OR (o.item_id,o.location_id,o.base_unit_id) IS DISTINCT FROM (m.item_id,m.location_id,m.base_unit_id))
      THEN RAISE EXCEPTION 'stockAccounting.partialReversal'; END IF;
    <<still_here>> BEGIN
    -- What was found must be here still: stock that left since took a part of its cost.
    PERFORM north_star_internal.stock_require_receipt_returnable(t,e,c,original);
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM<>'stockAccounting.receiptInUse' THEN RAISE; END IF;
      RAISE EXCEPTION 'stockDifference.leftSince'; END;
    cur:=source.currency_code;
    INSERT INTO platform.inventory_cost_components(tenant_id,environment_id,company_id,movement_id,currency,minor_scale,minor_delta,covered_quantity_delta,unit_cost,value_delta)
      SELECT t,e,c,m.movement_id,k.currency,k.minor_scale,-k.minor_delta,
        jsonb_build_object('n',(-(k.covered_quantity_delta->>'n')::numeric)::text,'d',k.covered_quantity_delta->'d'),k.unit_cost,
        jsonb_build_object('n',(-(k.value_delta->>'n')::numeric)::text,'d',k.value_delta->'d')
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k
        ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=(m.tenant_id,m.environment_id,m.company_id,m.reversal_of_movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    IF EXISTS (SELECT FROM (SELECT DISTINCT m.item_id FROM platform.inventory_movement_facts m WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx)) i
        CROSS JOIN LATERAL north_star_internal.stock_cost_pool(c,i.item_id) p WHERE p.units<0 OR p.minor<0 OR (p.units=0 AND p.minor<>0))
      THEN RAISE EXCEPTION 'stockDifference.leftSince'; END IF; END IF;
  PERFORM north_star_internal.stock_require_append(t,e,c,tx);
  SELECT sum(k.minor_delta),count(*) FILTER (WHERE k.minor_delta<>0),array_agg(m.movement_id ORDER BY m.source_line_id) INTO total,pairs,ids
    FROM platform.inventory_movement_facts m LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
    WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
  INSERT INTO platform.stock_accounting_obligations VALUES(t,e,c,tx);
  IF pairs=0 THEN
    INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,mirror_of,movement_ids)
      VALUES(t,e,c,tx,'zeroValue',cur,0,source.transaction_id,ids);
    RETURN; END IF;
  prov:=jsonb_build_object('sourceTypeId','northstar.stock:transaction','recordId',tx,'sourceHeaderRevision',(a.reviewed->>'revision')::bigint+1,
    'sourceLineSetVersion',1,'ruleId','stockAccounting/v1','ruleVersion',1,'reasonCode',CASE WHEN opening THEN 'stock.opening' ELSE 'stock.difference' END||CASE WHEN back=0 THEN '' ELSE 'Mirror' END)
    ||CASE WHEN opening THEN jsonb_build_object('entryOrdinal',1,'operationReceiptId',(SELECT p.invocation_id FROM platform.inventory_legacy_posts p
      WHERE (p.tenant_id,p.environment_id,p.company_id,p.transaction_id)=(t,e,c,tx))) ELSE '{}'::jsonb END;
  IF back=0 THEN
    SELECT jsonb_agg(leg ORDER BY m.source_line_id,leg->>'side' DESC) INTO legs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      CROSS JOIN LATERAL (VALUES
        (jsonb_build_object('accountId',b.asset_account,'roleId','northstar.ledger:role.inventory_asset',
          'side',CASE WHEN k.minor_delta>0 THEN 'D' ELSE 'C' END,'amount',abs(k.minor_delta)::bigint)),
        (jsonb_build_object('accountId',account,'roleId',CASE WHEN opening THEN 'northstar.ledger:role.opening_balance' ELSE 'northstar.ledger:role.stock_differences' END,
          'side',CASE WHEN k.minor_delta>0 THEN 'C' ELSE 'D' END,'amount',abs(k.minor_delta)::bigint))) v(leg)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx) AND k.minor_delta<>0;
  ELSE
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
        'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ORDER BY l.line_number) INTO legs
      FROM platform.ledger_lines l WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,c,source.entry_id,cur); END IF;
  IF legs IS NULL THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  INSERT INTO platform.stock_books_claims(tenant_id,environment_id,company_id,transaction_id,release_id,original_entry_id,inputs_digest)
    VALUES(t,e,c,tx,a.release_id,source.entry_id,north_star_internal.ledger_entry_digest(c,kind,cur,day,legs,prov));
  entry:=north_star_internal.ledger_write_entry(a.release_id,c,kind,jsonb_build_object('instant',to_char(instant AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')),
    cur,CASE WHEN back=0 THEN legs END,prov,source.entry_id);
  INSERT INTO platform.stock_accounting_outcomes(tenant_id,environment_id,company_id,transaction_id,disposition,currency_code,known_minor,entry_id,mirror_of,movement_ids)
    VALUES(t,e,c,tx,'posted',cur,total,entry,source.transaction_id,ids); END $$;

-- 0299 whole; only the word that is asked differs for opening stock.
CREATE OR REPLACE FUNCTION platform.stock_finish_difference(g uuid,inv uuid,tx uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  a platform.inventory_legacy_grants; storage jsonb; ent jsonb; cols jsonb; row_image jsonb; image jsonb; line jsonb; source_key text;
  header_table text; capability text:=current_setting('north_star.creation_action',true); source_live boolean; shown boolean; n integer:=0; BEGIN
  SELECT approval.* INTO a FROM platform.inventory_legacy_grants approval JOIN platform.active_release_pointers p
    USING (tenant_id,environment_id,release_id,fence)
    WHERE (approval.tenant_id,approval.environment_id,approval.grant_id,approval.principal_id)=
      (t,e,g,nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND approval.attested_at>=clock_timestamp()-interval '15 minutes' FOR SHARE OF p;
  IF NOT FOUND THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  image:=a.reviewed;
  IF image->>'policyVersion' IS DISTINCT FROM 'northstar.current-policy/'||platform.lock_current_policy_epoch(t,e)
    OR image->>'effect' IS NULL OR image->>'effect' NOT IN ('count','correction','adjustment') OR (image->>'transaction')::uuid IS DISTINCT FROM tx
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(a.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op WHERE op->>'operationId'=a.operation_id
        AND op#>>'{effect,capability,targetId}'=capability)
    OR jsonb_typeof(image->'lines') IS DISTINCT FROM 'object'
    OR NOT north_star_internal.stock_difference_permitted(a.release_id,a.operation_id,image->>'entity',a.company_id)
    THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  PERFORM north_star_internal.stock_check_fresh(a.company_id,CASE WHEN image->'opening'='true'::jsonb THEN 'opening' ELSE image->>'effect' END,g);
  -- Asked before the first fact: a book with half a document in it is shown to nobody.
  shown:=north_star_internal.stock_difference_costs_read(a.company_id,a.release_id);
  IF coalesce(image->'foundCosts','{}')<>'{}' AND NOT shown THEN RAISE EXCEPTION 'stockDifference.costRight'; END IF;
  -- A yes to what was never read is no yes. The reversal takes back what is known and needs none.
  IF image->>'differenceDigest' IS NULL AND EXISTS (SELECT FROM jsonb_each(image->'lines') l WHERE (l.value->>'quantity')::numeric<>0 AND l.value->>'reversal' IS NULL)
    THEN RAISE EXCEPTION 'stockDifference.unread'; END IF;
  storage:=north_star_internal.ledger_release_projection(a.release_id,'northstar.compiler:projection-family.storage-target');
  SELECT v->>'physicalTableName' INTO STRICT header_table FROM jsonb_array_elements(storage->'entities') v WHERE v->>'entityId'=image->>'entity';
  EXECUTE format('SELECT EXISTS (SELECT FROM north_star_module.%I WHERE (tenant_id,environment_id,legal_entity_id,record_id,revision)=($1,$2,$3,$4,$5)
    AND archived_at IS NULL)',header_table) INTO source_live USING t,e,a.company_id,(image->>'record')::uuid,(image->>'revision')::bigint+1;
  IF NOT source_live THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  SELECT v INTO STRICT ent FROM jsonb_array_elements(storage->'entities') v WHERE v ? 'factStorage';
  cols:=ent#>'{factStorage,fieldColumns}';
  INSERT INTO platform.inventory_legacy_posts(tenant_id,environment_id,company_id,transaction_id,movement_table,action_id,grant_id,invocation_id)
    VALUES(t,e,a.company_id,tx,ent->>'physicalTableName',capability,g,inv);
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
    -- 0259 lets a count say that a booked unit is gone. Where that costs money its booking is settled first.
    IF image->>'effect'<>'adjustment' THEN PERFORM north_star_internal.booking_stock_keep(
      row_image||jsonb_build_object(cols->>'sourceType','stockDifference'),to_regclass(format('north_star_module.%I',ent->>'physicalTableName'))); END IF;
    IF (line->>'quantity')::numeric<>0 THEN
      INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
        source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
        location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,reversal_of_movement_id,basis_digest,unvalued_quantity_delta)
      VALUES(t,e,a.company_id,(row_image->>'record_id')::uuid,tx,a.operation_id,image->>'entity',(image->>'record')::uuid,
        image->>'lineEntity',(line->>'record')::uuid,(image->>'revision')::bigint,image->>'effect','complete',(line->>'item')::uuid,(line->>'location')::uuid,
        line->>'unit',(line->>'quantity')::numeric,(image->>'effectiveAt')::timestamptz,(row_image->>(cols->>'recordedAt'))::timestamptz,(row_image->>'business_period')::date,
        (line->>'reversal')::uuid,encode(sha256(convert_to(jsonb_build_object('grant',g,'line',line)::text,'UTF8')),'hex'),'{"n":"0","d":"1"}'::jsonb); END IF;
    image:=jsonb_set(image,'{lines}',(image->'lines')-source_key);
    n:=n+1; END LOOP;
  IF n=0 OR image->'lines'<>'{}'::jsonb THEN RAISE EXCEPTION 'stockAccounting.incomplete'; END IF;
  PERFORM north_star_internal.stock_book_difference(a,tx,shown); END $$;

-- 0299 whole, plus whether it was opening stock, for the words of the page.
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
    'countedOn',north_star_internal.ledger_business_day(c,(a.reviewed->>'countedAt')::timestamptz),
    'opening',coalesce(a.reviewed->'opening'='true'::jsonb,false));
  IF NOT north_star_internal.stock_difference_costs_read(c,released) THEN RETURN answer||'{"withheld":true}'; END IF;
  RETURN answer||jsonb_build_object(
    'entry',(SELECT x.entry_number FROM platform.stock_accounting_outcomes o JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
      WHERE (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=(t,e,c,tx)),
    'by',(SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id,s.principal_id)=(t,a.human_id) LIMIT 1),
    'lines',coalesce((SELECT jsonb_agg(jsonb_build_object('line',l.key,'item',l.value->>'item','quantity',trim_scale(m.quantity_delta)::text,'currency',k.currency,
        'scale',k.minor_scale,'minor',k.minor_delta::text,'stated',a.reviewed#>ARRAY['foundCosts',l.value->>'record']) ORDER BY m.source_line_id)
      FROM jsonb_each(a.reviewed->'lines') l JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.transaction_id,m.source_line_id::text)=
          (t,e,c,tx,l.value->>'record') JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)),'[]')); END $$;

-- 0272 whole, plus the undo of opening stock: an opening mirror of one opening entry of stock.
CREATE OR REPLACE FUNCTION north_star_internal.ledger_write_entry(
  released uuid, company uuid, kind text, date_basis jsonb, currency text, lines jsonb, provenance jsonb, original_entry uuid
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  recorded timestamptz := clock_timestamp();
  entry uuid := gen_random_uuid();
  period platform.ledger_companies;
  entry_day date; entry_month date; entry_no bigint; digest text;
  member jsonb; stored_set uuid; set_ids jsonb := '{}'; original_sets jsonb; cost_catalog jsonb; dimension_catalog jsonb;
  storage jsonb; target_sql text; live boolean;
  line jsonb; n bigint; account uuid; line_role text; line_class text; acct record; accepted jsonb := '[]';
  reverses uuid; planned boolean; BEGIN
  PERFORM north_star_internal.ledger_require_writer();
  -- R4 tripwire, before lock 3. In a transaction with a plan every entry must be in it.
  -- Without one, one entry stands alone, as before.
  planned := north_star_internal.ledger_entry_planned(company, kind, lines, provenance, original_entry);
  IF NOT planned OR (planned IS NULL AND current_setting('north_star.ledger_entry_written', true) = 'yes') THEN
    RAISE EXCEPTION 'ledger.oneEntryPerTransaction'; END IF;
  PERFORM set_config('north_star.ledger_entry_written', 'yes', true);
  IF released IS NULL THEN RAISE EXCEPTION 'ledger.staleRelease'; END IF;
  IF original_entry IS NOT NULL THEN
    -- OO-1: an opening mirror is only the pre-seal void of one record's carry-in.
    IF lines IS NOT NULL OR NOT (kind IN ('posting','reversal') OR (kind = 'opening'
        AND provenance->>'reasonCode' = 'openItem.carryInVoid' AND EXISTS (SELECT FROM platform.ledger_entries x
          WHERE (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.entry_kind,x.reason_code,x.source_type_id,x.record_id)
            = (t,e,original_entry,company,'opening','openItem.carryIn',provenance->>'sourceTypeId',(provenance->>'recordId')::uuid)))
      -- MOVE-IN-1: or the undo of one count of opening stock, a document of its own.
      OR (kind = 'opening' AND provenance->>'reasonCode' = 'stock.openingMirror' AND EXISTS (SELECT FROM platform.ledger_entries x
          WHERE (x.tenant_id,x.environment_id,x.entry_id,x.company_id,x.entry_kind,x.reason_code,x.source_type_id)
            = (t,e,original_entry,company,'opening','stock.opening',provenance->>'sourceTypeId'))))
      THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    -- REVERSE-1: a scheduled reversal mirrors one manual entry of this company.
    IF kind = 'reversal' THEN
      IF NOT EXISTS (SELECT FROM platform.ledger_entries x WHERE (x.tenant_id,x.environment_id,x.company_id,x.entry_id,
          x.currency_code,x.entry_kind)=(t,e,company,original_entry,currency,'manual')) THEN
        RAISE EXCEPTION 'ledger.reversalOriginalRefused'; END IF;
      reverses := original_entry; END IF;
    SELECT jsonb_agg(jsonb_build_object('accountId',l.account_id,'roleId',l.role_id,'qualifier',l.qualifier,
             'side',CASE l.side WHEN 'D' THEN 'C' ELSE 'D' END,'amount',l.amount) ||
             CASE WHEN s.set_id IS NULL THEN '{}'::jsonb ELSE north_star_internal.ledger_dimension_split(s.members) END
             ORDER BY l.line_number),
           jsonb_agg(l.dimension_set_id ORDER BY l.line_number)
      INTO lines,original_sets FROM platform.ledger_lines l LEFT JOIN platform.ledger_dimension_sets s
        ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=(l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
      WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.currency_code)=(t,e,company,original_entry,currency);
    IF lines IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  ELSIF provenance->>'reasonCode' IN ('openItem.void','openItem.carryInVoid','postingRule.reverse','stock.openingMirror') OR kind = 'reversal'
      OR (provenance->>'reasonCode' IN ('openItem.carryIn','stock.opening') AND kind IS DISTINCT FROM 'opening') THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  -- POSTING-RULES-1: a rule's post is never a mirror, its reverse only one, both kind posting.
  IF provenance->>'reasonCode' LIKE 'postingRule.%' AND (kind IS DISTINCT FROM 'posting'
      OR provenance->>'reasonCode' NOT IN ('postingRule.post','postingRule.reverse')
      OR (provenance->>'reasonCode' = 'postingRule.post') = (original_entry IS NOT NULL)) THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF kind IS NULL OR kind NOT IN ('posting','recognition','repost','reclass','opening','manual','reversal')
     OR jsonb_typeof(lines) IS DISTINCT FROM 'array' OR jsonb_typeof(date_basis) IS DISTINCT FROM 'object'
     OR jsonb_typeof(coalesce(provenance, '{}')) <> 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(date_basis)) <> 1 THEN
    RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF date_basis ? 'instant' AND (jsonb_typeof(date_basis->'instant') IS DISTINCT FROM 'string'
     OR date_basis->>'instant' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,6})?(Z|[+-][0-9]{2}:[0-9]{2})$') THEN
    RAISE EXCEPTION 'ledger.instantWithoutOffset'; END IF;
  -- Lock 3: the company closed-through row.
  SELECT * INTO period FROM platform.ledger_companies
    WHERE (tenant_id, environment_id, company_id) = (t, e, company) FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  IF date_basis ? 'instant' THEN
    entry_day := north_star_internal.ledger_business_day(company, (date_basis->>'instant')::timestamptz);
  ELSIF date_basis ? 'civil' AND (kind IN ('manual','opening','reversal')
      OR (kind = 'posting' AND provenance->>'reasonCode' IN ('openItem.issue','openItem.void',
        'postingRule.post','postingRule.reverse'))) THEN
    entry_day := north_star_internal.ledger_civil_date(date_basis->>'civil');
  ELSE
    RAISE EXCEPTION 'ledger.dateBasisRefused'; END IF;
  IF entry_day IS NULL THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
  IF period.books_start IS NULL THEN RAISE EXCEPTION 'ledger.booksNotStarted'; END IF;
  -- OO-1 (OPENING-OPEN-ITEMS rules 2b, 2c): every opening entry is dated the
  -- cut-over day C = books start - 1, and none posts once the cut-over is sealed.
  IF kind = 'opening' AND period.cutover_sealed_at IS NOT NULL THEN RAISE EXCEPTION 'ledger.cutoverSealed'; END IF;
  IF kind = 'opening' AND entry_day IS DISTINCT FROM period.books_start - 1 THEN
    RAISE EXCEPTION 'ledger.openingDateRefused: %', period.books_start - 1; END IF;
  IF period.closed_through IS NOT NULL AND entry_day <= period.closed_through THEN RAISE EXCEPTION 'ledger.closedBooks: %', period.closed_through; END IF;
  IF entry_day < period.books_start AND kind <> 'opening' THEN RAISE EXCEPTION 'ledger.beforeBooksStart'; END IF;
  -- REVERSE-1: only a scheduled obligation for this exact day authorizes a reversal.
  IF kind = 'reversal' AND NOT EXISTS (SELECT FROM platform.ledger_scheduled_reversals r
      WHERE (r.tenant_id,r.environment_id,r.company_id,r.original_entry_id,r.reverse_on)=(t,e,company,original_entry,entry_day)
        AND r.state <> 'posted') THEN RAISE EXCEPTION 'ledger.reversalUnscheduled'; END IF;
  entry_month := entry_day - (extract(day FROM entry_day)::integer - 1);
  -- Lock 5: the entry's accounts, ascending. Lock 4 (the map row) joins in 1a-iii.
  PERFORM FROM platform.ledger_accounts a
    WHERE (a.tenant_id, a.environment_id, a.company_id) = (t, e, company)
      AND a.account_id IN (SELECT (l->>'accountId')::uuid FROM jsonb_array_elements(lines) l)
    ORDER BY a.account_id FOR SHARE;
  FOR line, n IN SELECT value, ordinality FROM jsonb_array_elements(lines) WITH ORDINALITY LOOP
    IF jsonb_typeof(line) IS DISTINCT FROM 'object' OR line - ARRAY['accountId','roleId','qualifier','side','amount','costObject','dimensions','expectedRoleId'] <> '{}'
      THEN RAISE EXCEPTION 'ledger.invalidEntry'; END IF;
    account := (line->>'accountId')::uuid;
    SELECT a.kind_role_id, a.active, r.role_class, r.control_subledger_id INTO acct
      FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id = a.kind_role_id
      WHERE (a.tenant_id, a.environment_id, a.company_id, a.account_id) = (t, e, company, account)
      FOR SHARE OF a;
    IF NOT FOUND THEN RAISE EXCEPTION 'ledger.accountUnavailable'; END IF;
    IF line ? 'expectedRoleId' AND line->>'expectedRoleId' IS DISTINCT FROM acct.kind_role_id
      THEN RAISE EXCEPTION 'ledger.previewChanged'; END IF;
    -- A withdrawal restores the accounts originally used, even if retired since issue.
    IF NOT acct.active AND original_entry IS NULL THEN RAISE EXCEPTION 'ledger.accountInactive'; END IF;
    IF kind IN ('manual','opening','reversal') THEN
      -- OO-1 (rule 2a): only a carry-in (or its pre-seal void) touches a control
      -- account, only receivable<->customer or payable<->supplier, and its
      -- other side is opening balance equity, nothing else.
      IF acct.control_subledger_id IS NOT NULL AND NOT (kind = 'opening'
          AND coalesce(provenance->>'reasonCode','') IN ('openItem.carryIn','openItem.carryInVoid')
          AND coalesce(line->>'roleId', acct.kind_role_id) = acct.kind_role_id
          AND (acct.kind_role_id, acct.control_subledger_id) IN (
            ('northstar.ledger:role.receivable','northstar.ledger:subledger.customer'),
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF kind = 'opening' AND acct.control_subledger_id IS NULL
          AND coalesce(provenance->>'reasonCode','') IN ('openItem.carryIn','openItem.carryInVoid')
          AND acct.kind_role_id <> 'northstar.ledger:role.opening_balance' THEN
        RAISE EXCEPTION 'ledger.carryInCounterRefused'; END IF;
      line_role := acct.kind_role_id;
    ELSE
      line_role := line->>'roleId';
      SELECT r.role_class INTO line_class FROM platform.ledger_core_roles r WHERE r.role_id = line_role;
      IF kind = 'posting' AND line_class = acct.role_class AND acct.kind_role_id IS DISTINCT FROM line_role THEN
        RAISE EXCEPTION 'ledger.roleMisfit'; END IF;
      IF kind = 'posting' AND acct.control_subledger_id IS NOT NULL AND NOT (
          coalesce(provenance->>'reasonCode', '') IN ('openItem.issue','openItem.void')
          AND (line_role, acct.control_subledger_id) IN (
            ('northstar.ledger:role.receivable','northstar.ledger:subledger.customer'),
            ('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF line_class IS DISTINCT FROM acct.role_class THEN RAISE EXCEPTION 'ledger.roleMisfit'; END IF; END IF;
    IF line ? 'costObject' AND (acct.role_class NOT IN ('income','expense') OR line_role <> acct.kind_role_id
        OR acct.control_subledger_id IS NOT NULL) THEN RAISE EXCEPTION 'ledger.costObjectRole'; END IF;
    IF line ? 'costObject' AND NOT north_star_internal.ledger_cost_member_valid(line->'costObject')
      THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
    IF line ? 'dimensions' AND NOT north_star_internal.ledger_dimension_list_valid(line->'dimensions')
      THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
    IF line ? 'dimensions' AND (acct.role_class NOT IN ('income','expense') OR line_role <> acct.kind_role_id
        OR acct.control_subledger_id IS NOT NULL) THEN RAISE EXCEPTION 'ledger.dimensionRole'; END IF;
    accepted := accepted || jsonb_build_array(jsonb_build_object('n', n, 'accountId', account, 'roleId', line_role,
      'qualifier', line->'qualifier', 'side', line->>'side', 'amount', (line->>'amount')::bigint) ||
      CASE WHEN line ? 'costObject' THEN jsonb_build_object('costObject',line->'costObject') ELSE '{}'::jsonb END ||
      CASE WHEN line ? 'dimensions' THEN jsonb_build_object('dimensions',line->'dimensions') ELSE '{}'::jsonb END); END LOOP;
  -- IDs and amounts only: labels never enter the digest. One derivation, shared with every claim issuer.
  digest := north_star_internal.ledger_entry_digest(company, kind, currency, entry_day, lines, provenance);
  IF EXISTS (SELECT FROM jsonb_array_elements(accepted) l JOIN platform.ledger_origin_accounts d
      ON (d.tenant_id,d.environment_id,d.company_id,d.account_id)=(t,e,company,(l->>'accountId')::uuid))
    AND NOT EXISTS (SELECT FROM north_star_internal.ledger_claimed_origins c
      WHERE (c.tenant_id,c.environment_id,c.company_id,c.release_id,c.claimed_xact,c.inputs_digest)=
        (t,e,company,released,pg_current_xact_id(),digest)
        AND c.original_entry_id IS NOT DISTINCT FROM original_entry) THEN
    RAISE EXCEPTION 'ledger.originClaimRequired'; END IF;
  IF original_entry IS NULL AND (jsonb_path_exists(accepted,'$[*].costObject') OR jsonb_path_exists(accepted,'$[*].dimensions')) THEN
    cost_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerCostObjects';
    dimension_catalog := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'ledgerDimensions';
    storage := north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
    -- ME-3a: every distinct member of every line, in (dimensionId, entityId, recordId) order.
    FOR member IN SELECT m FROM (SELECT DISTINCT x.m FROM jsonb_array_elements(accepted) leg,
        jsonb_array_elements(north_star_internal.ledger_dimension_join(leg->'costObject',leg->'dimensions')) x(m)) members
        ORDER BY (m->>'dimensionId') COLLATE "C",(m->>'entityId') COLLATE "C",(m->>'recordId') COLLATE "C" LOOP
      IF member->>'dimensionId' = 'costObject' THEN
        target_sql := north_star_internal.ledger_cost_target_sql(cost_catalog,storage,company,member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.costObjectUnavailable'; END IF;
      ELSE
        IF NOT EXISTS (SELECT FROM jsonb_array_elements(dimension_catalog->'kinds') d
            WHERE d->>'dimensionId'=member->>'dimensionId' AND d->>'entityId'=member->>'entityId')
          THEN RAISE EXCEPTION 'ledger.dimensionKind'; END IF;
        target_sql := north_star_internal.ledger_dimension_target_sql(dimension_catalog,storage,company,member->>'dimensionId',member->>'entityId');
        IF target_sql IS NULL THEN RAISE EXCEPTION 'ledger.dimensionUnavailable'; END IF; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ')' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF;
      EXECUTE 'SELECT EXISTS (' || target_sql || ' FOR SHARE NOWAIT)' INTO live USING t,e,company,(member->>'recordId')::uuid;
      IF NOT live THEN RAISE EXCEPTION '%', CASE WHEN member->>'dimensionId'='costObject' THEN 'ledger.costObjectUnavailable' ELSE 'ledger.dimensionUnavailable' END; END IF; END LOOP;
    -- All targets are held. Concurrent interns acquire missing unique keys in the same order.
    FOR member IN SELECT m FROM (SELECT DISTINCT north_star_internal.ledger_dimension_join(leg->'costObject',leg->'dimensions') AS m
        FROM jsonb_array_elements(accepted) leg WHERE leg ? 'costObject' OR leg ? 'dimensions') members ORDER BY m::text COLLATE "C" LOOP
      INSERT INTO platform.ledger_dimension_sets(tenant_id,environment_id,company_id,members)
        VALUES(t,e,company,member) ON CONFLICT (tenant_id,environment_id,company_id,members) DO NOTHING;
      SELECT s.set_id INTO STRICT stored_set FROM platform.ledger_dimension_sets s
        WHERE (s.tenant_id,s.environment_id,s.company_id,s.members)=(t,e,company,member);
      set_ids := set_ids || jsonb_build_object(member::text,stored_set); END LOOP; END IF;
  -- Lock 6: balance rows, ascending, missing rows included.
  INSERT INTO platform.ledger_balances AS b (tenant_id, environment_id, company_id, account_id, currency_code,
      accounting_month, debit_total, credit_total, recorded_horizon)
    SELECT t, e, company, (a->>'accountId')::uuid, currency, entry_month,
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'D'), 0),
      coalesce(sum((a->>'amount')::bigint) FILTER (WHERE a->>'side' = 'C'), 0), recorded
      FROM jsonb_array_elements(accepted) a GROUP BY (a->>'accountId')::uuid
      ORDER BY (a->>'accountId')::uuid
    ON CONFLICT (tenant_id, environment_id, company_id, account_id, currency_code, accounting_month) DO UPDATE
      SET debit_total = b.debit_total + EXCLUDED.debit_total, credit_total = b.credit_total + EXCLUDED.credit_total,
          recorded_horizon = greatest(b.recorded_horizon, EXCLUDED.recorded_horizon);
  -- Lock 7: the per-company entry-number counter, last.
  UPDATE platform.ledger_entry_counters SET last_number = last_number + 1
    WHERE (tenant_id, environment_id, company_id) = (t, e, company) RETURNING last_number INTO entry_no;
  IF entry_no IS NULL THEN RAISE EXCEPTION 'ledger.companyUnavailable'; END IF;
  INSERT INTO platform.ledger_entries (tenant_id, environment_id, entry_id, company_id, currency_code, accounting_date,
      recorded_at, entry_kind, source_type_id, record_id, source_header_revision, source_line_set_version, rule_id,
      rule_version, map_version, recognized_through, operation_receipt_id, entry_ordinal, reason_code, entry_number, inputs_digest,
      reverses_entry_id)
    VALUES (t, e, entry, company, currency, entry_day, recorded, kind, provenance->>'sourceTypeId',
      (provenance->>'recordId')::uuid, (provenance->>'sourceHeaderRevision')::bigint,
      (provenance->>'sourceLineSetVersion')::bigint, provenance->>'ruleId', (provenance->>'ruleVersion')::integer,
      (provenance->>'mapVersion')::bigint, north_star_internal.ledger_civil_date(provenance->>'recognizedThrough'),
      (provenance->>'operationReceiptId')::uuid, (provenance->>'entryOrdinal')::integer, provenance->>'reasonCode',
      entry_no, digest, reverses);
  INSERT INTO platform.ledger_lines (tenant_id, environment_id, entry_id, line_number, company_id, account_id, role_id,
      qualifier, side, currency_code, amount, dimension_set_id)
    SELECT t, e, entry, (a->>'n')::integer, company, (a->>'accountId')::uuid, a->>'roleId', a->>'qualifier', a->>'side',
      currency, (a->>'amount')::bigint, CASE WHEN original_entry IS NOT NULL THEN (original_sets->>((a->>'n')::integer-1))::uuid
        ELSE (set_ids->>(north_star_internal.ledger_dimension_join(a->'costObject',a->'dimensions')::text))::uuid END FROM jsonb_array_elements(accepted) a;
  -- The projection equals the sum of lines and their greatest recorded_at,
  -- recomputed in this transaction for every row this entry touched.
  IF EXISTS (SELECT FROM platform.ledger_balances b
      WHERE (b.tenant_id, b.environment_id, b.company_id, b.currency_code, b.accounting_month) =
            (t, e, company, currency, entry_month)
        AND b.account_id IN (SELECT (a->>'accountId')::uuid FROM jsonb_array_elements(accepted) a)
        AND NOT EXISTS (SELECT FROM (
          SELECT coalesce(sum(l.amount) FILTER (WHERE l.side = 'D'), 0) AS debits,
                 coalesce(sum(l.amount) FILTER (WHERE l.side = 'C'), 0) AS credits, max(x.recorded_at) AS horizon
            FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id, environment_id, entry_id)
            WHERE (l.tenant_id, l.environment_id, l.company_id, l.account_id, l.currency_code) =
                  (b.tenant_id, b.environment_id, b.company_id, b.account_id, b.currency_code)
              AND x.accounting_date >= b.accounting_month
              AND x.accounting_date < b.accounting_month + interval '1 month') summed
          WHERE (summed.debits, summed.credits, summed.horizon) IS NOT DISTINCT FROM
                (b.debit_total, b.credit_total, b.recorded_horizon))) THEN
    RAISE EXCEPTION 'ledger.projectionMismatch'; END IF;
  RETURN entry; END $$;

-- What a count of opening stock would book, for the page that asks for the yes; the lines that still need a cost
-- when some do. Only a person who may read what every item is worth may state a cost, so only they see amounts.
CREATE FUNCTION platform.stock_opening_preview(released uuid,expected_fence bigint,operation text,c uuid,entity text,lines jsonb,stated jsonb) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); tx uuid:=gen_random_uuid();
  account platform.ledger_accounts; answer jsonb; needed jsonb; costs jsonb; day date; instant timestamptz; undo boolean; shown boolean:=north_star_internal.stock_difference_costs_read(c,released); BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,expected_fence))
    OR NOT north_star_internal.stock_difference_permitted(released,operation,entity,c) THEN RAISE EXCEPTION 'stockAccounting.approvalRequired'; END IF;
  IF NOT EXISTS (SELECT FROM platform.stock_accounting_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c)) THEN RETURN NULL; END IF;
  IF NOT north_star_internal.stock_opening_open(t,e) THEN RAISE EXCEPTION 'stockOpening.notOpen'; END IF;
  SELECT x.* INTO STRICT account FROM platform.ledger_accounts x WHERE (x.tenant_id,x.environment_id,x.company_id,x.account_id)=(t,e,c,north_star_internal.stock_opening_account(c));
  instant:=north_star_internal.stock_opening_instant(c); day:=north_star_internal.stock_opening_day(c,instant);
  -- The undo takes away what is there, at the cents that are known: it needs no cost.
  undo:=EXISTS (SELECT FROM jsonb_array_elements(lines) l WHERE (l->>'quantity')::numeric<0);
  SELECT coalesce(jsonb_agg(l->>'line' ORDER BY l->>'line'),'[]') INTO needed FROM jsonb_array_elements(lines) l
    WHERE NOT undo AND (l->>'quantity')::numeric<>0 AND NOT coalesce(stated,'{}') ? (l->>'line');
  answer:=jsonb_build_object('account',jsonb_build_object('code',account.account_code,'name',account.label),'needed',needed,'mayState',shown,'day',day,
    'currency',(SELECT CASE WHEN count(DISTINCT l.currency_code)=1 THEN min(l.currency_code) END FROM platform.ledger_lines l
      WHERE (l.tenant_id,l.environment_id,l.company_id)=(t,e,c)));
  <<work>> BEGIN
    INSERT INTO platform.inventory_movement_facts(tenant_id,environment_id,company_id,movement_id,transaction_id,operation_id,
        source_entity_id,source_record_id,source_line_entity_id,source_line_id,source_revision,effect,disposition,item_id,
        location_id,base_unit_id,quantity_delta,effective_at,recorded_at,business_day,basis_digest,unvalued_quantity_delta)
      SELECT t,e,c,gen_random_uuid(),tx,operation,entity,tx,entity,(l->>'line')::uuid,1,'count','complete',(l->>'item')::uuid,(l->>'location')::uuid,l->>'unit',
        (l->>'quantity')::numeric,instant,date_trunc('milliseconds',clock_timestamp()),day,repeat('0',64),'{"n":"0","d":"1"}'
        FROM jsonb_array_elements(lines) l WHERE (l->>'quantity')::numeric<>0;
    PERFORM north_star_internal.stock_opening_alone(c,tx,undo);
    IF undo OR needed<>'[]' OR NOT shown THEN RAISE EXCEPTION USING ERRCODE='P8304',MESSAGE='stockOpening.previewed',DETAIL='{}'; END IF;
    PERFORM north_star_internal.stock_opening_value(c,tx,coalesce(stated,'{}'));
    PERFORM north_star_internal.stock_require_append(t,e,c,tx);
    SELECT jsonb_build_object('digest',north_star_internal.stock_difference_digest(c,tx,account.account_id),'lines',coalesce(jsonb_object_agg(m.source_line_id,
        jsonb_build_object('currency',k.currency,'scale',k.minor_scale,'minor',k.minor_delta::text)),'{}')) INTO costs
      FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
      WHERE (m.tenant_id,m.environment_id,m.company_id,m.transaction_id)=(t,e,c,tx);
    RAISE EXCEPTION USING ERRCODE='P8304',MESSAGE='stockOpening.previewed',DETAIL=costs::text;
  EXCEPTION WHEN SQLSTATE 'P8304' THEN GET STACKED DIAGNOSTICS costs=PG_EXCEPTION_DETAIL; END;
  RETURN answer||costs; END $$;

-- The open bills one record type was brought in with, and the day they are booked on, for a person who may read
-- that record type in this company (as stock_difference_read asks it); null for anybody else.
CREATE FUNCTION platform.opening_bills_read(released uuid,expected_fence bigint,read_query text,c uuid,entity text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); books platform.ledger_companies; BEGIN
  IF NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id,p.release_id,p.fence)=(t,e,released,expected_fence))
    OR NOT EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.query-catalog')->'queries') q
      WHERE q->>'queryId'=read_query AND north_star_internal.stock_route_permitted(released,
        jsonb_build_object('readBackQueryId',read_query,'permissionId',q->>'permissionId','stockBinding',jsonb_build_object('familyId',entity)),c)) THEN RETURN NULL; END IF;
  SELECT * INTO books FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,c);
  RETURN jsonb_build_object('start',books.books_start,'day',books.books_start-1,
    'open',coalesce(books.cutover_sealed_at IS NULL AND books.books_start-1<=north_star_internal.ledger_business_day(c,clock_timestamp())
      AND (books.closed_through IS NULL OR books.closed_through<books.books_start-1),false),
    'bills',coalesce((SELECT jsonb_agg(jsonb_build_object('recordId',i.record_id,'number',i.legacy_number,
        'date',i.document_date,'currency',i.currency_code,
        'amount',trim_scale(i.outstanding::numeric/('1'||repeat('0',y.minor_unit))::numeric)::text) ORDER BY i.document_date,i.legacy_folded,i.record_id)
      FROM platform.open_item_carry_ins i JOIN platform.ledger_currencies y ON y.currency_code=i.currency_code
      WHERE (i.tenant_id,i.environment_id,i.company_id,i.entity_id)=(t,e,c,entity) AND i.released_at IS NULL),'[]')); END $$;

REVOKE ALL ON FUNCTION north_star_internal.stock_opening_open(uuid,uuid),north_star_internal.stock_opening_account(uuid),
  north_star_internal.stock_opening_booked(uuid,uuid),north_star_internal.stock_opening_instant(uuid),
  north_star_internal.stock_opening_day(uuid,timestamptz),north_star_internal.stock_opening_alone(uuid,uuid,boolean),
  north_star_internal.stock_opening_value(uuid,uuid,jsonb),platform.stock_opening_at(uuid,uuid),
  platform.stock_opening_preview(uuid,bigint,text,uuid,text,jsonb,jsonb),platform.opening_bills_read(uuid,bigint,text,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stock_opening_at(uuid,uuid),
  platform.stock_opening_preview(uuid,bigint,text,uuid,text,jsonb,jsonb),platform.opening_bills_read(uuid,bigint,text,uuid,text) TO north_star_runtime;
