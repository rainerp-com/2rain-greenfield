-- STANDING-YES-1, slice 3: goods that move, slips and drafts of bills by a standing yes
-- (docs/execution/packets/STANDING-YES-1-kernel.md). Three things change in what stood before, each at one
-- place of its text: who answers for a stock document that nobody pressed, which rights count under such a yes,
-- and that a movement of stock says in which transaction it was written. A person's posting takes the same way
-- as before and leaves the same rows.
-- What 0498 says of a yes learns of goods, slips and drafts here, each at one place of its text; that file stays as it is.

-- What goods and drafts are counted by beside the number: the name of a unit may be an ID, and what moves goods has a
-- day of its own. `word`: the one that keeps acts of this kind closed in a signed-in store.
ALTER TABLE platform.standing_yes_terms DROP CONSTRAINT standing_yes_terms_unit_check,
  ADD CONSTRAINT standing_yes_terms_unit_check CHECK (length(unit) BETWEEN 1 AND 200),
  ADD COLUMN days_back smallint NOT NULL DEFAULT 0 CHECK (days_back BETWEEN 0 AND 366),
  ADD COLUMN word text NOT NULL DEFAULT 'aloneRecords' CHECK (word IN ('aloneRecords','aloneStock')),
  -- Where the figure stands that is counted, its type and its field: told only to who reads that.
  ADD COLUMN counted_type text, ADD COLUMN counted_field text;
ALTER TABLE platform.standing_yes_terms ALTER COLUMN word DROP DEFAULT;
-- A yes can also have ended because its act is gone.
ALTER TABLE platform.standing_authorities DROP CONSTRAINT standing_authorities_stop_reason_check,
  ADD CONSTRAINT standing_authorities_stop_reason_check CHECK (stop_reason IN ('owner','replaced','account','seat','company','right','act'));

