-- OUTSIDE-1, the door (docs/design-notes/OUTSIDE-1-WINDOW.md, sections 3, 4 and
-- 8): one owner's passkey opens what one company shows outside, to everyone or
-- to its customers, item by item; any owner closes it with one press.
--
-- Nothing can be read through it. No login, no function that gives a record and
-- no page stands behind it; what reads one day must ask `outside_dark` first.
-- And nothing opens on an installation without the installer's word
-- `outsideDoor` (0277).

-- Who opened what, and all that was signed. Never deleted; no data of a record.
CREATE TABLE platform.outside_doors (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, company_id uuid NOT NULL,
  door_id uuid NOT NULL DEFAULT gen_random_uuid(),
  audience text NOT NULL CHECK (audience IN ('everyone','customer')),
  holder_principal_id uuid NOT NULL,
  release_id uuid NOT NULL, fence bigint NOT NULL,
  -- By key, the items of the note this was signed on.
  signed jsonb NOT NULL CHECK (jsonb_typeof(signed) = 'object'),
  -- What a later design dropped: it needs a new yes when it comes back.
  struck text[] NOT NULL DEFAULT '{}',
  -- The rights what is shown now rests on: [[permission, resource]].
  needs jsonb NOT NULL CHECK (jsonb_typeof(needs) = 'array'),
  restore_generation uuid NOT NULL,
  state text NOT NULL DEFAULT 'prepared' CHECK (state IN ('prepared','live','suspended','ended')),
  prepared_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  proof_id uuid REFERENCES platform.staff_decision_proofs,
  opened_at timestamptz,
  stopped_at timestamptz, stopped_by uuid,
  stop_reason text CHECK (stop_reason IN ('owner','replaced','account','seat','company','right')),
  PRIMARY KEY (tenant_id, environment_id, door_id),
  FOREIGN KEY (tenant_id, environment_id, holder_principal_id) REFERENCES platform.staff_accounts,
  FOREIGN KEY (tenant_id, environment_id, release_id) REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id),
  CONSTRAINT outside_doors_opened CHECK ((proof_id IS NULL) = (opened_at IS NULL)
    AND (state <> 'prepared' OR opened_at IS NULL) AND (state NOT IN ('live','suspended') OR opened_at IS NOT NULL)),
  CONSTRAINT outside_doors_stopped CHECK ((state IN ('suspended','ended')) = (stopped_at IS NOT NULL)
    AND (stopped_at IS NULL) = (stop_reason IS NULL)
    AND (stopped_by IS NOT NULL) = (stop_reason IS NOT NULL AND stop_reason IN ('owner','replaced')))
);
CREATE UNIQUE INDEX outside_doors_one_live ON platform.outside_doors
  (tenant_id, environment_id, company_id, audience) WHERE state = 'live';

-- What one release that went live shows outside, and what of it ever held a cost.
CREATE TABLE platform.outside_notes (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, fence bigint NOT NULL,
  release_id uuid NOT NULL,
  note jsonb NOT NULL CHECK (jsonb_typeof(note->'everyone') = 'object' AND jsonb_typeof(note->'customer') = 'object'
    AND jsonb_typeof(note->'costs') = 'object'),
  noted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, fence),
  FOREIGN KEY (tenant_id, environment_id, release_id) REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id)
);

-- What may go out by a live door under the release that is live now.
CREATE TABLE platform.outside_plans (
  tenant_id uuid NOT NULL, environment_id uuid NOT NULL, door_id uuid NOT NULL,
  release_id uuid NOT NULL, fence bigint NOT NULL,
  shown jsonb NOT NULL CHECK (jsonb_typeof(shown) = 'object'),
  -- [{item, label, why}]
  left_out jsonb NOT NULL CHECK (jsonb_typeof(left_out) = 'array'),
  planned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, environment_id, door_id),
  FOREIGN KEY (tenant_id, environment_id, door_id) REFERENCES platform.outside_doors,
  FOREIGN KEY (tenant_id, environment_id, release_id) REFERENCES platform.tenant_releases (tenant_id, environment_id, release_id)
);

