-- LOT-TRACE-1: a hold on a lot, a number or a place, wherever the goods lie, and what a number was used for.
--
-- A hold stands apart from the design: it stops every way out until somebody lets it go with a reason. It is asked in
-- the transaction of the posting (`stock_hold_check`), behind a lock that a posting shares and a hold or a release takes
-- alone: a posting is done before the hold, or it sees it. Closed until the installer opens `stockHold` (0277). Closed
-- again, what is held stays held and can be let go; nothing new is held.
-- Two rights, `holdStock` and `releaseStock`, each a tick on a role of the company's own; nobody has one until then. Who
-- may act on such a tick, a person or an assistant for one, is the platform's general answer (`ledger_may`), not ours.
-- Both tables are append-only and granted to no role.
CREATE TABLE platform.stock_holds (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  hold_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- One lot or number of an item, in the form movements store it in; or a place with all that lies there.
  item_id uuid, lot text CHECK (char_length(lot) BETWEEN 1 AND 160), place_id uuid,
  -- Whether the goods may go back to the supplier all the same.
  to_supplier boolean NOT NULL,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 300),
  principal_id uuid NOT NULL, held_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  -- The form that held it: a form does its work once.
  request_key uuid NOT NULL,
  CHECK ((item_id IS NULL)=(lot IS NULL) AND (item_id IS NULL)<>(place_id IS NULL)),
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX stock_holds_number ON platform.stock_holds(tenant_id,environment_id,company_id,item_id,lot) WHERE item_id IS NOT NULL;
CREATE INDEX stock_holds_place ON platform.stock_holds(tenant_id,environment_id,company_id,place_id) WHERE place_id IS NOT NULL;
CREATE INDEX stock_holds_form ON platform.stock_holds(tenant_id,environment_id,principal_id,request_key);
CREATE TABLE platform.stock_hold_releases (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL,
  hold_id uuid PRIMARY KEY REFERENCES platform.stock_holds(hold_id),
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 300),
  principal_id uuid NOT NULL, released_at timestamptz NOT NULL DEFAULT clock_timestamp(), request_key uuid NOT NULL,
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX stock_hold_releases_form ON platform.stock_hold_releases(tenant_id,environment_id,principal_id,request_key);
DO $$ DECLARE one text; BEGIN
  FOREACH one IN ARRAY ARRAY['stock_holds','stock_hold_releases'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',one);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',one);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_module_runtime',one);
    EXECUTE format('CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.stock_part_row_kept()',one); END LOOP; END $$;

-- Whether whoever asks holds the tick in this very company.
CREATE FUNCTION north_star_internal.stock_hold_right(c uuid,mark text) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT mark IN ('holds_stock','releases_stock')
    AND north_star_internal.ledger_may(c,'northstar.roles:permission.'||mark,'northstar.roles:scope.'||mark)
$$;
-- Of these companies and those a role of this person is held in, where they may do either.
CREATE FUNCTION platform.stock_hold_may(companies uuid[]) RETURNS TABLE(company uuid,hold boolean,release boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT m.c,m.h,m.r FROM (SELECT x.c,north_star_internal.stock_part_open('stockHold') AND north_star_internal.stock_hold_right(x.c,'holds_stock') AS h,
      north_star_internal.stock_hold_right(x.c,'releases_stock') AS r
    FROM (SELECT unnest(companies) AS c UNION SELECT p.legal_entity_id FROM platform.current_policy_memberships p
      WHERE (p.tenant_id,p.environment_id,p.principal_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),
        nullif(current_setting('north_star.principal_id',true),'')::uuid) AND p.revoked_at IS NULL) x
    WHERE x.c IS NOT NULL AND north_star_internal.tax_company_live(x.c,false)) m WHERE m.h OR m.r ORDER BY m.c
