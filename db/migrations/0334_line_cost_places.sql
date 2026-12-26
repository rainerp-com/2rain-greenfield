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
-- `line_cost_places` keeps where a line stood, from which day on and by whom, and no amount. The first row of
-- a line holds for everything before it. What a section cost up to a day is all that was booked for lines up
-- to that day, each line counted to the section it named at the end of it; a month is the difference of two
-- such readings. So a move takes everything along once, on its day; a take of an earlier open day is not lost;
-- and the months before it stay. In a closed month a move counts on the first day that is open.
--
-- `stock_cost_taken` keeps, for a cost that arrived later (0261), the cents of each movement: the entry holds
-- them for each record only. It is worked out by 0261's own trace in the same transaction and adds up to the
-- entry's cents for each record. Its undo is its mirror.
--
-- Nothing is posted here. One function of an earlier migration is stated again: staff_member_closed_part, 0325's
-- text with one row more, so that a condition that looks through a line stays closed in the real sign-in.

CREATE TABLE platform.line_cost_places (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL, position bigint GENERATED ALWAYS AS IDENTITY,
  line_entity_id text NOT NULL, line_id uuid NOT NULL,
  part_entity_id text NOT NULL, part_id uuid,
  day date NOT NULL, placed_at timestamptz NOT NULL, principal_id uuid,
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
  slip_tab text,line_host text,line_part text,line_number text,host_above text,part_above text,slip_line text,host_names text[])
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
        (SELECT k->>'physicalName' FROM jsonb_array_elements(line.cols) k WHERE k->>'canonicalFieldId'=replace(line.id,':entity.',':field.')||'_line_number'),up.col,same.col,taken.col,
        ARRAY(SELECT r.col FROM rel r WHERE r.source=host.id AND r.target=part.id ORDER BY r.id)
      FROM jsonb_array_elements(bindings) b
      JOIN rel own ON own.id=b#>>'{host,costFor,relation}' JOIN rel same ON same.id=b#>>'{host,costFor,part}' LEFT JOIN rel up ON up.id=b#>>'{host,costFor,host}'
      JOIN rel parent ON parent.id=b#>>'{host,lines}' JOIN rel taken ON taken.id=b#>>'{slip,hostLine}'
      JOIN ent line ON line.id=b#>>'{host,lineEntity}' JOIN ent host ON host.id=b#>>'{host,entity}' JOIN ent part ON part.id=own.target JOIN ent slip ON slip.id=taken.source; END $$;

-- What the parts of some lines cost, movement by movement: posted cents with the day they count, and what waits.
CREATE FUNCTION north_star_internal.line_cost_events(c uuid,slip_line_entity text,slip_tab text,slip_line text,lines uuid[])
RETURNS TABLE(line uuid,day date,currency text,digits smallint,minor numeric,waits boolean)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); BEGIN
  RETURN QUERY EXECUTE format('WITH named AS (SELECT s.%1$I AS line,s.record_id AS slip FROM north_star_module.%2$I s
      WHERE (s.tenant_id,s.environment_id,s.legal_entity_id)=($1,$2,$3) AND s.%1$I=ANY($5)),
    taken AS (SELECT n.line,m.movement_id FROM named n JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.source_line_entity_id,m.source_line_id)=
      ($1,$2,$3,$4,n.slip) AND m.effect=''issue''),
    moved AS (SELECT line,movement_id FROM taken UNION ALL SELECT k.line,b.movement_id FROM taken k JOIN platform.inventory_movement_facts b
      ON (b.tenant_id,b.environment_id,b.company_id,b.reversal_of_movement_id)=($1,$2,$3,k.movement_id))
    SELECT v.line,x.accounting_date,k.currency,k.minor_scale,-k.minor_delta,o.disposition IS DISTINCT FROM ''zeroValue'' AND x.entry_id IS NULL
      FROM moved v JOIN platform.inventory_movement_facts m ON (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=($1,$2,$3,v.movement_id)
      LEFT JOIN platform.inventory_cost_components k ON (k.tenant_id,k.environment_id,k.company_id,k.movement_id)=($1,$2,$3,v.movement_id)
      LEFT JOIN platform.stock_accounting_outcomes o ON (o.tenant_id,o.environment_id,o.company_id,o.transaction_id)=($1,$2,$3,m.transaction_id)
      LEFT JOIN platform.stock_accounting_releases r ON (r.tenant_id,r.environment_id,r.company_id,r.transaction_id)=($1,$2,$3,m.transaction_id)
      LEFT JOIN platform.ledger_entries x ON (x.tenant_id,x.environment_id,x.company_id,x.entry_id)=($1,$2,$3,coalesce(o.entry_id,r.entry_id))
    UNION ALL SELECT v.line,a.accounting_date,a.currency_code,a.minor_scale,z.minor::numeric,false
      FROM moved v JOIN platform.stock_cost_taken z ON (z.tenant_id,z.environment_id,z.company_id,z.movement_id)=($1,$2,$3,v.movement_id)
      JOIN platform.stock_cost_additions a ON (a.tenant_id,a.environment_id,a.company_id,a.addition_id)=($1,$2,$3,z.addition_id)',slip_line,slip_tab)
    USING t,e,c,slip_line_entity,lines; END $$;

-- The day from which a move of a line counts: today, or the first open day; never before it last moved.
CREATE FUNCTION north_star_internal.line_cost_day(company uuid,stood date) RETURNS date
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE closed date; today date:=statement_timestamp()::date; BEGIN
  SELECT closed_through INTO closed FROM platform.ledger_companies WHERE (tenant_id,environment_id,company_id)=
    (north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),company);
  IF FOUND THEN today:=north_star_internal.ledger_business_day(company,statement_timestamp()); END IF;
  -- Never into a month that is closed, also not when the books are closed up to today.
  RETURN greatest(today,closed+1,stood); END $$;

