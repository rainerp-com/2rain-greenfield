-- PARTS-BY-SECTION-1 (docs/execution/packets/PARTS-BY-SECTION-1.md): whose cost the parts of one line are.
--
-- A design can say, on lines that take stock (`lineStock.host.costFor`), which link of a line names what its
-- parts are for (`relation`: a section of a job, a machine of a repair, a place of a hire) and how "of the same
-- job" is known: `part`, a link of that record, names what `host`, a link of the line's own record, names, or
-- without `host` the line's record itself.
--
-- The books are not touched. A take posts its cost on the record it is taken for, as before, and this only tells
-- which line's movements that cost is made of. So the parts of all sections and of none are together what was
-- taken on the record, and no entry, account or closed month changes when a line goes to another section.
--
-- `line_cost_places` keeps where a line stood. The first row of a line holds for everything before it. Each later
-- row is one move: on its day everything the line had cost by then (`seen`, by movement) leaves the one and
-- comes to the other, once; what comes after it is the other's from the start. The months before stay as they were.
--
-- `stock_cost_taken` keeps, for a cost that arrived later (0261), the cents of each movement: the entry holds
-- them for each record only. It is worked out by 0261's own trace in the same transaction and adds up to the
-- entry's cents for each record. Its undo is its mirror.
--
-- Nothing is posted here, and no function of an earlier migration is stated again.