$$;
-- The holds of a company: a posting shares them to its end, a hold and a release take them alone, after the policy epoch
-- (a tick that is just being taken away counts) and nothing after them: no row of an item or a place. So nobody waits
-- in a circle. While somebody waits to take them alone every later posting stands behind him, so he waits two seconds.
CREATE FUNCTION north_star_internal.stock_hold_lock(c uuid,alone boolean) RETURNS void
LANGUAGE plpgsql VOLATILE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  k bigint:=hashtextextended('northstar.stock-hold:'||t||':'||e||':'||c,0); before text:=current_setting('lock_timeout'); BEGIN
  -- What is read after the lock has to be what stands then.
  IF current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'stockHold.requiresReadCommitted'; END IF;
  IF NOT alone THEN PERFORM pg_advisory_xact_lock_shared(k); RETURN; END IF;
  PERFORM set_config('lock_timeout','2000ms',true); BEGIN
    PERFORM FROM platform.current_policy_epochs x WHERE (x.tenant_id,x.environment_id)=(t,e) FOR SHARE;
    PERFORM pg_advisory_xact_lock(k);
  EXCEPTION WHEN lock_not_available THEN RAISE EXCEPTION 'stockHold.busy'; END;
  PERFORM set_config('lock_timeout',before,true); END $$;

-- Holds these numbers ([{item,lot}]), or this place, and says how many are new. What a hold at least as strict stands on
-- already is left as it is.
CREATE FUNCTION platform.stock_hold_set(c uuid,goods jsonb,place uuid,supplier boolean,why text,form uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  who uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; n integer; BEGIN
  IF NOT north_star_internal.stock_part_open('stockHold') THEN RAISE EXCEPTION 'stockHold.notOpen'; END IF;
  IF NOT north_star_internal.stock_hold_right(c,'holds_stock') THEN RAISE EXCEPTION 'stockHold.denied'; END IF;
  IF NOT north_star_internal.tax_company_live(c,false) THEN RAISE EXCEPTION 'stockHold.denied'; END IF;
  IF why IS NULL OR char_length(btrim(why)) NOT BETWEEN 3 AND 300 THEN RAISE EXCEPTION 'stockHold.reasonRequired'; END IF;
  IF form IS NULL OR supplier IS NULL OR (place IS NULL)=(coalesce(jsonb_array_length(goods),0)=0)
    THEN RAISE EXCEPTION 'stockHold.changed'; END IF;
  PERFORM north_star_internal.stock_hold_lock(c,true);
  -- Asked again behind the lock: a tick taken off while this one waited holds nothing.
  IF NOT north_star_internal.stock_hold_right(c,'holds_stock') THEN RAISE EXCEPTION 'stockHold.denied'; END IF;
  IF EXISTS (SELECT FROM platform.stock_holds h WHERE (h.tenant_id,h.environment_id,h.principal_id,h.request_key)=(t,e,who,form)) THEN RETURN 0; END IF;
  INSERT INTO platform.stock_holds(tenant_id,environment_id,company_id,item_id,lot,place_id,to_supplier,reason,principal_id,request_key)
    SELECT t,e,c,g.item,g.lot,NULL,supplier,btrim(why),who,form
      FROM (SELECT DISTINCT x.item,x.lot FROM jsonb_to_recordset(coalesce(goods,'[]')) x(item uuid,lot text)) g
      WHERE NOT EXISTS (SELECT FROM platform.stock_holds h WHERE (h.tenant_id,h.environment_id,h.company_id,h.item_id,h.lot)=(t,e,c,g.item,g.lot)
        AND h.to_supplier<=supplier AND NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id))
    UNION ALL SELECT t,e,c,NULL,NULL,place,supplier,btrim(why),who,form
      WHERE place IS NOT NULL AND NOT EXISTS (SELECT FROM platform.stock_holds h WHERE (h.tenant_id,h.environment_id,h.company_id,h.place_id)=(t,e,c,place)
        AND h.to_supplier<=supplier AND NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id));
  GET DIAGNOSTICS n=ROW_COUNT;
  RETURN n; END $$;

