-- GREEN-TAG-1 (docs/execution/packets/GREEN-TAG-1.md): the record a step opens takes the unit over.
--
-- 0264 stores which record HAS a bookable record, and lets the opener of a record pass it on
-- (`opened`). What was missing: the links over which an opened record has one were not told of
-- its own moves, so its hold stopped counting at the first of them; a record that was opened
-- about a unit and is finished kept it for ever where no step gives it back; and an opener whose
-- booking exchanged the unit could not pass on the one it has.
--
-- 1. record_hold_links (new): every link over which a record of a type can have another one, by a
--    step or because a step opens it about that one. `holdLinks` in record-holds.ts says the same;
--    test/postgres/returned-unit-holds.test.ts compares the two. record_hold_link asks it.
-- 2. record_hold_finish (new): a record a step opens, moved to a stage no action leaves, lets go.
-- 3. platform.record_hold_write (0264), replaced whole: three places marked GREEN-TAG-1 or finish.
-- 4. record_hold_answered (0264), replaced whole: a customer's answer can finish a record too.
--
-- The three new functions are granted to nobody. No table, permission or grant is added, and what a
-- release without a step that opens a record does is unchanged.

-- By type and link. `opened`: a step of this release opens records of the type about what the link
-- names. A record opened with a copy of a link over which its opener can have a record can have it too.
CREATE FUNCTION north_star_internal.record_hold_links(app jsonb) RETURNS TABLE (holder_type text, link text, opened boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH RECURSIVE machine AS (
    SELECT value AS m FROM jsonb_array_elements(app->'stateMachines') WHERE value->>'lifecycle' = 'active'
  ), move AS (
    SELECT m #>> '{entity,targetId}' AS entity, x FROM machine, jsonb_array_elements(m->'transitions') x
  ), operation AS (
    SELECT value AS o FROM jsonb_array_elements(app->'operations') WHERE value->>'lifecycle' = 'active'
  ), stepped AS (
    SELECT DISTINCT w.entity, s->>'relationId' AS relation
      FROM move w, jsonb_array_elements(coalesce(w.x->'linkedSteps', '[]')) s, jsonb_array_elements(app->'operations') o, move y
     WHERE s->>'operationKind' = 'move' AND o->>'operationId' = s->>'operationId'
       AND y.x->>'transitionId' = o #>> '{effect,transition,targetId}'
       AND north_star_internal.record_hold_stopped(app, y.entity)
         && ARRAY[y.x #>> '{fromState,targetId}', y.x #>> '{toState,targetId}']
  ), opens AS (
    SELECT o->'opens' AS made, (SELECT w.entity FROM move w WHERE w.x->>'transitionId' = o #>> '{effect,transition,targetId}') AS opener
      FROM operation WHERE jsonb_typeof(o->'opens') = 'object'
  ), had AS (
    SELECT entity, relation FROM stepped
    UNION
    SELECT p.made->>'entityId', c->>'to' FROM had b JOIN opens p ON p.opener = b.entity,
      jsonb_array_elements(coalesce(p.made->'header', '[]')) c WHERE c->>'from' = b.relation
  )
  SELECT h.entity, h.relation, EXISTS (SELECT FROM opens p WHERE p.made->>'entityId' = h.entity
      AND (EXISTS (SELECT FROM jsonb_array_elements(coalesce(p.made->'header', '[]')) c WHERE c->>'to' = h.relation)
        OR EXISTS (SELECT FROM jsonb_array_elements(p.made->'links') c WHERE c->>'relationId' = h.relation AND c->>'to' = 'booked')))
    FROM had h $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_links(jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION north_star_internal.record_hold_link(app jsonb, holder_type text, link text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM north_star_internal.record_hold_links(app) l
    WHERE l.holder_type = $2 AND ($3 IS NULL OR l.link = $3)) $$;

-- After a move of the holder that does not cancel it: a record of a type a step opens, now in a
-- stage no action leaves, lets go of what it has over the links it is opened with. Where the move
-- has a step of its own over such a link, that step says what becomes of it.
CREATE FUNCTION north_star_internal.record_hold_finish(t uuid, e uuid, app jsonb, storage jsonb, holder_type text, holder uuid, move text)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE machine jsonb; spec jsonb; held jsonb; stage text; h platform.record_holds; BEGIN
  SELECT value INTO machine FROM jsonb_array_elements(app->'stateMachines')
    WHERE value #>> '{entity,targetId}' = holder_type AND value->>'lifecycle' = 'active';
  SELECT value INTO spec FROM jsonb_array_elements(storage->'entities')
    WHERE value->>'entityId' = holder_type AND value->>'lifecycle' = 'active';
  IF machine IS NULL OR spec IS NULL THEN RETURN; END IF;
  EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
    (SELECT c->>'physicalName' FROM jsonb_array_elements(spec->'columns') c WHERE c->>'canonicalFieldId' = machine #>> '{stateField,fieldId}'),
    spec->>'physicalTableName') INTO stage USING t, e, holder;
  IF stage IS NULL OR EXISTS (SELECT FROM jsonb_array_elements(machine->'transitions') x, jsonb_array_elements(app->'operations') o
      WHERE x #>> '{fromState,targetId}' = stage AND o->>'lifecycle' = 'active'
        AND o #>> '{effect,transition,targetId}' = x->>'transitionId') THEN RETURN; END IF;
  FOR h IN SELECT * FROM platform.record_holds o WHERE (o.tenant_id, o.environment_id, o.holder_id) = (t, e, holder)
      AND o.holder_entity = holder_type AND o.let_go_at IS NULL
      AND o.relation_id IN (SELECT l.link FROM north_star_internal.record_hold_links(app) l WHERE l.holder_type = $5 AND l.opened)
      AND NOT EXISTS (SELECT FROM jsonb_array_elements(machine->'transitions') x, jsonb_array_elements(app->'operations') a,
          jsonb_array_elements(coalesce(x->'linkedSteps', '[]')) s
        WHERE a->>'operationId' = move AND x->>'transitionId' = a #>> '{effect,transition,targetId}'
          AND s->>'operationKind' = 'move' AND s->>'relationId' = o.relation_id)
      ORDER BY o.held_id LOOP
    -- Under the held record's row lock, as every other letting go, also when it is archived by now.
    SELECT value INTO held FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = h.held_entity;
    IF held IS NOT NULL THEN
      EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE',
        held->>'physicalTableName') USING t, e, h.held_id; END IF;
    UPDATE platform.record_holds u SET let_go_by = move, let_go_at = statement_timestamp()
      WHERE (u.tenant_id, u.environment_id, u.company_id, u.hold_id) = (t, e, h.company_id, h.hold_id); END LOOP; END $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_finish(uuid, uuid, jsonb, jsonb, text, uuid, text) FROM PUBLIC;

-- Whether the step of this action over this link puts the linked record where it cannot be
-- booked (`takesOver` in record-holds.ts says the same).
CREATE FUNCTION north_star_internal.record_hold_puts(app jsonb, move text, link text) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM jsonb_array_elements(app->'operations') a, jsonb_array_elements(app->'stateMachines') w,
      jsonb_array_elements(w->'transitions') x, jsonb_array_elements(coalesce(x->'linkedSteps', '[]')) s,
      jsonb_array_elements(app->'operations') o, jsonb_array_elements(app->'stateMachines') m, jsonb_array_elements(m->'transitions') y
    WHERE a->>'operationId' = move AND x->>'transitionId' = a #>> '{effect,transition,targetId}' AND w->>'lifecycle' = 'active'
      AND s->>'relationId' = link AND s->>'operationKind' = 'move' AND o->>'operationId' = s->>'operationId'
      AND m->>'lifecycle' = 'active' AND y->>'transitionId' = o #>> '{effect,transition,targetId}'
      AND y #>> '{toState,targetId}' = ANY (north_star_internal.record_hold_stopped(app, m #>> '{entity,targetId}'))) $$;
REVOKE ALL ON FUNCTION north_star_internal.record_hold_puts(jsonb, text, text) FROM PUBLIC;

-- Signature, SECURITY DEFINER, grants and revocations of these two stand as 0264 made them.
CREATE OR REPLACE FUNCTION platform.record_hold_write(r uuid, what text, holder_type text, holder uuid, link text, move text,
  by_booking uuid DEFAULT NULL, other_unit uuid DEFAULT NULL, at_instant timestamptz DEFAULT NULL,
  opener uuid DEFAULT NULL, opener_link text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  t uuid := north_star_internal.trusted_tenant_id();
  e uuid := north_star_internal.trusted_environment_id();
  storage jsonb; relation jsonb; spec jsonb; h platform.record_holds; held uuid; company uuid; named uuid; event record; taken text := move; BEGIN
  -- Only inside the governed write of the move: what rolls the move back rolls this back.
  IF nullif(current_setting('north_star.principal_id', true), '') IS NULL
    OR coalesce(current_setting('north_star.creation_action', true), '') IN ('', 'sealed')
    THEN RAISE EXCEPTION 'recordHold.outsideWrite'; END IF;
  IF what NOT IN ('took', 'letGo', 'moved', 'exchanged', 'opened') OR holder IS NULL OR move IS NULL
    OR (what IN ('took', 'exchanged', 'opened') AND link IS NULL)
    OR (what = 'exchanged') IS DISTINCT FROM (num_nonnulls(by_booking, other_unit) = 2)
    OR (what <> 'exchanged' AND num_nonnulls(by_booking, other_unit, at_instant) > 0)
    OR num_nonnulls(opener, opener_link) <> (CASE what WHEN 'opened' THEN 2 ELSE 0 END)
    THEN RAISE EXCEPTION 'recordHold.unavailable'; END IF;
  IF what IN ('letGo', 'exchanged') AND NOT EXISTS (SELECT FROM platform.record_holds o
      WHERE (o.tenant_id, o.environment_id, o.holder_id) = (t, e, holder) AND o.let_go_at IS NULL
        AND (what = 'letGo' OR o.relation_id = link)) THEN RETURN false; END IF;
  IF what <> 'moved' THEN storage := north_star_internal.booking_projection(t, e, r, 'storageTargetPayload'); END IF;
  -- The holder's own move, which names no link: the same rule for every mover.
  IF what = 'moved' OR (what = 'letGo' AND link IS NULL) THEN
    PERFORM north_star_internal.record_hold_own_move(t, e, storage, holder_type, holder, move, what = 'letGo');
    IF what = 'moved' AND EXISTS (SELECT FROM platform.record_holds o
        WHERE (o.tenant_id, o.environment_id, o.holder_id) = (t, e, holder) AND o.let_go_at IS NULL) THEN
      PERFORM north_star_internal.record_hold_finish(t, e, platform.document_app(t, e, r),
        north_star_internal.booking_projection(t, e, r, 'storageTargetPayload'), holder_type, holder, move); END IF;
    RETURN true; END IF;
  IF what IN ('took', 'exchanged', 'opened') THEN
    SELECT value INTO STRICT relation FROM jsonb_array_elements(storage->'relations')
      WHERE value->>'relationId' = link AND value->>'sourceEntityId' = holder_type;
    SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'entities')
      WHERE value->>'entityId' = holder_type AND value->>'lifecycle' = 'active';
    company := north_star_internal.booking_endpoint(t, e, storage, holder_type, holder, false);
    EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3',
      relation->'relationColumn'->>'physicalName', spec->>'physicalTableName') INTO held USING t, e, holder;
    IF what = 'exchanged' THEN
      held := other_unit;
      SELECT was.record_id AS returned, b.effective_at AS instant, b.revision = f.revision AS last INTO event FROM platform.booking_history b
          JOIN platform.booking_commitments f ON (f.tenant_id, f.environment_id, f.booking_id) = (b.tenant_id, b.environment_id, b.booking_id)
          JOIN platform.booking_owner_cursors o ON (o.tenant_id, o.environment_id, o.owner_key) = (f.tenant_id, f.environment_id, f.owner_key)
          JOIN platform.booking_resources was ON was.resource_key = (b.before_fact->>'resource_key')::uuid
          JOIN platform.booking_resources now ON now.resource_key = (b.after_fact->>'resource_key')::uuid
          WHERE (b.tenant_id, b.environment_id, b.booking_id) = (t, e, by_booking) AND (at_instant IS NULL OR b.effective_at = at_instant)
            AND b.before_fact->>'state' IN ('hold', 'confirmed', 'inUse') AND was.resource_key <> now.resource_key
            AND (o.entity_id, o.record_id) = (holder_type, holder)
            AND (now.entity_id, now.record_id) = (relation->>'targetEntityId', other_unit)
          ORDER BY b.revision DESC LIMIT 1;
      IF event.returned IS NULL OR (at_instant IS NOT NULL AND NOT event.last)
        THEN RAISE EXCEPTION 'recordHold.noExchange'; END IF;
      -- The same press again after the booking went on, or a holder that did not have it.
      IF NOT event.last OR NOT EXISTS (SELECT FROM platform.record_holds u WHERE (u.tenant_id, u.environment_id, u.holder_id, u.relation_id)
          = (t, e, holder, link) AND (u.held_entity, u.held_id) = (relation->>'targetEntityId', event.returned) AND u.let_go_at IS NULL
        AND north_star_internal.record_hold_counts(u, storage, north_star_internal.record_hold_stopped(
          platform.document_app(t, e, r), relation->>'targetEntityId'), by_booking)) THEN RETURN false; END IF;
      at_instant := event.instant; END IF;
    IF what = 'took' THEN
      SELECT u.unit, u.booking INTO held, by_booking FROM north_star_internal.record_unit_now(r, t, e, holder_type, holder, link,
        relation->>'targetEntityId', held, north_star_internal.record_hold_takes(platform.document_app(t, e, r), move, link)) u; END IF;
    IF what = 'opened' THEN
      -- Made, and opened by a move, in this very transaction; both name one record.
      SELECT value INTO STRICT spec FROM jsonb_array_elements(storage->'relations')
        WHERE value->>'relationId' = opener_link AND value->>'targetEntityId' = relation->>'targetEntityId';
      EXECUTE format('SELECT %I FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND legal_entity_id=$4',
        spec->'relationColumn'->>'physicalName', (SELECT value->>'physicalTableName' FROM jsonb_array_elements(storage->'entities')
          WHERE value->>'entityId' = spec->>'sourceEntityId')) INTO named USING t, e, opener, company;
      -- One instant: where the opener's own step let it go in this transaction, the holder has it from then on.
      SELECT max(o.let_go_at) INTO at_instant FROM platform.record_holds o
        WHERE (o.tenant_id, o.environment_id, o.holder_id, o.relation_id, o.held_id) = (t, e, opener, opener_link, held)
          AND o.let_go_by = move AND o.let_go_at >= transaction_timestamp();
      -- GREEN-TAG-1: first the one this very move let go. Asked afterwards, an opener whose booking exchanged
      -- it and is over would stand for the one it signed for. Without such a one: the one the opener has now.
      IF at_instant IS NOT NULL AND named IS NOT NULL THEN named := held;
      ELSE SELECT u.unit INTO named FROM north_star_internal.record_unit_now(r, t, e, spec->>'sourceEntityId', opener, opener_link,
        relation->>'targetEntityId', named, false) u; END IF;
      IF opener = holder OR named IS DISTINCT FROM held
        -- Or a record that was open already (SERVICE-DUE-1), about the very one this move let go, or
        -- put where it cannot be booked, and that no other record has: it takes that one over and nothing else.
        OR NOT (EXISTS (SELECT FROM platform.record_creation_occurrences o
            WHERE (o.tenant_id, o.environment_id, o.record_id, o.writer_xid) = (t, e, holder, pg_current_xact_id())
              AND o.kind = 'created' AND o.record_type = holder_type)
          OR ((at_instant IS NOT NULL OR north_star_internal.record_hold_puts(platform.document_app(t, e, r), move, opener_link))
            AND NOT EXISTS (SELECT FROM platform.record_holds u
            WHERE (u.tenant_id, u.environment_id, u.held_entity, u.held_id) = (t, e, relation->>'targetEntityId', held)
              AND u.let_go_at IS NULL AND u.holder_id NOT IN (holder, opener)
              AND north_star_internal.record_hold_counts(u, storage, north_star_internal.record_hold_stopped(
                platform.document_app(t, e, r), relation->>'targetEntityId')))))
        OR NOT EXISTS (SELECT FROM platform.record_creation_occurrences o
          WHERE (o.tenant_id, o.environment_id, o.record_id, o.writer_xid) = (t, e, opener, pg_current_xact_id())
            AND o.kind = 'transitioned' AND o.record_type = spec->>'sourceEntityId')
        THEN RAISE EXCEPTION 'recordHold.notOpened'; END IF; END IF;
    IF held IS NULL OR company IS NULL
      OR company IS DISTINCT FROM north_star_internal.booking_endpoint(t, e, storage, relation->>'targetEntityId', held, true)
      THEN RAISE EXCEPTION 'recordHold.unavailable'; END IF; END IF;
  IF what = 'took' THEN
    FOR h IN SELECT * FROM platform.record_holds o WHERE (o.tenant_id, o.environment_id, o.holder_id, o.holder_entity, o.relation_id, o.held_id)
        = (t, e, holder, holder_type, link, held) AND o.let_go_at IS NULL LOOP
      IF north_star_internal.record_hold_counts(h, storage, north_star_internal.record_hold_stopped(platform.document_app(t, e, r), h.held_entity)) THEN
        UPDATE platform.record_holds u SET taken_by = move WHERE (u.tenant_id, u.environment_id, u.company_id, u.hold_id) = (t, e, h.company_id, h.hold_id);
        RETURN true; END IF; END LOOP; END IF;
  FOR h IN SELECT * FROM platform.record_holds o
    WHERE (o.tenant_id, o.environment_id) = (t, e) AND o.let_go_at IS NULL
      AND ((o.holder_id = holder AND o.holder_entity = holder_type AND o.relation_id = link)
        OR (what = 'opened' AND (o.holder_id, o.relation_id, o.held_id) = (opener, opener_link, held))) ORDER BY o.held_id
  LOOP
    -- Under the held record's row lock, also when it is archived by now.
    SELECT value INTO spec FROM jsonb_array_elements(storage->'entities') WHERE value->>'entityId' = h.held_entity;
    IF spec IS NOT NULL THEN
      EXECUTE format('SELECT 1 FROM north_star_module.%I WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE',
        spec->>'physicalTableName') USING t, e, h.held_id; END IF;
    IF what = 'exchanged' THEN
      IF h.held_id = event.returned THEN taken := h.taken_by; END IF; END IF;
    UPDATE platform.record_holds u SET let_go_by = move, let_go_at = coalesce(at_instant, statement_timestamp())
      WHERE (u.tenant_id, u.environment_id, u.company_id, u.hold_id) = (t, e, h.company_id, h.hold_id); END LOOP;
  IF what IN ('took', 'exchanged', 'opened') THEN
    INSERT INTO platform.record_holds (tenant_id, environment_id, company_id, holder_entity, holder_id, relation_id,
        held_entity, held_id, source, booking_id, taken_by, taken_at)
      VALUES (t, e, company, holder_type, holder, link, relation->>'targetEntityId', held,
        CASE WHEN by_booking IS NOT NULL THEN 'exchange' WHEN what = 'took' THEN 'step' ELSE 'opened' END, by_booking, taken,
        coalesce(at_instant, statement_timestamp())); END IF;
  RETURN true;
EXCEPTION WHEN no_data_found OR too_many_rows THEN RAISE EXCEPTION 'recordHold.unavailable'; END $$;

CREATE OR REPLACE FUNCTION north_star_internal.record_hold_answered(t uuid, e uuid, app jsonb, storage jsonb, holder_type text, holder uuid, operation text)
RETURNS void LANGUAGE plpgsql VOLATILE SET search_path = pg_catalog, pg_temp AS $$
DECLARE machine jsonb; ends boolean; BEGIN
  IF NOT EXISTS (SELECT FROM platform.record_holds h
      WHERE (h.tenant_id, h.environment_id, h.holder_id) = (t, e, holder) AND h.let_go_at IS NULL) THEN RETURN; END IF;
  SELECT value INTO machine FROM jsonb_array_elements(app->'stateMachines')
    WHERE value #>> '{entity,targetId}' = holder_type AND value->>'lifecycle' = 'active';
  IF NOT north_star_internal.record_hold_link(app, holder_type, NULL) THEN RETURN; END IF;
  SELECT coalesce(bool_or(x->>'meaning' = 'cancels'), false) INTO ends FROM jsonb_array_elements(machine->'transitions') x,
      jsonb_array_elements(app->'operations') o
    WHERE o->>'operationId' = operation AND x->>'transitionId' = o #>> '{effect,transition,targetId}';
  PERFORM north_star_internal.record_hold_own_move(t, e, storage, holder_type, holder, operation, ends);
  -- GREEN-TAG-1: an answer after which nothing is left to do lets go too.
  IF NOT ends THEN PERFORM north_star_internal.record_hold_finish(t, e, app, storage, holder_type, holder, operation); END IF; END $$;
