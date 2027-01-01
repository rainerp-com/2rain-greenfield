-- STANDING-YES-1, slice 4 (docs/execution/packets/STANDING-YES-1-kernel.md): the books by a standing yes. First the
-- paper that is issued: a bill to a customer or of a supplier, whole, by its total with its tax. The three places at
-- which the database asks at the commit who confirmed a posting get one answer more, as the stock document did in 0512:
-- nobody did, and this very transaction took one use of what an owner signed. A person's posting takes the same way as
-- before and leaves the same rows. What 0498 and 0512 say is taken as it stands and exchanged at one place each.
ALTER TABLE platform.standing_yes_terms DROP CONSTRAINT standing_yes_terms_word_check,
  ADD CONSTRAINT standing_yes_terms_word_check CHECK (word IN ('aloneRecords','aloneStock','aloneBooks','alonePays')),
  DROP CONSTRAINT standing_yes_terms_counted,
  ADD CONSTRAINT standing_yes_terms_counted CHECK (num_nonnulls(counted_type,counted_field)=CASE measure WHEN 'none' THEN 0 ELSE 2 END OR (word IN ('aloneBooks','alonePays') AND num_nonnulls(counted_type,counted_field)=0));

-- How an act issues a paper, where the design says that it is this act that does; null otherwise.
CREATE FUNCTION north_star_internal.standing_issue_of(design jsonb, act text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT i FROM north_star_internal.standing_rows(design,'openItems') i WHERE i#>>'{issue,operationId}'=act LIMIT 1 $$;

-- How a document that the company owes is paid whole by one act (`payWhole`): the payment that is made, its issue, its
-- use there. Null: the design has no such way, or has it for more than one type.
CREATE FUNCTION north_star_internal.standing_pays(design jsonb, act text) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH ends AS MATERIALIZED (SELECT r->>'relationId' AS id,r#>>'{targetEntity,targetId}' AS type FROM north_star_internal.standing_rows(design,'relations') r),
  found AS (SELECT DISTINCT ON (o.type) o.type AS on_type,jsonb_build_object('on',o.type,'by',b.type,'apply',a->>'applyOperationId','issue',p#>>'{issue,operationId}','move',p#>>'{issue,transitionId}','use',a->>'entityId','source',a->>'sourceRelationId','target',a->>'targetRelationId',
      'create',(SELECT min(c->>'operationId' COLLATE "C") FROM north_star_internal.standing_rows(design,'operations') c WHERE c#>>'{effect,kind}'='createRecordEffect' AND c#>>'{effect,entity,targetId}'=b.type),
      'currency',p->>'currencyFieldId','day',p->>'documentDateFieldId','total',p->>'totalFieldId','used',a->>'amountFieldId','applied',i->>'appliedFieldId','balance',i->>'balanceFieldId') AS way
    FROM north_star_internal.standing_rows(design,'openItemApplications') a JOIN ends b ON b.id=a->>'sourceRelationId' JOIN ends o ON o.id=a->>'targetRelationId'
    JOIN LATERAL north_star_internal.standing_rows(design,'openItems') p ON p->>'entityId'=b.type AND (p->>'direction',p->>'side')=('payable','credit') AND p ? 'amountFieldId' AND p ? 'documentDateFieldId'
    JOIN LATERAL north_star_internal.standing_rows(design,'openItems') i ON i->>'entityId'=o.type AND (i->>'direction',i->>'side')=('payable','debit')
   WHERE EXISTS (SELECT FROM north_star_internal.standing_rows(design,'openItemPostings') g WHERE g->>'openItemEntityId'=b.type AND g#>>'{counterRole,defaultRoleId}'='northstar.ledger:role.cash')
   -- By character, as the page and the engine sort them, whatever the language of this database.
   ORDER BY o.type,a->>'applyOperationId' COLLATE "C")
  SELECT CASE WHEN act='northstar.steps:act.pay_whole' AND (SELECT count(*) FROM found)=1 THEN (SELECT way FROM found) END $$;
-- The key of one part of an act that does several things (`openedRecordKey`; a test compares both).
CREATE FUNCTION north_star_internal.opened_key(key uuid, part text) RETURNS uuid
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT (substr(h,1,8)||'-'||substr(h,9,4)||'-4'||substr(h,14,3)||'-'||substr('89ab',(('x'||substr(h,17,1))::bit(4)&B'0011')::integer+1,1)||substr(h,18,3)||'-'||substr(h,21,12))::uuid
    FROM (SELECT encode(sha256(convert_to('northstar.opened-record/v1','UTF8')||'\x00'::bytea||convert_to(key::text,'UTF8')||'\x00'::bytea||convert_to(part,'UTF8')),'hex') AS h) x $$;
-- What such an act does under one use: each operation once, under its own key, on the payment that this use makes, and
-- with no field but those of the payment, of its use and of what it leaves open on the document.
CREATE FUNCTION north_star_internal.standing_pays_pairs(design jsonb, act text, proposal uuid) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_agg(jsonb_build_object('operation',s.operation,'key',north_star_internal.opened_key(proposal,s.part),'type',way->>'by','record',north_star_internal.opened_key(proposal,'settled record'),'fields',own.ids))
    FROM (SELECT north_star_internal.standing_pays(design,act) AS way) w, LATERAL (VALUES (way->>'create','settled create'),(way->>'issue','settled issue'),(way->>'apply','settled apply '||(way->>'on'))) s(operation,part),
      LATERAL (SELECT jsonb_agg(DISTINCT id) AS ids FROM (SELECT x->>'fieldId' FROM north_star_internal.standing_rows(design,'fields') x WHERE x#>>'{entity,targetId}' IN (way->>'by',way->>'use')
        UNION ALL SELECT x->>'relationId' FROM north_star_internal.standing_rows(design,'relations') x WHERE x#>>'{sourceEntity,targetId}' IN (way->>'by',way->>'use')
        UNION ALL SELECT coalesce(m->>'stateField',m#>>'{stateField,targetId}') FROM north_star_internal.standing_rows(design,'stateMachines') m WHERE m#>>'{entity,targetId}'=way->>'by'
        UNION ALL VALUES (way->>'applied'),(way->>'balance'),('recordLifecycle'),('legalEntityId')) f(id) WHERE id IS NOT NULL) own
   WHERE way IS NOT NULL $$;
-- A record ID is unique within its company. Read and hold the company's row,
-- including records created after the proposal was taken.
CREATE FUNCTION north_star_internal.standing_paper_value(t uuid, e uuid, company uuid, type text, record uuid, field text, is_link boolean DEFAULT false) RETURNS text
LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE catalog jsonb; target jsonb; col text; said text; BEGIN
  SELECT north_star_internal.workflow_release_projection(t,e,x.release_id,'storage-target') INTO catalog FROM platform.active_release_pointers x WHERE (x.tenant_id,x.environment_id)=(t,e);
  SELECT x INTO target FROM jsonb_array_elements(catalog->'entities') x WHERE x->>'entityId'=type;
  IF is_link THEN
    SELECT k#>>'{relationColumn,physicalName}' INTO col FROM jsonb_array_elements(catalog->'relations') k WHERE k->>'relationId'=field;
  ELSE
    SELECT k->>'physicalName' INTO col FROM jsonb_array_elements(target->'columns') k WHERE k->>'canonicalFieldId'=field; END IF;
  IF col IS NULL OR target->>'physicalTableName' IS NULL OR target#>>'{legalEntity,column}' IS NULL THEN RAISE EXCEPTION 'standingYes.noField'; END IF;
  EXECUTE format('SELECT %I::text FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND %I=$3 AND %I=$4 AND %I IS NULL FOR NO KEY UPDATE',
    col,target->>'physicalTableName',target#>>'{recordIdentity,column}',target#>>'{legalEntity,column}',target#>>'{archive,archivedAtColumn}')
    INTO STRICT said USING t,e,record,company;
  RETURN said;
-- A different company's row gives the same answer as a missing record.
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'standing.otherRecord'; END $$;

-- The operation by which an act of an engine writes into the books, on the one type of the design that has it; any
-- other act is its own operation. These four are the acts whose engines were read: three are one entry on one record, under
-- the key of the proposal, and one pays a document.
CREATE FUNCTION north_star_internal.standing_runs(design jsonb, act text) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN act NOT LIKE 'northstar.steps:act.%' THEN act WHEN act='northstar.steps:act.pay_whole' THEN north_star_internal.standing_pays(design,act)->>'apply' ELSE (SELECT CASE count(*) WHEN 1 THEN min(x->>'operationId') END FROM north_star_internal.standing_rows(design,'operations') x
    WHERE CASE WHEN act='northstar.steps:act.turn_back' THEN x#>>'{documentPosting,engine}'='northstar.ledger:capability.general_ledger'
      WHEN act IN ('northstar.steps:act.costs_wait','northstar.steps:act.costs_back') THEN x#>>'{gatheredCost,act}'='wait' END) END $$;

-- Whether the program of this yes pays, by this one or by another that it has or is about to get, documents of a type
-- that it makes or issues by the other of the two.
CREATE FUNCTION north_star_internal.standing_pays_its_own(design jsonb, a platform.standing_authorities) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM platform.standing_authorities b, LATERAL (SELECT CASE WHEN a.act='northstar.steps:act.pay_whole' THEN a.record_type WHEN b.act='northstar.steps:act.pay_whole' THEN b.record_type END AS paid,
      CASE WHEN a.act='northstar.steps:act.pay_whole' THEN b.act ELSE a.act END AS other) o
    WHERE (b.tenant_id,b.environment_id,b.company_id,b.asker)=(a.tenant_id,a.environment_id,a.company_id,a.asker) AND b.authority_id<>a.authority_id AND b.state IN ('prepared','live')
      AND (north_star_internal.standing_issue_of(design,o.other)->>'entityId'=o.paid OR o.paid IN (SELECT north_star_internal.standing_act_makes(design,o.other)))) $$;

DO $do$ DECLARE x record; said text; BEGIN
  FOR x IN SELECT * FROM (VALUES
    ($x$north_star_internal.code_open(text)$x$, $x$
    ELSE false END$x$, $x$
    -- Papers that are issued and what else the books keep, each with its amount; never before the records.
    WHEN 'aloneBooks' THEN NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
    -- What the company owes is booked as paid; the last of all, and never before the books.
    WHEN 'alonePays' THEN NOT EXISTS (SELECT FROM north_star_internal.staff_store_mode WHERE mode='pilot')
    ELSE false END$x$),
    ($x$north_star_internal.standing_yes_word(text)$x$, $x$'aloneRecords' ELSE$x$, $x$'aloneRecords' WHEN 'issue' THEN 'aloneBooks' WHEN 'entry' THEN 'aloneBooks' WHEN 'pay' THEN 'alonePays' ELSE$x$),
    ($x$north_star_internal.standing_yes_kind(jsonb,jsonb)$x$, $x$      -- What an operation says of itself, whichever$x$,
      $x$      WHEN o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_issue' THEN 'issue'
      WHEN o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_apply' THEN 'pay'
      WHEN o ? 'gatheredCost' OR o#>>'{documentPosting,engine}'='northstar.ledger:capability.general_ledger' THEN 'entry'
      -- What an operation says of itself, whichever$x$),
    -- An act of an engine is told, compared and pressed as the operation that it runs.
    ($x$north_star_internal.standing_act_of(jsonb,text)$x$, $x$g.g#>>'{target,entityId}' LIMIT 1),act),$x$, $x$g.g#>>'{target,entityId}' LIMIT 1),x->>'operationId'),$x$),
    -- Resolve the signed operation once per call, including for the formula scan.
    ($x$north_star_internal.standing_act_of(jsonb,text)$x$, $x$WHERE x->>'operationId'=act$x$, $x$WHERE x->>'operationId'=(SELECT north_star_internal.standing_runs(design,act))$x$),
    ($x$north_star_internal.standing_act_of(jsonb,text)$x$, $x$coalesce(x#>>'{lineStock,host,entity}',$x$, $x$coalesce(north_star_internal.standing_pays(design,act)->>'on',x#>>'{lineStock,host,entity}',$x$),
    ($x$north_star_internal.standing_act_makes(jsonb,text)$x$, $x$  UNION SELECT r#>>'{sourceEntity,targetId}'$x$, $x$  UNION SELECT m FROM north_star_internal.standing_pays(design,act) w, LATERAL unnest(ARRAY[w->>'by',w->>'use']) m WHERE m IS NOT NULL
  UNION SELECT r#>>'{sourceEntity,targetId}'$x$),
    ($x$north_star_internal.standing_yes_its_own(platform.workflow_proposals)$x$, $x$  IF back IS NULL THEN RETURN$x$, $x$  IF p.act='northstar.steps:act.pay_whole' THEN RETURN p.made_id IS NOT DISTINCT FROM north_star_internal.opened_key(p.proposal_id,'settled record'); END IF;
  IF back IS NULL THEN RETURN$x$),
    ($x$platform.standing_yes_take(uuid,text,text)$x$, $x$pairs=jsonb_build_array(jsonb_build_object('operation',writes,'key',proposal,'type',coalesce(made,a.record_type),'record',CASE WHEN made IS NULL THEN p.record_id END,
      'fields',to_jsonb(y.fields||north_star_internal.standing_act_writes(design,a.act))))$x$, $x$pairs=coalesce(north_star_internal.standing_pays_pairs(design,a.act,proposal),jsonb_build_array(jsonb_build_object('operation',writes,'key',proposal,'type',coalesce(made,a.record_type),'record',CASE WHEN made IS NULL THEN p.record_id END,
      'fields',to_jsonb(y.fields||north_star_internal.standing_act_writes(design,a.act)))))$x$),
    ($x$north_star_internal.standing_act_parts(jsonb,text,text[])$x$, $x$UNION SELECT act,'act'$x$, $x$UNION SELECT north_star_internal.standing_runs(design,act),'act'
    -- A payment is issued, and it and what it pays end settled: what starts there, or is seen there, is part of it.
    UNION SELECT north_star_internal.standing_pays(design,act)->>'issue','act'
    UNION SELECT s.id,s.how FROM north_star_internal.standing_pays(design,act) w, LATERAL north_star_internal.standing_rows(design,'openItems') i,
      LATERAL (VALUES (i#>>'{states,settled}','into'),(i#>>'{states,open}','out'),(i#>>'{states,partiallySettled}','out')) s(id,how) WHERE w IS NOT NULL AND i->>'entityId' IN (w->>'on',w->>'by')$x$),
    ($x$north_star_internal.standing_act_parts(jsonb,text,text[])$x$, $x$WHEN r.part IN ('operations','documentGenerations') AND r.x->>'operationId'=act THEN false$x$,
      $x$WHEN r.part IN ('operations','documentGenerations') AND r.x->>'operationId' IN ((SELECT north_star_internal.standing_runs(design,act)),(SELECT north_star_internal.standing_pays(design,act)->>'issue')) THEN false$x$),
    ($x$north_star_internal.standing_act_called(jsonb,text)$x$, $x$SELECT CASE WHEN x.o#>>'{effect,kind}'='updateRecordEffect'$x$,
      $x$SELECT CASE WHEN act='northstar.steps:act.turn_back' THEN 'Turn back this journal' WHEN act='northstar.steps:act.costs_wait' THEN 'Put the cost so far on its account' WHEN act='northstar.steps:act.costs_back' THEN 'Take waiting cost back' WHEN act='northstar.steps:act.pay_whole' THEN 'Book its payment' WHEN x.o#>>'{effect,kind}'='updateRecordEffect'$x$),
    -- To issue is a move of the paper as well: everything that is asked of a move is asked of it, also of the payment that
    -- is issued where a document is paid.
    ($x$north_star_internal.standing_act_of(jsonb,text)$x$, $x$WHERE tr->>'transitionId'=x#>>'{effect,transition,targetId}' LIMIT 1$x$,
      $x$WHERE tr->>'transitionId'=coalesce(x#>>'{effect,transition,targetId}',(SELECT coalesce(north_star_internal.standing_issue_of(design,act)#>>'{issue,transitionId}',north_star_internal.standing_pays(design,act)->>'move'))) LIMIT 1$x$),
    ($x$north_star_internal.standing_act_parts(jsonb,text,text[])$x$, $x$THEN false
      WHEN i.how='field'$x$,
      $x$THEN false
      WHEN r.part='openItems' AND i.how='act' AND r.x#>>'{issue,operationId}' IN (act,(SELECT north_star_internal.standing_pays(design,act)->>'issue')) THEN false
      WHEN r.part='openItemApplications' AND r.x->>'applyOperationId'=(SELECT north_star_internal.standing_pays(design,act)->>'apply') THEN false
      WHEN i.how='field'$x$),
    ($x$north_star_internal.standing_act_parts(jsonb,text,text[])$x$, $x$UNION ALL SELECT 'button','act',makes FROM it WHERE makes IS NOT NULL$x$,
      $x$UNION ALL SELECT 'button','act',makes FROM it WHERE makes IS NOT NULL
  -- Of a paper that is issued also how it is issued, where it is booked, and its tax.
  UNION ALL SELECT 'issue','act',i FROM north_star_internal.standing_issue_of(design,act) i WHERE i IS NOT NULL
  -- What a company asks of a record as it is made, where the act makes one: a check that comes, changes or goes ends the yes.
  UNION ALL SELECT 'formulaRules','act',r FROM north_star_internal.standing_rows(design,'formulaRules') r WHERE position('"'||(SELECT north_star_internal.standing_runs(design,act))||'"' IN (r->'boundOperationIds')::text)=0
    AND EXISTS (SELECT FROM north_star_internal.standing_act_makes(design,act) made(type), north_star_internal.standing_rows(design,'operations') c WHERE c#>>'{effect,kind}'='createRecordEffect' AND c#>>'{effect,entity,targetId}'=made.type
      AND position('"'||(c->>'operationId')||'"' IN (r->'boundOperationIds')::text)>0)
  -- Of a document that is paid how: which payment is made, booked where, and used.
  UNION ALL SELECT 'issue','act',w FROM north_star_internal.standing_pays(design,act) w WHERE w IS NOT NULL
  UNION ALL SELECT 'issue','act',z FROM north_star_internal.standing_pays(design,act) w, LATERAL north_star_internal.standing_rows(design,'operations') z WHERE z->>'operationId' IN (w->>'create',w->>'issue')
  UNION ALL SELECT s,'into',r FROM north_star_internal.standing_pays(design,act) w, unnest(ARRAY['openItems','openItemPostings']) s, LATERAL north_star_internal.standing_rows(design,s) r WHERE w IS NOT NULL AND w->>'by' IN (r->>'entityId',r->>'openItemEntityId')
  UNION ALL SELECT s,'into',r FROM unnest(ARRAY['openItemPostings','documentTaxes']) s, LATERAL north_star_internal.standing_rows(design,s) r, it
    WHERE north_star_internal.standing_issue_of(design,act) IS NOT NULL AND position('"'||it.on_type||'"' IN r::text)>0$x$),
    ($x$north_star_internal.standing_part_words(text,text)$x$, $x$WHEN part='act' THEN 'the act itself'$x$,
      $x$WHEN part='act' THEN 'the act itself' WHEN part='issue' THEN 'how the paper is issued' WHEN part='documentTaxes' THEN 'sales tax goes by it'$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$(kind='transitionStateEffect') IS DISTINCT FROM (move IS NOT NULL)$x$,
      $x$(kind='transitionStateEffect' OR family IN ('issue','pay')) IS DISTINCT FROM (move IS NOT NULL)$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$  IF family='slip' AND ((o$x$,
      $x$  -- A plain bill, to a customer or of a supplier. A credit, a deposit, a payment, what pays in the same press and what is billed
  -- for goods that went back are a person's.
  IF family='issue' AND (north_star_internal.standing_issue_of(design,act)-'{schemaVersion,entityId,direction,side,counterpartyRelationId,currencyFieldId,numberFieldId,documentDateFieldId,dueDateFieldId,subtotalFieldId,totalFieldId,appliedFieldId,balanceFieldId,lines,amountFieldId,states,issue,void,carryIn,sending,dueTerms}'::text[]<>'{}'
      OR north_star_internal.standing_issue_of(design,act)->>'side' IS DISTINCT FROM 'debit'
      -- And where it is booked: money that goes out at once, or is only held for somebody, is no bill. What is not in this
      -- list nobody has looked at yet.
      OR EXISTS (SELECT FROM north_star_internal.standing_rows(design,'openItemPostings') g, LATERAL (SELECT g#>>'{counterRole,defaultRoleId}' AS id UNION ALL SELECT jsonb_array_elements_text(g#>'{counterRole,allowedRoleIds}')) r
        WHERE g->>'openItemEntityId'=type AND coalesce(r.id,'')<>ALL (SELECT 'northstar.ledger:role.'||n FROM unnest('{revenue,other_income,deferred_revenue,discounts_given,expense,cost_of_sales,other_expense,bank_fees,rounding_difference,prepaid_expense,other_current_asset,inventory_asset,fixed_asset,accrued_liability}'::text[]) n)))
    THEN RETURN 'it is no plain bill'; END IF;
  -- The payment is made and issued by the ordinary operations, and nobody is there to answer what its issue asks.
  IF family='pay' AND jsonb_array_length(coalesce(move->'argumentFields','[]'))>0 THEN RETURN 'it asks something that only a person answers'; END IF;
  IF family='pay' AND EXISTS (SELECT FROM north_star_internal.standing_pays(design,act) w, LATERAL north_star_internal.standing_rows(design,'operations') z WHERE z->>'operationId' IN (w->>'create',w->>'issue')
      AND z-'{confirmation,effect,generationTarget,kind,label,lifecycle,module,operationId,permission,precondition,readBack,schemaVersion,tier}'::text[]<>'{}') THEN RETURN 'it books, sends or moves something beside the record'; END IF;
  IF family='slip' AND ((o$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$NOT IN ('act','button','formulaRules','workflows')$x$, $x$NOT IN ('act','button','issue','formulaRules','workflows')
      -- The number that a paper gets as it is issued belongs to its issue.
      AND NOT (family IN ('issue','pay') AND p.part='fields' AND position(to_jsonb(coalesce(north_star_internal.standing_pays(design,act)->>'issue',act))::text IN (x.x-'numbering')::text)=0)$x$),
    ($x$north_star_internal.standing_yes_never(jsonb,text,text,platform.standing_yes_terms)$x$, $x$WHEN 'bill' THEN 'total' WHEN 'slip'$x$, $x$WHEN 'bill' THEN 'total' WHEN 'issue' THEN 'total' WHEN 'entry' THEN 'total' WHEN 'pay' THEN 'total' WHEN 'slip'$x$),
    ($x$north_star_internal.standing_yes_never(jsonb,text,text,platform.standing_yes_terms)$x$, $x$WHEN 'bill' THEN 'what it bills'$x$, $x$WHEN 'bill' THEN 'what it bills' WHEN 'issue' THEN 'its total' WHEN 'entry' THEN 'what it books' WHEN 'pay' THEN 'what it pays'$x$),
    ($x$north_star_internal.standing_counted_in(jsonb,text,text,platform.standing_yes_terms)$x$, $x$LATERAL (SELECT north_star_internal.standing_bill_lines(design,x.makes#>>'{target,documentEntityId}') AS b) b$x$,
      $x$LATERAL (SELECT coalesce(north_star_internal.standing_bill_lines(design,x.makes#>>'{target,documentEntityId}'),
      (SELECT jsonb_build_object('type',i->>'entityId','field',i->>'totalFieldId') FROM north_star_internal.standing_issue_of(design,act) i WHERE i IS NOT NULL),
      (SELECT jsonb_build_object('type',w->>'by','field',w->>'total') FROM north_star_internal.standing_pays(design,act) w WHERE w IS NOT NULL),
      -- What an entry comes to is told to who reads all journals; no field says it of what waits as cost.
      (SELECT jsonb_build_object('type',r#>>'{sourceEntity,targetId}','field',x.o#>>'{documentPosting,roles,amount}') FROM north_star_internal.standing_rows(design,'relations') r WHERE r->>'relationId'=x.o#>>'{documentPosting,lines,relation}' AND act LIKE 'northstar.steps:act.%')) AS b) b$x$),
    ($x$north_star_internal.standing_act_writes(jsonb,text)$x$, $x$x.o->'lineStock') AS target$x$,
      $x$x.o->'lineStock',north_star_internal.standing_issue_of(design,act),(SELECT jsonb_agg(t) FROM north_star_internal.standing_rows(design,'documentTaxes') t WHERE north_star_internal.standing_issue_of(design,act) IS NOT NULL AND position('"'||x.on_type||'"' IN t::text)>0)) AS target$x$),
    ($x$north_star_internal.standing_act_writes(jsonb,text)$x$, $x$x.move IS NULL AND x.o#>>'{effect,kind}'<>'updateRecordEffect' AS engine$x$, $x$x.o#>>'{effect,kind}'='registeredCapabilityEffect' AS engine$x$),
    ($x$north_star_internal.standing_yes_beside(jsonb,text)$x$, $x$its lines are removed on its own page.' END$x$,
      $x$its lines are removed on its own page.'
      WHEN 'issue' THEN 'What is counted is its total, with its tax, as it stands when it is issued: a line that somebody changes at that very moment is counted as changed. What is issued is in the books and owed: “Undo” does not take it back, a person voids it or gives a credit. A tax that you owe yourself is booked beside it and not counted. Which account stands behind each part of it is set in your books: changing that ends no yes.'
      WHEN 'pay' THEN 'What is counted is the payment that it books, for all that is left of the document. No bank is told, and the payment stands in the list from which payment files are made, like any other. A difference in the rate of a currency is booked beside it. Which account stands behind it is set in your books: changing that ends no yes. The program says the day, and the cash account where you have more than one. “Undo” does not take it back: a person takes the payment off the document and voids it.'
      WHEN 'entry' THEN CASE WHEN act='northstar.steps:act.turn_back' THEN 'It turns back any journal, also one that a person posted. ' ELSE '' END||'What is counted is all that it books, on the debit side. The program says the day. “Undo” does not take it back: '||CASE act WHEN 'northstar.steps:act.turn_back' THEN 'the journal is written again.' WHEN 'northstar.steps:act.costs_wait' THEN '“Take waiting cost back” does.' ELSE '“Put the cost so far on its account” does.' END END$x$),
    ($x$north_star_internal.standing_yes_terms_of(uuid,uuid,uuid,uuid,text,text,uuid)$x$, $x$WHEN 'total' THEN 'By what the lines that it makes come to, before tax, never by what the program says.'$x$,
      $x$WHEN 'total' THEN CASE WHEN a.act='northstar.steps:act.pay_whole' THEN 'By the payment that it books, for all that is left of the document, never by what the program says.' WHEN a.act LIKE 'northstar.steps:act.%' THEN 'By all that it books, on the debit side, never by what the program says.' WHEN north_star_internal.standing_issue_of(design,a.act) IS NOT NULL THEN 'By its total, with its tax, as it is issued, never by what the program says.' ELSE 'By what the lines that it makes come to, before tax, never by what the program says.' END$x$),
    ($x$north_star_internal.standing_yes_terms_of(uuid,uuid,uuid,uuid,text,text,uuid)$x$, $x$CASE WHEN y.measure<>'quantity' THEN NULL$x$, $x$CASE WHEN y.measure<>'quantity' AND y.word NOT IN ('aloneBooks','alonePays') THEN NULL$x$),
    -- Who makes a bill and pays it: said on the page of either yes, whichever of the two is signed first.
    ($x$north_star_internal.standing_yes_terms_of(uuid,uuid,uuid,uuid,text,text,uuid)$x$, $x$'goodToKnow',$x$, $x$'goodToKnow',CASE WHEN north_star_internal.standing_pays_its_own(design,a) THEN 'The same program may also make or issue the bills that it pays. Nobody reads any of them first. ' ELSE '' END||$x$),
    ($x$north_star_internal.standing_yes_terms_of(uuid,uuid,uuid,uuid,text,text,uuid)$x$, $x$string_agg(north_star_internal.standing_yes_limits(z),'; ' ORDER BY b.authority_id)$x$, $x$string_agg('“'||(z.words->>'program')||'”, '||(z.words->>'act')||': '||north_star_internal.standing_yes_limits(z),'; ' ORDER BY b.authority_id)$x$),
    ($x$north_star_internal.standing_yes_figure(platform.workflow_proposals,platform.standing_yes_terms)$x$, $x$unit text; others integer;$x$, $x$paper jsonb; unit text; others integer;$x$),
    ($x$north_star_internal.standing_yes_figure(platform.workflow_proposals,platform.standing_yes_terms)$x$, $x$  IF y.measure='total' THEN
$x$, $x$  IF y.word IN ('aloneBooks','alonePays') THEN
    -- Everything that this very transaction wrote into the books, in this company alone and dated on a day that was signed.
    IF EXISTS (SELECT FROM platform.ledger_entries l WHERE (l.tenant_id,l.environment_id,l.written_xact)=(p.tenant_id,p.environment_id,pg_current_xact_id()) AND l.company_id<>p.company_id) THEN RAISE EXCEPTION 'standingYes.otherCompany'; END IF;
    IF EXISTS (SELECT FROM platform.ledger_entries l WHERE (l.tenant_id,l.environment_id,l.written_xact)=(p.tenant_id,p.environment_id,pg_current_xact_id())
        AND l.accounting_date NOT BETWEEN day-y.days_back AND day) THEN RAISE EXCEPTION 'standingYes.otherDay'; END IF; END IF;
  paper := north_star_internal.standing_pays(north_star_internal.standing_design(p.tenant_id,p.environment_id),p.act);
  IF paper IS NOT NULL THEN
    -- The payment that this use made, as it stands now: of a signed day and currency, and used whole on this document.
    IF coalesce(north_star_internal.standing_paper_value(p.tenant_id,p.environment_id,p.company_id,paper->>'by',p.made_id,paper->>'day')::date NOT BETWEEN day-y.days_back AND day,true) THEN RAISE EXCEPTION 'standingYes.otherDay'; END IF;
    IF north_star_internal.standing_paper_value(p.tenant_id,p.environment_id,p.company_id,paper->>'by',p.made_id,paper->>'currency') IS DISTINCT FROM y.currency THEN RAISE EXCEPTION 'standingYes.otherCurrency'; END IF;
    amount := north_star_internal.standing_cents(north_star_internal.standing_paper_value(p.tenant_id,p.environment_id,p.company_id,paper->>'by',p.made_id,paper->>'total'));
    IF amount IS NULL OR amount=0 THEN RAISE EXCEPTION 'standingYes.noFigure'; END IF;
    on_record := north_star_internal.opened_key(p.proposal_id,'applied '||p.record_id::text);
    IF north_star_internal.standing_paper_value(p.tenant_id,p.environment_id,p.company_id,paper->>'use',on_record,paper->>'source',true)::uuid IS DISTINCT FROM p.made_id THEN RAISE EXCEPTION 'standing.otherRecord'; END IF;
    IF north_star_internal.standing_paper_value(p.tenant_id,p.environment_id,p.company_id,paper->>'use',on_record,paper->>'target',true)::uuid IS DISTINCT FROM p.record_id THEN RAISE EXCEPTION 'standing.otherRecord'; END IF;
    IF north_star_internal.standing_cents(north_star_internal.standing_paper_value(p.tenant_id,p.environment_id,p.company_id,paper->>'use',on_record,paper->>'used')) IS DISTINCT FROM amount THEN RAISE EXCEPTION 'standingYes.otherFigure'; END IF;
    -- Applying the entire payment does not prove that it settled the entire bill.
    -- Read the balance after the application, also when part was paid earlier.
    IF north_star_internal.standing_cents(north_star_internal.standing_paper_value(p.tenant_id,p.environment_id,p.company_id,paper->>'on',p.record_id,paper->>'balance')) IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'standingYes.otherFigure'; END IF;
    RETURN amount::bigint; END IF;
  IF y.measure='total' AND p.act LIKE 'northstar.steps:act.%' THEN
    -- Every entry that this very transaction wrote, whichever part of the application wrote it.
    SELECT sum(g.amount),count(*) FILTER (WHERE l.currency_code<>y.currency) INTO amount,elsewhere
      FROM platform.ledger_entries l JOIN platform.ledger_lines g USING (tenant_id,environment_id,entry_id)
     WHERE (l.tenant_id,l.environment_id,l.written_xact)=(p.tenant_id,p.environment_id,pg_current_xact_id()) AND g.side='D';
    IF elsewhere>0 THEN RAISE EXCEPTION 'standingYes.otherCurrency'; END IF;
    IF amount IS NULL THEN RAISE EXCEPTION 'standingYes.noFigure'; END IF;
    -- One operation carries more than one act: by its own Post a journal is turned back, and also posted. What was
    -- confirmed for this use has to be this act, word for word.
    IF NOT EXISTS (SELECT FROM platform.standing_yes_asks q JOIN platform.ledger_approval_grants g ON (g.tenant_id,g.environment_id,g.standing_ask)=(q.tenant_id,q.environment_id,q.used_lease)
        WHERE (q.tenant_id,q.environment_id,q.proposal_id,q.authority_id)=(p.tenant_id,p.environment_id,p.proposal_id,y.authority_id) AND g.invocation_id IS NOT NULL
          AND CASE p.act WHEN 'northstar.steps:act.turn_back' THEN g.input->'arguments' ?& '{reversalDigest,reverseOn}' AND (g.input->'arguments')-'{reversalDigest,reverseOn}'::text[]='{}'
            WHEN 'northstar.steps:act.costs_wait' THEN g.input#>>'{arguments,act}'='put' ELSE g.input#>>'{arguments,act}'='back' END) THEN RAISE EXCEPTION 'standing.otherStep'; END IF;
    RETURN amount::bigint; END IF;
  IF y.measure='total' THEN
    paper := north_star_internal.standing_issue_of(north_star_internal.standing_design(p.tenant_id,p.environment_id),p.act);
    IF paper IS NOT NULL THEN
      -- The paper that was issued, as it stands now: its own day, its currency, and its total with its tax.
      IF paper ? 'documentDateFieldId' AND coalesce(north_star_internal.standing_paper_value(p.tenant_id,p.environment_id,p.company_id,p.record_type,p.record_id,paper->>'documentDateFieldId')::date NOT BETWEEN day-y.days_back AND day,true)
        THEN RAISE EXCEPTION 'standingYes.otherDay'; END IF;
      IF north_star_internal.standing_paper_value(p.tenant_id,p.environment_id,p.company_id,p.record_type,p.record_id,paper->>'currencyFieldId') IS DISTINCT FROM y.currency THEN RAISE EXCEPTION 'standingYes.otherCurrency'; END IF;
      amount := north_star_internal.standing_cents(north_star_internal.standing_paper_value(p.tenant_id,p.environment_id,p.company_id,p.record_type,p.record_id,paper->>'totalFieldId'));
      IF amount IS NULL OR amount=0 THEN RAISE EXCEPTION 'standingYes.noFigure'; END IF;
      RETURN amount::bigint; END IF;
$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$IF family IS NULL OR $x$, $x$IF act LIKE 'northstar.steps:act.%' IS DISTINCT FROM (family IN ('entry','pay')) OR family IS NULL OR $x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$WHEN 'slip' THEN 'lineStock' ELSE '' END)<>'{}'$x$, $x$WHEN 'slip' THEN 'lineStock' WHEN 'entry' THEN CASE WHEN o ? 'gatheredCost' THEN 'gatheredCost' ELSE 'documentPosting' END ELSE '' END)<>'{}'$x$),
    ($x$north_star_internal.standing_act_never(jsonb,text,text)$x$, $x$  IF EXISTS (SELECT FROM unnest(type||made) named$x$, $x$  IF family<>'entry' AND EXISTS (SELECT FROM unnest(type||made) named$x$),
    ($x$north_star_internal.standing_act_opens(jsonb,text)$x$, $x$p.part NOT IN ('act','button','stage','move')$x$, $x$p.part NOT IN ('act','button','stage','move','issue','openItemPostings','documentTaxes') AND (p.part,p.how)<>('fields','act') AND NOT (p.part='openItems' AND act='northstar.steps:act.pay_whole')$x$),
    -- The commit of the two kinds of grants of the books: whoever answers, and under which use.
    ($x$north_star_internal.ledger_grant_receipt()$x$, $x$AND NEW.human_id = coalesce(i.approving_human_id,
              CASE WHEN i.execution_principal_kind = 'HUMAN' THEN i.execution_principal_id END)$x$,
      $x$AND EXISTS (SELECT FROM north_star_internal.invocation_answers(i) w WHERE (w.person,w.ask) IS NOT DISTINCT FROM (NEW.human_id,NEW.standing_ask))$x$),
    ($x$north_star_internal.open_item_grant_receipt()$x$, $x$AND NEW.human_id = coalesce(i.approving_human_id,
              CASE WHEN i.execution_principal_kind = 'HUMAN' THEN i.execution_principal_id END)$x$,
      $x$AND EXISTS (SELECT FROM north_star_internal.invocation_answers(i) w WHERE (w.person,w.ask) IS NOT DISTINCT FROM (NEW.human_id,NEW.standing_ask))$x$),
    -- What a tax comes to is worked out in the review. Reading in this one company only: a rate or a registration is
    -- changed by nobody who has not signed in.
    ($x$north_star_internal.tax_granted(uuid,text,text)$x$, $x$SELECT EXISTS (SELECT FROM platform.current_policy_memberships m$x$,
      $x$SELECT scope='company' AND north_star_internal.standing_may(company,permission,'northstar.tax:capability.tax_catalog') OR EXISTS (SELECT FROM platform.current_policy_memberships m$x$)
    ,($x$platform.standing_yes_prepare(uuid,text,text,text,jsonb,jsonb,text)$x$, $x$IF north_star_internal.standing_yes_kind(o,k)='goods' AND jsonb_typeof$x$, $x$IF (north_star_internal.standing_yes_kind(o,k)='goods' OR o ? 'gatheredCost') AND jsonb_typeof$x$)
    -- A payment is made, issued and used under one use of a yes: each of the three says so in the history of it.
    ,($x$platform.standing_yes_told(uuid[])$x$, $x$FROM platform.workflow_proposals p JOIN platform.standing_yes_asks q$x$, $x$FROM (SELECT w.tenant_id,w.environment_id,w.proposal_id,d.id AS change_document_id FROM unnest(documents) d(id) JOIN platform.workflow_proposals w ON w.change_document_id=d.id
      UNION SELECT w.tenant_id,w.environment_id,w.proposal_id,c.change_document_id FROM platform.trust_business_change_documents c
        JOIN platform.workflow_proposals w ON (w.tenant_id,w.environment_id,w.made_id::text)=(c.tenant_id,c.environment_id,c.record_id) AND w.act='northstar.steps:act.pay_whole'
        JOIN platform.standing_yes_asks k ON (k.tenant_id,k.environment_id,k.proposal_id)=(w.tenant_id,w.environment_id,w.proposal_id)
        -- By operation and key, which is the key of a receipt: it has no index by its document.
        CROSS JOIN LATERAL jsonb_array_elements(k.pairs) own
        JOIN platform.semantic_operation_receipts r ON (r.tenant_id,r.environment_id,r.action_id,r.idempotency_key)=(k.tenant_id,k.environment_id,own->>'operation',(own->>'key')::uuid)
         AND r.change_document_id=c.change_document_id
       WHERE c.change_document_id=ANY(documents)) p JOIN platform.standing_yes_asks q$x$)
    -- Which operation an act runs, for the pages: they compare its line and press it.
    ,($x$platform.standing_yes_row(uuid)$x$, $x$'act',p.act,$x$, $x$'act',p.act,'runs',north_star_internal.standing_runs(north_star_internal.standing_design(p.tenant_id,p.environment_id),p.act),$x$),
    -- What waits as cost has no field that says it, so its figure is told on the owner's list alone.
    ($x$platform.standing_yes_prepare(uuid,text,text,text,jsonb,jsonb,text)$x$, $x$IF y.measure<>'none' AND num_nonnulls(y.counted_type,y.counted_field)<2 THEN$x$, $x$IF y.measure<>'none' AND num_nonnulls(y.counted_type,y.counted_field)<2 AND NOT (o ? 'gatheredCost' AND y.counted_type IS NULL AND y.counted_field IS NULL) THEN$x$),
    ($x$platform.standing_yes_prepare(uuid,text,text,text,jsonb,jsonb,text)$x$, $x$  IF coalesce(jsonb_typeof(listed),'')<>'array' OR jsonb_array_length$x$,
      $x$  -- What the tax of a paper comes to is read as it is issued.
  IF north_star_internal.standing_yes_kind(o,k)='issue' AND jsonb_typeof(listed)='array' AND EXISTS (SELECT FROM north_star_internal.standing_rows(design,'documentTaxes') x WHERE position('"'||type||'"' IN x::text)>0) THEN
    listed := listed||'[{"operation":null,"permission":"northstar.tax:permission.document_tax_read","resource":"northstar.tax:capability.tax_catalog"}]'; END IF;
  IF coalesce(jsonb_typeof(listed),'')<>'array' OR jsonb_array_length$x$)
    ,($x$platform.standing_yes_prepare(uuid,text,text,text,jsonb,jsonb,text)$x$, $x$  INSERT INTO platform.standing_stops $x$, $x$  -- Each part of a payment under the right that the design asks for it.
  listed := listed||coalesce((SELECT jsonb_agg(DISTINCT jsonb_build_object('operation',z.o->>'operationId','permission',z.o#>>'{permission,targetId}','resource',r#>>'{resource,targetId}'))
    FROM north_star_internal.standing_pays(design,standing_yes_prepare.act) w, LATERAL north_star_internal.standing_rows(design,'operations') z(o) JOIN LATERAL north_star_internal.standing_rows(design,'permissions') r ON r->>'permissionId'=z.o#>>'{permission,targetId}'
   WHERE z.o->>'operationId' IN (w->>'create',w->>'issue',w->>'apply')),'[]');
  -- The ledger asks a right of its own beside that of the design's button; it answers for this act alone.
  IF north_star_internal.standing_yes_kind(o,k)='entry' AND o ? 'documentPosting' THEN
    listed := listed||jsonb_build_array(jsonb_build_object('operation',standing_yes_prepare.act,'permission','northstar.ledger:permission.journal_post','resource','northstar.ledger:capability.journal')); END IF;
  -- What waits as cost is asked for with the rights of the finish that it waits for.
  IF o ? 'gatheredCost' THEN
    listed := listed||coalesce((SELECT jsonb_agg(jsonb_build_object('operation',standing_yes_prepare.act,'permission',n.permission,'resource',n.resource)) FROM north_star_internal.standing_rows(design,'operations') f
      LEFT JOIN LATERAL (SELECT x FROM north_star_internal.standing_rows(design,'operations') x WHERE x->>'operationId'=f#>>'{documentPosting,gathers,addCost}') a ON true,
      LATERAL (VALUES (f#>>'{permission,targetId}',f#>>'{documentPosting,header,entity}'),(a.x#>>'{permission,targetId}',a.x#>>'{stockCost,entityId}')) n(permission,resource)
      WHERE f->>'operationId'=o#>>'{gatheredCost,finish}' AND n.permission IS NOT NULL AND n.resource IS NOT NULL),'[]'); END IF;
  INSERT INTO platform.standing_stops $x$)
  ) AS v(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef(x.routine::regprocedure);
    IF length(said) - length(replace(said, x.was, '')) IS DISTINCT FROM length(x.was) THEN
      RAISE EXCEPTION 'standing yes: % no longer says what is exchanged here: %', x.routine, x.was; END IF;
    EXECUTE replace(said, x.was, x.becomes); END LOOP; END $do$;

-- Which entries this very transaction wrote; as 0512 has it for stock, and never by xmin.
ALTER TABLE platform.ledger_entries ADD COLUMN written_xact xid8 NOT NULL DEFAULT pg_current_xact_id();
CREATE INDEX ledger_entries_written ON platform.ledger_entries (written_xact);
CREATE INDEX workflow_proposals_paid_idx ON platform.workflow_proposals (tenant_id,environment_id,(made_id::text)) WHERE act='northstar.steps:act.pay_whole';
-- Empty, `human_id` means what it always meant. Filled, nobody confirmed it: the posting stands on this use.
ALTER TABLE platform.ledger_approval_grants ADD COLUMN standing_ask uuid;
ALTER TABLE platform.open_item_approval_grants ADD COLUMN standing_ask uuid;
DO $do$ DECLARE place text; BEGIN
  FOREACH place IN ARRAY ARRAY['ledger','open_item'] LOOP
    EXECUTE format('DROP TRIGGER standing_never_a_person ON platform.%I',place||'_approval_grants');
    EXECUTE format('CREATE TRIGGER standing_never_a_person BEFORE INSERT OR UPDATE OF principal_id, human_id ON platform.%I FOR EACH ROW WHEN (NEW.standing_ask IS NULL) EXECUTE FUNCTION north_star_internal.standing_never_a_person(''principal_id'', ''human_id'')',place||'_approval_grants');
    EXECUTE format('CREATE TRIGGER standing_grant_of_an_ask BEFORE INSERT ON platform.%I FOR EACH ROW WHEN (NEW.standing_ask IS NOT NULL) EXECUTE FUNCTION north_star_internal.standing_grant_of_an_ask()',place||'_approval_grants');
    EXECUTE format($f$CREATE FUNCTION platform.%1$s_attest_approval(grant_key uuid, capability text, t uuid, e uuid, principal uuid, human uuid, released uuid, fence bigint, operation text, request_key uuid, input jsonb, channel text,
        execution_mode text, attempt uuid, ask uuid) RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $q$
      INSERT INTO platform.%1$s_approval_grants (grant_id, capability_id, tenant_id, environment_id, principal_id, human_id, release_id, fence, operation_id, request_key, input, channel, grant_mode, attempt_id, attempt_bound, standing_ask)
      VALUES (grant_key, capability, t, e, principal, human, released, fence, operation, request_key, input, channel, execution_mode, attempt, true, ask) ON CONFLICT (grant_id) DO NOTHING $q$$f$,place);
    EXECUTE format('REVOKE ALL ON FUNCTION platform.%s_attest_approval(uuid,text,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,jsonb,text,text,uuid,uuid) FROM PUBLIC',place);
    EXECUTE format('GRANT EXECUTE ON FUNCTION platform.%s_attest_approval(uuid,text,uuid,uuid,uuid,uuid,uuid,bigint,text,uuid,jsonb,text,text,uuid,uuid) TO north_star_approval_issuer',place); END LOOP; END $do$;
REVOKE ALL ON FUNCTION north_star_internal.standing_issue_of(jsonb,text), north_star_internal.standing_runs(jsonb,text), north_star_internal.standing_pays(jsonb,text), north_star_internal.standing_pays_its_own(jsonb,platform.standing_authorities), north_star_internal.opened_key(uuid,text), north_star_internal.standing_pays_pairs(jsonb,text,uuid), north_star_internal.standing_paper_value(uuid,uuid,uuid,text,uuid,text,boolean) FROM PUBLIC;
INSERT INTO north_star_internal.erasing_columns (schema_name,table_name,column_name,answer)
  VALUES ('platform','ledger_approval_grants','standing_ask','none'),('platform','open_item_approval_grants','standing_ask','none');
