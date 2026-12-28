-- BUTTON-ACTS-2, door 5: a yes to an expired lot and the day of a lot are given on a form that may be sent twice
-- (a lost answer, a double press). Each keeps the form's own key, once for each person, so a form does its work once:
-- two yeses of one form would let stock go out past its day twice. Rights, limits and words stay those of 0306 and 0339.
ALTER TABLE platform.stock_expired_yes ADD COLUMN request_key uuid;
ALTER TABLE platform.stock_lot_dates ADD COLUMN request_key uuid;
CREATE UNIQUE INDEX stock_expired_yes_form ON platform.stock_expired_yes(tenant_id,environment_id,principal_id,request_key)
  WHERE request_key IS NOT NULL;
CREATE UNIQUE INDEX stock_lot_dates_form ON platform.stock_lot_dates(tenant_id,environment_id,principal_id,request_key)
  WHERE request_key IS NOT NULL;

-- 0339 whole, plus the key and the day its form showed: days that come in with goods, or from a spreadsheet, have none.
DROP FUNCTION platform.stock_lot_date_set(uuid,uuid,text,date,text[],text);
CREATE FUNCTION platform.stock_lot_date_set(c uuid,item uuid,named text,until date,operations text[],why text,form uuid DEFAULT NULL,shown date DEFAULT NULL) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE stands date; BEGIN
  IF NOT EXISTS (SELECT FROM platform.stock_parts_on(c) p WHERE (p.part,p.item_id)=('lotExpiry',item)) THEN RAISE EXCEPTION 'stockLot.itemOff'; END IF;
  IF NOT platform.stock_lot_date_allowed(c,operations) THEN RAISE EXCEPTION 'stockLot.denied'; END IF;
  IF until NOT BETWEEN '2000-01-01' AND '2199-12-31' THEN RAISE EXCEPTION 'stockLot.dateInvalid'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('northstar.lot-date:'||north_star_internal.trusted_tenant_id()||':'
    ||north_star_internal.trusted_environment_id()||':'||c||':'||item||':'||named,0));
  SELECT d.expires_on INTO stands FROM north_star_internal.stock_lot_dates_of(c,ARRAY[item],NULL) d WHERE d.lot=named;
  IF stands IS NOT DISTINCT FROM until THEN RETURN; END IF;
  IF form IS NOT NULL AND stands IS DISTINCT FROM shown THEN RAISE EXCEPTION 'stockLot.changed'; END IF;
  IF stands IS NOT NULL AND (why IS NULL OR char_length(btrim(why)) NOT BETWEEN 3 AND 300) THEN
    RAISE EXCEPTION USING MESSAGE='stockLot.correctionReason',DETAIL=jsonb_build_object('lot',named,'expiresOn',stands::text)::text; END IF;
  INSERT INTO platform.stock_lot_dates(tenant_id,environment_id,company_id,item_id,lot,expires_on,reason,principal_id,request_key)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item,named,until,
      CASE WHEN stands IS NOT NULL THEN btrim(why) END,north_star_internal.stock_part_person(c),form)
    ON CONFLICT (tenant_id,environment_id,principal_id,request_key) WHERE request_key IS NOT NULL DO NOTHING;
  -- The key did something already, and it was not this: the day would stand here.
  IF NOT FOUND THEN RAISE EXCEPTION 'stockLot.changed'; END IF; END $$;

-- 0339 whole, plus the key, which a yes always has.
DROP FUNCTION platform.stock_expired_allow(uuid,uuid,text,date,numeric,text);
CREATE FUNCTION platform.stock_expired_allow(c uuid,item uuid,named text,shown date,amount numeric,why text,form uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE who uuid:=north_star_internal.stock_part_person(c); BEGIN
  IF who IS NULL THEN RAISE EXCEPTION 'stockLot.denied'; END IF;
  IF form IS NULL THEN RAISE EXCEPTION 'stockLot.changed'; END IF;
  IF (SELECT r.refuse_expired FROM north_star_internal.stock_lot_rule_of(c) r) THEN RAISE EXCEPTION 'stockLot.refusedHere'; END IF;
  IF why IS NULL OR char_length(btrim(why)) NOT BETWEEN 3 AND 300 THEN RAISE EXCEPTION 'stockLot.reasonRequired'; END IF;
  IF amount IS NULL OR amount<=0 THEN RAISE EXCEPTION 'stockLot.quantityInvalid'; END IF;
  IF NOT EXISTS (SELECT FROM north_star_internal.stock_lot_dates_of(c,ARRAY[item],NULL) d WHERE (d.lot,d.expires_on)=(named,shown) AND d.expired)
    THEN RAISE EXCEPTION 'stockLot.changed'; END IF;
  INSERT INTO platform.stock_expired_yes(tenant_id,environment_id,company_id,item_id,lot,expires_on,quantity,reason,principal_id,request_key)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,item,named,shown,amount,btrim(why),who,form)
    ON CONFLICT (tenant_id,environment_id,principal_id,request_key) WHERE request_key IS NOT NULL DO NOTHING;
  -- The key gave its yes already: the same one is said again, another one is none.
  IF NOT FOUND AND NOT EXISTS (SELECT FROM platform.stock_expired_yes y
    WHERE (y.tenant_id,y.environment_id,y.principal_id,y.request_key)=(north_star_internal.trusted_tenant_id(),
        north_star_internal.trusted_environment_id(),who,form)
      AND (y.company_id,y.item_id,y.lot,y.expires_on,y.quantity)=(c,item,named,shown,amount))
    THEN RAISE EXCEPTION 'stockLot.changed'; END IF; END $$;

-- What THIS person's form did, told also when the company, the item or the right went away since: only their own.
CREATE FUNCTION platform.stock_lot_form_did(form uuid) RETURNS TABLE(act text,lot text,expires_on date,quantity numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT 'allow',y.lot,y.expires_on,y.quantity FROM platform.stock_expired_yes y
    WHERE (y.tenant_id,y.environment_id,y.principal_id,y.request_key)=(north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid,form)
  UNION ALL SELECT 'date',d.lot,d.expires_on,NULL FROM platform.stock_lot_dates d
    WHERE (d.tenant_id,d.environment_id,d.principal_id,d.request_key)=(north_star_internal.trusted_tenant_id(),
      north_star_internal.trusted_environment_id(),nullif(current_setting('north_star.principal_id',true),'')::uuid,form)
$$;
REVOKE ALL ON FUNCTION platform.stock_lot_date_set(uuid,uuid,text,date,text[],text,uuid,date),
  platform.stock_expired_allow(uuid,uuid,text,date,numeric,text,uuid),platform.stock_lot_form_did(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stock_lot_date_set(uuid,uuid,text,date,text[],text,uuid,date),
  platform.stock_expired_allow(uuid,uuid,text,date,numeric,text,uuid),platform.stock_lot_form_did(uuid) TO north_star_runtime;
