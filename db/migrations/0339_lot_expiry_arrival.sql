-- LOT-EXPIRY-1: the company's own rule for lots past their day, and a correction that says why.
--
-- Stands on 0306 and behind the same closed word, `lotExpiry`. Until a company chooses, an expired lot is asked
-- about as before and "runs out soon" means 30 days. A day that a lot has already is changed only with a reason; the
-- old one stays in the history. No role, permission or table grant. Each table is append-only: the newest row counts.
CREATE TABLE platform.stock_lot_rules (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  -- False: an expired lot leaves on the taker's yes with a reason. True: it does not leave.
  refuse_expired boolean NOT NULL,
  soon_days integer NOT NULL CHECK (soon_days BETWEEN 1 AND 3650),
  principal_id uuid NOT NULL, changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  change_no bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX stock_lot_rules_newest ON platform.stock_lot_rules(tenant_id,environment_id,company_id,change_no DESC);
ALTER TABLE platform.stock_lot_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.stock_lot_rules FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.stock_lot_rules FROM PUBLIC,north_star_runtime;
CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.stock_lot_rules
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.stock_part_row_kept();
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id ON platform.stock_lot_rules
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id');

-- Why a day was changed or taken off; empty for a lot's first day.
ALTER TABLE platform.stock_lot_dates ADD COLUMN reason text CHECK (char_length(btrim(reason)) BETWEEN 3 AND 300);

CREATE FUNCTION north_star_internal.stock_lot_rule_of(c uuid) RETURNS TABLE(refuse_expired boolean,soon_days integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(r.refuse_expired,false),coalesce(r.soon_days,30) FROM (SELECT) one LEFT JOIN LATERAL (
    SELECT x.refuse_expired,x.soon_days FROM platform.stock_lot_rules x
      WHERE (x.tenant_id,x.environment_id,x.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
        AND north_star_internal.stock_part_open('lotExpiry') ORDER BY x.change_no DESC LIMIT 1) r ON true
$$;
-- For the pages: only a person who works in the company reads its rule.
CREATE FUNCTION platform.stock_lot_rule(c uuid) RETURNS TABLE(refuse_expired boolean,soon_days integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT r.refuse_expired,r.soon_days FROM north_star_internal.stock_lot_rule_of(c) r WHERE north_star_internal.stock_part_person(c) IS NOT NULL
$$;
CREATE FUNCTION platform.stock_lot_rule_set(c uuid,refuse boolean,days integer) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ BEGIN
  IF NOT north_star_internal.stock_part_open('lotExpiry') THEN RAISE EXCEPTION 'stockLot.notOpen'; END IF;
  IF NOT platform.stock_tracking_owner() THEN RAISE EXCEPTION 'stockLot.ownerOnly'; END IF;
  IF NOT north_star_internal.tax_company_live(c,false) THEN RAISE EXCEPTION 'stockLot.companyUnknown'; END IF;
  IF refuse IS NULL OR days IS NULL OR days NOT BETWEEN 1 AND 3650 THEN RAISE EXCEPTION 'stockLot.daysInvalid'; END IF;
  IF (SELECT (r.refuse_expired,r.soon_days)=(refuse,days) FROM north_star_internal.stock_lot_rule_of(c) r) THEN RETURN; END IF;
  INSERT INTO platform.stock_lot_rules(tenant_id,environment_id,company_id,refuse_expired,soon_days,principal_id)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,refuse,days,
      nullif(current_setting('north_star.principal_id',true),'')::uuid); END $$;

-- 0306, with a reason. Two people who date one lot at one moment go one after the other: the second reads the first
-- one's day, and without a reason changes nothing.
DROP FUNCTION platform.stock_lot_date_set(uuid,uuid,text,date,text[]);
CREATE FUNCTION platform.stock_lot_date_set(c uuid,item uuid,named text,until date,operations text[],why text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE stands date; BEGIN
  IF NOT EXISTS (SELECT FROM platform.stock_parts_on(c) p WHERE (p.part,p.item_id)=('lotExpiry',item)) THEN RAISE EXCEPTION 'stockLot.itemOff'; END IF;
  IF NOT platform.stock_lot_date_allowed(c,operations) THEN RAISE EXCEPTION 'stockLot.denied'; END IF;
  IF until NOT BETWEEN '2000-01-01' AND '2199-12-31' THEN RAISE EXCEPTION 'stockLot.dateInvalid'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.lot-date:'||north_star_internal.trusted_tenant_id()||':'
    ||north_star_internal.trusted_environment_id()||':'||c||':'||item||':'||named,0));
  SELECT d.expires_on INTO stands FROM north_star_internal.stock_lot_dates_of(c,ARRAY[item],NULL) d WHERE d.lot=named;
  IF stands IS NOT DISTINCT FROM until THEN RETURN; END IF;
  IF stands IS NOT NULL AND (why IS NULL OR char_length(btrim(why)) NOT BETWEEN 3 AND 300) THEN
    RAISE EXCEPTION USING MESSAGE='stockLot.correctionReason',DETAIL=jsonb_build_object('lot',named,'expiresOn',stands::text)::text; END IF;
  INSERT INTO platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,lot,expires_on,reason,principal_id)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item,named,until,
      CASE WHEN stands IS NOT NULL THEN btrim(why) END,north_star_internal.stock_part_person(c)); END $$;
