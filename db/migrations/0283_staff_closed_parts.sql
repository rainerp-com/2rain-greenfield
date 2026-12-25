-- BATCH-266: two new parts of a document button, closed for a signed-in owner
-- until a full review of their own, beside `perLinked`: a line billed in shares
-- (EVERY-LINKED-1) and a credit for time billed ahead and not used
-- (CREDIT-AHEAD-1). Both move money. 0277's body, its only earlier definition,
-- with these two rows. The worker holds the same list (STAFF_PARTS_CLOSED).
-- CREATE OR REPLACE keeps the grants: nobody may do anything new.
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
      ('addLinkedStep','$.**.madeBy'),
      ('declareLineStock','$.**.beforeApproval')
    ) closed(kind,part) WHERE closed.kind=member->>'kind' AND jsonb_path_exists(member,closed.part::jsonpath))
$$;
