-- MADE-PLAN-1, part 3 (docs/execution/packets/MADE-PLAN-1.md): what a record was billed, read by the record.
--
-- The key a button's invoice line was drafted under holds the record it was drafted from, fourth (`billKeyPrefix`).
-- Asked by the first parts alone (0280, `open_item_supplied_by_key_prefix`) every line of the record type is worked
-- through for one record. This index finds the record's own; the panel "invoiced" and a total of what was billed
-- read through the same function. Nothing is stored anew.
CREATE FUNCTION north_star_internal.supply_key_record(key text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$ SELECT CASE WHEN key LIKE '["%' THEN key::jsonb->>3 END $$;
CREATE INDEX open_item_supplied_lines_record ON platform.open_item_supplied_lines
  (tenant_id,environment_id,legal_entity_id,supplier,north_star_internal.supply_key_record(supply_key)) WHERE released_at IS NULL AND consume_once;

-- The live lines a button billed of one record or of its lines; `$taken` stands before the type where it bills what was taken.
CREATE FUNCTION platform.open_item_supplied_by_record(supplier text,company uuid,entity text,record uuid) RETURNS TABLE(line_id uuid,item_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT s.line_id,s.item_id FROM platform.open_item_supplied_lines s
    WHERE (s.tenant_id,s.environment_id)=(north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id())
      AND s.legal_entity_id=company AND s.supplier=open_item_supplied_by_record.supplier AND s.consume_once AND s.released_at IS NULL
      AND north_star_internal.supply_key_record(s.supply_key)=record::text
      AND (s.supply_key::jsonb->>0=entity OR (s.supply_key::jsonb->>0='$taken' AND s.supply_key::jsonb->>1=entity))
$$;
REVOKE ALL ON FUNCTION north_star_internal.supply_key_record(text) FROM PUBLIC;
REVOKE ALL ON FUNCTION platform.open_item_supplied_by_record(text,uuid,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_supplied_by_record(text,uuid,text,uuid) TO north_star_runtime;

-- A total of what a button made is money and has not had its own review: closed for a signed-in owner until then
-- (STAFF_PARTS_CLOSED holds the same). 0313's body, its last text, with this one row. CREATE OR REPLACE keeps the grants.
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
      ('bindRatePlan','$.**.pricedBy'),
      ('bindRatePlan','$.**.gaps'),
      ('guardMove','$.**.kind ? (@ == "creditLimit")'),
      ('addReportRevision','$.**.kind ? (@ == "chart")'),
      ('addMeasureRevision','$.**.kind ? (@ == "chart")'),
      ('addBookingSlotTasks','$.**.corrections'),
      ('addBookingSlotTasks','$.**.dates'),
      ('saveListView','$.**.link'),
      ('addDerivedValue','$.**.kind ? (@ == "made")')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