ALTER TABLE platform.outside_doors ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_doors FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_notes FORCE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform.outside_plans FORCE ROW LEVEL SECURITY;
REVOKE ALL ON platform.outside_doors, platform.outside_notes, platform.outside_plans FROM PUBLIC;

CREATE FUNCTION north_star_internal.outside_word(t uuid, e uuid) RETURNS boolean
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce('outsideDoor' = ANY(north_star_internal.staff_open_change_kinds(t, e)), false)
$$;

-- A door only moves forward, opens only on its holder's own consumed yes, and
-- what was struck stays struck. With it goes its plan.
CREATE FUNCTION north_star_internal.outside_door_only_ends() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'prepared' OR NEW.struck <> '{}' THEN RAISE EXCEPTION 'outside.proofRequired'; END IF;
    RETURN NEW; END IF;
  IF TG_OP <> 'UPDATE' OR to_jsonb(NEW) - '{state,struck,needs,proof_id,opened_at,stopped_at,stopped_by,stop_reason}'::text[]
      IS DISTINCT FROM to_jsonb(OLD) - '{state,struck,needs,proof_id,opened_at,stopped_at,stopped_by,stop_reason}'::text[]
    OR (OLD.state, NEW.state) NOT IN (('prepared','live'), ('prepared','ended'), ('live','live'), ('live','suspended'), ('live','ended'))
    OR ((NEW.struck, NEW.needs) IS DISTINCT FROM (OLD.struck, OLD.needs) AND OLD.state <> 'live')
    OR NOT NEW.struck @> OLD.struck
    OR ((NEW.proof_id, NEW.opened_at) IS DISTINCT FROM (OLD.proof_id, OLD.opened_at) AND (OLD.state, NEW.state) <> ('prepared','live'))
    THEN RAISE EXCEPTION 'outside.onlyEnds'; END IF;
  IF OLD.state = 'prepared' AND NEW.state = 'live' AND NOT EXISTS (SELECT FROM platform.staff_decision_proofs p
      JOIN platform.staff_decision_receipts d USING (tenant_id, environment_id, proof_id)
      WHERE (p.tenant_id, p.environment_id, p.company_id, p.proof_id, p.principal_id, p.decision_kind, p.target_ids)
        = (NEW.tenant_id, NEW.environment_id, NEW.company_id, NEW.proof_id, NEW.holder_principal_id, 'openOutside',
           ARRAY[NEW.door_id]) AND d.refusal IS NULL)
    THEN RAISE EXCEPTION 'outside.proofRequired'; END IF;
  IF NEW.state <> 'live' THEN
    DELETE FROM platform.outside_plans x WHERE (x.tenant_id, x.environment_id, x.door_id) = (NEW.tenant_id, NEW.environment_id, NEW.door_id); END IF;
  RETURN NEW; END $$;
CREATE TRIGGER outside_door_only_ends BEFORE INSERT OR UPDATE OR DELETE ON platform.outside_doors
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.outside_door_only_ends();
CREATE TRIGGER outside_doors_no_truncate BEFORE TRUNCATE ON platform.outside_doors
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER outside_notes_fixed BEFORE UPDATE OR DELETE ON platform.outside_notes
  FOR EACH ROW EXECUTE FUNCTION north_star_internal.schedule_no_delete();
CREATE TRIGGER outside_notes_no_truncate BEFORE TRUNCATE ON platform.outside_notes
  FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.schedule_no_delete();

-- Why the holder no longer carries the door, read now; null while they do.
CREATE FUNCTION north_star_internal.outside_holder_lapse(d platform.outside_doors) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN NOT EXISTS (SELECT FROM platform.staff_accounts s WHERE (s.tenant_id, s.environment_id, s.principal_id)
        = (d.tenant_id, d.environment_id, d.holder_principal_id) AND s.status = 'active') THEN 'account'
    WHEN NOT north_star_internal.standing_is_owner(d.tenant_id, d.environment_id, d.holder_principal_id) THEN 'seat'
    ELSE (SELECT min(CASE WHEN EXISTS (SELECT FROM north_star_internal.standing_live_grants(d.tenant_id, d.environment_id,
          d.holder_principal_id, NULL, x->>0, x->>1)) THEN 'company' ELSE 'right' END)
        FROM jsonb_array_elements(d.needs) x
       WHERE NOT EXISTS (SELECT FROM north_star_internal.standing_live_grants(d.tenant_id, d.environment_id,
          d.holder_principal_id, d.company_id, x->>0, x->>1))) END
