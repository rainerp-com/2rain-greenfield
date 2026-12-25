-- SECTIONS-ONE-BILL-1 (docs/execution/packets/SECTIONS-ONE-BILL-1.md): a raised record that was
-- cancelled makes room for another one, as one that was archived does since 0160. "Cancelled" is
-- the batch's one rule (canonical-model bill-stages.ts, isCalledOff): in the live release every
-- action into its stage is marked as cancelling the record, or no action leaves it and the owner
-- marked it as Blocked. The stage a record starts in is not over while an action leaves it: every
-- new record stands there, and one that is taken back there is a new one again.
-- It is read here, in the release and the record's own table, so a caller still cannot let go of a record that stands. A stage whose name only says so frees nothing.
-- One that is brought back stands again, only while no other stands in its place; its row in the
-- store is locked by the press and by the move, so of the two at one moment one is refused.
-- docgen_release_raised is 0160's text and docgen_restore_raised 0274's, each with "archived"
-- widened to "over". No row is changed, no right added or widened, no signature changed.
CREATE FUNCTION north_star_internal.docgen_raised_over(target_entity text, targets uuid[]) RETURNS uuid[]
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  entity jsonb; released uuid; moves jsonb; state_field text; state_column text; first_stage text; ended text[]; found uuid[]; BEGIN
  SELECT v INTO entity FROM jsonb_array_elements(platform.document_storage(t, e)->'entities') v
    WHERE v->>'entityId' = target_entity AND v->>'lifecycle' = 'active';
  IF entity IS NULL OR entity->>'physicalTableName' !~ '^[a-z][a-z0-9_]{0,62}$'
    THEN RAISE EXCEPTION 'docgen.raisedUnbound'; END IF;
  SELECT p.release_id INTO released FROM platform.active_release_pointers p
    WHERE (p.tenant_id, p.environment_id) = (t, e);
  SELECT coalesce(jsonb_agg(o->'effect'), '[]'::jsonb), min(o->'effect'->>'stateFieldId') INTO moves, state_field
    FROM jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(released,
      'northstar.compiler:projection-family.operation-catalog')->'operations', '[]'::jsonb)) o
    WHERE o->>'lifecycle' = 'active' AND o->'effect'->>'kind' = 'transitionStateEffect'
      AND o->'effect'->'entity'->>'targetId' = target_entity
      AND o->'effect'->>'fromStateId' <> o->'effect'->>'toStateId';
  SELECT c->>'physicalName', c->'defaultValue'->>'value' INTO state_column, first_stage FROM (
      SELECT c, c->>'canonicalFieldId' AS id FROM jsonb_array_elements(coalesce(entity->'columns', '[]'::jsonb)) c
      UNION ALL SELECT d, d->>'fieldId' FROM jsonb_array_elements(coalesce(entity->'derivedStateFields', '[]'::jsonb)) d) s
    WHERE s.id = state_field LIMIT 1;
  IF state_column !~ '^[a-z][a-z0-9_]{0,62}$' THEN RAISE EXCEPTION 'docgen.raisedUnbound'; END IF;
  SELECT array_agg(DISTINCT m->>'toStateId') INTO ended FROM jsonb_array_elements(moves) m
    WHERE ((m->>'toStateId' <> first_stage
          OR NOT EXISTS (SELECT FROM jsonb_array_elements(moves) o WHERE o->>'fromStateId' = m->>'toStateId'))
        AND (SELECT bool_and(coalesce((o->>'cancels')::boolean, false))
              FROM jsonb_array_elements(moves) o WHERE o->>'toStateId' = m->>'toStateId'))
      OR (NOT EXISTS (SELECT FROM jsonb_array_elements(moves) o WHERE o->>'fromStateId' = m->>'toStateId')
        AND EXISTS (SELECT FROM jsonb_array_elements(coalesce(north_star_internal.ledger_release_projection(released,
              'northstar.compiler:projection-family.surface-manifest')->'surfaces', '[]'::jsonb)) s,
            jsonb_array_elements(CASE jsonb_typeof(s->'list'->'columns') WHEN 'array' THEN s->'list'->'columns' ELSE '[]'::jsonb END) c,
            jsonb_array_elements(CASE jsonb_typeof(c->'statusRoles') WHEN 'array' THEN c->'statusRoles' ELSE '[]'::jsonb END) r
          WHERE r->>'value' = m->>'toStateId' AND r->>'role' = 'blocked'));
  -- One that is not there is not over: nothing is let go on a guess.
  EXECUTE format('SELECT coalesce(array_agg(record_id), ARRAY[]::uuid[]) FROM north_star_module.%I
      WHERE tenant_id=$1 AND environment_id=$2 AND record_id = ANY($3) AND (archived_at IS NOT NULL OR %s = ANY($4))',
      entity->>'physicalTableName',
      CASE WHEN state_column IS NULL THEN 'NULL::text' ELSE format('%I::text', state_column) END)
    INTO found USING t, e, targets, coalesce(ended, ARRAY[]::text[]);
  RETURN found; END $$;
