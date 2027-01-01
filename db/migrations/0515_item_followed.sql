-- PARTS-2-FOLLOWED: how an item is followed is an answer of one company, from a day on (0512).
--
-- Goods can have left before a company began to follow their item, and come back after it. They come in under the
-- number the person gives; the design of a return has no box for it, so it is kept here, beside the return, until the
-- return is posted. The confirmed review names it, and the movement carries it. The newest row of a line counts.
-- Who prepared the return stands in its own history.
CREATE TABLE platform.stock_back_numbers (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  -- The return, and the line of the original whose goods come back.
  return_entity_id text NOT NULL, return_id uuid NOT NULL, line_entity_id text NOT NULL, line_id uuid NOT NULL,
  number text NOT NULL CHECK (char_length(btrim(number)) BETWEEN 1 AND 160),
  given_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  change_no bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  FOREIGN KEY (tenant_id,environment_id) REFERENCES platform.environments(tenant_id,id)
);
CREATE INDEX stock_back_numbers_newest ON platform.stock_back_numbers(tenant_id,environment_id,company_id,return_entity_id,return_id,line_entity_id,line_id,change_no DESC);
ALTER TABLE platform.stock_back_numbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.stock_back_numbers FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.stock_back_numbers FROM PUBLIC,north_star_runtime,north_star_module_runtime;
CREATE TRIGGER row_kept BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.stock_back_numbers
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.stock_part_row_kept();
SELECT north_star_internal.erasing_answer('stock_back_numbers',NULL,false,'the number of the thing itself','','','','number');

-- Kept in the transaction that prepares the return, by the engine that wrote it under the person's right.
CREATE FUNCTION north_star_internal.stock_back_number_set(c uuid,return_type text,return_record uuid,original_type text,original_line uuid,given text) RETURNS void
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO platform.stock_back_numbers(tenant_id,environment_id,company_id,return_entity_id,return_id,line_entity_id,line_id,number)
    VALUES(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,return_type,return_record,original_type,original_line,given)