$$;

-- The one question before anything goes out: why this door shows nothing now,
-- or null. The right is asked here again, beside what the triggers wrote down.
CREATE FUNCTION north_star_internal.outside_dark(d platform.outside_doors) RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN d.state IS DISTINCT FROM 'live' THEN 'closed'
    WHEN NOT north_star_internal.outside_word(d.tenant_id, d.environment_id) THEN 'word'
    WHEN NOT EXISTS (SELECT FROM platform.contact_realms r WHERE (r.tenant_id, r.environment_id, r.restore_generation)
        = (d.tenant_id, d.environment_id, d.restore_generation)) THEN 'restored'
    WHEN north_star_internal.outside_holder_lapse(d) IS NOT NULL THEN north_star_internal.outside_holder_lapse(d)
    WHEN NOT EXISTS (SELECT FROM platform.outside_plans x JOIN platform.active_release_pointers p
        USING (tenant_id, environment_id, release_id, fence)
        WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id)) THEN 'checking' END
$$;

-- A loss is written down with the commit that brings it, so a right that comes
-- back opens nothing (as 0245 for scheduled work).
CREATE FUNCTION north_star_internal.outside_suspend_lapsed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; reason text; BEGIN
  FOR d IN SELECT * FROM platform.outside_doors x
      WHERE (x.tenant_id, x.environment_id, x.state) = (OLD.tenant_id, OLD.environment_id, 'live') ORDER BY x.door_id LOOP
    reason := north_star_internal.outside_holder_lapse(d);
    IF reason IS NOT NULL THEN
      UPDATE platform.outside_doors x SET state = 'suspended', stopped_at = clock_timestamp(), stop_reason = reason
        WHERE (x.tenant_id, x.environment_id, x.door_id, x.state) = (d.tenant_id, d.environment_id, d.door_id, 'live'); END IF; END LOOP;
  RETURN NULL; END $$;
CREATE CONSTRAINT TRIGGER outside_suspend_lapsed AFTER UPDATE OR DELETE ON platform.current_policy_memberships
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.outside_suspend_lapsed();
CREATE CONSTRAINT TRIGGER outside_suspend_lapsed AFTER UPDATE OR DELETE ON platform.current_policy_roles
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.outside_suspend_lapsed();
CREATE CONSTRAINT TRIGGER outside_suspend_lapsed AFTER UPDATE OR DELETE ON platform.current_policy_permission_grants
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.outside_suspend_lapsed();
CREATE CONSTRAINT TRIGGER outside_suspend_lapsed AFTER UPDATE OF status ON platform.staff_accounts
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION north_star_internal.outside_suspend_lapsed();

-- Where the live release keeps a type, or one of its fields; null: nowhere, so it
-- is worked out when it is read. No name comes from a caller.
CREATE FUNCTION north_star_internal.outside_stored(storage jsonb, entity text, field text) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE WHEN field IS NULL THEN x->>'physicalTableName' ELSE (SELECT c->>'physicalName'
      FROM jsonb_array_elements(x->'columns') c WHERE c->>'canonicalFieldId' = field) END
    FROM jsonb_array_elements(storage->'entities') x
   WHERE x->>'entityId' = entity AND x->>'lifecycle' = 'active' AND x->>'storageClass' = 'dedicatedTable'
$$;