-- 0306, with the reason.
DROP FUNCTION platform.stock_lot_date_changes(uuid,uuid);
CREATE FUNCTION platform.stock_lot_date_changes(c uuid,item uuid)
RETURNS TABLE(lot text,expires_on date,reason text,said_by text,changed_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT d.lot,d.expires_on,d.reason,a.display_name::text,d.changed_at FROM platform.stock_lot_dates d
    LEFT JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(d.tenant_id,d.environment_id,d.principal_id)
    WHERE (d.tenant_id,d.environment_id,d.company_id,d.item_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item)
      AND north_star_internal.stock_part_open('lotExpiry') AND north_star_internal.stock_part_person(c) IS NOT NULL
    ORDER BY d.change_no DESC LIMIT 100
$$;
-- 0306, and no yes where the company refuses.
CREATE OR REPLACE FUNCTION platform.stock_expired_allow(c uuid,item uuid,named text,shown date,amount numeric,why text) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.stock_part_person(c); BEGIN
  IF who IS NULL THEN RAISE EXCEPTION 'stockLot.denied'; END IF;
  IF (SELECT r.refuse_expired FROM north_star_internal.stock_lot_rule_of(c) r) THEN RAISE EXCEPTION 'stockLot.refusedHere'; END IF;
  IF why IS NULL OR char_length(btrim(why)) NOT BETWEEN 3 AND 300 THEN RAISE EXCEPTION 'stockLot.reasonRequired'; END IF;
  IF amount IS NULL OR amount<=0 THEN RAISE EXCEPTION 'stockLot.quantityInvalid'; END IF;
  IF NOT EXISTS (SELECT FROM north_star_internal.stock_lot_dates_of(c,ARRAY[item],NULL) d WHERE (d.lot,d.expires_on)=(named,shown) AND d.expired)
    THEN RAISE EXCEPTION 'stockLot.changed'; END IF;
  INSERT INTO platform.stock_expired_yes(tenant_id,environment_id,company_id,item_id,lot,expires_on,quantity,reason,principal_id)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item,named,shown,amount,btrim(why),who); END $$;
-- 0306. Where the company refuses, a yes given before it chose so opens nothing either.
CREATE OR REPLACE FUNCTION north_star_internal.stock_expired_take(c uuid,kind text,source text,on_day date,lines jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE one record; yes uuid; who uuid:=north_star_internal.stock_part_person(c);
  refuses boolean:=(SELECT r.refuse_expired FROM north_star_internal.stock_lot_rule_of(c) r); BEGIN
  FOR one IN SELECT d.item_id,d.lot,d.expires_on,l.taken FROM (SELECT (x->>'item')::uuid AS item,x->>'lot' AS lot,sum((x->>'quantity')::numeric) AS taken
        FROM jsonb_array_elements(lines) x GROUP BY 1,2) l
      JOIN north_star_internal.stock_lot_dates_of(c,ARRAY(SELECT DISTINCT (x->>'item')::uuid FROM jsonb_array_elements(lines) x),on_day) d
        ON (d.item_id,d.lot)=(l.item,l.lot) WHERE d.expired ORDER BY d.expires_on,d.lot LOOP
    IF refuses THEN RAISE EXCEPTION USING MESSAGE='stockLot.refused',DETAIL=jsonb_build_object('itemId',one.item_id,'lot',one.lot,
      'expiresOn',one.expires_on::text,'quantity',trim_scale(one.taken)::text)::text; END IF;
    SELECT y.yes_id INTO yes FROM platform.stock_expired_yes y WHERE (y.tenant_id,y.environment_id,y.company_id,y.item_id,y.lot,y.expires_on,y.principal_id)=
        (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,one.item_id,one.lot,one.expires_on,who)
      AND y.quantity>=one.taken AND y.given_at>clock_timestamp()-interval '1 day'
      AND NOT EXISTS (SELECT FROM platform.stock_expired_taken k WHERE k.yes_id=y.yes_id) ORDER BY y.quantity,y.given_at LIMIT 1;
    IF yes IS NULL THEN RAISE EXCEPTION USING MESSAGE='stockLot.expired',DETAIL=jsonb_build_object('itemId',one.item_id,'lot',one.lot,
      'expiresOn',one.expires_on::text,'quantity',trim_scale(one.taken)::text)::text; END IF;
    INSERT INTO platform.stock_expired_taken(tenant_id,environment_id,yes_id,source_type,source_id,quantity,business_day)
      VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),yes,kind,source,one.taken,on_day); END LOOP; END $$;

REVOKE ALL ON FUNCTION north_star_internal.stock_lot_rule_of(uuid),platform.stock_lot_rule(uuid),platform.stock_lot_rule_set(uuid,boolean,integer),
  platform.stock_lot_date_set(uuid,uuid,text,date,text[],text),platform.stock_lot_date_changes(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stock_lot_rule(uuid),platform.stock_lot_rule_set(uuid,boolean,integer),
  platform.stock_lot_date_set(uuid,uuid,text,date,text[],text),platform.stock_lot_date_changes(uuid,uuid) TO north_star_runtime;
