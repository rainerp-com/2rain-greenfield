-- BILL-TWICE-CURE: whether this person can make a paper void that the books never saw, asked before a new bill is refused
-- because of it. A bill from before the books began can be wrong, and then the right bill of the same goods has no way on
-- while the old one can neither enter the books nor be made void. Two questions; no right is new and nothing is kept.

-- A company can have more than one delivery line type. A record ID is
-- unique only within a type. Count the returns on that same type too.
-- Existing users of the two-argument form keep their original contract.
CREATE FUNCTION north_star_internal.stock_line_out(company uuid, line_type text, lines uuid[])
RETURNS TABLE(line_id uuid, quantity_out numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT l.id, coalesce((SELECT -sum(m.quantity_delta) FROM platform.inventory_movement_facts m
      WHERE (m.tenant_id, m.environment_id, m.company_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $1)
        AND m.source_line_entity_id = $2 AND m.source_line_id = l.id), 0)
    FROM (SELECT DISTINCT unnest($3) AS id) l
    WHERE EXISTS (SELECT FROM platform.current_policy_memberships r
      WHERE (r.tenant_id, r.environment_id, r.principal_id) =
        (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(),
          nullif(current_setting('north_star.principal_id', true), '')::uuid)
        AND r.revoked_at IS NULL AND (r.legal_entity_id IS NULL OR r.legal_entity_id = $1))
$$;
REVOKE ALL ON FUNCTION north_star_internal.stock_line_out(uuid, text, uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION north_star_internal.stock_line_out(uuid, text, uuid[]) TO north_star_runtime;

-- Which of these papers of one type are in no books, issued before the books of this company began or before the type had a
-- rule to book it ('undeclared': the void is refused for the same reason), and whether this person may make them void.
-- Told to somebody of this company alone, and only once its books have begun.
CREATE FUNCTION platform.open_item_outside_books(released uuid, of_company uuid, entity text, records uuid[])
RETURNS TABLE (record uuid, may_void boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.record_id, EXISTS (SELECT FROM jsonb_array_elements(north_star_internal.ledger_release_projection($1,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op
      WHERE op->>'lifecycle' = 'active' AND op#>>'{openItem,bindingVersion}' = 'openItem.void/v1' AND op#>>'{openItem,item,entityId}' = $3
        AND north_star_internal.ledger_may($2, op->>'permissionId', $3))
    FROM platform.open_item_post_dispositions d
    WHERE (d.tenant_id, d.environment_id, d.company_id, d.entity_id, d.reason_code)
        = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id(), $2, $3, 'openItem.issue')
      AND d.record_id = ANY ($4) AND d.not_posted IN ('booksNotStarted', 'undeclared')
      AND NOT EXISTS (SELECT FROM platform.open_item_post_dispositions x WHERE (x.tenant_id, x.environment_id, x.company_id, x.entity_id, x.record_id)
        = (d.tenant_id, d.environment_id, d.company_id, d.entity_id, d.record_id) AND x.reason_code <> 'openItem.issue')
      AND EXISTS (SELECT FROM platform.ledger_companies c WHERE (c.tenant_id, c.environment_id, c.company_id) = (d.tenant_id, d.environment_id, $2)
        AND c.books_start <= north_star_internal.ledger_business_day($2, clock_timestamp()))
      AND EXISTS (SELECT FROM platform.current_policy_memberships m WHERE (m.tenant_id, m.environment_id, m.principal_id)
        = (d.tenant_id, d.environment_id, nullif(current_setting('north_star.principal_id', true), '')::uuid)
        AND m.revoked_at IS NULL AND (m.legal_entity_id IS NULL OR m.legal_entity_id = $2)) $$;

-- Whether the books let such a paper be made void. The void itself is asked, so the answer stays right when a later
-- migration lets such papers be made void, and nobody has to remember this place. It ALWAYS raises: the refusal of the
-- void, or 'openItem.voidGoes'. So whatever calls it, its transaction cannot be committed: the void and the approval
-- written for it never stand and no other transaction ever sees them. It answers for the papers of the question above
-- alone. Not under a savepoint: the kernel takes a void of the transaction itself only.
CREATE FUNCTION platform.open_item_void_tried(released uuid, expected_fence bigint, of_company uuid, entity text, paper uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
#variable_conflict use_variable
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  me uuid := nullif(current_setting('north_star.principal_id', true), '')::uuid;
  act jsonb; header jsonb; revision bigint; yes uuid := gen_random_uuid(); request uuid := gen_random_uuid(); input jsonb; BEGIN
  IF NOT EXISTS (SELECT FROM platform.open_item_outside_books(released, of_company, entity, ARRAY[paper]) o WHERE o.may_void) THEN
    RAISE EXCEPTION 'openItem.voidNotAsked'; END IF;
  SELECT op INTO STRICT act FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
        'northstar.compiler:projection-family.operation-catalog')->'operations') op
    WHERE op->>'lifecycle' = 'active' AND op#>>'{openItem,bindingVersion}' = 'openItem.void/v1' AND op#>>'{openItem,item,entityId}' = entity
      AND north_star_internal.ledger_may(of_company, op->>'permissionId', entity)
    ORDER BY op->>'operationId' COLLATE "C" LIMIT 1;
  SELECT h INTO STRICT header FROM jsonb_array_elements(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.storage-target')->'entities') h WHERE h->>'entityId' = entity AND h ? 'legalEntity';
  -- The posting call finds its company by the record ID and requires a row
  -- written by this transaction. Never try an ID shared by two companies.
  EXECUTE format('UPDATE north_star_module.%1$I SET %2$I = $4, revision = revision + 1
      WHERE (tenant_id, environment_id, record_id, %3$I) = ($1, $2, $3, $5)
        AND archived_at IS NULL AND NOT EXISTS (SELECT FROM north_star_module.%1$I other
          WHERE (other.tenant_id, other.environment_id, other.record_id) = ($1, $2, $3)
            AND other.%3$I <> $5 AND other.archived_at IS NULL)
      RETURNING revision - 1', header->>'physicalTableName',
      north_star_internal.ledger_bound_column(header, act#>>'{openItem,item,stateFieldId}'), header#>>'{legalEntity,column}')
    INTO revision USING t, e, paper, act#>>'{openItem,item,states,void}', of_company;
  IF revision IS NULL THEN RAISE EXCEPTION 'openItem.voidNotAsked'; END IF;
  input := jsonb_build_object('recordId', paper, 'expectedRevision', revision, 'arguments', '{}'::jsonb);
  PERFORM platform.open_item_attest_approval(yes, 'northstar.openitem:capability.open_item_void', t, e, me, me, released, expected_fence,
    act->>'operationId', request, input, 'SYSTEM');
  PERFORM platform.open_item_consume_grant(yes, 'northstar.openitem:capability.open_item_void', released, expected_fence,
    act->>'operationId', request, input, 'SYSTEM');
  PERFORM platform.open_item_post(yes, released, act->>'operationId', paper);
  RAISE EXCEPTION 'openItem.voidGoes'; END $$;

REVOKE ALL ON FUNCTION platform.open_item_outside_books(uuid, uuid, text, uuid[]),
  platform.open_item_void_tried(uuid, bigint, uuid, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION platform.open_item_outside_books(uuid, uuid, text, uuid[]),
  platform.open_item_void_tried(uuid, bigint, uuid, text, uuid) TO north_star_runtime;