-- Each item a release shows, with why it does not go out, or null. `wanted` is
-- what was signed. An item that is not the same as signed waits. So does a view
-- with a stage, and a field with a choice, that was not signed: it would show
-- more; and a view that stands on no page that goes out. What stands on an item
-- that stays in stays in with it.
CREATE FUNCTION north_star_internal.outside_sorted(today jsonb, costs jsonb, wanted jsonb, struck text[], storage jsonb)
RETURNS TABLE (item text, why text, kept_in text) LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH RECURSIVE placed AS MATERIALIZED (
    SELECT i.key, i.value AS now, CASE i.value->>'kind'
        WHEN 'view' THEN north_star_internal.outside_stored(storage, i.value->>'entityId', NULL)
        WHEN 'field' THEN north_star_internal.outside_stored(storage, today #>> ARRAY[i.value->>'above', 'entityId'], i.value->>'fieldId') END AS kept_in
      FROM jsonb_each(today) i
  ), own AS (
    SELECT p.key, p.now, p.kept_in, CASE
        WHEN costs ?| ARRAY(SELECT jsonb_array_elements_text(coalesce(p.now->'shows', '[]'))) THEN 'cost'
        WHEN p.now->>'kind' IN ('picture','linked','lines') THEN 'later'
        WHEN p.now->>'kind' IN ('view','field') AND p.kept_in IS NULL THEN 'workedOut'
        WHEN p.key = ANY(struck) OR p.now->>'digest' IS DISTINCT FROM wanted #>> ARRAY[p.key, 'digest'] THEN 'waits' END AS why
      FROM placed p
  ), firm AS (
    SELECT o.key, o.now->>'above' AS above, o.kept_in, CASE WHEN o.why IS NULL AND (EXISTS (SELECT FROM own c
          WHERE c.now->>'above' = o.key AND c.now->>'kind' IN ('stage','choice') AND c.why = 'waits')
        OR o.now->>'kind' = 'view' AND NOT EXISTS (SELECT FROM own r JOIN own g ON g.key = r.now->>'above'
          WHERE r.now->>'opens' = o.key AND r.why IS NULL AND g.why IS NULL)) THEN 'waits' ELSE o.why END AS why
      FROM own o
  ), down AS (
    SELECT f.key, f.why, f.kept_in FROM firm f WHERE f.above IS NULL
    UNION ALL
    SELECT f.key, CASE WHEN d.why IS NULL THEN f.why ELSE 'above' END, f.kept_in FROM firm f JOIN down d ON d.key = f.above)
  SELECT d.key, d.why, d.kept_in FROM down d
$$;

CREATE FUNCTION north_star_internal.outside_needs(items jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT coalesce(jsonb_agg(DISTINCT n), '[]') FROM jsonb_each(items) i, jsonb_array_elements(i.value->'needs') n
$$;

-- What a live door shows under the release that is live now, made anew from what
-- was signed and from the notes since its last plan, each in its turn: what any
-- of them dropped is struck. The caller holds the door and the pointer.
CREATE FUNCTION north_star_internal.outside_plan(door uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; n platform.outside_notes; gone text[]; today jsonb; made jsonb; kept_out jsonb; lapse text; BEGIN
  SELECT * INTO STRICT d FROM platform.outside_doors x WHERE x.door_id = door AND x.state = 'live' FOR UPDATE;
  gone := d.struck;
  FOR n IN SELECT * FROM platform.outside_notes x WHERE (x.tenant_id, x.environment_id) = (d.tenant_id, d.environment_id)
      AND x.fence > coalesce((SELECT o.fence FROM platform.outside_plans o
        WHERE (o.tenant_id, o.environment_id, o.door_id) = (d.tenant_id, d.environment_id, d.door_id)), d.fence - 1)
      ORDER BY x.fence LOOP
    today := n.note->d.audience;
    gone := gone || ARRAY(SELECT k FROM jsonb_object_keys(d.signed) k WHERE NOT today ? k AND k <> ALL(gone) ORDER BY k); END LOOP;
  IF n.fence IS NULL OR NOT EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence)
      = (d.tenant_id, d.environment_id, n.release_id, n.fence)) THEN RAISE EXCEPTION 'outside.notChecked'; END IF;
  SELECT coalesce(jsonb_object_agg(s.item, jsonb_strip_nulls(jsonb_build_object('keptIn', s.kept_in))) FILTER (WHERE s.why IS NULL), '{}'),
      coalesce(jsonb_agg(jsonb_build_object('item', s.item, 'label', today #>> ARRAY[s.item, 'label'], 'why', s.why) ORDER BY s.item)
        FILTER (WHERE s.why <> 'above'), '[]')
    INTO made, kept_out FROM north_star_internal.outside_sorted(today, n.note->'costs', d.signed, gone,
      platform.document_storage(d.tenant_id, d.environment_id)) s;
  UPDATE platform.outside_doors x SET struck = gone, needs = north_star_internal.outside_needs(
      (SELECT jsonb_object_agg(k, today->k) FROM jsonb_object_keys(made) k))
    WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id) RETURNING * INTO d;
  lapse := north_star_internal.outside_holder_lapse(d);
  IF lapse IS NOT NULL THEN
    UPDATE platform.outside_doors x SET state = 'suspended', stopped_at = clock_timestamp(), stop_reason = lapse
      WHERE (x.tenant_id, x.environment_id, x.door_id) = (d.tenant_id, d.environment_id, d.door_id);
    RETURN; END IF;
  INSERT INTO platform.outside_plans (tenant_id, environment_id, door_id, release_id, fence, shown, left_out)
    VALUES (d.tenant_id, d.environment_id, d.door_id, n.release_id, n.fence, made, kept_out)
    ON CONFLICT (tenant_id, environment_id, door_id) DO UPDATE SET release_id = excluded.release_id, fence = excluded.fence,
      shown = excluded.shown, left_out = excluded.left_out, planned_at = clock_timestamp(); END $$;

-- Worker: the next release that went live and has no note, in the order in which
-- they went live; the first note is of the release that is live now. None while
-- the installer's word is not stored.
CREATE FUNCTION platform.outside_note_due(t uuid, e uuid) RETURNS TABLE (release_id uuid, fence bigint, design uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT s.activated_release_id, s.fence, r.app_package_revision_id
    FROM platform.release_activation_swap_receipts s
    JOIN platform.release_activation_verification_receipts v
      USING (tenant_id, environment_id, activation_attempt_id, pointer_id, activated_release_id, fence)
    JOIN platform.tenant_releases r ON (r.tenant_id, r.environment_id, r.release_id) = (s.tenant_id, s.environment_id, s.activated_release_id)
   WHERE (s.tenant_id, s.environment_id) = (t, e) AND v.status = 'SWAPPED_VERIFIED'
     AND (t, e) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id())
     AND north_star_internal.outside_word(t, e)
     AND s.fence > coalesce((SELECT max(n.fence) FROM platform.outside_notes n WHERE (n.tenant_id, n.environment_id) = (t, e)),
       (SELECT p.fence - 1 FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id) = (t, e)))
   ORDER BY s.fence LIMIT 1
$$;

-- Worker: writes that one note, and no other. With the note of the release that
-- is live now, each live door gets its plan in the same commit.
CREATE FUNCTION platform.outside_note_write(t uuid, e uuid, of_fence bigint, noted jsonb) RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE due record; door uuid; BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  PERFORM 1 FROM platform.active_release_pointers x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  SELECT * INTO due FROM platform.outside_note_due(t, e);
  IF due.fence IS DISTINCT FROM of_fence OR of_fence IS NULL THEN RAISE EXCEPTION 'outside.noteNotDue'; END IF;
  INSERT INTO platform.outside_notes (tenant_id, environment_id, fence, release_id, note) VALUES (t, e, of_fence, due.release_id, noted);
  IF EXISTS (SELECT FROM platform.active_release_pointers p WHERE (p.tenant_id, p.environment_id, p.release_id, p.fence)
      = (t, e, due.release_id, of_fence)) THEN
    FOR door IN SELECT x.door_id FROM platform.outside_doors x WHERE (x.tenant_id, x.environment_id, x.state) = (t, e, 'live')
        ORDER BY x.door_id LOOP
      PERFORM north_star_internal.outside_plan(door); END LOOP; END IF; END $$;

-- Runtime: an owner writes down what they are about to open. It is taken from the
-- worker's note of the live release, so the caller names a company and an
-- audience and nothing else. It opens nothing until they sign it.
CREATE FUNCTION platform.outside_door_prepare(c uuid, for_audience text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.address_principal(); n platform.outside_notes; d platform.outside_doors; items jsonb; generation uuid; BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  IF NOT north_star_internal.standing_is_owner(t, e, p) THEN RAISE EXCEPTION 'outside.ownerOnly'; END IF;
  IF NOT north_star_internal.outside_word(t, e) THEN RAISE EXCEPTION 'outside.notOpenedHere'; END IF;
  IF for_audience IS NULL OR for_audience NOT IN ('everyone','customer') OR NOT north_star_internal.schedule_member(c)
    OR NOT north_star_internal.connection_company_live(c) THEN RAISE EXCEPTION 'outside.unavailable'; END IF;
  SELECT r.restore_generation INTO generation FROM platform.contact_realms r WHERE (r.tenant_id, r.environment_id) = (t, e);
  IF generation IS NULL THEN RAISE EXCEPTION 'outside.noRestoreNumber'; END IF;
  SELECT x.* INTO n FROM platform.outside_notes x JOIN platform.active_release_pointers a USING (tenant_id, environment_id, release_id, fence)
    WHERE (x.tenant_id, x.environment_id) = (t, e);
  IF NOT FOUND THEN RAISE EXCEPTION 'outside.notChecked'; END IF;
  SELECT jsonb_object_agg(s.item, n.note->for_audience->s.item) INTO items FROM north_star_internal.outside_sorted(
      n.note->for_audience, n.note->'costs', n.note->for_audience, '{}', platform.document_storage(t, e)) s WHERE s.why IS NULL;
  IF items IS NULL OR NOT EXISTS (SELECT FROM jsonb_each(items) i WHERE i.value->>'kind' = 'page') THEN RAISE EXCEPTION 'outside.nothing'; END IF;
  UPDATE platform.outside_doors x SET state = 'ended', stopped_at = clock_timestamp(), stopped_by = p, stop_reason = 'replaced'
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.audience, x.holder_principal_id, x.state) = (t, e, c, for_audience, p, 'prepared');
  INSERT INTO platform.outside_doors (tenant_id, environment_id, company_id, audience, holder_principal_id, release_id, fence, signed, needs, restore_generation)
    VALUES (t, e, c, for_audience, p, n.release_id, n.fence, items, north_star_internal.outside_needs(items), generation) RETURNING * INTO d;
  IF north_star_internal.outside_holder_lapse(d) IS NOT NULL THEN RAISE EXCEPTION 'outside.notHeld'; END IF;
  RETURN d.door_id; END $$;

-- Runtime: any owner closes it, whoever opened it, with this commit; a yes that
-- waits to be applied goes with it. No passkey, no worker, no word is asked.
CREATE FUNCTION platform.outside_door_close(c uuid, for_audience text) RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE t uuid := north_star_internal.trusted_tenant_id(); e uuid := north_star_internal.trusted_environment_id();
  p uuid := north_star_internal.address_principal(); BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  IF NOT north_star_internal.standing_is_owner(t, e, p) THEN RAISE EXCEPTION 'outside.ownerOnly'; END IF;
  UPDATE platform.outside_doors x SET state = 'ended', stopped_at = clock_timestamp(), stopped_by = p, stop_reason = 'owner'
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.audience) = (t, e, c, for_audience) AND x.state IN ('prepared','live');
  RETURN FOUND; END $$;