-- What the act leaves behind and is no change of its record: the type, and the link by which that names the record
-- it was made from. Of a move, a document of goods or the draft of a bill the record itself says it.
CREATE FUNCTION north_star_internal.standing_act_leaves(design jsonb, act text) RETURNS TABLE (type text, back text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN x.makes#>>'{target,kind}'='create' THEN x.makes#>>'{target,entityId}' ELSE r#>>'{sourceEntity,targetId}' END,
      CASE WHEN x.makes#>>'{target,kind}'='create' THEN x.makes#>>'{target,backLinkRelationId}' ELSE r->>'relationId' END
    FROM north_star_internal.standing_act_of(design,act) x LEFT JOIN LATERAL north_star_internal.standing_rows(design,'relations') r ON r->>'relationId'=x.o#>>'{lineStock,slip,host}'
   WHERE x.makes#>>'{target,kind}'='create' OR r IS NOT NULL $$;
-- Of which kind an act is, by its operation and its button: what counts it, and which word opens it. Null: no
-- kind that a standing yes is there for.
CREATE FUNCTION north_star_internal.standing_yes_kind(o jsonb, makes jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE o#>>'{effect,kind}' WHEN 'transitionStateEffect' THEN 'record' WHEN 'updateRecordEffect' THEN 'record'
    WHEN 'registeredCapabilityEffect' THEN CASE
      WHEN o#>>'{effect,capability,targetId}'='northstar.docgen:capability.generate' THEN CASE makes#>>'{target,kind}' WHEN 'create' THEN 'record' WHEN 'bill' THEN 'bill' END
      -- What an operation says of itself, whichever part of the application does it.
      WHEN o ? 'lineStock' THEN 'slip'
      -- A document that brings goods in, sends them back or takes them out. Finished goods, a count and a
      -- correction are a person's.
      WHEN o#>>'{documentPosting,effect}' IN ('issue','receive','sendBack','takeBack')
        AND NOT o#>'{documentPosting}' ? 'gathers' AND NOT o ? 'stockBinding' THEN 'goods' END END $$;
-- Where the lines of a document of this type keep what they come to: their type and the field.
CREATE FUNCTION north_star_internal.standing_bill_lines(design jsonb, document text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object('type',r#>>'{sourceEntity,targetId}','field',i#>>'{lines,amountFieldId}','currency',i->>'currencyFieldId')
    FROM north_star_internal.standing_rows(design,'openItems') i JOIN LATERAL north_star_internal.standing_rows(design,'relations') r ON r->>'relationId'=i#>>'{lines,relationId}'
   WHERE i->>'entityId'=document AND i#>>'{lines,amountFieldId}' IS NOT NULL LIMIT 1 $$;
-- Every type of which an act makes records: what it leaves behind, the lines of a slip, a draft of a bill and its lines.
CREATE FUNCTION north_star_internal.standing_act_makes(design jsonb, act text) RETURNS SETOF text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.type FROM north_star_internal.standing_act_leaves(design,act) l WHERE l.type IS NOT NULL
  UNION SELECT r#>>'{sourceEntity,targetId}' FROM north_star_internal.standing_act_of(design,act) x JOIN LATERAL north_star_internal.standing_rows(design,'relations') r ON r->>'relationId'=x.o#>>'{lineStock,slip,hostLine}'
  UNION SELECT m FROM north_star_internal.standing_act_of(design,act) x, LATERAL unnest(ARRAY[x.makes#>>'{target,documentEntityId}',north_star_internal.standing_bill_lines(design,x.makes#>>'{target,documentEntityId}')->>'type']) m WHERE m IS NOT NULL $$;
-- Where the figure stands by which an act is counted: the field of its record, the amount of a line it bills, the
-- quantity of a line that moves goods.
CREATE FUNCTION north_star_internal.standing_counted_in(design jsonb, act text, type text, y platform.standing_yes_terms) RETURNS TABLE (on_type text, by_field text)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE y.measure WHEN 'field' THEN coalesce(x.makes#>>'{target,entityId}',standing_counted_in.type) WHEN 'total' THEN b->>'type'
      WHEN 'quantity' THEN coalesce(x.o#>>'{documentPosting,lines,entity}',(SELECT r#>>'{sourceEntity,targetId}' FROM north_star_internal.standing_rows(design,'relations') r WHERE r->>'relationId'=x.o#>>'{documentPosting,lines,relation}' LIMIT 1)) END,
    CASE y.measure WHEN 'field' THEN y.measure_field WHEN 'total' THEN b->>'field' WHEN 'quantity' THEN coalesce(x.o#>>'{documentPosting,lines,quantity}',x.o#>>'{documentPosting,roles,quantity}') END
    FROM north_star_internal.standing_act_of(design,act) x, LATERAL (SELECT north_star_internal.standing_bill_lines(design,x.makes#>>'{target,documentEntityId}') AS b) b $$;
-- What an owner has to know of such an act before they sign, on the form and on the page of the signature alike.
CREATE FUNCTION north_star_internal.standing_yes_beside(design jsonb, act text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE north_star_internal.standing_yes_kind(x.o,x.makes)
      WHEN 'goods' THEN '“Undo” does not reverse this. Where your design has a return for it, that does; otherwise correct the stock.'||CASE WHEN x.o#>>'{documentPosting,effect}' IN ('receive','takeBack') THEN ' What comes in may be held at once for a record that waits for it.' ELSE '' END
      WHEN 'slip' THEN '“Undo” does not throw a slip away; that is done on its own page.'
      WHEN 'bill' THEN 'What is counted is before tax. “Undo” does not empty a draft; its lines are removed on its own page.' END
    FROM north_star_internal.standing_act_of(design,act) x $$;
-- The units that the goods of this business are counted in.
CREATE FUNCTION north_star_internal.standing_yes_units() RETURNS text[]
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id(); x record; said text[]; BEGIN
  SELECT i->>'physicalTableName' AS place,k->>'physicalName' AS col INTO x FROM platform.active_release_pointers p,
      LATERAL jsonb_array_elements(north_star_internal.workflow_release_projection(t,e,p.release_id,'storage-target')->'entities') i, jsonb_array_elements(i->'columns') k
    WHERE (p.tenant_id,p.environment_id)=(t,e) AND k->>'canonicalFieldId' LIKE '%:field.item\_base\_unit' LIMIT 1;
  IF x.col IS NULL OR x.place IS NULL THEN RETURN '{}'; END IF;
  EXECUTE format('SELECT array_agg(u.unit) FROM (SELECT DISTINCT %1$I::text AS unit FROM north_star_module.%2$I WHERE tenant_id=$1 AND environment_id=$2 AND %1$I IS NOT NULL ORDER BY 1 LIMIT 200) u',x.col,x.place) INTO said USING t,e;
  RETURN coalesce(said,'{}'); END $$;
CREATE FUNCTION north_star_internal.standing_yes_word(kind text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT CASE kind WHEN 'record' THEN 'aloneRecords' ELSE 'aloneStock' END $$;
-- A figure as a person reads it: money in its currency, a quantity in its unit; bare: beside one that says it.
CREATE FUNCTION north_star_internal.standing_yes_said(n bigint, y platform.standing_yes_terms, bare boolean DEFAULT false) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE y.measure WHEN 'quantity' THEN trim_scale(round(n/(10::numeric^y.unit_scale),y.unit_scale))::text||CASE WHEN bare THEN '' ELSE ' '||coalesce(y.words->>'unit',y.unit) END
    ELSE CASE WHEN bare THEN to_char(n/100.0,'FM999999999999990.00') ELSE concat_ws(' ',y.currency,to_char(n/100.0,'FM999999999999990.00')) END END $$;
CREATE FUNCTION north_star_internal.standing_yes_shown(n bigint, y platform.standing_yes_terms) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE y.measure WHEN 'quantity' THEN north_star_internal.standing_yes_said(n,y) ELSE north_star_internal.standing_yes_money(n,y.currency) END $$;

-- The places of 0498 that change, each found once or nothing is installed.
DO $do$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    ($x$north_star_internal.code_open(text)$x$, $x$'aloneRecords' THEN NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')$x$,
      $x$'aloneRecords' THEN NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
    -- Goods that move, slips, and drafts of bills; it never opens before the records.
    WHEN 'aloneStock' THEN NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')$x$),
    ($x$north_star_internal.standing_act_of(jsonb,text)$x$, $x$x#>>'{effect,entity,targetId}',mv.type,g.g->>'sourceEntityId'$x$,
      $x$x#>>'{lineStock,host,entity}',x#>>'{documentPosting,header,entity}',x#>>'{effect,entity,targetId}',mv.type,g.g->>'sourceEntityId',(SELECT q#>>'{sourceEntity,targetId}' FROM north_star_internal.standing_rows(design,'queries') q WHERE q->>'queryId'=x#>>'{readBack,targetId}' LIMIT 1)$x$),
    ($x$north_star_internal.standing_act_parts(jsonb,text,text[])$x$, $x$makes#>>'{target,entityId}','made' FROM it$x$,
      $x$o#>>'{documentPosting,state,to}','into' FROM it UNION SELECT o#>>'{documentPosting,state,from}','out' FROM it WHERE o#>>'{documentPosting,state,from}'<>o#>>'{documentPosting,state,to}'
    UNION SELECT north_star_internal.standing_act_makes(design,act),'made'$x$),
    ($x$north_star_internal.standing_act_parts(jsonb,text,text[])$x$, $x$'{initialState,targetId}','into' FROM it, north_star_internal.standing_rows(design,'stateMachines') m WHERE m#>>'{entity,targetId}'=it.makes#>>'{target,entityId}'$x$,
      $x$'{initialState,targetId}','into' FROM north_star_internal.standing_act_makes(design,act) made(type), north_star_internal.standing_rows(design,'stateMachines') m WHERE m#>>'{entity,targetId}'=made.type$x$),
    ($x$north_star_internal.standing_act_parts(jsonb,text,text[])$x$, $x$fromStateId}')::text$x$,
      $x$fromStateId}')::text
      -- Whose slip an act issues, and what it is put back or sent back from, is no more than its name.
      WHEN r.part='operations' AND i.how='act' THEN (r.x#-'{lineStock,slip,issueOperation}'#-'{documentPosting,issueOperation}'#-'{documentPosting,receiveOperation}'#-'{documentPosting,sendBackOperation}')::text$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$made text; on_type text; also text; BEGIN$x$,
      $x$made text[]; on_type text; family text; also text; BEGIN$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$x.makes#>>'{target,entityId}' INTO$x$,
      $x$ARRAY(SELECT north_star_internal.standing_act_makes(design,act)) INTO$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$unnest(ARRAY[type,made]) named
$x$, $x$unnest(type||made) named
$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$unnest(ARRAY[type,made]) named WHERE$x$, $x$unnest(type||made) named WHERE$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$made IN (g->>'sourceEntityId',g#>>'{target,entityId}')$x$, $x$made && ARRAY[g->>'sourceEntityId',g#>>'{target,entityId}']$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$Only a move, a change of a record or a button that makes one record: nothing is taken away, sent or booked.
  IF kind NOT IN ('transitionStateEffect','updateRecordEffect','registeredCapabilityEffect') OR (kind='transitionStateEffect') IS DISTINCT FROM (move IS NOT NULL) OR (kind='registeredCapabilityEffect') IS DISTINCT FROM (makes IS NOT NULL)
   $x$,
      $x$A move, a change of a record, a button that makes one record, a slip or the draft of a bill, or a document
  -- that moves goods: nothing is taken away or sent, and nothing is booked but what goods cost.
  family := north_star_internal.standing_yes_kind(o,makes);
  IF family IS NULL OR (kind='transitionStateEffect') IS DISTINCT FROM (move IS NOT NULL)$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$IF o-'{confirmation,effect,generationTarget,kind,label,lifecycle,module,operationId,permission,precondition,readBack,schemaVersion,tier}'::text[]<>'{}' OR (o->'effect')-'{kind,schemaVersion}'::text[]-(CASE kind WHEN 'transitionStateEffect' THEN 'transition' WHEN 'updateRecordEffect' THEN 'entity' ELSE 'capability'$x$,
      $x$-- A document that moves goods says how it posts, and a slip whose lines it takes; nothing else is harmless.
  IF o-'{confirmation,effect,generationTarget,kind,label,lifecycle,module,operationId,permission,precondition,readBack,schemaVersion,tier}'::text[]-(CASE family WHEN 'goods' THEN 'documentPosting' WHEN 'slip' THEN 'lineStock' ELSE '' END)<>'{}' OR (o->'effect')-'{kind,schemaVersion}'::text[]-(CASE kind WHEN 'transitionStateEffect' THEN 'transition' WHEN 'updateRecordEffect' THEN 'entity' ELSE 'capability' END)
      -- A slip names the moves of its own document, by which it becomes ready or is thrown away.
      -(CASE family WHEN 'slip' THEN 'transitions' ELSE ''$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$THEN RETURN 'it books, sends or moves something beside the record'; END IF;$x$,
      $x$THEN RETURN 'it books, sends or moves something beside the record'; END IF;
  -- Inside of what a document of goods and a bill say of themselves the same holds: only these words are harmless.
  IF family='goods' AND (o->'documentPosting')-'{bindingVersion,costObjectLink,costing,effect,engine,header,lines,options,receiveOperation,roles,sendBackOperation,state}'::text[]<>'{}'
    THEN RETURN 'it does more with goods than bring them in or take them out'; END IF;
  -- Nor what takes finished goods back, however often it went to and fro.
  IF family='goods' AND EXISTS (WITH RECURSIVE undone(posting,depth) AS (SELECT o->'documentPosting',0 UNION ALL SELECT x->'documentPosting',u.depth+1 FROM undone u, north_star_internal.standing_rows(design,'operations') x
        WHERE u.depth<4 AND x->>'operationId' IN (u.posting->>'receiveOperation',u.posting->>'sendBackOperation')) SELECT FROM undone u WHERE u.posting ? 'gathers')
    THEN RETURN 'finished goods, and what takes them back, are a person’s'; END IF;
  IF family='slip' AND ((o->'lineStock')-'{bindingVersion,noun,host,slip,return}'::text[]<>'{}' OR (o#>'{lineStock,slip}')-'{issueOperation,host,hostLine}'::text[]<>'{}'
      OR (o#>'{lineStock,host}')-'{entity,lineEntity,lines,item,quantity,limitPerSlip,unit,location,reopenMoves,hold,takeIn,beforeApproval,orderedOn,linesFollow,itemLater,costPlan,costFor,sets}'::text[]<>'{}')
    THEN RETURN 'it does more than make a slip for what is needed'; END IF;
  IF family='bill' AND ((makes->'target')-'{kind,documentEntityId,counterpartyRelationId,currency,lines,earned,fenceFieldIds,holdStateIds,draftNameFieldId}'::text[]<>'{}'
      OR (makes#>'{target,lines}')-'{kind,relationId,amountFieldId,role,taxCode,copy,words,lock,takeOperationId,priceFieldId,totalFieldId,describeFieldId,rate,rounding,detail,approvedStateIds}'::text[]<>'{}'
      OR coalesce(makes->'rules','{}')-'{marks,difference,workedOut}'::text[]<>'{}') THEN RETURN 'it does more than put the lines of one record on one draft'; END IF;$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$makes IS NOT NULL AND (o#>>'{effect,capability,targetId}' IS DISTINCT FROM 'northstar.docgen:capability.generate' OR makes#>>'{target,kind}' IS DISTINCT FROM 'create'
      OR makes#>>'{target,repeat}' IS DISTINCT FROM 'once') THEN RETURN 'an act of this kind is always a person’s'; END IF;
  IF (makes->'target')-'{kind,entityId,backLinkRelationId,stampFieldIds,header,repeat}'::text[]<>'{}' THEN RETURN 'it also makes lines, and nothing counts those yet'; END IF;
  IF makes-'{gateStateIds$x$,
      $x$makes#>>'{target,kind}'='create' AND makes#>>'{target,repeat}' IS DISTINCT FROM 'once' THEN RETURN 'an act of this kind is always a person’s'; END IF;
  IF makes#>>'{target,kind}'='create' AND (makes->'target')-'{kind,entityId,backLinkRelationId,stampFieldIds,header,repeat}'::text[]<>'{}' THEN RETURN 'it also makes lines, and nothing counts those yet'; END IF;
  IF family='bill' AND north_star_internal.standing_bill_lines(design,makes#>>'{target,documentEntityId}') IS NULL THEN RETURN 'nothing says what its lines come to'; END IF;
  IF makes-(CASE family WHEN 'bill' THEN 'rules' ELSE '' END)-'{gateStateIds$x$),
    ($x$north_star_internal.standing_yes_never(jsonb,text,text,platform.standing_yes_terms)$x$, $x$no text := north_star_internal.standing_act_never(design$x$,
      $x$family text; no text := north_star_internal.standing_act_never(design$x$),
    ($x$north_star_internal.standing_yes_never(jsonb,text,text,platform.standing_yes_terms)$x$, $x$IF y.measure NOT IN ('none','field') THEN RETURN 'nothing counts that yet'$x$,
      $x$-- What counts it follows from what it is: goods by their quantity, a draft by the lines it makes.
  family := north_star_internal.standing_yes_kind(o,makes);
  IF y.measure IS DISTINCT FROM (CASE family WHEN 'goods' THEN 'quantity' WHEN 'bill' THEN 'total' WHEN 'slip' THEN 'none' ELSE CASE WHEN y.measure='field' THEN 'field' ELSE 'none' END END)
    THEN RETURN 'it is counted by '||CASE family WHEN 'goods' THEN 'its quantity' WHEN 'bill' THEN 'what it bills' ELSE 'its number a day' END$x$),
    ($x$north_star_internal.standing_work_leased(platform.standing_authorities,text,uuid,boolean)$x$, $x$platform.standing_yes_asks$x$,
      $x$platform.standing_yes_terms y WHERE (y.tenant_id,y.environment_id,y.authority_id)=(a.tenant_id,a.environment_id,a.authority_id)
      AND north_star_internal.code_open(y.word)) AND EXISTS (SELECT FROM platform.standing_yes_asks$x$),
    ($x$north_star_internal.standing_ask_guard()$x$, $x$`auditFieldId`).$x$,
      $x$`auditFieldId`), and what an engine says of its own work by a word that is no field.$x$),
    ($x$north_star_internal.standing_ask_guard()$x$, $x$NOT EXISTS (SELECT FROM jsonb_array_elements(q.pairs) x,$x$,
      $x$c->>'fieldId' ~ '\.(field|relation|derived_state_field)\.|^field\.|^(recordLifecycle|legalEntityId)$' AND NOT EXISTS (SELECT FROM jsonb_array_elements(q.pairs) x,$x$),
    ($x$north_star_internal.standing_act_writes(jsonb,text)$x$, $x$x.makes->'target' AS target,coalesce(x.makes#>>'{target,entityId}',x.on_type) AS left_on FROM north_star_internal.standing_act_of(design,act) x),
  said AS MATERIALIZED (SELECT concat_ws(' ',CASE WHEN it.move IS NOT NULL THEN (m->'stateField')::text||coalesce(it.move->'argumentFields','[]')::text END,CASE WHEN it.target IS NOT NULL THEN (it.target||jsonb_build_object('stage',m->'stateField'))::text END)$x$,
      $x$jsonb_build_array(x.makes->'target',x.o->'documentPosting',x.o->'lineStock') AS target,l.type IS NOT NULL AS makes,coalesce(l.type,x.on_type) AS left_on,x.move IS NULL AND x.o#>>'{effect,kind}'<>'updateRecordEffect' AS engine
      FROM north_star_internal.standing_act_of(design,act) x LEFT JOIN north_star_internal.standing_act_leaves(design,act) l ON true),
  said AS MATERIALIZED (SELECT CASE WHEN it.engine THEN it.target::text ELSE coalesce(it.move->'argumentFields','[]')::text END||' '||CASE WHEN it.engine OR it.move IS NOT NULL THEN coalesce((m->'stateField')::text,'') ELSE '' END$x$),
    ($x$north_star_internal.standing_act_writes(jsonb,text)$x$, $x$it.target IS NOT NULL
      UNION ALL SELECT unnest('{recordLifecycle,legalEntityId}'::text[]),true WHERE it.target IS NOT NULL$x$,
      $x$it.makes
      UNION ALL SELECT unnest('{recordLifecycle,legalEntityId}'::text[]),true WHERE it.makes$x$),
    ($x$north_star_internal.standing_yes_its_own(platform.workflow_proposals)$x$, $x$x.makes#>>'{target,backLinkRelationId}' INTO back FROM north_star_internal.standing_act_of(north_star_internal.standing_design(p.tenant_id$x$,
      $x$x.back INTO back FROM north_star_internal.standing_act_leaves(north_star_internal.standing_design(p.tenant_id$x$),
    ($x$north_star_internal.standing_yes_figure(platform.workflow_proposals,platform.standing_yes_terms)$x$, $x$bigint; BEGIN$x$,
      $x$numeric; bill jsonb; unit text; others integer; elsewhere integer;
  day date := north_star_internal.standing_yes_day(p.tenant_id,p.environment_id,p.company_id); BEGIN$x$),
    ($x$north_star_internal.standing_yes_figure(platform.workflow_proposals,platform.standing_yes_terms)$x$, $x$RETURN 0; END IF;$x$,
      $x$RETURN 0; END IF;
  IF y.measure='quantity' THEN
    -- Every piece of stock that this very transaction moved, each by its size, whichever way it went.
    SELECT sum(abs(m.quantity_delta)),string_agg(DISTINCT m.base_unit_id,', ') FILTER (WHERE m.base_unit_id<>y.unit),
        -- Both days as the company's own calendar has them.
        count(*) FILTER (WHERE m.company_id<>p.company_id OR coalesce(north_star_internal.business_day_of(cal.time_zone,cal.business_day_boundary,m.effective_at) NOT BETWEEN day-y.days_back AND day,true))
      INTO amount,unit,elsewhere FROM platform.inventory_movement_facts m LEFT JOIN LATERAL north_star_internal.business_calendar_at(p.tenant_id,p.environment_id,p.company_id,m.effective_at) cal ON true WHERE (m.tenant_id,m.environment_id,m.written_xact)=(p.tenant_id,p.environment_id,pg_current_xact_id());
    IF unit IS NOT NULL THEN RAISE EXCEPTION 'standingYes.otherUnit' USING DETAIL = 'in '||unit||', and the standing yes is for '||y.unit; END IF;
    IF elsewhere>0 THEN RAISE EXCEPTION 'standingYes.otherDay'; END IF;
    amount := amount*(10::numeric^y.unit_scale);
    IF amount IS NULL OR amount<>trunc(amount) OR amount>9000000000000000 THEN RAISE EXCEPTION 'standingYes.noFigure'; END IF;
    RETURN amount::bigint; END IF;
  IF y.measure='total' THEN
    -- The draft of a bill: the lines that this very transaction made, also where the draft was there before.
    SELECT north_star_internal.standing_bill_lines(q.d,x.makes#>>'{target,documentEntityId}') INTO bill
      FROM (SELECT north_star_internal.standing_design(p.tenant_id,p.environment_id) AS d) q, LATERAL north_star_internal.standing_act_of(q.d,p.act) x;
    IF bill IS NULL THEN RAISE EXCEPTION 'standingYes.notMeasured'; END IF;
    -- By the act's own invocation: what it supplied to a draft, each line once, and in no other currency.
    SELECT sum(v.said::numeric),count(*) FILTER (WHERE NOT pg_input_is_valid(coalesce(v.said,'-'),'numeric') OR v.said::numeric<0),count(*) FILTER (WHERE l.currency IS DISTINCT FROM y.currency)
      INTO amount,others,elsewhere FROM platform.trust_business_change_documents c
      JOIN platform.open_item_supplied_lines l ON (l.tenant_id,l.environment_id,l.invocation_id)=(c.tenant_id,c.environment_id,c.invocation_id),
        LATERAL (SELECT north_star_internal.standing_record_value(p.tenant_id,p.environment_id,bill->>'type',l.line_id,bill->>'field') AS said) v
     WHERE (c.tenant_id,c.environment_id,c.change_document_id)=(p.tenant_id,p.environment_id,p.change_document_id);
    IF elsewhere>0 THEN RAISE EXCEPTION 'standingYes.otherCurrency'; END IF;
    IF others>0 THEN RAISE EXCEPTION 'standingYes.belowZero'; END IF;
    -- A line of such a document that this transaction made and nothing says it supplied is not its own.
    IF EXISTS (SELECT FROM platform.record_creation_occurrences o WHERE (o.tenant_id,o.environment_id,o.writer_xid,o.record_type,o.kind)=(p.tenant_id,p.environment_id,pg_current_xact_id(),bill->>'type','created')
        AND NOT EXISTS (SELECT FROM platform.trust_business_change_documents c JOIN platform.open_item_supplied_lines l ON (l.tenant_id,l.environment_id,l.invocation_id)=(c.tenant_id,c.environment_id,c.invocation_id)
          WHERE (c.tenant_id,c.environment_id,c.change_document_id,l.line_id)=(p.tenant_id,p.environment_id,p.change_document_id,o.record_id))) THEN RAISE EXCEPTION 'standing.otherRecord'; END IF;
    amount := amount*100;
    IF amount IS NULL OR amount<>trunc(amount) OR amount>9000000000000000 THEN RAISE EXCEPTION 'standingYes.noFigure'; END IF;
    RETURN amount::bigint; END IF;$x$),
    ($x$platform.standing_yes_prepare(uuid,text,text,text,jsonb,jsonb,text)$x$, $x$writes text;$x$,
      $x$k jsonb; writes text;$x$),
    ($x$platform.standing_yes_prepare(uuid,text,text,text,jsonb,jsonb,text)$x$, $x$x.writes INTO o,writes FROM north_star_internal.standing_act_of(design,standing_yes_prepare.act) x;
  y := jsonb_populate_record(NULL::platform.standing_yes_terms,jsonb_build_object('fields','[]'::jsonb,'full_day','person','waiting','person','fixed','{}'::jsonb)
    ||terms-'{tenant_id,environment_id,company_id,authority_id,program_digest,act_contract,act_line$x$,
      $x$x.writes,x.makes INTO o,writes,k FROM north_star_internal.standing_act_of(design,standing_yes_prepare.act) x;
  y := jsonb_populate_record(NULL::platform.standing_yes_terms,jsonb_build_object('fields','[]'::jsonb,'days_back',0,'full_day','person','waiting','person','fixed','{}'::jsonb)
    ||terms-'{tenant_id,environment_id,company_id,authority_id,program_digest,act_contract,act_line,word,counted_type,counted_field$x$),
    ($x$platform.standing_yes_prepare(uuid,text,text,text,jsonb,jsonb,text)$x$, $x$'standingYes.notPrepared'; END IF;$x$,
      $x$'standingYes.notPrepared'; END IF;
  -- What is listed without an act is a read: one of the design's own, or one of the three gates of every request.
  IF jsonb_typeof(listed)='array' AND EXISTS (SELECT FROM jsonb_array_elements(listed) x WHERE jsonb_typeof(x)='object' AND x->>'operation' IS NULL
      AND (x->>'permission',x->>'resource') NOT IN (('northstar.runtime:permission.semantic-query-boundary','northstar.runtime:gateway.semantic-query'),
        ('northstar.runtime:permission.semantic-operation-boundary','northstar.runtime:gateway.semantic-operation'),('northstar.runtime:permission.legal-entity-read-scope','northstar.runtime:scope.legal-entity'))
      AND NOT EXISTS (SELECT FROM north_star_internal.standing_rows(design,'permissions') r WHERE (r->>'permissionId',r#>>'{resource,targetId}',r->>'action')=(x->>'permission',x->>'resource','read')))
    THEN RAISE EXCEPTION 'standing.listInvalid'; END IF;
  -- Goods are reviewed with what they cost and where they are kept: those reads belong to the act.
  IF north_star_internal.standing_yes_kind(o,k)='goods' AND jsonb_typeof(listed)='array' THEN
    listed := listed||coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('operation',NULL,'permission',n.permission,'resource',n.resource)) FROM platform.active_release_pointers x, LATERAL (
        SELECT need->>'permissionId' AS permission,need->>'resourceId' AS resource FROM jsonb_array_elements(north_star_internal.inventory_stock_operations(t,e,x.release_id)) v, jsonb_array_elements(v->'reads') need
          WHERE v->>'operationId'=standing_yes_prepare.act UNION SELECT c.permission,c.resource FROM north_star_internal.stock_cost_query_reads(x.release_id) c) n
      WHERE (x.tenant_id,x.environment_id)=(t,e) AND n.permission IS NOT NULL AND n.resource IS NOT NULL),'[]'); END IF;$x$),
    ($x$platform.standing_yes_prepare(uuid,text,text,text,jsonb,jsonb,text)$x$, $x$y.act_line := line;$x$,
      $x$y.act_line := line;
  y.word := north_star_internal.standing_yes_word(north_star_internal.standing_yes_kind(o,k));
  IF NOT north_star_internal.code_open(y.word) THEN RAISE EXCEPTION 'standingYes.closed'; END IF;
  SELECT k.on_type,k.by_field INTO y.counted_type,y.counted_field FROM north_star_internal.standing_counted_in(design,standing_yes_prepare.act,type,y) k;
  IF y.measure<>'none' AND num_nonnulls(y.counted_type,y.counted_field)<2 THEN RAISE EXCEPTION 'standing.unavailable'; END IF;$x$),
    ($x$north_star_internal.standing_yes_limits(platform.standing_yes_terms)$x$, $x$north_star_internal.standing_yes_money(y.most_one,y.currency)||' each, '||north_star_internal.standing_yes_money(y.most_day,y.currency$x$,
      $x$north_star_internal.standing_yes_shown(y.most_one,y)||' each, '||north_star_internal.standing_yes_shown(y.most_day,y$x$),
    ($x$north_star_internal.standing_yes_terms_of(uuid,uuid,uuid,uuid,text,text,uuid)$x$, $x$y.act_contract$x$,
      $x$y.act_contract
    OR NOT north_star_internal.code_open(y.word)$x$),
    ($x$north_star_internal.standing_yes_terms_of(uuid,uuid,uuid,uuid,text,text,uuid)$x$, $x$later.' ELSE 'By the amount “'||(y.words->>'amount')||'” as it stands on the record, never by what the program says. Where it is changed, the greater of before and after counts.'$x$,
      $x$later.'
      WHEN 'quantity' THEN 'By the quantity of every piece of stock it moves, in or out. What the goods cost is booked with them as today, and only the quantity is counted.'
      WHEN 'total' THEN 'By what the lines that it makes come to, before tax, never by what the program says.'
      ELSE 'By the amount “'||(y.words->>'amount')||'” as it stands on the record, never by what the program says. Where it is changed, the greater of before and after counts.' END,
    'dated',CASE WHEN y.measure<>'quantity' THEN NULL WHEN y.days_back>0 THEN 'Today, or up to '||y.days_back::text||' days back.' ELSE 'Today only.'$x$),
    ($x$north_star_internal.standing_yes_terms_of(uuid,uuid,uuid,uuid,text,text,uuid)$x$, $x$'goodToKnow',$x$, $x$'goodToKnow',coalesce(north_star_internal.standing_yes_beside(design,a.act)||' ','')||$x$),
    ($x$platform.standing_yes_claim()$x$, $x$a.authority_id);$x$,
      $x$a.authority_id);
    CONTINUE WHEN NOT north_star_internal.code_open(y.word);$x$),
    ($x$platform.standing_yes_take(uuid,text,text)$x$, $x$x.makes#>>'{target,entityId}',x.writes INTO made,writes$x$,
      $x$x.writes,(SELECT l.type FROM north_star_internal.standing_act_leaves(design,a.act) l) INTO writes,made$x$),
    ($x$platform.standing_yes_count(uuid)$x$, $x$
  said CONSTANT text := 'FM999999999999990.00';$x$,
      $x$$x$),
    ($x$platform.standing_yes_count(uuid)$x$, $x$concat_ws(' ',y.currency,to_char(money/100.0,said))||' is above '||to_char(y.most_one/100.0,said$x$,
      $x$north_star_internal.standing_yes_said(money,y)||' is above '||north_star_internal.standing_yes_said(y.most_one,y,true$x$),
    ($x$platform.standing_yes_count(uuid)$x$, $x$concat_ws(' ',y.currency,to_char(total/100.0,said))||' that day would be above '||to_char(y.most_day/100.0,said$x$,
      $x$north_star_internal.standing_yes_said(total,y)||' that day would be above '||north_star_internal.standing_yes_said(y.most_day,y,true$x$),
    ($x$north_star_internal.standing_yes_list(uuid)$x$, $x$north_star_internal.standing_yes_money((SELECT coalesce(max(x.sum),0)::bigint FROM platform.standing_yes_sums x WHERE (x.tenant_id,x.environment_id,x.company_id,x.asker,x.act,x.record_type,x.day,x.counted_in)
        =(a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type,d.today,y.measure||' '||coalesce(y.currency,y.unit,y.measure_field))),y.currency$x$,
      $x$north_star_internal.standing_yes_shown((SELECT coalesce(max(x.sum),0)::bigint FROM platform.standing_yes_sums x WHERE (x.tenant_id,x.environment_id,x.company_id,x.asker,x.act,x.record_type,x.day,x.counted_in)
        =(a.tenant_id,a.environment_id,a.company_id,a.asker,a.act,a.record_type,d.today,y.measure||' '||coalesce(y.currency,y.unit,y.measure_field))),y$x$),
    ($x$north_star_internal.standing_yes_list(uuid)$x$, $x$CASE t.stands WHEN 'act' THEN$x$, $x$CASE WHEN t.stop_reason='act' THEN 'the act is not there any more' WHEN t.stands='act' THEN$x$),
    ($x$platform.standing_yes_offer(uuid,jsonb)$x$, $x$'worksWith',f.works_with$x$,
      $x$'currency',(SELECT r#>>'{fieldType,currencyCode}' FROM north_star_internal.standing_rows(d.design,'fields') r WHERE r->>'fieldId'=f.id),'worksWith',f.works_with$x$),
    ($x$platform.standing_yes_offer(uuid,jsonb)$x$, $x$LATERAL (SELECT north_star_internal.standing_act_never(d.design,x->>'act',h.type) AS never OFFSET 0) n$x$,
      $x$LATERAL (SELECT (SELECT north_star_internal.standing_yes_kind(a.o,a.makes) FROM north_star_internal.standing_act_of(d.design,x->>'act') a) AS kind OFFSET 0) kinds,
      LATERAL (SELECT coalesce(north_star_internal.standing_act_never(d.design,x->>'act',h.type),
        CASE WHEN NOT north_star_internal.code_open(north_star_internal.standing_yes_word(kinds.kind)) THEN 'letting a program do this by itself is not open yet' END) AS never OFFSET 0) n$x$)
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'standing yes: % no longer says what is exchanged here: %', x.routine, x.was; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $do$;
-- Three that answer with more than they did. History and the list of what waits say of which type and field the
-- figure is, and the form what an owner has to know and in which units there are goods.
DO $do$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    ($x$platform.standing_yes_told(uuid[])$x$, $x$measure_field text)$x$, $x$counted_type text, counted_field text)$x$, $x$y.measure_field$x$, $x$y.counted_type,y.counted_field$x$),
    ($x$platform.standing_yes_why(uuid[])$x$, $x$counted_by text)$x$, $x$counted_type text, counted_field text)$x$, $x$y.measure_field$x$, $x$y.counted_type,y.counted_field$x$),
    ($x$platform.standing_yes_offer(uuid,jsonb)$x$, $x$fields jsonb)$x$, $x$fields jsonb, beside text, units text[])$x$, $x$ f WHERE f.closed IS NULL) END$x$,
      $x$ f WHERE f.closed IS NULL) END,CASE WHEN n.never IS NULL THEN north_star_internal.standing_yes_beside(d.design,x->>'act') END,CASE WHEN n.never IS NULL AND kinds.kind='goods' THEN north_star_internal.standing_yes_units() END$x$)
  ) AS v(routine, answers, now_answers, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) OR length(said) - length(replace(said, x.answers, '')) IS DISTINCT FROM length(x.answers) THEN
      RAISE EXCEPTION 'standing yes: % no longer answers what is exchanged here', x.routine; END IF;
    EXECUTE 'DROP FUNCTION '||x.routine;
    EXECUTE replace(replace(said, x.was, x.becomes), x.answers, x.now_answers);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC; GRANT EXECUTE ON FUNCTION %1$s TO north_star_runtime', x.routine); END LOOP; END $do$;
-- The operations of the yes go along, for the one proof of its use.
DROP FUNCTION platform.standing_yes_identity(uuid,uuid);
-- Worker: whom a leased proposal is answered as and for, read now; the same process enters with the pages'
-- login as that robot, and both logins ask the lease.
CREATE FUNCTION platform.standing_yes_identity(proposal uuid, token uuid) RETURNS TABLE (authority_id uuid, executor_principal_id uuid, executor text, holder_principal_id uuid, company_id uuid, work text, operations text[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE a platform.standing_authorities; BEGIN
  SELECT x.* INTO a FROM platform.standing_authorities x JOIN platform.standing_yes_asks q USING (tenant_id,environment_id,authority_id)
    WHERE (q.tenant_id,q.environment_id,q.proposal_id,q.lease_token,q.state)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),proposal,token,'leased');
  a := north_star_internal.standing_open(a.authority_id,a.robot_principal_id,'ask:'||proposal::text,token,false);
  IF a.authority_id IS NULL THEN RETURN; END IF;
  RETURN QUERY SELECT a.authority_id,a.robot_principal_id,'robot',a.holder_principal_id,a.company_id,'ask:'||proposal::text,
    ARRAY(SELECT DISTINCT x->>'operation' FROM jsonb_array_elements(a.allowed) x WHERE x->>'operation' IS NOT NULL); END $$;

-- Which rows of the kernel this very transaction wrote. Never by xmin: that misses what is written under a savepoint.
ALTER TABLE platform.inventory_movement_facts ADD COLUMN written_xact xid8 NOT NULL DEFAULT pg_current_xact_id();
CREATE INDEX inventory_movement_facts_written ON platform.inventory_movement_facts (written_xact);
-- Empty, `human_id` means what it always meant: this person said yes. Filled, nobody did: the act stands on this
-- use of a standing yes, and `human_id` is the owner who answers for it.
ALTER TABLE platform.inventory_document_grants ADD COLUMN standing_ask uuid;
-- Under which lease a proposal was taken, for the check at the commit; the lease itself ends with the count.
ALTER TABLE platform.standing_yes_asks ADD COLUMN used_lease uuid;

-- The right, under a standing yes: in the signed list, for a read or for this very act, and the holder has it in
-- this company today. Nobody else gets anything from it.
CREATE FUNCTION north_star_internal.standing_may(company uuid, permission text, resource text, actor uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(current_setting('north_star.standing_work',true),'') LIKE 'ask:%' AND EXISTS (
    SELECT FROM north_star_internal.standing_open_here(false) a
      JOIN platform.standing_yes_asks q ON (q.tenant_id,q.environment_id,q.authority_id,q.proposal_id)
        =(a.tenant_id,a.environment_id,a.authority_id,north_star_internal.standing_ask_named(current_setting('north_star.standing_work',true)))
      CROSS JOIN jsonb_array_elements(a.allowed) x
     WHERE a.asker IS NOT NULL AND a.company_id=company AND a.robot_principal_id=coalesce(actor,a.robot_principal_id)
       AND (x->>'permission',x->>'resource')=(standing_may.permission,standing_may.resource)
       AND (x->>'operation' IS NULL OR x->>'operation'=a.act OR q.pairs @> jsonb_build_array(jsonb_build_object('operation',x->>'operation')))
       AND EXISTS (SELECT FROM north_star_internal.standing_live_grants(a.tenant_id,a.environment_id,a.holder_principal_id,company,standing_may.permission,standing_may.resource))) $$;
-- The same where some roles are left out: the holder has it by another one.
CREATE FUNCTION north_star_internal.standing_may_but(company uuid, permission text, resource text, actor uuid, excluded jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.standing_may(company,permission,resource,actor) AND EXISTS (SELECT FROM north_star_internal.standing_open_here(false) a,
      LATERAL north_star_internal.standing_live_grants(a.tenant_id,a.environment_id,a.holder_principal_id,standing_may_but.company,standing_may_but.permission,standing_may_but.resource) h
      WHERE NOT (coalesce(excluded,'[]') ? h.role_key)) $$;
-- The same for the pages' own questions, under such a lease.
CREATE FUNCTION platform.standing_ask_may(company uuid, permission text, resource text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ SELECT coalesce(north_star_internal.standing_may(company,permission,resource),false) $$;
-- The same for what asks only that somebody works in this company.
CREATE FUNCTION north_star_internal.standing_works_in(company uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(current_setting('north_star.standing_work',true),'') LIKE 'ask:%'
    AND EXISTS (SELECT FROM north_star_internal.standing_open_here(false) a WHERE a.asker IS NOT NULL AND a.company_id=company) $$;
-- The companies of whoever answers, and whether they hold a right in another one than that of the yes.
CREATE FUNCTION north_star_internal.standing_holds_in(company uuid, permission text, resource text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(current_setting('north_star.standing_work',true),'') LIKE 'ask:%' AND EXISTS (
    SELECT FROM north_star_internal.standing_open_here(false) a WHERE a.asker IS NOT NULL
      AND EXISTS (SELECT FROM north_star_internal.standing_live_grants(a.tenant_id,a.environment_id,a.holder_principal_id,company,standing_holds_in.permission,standing_holds_in.resource))) $$;
CREATE FUNCTION north_star_internal.standing_companies() RETURNS SETOF uuid
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT DISTINCT m.legal_entity_id FROM north_star_internal.standing_open_here(false) a
    JOIN platform.current_policy_memberships m ON (m.tenant_id,m.environment_id,m.principal_id)=(a.tenant_id,a.environment_id,a.holder_principal_id)
   WHERE coalesce(current_setting('north_star.standing_work',true),'') LIKE 'ask:%' AND a.asker IS NOT NULL
     AND m.revoked_at IS NULL AND m.legal_entity_id IS NOT NULL $$;

-- Who answers for an invocation, at the commit: whoever said yes for somebody else; else the person who did it;
-- else, and only for the use of a standing yes that this very transaction took, the owner who signed it, with the
-- lease of that use. That it was counted as well is asked by `standing_yes_kept`.
CREATE FUNCTION north_star_internal.invocation_answers(i platform.trust_action_invocations) RETURNS TABLE (person uuid, ask uuid)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(i.approving_human_id,CASE WHEN i.execution_principal_kind='HUMAN' THEN i.execution_principal_id END),NULL::uuid
   WHERE i.approving_human_id IS NOT NULL OR i.execution_principal_kind='HUMAN'
  UNION ALL
  SELECT a.holder_principal_id,q.used_lease FROM platform.standing_authorities a
    JOIN platform.standing_yes_asks q USING (tenant_id,environment_id,authority_id)
    JOIN platform.workflow_proposals p USING (tenant_id,environment_id,proposal_id)
   WHERE i.approving_human_id IS NULL AND i.execution_principal_kind='AUTOMATION'
     AND (a.tenant_id,a.environment_id,a.authority_id,a.robot_principal_id,a.holder_principal_id)=(i.tenant_id,i.environment_id,i.delegation_id,i.execution_principal_id,i.delegating_principal_id)
     AND a.asker IS NOT NULL AND p.taken_xid=pg_current_xact_id() AND q.used_lease IS NOT NULL
     AND q.pairs @> jsonb_build_array(jsonb_build_object('operation',i.action_id)) $$;

-- A grant names a robot in one case: under the lease that its own standing yes has now. It is read without a
-- lock: the grant is written on a connection of its own while the act may hold that row.
CREATE FUNCTION north_star_internal.standing_grant_of_an_ask() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF NOT EXISTS (SELECT FROM platform.standing_yes_asks q JOIN platform.standing_authorities a USING (tenant_id,environment_id,authority_id)
      WHERE (q.tenant_id,q.environment_id,q.lease_token,q.state)=(NEW.tenant_id,NEW.environment_id,NEW.standing_ask,'leased') AND q.lease_until>clock_timestamp()
        AND (a.robot_principal_id,a.holder_principal_id,a.state)=(NEW.principal_id,NEW.human_id,'live') AND a.asker IS NOT NULL
        AND a.company_id::text=coalesce(to_jsonb(NEW)->>'company_id',a.company_id::text)
        AND a.allowed @> jsonb_build_array(jsonb_build_object('operation',NEW.operation_id)))
    THEN RAISE EXCEPTION 'standing.notAPerson'; END IF;
  RETURN NEW; END $$;
DROP TRIGGER standing_never_a_person ON platform.inventory_document_grants;
CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id, human_id ON platform.inventory_document_grants
  FOR EACH ROW WHEN (NEW.standing_ask IS NULL) EXECUTE FUNCTION north_star_internal.standing_never_a_person('principal_id', 'human_id');
CREATE TRIGGER standing_grant_of_an_ask BEFORE INSERT ON platform.inventory_document_grants
  FOR EACH ROW WHEN (NEW.standing_ask IS NOT NULL) EXECUTE FUNCTION north_star_internal.standing_grant_of_an_ask();
CREATE FUNCTION platform.inventory_attest_document(g uuid,t uuid,e uuid,p uuid,h uuid,r uuid,f bigint,op text,c uuid,entity text,record uuid,
  revision bigint,digest text,ch text,image jsonb,ask uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO platform.inventory_document_grants(grant_id,tenant_id,environment_id,principal_id,human_id,release_id,fence,
    operation_id,company_id,source_entity_id,source_record_id,source_revision,line_digest,channel,reviewed,standing_ask)
    VALUES(g,t,e,p,h,r,f,op,c,entity,record,revision,digest,ch,image,ask) ON CONFLICT(grant_id) DO NOTHING $$;

DO $$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    -- `take` keeps under which lease it took the proposal.
    ('platform.standing_yes_take(uuid,text,text)', 'UPDATE platform.standing_yes_asks q SET stood=before,pairs=', 'UPDATE platform.standing_yes_asks q SET used_lease=q.lease_token,stood=before,pairs='),
    -- The one place at the commit of a stock document.
    ('north_star_internal.inventory_document_receipt()', 'AND i.channel=NEW.channel AND NEW.human_id=coalesce(i.approving_human_id,
      CASE WHEN i.execution_principal_kind=''HUMAN'' THEN i.execution_principal_id END)', 'AND i.channel=NEW.channel AND EXISTS (SELECT FROM north_star_internal.invocation_answers(i) w
      WHERE (w.person,w.ask) IS NOT DISTINCT FROM (NEW.human_id,NEW.standing_ask))'),
    -- The rights: each gets the one arm more, and no other word.
    ('north_star_internal.ledger_may(uuid,text,text)', 'SELECT company IS NOT NULL AND EXISTS (SELECT FROM platform.current_policy_memberships m', 'SELECT north_star_internal.standing_may(company,permission,resource) OR company IS NOT NULL AND EXISTS (SELECT FROM platform.current_policy_memberships m'),
    ('north_star_internal.stock_read_held(uuid,jsonb,text)', 'SELECT EXISTS (SELECT FROM platform.current_policy_memberships member', 'SELECT north_star_internal.standing_may(c,need->>''permissionId'',need->>''resourceId'') OR EXISTS (SELECT FROM platform.current_policy_memberships member'),
    ('north_star_internal.inventory_valued_route_reads(text,uuid,uuid)', 'jsonb_array_elements(route->''reads'') need WHERE NOT EXISTS (', 'jsonb_array_elements(route->''reads'') need WHERE NOT north_star_internal.standing_may(c,need->>''permissionId'',need->>''resourceId'') AND NOT EXISTS ('),
    ('platform.business_calendar_read(uuid)', 'IF company IS NULL OR NOT EXISTS (', 'IF company IS NULL OR NOT north_star_internal.standing_works_in(company) AND NOT EXISTS ('),
    ('north_star_internal.booking_require_permission(uuid,uuid,uuid,uuid,text,text,jsonb)', 'BEGIN
  IF NOT EXISTS (', 'BEGIN
  IF NOT north_star_internal.standing_may_but(company,permission,resource,actor,excluded_roles) AND NOT EXISTS ('),
    ('north_star_internal.time_holds(uuid,uuid,uuid,uuid,text,text,jsonb)', 'SELECT permission IS NOT NULL AND EXISTS (', 'SELECT permission IS NOT NULL AND north_star_internal.standing_may_but(company,permission,resource,actor,excluded_roles) OR permission IS NOT NULL AND EXISTS ('),
    ('platform.docgen_target_permitted(uuid,text,text)', 'SELECT EXISTS (', 'SELECT north_star_internal.standing_may(company,permission,resource) OR EXISTS ('),
    -- What things cost is asked in every company where somebody works: under a standing yes, where its owner does.
    ('north_star_internal.stock_cost_right(uuid,uuid)', 'AND m.revoked_at IS NULL AND m.legal_entity_id IS NOT NULL)', 'AND m.revoked_at IS NULL AND m.legal_entity_id IS NOT NULL
      UNION SELECT north_star_internal.standing_companies())'),
    ('north_star_internal.stock_cost_right(uuid,uuid)', 'NOT north_star_internal.ledger_may(o.id,n.permission,n.resource)', 'NOT (north_star_internal.ledger_may(o.id,n.permission,n.resource) OR o.id<>c AND north_star_internal.standing_holds_in(o.id,n.permission,n.resource))')
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'standing yes: % no longer asks what is exchanged here', x.routine; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace)
      AND (p.proname IN ('standing_act_leaves','standing_act_makes','standing_counted_in','standing_yes_beside','standing_yes_units','standing_yes_kind','standing_bill_lines','standing_yes_word','standing_yes_said','standing_yes_shown','standing_yes_identity','standing_may','standing_may_but','standing_ask_may','standing_works_in','standing_holds_in','standing_companies','invocation_answers','standing_grant_of_an_ask')
        OR p.proname='inventory_attest_document' AND p.pronargs=16) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC',fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.inventory_attest_document(uuid,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,text,uuid,bigint,text,text,jsonb,uuid) TO north_star_approval_issuer;
GRANT EXECUTE ON FUNCTION platform.standing_ask_may(uuid,text,text) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.standing_yes_identity(uuid,uuid) TO north_star_workflow_worker;

INSERT INTO north_star_internal.erasing_columns (schema_name,table_name,column_name,answer)
  VALUES ('platform','standing_yes_terms','word','none'),('platform','standing_yes_terms','counted_type','none'),('platform','standing_yes_terms','counted_field','none'),('platform','standing_yes_asks','used_lease','none'),('platform','inventory_document_grants','standing_ask','none');

-- A store may have yeses of 0498 alone, signed or not. What each counts by is written down from what it says, by the
-- same function as from now on; the rest of the new columns say of them what they always meant. Where the design has
-- the act no more, such a yes gave nothing already: it ends, with the type it was signed for.
ALTER TABLE platform.standing_yes_terms DISABLE TRIGGER standing_yes_terms_fixed;
DO $$ DECLARE x record; counted record; BEGIN
  FOR x IN SELECT a.tenant_id,a.environment_id,a.authority_id,a.act,a.record_type,y AS terms FROM platform.standing_yes_terms y JOIN platform.standing_authorities a USING (tenant_id,environment_id,authority_id)
      WHERE y.measure<>'none' LOOP
    SELECT k.* INTO counted FROM north_star_internal.standing_counted_in(north_star_internal.standing_design(x.tenant_id,x.environment_id),x.act,x.record_type,x.terms) k WHERE num_nonnulls(k.on_type,k.by_field)=2;
    IF NOT FOUND THEN
      UPDATE platform.standing_authorities a SET state='ended',stopped_at=clock_timestamp(),stop_reason='act' WHERE (a.tenant_id,a.environment_id,a.authority_id)=(x.tenant_id,x.environment_id,x.authority_id) AND a.state<>'ended'; END IF;
    UPDATE platform.standing_yes_terms y SET counted_type=coalesce(counted.on_type,x.record_type),counted_field=coalesce(counted.by_field,y.measure_field) WHERE (y.tenant_id,y.environment_id,y.authority_id)=(x.tenant_id,x.environment_id,x.authority_id); END LOOP; END $$;
ALTER TABLE platform.standing_yes_terms ENABLE TRIGGER standing_yes_terms_fixed,
  ADD CONSTRAINT standing_yes_terms_counted CHECK (num_nonnulls(counted_type,counted_field)=CASE measure WHEN 'none' THEN 0 ELSE 2 END);
