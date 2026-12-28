-- BILL-CONTROL-1: an approval that is asked because of a line, where people sign in.
--
-- The comparison itself needs no database object: it reads stored rows in the
-- transaction that asks, decides or moves, and what a yes is bound to stands in
-- 0119's table as for an approval by amount (0300). Three functions of the real
-- sign-in are stated again from their last texts (0300, 0379, 0300), each with
-- one thing more: the change is admitted in its one exact shape, it waits for a
-- name of its own (`approvalLines`) and nobody opened it yet, and it takes the
-- owner's seat of whoever wrote it, as naming an approver does. No table, right,
-- role or grant. At the end, the account of money paid to a supplier ahead.

CREATE OR REPLACE FUNCTION north_star_internal.staff_reviewable_without_storage(change jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(CASE change->>'kind'
    WHEN 'saveStaffRole' THEN true
    WHEN 'requireApproval' THEN jsonb_typeof(change->'action')='string'
      AND change - ARRAY['kind','entity','action','required','approver','requesterMayDecide'] = '{}'::jsonb
      -- APPROVE-BY-AMOUNT-1: or by amount, in its one exact shape.
      OR (jsonb_typeof(change->'action')='string'
        AND change - ARRAY['kind','entity','action','amount','steps'] = '{}'::jsonb
        AND jsonb_typeof(change->'amount')='object' AND jsonb_typeof(change->'steps')='array')
      -- BILL-CONTROL-1: or by its lines, alone or with the amounts, as exactly.
      OR (jsonb_typeof(change->'action')='string' AND jsonb_typeof(change->'lines')='object'
        AND change - ARRAY['kind','entity','action','amount','steps','lines'] = '{}'::jsonb
        AND (change ? 'amount') = (change ? 'steps')
        AND (NOT change ? 'steps' OR (jsonb_typeof(change->'amount')='object' AND jsonb_typeof(change->'steps')='array')))
    WHEN 'changeSet' THEN change - ARRAY['kind','patches'] = '{}'::jsonb
      AND jsonb_typeof(change->'patches')='array' AND jsonb_array_length(change->'patches')=2
      AND change#>>'{patches,0,kind}'='requireApproval'
      AND jsonb_typeof(change#>'{patches,0,action}')='string'
      AND (change#>'{patches,0}') - ARRAY['kind','entity','action','requesterMayDecide'] = '{}'::jsonb
      AND change#>>'{patches,1,kind}'='extendLifecycle'
      AND change#>>'{patches,1,entity}'=change#>>'{patches,0,entity}'
      AND change#>'{patches,1,states}'='[]'::jsonb AND change#>'{patches,1,transitions}'='[]'::jsonb
      AND (change#>'{patches,1}') - ARRAY['kind','entity','states','transitions','stock'] = '{}'::jsonb
      AND jsonb_typeof(change#>'{patches,1,stock,takeIn}')='array'
      AND (change#>'{patches,1,stock}') - ARRAY['lines','takeIn','beforeApproval'] = '{}'::jsonb
    ELSE false END, false)
$$;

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
      ('roleSends',jsonb_path_exists(change,'$.role.choices[*] ? (@ == "sendPapers")'))) part(name,stands)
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

CREATE OR REPLACE FUNCTION north_star_internal.staff_approvals_kept(t uuid,e uuid,live uuid,change jsonb,author uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT EXISTS (
    SELECT FROM jsonb_array_elements(CASE WHEN change->>'kind' IS DISTINCT FROM 'changeSet' THEN jsonb_build_array(change)
      WHEN jsonb_typeof(change->'patches')='array' THEN change->'patches' ELSE '[]' END) member
     WHERE CASE member->>'kind'
      -- APPROVE-BY-AMOUNT-1: steps name who approves too, alone or in a set.
      WHEN 'requireApproval' THEN (member ? 'steps' OR member ? 'lines' OR change->>'kind'='changeSet')
        AND (member->'required'='false'::jsonb OR member ? 'approver' OR member ? 'steps' OR member ? 'lines')
        AND (member->>'entity' IS NULL OR EXISTS (
          SELECT FROM jsonb_array_elements(platform.document_app(t,e,live)->'entities') entity
           WHERE entity->>'entityId'=member->>'entity'))
      WHEN 'extendLifecycle' THEN EXISTS (
        SELECT FROM (SELECT platform.document_app(t,e,live) AS app) now
         CROSS JOIN LATERAL jsonb_array_elements(coalesce(app->'stateMachines','[]')) machine
         WHERE (member->>'entity' IS NULL OR machine->'entity'->>'targetId'=member->>'entity')
           AND (EXISTS (SELECT FROM jsonb_array_elements(coalesce(machine->'transitions','[]')) move
               WHERE jsonb_typeof(move->'approval')='object')
             -- An edit that needs an approval while the record is in a stage of
             -- this type: another stage would be a way round it.
             OR EXISTS (SELECT FROM jsonb_array_elements(coalesce(app->'operations','[]')) edit
               CROSS JOIN LATERAL jsonb_array_elements(coalesce(edit#>'{changeApproval,whileIn}','[]')) held
               JOIN jsonb_array_elements(coalesce(machine->'states','[]')) stage ON stage->>'stateId'=held->>'targetId')))
      ELSE false END)
    OR platform.staff_has_role(t,e,author,'staff-owner')
$$;

-- Money paid to a supplier before the bill may stand on the ledger's own account
-- for it. That account is a supplier's, so no hand and no other posting reaches
-- it, and none does now: one more pair where a document of the books is issued
-- or voided, and one more counter role where that document is a supplier's own.
-- Each text is the last one, with that one line more; anything else stops here.
DO $$ DECLARE one record; said text; BEGIN
  FOR one IN SELECT * FROM (VALUES
      ('ledger_write_entry', $a$('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF line_class$a$, $b$('northstar.ledger:role.payable','northstar.ledger:subledger.supplier'),
            ('northstar.ledger:role.supplier_prepayments','northstar.ledger:subledger.supplier'))) THEN
        RAISE EXCEPTION 'ledger.controlRoleRefused'; END IF;
      IF line_class$b$),
      ('open_item_post_account_plan', $a$r.control_subledger_id IS NULL AND r.role_id NOT IN$a$,
        $b$(r.control_subledger_id IS NULL OR (r.role_id='northstar.ledger:role.supplier_prepayments' AND binding#>>'{item,direction}'='payable'))
        AND r.role_id NOT IN$b$)) AS t(routine, was, becomes) LOOP
    said := pg_catalog.pg_get_functiondef((SELECT p.oid FROM pg_catalog.pg_proc p
      WHERE p.pronamespace='north_star_internal'::regnamespace AND p.proname=one.routine));
    IF length(said) - length(replace(said, one.was, '')) IS DISTINCT FROM length(one.was) THEN
      RAISE EXCEPTION 'BILL-CONTROL-1: % is not the text this change was written for', one.routine; END IF;
    EXECUTE replace(said, one.was, one.becomes); END LOOP; END $$;