-- Where a line stands now, kept when it differs from where it stood. Asked before and after each write of a line.
CREATE FUNCTION north_star_internal.line_cost_place(released uuid,entity text,line uuid) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); rule record; company uuid; now_at uuid;
  last platform.line_cost_places; known boolean; BEGIN
  IF t IS NULL OR e IS NULL OR line IS NULL THEN RAISE EXCEPTION 'lineCost.unbound'; END IF;
  SELECT * INTO rule FROM north_star_internal.line_cost_rules(released) r WHERE r.line_entity=entity LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;
  EXECUTE format('SELECT legal_entity_id,%I FROM north_star_module.%I WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)',rule.line_part,rule.line_tab)
    INTO company,now_at USING t,e,line;
  IF company IS NULL THEN RETURN; END IF;
  SELECT * INTO last FROM platform.line_cost_places p WHERE (p.tenant_id,p.environment_id,p.company_id,p.line_id)=(t,e,company,line) ORDER BY p.position DESC LIMIT 1;
  known:=FOUND;
  IF known AND last.part_id IS NOT DISTINCT FROM now_at THEN RETURN; END IF;
  INSERT INTO platform.line_cost_places(tenant_id,environment_id,company_id,line_entity_id,line_id,part_entity_id,part_id,day,placed_at,principal_id)
    VALUES (t,e,company,entity,line,rule.part_entity,now_at,north_star_internal.line_cost_day(company,last.day),clock_timestamp(),nullif(current_setting('north_star.principal_id',true),'')::uuid); END $$;

-- What a new line of `host` is for. A line that is copied keeps what it named (`wanted`) where that still fits.
-- Else the one its record names itself, else the only one there is, when this person may read it; else none.
CREATE FUNCTION north_star_internal.line_cost_only(released uuid,entity text,host uuid,c uuid,wanted uuid) RETURNS uuid
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); rule record; near uuid[]; own uuid[]; BEGIN
  SELECT * INTO rule FROM north_star_internal.line_cost_rules(released) r WHERE r.line_entity=entity LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  EXECUTE format('SELECT ARRAY(SELECT p.record_id FROM north_star_module.%I h JOIN north_star_module.%I p ON (p.tenant_id,p.environment_id,p.legal_entity_id,p.%I)=
      (h.tenant_id,h.environment_id,h.legal_entity_id,h.%I) WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,$4) AND p.archived_at IS NULL LIMIT 1000)',
    rule.host_tab,rule.part_tab,rule.part_above,coalesce(rule.host_above,'record_id')) INTO near USING t,e,c,host;
  IF wanted IS NOT NULL THEN RETURN CASE WHEN wanted=ANY(near) THEN wanted END; END IF;
  IF NOT north_star_internal.stock_cost_reads(c,released,rule.part_entity) THEN RETURN NULL; END IF;
  IF cardinality(rule.host_names)>0 THEN
    EXECUTE format('SELECT ARRAY(SELECT DISTINCT v FROM north_star_module.%I h CROSS JOIN LATERAL unnest(ARRAY[%s]) v WHERE (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=($1,$2,$3,$4) AND v IS NOT NULL)',
      rule.host_tab,(SELECT string_agg(format('h.%I',k),',') FROM unnest(rule.host_names) k)) INTO own USING t,e,c,host;
    IF cardinality(own)>0 THEN RETURN CASE WHEN cardinality(own)=1 AND own[1]=ANY(near) THEN own[1] END; END IF; END IF;
  RETURN CASE WHEN cardinality(near)=1 THEN near[1] END; END $$;