REVOKE ALL ON FUNCTION north_star_internal.docgen_raised_over(text,uuid[]) FROM PUBLIC;

-- 0160's text; only a record that is over is let go.
CREATE OR REPLACE FUNCTION platform.docgen_release_raised(target_table text, target_entity text, ids uuid[]) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  archived integer; changed integer; BEGIN
  IF t IS NULL OR e IS NULL OR target_table !~ '^[a-z][a-z0-9_]{0,62}$' OR coalesce(array_length(ids, 1), 0) = 0
    THEN RAISE EXCEPTION 'docgen.releaseRefused'; END IF;
  -- Finding 8: the named table is the named type's own (active storage), so
  -- "archived" is never proven in some other module table.
  IF target_table IS DISTINCT FROM (SELECT v->>'physicalTableName'
      FROM jsonb_array_elements(platform.document_storage(t, e)->'entities') v
      WHERE v->>'entityId' = target_entity AND v->>'lifecycle' = 'active')
    THEN RAISE EXCEPTION 'docgen.releaseRefused'; END IF;
  PERFORM FROM platform.docgen_raised_records d
    WHERE (d.tenant_id, d.environment_id) = (t, e) AND d.target_entity_id = target_entity
      AND d.target_record_id = ANY(ids) AND d.released_at IS NULL ORDER BY d.target_record_id FOR UPDATE;
  archived := cardinality(north_star_internal.docgen_raised_over(target_entity, ids));
  IF archived <> (SELECT count(DISTINCT x) FROM unnest(ids) x) THEN RAISE EXCEPTION 'docgen.releaseRefused'; END IF;
  UPDATE platform.docgen_raised_records d SET released_at = clock_timestamp()
    WHERE (d.tenant_id, d.environment_id) = (t, e) AND d.target_entity_id = target_entity
      AND d.target_record_id = ANY(ids) AND d.released_at IS NULL;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed = 0 THEN RAISE EXCEPTION 'docgen.releaseRefused'; END IF; END $$;

-- 0274's text; the same rule for what stands in its place.
CREATE OR REPLACE FUNCTION north_star_internal.docgen_restore_raised(target_entity text, target uuid) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  claim platform.docgen_raised_records; other uuid; BEGIN
  IF t IS NULL OR e IS NULL THEN RAISE EXCEPTION 'docgen.raisedUnbound'; END IF;
  SELECT * INTO claim FROM platform.docgen_raised_records d
    WHERE (d.tenant_id, d.environment_id) = (t, e) AND d.target_entity_id = target_entity
      AND d.target_record_id = target FOR UPDATE;
  IF NOT FOUND OR claim.released_at IS NULL THEN RETURN true; END IF;
  PERFORM north_star_internal.docgen_lock_source(claim.legal_entity_id, claim.source_record_id);
  -- What stands in its place, if anything: live refuses; one that is over (archived or
  -- cancelled, not yet released by a press) is released here.
  FOR other IN SELECT d.target_record_id FROM platform.docgen_raised_records d
    WHERE (d.tenant_id, d.environment_id, d.source_record_id) = (t, e, claim.source_record_id)
      AND d.released_at IS NULL AND north_star_internal.docgen_raised_repeats(claim, d) LOOP
    IF cardinality(north_star_internal.docgen_raised_over(target_entity, ARRAY[other])) = 0 THEN RETURN false; END IF;
    UPDATE platform.docgen_raised_records d SET released_at = clock_timestamp()
      WHERE (d.tenant_id, d.environment_id, d.target_record_id) = (t, e, other); END LOOP;
  UPDATE platform.docgen_raised_records d SET released_at = NULL
    WHERE (d.tenant_id, d.environment_id, d.target_record_id) = (t, e, target);
  RETURN true;
-- The unique index is the floor under a press raising the line at the same time.
EXCEPTION WHEN unique_violation THEN RETURN false; END $$;