-- Lets go of these holds of one company: all of them, or none when one does not stand any more.
CREATE FUNCTION platform.stock_hold_release(c uuid,holds uuid[],why text,form uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  who uuid:=nullif(current_setting('north_star.principal_id',true),'')::uuid; n integer; BEGIN
  IF NOT north_star_internal.stock_hold_right(c,'releases_stock') THEN RAISE EXCEPTION 'stockHold.denied'; END IF;
  IF why IS NULL OR char_length(btrim(why)) NOT BETWEEN 3 AND 300 THEN RAISE EXCEPTION 'stockHold.reasonRequired'; END IF;
  IF form IS NULL OR coalesce(cardinality(holds),0)=0 THEN RAISE EXCEPTION 'stockHold.changed'; END IF;
  PERFORM north_star_internal.stock_hold_lock(c,true);
  IF NOT north_star_internal.stock_hold_right(c,'releases_stock') THEN RAISE EXCEPTION 'stockHold.denied'; END IF;
  IF EXISTS (SELECT FROM platform.stock_hold_releases r WHERE (r.tenant_id,r.environment_id,r.principal_id,r.request_key)=(t,e,who,form)) THEN RETURN 0; END IF;
  INSERT INTO platform.stock_hold_releases(tenant_id,environment_id,hold_id,reason,principal_id,request_key)
    SELECT t,e,h.hold_id,btrim(why),who,form FROM platform.stock_holds h
      WHERE (h.tenant_id,h.environment_id,h.company_id)=(t,e,c) AND h.hold_id=ANY(holds)
        AND NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id);
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>(SELECT count(DISTINCT x) FROM unnest(holds) x) THEN RAISE EXCEPTION 'stockHold.changed'; END IF;
  RETURN n; END $$;