-- What a person says yes to before a saved line goes to another record: where it stands, which ones it may go to,
-- the day it counts from and what it has cost by then. The writer reads the same again under its locks.
-- The revision of the line's record is part of it, so a record changed meanwhile is looked at again.
CREATE FUNCTION north_star_internal.line_cost_move(released uuid,entity text,line uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); rule record; own record; near uuid[]; stood date; counts date;
  shown boolean; cost jsonb; waits integer; BEGIN
  SELECT * INTO rule FROM north_star_internal.line_cost_rules(released) r WHERE r.line_entity=entity LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  EXECUTE format('SELECT l.legal_entity_id AS company,l.%I::text AS number,l.revision,l.archived_at IS NOT NULL AS archived,l.%I AS part,h.record_id AS host,h.revision AS host_revision,h.%I AS above
      FROM north_star_module.%I l JOIN north_star_module.%I h ON (h.tenant_id,h.environment_id,h.legal_entity_id,h.record_id)=(l.tenant_id,l.environment_id,l.legal_entity_id,l.%I)
      WHERE (l.tenant_id,l.environment_id,l.record_id)=($1,$2,$3)',rule.line_number,rule.line_part,coalesce(rule.host_above,'record_id'),rule.line_tab,rule.host_tab,rule.line_host)
    INTO own USING t,e,line;
  IF own.company IS NULL THEN RETURN NULL; END IF;
  EXECUTE format('SELECT ARRAY(SELECT p.record_id FROM north_star_module.%I p WHERE (p.tenant_id,p.environment_id,p.legal_entity_id,p.%I)=($1,$2,$3,$4) AND p.archived_at IS NULL ORDER BY 1 LIMIT 1000)',
    rule.part_tab,rule.part_above) INTO near USING t,e,own.company,own.above;
  SELECT p.day INTO stood FROM platform.line_cost_places p WHERE (p.tenant_id,p.environment_id,p.company_id,p.line_id)=(t,e,own.company,line) ORDER BY p.position DESC LIMIT 1;
  counts:=north_star_internal.line_cost_day(own.company,stood);
  shown:=north_star_internal.stock_cost_right(own.company,released) AND north_star_internal.stock_cost_reads(own.company,released,rule.host_entity);
  IF shown THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency,'amount',round(minor/power(10::numeric,digits),digits)::text) ORDER BY currency) FILTER (WHERE minor<>0),'[]'),coalesce(sum(waiting),0)
      INTO cost,waits FROM (SELECT v.currency,max(v.digits) AS digits,coalesce(sum(v.minor) FILTER (WHERE NOT v.waits AND v.day<=counts),0) AS minor,count(*) FILTER (WHERE v.waits) AS waiting
        FROM north_star_internal.line_cost_events(own.company,rule.slip_line_entity,rule.slip_tab,rule.slip_line,ARRAY[line]) v GROUP BY 1) c; END IF;
  RETURN jsonb_build_object('company',own.company,'number',own.number,'revision',own.revision::text,'archived',own.archived,'hostEntity',rule.host_entity,'host',own.host,'hostRevision',own.host_revision::text,
    'partEntity',rule.part_entity,'from',own.part,'near',to_jsonb(near),'names',north_star_internal.stock_cost_names(own.company,released,rule.part_entity,near||ARRAY(SELECT own.part WHERE own.part IS NOT NULL)),
    'day',counts::text,'cost',cost,'waiting',waits); END $$;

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
-- the one both belong to. Only to whoever may see what items cost and may read the records they were taken on.
-- On the record itself the rows add up to what the books hold on it: beside its parts, what no line caused and
-- what finished goods took into stock. Null where the design says nothing of it.
CREATE FUNCTION north_star_internal.line_cost_read(released uuid,entity text,record uuid,c uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE t uuid:=north_star_internal.trusted_tenant_id(); e uuid:=north_star_internal.trusted_environment_id(); rule record; ids uuid[]; told jsonb;
  counted jsonb:='[]'; moves jsonb:='[]'; waits integer:=0; seen_any boolean:=false; own boolean; host boolean; names jsonb:='{}'; label text;
  -- One record can be named by the lines of others, take parts on lines of its own, and stand above both. Each rule
  -- answers for itself: what counts for this record (`mine`), and what its own lines took (`taken`), which is in its books.
  owns boolean:=false; hosts boolean:=false; mine jsonb:='[]'; mine_waits integer:=0; taken jsonb:='[]'; kinds text[]:='{}'; booked jsonb:='[]'; BEGIN
  FOR rule IN SELECT * FROM north_star_internal.line_cost_rules(released) r WHERE entity IN (r.host_entity,r.part_entity,r.above_entity) ORDER BY r.line_entity,r.slip_line_entity LOOP
    IF NOT (north_star_internal.stock_cost_right(c,released) AND north_star_internal.stock_cost_reads(c,released,rule.host_entity)) THEN
      RETURN jsonb_build_object('status','withheld'); END IF;
    seen_any:=true; own:=entity=rule.part_entity; host:=entity=rule.host_entity; owns:=owns OR own; hosts:=hosts OR host;
    EXECUTE format('SELECT ARRAY(SELECT l.record_id FROM north_star_module.%I l%s WHERE (l.tenant_id,l.environment_id,l.legal_entity_id)=($1,$2,$3) AND %s%s)',rule.line_tab,
      CASE WHEN host OR own THEN '' ELSE format(' JOIN north_star_module.%I h ON (h.tenant_id,h.environment_id,h.record_id)=(l.tenant_id,l.environment_id,l.%I)',rule.host_tab,rule.line_host) END,
      CASE WHEN own THEN format('l.%I=$4',rule.line_part) WHEN host THEN format('l.%I=$4',rule.line_host) ELSE format('h.%I=$4',rule.host_above) END,
      CASE WHEN own THEN format(' UNION SELECT q.line_id FROM platform.line_cost_places q WHERE (q.tenant_id,q.environment_id,q.company_id,q.part_id)=($1,$2,$3,$4) AND q.line_entity_id=%L',rule.line_entity) ELSE '' END)
      INTO ids USING t,e,c,record;
    EXECUTE format('WITH cost AS MATERIALIZED (SELECT * FROM north_star_internal.line_cost_events($3,$5,%1$L,%2$L,$4)),
        kept AS (SELECT p.line_id AS line,p.part_id AS part,p.day,row_number() OVER (PARTITION BY p.line_id ORDER BY p.position) AS n,p.position
          FROM platform.line_cost_places p WHERE (p.tenant_id,p.environment_id,p.company_id)=($1,$2,$3) AND p.line_id=ANY($4)),
        -- Where each line stood; the first place, or the link of a line nobody kept yet, holds from the start.
        stood AS (SELECT k.line,k.part,CASE WHEN k.n=1 THEN ''-infinity''::date ELSE k.day END AS day,k.position FROM kept k
          UNION ALL SELECT l.record_id,l.%3$I,''-infinity''::date,0 FROM north_star_module.%4$I l WHERE (l.tenant_id,l.environment_id)=($1,$2) AND l.record_id=ANY($4)
            AND NOT EXISTS (SELECT FROM kept k WHERE k.line=l.record_id)),
        good AS (SELECT * FROM cost v WHERE NOT v.waits AND v.currency IS NOT NULL),
        months AS (SELECT DISTINCT x.line,(date_trunc(''month'',x.day)+interval ''1 month'')::date-1 AS until FROM (SELECT g.line,g.day FROM good g WHERE g.day IS NOT NULL
          UNION SELECT s.line,s.day FROM stood s WHERE s.day>''-infinity'') x),
        -- All that was booked for a line up to the end of a month, at the place it had then.
        reading AS (SELECT m.line,m.until,(SELECT s.part FROM stood s WHERE s.line=m.line AND s.day<=m.until ORDER BY s.position DESC LIMIT 1) AS part,g.currency,max(g.digits) AS digits,sum(g.minor) AS minor
          FROM months m JOIN good g ON g.line=m.line AND g.day<=m.until GROUP BY 1,2,3,4),
        stepped AS (SELECT r.*,lag(r.part) OVER w AS was,coalesce(lag(r.minor) OVER w,0) AS had FROM reading r WINDOW w AS (PARTITION BY r.line,r.currency ORDER BY r.until)),
        told AS (SELECT x.line,x.part,s.until,s.currency,s.digits,x.minor FROM stepped s CROSS JOIN LATERAL (VALUES (s.was,-s.had),(s.part,s.minor)) x0(part,minor)
          CROSS JOIN LATERAL (SELECT s.line,x0.part,x0.minor) x(line,part,minor))
        SELECT jsonb_build_object(''rows'',(SELECT coalesce(jsonb_agg(jsonb_build_object(''part'',part,''month'',month,''currency'',currency,''scale'',digits,''minor'',minor)),''[]'') FROM (
            SELECT d.part,to_char(d.until,''YYYY-MM'') AS month,d.currency,max(d.digits) AS digits,sum(d.minor) AS minor FROM told d GROUP BY 1,2,3 HAVING sum(d.minor)<>0) y),
          ''waits'',(SELECT count(*) FROM cost v WHERE v.waits%5$s),
          -- What a line that came or went carried on the day it moved.
          ''moves'',(SELECT coalesce(jsonb_agg(jsonb_build_object(''day'',day,''currency'',currency,''scale'',digits,''minor'',minor) ORDER BY day,position,currency),''[]'') FROM (
            SELECT k.position,k.day,g.currency,max(g.digits) AS digits,CASE WHEN k.part=$6 THEN 1 ELSE -1 END*sum(g.minor) AS minor FROM kept k JOIN kept b ON b.line=k.line AND b.n=k.n-1
              JOIN good g ON g.line=k.line AND g.day<=k.day WHERE (k.part=$6)<>coalesce(b.part=$6,false) OR (k.part IS NULL AND b.part=$6) GROUP BY k.position,k.day,g.currency,k.part HAVING sum(g.minor)<>0) z))',
      rule.slip_tab,rule.slip_line,rule.line_part,rule.line_tab,
      CASE WHEN own THEN format(' AND (SELECT l.%I FROM north_star_module.%I l WHERE (l.tenant_id,l.environment_id,l.record_id)=($1,$2,v.line))=$6',rule.line_part,rule.line_tab) ELSE '' END)
      INTO told USING t,e,c,ids,rule.slip_line_entity,record;
    IF own THEN mine:=mine||(told->'rows'); mine_waits:=mine_waits+(told->>'waits')::integer; moves:=moves||(told->'moves');
    ELSE counted:=counted||(told->'rows'); waits:=waits+(told->>'waits')::integer; kinds:=kinds||rule.part_entity;
      IF host THEN taken:=taken||(told->'rows'); END IF;
      names:=names||north_star_internal.stock_cost_names(c,released,rule.part_entity,ARRAY(SELECT DISTINCT (x->>'part')::uuid
      FROM jsonb_array_elements(told->'rows') x WHERE x->>'part' IS NOT NULL)); END IF; END LOOP;
  IF NOT seen_any THEN RETURN NULL; END IF;
  IF hosts THEN
    SELECT coalesce(jsonb_agg(b),'[]') INTO booked FROM (SELECT l.currency_code AS currency,max(u.minor_unit) AS scale,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) AS held,
        coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END) FILTER (WHERE EXISTS (SELECT FROM platform.stock_cost_additions a WHERE (a.tenant_id,a.environment_id,a.company_id,a.entry_id)=(t,e,c,l.entry_id) AND a.split='gathered')),0) AS finished
      FROM platform.ledger_dimension_sets s JOIN platform.ledger_lines l ON (l.tenant_id,l.environment_id,l.company_id,l.dimension_set_id)=(s.tenant_id,s.environment_id,s.company_id,s.set_id)
      JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
      JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id AND r.role_class='expense' JOIN platform.ledger_currencies u ON u.currency_code=l.currency_code
      WHERE (s.tenant_id,s.environment_id,s.company_id)=(t,e,c) AND s.members @> jsonb_build_array(jsonb_build_object('dimensionId','costObject','entityId',entity,'recordId',record::text)) GROUP BY 1) b; END IF;
  SELECT string_agg(DISTINCT h->>'label',' or ') INTO label FROM jsonb_array_elements(platform.document_app(t,e,released)->'entities') h
    WHERE h->>'entityId'=ANY(CASE WHEN cardinality(kinds)=0 THEN ARRAY[entity] ELSE kinds END);
  RETURN (WITH r AS (SELECT x->>'part' AS part,x->>'month' AS month,x->>'currency' AS currency,(x->>'scale')::smallint AS digits,(x->>'minor')::numeric AS minor FROM jsonb_array_elements(counted) x),
    own_r AS (SELECT x->>'month' AS month,x->>'currency' AS currency,(x->>'scale')::smallint AS digits,(x->>'minor')::numeric AS minor FROM jsonb_array_elements(mine) x WHERE x->>'part'=record::text),
    here AS (SELECT x->>'part' AS part,x->>'currency' AS currency,max((x->>'scale')::smallint) AS digits,sum((x->>'minor')::numeric) AS minor FROM jsonb_array_elements(taken) x GROUP BY 1,2),
    parts AS (SELECT part,currency,max(digits) AS digits,sum(minor) AS minor FROM r GROUP BY 1,2),
    books AS (SELECT b->>'currency' AS currency,(b->>'scale')::smallint AS digits,(b->>'held')::numeric AS held,(b->>'finished')::numeric AS finished FROM jsonb_array_elements(booked) b),
    rest AS (SELECT 1 AS n,b.currency,b.digits,b.held-b.finished-coalesce((SELECT sum(p.minor) FROM here p WHERE p.currency=b.currency),0) AS minor FROM books b UNION ALL SELECT 2,b.currency,b.digits,b.finished FROM books b)
    SELECT jsonb_build_object('status','available','own',owns,'kind',coalesce(label,''),'waiting',CASE WHEN owns THEN mine_waits ELSE waits END,'partsWaiting',waits,
      'parts',(SELECT coalesce(jsonb_agg(jsonb_build_object('record',part,'name',names->>part,'currency',currency,'amount',round(minor/power(10::numeric,digits),digits)::text)
          ORDER BY part IS NULL,names->>part,part,currency),'[]') FROM parts WHERE minor<>0),
      'taken',(SELECT coalesce(jsonb_agg(jsonb_build_object('record',part,'currency',currency,'amount',round(minor/power(10::numeric,digits),digits)::text) ORDER BY part,currency),'[]') FROM here WHERE minor<>0),
      'totals',(SELECT coalesce(jsonb_agg(jsonb_build_object('currency',currency,'amount',round(minor/power(10::numeric,digits),digits)::text) ORDER BY currency),'[]')
          FROM (SELECT currency,max(digits) AS digits,sum(minor) AS minor FROM (SELECT currency,digits,minor FROM parts WHERE NOT owns UNION ALL SELECT currency,digits,minor FROM own_r) w GROUP BY 1) p),
      'beside',(SELECT coalesce(jsonb_agg(jsonb_build_object('what',CASE n WHEN 1 THEN 'other' ELSE 'finished' END,'currency',currency,'amount',round(minor/power(10::numeric,digits),digits)::text) ORDER BY n,currency),'[]') FROM rest WHERE minor<>0),
      'months',(SELECT coalesce(jsonb_agg(jsonb_build_object('month',month,'currency',currency,'amount',round(minor/power(10::numeric,digits),digits)::text) ORDER BY month,currency),'[]')
          FROM (SELECT month,currency,max(digits) AS digits,sum(minor) AS minor FROM own_r GROUP BY 1,2 HAVING sum(minor)<>0) p),
      'moves',(SELECT coalesce(jsonb_agg(jsonb_build_object('day',m->>'day','currency',m->>'currency','amount',round((m->>'minor')::numeric/power(10::numeric,(m->>'scale')::integer),(m->>'scale')::integer)::text) ORDER BY m->>'day',n),'[]')
          FROM jsonb_array_elements(moves) WITH ORDINALITY x(m,n)))); END $$;