$$;
-- Of a return: the number each line was given, and the movement that brought it in once it is posted.
CREATE FUNCTION north_star_internal.stock_back_numbers(c uuid,return_type text,return_record uuid,original_type text) RETURNS TABLE(line uuid,number text,movement uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT coalesce(g.line_id,m.source_line_id),g.number,m.movement_id FROM (SELECT DISTINCT ON (n.line_id) n.line_id,n.number FROM platform.stock_back_numbers n
      WHERE (n.tenant_id,n.environment_id,n.company_id,n.return_entity_id,n.return_id,n.line_entity_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,return_type,return_record,original_type)
      ORDER BY n.line_id,n.change_no DESC) g
    FULL JOIN (SELECT x.source_line_id,x.movement_id FROM platform.inventory_movement_facts x
      WHERE (x.tenant_id,x.environment_id,x.company_id,x.source_entity_id,x.source_record_id,x.source_line_entity_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c,return_type,return_record,original_type)
        AND x.reversal_of_movement_id IS NOT NULL) m ON m.source_line_id=g.line_id
$$;
-- When the goods of these lines moved first on this typed slip. Line IDs can repeat on another type.
CREATE FUNCTION north_star_internal.stock_lines_moved(c uuid,slip_type text,slip uuid,lines uuid[]) RETURNS TABLE(line uuid,item uuid,recorded_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT m.source_line_id,m.item_id,min(m.recorded_at) FROM platform.inventory_movement_facts m
    WHERE (m.tenant_id,m.environment_id,m.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),c)
      AND m.source_entity_id=slip_type AND m.source_record_id=slip
      AND m.source_line_id=ANY(lines) AND m.reversal_of_movement_id IS NULL GROUP BY 1,2
$$;
REVOKE ALL ON FUNCTION north_star_internal.stock_back_number_set(uuid,text,uuid,text,uuid,text),north_star_internal.stock_back_numbers(uuid,text,uuid,text),
  north_star_internal.stock_lines_moved(uuid,text,uuid,uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_back_number_set(uuid,text,uuid,text,uuid,text),north_star_internal.stock_back_numbers(uuid,text,uuid,text),
  north_star_internal.stock_lines_moved(uuid,text,uuid,uuid[]) TO north_star_module_runtime;

-- THE CARRY-OVER. Until now the box "Tracking" of an item said how every company follows it, and 0244 which company
-- may. In the go-live that makes following a part of an item (0512: `width` item, with an answer to 'stock.followed')
-- each company of 0244 gets its row for each such part, and each item with something in that box its row in each of
-- these companies, from the beginning. With them, in the same transaction, the mark of 0512 (`part_carried`): from then
-- on the rows answer and no longer the box. In that transaction no other press of the customer writes. 0244 keeps its rows:
-- who turned it on, when, and the sentence they signed.
CREATE FUNCTION north_star_internal.stock_followed_parts() RETURNS TABLE(part text,answer text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT x.part,x.answer FROM north_star_internal.part_things_now(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) x
    WHERE x.width='item' AND x.question='stock.followed'
$$;
-- `only`: this company alone, which the owner turned on later. There an item that has moved is counted, and stays so.
CREATE FUNCTION north_star_internal.stock_followed_rows(only_company uuid) RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id();
  item jsonb; box text; move jsonb; moved text:='false'; other uuid; many integer; done integer; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.stock_followed_parts()) THEN RETURN 0; END IF;
  SELECT v,k->>'physicalName' INTO item,box FROM jsonb_array_elements(platform.document_storage(t,e)->'entities') v,jsonb_array_elements(v->'columns') k
    WHERE v->>'entityId' LIKE '%:entity.item' AND k->>'canonicalFieldId' LIKE '%:field.item\_tracking' LIMIT 1;
  INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at)
    SELECT t,e,s.company_id,x.part,'begun','-infinity','carried',s.principal_id,s.enabled_at
      FROM platform.stock_tracking_switches s CROSS JOIN north_star_internal.stock_followed_parts() x
      WHERE (s.tenant_id,s.environment_id)=(t,e) AND (only_company IS NULL OR s.company_id=only_company)
        AND NOT EXISTS (SELECT FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.company_id,r.part)=(t,e,s.company_id,x.part) AND r.thing_id IS NULL)
      ORDER BY s.company_id,x.part;
  GET DIAGNOSTICS many=ROW_COUNT;
  IF box IS NULL THEN RETURN many; END IF;
  IF only_company IS NOT NULL THEN
    SELECT v INTO move FROM jsonb_array_elements(platform.document_storage(t,e)->'entities') v WHERE v->>'entityId' LIKE '%:entity.inventory\_movement' LIMIT 1;
    moved:=format('EXISTS (SELECT FROM north_star_module.%I m WHERE (m.tenant_id,m.environment_id,m.%I,m.%I)=($1,$2,s.company_id,i.%I))',move->>'physicalTableName',
      move#>>'{legalEntity,column}',(SELECT k->>'physicalName' FROM jsonb_array_elements(move->'columns') k WHERE k->>'canonicalFieldId' LIKE '%:field.inventory\_movement\_item\_id'),
      item#>>'{recordIdentity,column}'); END IF;
  -- A way of following that no part answers would be lost without a word: the go-live is refused.
  EXECUTE format('SELECT i.%1$I FROM north_star_module.%2$I i WHERE (i.tenant_id,i.environment_id)=($1,$2)
      AND i.%3$I::text ~ '':option\.item_tracking_(batch|unit)$'' AND NOT EXISTS (SELECT FROM north_star_internal.stock_followed_parts() x
        WHERE x.answer=CASE WHEN i.%3$I::text LIKE ''%%batch'' THEN ''batch'' ELSE ''number'' END) LIMIT 1',item#>>'{recordIdentity,column}',item->>'physicalTableName',box)
    INTO other USING t,e;
  IF other IS NOT NULL THEN RAISE EXCEPTION 'part.followedOtherwise' USING DETAIL=other::text; END IF;
  EXECUTE format('INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,thing_id,state,from_day,question,answer,door,principal_id,changed_at)
    SELECT $1,$2,s.company_id,x.part,i.%1$I,''begun'',''-infinity'',''stock.followed'',x.answer,''carried'',s.principal_id,''-infinity''
      FROM north_star_module.%2$I i JOIN north_star_internal.stock_followed_parts() x ON x.answer=CASE WHEN i.%3$I::text LIKE ''%%:option.item\_tracking\_batch'' THEN ''batch''
          WHEN i.%3$I::text LIKE ''%%:option.item\_tracking\_unit'' THEN ''number'' END
        CROSS JOIN platform.stock_tracking_switches s
      WHERE (i.tenant_id,i.environment_id)=($1,$2) AND (s.tenant_id,s.environment_id)=($1,$2) AND ($3::uuid IS NULL OR s.company_id=$3) AND NOT %4$s
        AND NOT EXISTS (SELECT FROM platform.part_rows r WHERE (r.tenant_id,r.environment_id,r.company_id,r.question,r.thing_id)=($1,$2,s.company_id,''stock.followed'',i.%1$I))
      ORDER BY s.company_id,i.%1$I',item#>>'{recordIdentity,column}',item->>'physicalTableName',box,moved) USING t,e,only_company;
  GET DIAGNOSTICS done=ROW_COUNT;
  RETURN many+done; END $$;
CREATE FUNCTION north_star_internal.stock_followed_carried() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.part_carried r WHERE (r.tenant_id,r.environment_id,r.question)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),'stock.followed'))
$$;
-- In the transaction of every switch, behind the word of each part (0512, door 1). It takes nothing from its caller,
-- and does its work once: with no such part, or when it is carried over already, it writes nothing.
CREATE FUNCTION north_star_internal.stock_followed_carry() RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$ DECLARE many integer; BEGIN
  IF NOT EXISTS (SELECT FROM north_star_internal.stock_followed_parts()) OR north_star_internal.stock_followed_carried() THEN RETURN 0; END IF;
  -- A switch holds the live version alone already; nobody else may carry anything over without it.
  PERFORM FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id()) FOR UPDATE;
  IF north_star_internal.stock_followed_carried() THEN RETURN 0; END IF;
  many:=north_star_internal.stock_followed_rows(NULL);
  INSERT INTO platform.part_carried(tenant_id,environment_id,question,release_id) SELECT p.tenant_id,p.environment_id,'stock.followed',p.release_id
    FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id());
  RETURN many; END $$;