-- What THIS person's form did, told also when the right went away since: only their own.
CREATE FUNCTION platform.stock_hold_form_did(form uuid) RETURNS TABLE(act text,numbers text[],places bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  WITH me AS (SELECT north_star_internal.trusted_tenant_id() AS t,north_star_internal.trusted_environment_id() AS e,
      nullif(current_setting('north_star.principal_id',true),'')::uuid AS p),
    did AS (SELECT 'hold' AS act,h.lot,h.place_id FROM platform.stock_holds h,me
        WHERE (h.tenant_id,h.environment_id,h.principal_id,h.request_key)=(me.t,me.e,me.p,form)
      UNION ALL SELECT 'release',h.lot,h.place_id FROM me JOIN platform.stock_hold_releases r
        ON (r.tenant_id,r.environment_id,r.principal_id,r.request_key)=(me.t,me.e,me.p,form) JOIN platform.stock_holds h USING (hold_id))
  SELECT d.act,coalesce(array_agg(d.lot ORDER BY d.lot) FILTER (WHERE d.lot IS NOT NULL),'{}'),count(d.place_id) FROM did d GROUP BY d.act
$$;

-- The holds of one company, those that stand and, when asked, those that ended. The block that lists them asks first
-- whether the reader may see the company's stock movements.
CREATE FUNCTION north_star_internal.stock_holds_of(c uuid,ended boolean)
RETURNS TABLE(hold_id uuid,item_id uuid,lot text,place_id uuid,to_supplier boolean,reason text,together uuid,held_by text,held_at timestamptz,
  release_reason text,released_by text,released_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT h.hold_id,h.item_id,h.lot,h.place_id,h.to_supplier,h.reason,h.request_key,a.display_name::text,h.held_at,r.reason,b.display_name::text,r.released_at
    FROM platform.stock_holds h LEFT JOIN platform.stock_hold_releases r USING (hold_id)
    LEFT JOIN platform.staff_accounts a ON (a.tenant_id,a.environment_id,a.principal_id)=(h.tenant_id,h.environment_id,h.principal_id)
    LEFT JOIN platform.staff_accounts b ON (b.tenant_id,b.environment_id,b.principal_id)=(r.tenant_id,r.environment_id,r.principal_id)
    WHERE (h.tenant_id,h.environment_id,h.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND (ended OR r.hold_id IS NULL)
$$;

-- Asked by every posting before it writes a movement, for what it takes away. `lines`: [{item,lot,place,places,quantity}],
-- `places` being the place itself and every place it lies in. `supplier`: the goods go back to who delivered them.
-- `arrives`: where the same goods arrive in this very posting, with every place that one lies in. They pass when they are
-- held there too, and at least as strictly: a held number is held wherever it lies, and a held place holds what comes in. `stays` says why they
-- move: 'same', they get another name in the same place, so only a held place still holds them; 'moved', somebody carries them, who has to be allowed to
-- hold stock. It says what stands in the company, so that whoever asks looks further only where something does.
CREATE FUNCTION north_star_internal.stock_hold_check(c uuid,lines jsonb,supplier boolean) RETURNS text
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); held record; stands text; mover boolean; BEGIN
  PERFORM north_star_internal.stock_hold_lock(c,false);
  SELECT CASE WHEN count(*)=0 THEN 'none' WHEN count(h.place_id)=0 THEN 'numbers' ELSE 'places' END INTO stands FROM platform.stock_holds h
    WHERE (h.tenant_id,h.environment_id,h.company_id)=(t,e,c) AND NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id);
  IF stands='none' THEN RETURN stands; END IF;
  mover:=north_star_internal.stock_hold_right(c,'holds_stock');
  SELECT l.item,l.lot,l.place,l.quantity,l.stays,h.place_id,h.reason,north_star_internal.inventory_business_period(t,h.held_at) AS day INTO held
    FROM jsonb_to_recordset(lines) l(item uuid,lot text,place uuid,places uuid[],quantity text,stays text,arrives uuid[])
    JOIN platform.stock_holds h ON (h.tenant_id,h.environment_id,h.company_id)=(t,e,c)
      AND ((h.item_id,h.lot)=(l.item,l.lot) OR h.place_id=ANY(l.places))
    WHERE NOT (supplier AND h.to_supplier) AND NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id)
      AND NOT ((l.stays='same' OR (l.stays='moved' AND mover)) AND l.arrives IS NOT NULL AND (
        l.stays='moved' AND EXISTS (SELECT FROM platform.stock_holds n WHERE (n.tenant_id,n.environment_id,n.company_id,n.item_id,n.lot)=(t,e,c,l.item,l.lot)
          AND n.to_supplier<=h.to_supplier AND NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=n.hold_id))
        OR EXISTS (SELECT FROM platform.stock_holds n WHERE (n.tenant_id,n.environment_id,n.company_id)=(t,e,c) AND n.place_id=ANY(l.arrives)
          AND n.to_supplier<=h.to_supplier AND NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=n.hold_id))))
    ORDER BY h.held_at,h.hold_id LIMIT 1;
  IF FOUND THEN RAISE EXCEPTION USING MESSAGE='stockHold.held',DETAIL=jsonb_build_object('itemId',held.item,'lot',held.lot,
    'locationId',held.place,'heldPlaceId',held.place_id,'quantity',held.quantity,'reason',held.reason,'day',held.day::text,
    'moved',CASE WHEN held.stays='moved' THEN CASE WHEN mover THEN 'free' ELSE 'right' END END)::text; END IF;
  RETURN stands; END $$;

-- For which record a movement took goods or brought them in: of these movements, and of all movements of these records.
-- `made`: goods the record finished (0288). `out`, `back`: a booked unit left on a booking, or came from it; its record
-- is the one it was booked for. `taken_back`: how much of it was put back, or was not finished after all. `only_undoes`:
-- it is such a taking back itself. `to_own`: it took goods to another company of the same owner (0384). Goods sent back to who delivered them are neither: they went to somebody.
CREATE INDEX inventory_movement_facts_for_record ON platform.inventory_movement_facts
  (tenant_id,environment_id,company_id,cost_object_record_id) WHERE cost_object_record_id IS NOT NULL;