-- In the real sign-in (0332's text, one row more; STAFF_PARTS_CLOSED holds the same).
CREATE OR REPLACE FUNCTION north_star_internal.staff_member_closed_part(member jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS (SELECT FROM (VALUES
      ('addDocumentTemplateRevision','$.**.retireCustomerLinks'),
      ('retireDocumentTemplate','$.**.retireCustomerLinks'),
      ('addDocumentField','$.**.type ? (@ == "signature")'),
      ('guardMove','$.**.kind ? (@ == "signed")'),
      ('addUploadCategory','$.**.visibility ? (@ == "customer")'),
      ('addLink','$.**.recipientScope'),
      ('addPopupActionRevision','$.**.kind ? (@ == "workflowStart")'),
      ('declareDocumentGeneration','$.**.taxCode'),
      ('declareDocumentGeneration','$.**.perLinked'),
      ('declareDocumentGeneration','$.**.share'),
      ('declareDocumentGeneration','$.**.kind ? (@ == "unusedTime")'),
      -- RECORD-FOLLOWS-2: two buttons told apart by a choice; dates copied with their time.
      ('declareDocumentGeneration','$.**.mark'),
      ('declareDocumentGeneration','$.**.moments'),
      -- SMALL-GAPS-275: what is still to bill, on one list; a number an action gives.
      ('declareDocumentGeneration','$.**.kind ? (@ == "ready")'),
      ('declareNumbering','$.**.onMoves'),
      ('bindRatePlan','$.**.taxCode'),
      ('addRatePlanVersion','$.**.taxCode'),
      ('requireApproval','$.**.argumentFields'),
      ('requireApproval','$.**.changes'),
      ('requireApproval','$.**.whileIn'),
      -- Q3, until its own review.
      ('addRecordType','$.**.pricedLines'),
      ('declareLifecycle','$.**.receiveStock'),
      ('declareLifecycle','$.**.sendStockBack'),
      ('declareLifecycle','$.**.progress'),
      ('extendLifecycle','$.**.stock'),
      ('extendLifecycle','$.**.cancels'),
      -- WAITING-STOCK-1: lines that get free stock with nobody pressing.
      ('extendLifecycle','$.**.waitsFrom'),
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval'),
      ('declarePreparedBills','$.**.prepare'),
      ('addRatePlanVersion','$.**.prepared'),
      ('addRatePlanVersion','$.**.pricedBy'),
      ('addRatePlanVersion','$.**.gaps'),
      ('addRatePlanVersion','$.**.within'),
      ('addRatePlanVersion','$.**.rhythm'),
      ('addRatePlanVersion','$.**.closingDay'),
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('bindRatePlan','$.**.within'),
      ('bindRatePlan','$.**.rhythm'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      -- SMALL-GAPS-275: whom and what a record is agreed for.
      ('guardMove','$.**.kind ? (@ == "linkedActive")'),
      ('guardMove','$.**.kind ? (@ == "linksAgree")'),
      -- PAPERS-LINKED-1: what stands on linked records, printed.
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "linkedTable")'),
      ('addDocumentTemplateRevision','$.**.kind ? (@ == "worked")'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")'),
      -- PARTS-BY-SECTION-1: an action that waits for the record a line stands on.
      ('guardMove','$.**.throughLines')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;

DO $$ DECLARE f regprocedure; BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='north_star_internal' AND (p.proname LIKE 'line\_cost\_%' OR p.proname='stock_cost_taken_keep') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,north_star_runtime,north_star_module_runtime',f); END LOOP; END $$;
-- Called by the writer of a line in its own transaction, and beside a record's profit and loss.
GRANT EXECUTE ON FUNCTION north_star_internal.line_cost_place(uuid,text,uuid),north_star_internal.line_cost_only(uuid,text,uuid,uuid,uuid),north_star_internal.line_cost_move(uuid,text,uuid),
  north_star_internal.line_cost_stray(uuid,text,uuid),north_star_internal.line_cost_read(uuid,text,uuid,uuid) TO north_star_module_runtime;