-- Runtime: what the people of a company read of its door; null where the
-- installer has not stored the word and nothing was ever opened.
CREATE FUNCTION platform.outside_door_shown(c uuid, for_audience text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  WITH who AS (SELECT north_star_internal.trusted_tenant_id() AS t, north_star_internal.trusted_environment_id() AS e,
      north_star_internal.address_principal() AS p),
  latest AS (SELECT x.* FROM who JOIN platform.outside_doors x ON (x.tenant_id, x.environment_id) = (t, e)
    WHERE (x.company_id, x.audience) = (c, for_audience) AND x.opened_at IS NOT NULL ORDER BY x.state = 'live' DESC, x.opened_at DESC LIMIT 1)
  SELECT CASE WHEN north_star_internal.schedule_member(c)
      AND (north_star_internal.outside_word(t, e) OR EXISTS (SELECT FROM latest)) THEN jsonb_build_object(
    'mayOpen', north_star_internal.outside_word(t, e) AND north_star_internal.standing_is_owner(t, e, p),
    'mayClose', north_star_internal.standing_is_owner(t, e, p),
    'door', (SELECT jsonb_build_object('state', d.state, 'dark', north_star_internal.outside_dark(d.*::platform.outside_doors), 'openedAt', d.opened_at,
        'openedBy', (SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id, s.environment_id, s.principal_id) = (t, e, d.holder_principal_id)),
        'stoppedAt', d.stopped_at, 'stopReason', d.stop_reason,
        'stoppedBy', (SELECT s.display_name FROM platform.staff_accounts s WHERE (s.tenant_id, s.environment_id, s.principal_id) = (t, e, d.stopped_by)),
        'leftOut', coalesce((SELECT o.left_out FROM platform.outside_plans o WHERE (o.tenant_id, o.environment_id, o.door_id) = (t, e, d.door_id)), '[]'))
      FROM latest d)) END FROM who