CREATE INDEX inventory_movement_facts_taken_back ON platform.inventory_movement_facts
  (tenant_id,environment_id,company_id,reversal_of_movement_id) WHERE reversal_of_movement_id IS NOT NULL;
CREATE FUNCTION north_star_internal.stock_trace_facts(c uuid,moves uuid[],records uuid[])
RETURNS TABLE(movement_id uuid,effect text,made boolean,paper_type text,paper_id uuid,for_type text,for_id uuid,taken_back numeric,only_undoes boolean,to_own boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT f.movement_id,coalesce(b.phase,f.effect),s.movement_id IS NOT NULL,f.source_entity_id,f.source_record_id,
      coalesce(b.entity_id,f.cost_object_entity_id),coalesce(b.record_id,f.cost_object_record_id),
      coalesce((SELECT sum(u.quantity_delta) FROM platform.inventory_movement_facts u WHERE (u.tenant_id,u.environment_id,u.company_id,u.reversal_of_movement_id)=
        (f.tenant_id,f.environment_id,f.company_id,f.movement_id) AND (u.effect<>'receive' OR s.movement_id IS NOT NULL)),0),
      f.reversal_of_movement_id IS NOT NULL AND (f.effect<>'receive' OR EXISTS (SELECT FROM platform.stock_finishes o WHERE
        (o.tenant_id,o.environment_id,o.company_id,o.movement_id)=(f.tenant_id,f.environment_id,f.company_id,f.reversal_of_movement_id))),
      EXISTS (SELECT FROM platform.stock_company_moves w WHERE (w.tenant_id,w.environment_id,w.from_company_id,w.from_transaction_id)=
        (f.tenant_id,f.environment_id,f.company_id,f.transaction_id) AND w.undoes IS NULL)
    FROM (SELECT x.* FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AND x.movement_id=ANY(moves)
      UNION SELECT x.* FROM platform.inventory_movement_facts x WHERE (x.tenant_id,x.environment_id,x.company_id)=
          (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c) AND x.cost_object_record_id=ANY(records)) f
    LEFT JOIN platform.stock_finishes s ON (s.tenant_id,s.environment_id,s.company_id,s.movement_id)=(f.tenant_id,f.environment_id,f.company_id,f.movement_id)
    LEFT JOIN LATERAL (SELECT g.reviewed#>>'{custody,phase}' AS phase,o.entity_id,o.record_id FROM platform.inventory_document_grants g
        JOIN platform.booking_commitments k ON (k.tenant_id,k.environment_id,k.booking_id)=(g.tenant_id,g.environment_id,(g.reviewed#>>'{custody,bookingId}')::uuid)
        JOIN platform.booking_owner_cursors o ON (o.tenant_id,o.environment_id,o.owner_key)=(k.tenant_id,k.environment_id,k.owner_key)
        WHERE (g.tenant_id,g.environment_id,g.company_id,g.transaction_id)=(f.tenant_id,f.environment_id,f.company_id,f.transaction_id)
          AND f.effect IN ('transferOut','transferIn') AND g.reviewed ? 'custody' LIMIT 1) b ON true
$$;

REVOKE ALL ON FUNCTION north_star_internal.stock_hold_right(uuid,text),north_star_internal.stock_hold_lock(uuid,boolean),platform.stock_hold_may(uuid[]),
  platform.stock_hold_set(uuid,jsonb,uuid,boolean,text,uuid),platform.stock_hold_release(uuid,uuid[],text,uuid),platform.stock_hold_form_did(uuid),
  north_star_internal.stock_holds_of(uuid,boolean),north_star_internal.stock_hold_check(uuid,jsonb,boolean),
  north_star_internal.stock_trace_facts(uuid,uuid[],uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.stock_hold_may(uuid[]),platform.stock_hold_set(uuid,jsonb,uuid,boolean,text,uuid),
  platform.stock_hold_release(uuid,uuid[],text,uuid),platform.stock_hold_form_did(uuid) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_holds_of(uuid,boolean),north_star_internal.stock_hold_check(uuid,jsonb,boolean),
  north_star_internal.stock_trace_facts(uuid,uuid[],uuid[]) TO north_star_module_runtime;

-- The kinds opened for this customer now.
-- 0277, and the tick to release: open with the part, and also while anything is held in this business, or what is held
-- could become stock that nobody can let go once the part is closed and the last person with the tick has left.
CREATE OR REPLACE FUNCTION north_star_internal.staff_open_change_kinds(t uuid,e uuid) RETURNS text[]
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH opened AS (SELECT latest.change_kind FROM (SELECT DISTINCT ON (a.change_kind) a.change_kind,a.opened
      FROM north_star_internal.staff_change_admissions a WHERE (a.tenant_id,a.environment_id)=(t,e)
      ORDER BY a.change_kind,a.admission_no DESC) latest WHERE latest.opened),
  every AS (SELECT o.change_kind FROM opened o WHERE o.change_kind<>'stockRelease' UNION ALL SELECT 'stockRelease'
      WHERE EXISTS (SELECT FROM opened o WHERE o.change_kind='stockHold') OR EXISTS (SELECT FROM platform.stock_holds h
        WHERE (h.tenant_id,h.environment_id)=(t,e) AND NOT EXISTS (SELECT FROM platform.stock_hold_releases r WHERE r.hold_id=h.hold_id)))
  SELECT coalesce(array_agg(k.change_kind ORDER BY k.change_kind COLLATE "C"),'{}') FROM every k
$$;

-- The grants of the ticks as they stood, with these two (`roleChoiceGrants` is the twin).
CREATE OR REPLACE FUNCTION north_star_internal.staff_choice_grants(definition jsonb, role jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
  WITH ticks AS (
    SELECT coalesce(role->'choices','[]'::jsonb) AS t
     WHERE jsonb_typeof(role->'applicationPermissions')='array' AND jsonb_typeof(role->'choices')='array'
  ), active AS (
    SELECT n->>'entityId' AS id FROM jsonb_array_elements(coalesce(definition->'entities','[]')) n
     WHERE n->>'lifecycle' IS DISTINCT FROM 'retired'
  ), read AS (
    SELECT DISTINCT p #>> '{resource,targetId}' AS id FROM jsonb_array_elements(coalesce(definition->'permissions','[]')) p
      JOIN active ON active.id=p #>> '{resource,targetId}'
     WHERE p->>'action'='read' AND p->>'lifecycle' IS DISTINCT FROM 'retired'
       AND role->'applicationPermissions' ? (p->>'permissionId')
  ), opened AS (
    SELECT id,north_star_internal.staff_record_mark(id) AS mark FROM active CROSS JOIN ticks
     WHERE t ? north_star_internal.staff_record_tick(id)
  ), pairs(permission,resource) AS (
    SELECT mark,id FROM opened
    UNION SELECT 'northstar.roles:permission.stock_cost_unseen','northstar.roles:scope.stock-cost' FROM ticks WHERE t ? 'takeStock'
    UNION SELECT 'northstar.ledger:permission.own_result_read','northstar.ledger:capability.own_result' FROM ticks WHERE t ? 'ownResult'
    -- ROLE-SHARED-1: a role that may not see contacts whole adds none.
    UNION SELECT 'northstar.roles:permission.adds_parties','northstar.roles:scope.adds_parties' FROM ticks WHERE t ? 'addParties' AND t ? 'customers'
    UNION SELECT 'northstar.roles:permission.prepares_month','northstar.roles:scope.prepares_month' FROM ticks WHERE t ? 'prepareMonth'
    UNION SELECT 'northstar.roles:permission.holds_stock','northstar.roles:scope.holds_stock' FROM ticks WHERE t ? 'holdStock'
    UNION SELECT 'northstar.roles:permission.releases_stock','northstar.roles:scope.releases_stock' FROM ticks WHERE t ? 'releaseStock'
    UNION SELECT 'northstar.documents:permission.'||action,'northstar.documents:resource.attachments'
      FROM ticks CROSS JOIN (VALUES ('openFiles','view'),('openFiles','download'),('addFiles','upload')) d(tick,action) WHERE t ? tick
    UNION SELECT replace(read.id,':entity.',':permission.document_attach_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'addFiles'
    UNION SELECT replace(read.id,':entity.',':permission.document_paper_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'makePapers'
    UNION SELECT replace(read.id,':entity.',':permission.document_send_'),read.id FROM read CROSS JOIN ticks WHERE t ? 'sendPapers'
    UNION SELECT g.permission,g.resource FROM ticks CROSS JOIN LATERAL north_star_internal.staff_report_grants(definition,
        ARRAY(SELECT id FROM read UNION SELECT id FROM opened),
        ARRAY(SELECT split_part(id,':entity.',1)||':field.'||field FROM opened CROSS JOIN unnest(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']) field
          WHERE field LIKE split_part(id,':entity.',2)||'\_%'),false) g WHERE t ? 'reportFigures'
      -- Of a type opened by a tick alone, only the fields the tick shows.
      AND (g.resource NOT LIKE '%:field.%' OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(definition->'fields','[]')) f
          JOIN read ON read.id=f #>> '{entity,targetId}' WHERE f->>'fieldId'=g.resource)
        OR split_part(g.resource,':field.',2)=ANY(ARRAY[
          'party_number','party_name','party_contact_summary','party_default_currency','party_payment_terms',
          'party_default_salesperson_party_id','party_default_ship_to_address_id','party_default_tax_code_id',
          'party_credit_limit','party_credit_hold','party_address_label','party_address_recipient',
          'party_address_street','party_address_city','party_address_region','party_address_postal_code',
          'party_address_country','party_role_kind','party_role_status','item_sku','item_name','item_description',
          'item_base_unit','item_price_cad','item_price_usd','item_price_eur','item_reorder_point','item_reorder_up_to',
          'item_preferred_location_id','item_lead_time_days','item_preferred_supplier_id','item_inventory_policy',
          'item_tracking','item_reorder_rule','item_alias_value','item_alias_kind','location_code','location_name',
          'location_type','location_status','location_status_reason','location_status_changed_at']))
  )
  SELECT coalesce(jsonb_agg(jsonb_build_array(permission,resource) ORDER BY permission COLLATE "C",resource COLLATE "C"),'[]'::jsonb) FROM pairs
$function$;

-- The parts that wait for a yes of their own as they stood, with the two ticks.
CREATE OR REPLACE FUNCTION north_star_internal.staff_part_waits(t uuid,e uuid,change jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (SELECT jsonb_path_exists(change,'$.**.gathers')
        OR jsonb_path_exists(change,'$.**.ownLine') AS makes) held
    CROSS JOIN LATERAL (VALUES ('finishedGoods',held.makes),
      ('goodsBack',NOT held.makes AND jsonb_path_exists(change,'$.**.sendStockBack')),
      ('approvalStock',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "extendLifecycle").stock')),
      ('pricedBy',jsonb_path_exists(change,'$.**.pricedBy')),
      ('fillGaps',jsonb_path_exists(change,'$.**.gaps')),
      ('approvalAmount',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").steps')),
      -- BILL-CONTROL-1: by its own name, also where approval by amount is open.
      ('approvalLines',jsonb_path_exists(change,'$.** ? (@.kind == "requireApproval").lines')),
      -- BILL-CONTROL-1: money paid to a supplier before the bill, or paid back.
      ('supplierMoney',jsonb_path_exists(change,'$.**.supplierMoney')),
      -- BILL-FIRST-1: a supplier's bill compared with its arrival, without an order.
      ('billArrivalAlone',jsonb_path_exists(change,'$.**.arrivalAccountRelationId')),
      ('directDelivery',jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareLineStock").direct')),
      ('roleChoices',jsonb_path_exists(change,'$.role.choices')),
      -- ROLE-PDF-1: waits for its own yes, also where the other ticks are open.
      ('rolePapers',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "makePapers")')),
      -- ONE-SHOP-ROLE-1: the tick, and the link that says whose it is, by their own name.
      ('ownResult',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "ownResult")')
        OR jsonb_path_exists(change,'$.** ? (@.kind == "declareResultMark").person')),
      -- ROLE-SHARED-1: each of the two waits for a yes of its own beside it.
      ('rolePartiesAdd',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "addParties")')),
      ('roleMonthPrepare',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "prepareMonth")')),
      -- ROLE-SEND-1: and so does sending them, also where papers are open.
      ('roleSends',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "sendPapers")')),
      -- LOT-TRACE-1: who may hold stock, and who may let it go.
      ('stockHold',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "holdStock")')),
      ('stockRelease',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "releaseStock")'))) part(name,stands)
    WHERE part.stands AND part.name<>ALL(north_star_internal.staff_open_change_kinds(t,e)))
    -- Parts of kinds the forms use that no form writes (0277, 0283): one press
    -- for each linked record, shares, a credit for unused time, time that is not
    -- charged; BATCH-268: booked hours that change, a hand-over or return put right, a rule that
    -- prepares its own drafts. No name opens them inside a set. CLOCK-FIX-1: nor a credit for
    -- corrected time, which only "Correct time" writes. SMALL-GAPS-275: nor the list of what is
    -- ready to bill. START-UNDO-1: nor a button that undoes a press.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareDocumentGeneration").**
      ? (exists(@.perLinked) || exists(@.share) || exists(@.mark) || exists(@.moments)
        || @.kind == "unusedTime" || @.kind == "correctedTime"
        || @.kind == "ready" || @.kind == "takeBack" || @.kind == "condition"
        || @.kind == "moveLines" || @.kind == "rules")')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addBookingSlotTasks").**
      ? (exists(@.downTime) || exists(@.chargeStop) || exists(@.corrections) || exists(@.dates)
        || exists(@.asks) || exists(@.placeChanges) || exists(@.losses) || exists(@.byKind) || exists(@.moments))')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.prepared')
    -- SEVERAL-UNITS-1: a price on a line, billed with its record.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.within')
    -- RHYTHM-CUSTOMER-1: how often is billed as the customer or the record says,
    -- and a month that ends with a day of its own.
    OR jsonb_path_exists(change,'$.patches[*]
      ? (@.kind == "bindRatePlan" || @.kind == "addRatePlanVersion").**.rhythm')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.closingDay')
    -- FEE-AT-28-1: a fee charged once, billed with the first bill of its time.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "addRatePlanVersion").**.orWith')
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").spreadCosts')
    -- BATCH-272: nor income booked over months.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").recognizeOverTime')
    -- BILL-ACCOUNT-1: nor lines that say which account they go to.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItemPosting").lineAccounts')
    -- BATCH-276: nor a credit line by line of a supplier's bill, or of an invoice whose lines choose their account.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareOpenItem").creditsLines.eachAccount')
    -- LINK-DAYS-1: a customer link that stays open for days.
    OR jsonb_path_exists(change,'$.patches[*] ? (@.kind == "declareCustomerLink" && (@.maximumLifetimeHours > 24 || exists(@.readableDays)))')
$$;