CREATE TABLE platform.line_cost_places (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, position bigint GENERATED ALWAYS AS IDENTITY,
  line_entity_id text NOT NULL, line_id uuid NOT NULL,
  part_entity_id text NOT NULL, part_id uuid,
  seen text[] NOT NULL, day date NOT NULL, placed_at timestamptz NOT NULL, principal_id uuid,
  PRIMARY KEY (tenant_id,environment_id,company_id,position)
);
CREATE INDEX line_cost_places_line ON platform.line_cost_places (tenant_id,environment_id,company_id,line_id,position DESC);
CREATE INDEX line_cost_places_part ON platform.line_cost_places (tenant_id,environment_id,company_id,part_id) WHERE part_id IS NOT NULL;
CREATE TABLE platform.stock_cost_taken (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  addition_id uuid NOT NULL, movement_id uuid NOT NULL, minor bigint NOT NULL,
  PRIMARY KEY (tenant_id,environment_id,company_id,movement_id,addition_id),
  FOREIGN KEY (tenant_id,environment_id,company_id,addition_id) REFERENCES platform.stock_cost_additions,
  FOREIGN KEY (tenant_id,environment_id,company_id,movement_id) REFERENCES platform.inventory_movement_facts
);
DO $$ DECLARE tab text; BEGIN
  FOREACH tab IN ARRAY ARRAY['line_cost_places','stock_cost_taken'] LOOP
    EXECUTE format('ALTER TABLE platform.%I ENABLE ROW LEVEL SECURITY',tab);
    EXECUTE format('ALTER TABLE platform.%I FORCE ROW LEVEL SECURITY',tab);
    EXECUTE format('REVOKE ALL ON platform.%I FROM PUBLIC,north_star_runtime,north_star_module_runtime',tab);
    EXECUTE format('CREATE TRIGGER immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON platform.%I
      FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.inventory_document_immutable()',tab); END LOOP; END $$;

-- The cents of a later cost for each movement that is gone, right when its shares are written.
CREATE FUNCTION north_star_internal.stock_cost_taken_keep() RETURNS trigger
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE a platform.stock_cost_additions; share record; carried jsonb:='{}'; one record; BEGIN
  FOR a IN SELECT x.* FROM platform.stock_cost_additions x WHERE (x.tenant_id,x.environment_id,x.company_id,x.addition_id) IN
      (SELECT DISTINCT n.tenant_id,n.environment_id,n.company_id,n.addition_id FROM added n) LOOP
    IF a.undoes IS NOT NULL THEN
      INSERT INTO platform.stock_cost_taken(tenant_id,environment_id,company_id,addition_id,movement_id,minor)
        SELECT k.tenant_id,k.environment_id,k.company_id,a.addition_id,k.movement_id,-k.minor FROM platform.stock_cost_taken k
          WHERE (k.tenant_id,k.environment_id,k.company_id,k.addition_id)=(a.tenant_id,a.environment_id,a.company_id,a.undoes);
      CONTINUE; END IF;
    -- What finished goods gather stands on goods that just came in: nothing of it is gone.
    CONTINUE WHEN a.split NOT IN ('value','quantity','typed');
    carried:='{}';
    FOR share IN SELECT n.movement_id,m.item_id,n.share_minor FROM added n JOIN platform.inventory_movement_facts m USING (tenant_id,environment_id,company_id,movement_id)
        WHERE n.addition_id=a.addition_id AND n.share_minor>0 LOOP
      SELECT carried||coalesce(jsonb_object_agg(g->>'movement',((g->>'part')::numeric+coalesce((carried->>(g->>'movement'))::numeric,0))::text),'{}') INTO carried
        FROM jsonb_array_elements(north_star_internal.stock_cost_trace(a.company_id,share.movement_id,share.item_id,share.share_minor)->'gone') g; END LOOP;
    -- The entry's own cents of each record, over its movements.
    FOR one IN SELECT array_agg(m.movement_id ORDER BY m.movement_id) AS ids,array_agg(z.part::numeric ORDER BY m.movement_id) AS parts,
          (SELECT sum(l.amount) FROM platform.ledger_lines l JOIN platform.ledger_dimension_sets s ON (s.tenant_id,s.environment_id,s.company_id,s.set_id)=
              (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)
            WHERE (l.tenant_id,l.environment_id,l.company_id,l.entry_id,l.side,l.role_id)=(a.tenant_id,a.environment_id,a.company_id,a.entry_id,'D','northstar.ledger:role.cost_of_sales')
              AND s.members @> jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',m.cost_object_entity_id,'recordId',m.cost_object_record_id::text))) AS amount
        FROM jsonb_each_text(carried) z(taken,part) JOIN platform.inventory_movement_facts m
          ON (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=(a.tenant_id,a.environment_id,a.company_id,z.taken::uuid)
        WHERE m.cost_object_record_id IS NOT NULL GROUP BY m.cost_object_entity_id,m.cost_object_record_id LOOP
      CONTINUE WHEN one.amount IS NULL;
      INSERT INTO platform.stock_cost_taken(tenant_id,environment_id,company_id,addition_id,movement_id,minor)
        SELECT a.tenant_id,a.environment_id,a.company_id,a.addition_id,i,v FROM unnest(one.ids,north_star_internal.stock_cost_allocate(one.amount,one.parts)) x(i,v) WHERE v<>0; END LOOP; END LOOP;
  RETURN NULL; END $$;
CREATE TRIGGER taken_keep AFTER INSERT ON platform.stock_cost_shares REFERENCING NEW TABLE AS added
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.stock_cost_taken_keep();

-- Every "whose cost" of a release, with the names of its tables and columns.
CREATE FUNCTION north_star_internal.line_cost_rules(released uuid)
RETURNS TABLE(line_entity text,host_entity text,part_entity text,above_entity text,slip_line_entity text,line_tab text,host_tab text,part_tab text,
  slip_tab text,line_host text,line_part text,line_number text,host_above text,part_above text,slip_line text)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE bindings jsonb; plan jsonb; BEGIN
  SELECT jsonb_agg(o->'lineStock' ORDER BY o->>'operationId') INTO bindings FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations') o WHERE o->>'lifecycle'='active' AND o#>'{lineStock,host,costFor}' IS NOT NULL;
  IF bindings IS NULL THEN RETURN; END IF;
  plan:=north_star_internal.ledger_release_projection(released,'northstar.compiler:projection-family.storage-target');
  RETURN QUERY WITH rel AS MATERIALIZED (SELECT r->>'relationId' AS id,r->>'sourceEntityId' AS source,r->>'targetEntityId' AS target,r#>>'{relationColumn,physicalName}' AS col
      FROM jsonb_array_elements(plan->'relations') r),
    ent AS MATERIALIZED (SELECT x->>'entityId' AS id,x->>'physicalTableName' AS tab,x->'columns' AS cols FROM jsonb_array_elements(plan->'entities') x)
    SELECT line.id,host.id,part.id,coalesce(up.target,host.id),slip.id,line.tab,host.tab,part.tab,slip.tab,parent.col,own.col,
        (SELECT k->>'physicalName' FROM jsonb_array_elements(line.cols) k WHERE k->>'canonicalFieldId'=replace(line.id,':entity.',':field.')||'_line_number'),up.col,same.col,taken.col
      FROM jsonb_array_elements(bindings) b
      JOIN rel own ON own.id=b#>>'{host,costFor,relation}' JOIN rel same ON same.id=b#>>'{host,costFor,part}' LEFT JOIN rel up ON up.id=b#>>'{host,costFor,host}'
      JOIN rel parent ON parent.id=b#>>'{host,lines}' JOIN rel taken ON taken.id=b#>>'{slip,hostLine}'
      JOIN ent line ON line.id=b#>>'{host,lineEntity}' JOIN ent host ON host.id=b#>>'{host,entity}' JOIN ent part ON part.id=own.target JOIN ent slip ON slip.id=taken.source; END $$;

-- What the parts of some lines cost, movement by movement: posted cents with the day they count, and what waits.
CREATE FUNCTION north_star_internal.line_cost_events(c uuid,slip_line_entity text,slip_tab text,slip_line text,lines uuid[])
RETURNS TABLE(line uuid,id text,day date,currency text,digits smallint,minor numeric,waits boolean)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY EXECUTE format('WITH named AS (SELECT s.%1$I AS line,s.record_id AS slip FROM north_star_module.%2$I s
      WHERE (s.tenant_id,s.environment_id,s.legal_entity_id)=($1,$2,$3) AND s.%1$I=ANY($5)),
    taken AS (SELECT n.line,m.movement_id FROM named n JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.source_line_entity_id,m.source_line_id)=
      ($1,$2,$3,$4,n.slip) AND m.effect=''issue''),
    moved AS (SELECT line,movement_id FROM taken UNION ALL SELECT k.line,b.movement_id FROM taken k JOIN platform.inventory_movement_facts b
      ON (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=($1,$2,$3,k.movement_id))
    SELECT v.line,v.movement_id::text,x.accounting_date,k.currency,k.minor_scale,-k.minor_delta,o.disposition IS DISTINCT FROM ''zeroValue'' AND x.entry_id IS NULL
      FROM moved v JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=($1,$2,$3,v.movement_id)
      LEFT JOIN platform.inventory_cost_components k ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=($1,$2,$3,v.movement_id)
      LEFT JOIN platform.stock_accounting_outcomes o ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=($1,$2,$3,m.transaction_id)
      LEFT JOIN platform.stock_accounting_releases r ON (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=($1,$2,$3,m.transaction_id)
      LEFT JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=($1,$2,$3,coalesce(o.entry_id,r.entry_id))
    UNION ALL SELECT v.line,z.addition_id::text||z.movement_id::text,a.accounting_date,a.currency_code,a.minor_scale,z.minor::numeric,false
      FROM moved v JOIN platform.stock_cost_taken z ON (z.tenant_id,z.environment_id,z.company_id,z.movement_id)=($1,$2,$3,v.movement_id)
      JOIN platform.stock_cost_additions a ON (a.tenant_id,a.environment_id,a.company_id,a.addition_id)=($1,$2,$3,z.addition_id)',slip_line,slip_tab)
    USING t,e,c,slip_line_entity,lines; END $$;

-- Where a line stands now, kept when it differs from where it stood. Asked before and after each write of a line.
CREATE FUNCTION north_star_internal.line_cost_place(released uuid,entity text,line uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); rule record; company uuid; now_at uuid;
  last platform.line_cost_places; known boolean; closed date; today date:=statement_timestamp()::date; BEGIN
  IF t IS NULL OR e IS NULL OR line IS NULL THEN RAISE EXCEPTION 'lineCost.unbound'; END IF;
  SELECT * INTO rule FROM north_star_internal.line_cost_rules(released) r WHERE r.line_entity=entity LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;
  EXECUTE format('SELECT legal_entity_id,%I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',rule.line_part,rule.line_tab)
    INTO company,now_at USING t,e,line;
  IF company IS NULL THEN RETURN; END IF;
  SELECT * INTO last FROM platform.line_cost_places p WHERE (p.tenant_id,p.environment_id,p.company_id,p.line_id)=(t,e,company,line) ORDER BY p.position DESC LIMIT 1;
  known:=FOUND;
  IF known AND last.part_id IS NOT DISTINCT FROM now_at THEN RETURN; END IF;
  -- Never into a month that is closed, also not when the books are closed up to today.
  SELECT closed_through INTO closed FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=(t,e,company);
  IF FOUND THEN today:=north_star_internal.ledger_business_day(company,statement_timestamp()); END IF;
  INSERT INTO platform.line_cost_places(tenant_id,environment_id,company_id,line_entity_id,line_id,part_entity_id,part_id,seen,day,placed_at,principal_id)
    VALUES (t,e,company,entity,line,rule.part_entity,now_at,CASE WHEN known THEN ARRAY(SELECT v.id FROM north_star_internal.line_cost_events(company,rule.slip_line_entity,rule.slip_tab,rule.slip_line,ARRAY[line]) v ORDER BY 1)
        ELSE '{}' END,greatest(today,closed+1),clock_timestamp(),nullif(current_setting('north_star.principal_id',true),'')::uuid); END $$;

-- The one record a new line of `host` can be for, when there is exactly one that this person may read; else null.
CREATE FUNCTION north_star_internal.line_cost_only(released uuid,entity text,host uuid,c uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); rule record; near uuid[]; BEGIN
  SELECT * INTO rule FROM north_star_internal.line_cost_rules(released) r WHERE r.line_entity=entity LIMIT 1;
  IF NOT FOUND OR NOT north_star_internal.stock_cost_reads(c,released,rule.part_entity) THEN RETURN NULL; END IF;
  EXECUTE format('SELECT ARRAY(SELECT p.record_id FROM north_star_module.%I h JOIN north_star_module.%I p ON (p.tenant_id,p.environment_id,p.legal_entity_id,p.%I)=
      (h.tenant_id,h.environment_id,h.legal_entity_id,h.%I) WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,$4) AND p.archived_at IS NULL LIMIT 2)',
    rule.host_tab,rule.part_tab,rule.part_above,coalesce(rule.host_above,'record_id')) INTO near USING t,e,c,host;
  RETURN CASE WHEN cardinality(near)=1 THEN near[1] END; END $$;

-- The first line that names a record of another job, after a write of the line, of its record or of what it names.
-- What a line names is held until the write is done, so neither side can leave the other behind.
CREATE FUNCTION north_star_internal.line_cost_stray(released uuid,entity text,record uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); rule record; stray text; app jsonb; BEGIN
  FOR rule IN SELECT * FROM north_star_internal.line_cost_rules(released) r WHERE entity IN (r.line_entity,r.host_entity,r.part_entity) LOOP
    IF entity=rule.line_entity THEN
      EXECUTE format('SELECT FROM north_star_module.%I p WHERE (p.tenant_id,p.environment_id)=($1,$2) AND p.record_id=(SELECT l.%I FROM north_star_module.%I l
          WHERE (l.tenant_id,l.environment_id,l.record_id)=($1,$2,$3)) FOR SHARE',rule.part_tab,rule.line_part,rule.line_tab) USING t,e,record; END IF;
    EXECUTE format('SELECT l.%1$I::text FROM north_star_module.%2$I l JOIN north_star_module.%3$I h ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=
          (l.tenant_id,l.environment_id,l.legal_entity_id,l.%4$I)
        JOIN north_star_module.%5$I p ON (p.tenant_id,p.environment_id,p.record_id)=(l.tenant_id,l.environment_id,l.%6$I)
        WHERE (l.tenant_id,l.environment_id)=($1,$2) AND l.archived_at IS NULL AND %7$s=$3
          AND (p.%8$I IS DISTINCT FROM h.%9$I OR p.%8$I IS NULL OR p.legal_entity_id<>l.legal_entity_id) ORDER BY l.%1$I LIMIT 1',
      rule.line_number,rule.line_tab,rule.host_tab,rule.line_host,rule.part_tab,rule.line_part,
      CASE entity WHEN rule.line_entity THEN 'l.record_id' WHEN rule.host_entity THEN 'h.record_id' ELSE 'p.record_id' END,
      rule.part_above,coalesce(rule.host_above,'record_id')) INTO stray USING t,e,record;
    IF stray IS NOT NULL THEN
      app:=platform.document_app(t,e,released);
      RETURN jsonb_build_object('line',stray,'part',(SELECT h->>'label' FROM jsonb_array_elements(app->'entities') h WHERE h->>'entityId'=rule.part_entity),
        'above',(SELECT h->>'label' FROM jsonb_array_elements(app->'entities') h WHERE h->>'entityId'=rule.above_entity)); END IF; END LOOP;
  RETURN NULL; END $$;

-- What parts cost, by what their lines name: for a record whose lines take them, for one that lines name, and for
-- the one both belong to. Only to whoever may see what items cost. Null where the design says nothing of it.
CREATE FUNCTION north_star_internal.line_cost_read(released uuid,entity text,record uuid,c uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); rule record; ids uuid[]; told jsonb;
  all_rows jsonb:='[]'; waits integer:=0; seen_any boolean:=false; own boolean:=false; names jsonb:='{}'; kind text; label text; BEGIN
  FOR rule IN SELECT * FROM north_star_internal.line_cost_rules(released) r WHERE entity IN (r.host_entity,r.part_entity,r.above_entity) LOOP
    IF NOT seen_any AND NOT north_star_internal.stock_cost_right(c,released) THEN RETURN jsonb_build_object('status','withheld'); END IF;
    seen_any:=true; own:=entity=rule.part_entity; kind:=rule.part_entity;
    EXECUTE format('SELECT ARRAY(SELECT l.record_id FROM north_star_module.%I l%s WHERE (l.tenant_id,l.environment_id,l.legal_entity_id)=($1,$2,$3) AND %s%s)',rule.line_tab,
      CASE WHEN entity=rule.host_entity OR own THEN '' ELSE format(' JOIN north_star_module.%I h ON (h.tenant_id,h.environment_id,h.record_id)=(l.tenant_id,l.environment_id,l.%I)',rule.host_tab,rule.line_host) END,
      CASE WHEN own THEN format('l.%I=$4',rule.line_part) WHEN entity=rule.host_entity THEN format('l.%I=$4',rule.line_host) ELSE format('h.%I=$4',rule.host_above) END,
      CASE WHEN own THEN format(' UNION SELECT q.line_id FROM platform.line_cost_places q WHERE (q.tenant_id,q.environment_id,q.company_id,q.part_id)=($1,$2,$3,$4) AND q.line_entity_id=%L',rule.line_entity) ELSE '' END)
      INTO ids USING t,e,c,record;
    EXECUTE format('WITH stood AS (SELECT p.line_id AS line,p.part_id AS part,p.seen,p.day,row_number() OVER w AS n,lag(p.part_id) OVER w AS was FROM platform.line_cost_places p
          WHERE (p.tenant_id,p.environment_id,p.company_id)=($1,$2,$3) AND p.line_id=ANY($4) WINDOW w AS (PARTITION BY p.line_id ORDER BY p.position)),
        cost AS MATERIALIZED (SELECT * FROM north_star_internal.line_cost_events($3,$5,%L,%L,$4)),
        -- A movement counts where the line stood when it came: before the first move that saw it.
        counted AS (SELECT CASE WHEN EXISTS (SELECT FROM stood s WHERE s.line=v.line) THEN coalesce((SELECT s.was FROM stood s WHERE s.line=v.line AND s.n>1 AND v.id=ANY(s.seen) ORDER BY s.n LIMIT 1),
              CASE WHEN NOT EXISTS (SELECT FROM stood s WHERE s.line=v.line AND s.n>1 AND v.id=ANY(s.seen)) THEN (SELECT s.part FROM stood s WHERE s.line=v.line ORDER BY s.n DESC LIMIT 1) END)
            ELSE (SELECT l.%I FROM north_star_module.%I l WHERE (l.tenant_id,l.environment_id,l.record_id)=($1,$2,v.line)) END AS part,v.day,v.currency,v.digits,v.minor
            FROM cost v WHERE NOT v.waits AND v.currency IS NOT NULL
          UNION ALL SELECT x.part,s.day,v.currency,v.digits,x.sign*v.minor FROM stood s JOIN cost v ON v.line=s.line AND v.id=ANY(s.seen) AND NOT v.waits AND v.currency IS NOT NULL
            CROSS JOIN LATERAL (VALUES (s.was,-1),(s.part,1)) x(part,sign) WHERE s.n>1)
        SELECT jsonb_build_object(''rows'',(SELECT coalesce(jsonb_agg(jsonb_build_object(''part'',part,''month'',month,''currency'',currency,''scale'',digits,''minor'',minor)),''[]'') FROM (
            SELECT part,to_char(day,''YYYY-MM'') AS month,currency,max(digits) AS digits,sum(minor) AS minor FROM counted GROUP BY 1,2,3 HAVING sum(minor)<>0) y),
          ''waits'',(SELECT count(*) FROM cost v WHERE v.waits%s))',
      rule.slip_tab,rule.slip_line,rule.line_part,rule.line_tab,
      CASE WHEN own THEN format(' AND (SELECT l.%I FROM north_star_module.%I l WHERE (l.tenant_id,l.environment_id,l.record_id)=($1,$2,v.line))=$6',rule.line_part,rule.line_tab) ELSE '' END)
      INTO told USING t,e,c,ids,rule.slip_line_entity,record;
    all_rows:=all_rows||(told->'rows'); waits:=waits+(told->>'waits')::integer;
    IF NOT own THEN names:=names||north_star_internal.stock_cost_names(c,released,rule.part_entity,ARRAY(SELECT DISTINCT (x->>'part')::uuid
      FROM jsonb_array_elements(told->'rows') x WHERE x->>'part' IS NOT NULL)); END IF; END LOOP;
  IF NOT seen_any THEN RETURN NULL; END IF;
  SELECT h->>'label' INTO label FROM jsonb_array_elements(platform.document_app(t,e,released)->'entities') h WHERE h->>'entityId'=kind LIMIT 1;
  RETURN (WITH r AS (SELECT x->>'part' AS part,x->>'month' AS month,x->>'currency' AS currency,(x->>'scale')::smallint AS digits,(x->>'minor')::numeric AS minor FROM jsonb_array_elements(all_rows) x
      WHERE NOT own OR x->>'part'=record::text)
    SELECT jsonb_build_object('status','available','own',own,'kind',coalesce(label,''),'waiting',waits,
      'parts',(SELECT coalesce(jsonb_agg(jsonb_build_object('record',part,'name',names->>part,'currency',currency,'amount',round(minor/power(10::numeric,digits),digits)::text)
          ORDER BY part IS NULL,names->>part,part,currency),'[]') FROM (SELECT part,currency,max(digits) AS digits,sum(minor) AS minor FROM r GROUP BY 1,2 HAVING sum(minor)<>0) p),
      'totals',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency,'amount',round(minor/power(10::numeric,digits),digits)::text) ORDER BY currency),'[]')
          FROM (SELECT currency,max(digits) AS digits,sum(minor) AS minor FROM r GROUP BY 1) p),
      'months',CASE WHEN own THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('month',month,'currency',currency,'amount',round(minor/power(10::numeric,digits),digits)::text) ORDER BY month,currency),'[]')
          FROM (SELECT month,currency,max(digits) AS digits,sum(minor) AS minor FROM r GROUP BY 1,2 HAVING sum(minor)<>0) p) ELSE '[]' END)); END $$;

DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='north_star_internal' AND (p.proname LIKE 'line\_cost\_%' OR p.proname='stock_cost_taken_keep') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,north_star_runtime,north_star_module_runtime',f); END LOOP; END $$;
-- Called by the writer of a line in its own transaction, and beside a record's profit and loss.
GRANT EXECUTE ON FUNCTION north_star_internal.line_cost_place(uuid,text,uuid),north_star_internal.line_cost_only(uuid,text,uuid,uuid),
  north_star_internal.line_cost_stray(uuid,text,uuid),north_star_internal.line_cost_read(uuid,text,uuid,uuid) TO north_star_module_runtime;