$$;

-- The signed decision (0092). The person reads these words, signs their digest,
-- and the verifier builds them again before it applies the yes.
CREATE FUNCTION north_star_internal.outside_decision_authority(t uuid, e uuid, p uuid, company uuid, kind text, answer text, ids uuid[])
RETURNS boolean LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  PERFORM 1 FROM platform.current_policy_epochs x WHERE (x.tenant_id, x.environment_id) = (t, e) FOR SHARE;
  RETURN north_star_internal.standing_is_owner(t, e, p); END $$;
CREATE FUNCTION north_star_internal.outside_decision_terms(t uuid, e uuid, p uuid, company uuid, kind text, answer text, target uuid)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE d platform.outside_doors; generation uuid; BEGIN
  SELECT * INTO d FROM platform.outside_doors x
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.door_id, x.holder_principal_id, x.state) = (t, e, company, target, p, 'prepared') FOR UPDATE;
  SELECT r.restore_generation INTO generation FROM platform.contact_realms r WHERE (r.tenant_id, r.environment_id) = (t, e);
  -- What was written down is of one release: under another one nothing opens.
  IF d.door_id IS NULL OR NOT north_star_internal.outside_word(t, e) OR north_star_internal.outside_holder_lapse(d) IS NOT NULL
    OR generation IS DISTINCT FROM d.restore_generation OR NOT north_star_internal.connection_company_live(company)
    OR NOT EXISTS (SELECT FROM platform.active_release_pointers a WHERE (a.tenant_id, a.environment_id, a.release_id, a.fence)
      = (t, e, d.release_id, d.fence)) THEN RETURN NULL; END IF;
  RETURN (WITH i AS (SELECT s.key, s.value AS v FROM jsonb_each(d.signed) s)
    SELECT jsonb_build_object('label', CASE d.audience WHEN 'everyone' THEN 'Show this company’s pages to everyone on the internet'
          ELSE 'Show this company’s customers their own records' END,
      'pages', (SELECT string_agg('“' || (g.v->>'label') || '”' || coalesce(': ' || (SELECT string_agg(w.v->>'label', ' / ' ORDER BY w.key)
          FROM i w WHERE w.v->>'above' = g.key), ''), '; ' ORDER BY g.key) FROM i g WHERE g.v->>'kind' = 'page'),
      'records', (SELECT string_agg('“' || (g.v->>'label') || '” shows of ' || (g.v->>'type')
          || coalesce(', to whom the link ' || (g.v->>'whose') || ' names', '') || coalesce(', where ' || (g.v->>'only') || ' says yes', '')
          || coalesce(', in the stages ' || (SELECT string_agg(s.v->>'label', ', ' ORDER BY s.key) FROM i s
            WHERE s.v->>'above' = g.key AND s.v->>'kind' = 'stage'), '') || ': '
          || coalesce((SELECT string_agg((f.v->>'label') || coalesce(' (' || (SELECT string_agg(o.v->>'label', ', ' ORDER BY o.key)
              FROM i o WHERE o.v->>'above' = f.key) || ')', ''), ', ' ORDER BY f.key) FROM i f
            WHERE f.v->>'above' = g.key AND f.v->>'kind' = 'field'), 'nothing'), '; ' ORDER BY g.key) FROM i g WHERE g.v->>'kind' = 'view'),
      'amountsThatGoOut', coalesce((SELECT string_agg((i.v->>'label') || ' in “' || (d.signed #>> ARRAY[i.v->>'above', 'label']) || '”', ', ' ORDER BY i.key)
          FROM i WHERE i.v->'amount' = 'true'), 'none'),
      'whatStaffTypeThere', 'is seen at once, without another yes',
      'closedSince', (SELECT max(x.stopped_at) FROM platform.outside_doors x WHERE (x.tenant_id, x.environment_id, x.company_id, x.audience)
        = (t, e, company, d.audience) AND x.opened_at IS NOT NULL),
      'audience', d.audience, 'door', d.door_id, 'release', d.release_id, 'fence', d.fence,
      'items', encode(sha256(convert_to(d.signed::text, 'UTF8')), 'hex'))); END $$;
CREATE FUNCTION north_star_internal.outside_decision_consume(proof platform.staff_decision_proofs, facts jsonb)
RETURNS text LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$ BEGIN
  UPDATE platform.outside_doors x SET state = 'ended', stopped_at = clock_timestamp(), stopped_by = proof.principal_id, stop_reason = 'replaced'
    WHERE (x.tenant_id, x.environment_id, x.company_id, x.audience, x.state)
      = (proof.tenant_id, proof.environment_id, proof.company_id, facts #>> '{targets,0,audience}', 'live');
  UPDATE platform.outside_doors x SET state = 'live', proof_id = proof.proof_id, opened_at = clock_timestamp()
    WHERE (x.tenant_id, x.environment_id, x.door_id) = (proof.tenant_id, proof.environment_id, proof.target_ids[1]);
  IF NOT FOUND THEN RAISE EXCEPTION 'decision target unavailable'; END IF;
  PERFORM north_star_internal.outside_plan(proof.target_ids[1]);
  RETURN 'complete'; END $$;
CREATE FUNCTION north_star_internal.outside_decision_choices(t uuid, e uuid) RETURNS TABLE (id uuid, company uuid, created_at timestamptz)
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.door_id, d.company_id, d.prepared_at FROM platform.outside_doors d
    WHERE (d.tenant_id, d.environment_id, d.state) = (t, e, 'prepared') AND d.prepared_at > clock_timestamp() - interval '1 hour'
      AND north_star_internal.outside_word(t, e) ORDER BY d.prepared_at DESC, d.door_id LIMIT 64
$$;
INSERT INTO platform.staff_decision_kinds (kind, outcomes, company_mode, max_targets, authority_function, label, display_order,
    terms_reader, consume_function, choices_reader)
  VALUES ('openOutside', '{open}', 'required', 1, 'outside_decision_authority', 'Show pages outside', 95,
    'outside_decision_terms', 'outside_decision_consume', 'outside_decision_choices');

-- Identity: Decisions names the kind only where the word is stored, and the page
-- that ends an account says first which sites close with it.
CREATE FUNCTION platform.outside_door_offered(t uuid, e uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT north_star_internal.outside_word(t, e)
$$;
CREATE FUNCTION platform.outside_door_holders(t uuid, e uuid) RETURNS TABLE (holder uuid, name text, company uuid, audience text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT d.holder_principal_id, s.display_name, d.company_id, d.audience FROM platform.outside_doors d
    JOIN platform.staff_accounts s ON (s.tenant_id, s.environment_id, s.principal_id) = (d.tenant_id, d.environment_id, d.holder_principal_id)
   WHERE (d.tenant_id, d.environment_id, d.state) = (t, e, 'live')
     AND (t, e) = (north_star_internal.trusted_tenant_id(), north_star_internal.trusted_environment_id()) ORDER BY s.display_name, d.door_id
$$;

DO $$ DECLARE fn regprocedure; BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace IN ('platform'::regnamespace, 'north_star_internal'::regnamespace)
      AND p.proname LIKE 'outside\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn); END LOOP; END $$;
GRANT EXECUTE ON FUNCTION platform.outside_door_prepare(uuid, text), platform.outside_door_close(uuid, text),
  platform.outside_door_shown(uuid, text) TO north_star_runtime;
GRANT EXECUTE ON FUNCTION platform.outside_note_due(uuid, uuid), platform.outside_note_write(uuid, uuid, bigint, jsonb) TO north_star_activation_verifier;
GRANT EXECUTE ON FUNCTION platform.outside_door_offered(uuid, uuid), platform.outside_door_holders(uuid, uuid) TO north_star_identity;
