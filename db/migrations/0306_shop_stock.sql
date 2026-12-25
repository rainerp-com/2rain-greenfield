-- SHOP-STOCK-1: an expiry date on a lot, and the pick list.
--
-- Both are closed until the installer opens them by name with the owner's ruling (0277, `staff open-kinds
-- lotExpiry`, `pickList`). No word is no: every function here then answers nothing, and stock moves as before.
-- Opened, each company still has neither: the owner seat adds the list for a company, and the date for one item
-- of one company. Another company that shares the item keeps every figure, offer and refusal.
--
-- Good to the end of its date. A shipment or a slip that takes an expired lot is refused by the posting, on the
-- business day it is confirmed (never on an earlier day the document states), until the person who takes it has said yes, for that lot, date and quantity, with a reason. One yes serves one posting.
-- No role, permission or table grant. Every table is append-only: the newest row counts, the others are history.
CREATE TABLE platform.stock_part_switches (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  part text NOT NULL CHECK (part IN ('lotExpiry','pickList')),
  item_id uuid, turned_on boolean NOT NULL,
  principal_id uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  change_no bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  CHECK ((part='lotExpiry')=(item_id IS NOT NULL)),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX stock_part_switches_newest ON platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,change_no DESC);
CREATE TABLE platform.stock_lot_dates (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, item_id uuid NOT NULL,
  -- In the canonical form movements store it in.
  lot text NOT NULL CHECK (char_length(lot) BETWEEN 1 AND 160),
  -- NULL: the date was taken off again.
  expires_on date CHECK (expires_on BETWEEN '2000-01-01' AND '2199-12-31'),
  principal_id uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  change_no bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX stock_lot_dates_newest ON platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,lot,change_no DESC);
CREATE TABLE platform.stock_expired_yes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, item_id uuid NOT NULL,
  yes_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lot text NOT NULL, expires_on date NOT NULL,
  quantity numeric NOT NULL CHECK (quantity>0),
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 300),
  principal_id uuid NOT NULL, given_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX stock_expired_yes_lot ON platform.stock_expired_yes(tenant_id,environment_id,company_id,item_id,lot);
-- The one posting a yes served.
CREATE TABLE platform.stock_expired_taken (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  yes_id uuid PRIMARY KEY REFERENCES platform.stock_expired_yes(yes_id),
  source_type text NOT NULL, source_id text NOT NULL, quantity numeric NOT NULL CHECK (quantity>0),
  business_day date NOT NULL, taken_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE FUNCTION north_star_internal.stock_part_row_kept() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  RAISE EXCEPTION 'stockLot.kept' USING ERRCODE='55000'; END $$;
DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY ARRAY['stock_part_switches','stock_lot_dates','stock_expired_yes','stock_expired_taken'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',one);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',one);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime',one);
    EXECUTE format('CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.stock_part_row_kept()',one); END LOOP; END $$;
-- A switch, a date and a yes are a person's: no robot stands behind one (0245).
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.stock_part_switches
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.stock_lot_dates
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.stock_expired_yes
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- Opened here by name.
CREATE FUNCTION north_star_internal.stock_part_open(named text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(named=ANY(north_star_internal.staff_open_change_kinds(north_star_internal.trusted_tenant_id(),
    north_star_internal.trusted_environment_id())),false)
$$;
-- Who asks: a person (0245: no AI employee, robot or automation) with a role in the company.
CREATE FUNCTION north_star_internal.stock_part_person(c uuid) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT m.principal_id FROM platform.current_policy_memberships m JOIN platform.current_policy_roles ro USING (tenant_id,environment_id,role_id)
    WHERE (m.tenant_id,m.environment_id,m.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
        nullif(current_setting('north_star.principal_id',true),'')::uuid)
      AND m.revoked_at IS NULL AND ro.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id=c)
      AND NOT north_star_internal.is_not_a_person(m.tenant_id,m.environment_id,m.principal_id) LIMIT 1
$$;
-- The parts a company added: the pick list, and each item whose lots have a date.
CREATE FUNCTION platform.stock_parts_on(c uuid) RETURNS TABLE(part text,item_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT s.part,s.item_id FROM (SELECT DISTINCT ON (x.part,x.item_id) x.* FROM platform.stock_part_switches x
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      ORDER BY x.part,x.item_id,x.change_no DESC) s
    WHERE s.turned_on AND north_star_internal.stock_part_open(s.part)
$$;
-- What the pages may show at all: open here, whether the reader holds the owner seat (0244), and what each
-- company the reader works in has added, so that no menu leads to a page that is not there.
CREATE FUNCTION platform.stock_parts_shown() RETURNS TABLE(lot_expiry boolean,pick_list boolean,owner boolean,added jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.stock_part_open('lotExpiry'),north_star_internal.stock_part_open('pickList'),platform.stock_tracking_owner(),
    coalesce((SELECT jsonb_agg(jsonb_build_object('company',c.company_id,'part',p.part,'item',p.item_id) ORDER BY c.company_id,p.part,p.item_id)
      FROM (SELECT DISTINCT x.company_id FROM platform.stock_part_switches x WHERE (x.tenant_id,x.environment_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())) c
      CROSS JOIN LATERAL platform.stock_parts_on(c.company_id) p WHERE north_star_internal.stock_part_person(c.company_id) IS NOT NULL),'[]')
$$;
CREATE FUNCTION platform.stock_part_set(c uuid,named text,item uuid,turn_on boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT north_star_internal.stock_part_open(named) THEN RAISE EXCEPTION 'stockLot.notOpen'; END IF;
  IF NOT platform.stock_tracking_owner() THEN RAISE EXCEPTION 'stockLot.ownerOnly'; END IF;
  IF NOT north_star_internal.tax_company_live(c,false) THEN RAISE EXCEPTION 'stockLot.companyUnknown'; END IF;
  IF EXISTS (SELECT FROM platform.stock_parts_on(c) p WHERE p.part=named AND p.item_id IS NOT DISTINCT FROM item)=turn_on THEN RETURN; END IF;
  INSERT INTO platform.stock_part_switches(tenant_id,environment_id,company_id,part,item_id,turned_on,principal_id)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,named,item,turn_on,
      nullif(current_setting('north_star.principal_id',true),'')::uuid); END $$;

-- The date of each lot of these items (NULL: of every item the company follows by date), and whether it is over
-- on that business day (NULL: today's).
CREATE FUNCTION north_star_internal.stock_lot_dates_of(c uuid,items uuid[],on_day date)
RETURNS TABLE(item_id uuid,lot text,expires_on date,expired boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT d.item_id,d.lot,d.expires_on,d.expires_on<coalesce(on_day,north_star_internal.inventory_business_period(d.tenant_id,clock_timestamp()))
    FROM (SELECT DISTINCT ON (x.item_id,x.lot) x.* FROM platform.stock_lot_dates x JOIN platform.stock_parts_on(c) p
        ON p.part='lotExpiry' AND p.item_id=x.item_id
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
        AND (items IS NULL OR x.item_id=ANY(items)) ORDER BY x.item_id,x.lot,x.change_no DESC) d
    WHERE d.expires_on IS NOT NULL
$$;
-- May this person bring stock in there? Whoever may post one of the documents that do (a receipt, an adjustment, a
-- transfer, a count, or an owner's own document that receives) may say how long a lot is good. The server that
-- posts them chooses those operations of the live release, never the person who asks; each one's own right is asked
-- here, as its posting asks it (0104). Only what a person confirms and a capability carries out counts (as 0299): the
-- right to edit a record is none.
CREATE FUNCTION platform.stock_lot_date_allowed(c uuid,operations text[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT north_star_internal.stock_part_person(c) IS NOT NULL AND EXISTS (SELECT FROM platform.active_release_pointers p
    CROSS JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
      'northstar.compiler:projection-family.operation-catalog')->'operations') op
    JOIN LATERAL jsonb_array_elements(north_star_internal.ledger_release_projection(p.release_id,
      'northstar.compiler:projection-family.query-catalog')->'queries') q ON q->>'queryId'=op->>'readBackQueryId'
    WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND op->>'lifecycle'='active' AND op->>'operationId'=ANY(operations)
      AND op->>'confirmation'='humanRequired' AND op#>>'{effect,capability,targetId}' IS NOT NULL
      AND north_star_internal.stock_route_permitted(p.release_id,jsonb_set(op,'{stockBinding}',jsonb_build_object('familyId',q->>'sourceEntityId')),c))
$$;
CREATE FUNCTION platform.stock_lot_date_set(c uuid,item uuid,named text,until date,operations text[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE stands date; BEGIN
  IF NOT EXISTS (SELECT FROM platform.stock_parts_on(c) p WHERE (p.part,p.item_id)=('lotExpiry',item)) THEN RAISE EXCEPTION 'stockLot.itemOff'; END IF;
  IF NOT platform.stock_lot_date_allowed(c,operations) THEN RAISE EXCEPTION 'stockLot.denied'; END IF;
  IF until NOT BETWEEN '2000-01-01' AND '2199-12-31' THEN RAISE EXCEPTION 'stockLot.dateInvalid'; END IF;
  SELECT d.expires_on INTO stands FROM north_star_internal.stock_lot_dates_of(c,ARRAY[item],NULL) d WHERE d.lot=named;
  IF stands IS NOT DISTINCT FROM until THEN RETURN; END IF;
  INSERT INTO platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,lot,expires_on,principal_id)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item,named,until,
      north_star_internal.stock_part_person(c)); END $$;
-- The yes. It gives no right to take: only this person's own posting finds it, for a day.
CREATE FUNCTION platform.stock_expired_allow(c uuid,item uuid,named text,shown date,amount numeric,why text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.stock_part_person(c); BEGIN
  IF who IS NULL THEN RAISE EXCEPTION 'stockLot.denied'; END IF;
  IF why IS NULL OR char_length(btrim(why)) NOT BETWEEN 3 AND 300 THEN RAISE EXCEPTION 'stockLot.reasonRequired'; END IF;
  IF amount IS NULL OR amount<=0 THEN RAISE EXCEPTION 'stockLot.quantityInvalid'; END IF;
  IF NOT EXISTS (SELECT FROM north_star_internal.stock_lot_dates_of(c,ARRAY[item],NULL) d WHERE (d.lot,d.expires_on)=(named,shown) AND d.expired)
    THEN RAISE EXCEPTION 'stockLot.changed'; END IF;
  INSERT INTO platform.stock_expired_yes(tenant_id,environment_id,company_id,item_id,lot,expires_on,quantity,reason,principal_id)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item,named,shown,amount,btrim(why),who); END $$;
-- Every yes of an item, with who said it and what took it. The page asks first whether the reader may see the
-- company's stock movements.
CREATE FUNCTION platform.stock_expired_yeses(c uuid,item uuid)
RETURNS TABLE(lot text,expires_on date,quantity text,reason text,said_by text,given_at timestamptz,taken text,taken_on date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT y.lot,y.expires_on,trim_scale(y.quantity)::text,y.reason,a.display_name::text,y.given_at,trim_scale(k.quantity)::text,k.business_day
    FROM platform.stock_expired_yes y LEFT JOIN platform.stock_expired_taken k USING (yes_id)
    LEFT JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(y.tenant_id,y.environment_id,y.principal_id)
    WHERE (y.tenant_id,y.environment_id,y.company_id,y.item_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item)
      AND north_star_internal.stock_part_open('lotExpiry') AND north_star_internal.stock_part_person(c) IS NOT NULL
    ORDER BY y.given_at DESC LIMIT 100
$$;
-- Who gave each lot its date, newest first; the page asks the same right first.
CREATE FUNCTION platform.stock_lot_date_changes(c uuid,item uuid)
RETURNS TABLE(lot text,expires_on date,said_by text,changed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT d.lot,d.expires_on,a.display_name::text,d.changed_at FROM platform.stock_lot_dates d
    LEFT JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(d.tenant_id,d.environment_id,d.principal_id)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.item_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item)
      AND north_star_internal.stock_part_open('lotExpiry') AND north_star_internal.stock_part_person(c) IS NOT NULL
    ORDER BY d.change_no DESC LIMIT 100
$$;
-- Asked by the posting for what a shipment or a slip takes, under the item's row lock, on the business day it is
-- confirmed: a slip prepared before the date was over is asked about all the same.
CREATE FUNCTION north_star_internal.stock_expired_take(c uuid,kind text,source text,on_day date,lines jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE one record; yes uuid; who uuid:=north_star_internal.stock_part_person(c); BEGIN
  FOR one IN SELECT d.item_id,d.lot,d.expires_on,l.taken FROM (SELECT (x->>'item')::uuid AS item,x->>'lot' AS lot,sum((x->>'quantity')::numeric) AS taken
        FROM jsonb_array_elements(lines) x GROUP BY 1,2) l
      JOIN north_star_internal.stock_lot_dates_of(c,ARRAY(SELECT DISTINCT (x->>'item')::uuid FROM jsonb_array_elements(lines) x),on_day) d
        ON (d.item_id,d.lot)=(l.item,l.lot) WHERE d.expired ORDER BY d.expires_on,d.lot LOOP
    SELECT y.yes_id INTO yes FROM platform.stock_expired_yes y WHERE (y.tenant_id,y.environment_id,y.company_id,y.item_id,y.lot,y.expires_on,y.principal_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,one.item_id,one.lot,one.expires_on,who)
      AND y.quantity>=one.taken AND y.given_at>clock_timestamp()-interval '1 day'
      AND NOT EXISTS (SELECT FROM platform.stock_expired_taken k WHERE k.yes_id=y.yes_id) ORDER BY y.quantity,y.given_at LIMIT 1;
    IF yes IS NULL THEN RAISE EXCEPTION USING MESSAGE='stockLot.expired',DETAIL=jsonb_build_object('itemId',one.item_id,'lot',one.lot,
      'expiresOn',one.expires_on::text,'quantity',trim_scale(one.taken)::text)::text; END IF;
    INSERT INTO platform.stock_expired_taken(tenant_id,environment_id,yes_id,source_type,source_id,quantity,business_day)
      VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),yes,kind,source,one.taken,on_day); END LOOP; END $$;

-- The last day the books of a company that keeps its stock there are closed for; NULL: none.
CREATE FUNCTION north_star_internal.stock_books_closed_through(c uuid) RETURNS date
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT l.closed_through FROM platform.ledger_companies l JOIN platform.stock_accounting_companies b USING (tenant_id,environment_id,company_id)
    WHERE (l.tenant_id,l.environment_id,l.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
$$;

REVOKE ALL ON FUNCTION north_star_internal.stock_books_closed_through(uuid),north_star_internal.stock_part_row_kept(),north_star_internal.stock_part_open(text),
  north_star_internal.stock_part_person(uuid),platform.stock_parts_on(uuid),platform.stock_parts_shown(),
  platform.stock_part_set(uuid,text,uuid,boolean),north_star_internal.stock_lot_dates_of(uuid,uuid[],date),
  platform.stock_lot_date_allowed(uuid,text[]),
  platform.stock_lot_date_set(uuid,uuid,text,date,text[]),platform.stock_expired_allow(uuid,uuid,text,date,numeric,text),
  platform.stock_expired_yeses(uuid,uuid),platform.stock_lot_date_changes(uuid,uuid),north_star_internal.stock_expired_take(uuid,text,text,date,jsonb) FROM PUBLIC;
-- The page's reads of stock run as the module role, and so does the posting.
GRANT EXECUTE ON FUNCTION north_star_internal.stock_books_closed_through(uuid),north_star_internal.stock_lot_dates_of(uuid,uuid[],date),
  north_star_internal.stock_expired_take(uuid,text,text,date,jsonb) TO north_star_module_runtime;
GRANT EXECUTE ON FUNCTION platform.stock_parts_on(uuid),platform.stock_parts_shown(),platform.stock_part_set(uuid,text,uuid,boolean),
  platform.stock_lot_date_allowed(uuid,text[]),platform.stock_lot_date_set(uuid,uuid,text,date,text[]),
  platform.stock_expired_allow(uuid,uuid,text,date,numeric,text),platform.stock_expired_yeses(uuid,uuid),
  platform.stock_lot_date_changes(uuid,uuid) TO north_star_runtime;