-- 0244, asked of the rows as well: a company that began one of these parts at another door has them too. One that is
-- ending them still lets go what lies there under its number.
CREATE OR REPLACE FUNCTION north_star_internal.stock_tracking_enabled(scope_company uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.stock_tracking_switches s
   WHERE (s.tenant_id, s.environment_id, s.company_id) = (north_star_internal.trusted_tenant_id(),
         north_star_internal.trusted_environment_id(), scope_company))
    OR EXISTS (SELECT FROM platform.part_rows r JOIN north_star_internal.stock_followed_parts() x ON x.part=r.part
      WHERE (r.tenant_id,r.environment_id,r.company_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),scope_company)
        AND r.thing_id IS NULL AND r.state<>'chosen')
$$;
CREATE OR REPLACE FUNCTION platform.stock_tracking_companies() RETURNS TABLE (company uuid, enabled_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.company_id, s.enabled_at FROM platform.stock_tracking_switches s
   WHERE (s.tenant_id, s.environment_id) = (north_star_internal.trusted_tenant_id(),
         north_star_internal.trusted_environment_id())
  UNION ALL SELECT r.company_id,min(r.changed_at) FROM platform.part_rows r JOIN north_star_internal.stock_followed_parts() x ON x.part=r.part
    WHERE (r.tenant_id,r.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND r.thing_id IS NULL AND r.state<>'chosen' AND NOT EXISTS (SELECT FROM platform.stock_tracking_switches s
        WHERE (s.tenant_id,s.environment_id,s.company_id)=(r.tenant_id,r.environment_id,r.company_id)) GROUP BY r.company_id
$$;
CREATE OR REPLACE FUNCTION north_star_internal.stock_tracking_enabled_anywhere() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.stock_tracking_companies())
$$;
-- 0244 whole, and one thing more: it waits for a go-live that is under way, which may be the one that carries over. One
-- that comes after it writes the rows of its company itself, alone with the live version, as every part of a company.
CREATE OR REPLACE FUNCTION platform.stock_tracking_enable(scope_company uuid, confirmed text) RETURNS timestamptz
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  tenant uuid := north_star_internal.trusted_tenant_id();
  environment uuid := north_star_internal.trusted_environment_id();
  principal uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  enabled timestamptz; BEGIN
  IF tenant IS NULL OR environment IS NULL OR principal IS NULL
     OR NOT platform.stock_tracking_owner() THEN
    RAISE EXCEPTION 'STOCK_TRACKING_DENIED' USING ERRCODE = '42501'; END IF;
  IF NOT north_star_internal.tax_company_live(scope_company, false) THEN
    RAISE EXCEPTION 'STOCK_TRACKING_COMPANY_UNKNOWN' USING ERRCODE = '22023'; END IF;
  IF confirmed IS DISTINCT FROM 'I understand: once the first movement with a lot or serial number posts, the tracking part of stock identity can never be removed from this database. This setting cannot be turned off.' THEN
    RAISE EXCEPTION 'STOCK_TRACKING_CONFIRMATION_REQUIRED' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT FROM north_star_internal.stock_followed_parts()) THEN
    PERFORM FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=(tenant,environment) FOR SHARE; END IF;
  IF EXISTS (SELECT FROM north_star_internal.stock_followed_parts()) THEN BEGIN PERFORM platform.part_alone();
    EXCEPTION WHEN raise_exception THEN IF SQLERRM='part.busy' THEN RAISE EXCEPTION 'STOCK_TRACKING_BUSY'; END IF; RAISE; END; END IF;
  INSERT INTO platform.stock_tracking_switches(tenant_id, environment_id, company_id, principal_id, confirmation)
    VALUES (tenant, environment, scope_company, principal, confirmed)
    ON CONFLICT (tenant_id, environment_id, company_id) DO NOTHING;
  IF FOUND THEN PERFORM north_star_internal.stock_followed_rows(scope_company); END IF;
  SELECT s.enabled_at INTO STRICT enabled FROM platform.stock_tracking_switches s
   WHERE (s.tenant_id, s.environment_id, s.company_id) = (tenant, environment, scope_company);
  RETURN enabled; END $$;

-- 0346 read the box as well, for the place of a booked unit: the last text, with the one question instead.
DO $$ DECLARE said text; was text; becomes text; BEGIN
  said:=pg_get_functiondef('north_star_internal.unit_place_now(uuid,uuid,uuid,uuid,text,uuid)'::regprocedure);
  was:='followed:=coalesce(tracked LIKE ''%:option.item\_tracking\_batch'' OR tracked LIKE ''%:option.item\_tracking\_unit'',false);';
  becomes:='SELECT CASE WHEN f.answer IS NULL AND NOT f.carried THEN coalesce(tracked LIKE ''%:option.item\_tracking\_batch'' OR tracked LIKE ''%:option.item\_tracking\_unit'',false)
      ELSE coalesce(f.answer,''none'')<>''none'' END INTO followed
    FROM north_star_internal.item_followed(c,ARRAY[item],''infinity'') f;
  followed:=coalesce(followed,false);';
  IF length(said)-length(replace(said,was,''))<>length(was) THEN RAISE EXCEPTION 'PARTS-2: unit_place_now is not the text this change was written for'; END IF;
  EXECUTE replace(said,was,becomes); END $$;

-- THE BOX TELLS IT. Lists, filters, reports, a company's own code and the assistant read "Tracking" as a box of the
-- item, which all companies share. Whoever begins or ends says it there too, in the same transaction and behind the
-- lock of the item's row: the strictest way in which a company follows it now, each piece before a batch. It is told
-- and nothing asks it: every engine asks its own company (item_followed). The other doors leave the box as it was typed.
CREATE FUNCTION north_star_internal.stock_followed_told() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp SET row_security=off AS $$
DECLARE item jsonb; box jsonb; word text; BEGIN
  SELECT v,k INTO item,box FROM jsonb_array_elements(platform.document_storage(NEW.tenant_id,NEW.environment_id)->'entities') v,jsonb_array_elements(v->'columns') k
    WHERE v->>'entityId' LIKE '%:entity.item' AND k->>'canonicalFieldId' LIKE '%:field.item\_tracking' LIMIT 1;
  IF box IS NULL THEN RETURN NULL; END IF;
  SELECT CASE WHEN bool_or(n.answer='number') THEN 'unit' WHEN bool_or(n.answer='batch') THEN 'batch' ELSE 'none' END INTO word
    FROM (SELECT DISTINCT ON (r.company_id) r.company_id,r.state,r.answer FROM platform.part_rows r
      WHERE (r.tenant_id,r.environment_id,r.question,r.thing_id)=(NEW.tenant_id,NEW.environment_id,NEW.question,NEW.thing_id) ORDER BY r.company_id,r.change_no DESC) n WHERE n.state='begun';
  EXECUTE format('UPDATE north_star_module.%1$I SET %2$I=$4 WHERE (tenant_id,environment_id,%3$I)=($1,$2,$3) AND %2$I IS DISTINCT FROM $4',
    item->>'physicalTableName',box->>'physicalName',item#>>'{recordIdentity,column}')
    USING NEW.tenant_id,NEW.environment_id,NEW.thing_id,replace(box->>'canonicalFieldId',':field.',':option.')||'_'||word;
  RETURN NULL; END $$;
CREATE TRIGGER followed_told AFTER INSERT ON platform.part_rows
  FOR EACH ROW WHEN (NEW.question='stock.followed' AND NEW.door='owner') EXECUTE FUNCTION north_star_internal.stock_followed_told();
-- Of these companies, those in which the person who asks has a role: what a page says of an item is said of them alone.
CREATE FUNCTION north_star_internal.stock_companies_mine(companies uuid[]) RETURNS SETOF uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT c FROM unnest(companies) c WHERE north_star_internal.stock_part_person(c) IS NOT NULL
$$;

REVOKE ALL ON FUNCTION north_star_internal.stock_followed_told(),north_star_internal.stock_companies_mine(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_companies_mine(uuid[]) TO north_star_module_runtime;
REVOKE ALL ON FUNCTION north_star_internal.stock_followed_parts(),north_star_internal.stock_followed_rows(uuid),north_star_internal.stock_followed_carried(),
  north_star_internal.stock_followed_carry() FROM PUBLIC;
-- The two logins that make a release live (0302).
GRANT EXECUTE ON FUNCTION north_star_internal.stock_followed_carry() TO north_star_runtime,north_star_activation_verifier;

-- No program writes a new table but through its functions (0469). It stands behind the last migration that makes one.
SELECT north_star_internal.program_guard_tables();
